/* Where the eye is: the seats (behind the ball, side on, from above), the
   chase after a long shot and the director's planned moves, the intro
   flyover, the lap, the dive and the ace replay's cameras, and the lens.
   `updateCamera` and `placeCamera` are what a frame calls. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;
    var P = G3.physics;
    var DW = G3.draw;
    var R = DW.R;

    // Used by the other drawing files.
    DW.lookFor = lookFor;
    DW.viewLabel = viewLabel;
    DW.enterFlight = enterFlight;
    DW.exitFlight = exitFlight;
    DW.cycleView = cycleView;
    DW.setSeat = setSeat;
    DW.setMapRect = setMapRect;
    DW.mapMove = mapMove;
    DW.mapReset = mapReset;
    DW.mapZoomed = mapZoomed;
    DW.groundAt = groundAt;
    DW.setLock = setLock;
    DW.setWindup = setWindup;
    DW.fitPitch = fitPitch;
    DW.addScreen = addScreen;
    DW.makeGhost = makeGhost;
    DW.flyGround = flyGround;
    DW.startFlyover = startFlyover;
    DW.skipFlyover = skipFlyover;
    DW.wipe = wipe;
    DW.dropTo = dropTo;
    DW.markDrop = markDrop;
    DW.lineCam = lineCam;
    DW.flying = flying;
    DW.startLap = startLap;
    DW.stopLap = stopLap;
    DW.startDive = startDive;
    DW.diving = diving;
    DW.startReplay = startReplay;
    DW.cutReplay = cutReplay;
    DW.stopReplay = stopReplay;
    DW.replayDrop = replayDrop;
    DW.replaying = replaying;
    DW.updateCamera = updateCamera;
    DW.nearPlane = nearPlane;
    DW.direct = direct;
    DW.trackRest = trackRest;
    DW.trackYaw = trackYaw;
    DW.holding = holding;
    DW.closePace = closePace;
    DW.turnLimits = turnLimits;
    DW.cupTurnRate = cupTurnRate;
    DW.footGround = footGround;
    DW.camSettled = camSettled;
    DW.stepLaunch = stepLaunch;
    DW.watchShort = watchShort;
    DW.watchChase = watchChase;
    DW.motionBlur = motionBlur;
    DW.watchLoop = watchLoop;
    DW.watchWarp = watchWarp;
    DW.trackFov = trackFov;

    var _camPos = new THREE.Vector3();
    var _camTarget = new THREE.Vector3();
    var _seat = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0 };

    // Give the ball and address club the same visual enlargement on Home Turf.
    // Physics, including cup entry, keeps the regulation ball radius.
    function lookFor(hole) {
        return G3.ballR(hole) / C.BALL_R * G3.sizes(hole).ballLook;
    }
    /* How far back the seat is, as a share of the mini golf seat: SEAT on a
       long hole, everywhere on it, so the ball keeps one share of the screen. */
    function seatLook(hole) {
        return G3.longHole(hole) ? C.LONG_BALL.SEAT : 1;
    }
    /* How far the follow seat leads down the line (CONFIG.LONG_SEAT): 0 on
       anything but the long game and near the cup, 1 far from it. Drawn long
       holes and the ones hung in a world alike: it is a question of how much
       hole there is in front of the ball, not of the scale it is drawn at. */
    function seatLead(hole, ball) {
        if (!hole || !hole.longGame || !hole.cup || !ball) return 0;
        var L = C.LONG_SEAT;
        var d = Math.sqrt((ball.x - hole.cup.x) * (ball.x - hole.cup.x) + (ball.z - hole.cup.z) * (ball.z - hole.cup.z));
        var t = Math.max(0, Math.min(1, (d - L.NEAR) / (L.FAR - L.NEAR)));
        return t * t * (3 - 2 * t);
    }
    R.look = 1;

    /* Camera. The player never flies it directly — there are three seats and V
       walks between them, and all three are placed off the aim line, which is
       what makes "drag left, aim left" true from any of them.

         follow   behind the ball, down the shot. The one you play from.
         side     square on to the shot, low. A ball's flight has a height as
                  well as a length in this game, and from behind the ball the
                  height is the one thing you cannot read: a wedge over a rail
                  and a wedge into it look identical until it lands. This is
                  the view that answers "will it clear".
                  Mini golf only: a long hole is too long to read from its
                  side (the owner, 2026-12-22: "the side view doesn't make
                  sense for the real course and the long game maps").
         over     the map: the whole hole from above, the way it is played up
                  the screen, for working out where to go and for aiming.

       Overview also thins the air out — see `atmosphere()`.

       Whichever seat is chosen, **c.view turns it**. That is the dial: how far
       round the ball the player has walked, measured off the aim line rather
       than off the world, so the shot still turns the camera with it and this
       is only the angle it is watched from. Zero is wherever the seat itself
       puts you — behind the ball in follow, square across the shot side on —
       and a new hole puts it back there.

       Subtracted, not added: c.view is measured the way the player walks —
       positive is round to the right of the shot — and the world turns the
       other way from underneath them.

       **And c.lock decides what it is measured off.** Unlocked, the reference
       is the aim, so turning the shot turns the camera with it — which is what
       makes "drag left, aim left" true. The map is measured off neither: it
       always lies tee to cup up the screen, so the shot can be aimed on it
       while it holds still. Locked, the reference is `c.bearing`, a fixed direction in the
       world, and the shot turns underneath a camera that stays put. The seat
       still does its job either way — follow still follows the ball down the
       course, it simply stops swinging round with the aim. */
    var VIEWS = ['follow', 'side', 'over'];

    function viewLabel(mode) {
        if (mode === 'flight') return 'Flight';
        if (mode === 'over') return 'Map';
        if (mode === 'side') return 'Side on';
        return mode === 'demo' ? 'Demo' : 'Camera';
    }

    function enterFlight() {
        var c = R.cam;
        if (c.mode === 'flight') return false;
        c.preFlightMode = VIEWS.indexOf(c.mode) >= 0 ? c.mode : 'follow';
        R.fly = null;
        R.wipe = null;
        R.lap = null;
        var pos, tgt;
        if (!R.smooth.started && R.hole && R.hole.tee) {
            var tee = { x: R.hole.tee.x, y: R.hole.tee.y || 0, z: R.hole.tee.z };
            var s = seatFor(R.hole, tee, _seat);
            pos = { x: s.px, y: s.py, z: s.pz };
            tgt = { x: s.tx, y: s.ty, z: s.tz };
        } else {
            pos = R.camera ? R.camera.position : R.smooth.pos;
            tgt = R.smooth.target;
        }
        c.flight.x = pos.x;
        c.flight.y = Math.max(0.5, pos.y);
        c.flight.z = pos.z;
        var dx = tgt.x - pos.x, dy = tgt.y - pos.y, dz = tgt.z - pos.z;
        var horiz = Math.sqrt(dx * dx + dz * dz);
        c.flight.yaw = horiz > 1e-4 ? Math.atan2(dx, dz) : c.yaw;
        c.flight.pitch = Math.max(-1.45, Math.min(1.45, Math.atan2(dy, Math.max(1e-4, horiz))));
        c.mode = 'flight';
        return true;
    }

    function exitFlight() {
        var c = R.cam;
        if (c.mode !== 'flight') return false;
        c.mode = c.preFlightMode || 'follow';
        return true;
    }

    function cycleView() {
        var next = VIEWS[(VIEWS.indexOf(R.cam.mode) + 1) % VIEWS.length];
        return setSeat(next === 'side' && R.hole && G3.longHole(R.hole) ? 'over' : next);
    }

    /* Into a seat by name. Up to the map or down from it is hundreds of
       metres on a real course, and the seat's spring goes softer the further
       it has to go (placeCamera), which made the switch a three-second drift:
       `hurry` holds it to about one for as long as the trip takes. */
    function setSeat(mode) {
        if (mode !== R.cam.mode && (mode === 'over' || R.cam.mode === 'over')) { R.cam.hurry = MAP_TRIP; mapReset(); }
        R.cam.mode = mode;
        return mode;
    }
    var MAP_TRIP = 1.6, MAP_SOFT = 0.45;
    var MAP_TILT = 1.02;                  // ~58° down, so it still reads as 3D

    /* The part of the screen the map may use, as shares of it from the top
       left. game.js measures it: the bars along the top are over the map. */
    function setMapRect(l, t, r, b) { R.mapRect = { l: l, t: t, r: r, b: b }; }

    /* What the map has to show. A drawn hole is its bounds. A long one is the
       tee, the cup, the aim point and the fairway, because its bounds are the
       fence, and on a shared property (Home Turf, Lyngvik) the fence is round
       all the holes: the old overview framed the whole club for each one (the
       owner, 2026-12-22: "not that high up … just enough to see the entire
       hole"). Kept for the hole; the ball is added by the caller. */
    var _mapHole = null, _mapPts = null, _mapSide = 1;
    function mapPoints(hole) {
        if (_mapHole === hole) return _mapPts;
        var b = hole.bounds, y = ((hole.tee.y || 0) + (hole.cup.y || 0)) / 2, i, q, n;
        var L = Math.hypot(hole.cup.x - hole.tee.x, hole.cup.z - hole.tee.z);
        _mapHole = hole; _mapPts = []; _mapSide = 0;
        function add(x, py, z) { _mapPts.push({ x: x, y: isFinite(py) ? py : y, z: z }); }
        if (!G3.longHole(hole)) {
            [b.minX, b.maxX].forEach(function (x) { [b.minZ, b.maxZ].forEach(function (z) { add(x, y, z); }); });
            return _mapPts;
        }
        _mapSide = Math.max(1, L * 0.07);
        [hole.tee, hole.cup].concat(hole.aim ? [hole.aim] : []).forEach(function (o) {
            for (n = 0; n < 8; n++) add(o.x + Math.cos(n * 0.7854) * _mapSide, o.y, o.z + Math.sin(n * 0.7854) * _mapSide);
        });
        if (!hole.estate) for (i = 0; i < hole.pads.length; i++) {
            q = hole.pads[i];
            if (q.kind !== 'fairway') continue;
            [q.x, q.x + q.w].forEach(function (x) { [q.z, q.z + q.d].forEach(function (z) {
                add(Math.max(b.minX, Math.min(b.maxX, x)), y, Math.max(b.minZ, Math.min(b.maxZ, z)));
            }); });
        }
        return _mapPts;
    }

    /* Where two fingers have taken the map: `k` times closer than the seat
       that fits the hole, and the ground at the middle of the picture moved
       by (x, z). Kept as an offset from the fit, so a turned tablet or an
       opened panel still frames from the same place. */
    var MAP_FAR = 0.8, MAP_NEAR = 12;    // furthest k, and the nearest in units
    var _mv = { k: 1, x: 0, z: 0, quick: 0 }, _fit = null;
    function mapReset() { _mv.k = 1; _mv.x = _mv.z = 0; _mv.quick = 0; }
    function mapMost() { return _fit ? Math.max(2, Math.min(8, _fit.dist / MAP_NEAR)) : 2; }
    // How far in it is, 0…1 between furthest and nearest, and how many times closer that end is.
    function mapZoomed() {
        return { at: Math.log(_mv.k / MAP_FAR) / Math.log(mapMost() / MAP_FAR), span: mapMost() / MAP_FAR };
    }
    /* Carry the ground under one point of the screen (-1..1) to another, and
       come `ratio` closer on the way. Worked out on the level the seat looks
       at, from the seat and not from the camera easing towards it, so moves
       that come faster than frames add up. */
    function mapMove(nx0, ny0, nx1, ny1, ratio) {
        if (!_fit) return;
        var F = _fit, d0 = F.dist / _mv.k, k = Math.max(MAP_FAR, Math.min(mapMost(), _mv.k * ratio)), d1 = F.dist / k;
        function reach(nx, ny, dist, s) {
            var v = [0, 1, 2].map(function (i) { return F.d[i] + F.r[i] * nx * F.th + F.u[i] * ny * F.tv; });
            // Near the top of the picture the ground runs off to the horizon.
            var t = -F.d[1] / Math.max(0.12, -v[1]);
            _mv.x += s * dist * (v[0] * t - F.d[0]); _mv.z += s * dist * (v[2] * t - F.d[2]);
        }
        reach(nx0, ny0, d0, 1);
        reach(nx1, ny1, d1, -1);
        _mv.k = k;
        // The hole and a good way round it, but never off into nowhere.
        var m = F.dist * 0.3;
        _mv.x = Math.max(F.x0 - m - F.tx, Math.min(F.x1 + m - F.tx, _mv.x));
        _mv.z = Math.max(F.z0 - m - F.tz, Math.min(F.z1 + m - F.tz, _mv.z));
        _mv.quick = 0.6;
    }

    /* The nearest the map can stand and still hold every point inside
       R.mapRect. With the way it looks fixed, each edge of the rectangle is a
       plane, and "inside it" is linear in where the eye stands: so the
       distance along the view is the least the two pairs of edges allow, and
       the eye is centred between them. Exact, with nothing to search for. */
    function mapSeat(hole, ball, yaw, out) {
        var sy = Math.sin(yaw), cy = Math.cos(yaw), st = Math.sin(MAP_TILT), ct = Math.cos(MAP_TILT);
        var d = [sy * ct, -st, cy * ct], r = [-cy, 0, sy], u = [sy * st, ct, cy * st];
        var tv = Math.tan(R.camera.fov * Math.PI / 360), th = tv * R.camera.aspect;
        var m = R.mapRect || { l: 0.05, t: 0.08, r: 0.95, b: 0.94 };
        var kl = (m.l * 2 - 1) * th, kr = (m.r * 2 - 1) * th, kb = (1 - m.b * 2) * tv, kt = (1 - m.t * 2) * tv;
        if (_mapHole !== hole) mapReset();
        var pts = mapPoints(hole), aMin = -Infinity, aMax = Infinity, bMin = -Infinity, bMax = Infinity;
        function hold(x, y, z) {
            var pr = x * r[0] + z * r[2], pu = x * u[0] + y * u[1] + z * u[2], pd = x * d[0] + y * d[1] + z * d[2];
            aMin = Math.max(aMin, pr - kr * pd); aMax = Math.min(aMax, pr - kl * pd);
            bMin = Math.max(bMin, pu - kt * pd); bMax = Math.min(bMax, pu - kb * pd);
        }
        for (var i = 0; i < pts.length; i++) hold(pts[i].x, pts[i].y, pts[i].z);
        hold(ball.x, ball.y, ball.z);
        var z = Math.min((aMax - aMin) / (kr - kl), (bMax - bMin) / (kt - kb));
        var a = ((aMin + kr * z) + (aMax + kl * z)) / 2, b = ((bMin + kt * z) + (bMax + kb * z)) / 2;
        out.px = a * r[0] + b * u[0] + z * d[0];
        out.py = b * u[1] + z * d[1];
        out.pz = a * r[2] + b * u[2] + z * d[2];
        // What it looks at is where the middle of the picture meets the ground.
        var gy = ((hole.tee.y || 0) + (hole.cup.y || 0)) / 2, dist = Math.max(4, (out.py - gy) / st);
        out.tx = out.px + d[0] * dist; out.ty = out.py + d[1] * dist; out.tz = out.pz + d[2] * dist;
        _fit = { d: d, r: r, u: u, th: th, tv: tv, dist: dist, tx: out.tx, tz: out.tz,
            x0: ball.x, x1: ball.x, z0: ball.z, z1: ball.z };
        pts.forEach(function (q) {
            _fit.x0 = Math.min(_fit.x0, q.x); _fit.x1 = Math.max(_fit.x1, q.x);
            _fit.z0 = Math.min(_fit.z0, q.z); _fit.z1 = Math.max(_fit.z1, q.z);
        });
        if (_mv.k !== 1 || _mv.x || _mv.z) {
            dist /= _mv.k;
            out.tx += _mv.x; out.tz += _mv.z;
            out.px = out.tx - d[0] * dist; out.py = out.ty - d[1] * dist; out.pz = out.tz - d[2] * dist;
        }
        // How far back the map is standing, which is what the fog has to be
        // pushed past for the hole to be seen at all: see atmosphere().
        R.overDist = dist;
        R.overRadius = Math.max(8, dist * tv * Math.max(1, R.camera.aspect));
        return out;
    }

    /* The ground under a point of the screen (-1..1 both ways), for aiming on
       the map: the ray meets the level of the last guess, and the ground there
       is the next one. Null when it is looking at the sky. */
    var _gp = null;
    function groundAt(nx, ny) {
        var hole = R.hole, cp = R.camera && R.camera.position, i, k, top;
        if (!hole || !cp) return null;
        if (!_gp) _gp = new THREE.Vector3();
        _gp.set(nx, ny, 0.5).unproject(R.camera).sub(cp).normalize();
        if (_gp.y > -0.05) return null;
        var y = R.lastBall ? R.lastBall.y : 0, x = 0, z = 0;
        for (i = 0; i < 8; i++) {
            k = (y - cp.y) / _gp.y;
            x = cp.x + _gp.x * k; z = cp.z + _gp.z * k;
            top = P.surfaceTop(hole, x, z);
            if (!top || Math.abs(top.y - y) < 0.01) break;
            y = top.y;
        }
        return { x: x, y: y, z: z };
    }

    /* Locking and unlocking must not move the picture, only change what holds
       it there. Locking is easy — the bearing it freezes at is the one it is
       already looking along. Unlocking is the interesting half: the aim has
       been turning all the while the lock was on, so handing the camera back
       to it would snap the view round by however far the shot has travelled.
       Instead that drift is folded into the dial, which is exactly what it
       means: how far off the aim line you are now standing. Wrapped to half a
       turn either way first, because the dial's ends are the same place and a
       raw difference of four radians would clamp instead of wrapping.

       Returns the view offset the caller should adopt, so the dial's own
       clamping and readout stay in one place (game.js's setView). */
    function setLock(on) {
        var c = R.cam;
        if (on === c.lock) return c.view;
        var view = c.view;
        if (on) {
            c.bearing = c.yaw;
        } else {
            view += c.yaw - c.bearing;
            view = Math.atan2(Math.sin(view), Math.cos(view));
        }
        c.lock = on;
        return view;
    }

    /* Where the camera would stand this instant if nothing else were going on:
       the seat the player has chosen, turned by the dial, at the distance the
       zoom has asked for. It is split out from updateCamera below because two
       things need the answer and only one of them is the camera — the intro
       flyover ends *at* the seat, and it can only do that exactly if it is
       reading the same arithmetic rather than a second copy of it.

       Fills the object it is handed: {px,py,pz} for the eye, {tx,ty,tz} for
       what it is looking at. No smoothing — that is the caller's, because the
       flyover does its own. */
    /* …and lifted over the bank behind it, if there is one. The Snow
       Globe's tee is at the foot of the glass, which curves up behind it
       to a rail at 1.8: the seat, nine units back and four up, looked at
       the ball through the bank, and the whole picture under the firs was
       a white wall (the owner: "can't see the hole for the flag", `edges`,
       v1.219.0). So the line from the seat to what it looks at is sampled
       over the ground, and the seat goes up by as much as it takes for
       that line to clear the ground under it by SIGHT_CLEAR (a rail's
       height and a little). On the holes with nothing behind the ball
       higher than the ball, which is nearly all of them, it is zero.

       Only ground standing above the ball counts. As first written every
       sample did, and the line ends a third of a unit over the turf at the
       ball, so the sample next to it was always short and its shortfall was
       divided by 1/9: every seat on every hole went up 1.7 units, and the
       long game's, which is closer in, about five (Coral Keys' tee looked
       sixty degrees down; the owner, v1.221.0: "why does the starting camera
       look into the ground?"). A bank behind the ball is above it; level
       ground, or ground falling away behind the tee, is not. */
    var SIGHT_CLEAR = 1.1, THING_LIFT = 0.3;
    function sightLift(hole, ball, tx, ty, tz, px, py, pz) {
        var lift = 0, i, s, g, need;
        // Scale the clearance to the short seat. A rise of a few centimetres
        // behind the ball used to lift the eye several metres above the shot.
        var real = G3.realHole(hole);
        /* 0.12 (66 cm) until v1.430.7: on a sidehill in Sveg's rough that
           held the eye a metre up, 4 m back, so the view could not be dragged
           flatter than 15° down (the owner, 2026-12-18: "Can't tilt the camera
           more than this. Something is blocking me"). 0.02 is 11 cm; the
           ball itself is kept in sight by the second pass below. */
        var clearance = real ? 0.02 : SIGHT_CLEAR;
        for (i = 1; i <= 8; i++) {
            s = i / 9;
            g = P.surfaceTop(hole, tx + (px - tx) * s, tz + (pz - tz) * s);
            if (!g || g.y <= ball.y) continue;
            need = g.y + clearance - (ty + (py - ty) * s);
            if (need > 0) lift = Math.max(lift, need / s);
        }
        /* …and on a long hole, the top of the ball over a rise, grass and
           all. The long game's ball is under half the mini golf one
           (CONFIG.LONG_BALL), so its middle is barely over the turf, and the
           test above lets through every crest that is lower than that middle
           while still higher than the ball's top: from the seat, which on a
           long hole is low and close (LONG_BALL.SEAT), the ball and the club
           head behind it went under the rise, the shaft ending in the grass
           (the owner, v1.254.1: "some clipping now"). So here the line is to
           the top of the ball, and the ground stands as tall as the grass
           drawn on it (grassLift). Level ground asks for nothing: from the
           first sample out the line is already over the tallest rough. */
        if (G3.longHole(hole)) {
            var bt = ball.y + G3.ballR(hole);
            for (i = 1; i <= 8; i++) {
                s = i / 9;
                g = P.surfaceTop(hole, ball.x + (px - ball.x) * s, ball.z + (pz - ball.z) * s);
                if (!g) continue;
                /* On Home Turf the grass in the way is cut see-through
                   instead (sightBall), so only the ground lifts the eye: the
                   rough's blades, stood over a ball a few centimetres across,
                   had the seat looking straight down at Sveg's rough with no
                   hole in the picture and no dragging it flatter (the owner,
                   2026-12-16: "camera angle too steep on rest so you can't
                   see hole … I can't raise it further"). */
                need = g.y + (real ? 0.008 : DW.grassLift(g.pad.kind) + SIGHT_TOP) - (bt + (py - bt) * s);
                if (need > 0) lift = Math.max(lift, need / s);
            }
        }
        return Math.min(lift, 8);
    }
    var SIGHT_TOP = 0.03;

    /* How much of the way from the ball back to the seat is free of the things
       stood on a remixed hole (`wall.of`, portals.js): 1 for all of it. Only what
       stands on the ground and is too tall to look over counts. */
    function clearOfThings(hole, bx, bz, px, y, pz) {
        var share = 1, dx = px - bx, dz = pz - bz, len = Math.hypot(dx, dz) || 1, R0 = 0.35;
        hole.walls.forEach(function (w) {
            if (!w.of || w.move || w.orbit || w.launch || w.base > y + 1 || w.base + w.h < y + 3) return;
            var cx = w.x + w.w / 2, cz = w.z + w.d / 2, c = Math.cos(w.yaw || 0), n = Math.sin(w.yaw || 0);
            var ox = (bx - cx) * c - (bz - cz) * n, oz = (bx - cx) * n + (bz - cz) * c, ux = dx * c - dz * n, uz = dx * n + dz * c;
            var hx = w.w / 2 + R0, hz = w.d / 2 + R0, t0 = 0, t1 = 1;
            [[ox, ux, hx], [oz, uz, hz]].forEach(function (q) {
                if (Math.abs(q[1]) < 1e-6) { if (Math.abs(q[0]) > q[2]) t1 = -1; return; }
                var a = (-q[2] - q[0]) / q[1], b = (q[2] - q[0]) / q[1];
                t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
            });
            if (t0 < t1) share = Math.min(share, t0);
        });
        return Math.max(Math.min(1, 1.2 / len), share);
    }

    /* …and over a rail or a board, on mini golf. The seat stands well over a
       kerb, but a shot goes round corners: watched from behind the kerb it
       has just turned past, the ball was under it (every hole played through
       at phone size, 2026-12-25). So each still wall the line to the ball
       crosses lifts the seat until the line clears its top. What would need
       a view steeper than WALL_STEEP is left alone — standing on its head
       the seat shows no hole — and is drawn see-through instead where it is
       a tower (stepScreens). Moving walls never lift it: the eye would bob
       with every pass. */
    var WALL_STEEP = 1.15, WALL_OVER = 0.06, _wb = {};
    // Where the line from a to b (in the plan) enters and leaves a box: fractions of the way, or null.
    function crossBox(B, ax, az, bx, bz) {
        var c = Math.cos(B.yaw), s = Math.sin(B.yaw), k0 = 0, k1 = 1, i, p, d, h, t0, t1;
        var ox = ax - B.cx, oz = az - B.cz, dx = bx - ax, dz = bz - az;
        for (i = 0; i < 2; i++) {
            p = i ? ox * s + oz * c : ox * c - oz * s;
            d = i ? dx * s + dz * c : dx * c - dz * s;
            h = i ? B.hd : B.hw;
            if (Math.abs(d) < 1e-6) { if (Math.abs(p) > h) return null; continue; }
            t0 = (-h - p) / d; t1 = (h - p) / d;
            if (t0 > t1) { p = t0; t0 = t1; t1 = p; }
            k0 = Math.max(k0, t0); k1 = Math.min(k1, t1);
            if (k0 >= k1) return null;
        }
        return { a: k0, b: k1 };
    }
    // How much higher the eye must stand to see the ball. `_hid` is set when something is in the way, whether or not a lift would clear it.
    var _hid = false;
    // `now`: moving walls count too, where they are at that time (the ball's shape, never the lift).
    function wallLift(hole, ball, px, py, pz, now) {
        _hid = false;
        if (hole.longGame || hole.faces || !hole.walls) return 0;
        var r = G3.ballR(hole), by = ball.y + r * 0.5, lift = 0, i, w, B, X, top, need;
        var far = Math.hypot(px - ball.x, pz - ball.z), most = by + far * WALL_STEEP;
        for (i = 0; i < hole.walls.length; i++) {
            w = hole.walls[i];
            if (w.sails || w.ghost || w.gate) continue;
            if (now === undefined && (w.move || w.spin || w.swing || w.orbit || w.launch)) continue;
            B = P.wallBox(w, now || 0, _wb);
            top = B.base + w.h;
            if (top <= by) continue;
            X = crossBox(B, ball.x, ball.z, px, pz);
            // A ramp's kerb is drawn along the ramp (render-props.js → slopeTop).
            if (X && w.slope) {
                top = w.slope.y + w.slope.h + w.slope.sx * (ball.x + (px - ball.x) * X.a - w.slope.x0) +
                    w.slope.sz * (ball.z + (pz - ball.z) * X.a - w.slope.z0);
                if (top <= by) continue;
            }
            // Over it already, or under it (a lintel).
            if (!X || by + (py - by) * X.a > top + WALL_OVER || by + (py - by) * X.b < B.base) continue;
            need = by + (top + WALL_OVER - by) / Math.max(X.a, 0.02);
            _hid = true;
            if (need <= most) lift = Math.max(lift, need - py);
        }
        // A ledge the ball has dropped behind: sightLift's first look is a stride away.
        for (i = 1; i <= 6 && i * 0.25 < far; i++) {
            top = P.surfaceTop(hole, ball.x + (px - ball.x) * i * 0.25 / far, ball.z + (pz - ball.z) * i * 0.25 / far);
            if (!top || top.y <= ball.y + 0.02) continue;
            need = by + (top.y + WALL_OVER - by) * far / (i * 0.25);
            if (need <= py) continue;
            _hid = true;
            if (need <= most) lift = Math.max(lift, need - py);
        }
        return lift;
    }

    /* A tower the ball goes under — the mill, the lighthouse, a tall board
       with a window — is drawn see-through while it stands between the eye
       and the ball, or while the eye is inside it. `R.screens` is filled as
       they are built: the box each fills and its own meshes. */
    var SCREEN_CLEAR = 0.16, SCREEN_EASE = 7;
    /* And where neither helps — a ball close in behind a high board, or down
       at the foot of a ledge — its shape shows through what hides it:
       the ball again, unlit, in the course's machine colour (white was lost
       on a white kerb), drawn only where something stands in front. */
    var GHOST = 0.9, _white = new THREE.Color(0xffffff);
    // A translucent centre, chalk rim and dark outer edge keep the sphere
    // legible over both turf and pale boards. Derive its normal from the
    // folded centre since the course intentionally leaves normals unfolded.
    function ghostMaterial(color, depthFunc) {
        var m = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0,
            depthWrite: false, depthFunc: depthFunc, fog: false });
        m.onBeforeCompile = function (sh) {
            var varying = 'varying vec2 vGhost;\n';
            sh.vertexShader = varying + sh.vertexShader.replace('#include <project_vertex>', [
                '#include <project_vertex>',
                'vec3 centre = (viewMatrix * g3FoldP(modelMatrix[3])).xyz;',
                'vec3 n = normalize(mvPosition.xyz - centre);',
                'vGhost = vec2(dot(n, normalize(-mvPosition.xyz)), n.y);'
            ].join('\n'));
            sh.fragmentShader = varying + sh.fragmentShader.replace('#include <color_fragment>', [
                '#include <color_fragment>',
                'float rim = 1.0 - smoothstep(0.45, 0.65, vGhost.x);',
                'float edge = 1.0 - smoothstep(0.12, 0.43, vGhost.x);',
                'vec3 body = diffuseColor.rgb * (0.73 + 0.35 * vGhost.y);',
                'diffuseColor.rgb = mix(mix(body, vec3(1.0, 0.98, 0.88), rim), vec3(0.045, 0.065, 0.055), edge);',
                'diffuseColor.a *= mix(0.61, 1.0, rim);'
            ].join('\n'));
        };
        DW.foldMats([m]);
        return m;
    }
    // Made with the hole, not when it is first wanted: warmPrograms compiles it then, and not in the middle of a putt.
    function makeGhost() {
        if (R.ballGhost) return R.ballGhost;
        var g = R.ballGhost = new THREE.Mesh(R.ball.geometry, ghostMaterial(0xffffff, THREE.GreaterDepth));
        g.renderOrder = 9;
        g.frustumCulled = false;
        g.visible = false;
        R.scene.add(g);
        return g;
    }
    function stepGhost(hole, ball, dt) {
        var g = R.ballGhost, e = R.camera.position, on = false;
        if (R.ball.visible && R.cam.mode === 'follow' && !R.fly && !R.dive && !R.replay) {
            wallLift(hole, ball, e.x, e.y, e.z, R.worldT || 0);
            // A folded hole's rails and faces are where the eye sees them, not in the net: any of it may be in the way.
            on = _hid || (!!hole.faces && R.ballMoving);
        }
        if (!g) g = makeGhost();
        if (on) g.material.color.setHex((R.theme && R.theme.machine) || 0xffd34d).lerp(_white, 0.3);
        g.material.opacity += ((on ? GHOST : 0) - g.material.opacity) * (1 - Math.exp(-dt * 10));
        g.visible = R.ball.visible && g.material.opacity > 0.02;
        g.position.copy(R.ball.position);
        g.quaternion.copy(R.ball.quaternion);
        g.scale.copy(R.ball.scale);
    }
    /* On a real course a ball in the air or on the run goes behind trees that
       stay solid till the next shot (render.js → peekTrees). A ring round
       where it is shows through whatever hides it: a few pixels wide however
       far off the ball is, drawn where something stands in front, and that
       something has to be well in front, or it is the turf the ball lies on. */
    var RING = { R: 9, WIDE: 2, OFF: 0.25, LEAN: 5, SOLID: 0.95 };
    function makeRing() {
        if (R.ballRing) return R.ballRing;
        var g = R.ballRing = new THREE.Mesh(new THREE.RingGeometry(1 - RING.WIDE / RING.R, 1, 36), new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, depthFunc: THREE.GreaterDepth, fog: false }));
        g.renderOrder = 9;
        g.frustumCulled = false;
        g.visible = false;
        R.scene.add(g);
        return g;
    }
    function stepRing(dt, sunk) {
        var g = makeRing(), cam = R.camera, on = !!R.hole && G3.realHole(R.hole) && R.ball.visible && !sunk &&
            R.cam.mode === 'follow' && !R.fly && !R.dive && !R.lap && !R.replay;
        // As the trees go faint the ball itself is seen.
        var want = on ? RING.SOLID * (1 - (R.peek || 0)) : 0, m = g.material;
        m.opacity = on ? m.opacity + (want - m.opacity) * (1 - Math.exp(-dt * 10)) : 0;
        g.visible = m.opacity > 0.02;
        if (!g.visible) return;
        var d = g.position.copy(R.ball.position).sub(cam.position).length();
        var px = 2 * Math.tan(cam.fov * Math.PI / 360) * d / (R.cssH || 700);
        var r = Math.max(R.ball.scale.x * C.BALL_R * 1.6, RING.R * px), near = Math.max(0.3, 1 - (RING.OFF + RING.LEAN * r) / d);
        g.position.multiplyScalar(near).add(cam.position);
        g.scale.setScalar(r * near);
        g.quaternion.copy(cam.quaternion);
    }
    /* The best ball (pacer.js): the round to beat, as a faint ball in brass
       with a short tail. `R.pacer` is where game.js has it, `tail` the places
       it was just before, or null. It fades out where it would lie on your own
       ball, and is never drawn smaller than a few pixels: it is there to be
       chased down a fairway. */
    var PACER = { A: 0.8, PX: 3.2, TAIL: 7, COL: 0xffd98a };
    function makePacer() {
        if (R.pacerG) return R.pacerG;
        var g = R.pacerG = new THREE.Group(), geo = new THREE.SphereGeometry(C.BALL_R, 20, 14);
        g.userData.mat = ghostMaterial(PACER.COL, THREE.LessEqualDepth);
        var trail = g.userData.trail = new THREE.MeshBasicMaterial({ color: PACER.COL, transparent: true, opacity: 0, depthWrite: false });
        DW.foldMats([trail]);
        for (var i = 0; i <= PACER.TAIL; i++) {
            var m = new THREE.Mesh(geo, i ? trail : g.userData.mat);
            m.renderOrder = 8;
            m.frustumCulled = false;
            g.add(m);
        }
        g.visible = false;
        R.scene.add(g);
        return g;
    }
    function stepPacer(ball, dt) {
        var g = makePacer(), p = R.pacer, m = g.userData.mat, cam = R.camera, s = lookFor(R.hole), i, q, o;
        var on = !!p && !R.fly && !R.dive && !R.lap && !R.replay;
        var off = on ? Math.hypot(p.x - ball.x, p.y - ball.y, p.z - ball.z) / (C.BALL_R * s) : 0;
        var want = on ? PACER.A * Math.max(0, Math.min(1, (off - 1.5) / 3)) : 0;
        m.opacity = R.pacerWas === !!p ? m.opacity + (want - m.opacity) * (1 - Math.exp(-dt * 9)) : 0;
        R.pacerWas = !!p;
        g.visible = !!p && m.opacity > 0.02;
        if (!g.visible) return;
        g.userData.trail.opacity = m.opacity * 0.25;
        for (i = 0; i < g.children.length; i++) {
            o = g.children[i];
            q = i ? p.tail && p.tail[i - 1] : p;
            o.visible = !!q;
            if (!q) continue;
            o.position.set(q.x, q.y + DW.ballLift(q, s), q.z);
            var px = 2 * Math.tan(cam.fov * Math.PI / 360) * o.position.distanceTo(cam.position) / (R.cssH || 700);
            o.scale.setScalar(Math.max(s, PACER.PX * px / C.BALL_R) * (i ? 0.75 * (1 - i / (PACER.TAIL + 1)) : 1));
        }
    }
    DW.makePacer = makePacer;
    DW.stepRing = stepRing;
    DW.makeRing = makeRing;
    function stepScreens(ball, dt) {
        var L = R.screens, e = R.camera.position, i, k, S, X, y0, y1, want;
        if (!L || !L.length) return;
        for (i = 0; i < L.length; i++) {
            S = L[i];
            X = crossBox(S, ball.x, ball.z, e.x, e.z);
            want = 1;
            if (X) {
                y0 = ball.y + (e.y - ball.y) * X.a; y1 = ball.y + (e.y - ball.y) * X.b;
                if (Math.min(y0, y1) < S.top && Math.max(y0, y1) > S.base) want = SCREEN_CLEAR;
            }
            if (R.cam.mode !== 'follow' || R.fly) want = 1;
            if (S.a === want) continue;
            S.a += (want - S.a) * (1 - Math.exp(-dt * SCREEN_EASE));
            if (Math.abs(S.a - want) < 0.01) S.a = want;
            for (k = 0; k < S.mats.length; k++) {
                S.mats[k].opacity = S.a;
                if (S.mats[k].transparent !== S.a < 1) {
                    S.mats[k].transparent = S.a < 1;
                    S.mats[k].depthWrite = S.a === 1;
                    S.mats[k].needsUpdate = true;
                }
            }
        }
    }
    /* Meshes just added to `group` from child `from` on, as one screen. They
       get materials of their own: the shared ones are on other walls too. */
    function addScreen(group, from, box) {
        var own = [], seen = [], i;
        function dress(o) {
            if (!o.isMesh) return;
            var j = seen.indexOf(o.material);
            if (j < 0) { j = seen.push(o.material) - 1; own.push(o.material.clone()); }
            o.material = own[j];
        }
        for (i = from; i < group.children.length; i++) group.children[i].traverse(dress);
        box.mats = own; box.a = 1; box.yaw = box.yaw || 0;
        R.screens.push(box);
    }

    /* The lift over a bank, eased (CONFIG.SIGHT_EASE). It is read off the
       ground a few points along the line to the ball, so on ground that
       steps — the Pop-Up Book's folded paper — it steps too: half a unit
       in a frame, which the seat's own easing turned into the eye leaping
       off at once (the owner's phone: "very jarring"). On a spring with no
       give-away of how fast it was asked to move, so the seat comes up and
       goes down with no corner in it. Only when updateCamera is asking, on
       a frame of its own (`R.seatDt`); anyone else asking where the seat
       is — the intro's last key, the flight's start — gets the lift as it
       is, and the spring starts again from there. */
    function easedLift(raw) {
        var S = R.liftS, dt = R.seatDt, w = C.SIGHT_EASE;
        if (!dt || !S || !w) { R.liftS = { y: raw, v: 0 }; return raw; }
        var n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n, i;
        for (i = 0; i < n; i++) {
            S.v += (w * w * (raw - S.y) - 2 * w * S.v) * h;
            S.y += S.v * h;
        }
        return Math.max(0, S.y);
    }

    /* The windup's weight, on a critically damped spring (LONG_CAM.WINDUP
       per second) so the camera sets off and settles with no corner in it.
       Held at 1 through the strike until the chase has the shot; let go of,
       or ended, it goes back to 0. */
    function setWindup(on) {
        if (!R.windup) R.windup = { on: false, w: 0, v: 0 };
        R.windup.on = !!on;
    }
    function stepWindup(dt) {
        var W = R.windup;
        if (!W || dt <= 0) return;
        if (!(C.LONG_CAM.WINDUP > 0)) { W.w = 0; W.v = 0; return; }
        if (R.chase || R.shortCam) { W.on = false; W.w = 0; W.v = 0; return; }
        var want = W.on && R.cam.mode === 'follow' && chaseRides() && !isShortLie(R.hole, R.lastBall) ? 1 : 0, w = C.LONG_CAM.WINDUP;
        var n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n, i;
        for (i = 0; i < n; i++) {
            W.v += (w * w * (want - W.w) - 2 * w * W.v) * h;
            W.w += W.v * h;
        }
        if (W.w < 0) { W.w = 0; W.v = Math.max(0, W.v); }
        if (W.w > 1) { W.w = 1; W.v = Math.min(0, W.v); }
    }

    /* The follow seat's pitch that keeps the flag in the picture: the
       steepest one, no steeper than `most`, from which the top of the pin
       (FIT.TOP over the cup) is still below FIT.NDC of the frame — under the
       HUD rather than behind it. Measured off seatFor itself, at the aim
       `yaw` the turn is heading for, rather than off a second copy of the
       seat arithmetic. Never below FIT.MIN: a pin far down a long hole is a
       speck either way, and a flat seat would trade the ground in front of
       the ball for it. Used by game.js's turn to the cup after every stroke
       (the owner: "the auto adjust aim would also be nice if it adjusted the
       vertical angle a bit as well"). */
    var _fitCam = new THREE.PerspectiveCamera(), _fitSeat = {}, _fitP = new THREE.Vector3();
    function fitPitch(hole, ball, yaw, most, ndc) {
        var c = R.cam, F = C.AIM_PITCH_FIT;
        if (!hole || !hole.cup || !ball || c.mode !== 'follow' || c.lock) return most;
        // A flagstick this close can fill the frame even at the lowest pitch,
        // so on a short putt it is the hole that has to be in the picture.
        var real = G3.realHole(hole);
        // The nearer start seat (START_SEAT) is a lower one as well.
        var start = startIn(hole, ball);
        if (real && start) most = Math.min(most, C.START_SEAT.TILT * (hole.estate.course === 'sveg' ? 0.85 : 1));
        ndc = (ndc || F.NDC) - C.START_SEAT.LOW * start;
        var tapIn = real && Math.hypot(ball.x - hole.cup.x, ball.z - hole.cup.z) * C.LONG_M < 12;
        if (tapIn && !onGreen(hole, ball)) return most;
        /* Everything seatFor reads that is not the seat itself is set aside
           and put back: the flinch, the speed pull, the chase and windup
           weights, and the bank lift's spring, which a seatFor outside
           updateCamera restarts from wherever it is asked (easedLift). */
        var keep = { yaw: c.yaw, pitch: c.pitch, kick: c.kick, pull: c.speedPull,
                     chase: R.chase ? R.chase.w : 0, shortW: R.shortCam ? R.shortCam.w : 0,
                     wind: R.windup ? R.windup.w : 0,
                     lift: R.liftS ? { y: R.liftS.y, v: R.liftS.v } : null, dt: R.seatDt };
        c.yaw = yaw; c.kick = 0; c.speedPull = 0; R.seatDt = 0;
        if (R.chase) R.chase.w = 0;
        if (R.shortCam) R.shortCam.w = 0;
        if (R.windup) R.windup.w = 0;
        _fitCam.fov = R.camera.fov; _fitCam.aspect = R.camera.aspect;
        _fitCam.near = R.camera.near; _fitCam.far = R.camera.far;
        _fitCam.updateProjectionMatrix();
        var top = hole.cup.y + (tapIn ? 0 : real ? C.REAL_PIN_M / C.LONG_M : F.TOP);
        var p = most, fits = false, best = most;
        for (; p > F.MIN; p -= 0.02) {
            c.pitch = p;
            seatFor(hole, ball, _fitSeat);
            /* Flatter is lower, and lower is into whatever stands behind the
               ball: a bunker's face, a dune. Once the eye or its line to the
               ball would be in the ground, it goes no flatter. */
            if (!fitClear(hole, _fitSeat, tapIn ? 0.4 : hole.bakedThings ? 0.3 : 1)) break;
            best = p;
            _fitCam.position.set(_fitSeat.px, _fitSeat.py, _fitSeat.pz);
            _fitCam.lookAt(_fitSeat.tx, _fitSeat.ty, _fitSeat.tz);
            _fitCam.updateMatrixWorld();
            _fitP.set(hole.cup.x, top, hole.cup.z).project(_fitCam);
            if (_fitP.z < 1 && _fitP.y <= ndc) { fits = true; break; }
        }
        c.yaw = keep.yaw; c.pitch = keep.pitch; c.kick = keep.kick; c.speedPull = keep.pull;
        if (R.chase) R.chase.w = keep.chase;
        if (R.shortCam) R.shortCam.w = keep.shortW;
        if (R.windup) R.windup.w = keep.wind;
        R.liftS = keep.lift; R.seatDt = keep.dt;
        return fits ? p : best;
    }
    function fitClear(hole, s, share) {
        var scale = G3.sizes(hole).fitClear * share;
        for (var i = 1; i <= 10; i++) {
            var k = i / 10, g = P.surfaceTop(hole, s.tx + (s.px - s.tx) * k, s.tz + (s.pz - s.tz) * k);
            if (g && s.ty + (s.py - s.ty) * k < g.y + (0.25 + 0.35 * k) * scale) return false;
        }
        return true;
    }

    /* How much of the flinch a hole gets: all of it on a lane, LONG_CAM.PUNCH
       of it on a long hole, where a lunge at the ball and back at the strike
       is one more zoom under the chase (v1.249.0). */
    function punchOf(hole) {
        if (!G3.longHole(hole)) return 1;
        return C.LONG_CAM.PUNCH === undefined ? 1 : C.LONG_CAM.PUNCH;
    }

    /* The world's ground under a seat that has left the hole's own (batch
       7, Wool on the Thorn: "camera drops if you zoom all the way back").
       A forged hole's grid is all the ground the game knows; behind the tee
       it ran three units, and the seat at the far end of the zoom stood
       thirteen back, down among the moor's heather, which the world draws
       but nothing here had heard of. Asked of the world itself
       (backdrop.mjs → floorAt), only for a seat off the grid, on a cell of
       FLOOR_CELL units, remembered for the hole, and at most one new cell a
       frame (a raycast into a world is milliseconds): until a cell is known
       the seat is as it was, and the lerp smooths the lift when it comes.
       Null where there is nothing to ask. */
    var FLOOR_CELL = 1.5, WORLD_CLEAR = 1.2;
    function worldFloor(hole, x, z) {
        var B = G3.backdrop;
        if (!R.live || !R.place || !R.place.grid || !hole.edge || !B || !B.floorAt) return null;
        var eg = hole.edge;
        if (x >= eg.x0 && x <= eg.x1 && z >= eg.z0 && z <= eg.z1) return null;
        if (R.floorFor !== hole) { R.floorFor = hole; R.floors = {}; R.floorTop = null; }
        var key = Math.round(x / FLOOR_CELL) + ',' + Math.round(z / FLOOR_CELL);
        if (key in R.floors) return R.floors[key];
        if (R.floorAsked === R.frameNo) return null;
        R.floorAsked = R.frameNo;
        if (R.floorTop === null) {
            var G = R.place.grid, top = -Infinity;
            for (var i = 0; i < G.h.length; i++) if (G.h[i] > top) top = G.h[i];
            R.floorTop = top + 12;
        }
        var y = null;
        try { y = B.floorAt(R.place, Math.round(x / FLOOR_CELL) * FLOOR_CELL, Math.round(z / FLOOR_CELL) * FLOOR_CELL, R.floorTop); } catch (e) { y = null; }
        R.floors[key] = y;
        return y;
    }

    /* The seat lifted until it stands WORLD_CLEAR over the world's ground,
       and its line to the ball clears SIGHT_CLEAR over it wherever that line
       is off the hole's own ground — the moor's heather stood between the
       far seat and the ball. Each point is a worldFloor cell, so the lift
       arrives over a few frames as the cells are learned. */
    var SIGHT_T = [0.12, 0.25, 0.4, 0.55, 0.7], SIGHT_CLEAR = 0.5;
    function worldSight(hole, px, py, pz, bx, by, bz) {
        if (!R.live || !R.place || !R.place.grid || !hole.edge) return py;
        var f = worldFloor(hole, px, pz), i, t, x, z;
        if (f !== null && py < f + WORLD_CLEAR) py = f + WORLD_CLEAR;
        for (i = 0; i < SIGHT_T.length; i++) {
            t = SIGHT_T[i];
            x = px + (bx - px) * t; z = pz + (bz - pz) * t;
            f = worldFloor(hole, x, z);
            if (f === null) continue;
            // The line at t is py + (by - py)·t: high enough when that clears the floor.
            var need = (f + SIGHT_CLEAR - by * t) / (1 - t);
            if (need > py) py = need;
        }
        return py;
    }

    /* …and where lifting it would stand it on its head, the seat comes in
       towards the ball instead. The Nave's tee is cut into the head wall of a
       trench, and the seat behind it, lifted over the wall, looked straight
       down at the ball with none of the hole in the picture (the owner, 2/10:
       "Camera is broken"). The furthest seat along the same line that looks
       down no steeper than SEAT_STEEP is taken, or failing that the least
       steep one. */
    var SEAT_STEEP = Math.tan(0.62), _seat = { x: 0, y: 0, z: 0 };
    function worldSeat(hole, px, py, pz, bx, by, bz) {
        var full = worldSight(hole, px, py, pz, bx, by, bz);
        _seat.x = px; _seat.y = full; _seat.z = pz;
        if (full <= py + 0.01) return _seat;
        var back = Math.sqrt((px - bx) * (px - bx) + (pz - bz) * (pz - bz)), best = (full - by) / Math.max(back, 0.01);
        // Never flatter than the seat was asked to be: a view the player tilted down stays down.
        var most = Math.max(SEAT_STEEP, (py - by) / Math.max(back, 0.01));
        for (var k = 0.9; k > 0.25 && best > most + 0.001; k -= 0.1) {
            var x = bx + (px - bx) * k, y = by + (py - by) * k, z = bz + (pz - bz) * k;
            var up = worldSight(hole, x, y, z, bx, by, bz), s = (up - by) / Math.max(back * k, 0.01);
            if (s < best) { best = s; _seat.x = x; _seat.y = up; _seat.z = z; }
        }
        return _seat;
    }

    /* On the green of a real course the seat comes in on the ball, the line
       and the hole (CONFIG.GREEN_SEAT). By where the ball lies, not by the
       club, so the camera already walks up to this seat after a chip. */
    function onGreen(hole, ball) {
        var on = P.surfaceTop(hole, ball.x, ball.z);
        return !!on && !!on.pad && on.pad.kind === 'green';
    }
    function greenZoom(metres, blend) {
        var G = C.GREEN_SEAT, far = Math.min(1, Math.max(0, (metres - 12) / (G.OUT - 12)));
        return G.NEAR + (G.MID - G.NEAR) * blend + (1 - G.MID) * far;
    }

    /* How much of CONFIG.START_SEAT this lie gets: all of it on a long or a
       real hole, none on the green, which has the seat it had, nor where the
       tee asks for its own distance (`hole.back`). */
    function startIn(hole, ball) {
        return G3.longHole(hole) && !hole.back && !onGreen(hole, ball) ? 1 : 0;
    }

    // Whether what is under a point is a thing in the baked ground: a post a hair under its own top,
    // or a cell beside one, whose height is drawn up towards it.
    function bakedThing(hole, x, z) {
        var S = hole.solidGrid;
        if (!S) return false;
        var i = Math.round((x - S.x0) / S.d), k = Math.round((z - S.z0) / S.d);
        for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) if (S.on[(k + a) * S.nx + i + b] === -0.1) return true;
        return false;
    }

    function seatFor(hole, ball, out) {
        var c = R.cam;
        var yaw = (c.lock ? c.bearing : c.yaw) - c.view;
        var tx, ty, tz, px, py, pz, dist;
        var bx = (hole.bounds.minX + hole.bounds.maxX) / 2;
        var bz = (hole.bounds.minZ + hole.bounds.maxZ) / 2;

        if (c.mode === 'flight') {
            var fl = c.flight;
            var cosP = Math.cos(fl.pitch);
            px = fl.x; py = fl.y; pz = fl.z;
            tx = px + Math.sin(fl.yaw) * cosP * 10;
            ty = py + Math.sin(fl.pitch) * 10;
            tz = pz + Math.cos(fl.yaw) * cosP * 10;
            var fex = (hole.bounds.maxX - hole.bounds.minX) / 2;
            var fez = (hole.bounds.maxZ - hole.bounds.minZ) / 2;
            R.overRadius = Math.max(18, Math.hypot(fex, fez) * 1.12);
            R.overDist = Math.max(20, Math.hypot(px - bx, py, pz - bz));
            out.px = px; out.py = py; out.pz = pz;
            out.tx = tx; out.ty = ty; out.tz = tz;
            return out;
        }

        if (c.mode === 'editor') {
            tx = c.target ? c.target.x : bx;
            ty = c.target ? c.target.y : 0;
            tz = c.target ? c.target.z : bz;
            dist = c.dist !== undefined ? c.dist : 12;
            var pitch = c.pitch !== undefined ? c.pitch : 0.46;
            px = tx - Math.sin(c.yaw) * Math.cos(pitch) * dist;
            py = ty + Math.sin(pitch) * dist;
            pz = tz - Math.cos(c.yaw) * Math.cos(pitch) * dist;
            R.overDist = dist;
            R.overRadius = Math.max(10, dist * 0.6);
            out.px = px; out.py = py; out.pz = pz;
            out.tx = tx; out.ty = ty; out.tz = tz;
            return out;
        }

        if (c.mode === 'over') {
            // Tee to cup up the screen, whichever way the shot is turned, so
            // the map holds still while it is aimed on; the dial walks round it.
            return mapSeat(hole, ball,
                Math.atan2(hole.cup.x - hole.tee.x, hole.cup.z - hole.tee.z) - c.view, out);
        } else if (c.mode === 'demo') {
            /* Nobody is aiming, so nothing here is measured off the aim. The
               camera stands far enough back to hold the hole, turns round it
               on its own clock, and looks at the middle of it — except on a
               hole too long to hold, where the look point walks towards the
               ball by DEMO_CAM.FOLLOW and the shot stays in the frame. The
               walk is not smoothed here; updateCamera's lerp is what smooths
               every seat, and this is a seat like the others. */
            var D = C.DEMO_CAM, rm = foldRoom(hole);
            /* A folded hole is watched where it is drawn: to and fro along the
               flyover's own walk round it, from the end the flyover stops at,
               since from most of the way round its walls hide it. */
            if (rm) {
                G3.flyover.roomAt(rm, 0.5 + 0.5 * Math.cos(c.demoT * D.SPIN * 2 / rm.span), out);
                R.overDist = Math.hypot(out.px - out.tx, out.py - out.ty, out.pz - out.tz);
                R.overRadius = R.overDist * Math.tan(R.camera.fov * Math.PI / 360);
                return out;
            }
            var dex = (hole.bounds.maxX - hole.bounds.minX) / 2;
            var dez = (hole.bounds.maxZ - hole.bounds.minZ) / 2;
            var span = Math.hypot(dex, dez);
            var follow = Math.max(0, Math.min(D.FOLLOW, (span - D.HOLD) / D.SPAN));
            // What it is framing: the whole hole while it is watching the whole
            // hole, and the ball's own neighbourhood once it has started
            // following one — the two are the same question asked twice.
            var whole = Math.min(span * D.FIT, D.MAX_RADIUS);
            var shown = whole + (D.NEAR_RADIUS - whole) * (follow / D.FOLLOW);
            var dv = R.camera.fov * Math.PI / 360;
            var dh = Math.atan(Math.tan(dv) * R.camera.aspect);
            dist = shown / Math.tan(Math.min(dv, dh));
            R.overDist = dist;
            R.overRadius = shown;

            var spin = c.demoT * D.SPIN;
            tx = bx + (ball.x - bx) * follow;
            ty = ball.y * follow;
            tz = bz + (ball.z - bz) * follow;
            px = tx - Math.sin(spin) * Math.cos(D.TILT) * dist;
            py = ty + Math.sin(D.TILT) * dist;
            pz = tz - Math.cos(spin) * Math.cos(D.TILT) * dist;
        } else if (c.mode === 'side') {
            /* Square on to the shot. The camera looks at a point down the aim
               line rather than at the ball, so the ball sits at one edge of the
               frame and the ground it has to cross fills the rest — which is
               the whole reason to be over here.

               Which side it stands on is not arbitrary: the two candidates are
               mirror images, and the useful one is whichever is further out of
               the hole, so the view is across the course rather than through a
               rail. It only swaps when the other side is clearly better, or a
               slow turn of the aim would send the camera sweeping through the
               ball every time the choice tipped over.

               How far down the shot it looks is half way to the cup, near
               enough — but never further than the frame can actually hold at
               the distance the zoom has asked for. A portrait phone has less
               than half the horizontal angle a laptop does, and the choice
               there is between seeing less of the hole and seeing all of it as
               a smudge on the horizon. Less of it, then; the zoom is a scroll
               away for anyone who wants the rest. */
            dist = (c.dist + c.speedPull) * 1.25 * seatLook(hole);
            var sideV = R.camera.fov * Math.PI / 360;
            var sideH = Math.atan(Math.tan(sideV) * R.camera.aspect);
            var lead = Math.min(9, Math.max(3.5,
                Math.hypot(hole.cup.x - ball.x, hole.cup.z - ball.z) * 0.45));
            lead = Math.min(lead, Math.max(1.8, dist * Math.tan(sideH) * 0.95));
            /* The point it looks at is down the *aim*, because that is where
               the shot goes; where it stands to look at it is off the *view*,
               because that is the dial — and off the bearing rather than the
               aim when the camera is locked. With the dial straight and the
               lock off the two are the same angle and this is square across
               the shot, which is the seat it is; walk round, or lock and turn
               the shot, and it swings from there. */
            var ax = Math.sin(c.yaw), az = Math.cos(c.yaw);
            tx = ball.x + ax * lead;
            ty = ball.y + 0.7;
            tz = ball.z + az * lead;

            var perpX = Math.cos(yaw), perpZ = -Math.sin(yaw);   // the view, turned 90°
            var outward = (tx - bx) * perpX + (tz - bz) * perpZ;
            var want = outward >= 0 ? 1 : -1;
            if (c.sideSign !== want && Math.abs(outward) > 0.6) c.sideSign = want;

            dist -= c.kick * C.KICK * 4 * punchOf(hole);
            // Low: about fourteen degrees above the shot. Any higher and the
            // arc starts flattening into a plan view, which is the one thing
            // this seat exists not to be.
            px = tx + perpX * c.sideSign * dist;
            py = ty + dist * 0.25;
            pz = tz + perpZ * c.sideSign * dist;
        } else {
            /* Two things move the camera besides the player: it flinches when
               the ball is struck, and it drifts back as the ball gets quick, so
               a hard shot feels quick rather than merely distant. */
            var look = seatLook(hole);
            var real = G3.realHole(hole), start = startIn(hole, ball);
            if (real) {
                // Bring the smaller ball into view at address. Ease out from
                // a tap-in over 2–12 m and keep the full manual zoom-out.
                var metres = Math.hypot(ball.x - hole.cup.x, ball.z - hole.cup.z) * C.LONG_M;
                var blend = Math.min(1, Math.max(0, (metres - 2) / 10));
                var close = (0.115 + 0.065 * blend * blend * (3 - 2 * blend)) * C.REAL_M.SEAT;
                var green = onGreen(hole, ball);
                /* The zoom walks the seat back at an even rate, a pinch the
                   same share of the distance wherever it is, from the seat at
                   rest (the dial's 9) out to a camera tower REAL_ZOOM_M back.
                   It used to blend to the long game's seat over the last
                   stretch: a pinch that did nothing much and then threw the
                   camera 80 m back and 35 m up, over a course that looked a
                   model of itself (the owner, v1.422.0: "Makes everything look
                   unrealistic sometimes for the pinch to zoom"). */
                var rest = close * 9, span = Math.log(Math.max(1.01, C.REAL_ZOOM_M / C.LONG_M / rest)) / 15;
                look = rest * Math.exp(span * (c.dist - 9)) / Math.max(c.dist, 0.5);
                /* All of it at the zoom a hole starts at (16.5, game.js →
                   startZoom); none at the camera tower, and less than half
                   where the player has already come in to 9 or closer. */
                if (green) look *= Math.pow(greenZoom(metres, blend), c.dist > 16.5 ? Math.max(0, (24 - c.dist) / 7.5) :
                    0.45 + 0.55 * Math.max(0, (c.dist - 9) / 7.5));
                // Off it, all of START_SEAT there too, and none at 9 (no golfer) or at the tower.
                else start *= Math.max(0, 1 - Math.abs(c.dist - 16.5) / 7.5);
            } else if (c.dist > 9) start *= Math.max(0, (24 - c.dist) / 15);
            var nearer = Math.pow(C.START_SEAT.SHARE, start);
            look *= nearer;
            dist = (c.dist + c.speedPull - c.kick * C.KICK * 4 * punchOf(hole)) * look;
            /* Lifted by the hill in front of it, if there is one. See
               CONFIG.AIM_LOOK for why: a seat that looks a little over the
               ball is looking straight into the slope on a hole that climbs,
               and the sample is what keeps the answer honest on the thirty
               holes that do not climb at all.

               Never sampled past the cup, though. Ground behind the flag is
               not the shot, and on Switchback, a few units short of a green
               with a band of rock standing seven units behind it, sixteen
               ahead was the rock: the look went four units over the ball and
               the picture was sky (the owner: "next to ledge it points to the
               sky", v1.275.0). */
            var reach = C.AIM_LOOK;
            if (hole.cup) reach = Math.min(reach, Math.sqrt((hole.cup.x - ball.x) * (hole.cup.x - ball.x) +
                                                            (hole.cup.z - ball.z) * (hole.cup.z - ball.z)));
            var ahead = P.surfaceTop(hole, ball.x + Math.sin(yaw) * reach,
                                           ball.z + Math.cos(yaw) * reach);
            /* Nor is a spire on a trick hole (Hoodoo Bend): sixteen ahead of
               the tee is the rock the shot goes round, twelve units up, and
               the seat looked at that with the ball under the frame. */
            if (ahead && hole.trick && ahead.pad && ahead.pad.oob) ahead = null;
            /* Nor is a thing baked into the ground (portals.js → inside): the
               side of a galleon is not a hill, and the seat beside it looked
               at the sky over its rail with the ball under the frame. */
            if (ahead && bakedThing(hole, ball.x + Math.sin(yaw) * reach, ball.z + Math.cos(yaw) * reach)) ahead = null;
            var rise = ahead ? Math.max(0, ahead.y - ball.y) : 0;
            /* …and on a long hole, far from the green, it looks down the
               line rather than at the ball, from a little lower (the owner,
               v1.221.0, on three forged holes: "why does the starting camera
               look into the ground?" — at nine back and four up, looking at
               the ball, a fifty-unit hole was a frame of turf with the
               horizon at its top edge). Eased in by the ball's distance from
               the cup, so a putt is the seat it was. */
            var lead = seatLead(hole, ball), LS = C.LONG_SEAT;
            var svegCam = hole.estate && hole.estate.course === 'sveg';
            var greenLift = G3.longHole(hole) ? (LS.GREEN_LIFT || 0) * (1 - lead) : 0;
            /* On Home Turf the green's extra tilt gives way to a drag: added
               whole at the default pitch (0.46) and fading out as the player
               flattens the view, so the seat no longer stops 12° down near
               the green (the owner, 2026-12-18: "Can't tilt the camera more
               than this. Something is blocking me"). */
            if (real) greenLift *= Math.max(0, Math.min(1, c.pitch / 0.46));
            var drop = svegCam ? Math.min(0.84, LS.DROP + 0.24) : LS.DROP;
            var pitch = Math.min(1.25, c.pitch * (1 - drop * lead) + greenLift);
            // Leave room down the line, but never aim past the ball on a
            // steep bank (Sveg 5) or at the closest manual zoom.
            // The nearer seat takes its share of it, or the ball goes off the foot of the frame (Alpine 2).
            var tilt = Math.min(rise, C.AIM_RISE) * C.AIM_TILT * nearer;
            var by = ball.y + (real ? Math.min(dist * 0.18, dist * 0.105 + tilt) : 0.35 * look + tilt);
            /* A mini hole looks a little down the line too (CONFIG.MINI_LEAD).
               Looking straight at the ball put it mid-frame, and on a phone
               the half below it was the outside of the tee's own wall. */
            var down = LS.LEAD * look * lead;
            if (!hole.longGame && hole.cup) {
                down = Math.min(C.MINI_LEAD.MOST, C.MINI_LEAD.SHARE *
                    Math.hypot(hole.cup.x - ball.x, hole.cup.z - ball.z));
            }
            // …and a putt looks up the line, so the ball sits lower and the hole comes down from under the buttons.
            if (green) down = Math.max(down, Math.min(C.GREEN_SEAT.LEAD * dist, metres / C.LONG_M * 0.5));
            tx = ball.x + Math.sin(yaw) * down;
            ty = by;
            tz = ball.z + Math.cos(yaw) * down;
            // Never a point under the hill it is looking at: sightLift would
            // stand the seat on its head to see over it.
            var there = lead > 0 && !bakedThing(hole, tx, tz) ? P.surfaceTop(hole, tx, tz) : null;
            if (there) ty = Math.max(ty, there.y + 0.35 * look);
            var back = dist * Math.cos(pitch);
            px = ball.x - Math.sin(yaw) * back;
            py = ball.y + dist * Math.sin(pitch);
            pz = ball.z - Math.cos(yaw) * back;
            // The ball has to be seen over a bank behind it: the line to it, not to the lead.
            var up = Math.max(sightLift(hole, ball, ball.x, by, ball.z, px, py, pz), wallLift(hole, ball, px, py, pz));
            /* Among things baked into the ground (portals.js → inside) that bank is a cake eighteen high or a hedge
               alongside, and the seat stood on its head: straight down at the ball, no flag. There it comes in closer
               instead, until the line is clear, and rises THING_LIFT of its distance at the most. */
            if (hole.bakedThings && hole.longGame && !real) {
                var in1 = 1, most = THING_LIFT * dist, sy = Math.sin(pitch) * dist;
                while (up > most * in1 && in1 > 0.6) {
                    in1 -= 0.05;
                    px = ball.x - Math.sin(yaw) * back * in1; pz = ball.z - Math.cos(yaw) * back * in1; py = ball.y + sy * in1;
                    up = sightLift(hole, ball, ball.x, by, ball.z, px, py, pz);
                }
                up = Math.min(up, most * in1);
            }
            /* Between four walls (Storm the Castle's yard, `hole.seatRoom`) the seat stood outside them and looked at
               stone. It comes in along its own line until it is in the room with the ball. */
            var room = hole.seatRoom, share = 1;
            if (room && ball.x > room.x0 && ball.x < room.x1 && ball.z > room.z0 && ball.z < room.z1) {
                var rx = px - ball.x, rz = pz - ball.z;
                if (rx) share = Math.min(share, ((rx > 0 ? room.x1 : room.x0) - ball.x) / rx);
                if (rz) share = Math.min(share, ((rz > 0 ? room.z1 : room.z0) - ball.z) / rz);
                share = Math.max(0.25, share);
                px = ball.x + rx * share; pz = ball.z + rz * share;
            }
            // Nor behind a dinosaur's leg, a tower's foot or a chessman: closer to the ball instead.
            if (hole.remix) {
                var near = clearOfThings(hole, ball.x, ball.z, px, ball.y, pz);
                px = ball.x + (px - ball.x) * near; pz = ball.z + (pz - ball.z) * near;
            }
            py += easedLift(up);
            /* A long hole's look is never higher than the eye. At the foot of a
               climb the rise ahead (AIM_RISE) tipped the seat back until the
               picture was sky and the ball was under it: the far bank of Mara
               Crossing, where every second shot comes to rest. */
            if (hole.longGame && !real) ty = Math.min(ty, py);
            // …and never inside the world drawn round a sculpted hole, nor looking at the ball through it, where its own ground has run out (worldFloor).
            var ws = worldSeat(hole, px, py, pz, ball.x, by, ball.z);
            px = ws.x; py = ws.y; pz = ws.z;
            // Zoomed in and dragged flat, the seat was in the green.
            if (real) {
                var turf = turfAt(hole, px, pz, Math.max(py, ball.y) + 0.5, 0.05);
                if (turf !== null) py = Math.max(py, turf + EYE_FLOOR);
            }
            /* The backswing (`R.windup`, from game.js → setWindup). The owner, on
               the follow camera: "perhaps when you start the stroke you can start
               to align the camera with a better start position". Everything
               the chase does in its first second — drop back to DIST, come
               down to UP over the ball, stop looking down the line and look
               at the ball — is done instead while the club goes back, by the
               windup's weight. A strike from a full pull then has nothing
               left for the chase to blend: it starts where it would have got
               to. A pull let go of without a shot eases back. Long holes, the
               follow seat, and only with no chase on. */
            var ww = R.windup ? R.windup.w : 0;
            if (ww > 0.001 && !R.chase && !R.shortCam && G3.longHole(hole)) {
                var LC = C.LONG_CAM;
                var wpx = ball.x - Math.sin(yaw) * LC.DIST, wpz = ball.z - Math.cos(yaw) * LC.DIST;
                var wpy = ball.y + LC.UP;
                var wun = P.surfaceTop(hole, wpx, wpz);
                if (wun && wpy < wun.y + LC.CLEAR) wpy = wun.y + LC.CLEAR;
                wpy += sightLift(hole, ball, ball.x, ball.y, ball.z, wpx, wpy, wpz);
                px += (wpx - px) * ww; py += (wpy - py) * ww; pz += (wpz - pz) * ww;
                tx += (ball.x - tx) * ww; ty += (ball.y - ty) * ww; tz += (ball.z - tz) * ww;
            }
            /* The follow seat as it is, before the chase: what the chase's
               eye walks to after the landing (watchChase). updateCamera's
               own asking only. */
            /* Coming down from above (LONG_CAM.ABOVE, render.js → stepAbove):
               after a long shot the seat stands ABOVE units higher, and comes
               down to the address once the ball is at rest. updateCamera's own
               asking only, so the turn to the cup fits its pitch to the seat
               it will end at. */
            if (R.seatDt && R.above) py += R.above.lift;
            if (R.seatDt) {
                var RS = R.rawSeat || (R.rawSeat = {});
                RS.px = px; RS.py = py; RS.pz = pz;
            }
            // A long shot in the air is the chase's, by its weight (watchChase).
            var ch = R.chase;
            /* Blended from, while a riding chase's ball is up, is the seat as
               it stood at the strike carried along with the ball — not the
               seat worked out afresh: that one re-aims at the hill ahead as
               the ball leaves it (`rise`), and blended in over the chase's
               first third of a second it was a dip in the view. */
            if (ch && ch.rides && ch.w > 0 && ch.out < 0) {
                px = ball.x + ch.ox; py = ball.y + ch.oy; pz = ball.z + ch.oz;
                tx = ball.x + ch.lx; ty = ball.y + ch.ly; tz = ball.z + ch.lz;
            }
            if (ch && ch.w > 0) {
                if (ch.rides && ch.out >= 0 && ch.seatA !== undefined) {
                    var r0 = Math.hypot(ch.px - ball.x, ch.pz - ball.z);
                    var r1 = Math.hypot(px - ball.x, pz - ball.z);
                    var r = r1 + (r0 - r1) * ch.w;
                    var a = ch.seatA + (ch.orbA - ch.seatA) * ch.w;
                    px = ball.x + Math.sin(a) * r;
                    pz = ball.z + Math.cos(a) * r;
                    py += (ch.py - py) * ch.w;
                } else {
                    px += (ch.px - px) * ch.w; py += (ch.py - py) * ch.w; pz += (ch.pz - pz) * ch.w;
                }
                var lk = ch.lk === undefined ? 0 : ch.lk;
                tx += (ball.x + ch.lx * lk - tx) * ch.w;
                ty += (ball.y + ch.ly * lk - (ch.drop || 0) - ty) * ch.w;
                tz += (ball.z + ch.lz * lk - tz) * ch.w;
            }
            // A short-game shot near the hole on a long hole stays planted and
            // frames the cup and ball together (watchShort). During hand-off
            // (sc.out >= 0), blend in cylindrical coordinates around the ball
            // so a 180° overshoot orbits smoothly round the green instead of
            // cutting a chord across the ball.
            var sc = R.shortCam;
            if (sc && sc.w > 0) {
                if (sc.out >= 0 && sc.orbA !== undefined) {
                    var r1 = Math.hypot(px - ball.x, pz - ball.z);
                    var r = r1 + (sc.orbR - r1) * sc.w;
                    var a = sc.seatA + (sc.orbA - sc.seatA) * sc.w;
                    px = ball.x + Math.sin(a) * r;
                    pz = ball.z + Math.cos(a) * r;
                    var turnShare = Math.min(1, Math.abs(sc.orbA - sc.seatA) / Math.PI);
                    var arcPeak = C.LONG_CAM.STEADY ? 0 : (C.LONG_CAM.SHORT_ARC || 0) * (0.5 + 0.5 * turnShare);
                    var arcLift = Math.sin(sc.w * Math.PI) * arcPeak;
                    py += (sc.py - py) * sc.w + arcLift;
                } else {
                    px += (sc.px - px) * sc.w; py += (sc.py - py) * sc.w; pz += (sc.pz - pz) * sc.w;
                }
                tx += (sc.tx - tx) * sc.w; ty += (sc.ty - ty) * sc.w; tz += (sc.tz - tz) * sc.w;
            }
        }

        out.px = px; out.py = py; out.pz = pz;
        out.tx = tx; out.ty = ty; out.tz = tz;
        return out;
    }

    /* The intro sweep, while one is running. It writes the smoothed pair
       directly rather than easing towards them, because the path is already
       smooth and a lerp on top of it would lag the whole move by a beat.

       Two things fall out of writing them rather than skipping them. The sweep
       can be cut off at any frame — game.js does it on the first press of
       anything — and the camera simply carries on from wherever it had got to,
       easing back to the seat on the same lerp every other frame uses; there
       is no hand-off to write. And when it runs to the end there is nothing to
       ease at all: the last key *is* the seat, and the ease has taken the
       speed to nothing by the time it arrives.

       `lift` is what the air is told about it — see atmosphere(). A camera
       thirty units up is looking through fog chosen for one standing on the
       green, and the map already has the machinery for exactly that. */
    function flyCamera(hole, ball, dt) {
        var f = R.fly;
        G3.flyover.retarget(f.plan, _seat);
        /* The end of it is wiped, not flown (the owner, v1.188.0: the cut
           should be "two renders going away at the same time"). At the cut
           — the end of the orbit, or the last key on a world's line (flyover.js → held) —
           the camera is still travelling; that frame is held for game.js to
           take a picture of (`snapWanted`), and from the next the camera is
           the incoming shot: a short push in on to the seat, while the
           picture of the outgoing one slides away behind a moving edge
           (game.js → syncWipe). A skip goes the same way, quicker. */
        if (f.arrive) return arriveCamera(f, dt);
        if (f.snap) {
            // The picture is taken after the frame that asked for it; a page
            // with nobody to take it (the tools) waits a few frames at most.
            if (R.snapReady || ++f.snap > 3) { startArrival(f); return arriveCamera(f, 0); }
        } else {
            f.t += dt;
            var cut = f.plan.cut === undefined ? f.plan.dur : f.plan.cut;
            if (f.skip || f.t >= cut) {
                f.snap = 1;
                R.snapWanted = true;
                R.snapReady = false;
            }
        }

        var pose = G3.flyover.at(f.plan, f.t);
        R.smooth.pos.set(pose.px, pose.py, pose.pz);
        R.smooth.target.set(pose.tx, pose.ty, pose.tz);
        R.smooth.started = true;
        R.camera.position.copy(R.smooth.pos);
        R.camera.lookAt(R.smooth.target);
        // Which way the picture is moving across the screen, for the wipe to
        // carry the outgoing shot on that way: off the ball, frame to frame.
        R.camera.updateMatrixWorld();
        _iv.set(ball.x, ball.y, ball.z).project(R.camera);
        if (_iv.z < 1) {
            if (f.bx !== undefined && Math.abs(_iv.x - f.bx) > 1e-4) f.drift = _iv.x > f.bx ? 1 : -1;
            f.bx = _iv.x;
        }

        var over = pose.py - flyGround(hole, pose.px, pose.pz, ball.y);
        f.lift = Math.max(0, Math.min(C.FLY.AIR_MAX,
            (over - C.FLY.AIR_FROM) / C.FLY.AIR_SPAN));
        // What the fog has to be pushed past, in the terms atmosphere() reads:
        // how far this frame is looking, and how wide the hole is.
        R.overDist = Math.hypot(pose.px - pose.tx, pose.py - pose.ty, pose.pz - pose.tz);
        R.overRadius = Math.hypot(hole.bounds.maxX - hole.bounds.minX,
                                  hole.bounds.maxZ - hole.bounds.minZ) / 2;
        return true;
    }

    function flyGround(hole, x, z, fallback) {
        var s = P.surfaceTop(hole, x, z);
        return s ? s.y : fallback;
    }

    /* The walk round a folded hole (flyover.js → room), for this hole, this
       shape of screen, and the title card along the bottom of the demo's. */
    var _room = null, _roomP = new THREE.Vector3();
    function foldRoom(hole) {
        if (!R.fold.on || !hole.faces || !G3.flyover) return null;
        var demo = R.cam.mode === 'demo', asp = Math.round(R.camera.aspect * 50) / 50;
        if (_room && _room.hole === hole && _room.demo === demo && _room.asp === asp) return _room.room;
        var up = Math.tan(26 * Math.PI / 180);      // the mini lens at rest
        _room = { hole: hole, demo: demo, asp: asp, room: G3.flyover.room(hole, hole.tee, function (x, y, z) {
            R.foldPoint(x, y, z, _roomP);
            return [_roomP.x, _roomP.y, _roomP.z];
        }, { up: up, across: up * asp, low: demo ? C.DEMO_CAM.ROOM_LOW : 0 }) };
        return _room.room;
    }
    /* Whether the camera is already where the hole is drawn, so the fold must
       leave it alone (render.js → foldCamera): on that walk, but not at the
       seat the flyover wipes to, which is on the net like any other. */
    function onDrawn() {
        if (R.fly) return R.fly.arrive ? R.cam.mode === 'demo' : !!R.fly.plan.room;
        return R.cam.mode === 'demo' && !R.drop && !R.dive && !R.replay && !R.lap;
    }
    DW.onDrawn = onDrawn;

    /* A flyover for this hole, from the seat the camera is about to take up.
       Refused rather than half-started if the pieces are not there: the module
       is optional in the way every other one here is, and a page that failed to
       load it should still play. */
    function startFlyover(hole, ball) {
        if (!R.ready || !G3.flyover) return false;
        seatFor(hole, ball, _seat);
        /* A tour hole gets the tour's sweep, and — when its world is up and
           drawn — the world's own flight line (flyover.js → worldLine).
           Not where the place says `flyLine: false`: along the line the
           world is not cut (stepPlace), and where the line runs behind a
           wall while the camera looks at the hole, the hole is drawn over
           the wall (Three Doors Down, the owner: "on intro sequence there
           is some clipping"). The orbit keeps the cut. */
        var walk = foldRoom(hole), opts = walk ? { room: walk } : null;
        if (hole.worldId) {
            opts = { tour: true, line: null };
            var B = G3.backdrop;
            if (R.place && R.place.flyLine !== false && R.live && B && B.line) {
                try { opts.line = B.line(R.place, R.placeSeat, 360); } catch (e) { opts.line = null; }
            }
            // A forged hole rides in forwards on that line, as Endless and Portals do (flyover.js → worldRide).
            if (hole.forge) opts.ride = true;
            // …and a hole can have its own flight written out (flyover.js → flown).
            if (hole.flight && R.live) opts.flight = hole.flight;
        }
        R.fly = { plan: G3.flyover.plan(hole, ball, _seat, opts), t: 0, lift: 0 };
        return true;
    }

    /* Skipped, it ends the way it ends on its own — the wipe on to the
       seat — only quicker (WIPE.QUICK), from wherever it had got to. A skip
       in the middle of the wipe finishes it. */
    function skipFlyover() {
        var f = R.fly;
        if (!f) return false;
        if (f.arrive) { landFlyover(); return true; }
        if (!f.snap) { f.skip = true; f.quick = true; }
        return true;
    }

    /* The incoming shot: from the seat pulled back along its own line by
       WIPE.PULL and lifted by WIPE.LIFT, pushing in on to it over the wipe
       and slowing to rest exactly there — so when the wipe is gone there is
       nothing left to ease. */
    function startArrival(f) {
        var W = C.FLY.WIPE;
        var dx = _seat.px - _seat.tx, dy = _seat.py - _seat.ty, dz = _seat.pz - _seat.tz;
        var dist = Math.hypot(dx, dy, dz) || 1;
        f.arrive = { t: 0, dur: f.quick ? W.QUICK : W.TIME,
                     ox: dx * W.PULL, oy: dy * W.PULL + dist * W.LIFT, oz: dz * W.PULL };
        R.wipe = { t: 0, dur: f.arrive.dur, dir: f.drift || -1 };
        R.snapWanted = false;
        R.snapReady = false;
    }

    function arriveCamera(f, dt) {
        var a = f.arrive;
        a.t += dt;
        var u = Math.min(1, a.t / a.dur), k = (1 - u) * (1 - u);   // slowing all the way in
        R.smooth.pos.set(_seat.px + a.ox * k, _seat.py + a.oy * k, _seat.pz + a.oz * k);
        R.smooth.target.set(_seat.tx, _seat.ty, _seat.tz);
        R.smooth.started = true;
        R.camera.position.copy(R.smooth.pos);
        R.camera.lookAt(R.smooth.target);
        f.lift = 0;
        if (u >= 1) R.fly = null;
        return true;
    }

    // The camera on the seat, now, and the sweep over: a skip in the wipe.
    function landFlyover() {
        R.fly = null;
        R.smooth.pos.set(_seat.px, _seat.py, _seat.pz);
        R.smooth.target.set(_seat.tx, _seat.ty, _seat.tz);
        R.smooth.started = true;
        if (R.camera) {
            R.camera.position.copy(R.smooth.pos);
            R.camera.lookAt(R.smooth.target);
        }
        R.wipe = null;
        R.snapWanted = R.snapReady = false;
    }

    /* ── the wipe ────────────────────────────────────────────────────────

       The film cut where the next scene comes in behind an edge crossing the
       screen and the last one goes out ahead of it, both moving: the
       renderer keeps how far through it is and which way it goes (`dir`,
       the way the outgoing picture was already moving across the screen);
       game.js keeps the picture of the outgoing shot and paints it. */
    var _iv = new THREE.Vector3();
    function stepWipe(dt) {
        var w = R.wipe;
        if (!w) return;
        w.t += dt;
        if (w.t >= w.dur) R.wipe = null;
    }

    function wipe() { return R.wipe; }

    /* The ball put back (game.js → dropBack: out of play, water, stuck).
       It used to be eased back to like any other move of the seat, and the
       seat had just jumped the length of the shot: the camera flew twenty
       units back up the hole in half a second, turning as it went, at fifty
       units a second at its fastest (the owner's phone, the Pop-Up Book:
       "very jarring … gives you motion sickness"). Now it is the intro's
       cut: the frame is held and photographed, and the next is a short push
       in on to the seat at the tee while that picture slides away (the
       wipe). A drop that leaves the seat close by is eased to as before. */
    function dropTo() {
        if (!R.ready || !R.camera || !R.smooth.started) return false;
        var m = R.cam.mode;
        if (m !== 'follow' && m !== 'side') return false;
        R.chase = null; R.shortCam = null; R.above = null; R.lookSpring = null; R.launch = null; R.liftS = null;
        R.drop = { snap: 1 };
        R.snapWanted = true;
        R.snapReady = false;
        return true;
    }

    // Where a drop would go, while the penalty card is up (game.js), and the
    // stops on the line back it can be slid to; null hides both.
    function markDrop(spot, line) {
        if (G3.groundfx && R.hole) G3.groundfx.dropMark(R.hole, spot, line);
    }

    /* The ball lifted on to the drop's line (game.js → penBall). Whatever the
       shot left the camera doing — a chase, the short-game look, which holds
       still over a splash — is let go, so it comes to the ball on the stop
       like to any ball at rest, and follows it along the line. */
    function lineCam() {
        R.chase = null; R.shortCam = null; R.above = null; R.lookSpring = null; R.launch = null; R.liftS = null;
    }

    function dropCamera(dt) {
        var d = R.drop, W = C.FLY.WIPE;
        if (!d.arrive) {
            var far = Math.hypot(R.smooth.pos.x - _seat.px, R.smooth.pos.y - _seat.py, R.smooth.pos.z - _seat.pz);
            if (far < 3) { R.drop = null; R.snapWanted = false; return false; }
            if (!(R.snapReady || ++d.snap > 3)) {
                // Held, for the picture.
                R.camera.position.copy(R.smooth.pos);
                R.camera.lookAt(R.smooth.target);
                return true;
            }
            var dx = _seat.px - _seat.tx, dy = _seat.py - _seat.ty, dz = _seat.pz - _seat.tz;
            var dist = Math.hypot(dx, dy, dz) || 1;
            d.arrive = { t: 0, dur: W.TIME, ox: dx * W.PULL, oy: dy * W.PULL + dist * W.LIFT, oz: dz * W.PULL };
            R.wipe = { t: 0, dur: W.TIME, dir: -1 };
            R.snapWanted = false;
            R.snapReady = false;
            dt = 0;
        }
        var a = d.arrive;
        a.t += dt;
        var u = Math.min(1, a.t / a.dur), k = (1 - u) * (1 - u);
        R.smooth.pos.set(_seat.px + a.ox * k, _seat.py + a.oy * k, _seat.pz + a.oz * k);
        R.smooth.target.set(_seat.tx, _seat.ty, _seat.tz);
        R.camera.position.copy(R.smooth.pos);
        R.camera.lookAt(R.smooth.target);
        if (u >= 1) R.drop = null;
        return true;
    }

    function flying() { return !!R.fly; }

    /* ── the victory lap ──────────────────────────────────────────────────

       The ball is down and nobody is aiming any more, so the seat behind it
       has nothing left to show. The camera lets go of it, backs out and up
       from the cup to a circle sized off the hole, and goes round — looking
       at the flag, with the ground round the green and whatever the world is
       beyond it in the picture. The owner: "a bit slower and a bigger arc,
       showing a bit more of the surrounding views, like a victory lap".

       It eases towards its pose rather than writing it, so it can start from
       wherever the camera happened to be (the seat, a replay's cup camera)
       with nothing to hand over; and it keeps turning until the next hole is
       built (buildHole clears it) or the dive takes over — which starts from
       its angle and its pace, so the one move carries on into the other. */
    var _lp = new THREE.Vector3(), _lt = new THREE.Vector3(), _lf = new THREE.Vector3();
    // `near`: somebody is celebrating at { x, y, z }, so go round them instead, close enough to see, this way (`dir`, ±1).
    function startLap(hole, near) {
        if (!R.ready || !hole || !R.camera) return false;
        if (R.cam.mode === 'demo' || R.cam.mode === 'editor' || R.cam.mode === 'flight') return false;
        var L = C.LAP, cup = hole.cup, p = R.camera.position;
        var top = R.cupTop === undefined ? cup.y : R.cupTop;
        var dx = p.x - cup.x, dz = p.z - cup.z, r0 = Math.sqrt(dx * dx + dz * dz);
        if (r0 < 0.05) { dx = hole.tee.x - cup.x; dz = hole.tee.z - cup.z; r0 = 0; }
        var len = Math.hypot(cup.x - hole.tee.x, cup.z - hole.tee.z);
        var rad = Math.max(L.R_MIN, Math.min(L.R_MAX, len * L.SHARE));
        /* Round towards the middle of the hole rather than out past its edge,
           so the first of the turn is back over the course just played. */
        var cx = (hole.bounds.minX + hole.bounds.maxX) / 2 - cup.x;
        var cz = (hole.bounds.minZ + hole.bounds.maxZ) / 2 - cup.z;
        var side = dz * cx - dx * cz;
        R.lap = {
            t: 0, w: 0, dir: side < 0 ? -1 : 1, chk: 0, want: 1, frac: 1,
            th: Math.atan2(dx, dz), r0: Math.max(r0, 1), y0: p.y,
            rad: rad, top: top,
            y1: top + Math.max(L.UP_MIN, Math.min(L.UP_MAX, rad * L.UP)),
            up: near ? L.NEAR.LOOK_UP : L.LOOK_UP, near: !!near
        };
        R.lap.x = cup.x; R.lap.z = cup.z;
        if (near) {
            var l = R.lap, N = L.NEAR;
            l.x = near.x; l.z = near.z; l.top = near.y;
            l.rad = N.RAD;
            l.y1 = near.y + N.UP;
            l.dir = near.dir;
            // From behind the ball, so the flag it went to is beyond them.
            l.th = Math.atan2(near.x - cup.x, near.z - cup.z);
            l.sx = Math.cos(l.th) * near.dir * N.ASIDE;
            l.sz = -Math.sin(l.th) * near.dir * N.ASIDE;
            l.here = false;
            l.from = p.clone();
            l.eye = R.smooth.started ? R.smooth.target.clone() : new THREE.Vector3(cup.x, top, cup.z);
        }
        return true;
    }
    /* On the cup until the ball has dropped, then a cut to the golfer, which is
       also what comes after a replay (`stopReplay`). A glide from one to the
       other turns half round over empty grass. */
    function lapNear(hole, l, dt) {
        var N = C.LAP.NEAR;
        l.t += dt;
        if (!l.here && l.t < N.WATCH) {
            _lp.copy(l.from); _lt.copy(l.eye);
            lapSet(l, dt);
            return true;
        }
        if (!l.here) { l.here = true; R.smooth.started = false; }
        l.th += l.dir * N.SPIN * dt;
        var x = l.x + Math.sin(l.th) * l.rad, z = l.z + Math.cos(l.th) * l.rad, g = P.surfaceTop(hole, x, z);
        _lp.set(x, g ? Math.max(l.y1, g.y + N.CLEAR) : l.y1, z);
        _lt.set(l.x + l.sx, l.top + l.up, l.z + l.sz);
        lapReach(l, _lf.set(l.x, l.top + l.up, l.z), dt);
        lapSet(l, dt);
        return true;
    }
    // Drawn in in front of whatever stands between `from` and where the lap wants to be.
    function lapReach(l, from, dt) {
        var L = C.LAP;
        l.chk -= dt;
        if (l.chk <= 0) { l.chk = L.PROBE; l.want = reach(from, _lp); }
        l.frac += (l.want - l.frac) * Math.min(1, dt * (l.want < l.frac ? L.PULL_IN : L.PULL_OUT));
        if (l.frac < 0.999) _lp.sub(from).multiplyScalar(l.frac).add(from);
    }
    function lapSet(l, dt) {
        var k = 1 - Math.pow(C.LAP.EASE, dt);
        if (!R.smooth.started) { R.smooth.pos.copy(_lp); R.smooth.target.copy(_lt); }
        R.smooth.pos.lerp(_lp, k);
        R.smooth.target.lerp(_lt, k);
        R.smooth.started = true;
        R.camera.position.copy(R.smooth.pos);
        R.camera.lookAt(R.smooth.target);
        R.overDist = R.smooth.pos.distanceTo(R.smooth.target);
        R.overRadius = l.rad;
    }
    function lapCamera(hole, dt) {
        var l = R.lap, L = C.LAP, cup = hole.cup;
        if (l.near) return lapNear(hole, l, dt);
        l.t += dt;
        var a = Math.min(1, l.t / L.RISE), e = a * a * a * (a * (a * 6 - 15) + 10);
        var b = Math.min(1, l.t / L.SPIN_IN);
        l.w = L.SPIN * b * b * (3 - 2 * b);
        l.th += l.dir * l.w * dt;
        var r = l.r0 + (l.rad - l.r0) * e;
        var x = cup.x + Math.sin(l.th) * r, z = cup.z + Math.cos(l.th) * r;
        var y = l.y0 + (l.y1 - l.y0) * e;
        var g = P.surfaceTop(hole, x, z);
        if (g && y < g.y + L.CLEAR) y = g.y + L.CLEAR;
        _lp.set(x, y, z);
        _lt.set(cup.x, l.top + l.up * e, cup.z);
        lapLook(hole, l, dt);
        /* And never behind something. A windmill, a castle or a cliff can
           stand on the circle, so a ray goes out from over the cup to where
           the lap wants to be — a few times a second, not every frame — and
           the camera is drawn in in front of the first thing it meets, quick
           to come in and slow to go back out, the way a boom camera does. */
        lapReach(l, _lf.set(cup.x, l.top + 0.6, cup.z), dt);
        lapSet(l, dt);
        return true;
    }
    function stopLap() { R.lap = null; }

    /* A world event with a `look` — a point in the world's own coordinates —
       is something too big or too high for the lap to have in its picture:
       Dry Dock's Moon lifting off its blocks is a hundred units past the cup
       and most of fifty up. While it plays, the lap gives up its circle and
       stands low behind the cup with the cup at the bottom of the frame and
       the thing itself above it, and eases back on to the circle after. */
    var _kp = new THREE.Vector3(), _kt = new THREE.Vector3();
    function lapLook(hole, l, dt) {
        var ev = R.place && R.place.event, B = G3.backdrop;
        if (!ev || !ev.look || !R.eventFired || !B || !B.toHole) return;
        if (!l.look) {
            var v = B.toHole(R.place, R.placeSeat, ev.look);
            if (!v) return;
            var cup = hole.cup, dx = v.x - cup.x, dz = v.z - cup.z, d = Math.sqrt(dx * dx + dz * dz) || 1;
            dx /= d; dz /= d;
            var back = Math.max(7, Math.min(12, l.rad * 0.7));
            l.look = {
                t: 0, hold: (ev.secs || 5) + C.LAP.LOOK_HOLD,
                pos: new THREE.Vector3(cup.x - dx * back, l.top + 2.6, cup.z - dz * back),
                // a third of the way up to it from the cup: the cup low in the
                // picture and the thing filling the rest
                at: new THREE.Vector3(cup.x + (v.x - cup.x) * 0.22, l.top + (v.y - l.top) * 0.3, cup.z + (v.z - cup.z) * 0.22)
            };
        }
        var k = l.look;
        k.t += dt;
        var a = Math.min(1, k.t / C.LAP.LOOK_IN), b = Math.min(1, Math.max(0, (k.t - k.hold) / C.LAP.LOOK_OUT));
        var f = a * a * (3 - 2 * a) * (1 - b * b * (3 - 2 * b));
        if (f <= 0) return;
        // Ground and things in the way are the probe's, after this.
        _kp.copy(k.pos); _kt.copy(k.at);
        _lp.lerp(_kp, f); _lt.lerp(_kt, f);
    }

    /* How much of the way from `from` to `to` is clear of the hole: 1 for
       all of it, else the share up to just short of the first thing in the
       way. The first stretch is ignored, which is the pin and the flag. */
    function reach(from, to) {
        if (!R.holeGroup) return 1;
        _rayDir.subVectors(to, from);
        var len = _rayDir.length();
        if (len < 1) return 1;
        _rayDir.multiplyScalar(1 / len);
        _ray.set(from, _rayDir);
        _ray.far = len + 0.7;
        var hits = _ray.intersectObject(R.holeGroup, true), i;
        for (i = 0; i < hits.length; i++) {
            if (hits[i].distance > 0.9 && solid(hits[i].object)) {
                return Math.max(0.2, Math.min(1, (hits[i].distance - 0.7) / len));
            }
        }
        return 1;
    }
    /* Something a camera would be seen to go through: a drawn mesh, every
       parent of it shown, that writes depth. Not a particle — a raycaster
       gives Points a unit of thickness, and a world's bubbles under a
       hidden parent held the lap a yard off the cup. */
    function solid(o) {
        if (!o.isMesh) return false;
        var m = Array.isArray(o.material) ? o.material[0] : o.material;
        if (!m || m.visible === false || m.depthWrite === false || m.colorWrite === false) return false;
        for (var v = o; v; v = v.parent) if (!v.visible) return false;
        return true;
    }

    /* ── down the cup ─────────────────────────────────────────────────────

       Between two worlds of the tour the cup is the portal: the camera leaves
       wherever the victory lap had got to, arcs up over the green, and plunges
       straight down into the cup's black hole — reaching the rim first, and
       only then going on down into it while the full-screen black hole
       portal closes round the view.

       Radius closes to zero by OVER_AT while height crests at PEAK_AT, so by
       the time the camera tips over the crest it is directly above the cup and
       drops straight down the hole's axis — matching the approach-arch-plunge
       trajectory. A black hole shader disc opens in the cup below it, bending
       the green inward as the camera falls. */
    var _dv = new THREE.Vector3(), _dt = new THREE.Vector3();
    function startDive(hole, ball, onPortal, onDone) {
        if (!R.ready || !hole || !R.camera) return false;
        var D = C.DIVE, cup = hole.cup, top = R.cupTop === undefined ? cup.y : R.cupTop;
        var p0 = R.camera.position.clone();
        var t0 = R.smooth.started ? R.smooth.target.clone() : new THREE.Vector3(cup.x, cup.y, cup.z);
        var dx = p0.x - cup.x, dz = p0.z - cup.z, r0 = Math.sqrt(dx * dx + dz * dz);
        if (r0 < 1e-3) {
            // Already over it: come in along the line of play.
            dx = hole.tee.x - cup.x; dz = hole.tee.z - cup.z; r0 = 0;
        }
        var lap = R.lap;
        if (R.holeGroup && !R.diveBH) {
            var bhSize = 2.2;
            var bh = DW.blackHole({
                size: bhSize, hor: G3.holeR(hole) / bhSize, ring: (G3.holeR(hole) * 1.65) / bhSize,
                feed: 1.5, shade: 0.92, beam: 0.45, gain: 1.7, open: 0.01, order: 2
            });
            bh.rotation.x = -Math.PI / 2;
            bh.position.set(cup.x, top + 0.02, cup.z);
            R.holeGroup.add(bh);
            R.diveBH = bh;
        }
        R.dive = {
            t: 0,
            p0: p0, t0: t0, top: top,
            th0: Math.atan2(dx, dz), r0: r0,
            y0: p0.y,
            yPeak: Math.max(p0.y, top + 3.5) + D.RISE,
            yRim: top + D.RIM_Y,
            y1: top - D.INTO,
            dir: lap ? lap.dir : 1,
            w0: lap ? lap.dir * lap.w : 0,
            pinY: R.pin ? R.pin.position.y : 0,
            onPortal: onPortal || null,
            onDone: onDone || null,
            doneSent: false
        };
        R.lap = null;
        return true;
    }
    function diveCamera(hole, dt) {
        var d = R.dive, D = C.DIVE, cup = hole.cup;
        d.t = Math.min(D.DUR, d.t + dt);
        var u = d.t / D.DUR;
        var ru = Math.min(1, u / D.OVER_AT);
        var sr = ru * ru * ru * (ru * (ru * 6 - 15) + 10);
        var r = d.r0 * (1 - sr);
        var th = d.th0 + d.w0 * D.DUR * D.OVER_AT * (ru - ru * ru / 2) + d.dir * D.SWEEP * sr;
        var y;
        if (u <= D.PEAK_AT) {
            var pu2 = u / D.PEAK_AT;
            var sp = pu2 * pu2 * (3 - 2 * pu2);
            y = d.y0 + (d.yPeak - d.y0) * sp;
        } else if (u <= D.RIM_AT) {
            // The plunge: accelerating straight down to just over the rim…
            var fu = (u - D.PEAK_AT) / (D.RIM_AT - D.PEAK_AT);
            y = d.yPeak + (d.yRim - d.yPeak) * fu * fu * (0.35 + 0.65 * fu);
        } else {
            /* …then on down into the cup at the speed it arrived with,
               easing to rest deep inside it (a Hermite leg, its opening
               slope held to three times the drop so it never overshoots).
               The portal closes over this leg, not over the plunge: the
               camera is at the hole before the next world takes the view. */
            var iu = (u - D.RIM_AT) / (1 - D.RIM_AT), drop = d.yRim - d.y1;
            var m0 = Math.min(3 * drop, 2.65 * (d.yPeak - d.yRim) * (1 - D.RIM_AT) / (D.RIM_AT - D.PEAK_AT));
            var i2 = iu * iu, i3 = i2 * iu;
            y = d.yRim - ((-2 * i3 + 3 * i2) * drop + (i3 - 2 * i2 + iu) * m0);
        }
        var sx = Math.sin(th), cz = Math.cos(th);
        _dv.set(cup.x + sx * r, y, cup.z + cz * r);
        var a = Math.min(1, u / 0.52), e = a * a * (3 - 2 * a);
        // Always below the camera, so it still looks down once inside the cup.
        _dt.set(cup.x - sx * 0.05, Math.min(d.top, y) - 1.5, cup.z - cz * 0.05);
        R.smooth.pos.copy(_dv);
        R.smooth.target.copy(d.t0).lerp(_dt, e);
        R.smooth.started = true;
        R.camera.position.copy(R.smooth.pos);
        R.camera.lookAt(R.smooth.target);
        if (R.diveBH) {
            var bhOpen = DW.smooth01(u / 0.25);
            var bhGulp = DW.smooth01((u - 0.30) / 0.55);
            R.diveBH.material.uniforms.open.value = Math.max(0.01, bhOpen);
            R.diveBH.material.uniforms.gulp.value = bhGulp;
            /* Inside the cup the disc goes on down ahead of the camera,
               so what fills the view below the rim is still the black
               hole and not the underside of the green. */
            R.diveBH.position.y = Math.min(d.top + 0.02, y - 0.2);
        }
        if (R.pin && R.pin.visible) {
            /* Not drawn out but launched: a shudder on the pad, then away on
               a cubic, so it is crawling for a moment and gone the next,
               with a wobble and embers off its foot all the way up. */
            var pu = Math.min(1, u / D.PIN_BY), pe = pu * pu * pu;
            R.pin.position.y = d.pinY + D.PIN_LIFT * pe;
            R.pin.rotation.z = Math.sin(d.t * 47) * (pu < 0.15 ? 0.05 : 0.025);
            R.pin.rotation.x = -R.pinLean + Math.cos(d.t * 39) * 0.02;
            if (pu < 1) {
                var foot = R.pin.position;
                DW.burst(foot.x, foot.y, foot.z, 0xffb347, pu < 0.15 ? 2 : 4, 0.9 + pu * 1.6);
            } else {
                R.pin.visible = false;
            }
        }
        if (d.onPortal && u >= D.PORTAL_AT) {
            d.onPortal(DW.smooth01((u - D.PORTAL_AT) / (1 - D.PORTAL_AT)));
        }
        if (u >= 1 && !d.doneSent) {
            d.doneSent = true;
            if (d.onDone) d.onDone();
        }
        return true;
    }
    function diving() { return !!R.dive; }

    /* ── the ace replay's camera ──────────────────────────────────────────

       Two shots and one cut, the way a broadcast shows an ace. First the
       chase: behind the ball and above it, turning with it, on a lag long
       enough that the strike reads as the ball leaving the camera behind. Then,
       once replay.js says the ball is close, a hard cut to a seat beside the
       cup, looking back up the line the ball is coming in on, and holding
       there while it drops.

       game.js drives the tape and says when to cut; this only places the
       camera, the way flyCamera only places it for the intro. A cut is the one
       place anything here is chosen: replay.js offers seats best first and the
       first one that can see both the cup and the ball is taken. */
    var _ray = new THREE.Raycaster();
    var _rayFrom = new THREE.Vector3(), _rayDir = new THREE.Vector3();

    function startReplay(hole, ball) {
        if (!R.ready) return false;
        R.replay = { seat: null, head: Math.atan2(hole.cup.x - ball.x, hole.cup.z - ball.z), fresh: true };
        return true;
    }

    // Clear from `p` to the point (x, y, z)? Anything in the hole closer than
    // the last half unit is ignored: that is the pin, the cup and the ball
    // itself, all of which stand where the camera is looking. `pinOk`: the
    // flag is no blocker either — a camera looking down at the cup from above
    // sees past a strip of cloth, and the pin is what the picture is of.
    function onPin(o) {
        for (; o; o = o.parent) if (o === R.pin) return true;
        return false;
    }

    var clearSlack = 0.5;
    function clearTo(p, x, y, z, pinOk) {
        _rayFrom.set(p.x, p.y, p.z);
        _rayDir.set(x - p.x, y - p.y, z - p.z);
        var len = _rayDir.length();
        if (len < 1e-3) return true;
        _rayDir.multiplyScalar(1 / len);
        _ray.set(_rayFrom, _rayDir);
        _ray.far = len;
        var hits = _ray.intersectObject(R.holeGroup, true), i, o;
        for (i = 0; i < hits.length; i++) {
            o = hits[i].object;
            /* Particles are never in the way: the raycaster gives every point
               a pick radius of a unit, so a burst or a spray in the air read
               as a wall — and which seat the camera got depended on where the
               sparks happened to be. */
            if (o.isPoints || o.isSprite || o.isLine) continue;
            if (hits[i].distance < len - clearSlack && o.visible && !(pinOk && onPin(o))) return false;
        }
        return true;
    }

    function cutReplay(hole, ball) {
        if (!R.replay || !G3.replay) return;
        var seats = G3.replay.seats(hole, ball), i, s;
        clearSlack = G3.replay.tune(hole).CLEAR;
        R.replay.seat = seats[0];
        for (i = 0; i < seats.length; i++) {
            s = seats[i];
            if (clearTo(s, hole.cup.x, hole.cup.y + 0.3 * clearSlack, hole.cup.z) &&
                clearTo(s, ball.x, ball.y, ball.z)) { R.replay.seat = s; break; }
        }
        R.replay.fresh = true;
    }

    function stopReplay() {
        R.replay = null;
        if (R.lap && R.lap.near) { R.lap.t = C.LAP.NEAR.WATCH; R.lap.here = false; }
    }

    /* How high and how wide a celebration goes, in units off the lip: run
       once off-screen on a fixed seed, and kept, since it is the same answer
       every time it is asked. */
    var celeReach = {};
    function reachOf(id) {
        if (celeReach[id]) return celeReach[id];
        var seed = 12345, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        var fx = G3.celebrate.start(id, rnd), up = 0.5, side = 0.6, k, i, q, dur = 0;
        for (k = 0; k < 240; k++) {
            if (!G3.celebrate.step(fx, 1 / 40)) break;
            dur += 1 / 40;
            for (i = 0; i < fx.parts.length; i++) {
                q = fx.parts[i];
                if (q.oa < 0.1) continue;
                if (q.oy > up) up = q.oy;
                q = Math.sqrt(q.ox * q.ox + q.oz * q.oz);
                if (q > side) side = q;
            }
            for (i = 0; i < fx.props.length; i++) if (fx.props[i].oy + 1 > up) up = fx.props[i].oy + 1;
        }
        return (celeReach[id] = { up: Math.min(up, 7), side: Math.min(side, 5), dur: dur });
    }

    /* The ball has dropped in the replay and the celebration is going off:
       work out where the camera backs off to. Out from the cup through the
       seat it was in, far enough that the whole burst (reachOf) fits the frame
       on this screen's shape. Where something in the hole stands between
       there and the burst, the bearing turns a step at a time either way
       round the cup, then the distance comes in, until it is clear; a cup
       boxed in on every side keeps the seat it has. */
    var DROP_TURNS = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.5, -1.5, 2.1, -2.1, Math.PI];

    function replayDrop(hole) {
        var r = R.replay, RP = C.REPLAY;
        if (!r || !r.seat || !DW.celebrating() || !G3.celebrate) return;
        var cup = hole.cup, top = R.cupTop !== undefined ? R.cupTop : cup.y;
        var dx = r.seat.x - cup.x, dz = r.seat.z - cup.z, d = Math.sqrt(dx * dx + dz * dz) || 1;
        var head = Math.atan2(dx / d, dz / d);
        var reach = reachOf(R.cele.fx.id), M = RP.CELE_MARGIN;
        var vhalf = R.camera.fov * Math.PI / 360;
        var hhalf = Math.atan(Math.tan(vhalf) * R.camera.aspect);
        // The burst from the lip to its top, centred, and its width.
        var want = Math.max(reach.up * M / 2 / Math.tan(vhalf), reach.side * RP.CELE_SIDE * M / Math.tan(hhalf));
        // reachOf caches script units. Frame the smaller burst on Home Turf
        // without changing the wide shot on the other courses.
        var scale = G3.realHole(hole) ? R.cele.scale : 1;
        want = Math.min(RP.CELE_DIST_MAX, Math.max(RP.CELE_DIST_MIN, want)) * scale;
        var lift = Math.max(2.4, reach.up * 0.6) * scale;
        var look = { x: cup.x, y: top + reach.up * 0.45 * scale, z: cup.z }, k, j, a, dist, g, p = null;
        for (k = 0; k < 4 && !p; k++) {
            dist = Math.max(d, want * (1 - k * 0.15));
            for (j = 0; j < DROP_TURNS.length; j++) {
                a = head + DROP_TURNS[j];
                g = P.surfaceTop(hole, cup.x + Math.sin(a) * dist, cup.z + Math.cos(a) * dist);
                p = { x: cup.x + Math.sin(a) * dist, y: Math.max(g ? g.y : top, top) + lift, z: cup.z + Math.cos(a) * dist };
                if (clearTo(p, look.x, look.y, look.z, true) && clearTo(p, cup.x, top + 0.02, cup.z, true)) break;
                p = null;
            }
        }
        if (!p) return;
        r.wide = p;
        r.look = look;
        r.drop = 0;
        // A short burst gets a quick pull, or the camera arrives as it ends.
        r.ease = Math.max(0.6, Math.min(RP.CELE_EASE, reach.dur * 0.4));
    }

    function replaying() { return !!R.replay; }

    function replayCamera(hole, ball, dt) {
        var r = R.replay, RP = G3.replay.tune(hole);
        var px, py, pz;
        // A pipe on the way to an ace: the same cut to the sky portal the
        // shot had, until the cup seat takes over.
        if (R.warpCam && !r.seat) {
            var wc = R.warpCam;
            if (wc.cut) {
                R.smooth.pos.set(wc.px, wc.py, wc.pz);
                R.smooth.target.set(wc.tx, wc.ty, wc.tz);
                wc.cut = false;
            }
            R.smooth.pos.lerp(_camPos.set(wc.px, wc.py, wc.pz), 1 - Math.pow(0.004, dt));
            R.smooth.target.lerp(_camTarget.set(wc.tx, wc.ty, wc.tz), 1 - Math.pow(0.004, dt));
            r.head = Math.atan2(Math.sin(wc.w.yaw), Math.cos(wc.w.yaw));
            R.smooth.started = true;
            R.camera.position.copy(R.smooth.pos);
            R.camera.lookAt(R.smooth.target);
            return true;
        }
        // After the drop: ease from the seat out to the wide one (replayDrop).
        var w = 0;
        if (r.wide) {
            r.drop += dt;
            w = Math.min(1, r.drop / r.ease);
            w = w * w * (3 - 2 * w);
        }
        if (r.seat) {
            px = r.seat.x; py = r.seat.y; pz = r.seat.z;
            if (w > 0) {
                px += (r.wide.x - px) * w;
                py += (r.wide.y - py) * w;
                pz += (r.wide.z - pz) * w;
            }
        } else {
            // Turn with the ball while it is going somewhere; a ball crawling
            // up to the lip has no heading worth following.
            var v = Math.hypot(ball.vx, ball.vz);
            if (v > RP.TURN_V) {
                var want = Math.atan2(ball.vx, ball.vz);
                var d = want - r.head;
                d = Math.atan2(Math.sin(d), Math.cos(d));
                r.head += d * (1 - Math.pow(0.08, dt));
            }
            px = ball.x - Math.sin(r.head) * RP.BACK;
            pz = ball.z - Math.cos(r.head) * RP.BACK;
            py = ball.y + RP.UP;
            var top = P.surfaceTop(hole, px, pz);
            if (top && py < top.y + RP.LIFT) py = top.y + RP.LIFT;
        }
        // At the cup the ball is the subject but the cup is the story, so the
        // camera looks between them, and settles on the cup as the ball arrives.
        var tx = ball.x, ty = ball.y + RP.LOOK_UP, tz = ball.z;
        if (r.seat) {
            tx = (ball.x + hole.cup.x) / 2;
            ty = (ball.y + hole.cup.y) / 2 + RP.LOOK_UP;
            tz = (ball.z + hole.cup.z) / 2;
            if (w > 0) {
                tx += (r.look.x - tx) * w;
                ty += (r.look.y - ty) * w;
                tz += (r.look.z - tz) * w;
            }
        }
        if (r.fresh) {
            R.smooth.pos.set(px, py, pz);
            R.smooth.target.set(tx, ty, tz);
            r.fresh = false;
        } else {
            R.smooth.pos.lerp(_camPos.set(px, py, pz), 1 - Math.pow(0.004, dt));
            R.smooth.target.lerp(_camTarget.set(tx, ty, tz), 1 - Math.pow(0.00005, dt));
        }
        R.smooth.started = true;
        R.camera.position.copy(R.smooth.pos);
        R.camera.lookAt(R.smooth.target);
        return true;
    }

    /* Every camera path below goes through here, and two things are true of
       the picture whichever one ran (v1.353.0, the owner: "I want a smooth
       camera, that is always smooth"):

       - The eye and the look carry a velocity from frame to frame. The seat
         used to be chased by a plain lerp, which starts at full speed the
         frame the seat moves: a tap of the aim, Follow → Side → Map, the
         strike, each one a jolt to some fraction of a hundred units a
         second in one frame (measured: 6,000 u/s² on V). The seat is now
         chased by a critically damped spring (`seatSpring`) with the same
         lag on a steady move, so it gets going and comes to rest gently and
         never overshoots. A camera with its own path (the drop, the dive,
         the intro, the replay, the lap, the chase) hands its speed over, so
         the spring picks up where it left off rather than from a stop.
       - In a world under the sea the eye stays under the sea
         (`worldCeiling`): above the surface the world is a sheet of water
         seen from the wrong side, with the hole drawn over it. */
    var _prevEye = new THREE.Vector3(), _prevLook = new THREE.Vector3();
    /* The highest drawn ground at (x, z) and `r` round it, no higher than
       `ceil`: a round green is drawn a hair over where the ball rolls on it. */
    function turfAt(hole, x, z, ceil, r) {
        var best = null, i, t, y;
        for (i = 0; i < 5; i++) {
            t = P.surfaceUnder(hole, x + (i === 1 ? r : i === 2 ? -r : 0), z + (i === 3 ? r : i === 4 ? -r : 0), ceil);
            if (!t) continue;
            y = t.y + (t.pad && t.pad.inlay ? DW.discLift(t.pad) || DW.INLAY_LIFT : 0);
            if (best === null || y > best) best = y;
        }
        return best;
    }

    /* The near plane, brought in when the eye is close to the ground. At a
       fixed 0.1 it is 80 cm in front of a real course's camera, and with the
       view zoomed in on a putt and dragged flat its lower edge was under the
       green: the turf there was cut away and the pond, the bunkers and the
       backs of the banks showed through (the owner, 2026-12-23: "still able
       to see underneath something"). So it stops short of where the picture's
       lowest corner would meet the ground. 0.1 again once the eye is up, and
       further out high over a real course. */
    var NEAR = 0.1, NEAR_LEAST = 0.006, EYE_FLOOR = 0.015;
    function nearPlane(hole) {
        var cam = R.camera, e = cam.position, m = cam.matrixWorld.elements, want = NEAR;
        var turf = R.fold.on ? null : turfAt(hole, e.x, e.z, e.y + (G3.realHole(hole) ? 0.5 : 0), NEAR);
        if (turf !== null) {
            var t = Math.tan(cam.fov * Math.PI / 360);
            var down = m[9] + t * Math.abs(m[5]) + t * cam.aspect * Math.abs(m[1]);
            if (down > 0) want = Math.max(NEAR_LEAST, Math.min(NEAR, 0.7 * (e.y - turf) / down));
            /* High over a real course it goes out instead, to 1 at 40 units
               up. Depth is coarse that far off: seen from the overview, the
               fairways and the ground under them shared a depth, and the
               ground came through in pale specks. No crown reaches within a
               unit of an eye 12 up. */
            var up = e.y - turf;
            if (up > 12 && G3.realHole(hole)) want = Math.min(1, NEAR + (up - 12) * 0.032);
        }
        if (Math.abs(cam.near - want) > 0.02 * cam.near || (want === NEAR && cam.near !== NEAR)) {
            cam.near = want;
            cam.updateProjectionMatrix();
        }
    }

    function updateCamera(hole, ball, dt) {
        if (!R.smoothV) R.smoothV = { p: new THREE.Vector3(), t: new THREE.Vector3(), on: false };
        _prevEye.copy(R.smooth.pos); _prevLook.copy(R.smooth.target);
        var hadStarted = R.smooth.started;
        R.smoothV.on = false;
        placeCamera(hole, ball, dt);
        if (!R.smoothV.on) {
            /* Some other path placed it: read the speed it left at, so the
               spring takes over moving. A jump (a cut, a wipe, a new hole) is
               not a speed, and leaves it at rest. */
            var V = R.smoothV;
            if (hadStarted && dt > 0) {
                V.p.copy(R.smooth.pos).sub(_prevEye).multiplyScalar(1 / dt);
                V.t.copy(R.smooth.target).sub(_prevLook).multiplyScalar(1 / dt);
                if (V.p.length() > SEAT_CUT) V.p.setScalar(0);
                if (V.t.length() > SEAT_CUT) V.t.setScalar(0);
            } else { V.p.setScalar(0); V.t.setScalar(0); }
        }
        stepScreens(ball, dt);
        stepGhost(hole, ball, dt);
        stepPacer(ball, dt);
        var top = worldCeiling();
        R.ceilCut = 0;
        if (top !== null && R.camera.position.y > top - CEIL_SOFT) {
            /* A soft ceiling, not a wall: the eye is eased under the surface
               over the last CEIL_SOFT of it and can never reach it, so a seat
               that climbs past it slows into it rather than stopping dead.
               It comes down the line it is looking along, so the view keeps
               its angle and only stands nearer: the map of a hole under the
               sea is the same map, closer in, not a sudden look across. */
            var cp = R.camera.position, lt = R.smooth.target;
            var over = cp.y - (top - CEIL_SOFT);
            var want = top - CEIL_SOFT + CEIL_SOFT * (1 - Math.exp(-over / CEIL_SOFT)) * 0.85;
            if (cp.y - lt.y > 0.5 && want > lt.y + 0.5) {
                var f = (want - lt.y) / (cp.y - lt.y);
                cp.set(lt.x + (cp.x - lt.x) * f, want, lt.z + (cp.z - lt.z) * f);
            } else cp.y = Math.min(cp.y, want);
            R.camera.updateMatrixWorld();
            /* Brought in that close, what the world stands between the eye
               and what it looks at (the Nave's kelp, leaning over the trench)
               fills the map: stepPlace cuts the near half of the way away. */
            // Only on the map: behind the ball the near half is the ground
            // the ball is played over, which in a sculpted world is the world's.
            if (R.cam.mode === 'over') R.ceilCut = cp.distanceTo(lt);
        }
    }
    var SEAT_CUT = 60, CEIL_SOFT = 2.5, SEAT_FAR = 3;

    /* The hole height of the surface over a world under the sea, or null
       (backdrop.mjs → ceilAt). Only while the world is drawn. */
    function worldCeiling() {
        var B = G3.backdrop;
        if (!R.live || !R.place || !B || !B.ceilAt) return null;
        var y = null;
        try { y = B.ceilAt(R.place); } catch (e) { y = null; }
        return typeof y === 'number' && isFinite(y) ? y : null;
    }

    /* A critically damped spring from `cur` (speed `vel`) towards `want`,
       solved exactly over dt so no frame rate can make it ring. `w` is its
       stiffness: a lerp at rate λ trails a steady move by v/λ, and this
       spring by 2v/w, so w = 2λ keeps the lag the seat always had. */
    function seatSpring(cur, vel, want, w, dt) {
        if (!(dt > 0) || !(w > 0)) return;
        var e = Math.exp(-w * dt), ax = ['x', 'y', 'z'], i, a, x0, j;
        for (i = 0; i < 3; i++) {
            a = ax[i];
            x0 = cur[a] - want[a];
            j = (vel[a] + w * x0) * dt;
            cur[a] = want[a] + (x0 + j) * e;
            vel[a] = (vel[a] - w * j) * e;
        }
    }
    // The spring stiffness that trails a steady move as a lerp of this frame's k did.
    function springW(k, dt) {
        if (k >= 1 - 1e-9 || dt <= 0) return 1e4;
        return 2 * -Math.log(1 - k) / dt;
    }

    function placeCamera(hole, ball, dt) {
        // The demo's orbit is on its own clock rather than the world's: the
        // world stops for a moment every time the bot thinks, and a camera
        // that stopped with it would say so.
        if (R.cam.mode === 'demo') R.cam.demoT += dt;
        stepWindup(dt);
        R.seatDt = R.cam.mode === 'follow' && R.smooth.started ? dt : 0;
        seatFor(hole, ball, _seat);
        R.seatDt = 0;
        if (R.baySeatOn && R.bay) DW.bayEye(_seat);
        if (R.bayLook > 0 && R.bay) DW.bayLook(_seat, R.bayLook);
        if (R.bayHold) { _seat.px = R.bayHold.x; _seat.py = R.bayHold.y; _seat.pz = R.bayHold.z; }
        stepWipe(dt);
        R.camGap = Infinity;   // camSettled(): set below, only on the plain seat
        if (R.drop || R.dive || R.fly || R.replay || R.lap || R.loopCam || R.warpCam || R.cam.mode !== 'follow') R.dirMove = null;
        if (R.dirMove && trackCamera(hole, ball, dt)) return;
        if (R.drop && dropCamera(dt)) return;
        if (R.dive && diveCamera(hole, dt)) return;
        if (R.fly && flyCamera(hole, ball, dt)) return;
        if (R.replay && replayCamera(hole, ball, dt)) return;
        if (R.lap && lapCamera(hole, dt)) return;

        var px = _seat.px, py = _seat.py, pz = _seat.pz;
        var tx = _seat.tx, ty = _seat.ty, tz = _seat.tz;
        if (R.loopCam && R.cam.mode !== 'over' && R.cam.mode !== 'editor' && R.cam.mode !== 'flight') {
            loopSeat(R.loopCam, _seat);
            // Off the track, the ball is what is watched, not the empty loop.
            if (R.loopCam.hold < LOOP_HOLD) { _seat.tx = ball.x; _seat.ty = ball.y; _seat.tz = ball.z; }
            px = _seat.px; py = _seat.py; pz = _seat.pz;
            tx = _seat.tx; ty = _seat.ty; tz = _seat.tz;
        }
        if (R.warpCam && R.cam.mode !== 'over' && R.cam.mode !== 'editor' && R.cam.mode !== 'demo' && R.cam.mode !== 'flight') {
            var wc = R.warpCam;
            px = wc.px; py = wc.py; pz = wc.pz;
            tx = wc.tx; ty = wc.ty; tz = wc.tz;
            if (wc.cut) {
                R.smooth.pos.set(px, py, pz);
                R.smooth.target.set(tx, ty, tz);
                if (R.smoothV) { R.smoothV.p.setScalar(0); R.smoothV.t.setScalar(0); }
                wc.cut = false;
            }
        }

        /* A table played from one place (hole.stand): while the ball rolls the
           eye glides back to it and stays, so the bats are in the picture
           when the ball comes down to them. */
        if (R.standOn && hole.stand && R.cam.mode === 'follow') {
            var st = hole.stand;
            px = st.px; py = st.py; pz = st.pz;
            tx = st.tx; ty = st.ty; tz = st.tz;
        }

        if (!R.smooth.started || (R.cam.mode === 'editor' && R.cam.instant) || R.cam.mode === 'flight') {
            R.smooth.pos.set(px, py, pz);
            R.smooth.target.set(tx, ty, tz);
            R.smooth.started = true;
            if (R.cam.instant) R.cam.instant = false;
        } else {
            var k = 1 - Math.pow(0.0016, dt);   // frame-rate independent easing
            var kt = k;
            /* At the strike the seat lets go (launchLag): the eye and the look
               each ease on a slower base, mixed in by rate rather than by
               base so that half a lag is half as slow. */
            var lag = (R.cam.mode === 'follow' || R.cam.mode === 'side') && !R.warpCam && !R.loopCam &&
                !((R.chase || R.shortCam) && R.cam.mode === 'follow') ? launchLag() : 0;
            if (lag > 0) {
                var LC = C.LAUNCH_CAM, seatRate = Math.log(0.0016);
                k = 1 - Math.exp((seatRate + (Math.log(LC.POS) - seatRate) * lag) * dt);
                kt = 1 - Math.exp((seatRate + (Math.log(LC.LOOK) - seatRate) * lag) * dt);
            }
            /* The chase is smooth by construction, and a lerp on top of a
               seat moving at a drive's speed trails it by speed × the lag —
               a gap that shrinks as the ball slows, which is the lurch the
               chase is there to take out. So under it the eye is the seat. */
            var chased = (R.chase || R.shortCam) && R.cam.mode === 'follow' && !R.warpCam && !R.loopCam;
            if (chased && R.chase && R.chase.w > 0) {
                k += (1 - k) * R.chase.w;
                kt += (1 - kt) * R.chase.w;
            }
            /* …except that the eye and the look both ride a spring
               (LONG_CAM.SPRING) for as long as the chase is on. Made the seat outright, the look
               went from standing still to the ball's speed at the strike and
               on every bounce; and eased in by the lerp it first fell behind
               a ball four units away and then was snatched on to it as the
               chase took over: the view dipped and swung back up (the Pop-Up
               Book, "gives you motion sickness"). The spring is told how fast
               the seat's look is moving, so a ball in steady flight is looked
               at with no lag at all; what it takes out is only the change.
               The eye is on the same spring, or it rose and ran on with the
               ball a beat before the look did, which is the same dip. */
            if (chased) {
                var ride = R.chase && R.chase.rides && C.LONG_CAM.STEADY;
                _camTarget.set(tx, ty, tz); _camPos.set(px, py, pz);
                if (!R.lookSpring) R.lookSpring = {
                    t: springOf(ride ? R.smooth.target : _camTarget),
                    p: springOf(ride ? R.smooth.pos : _camPos)
                };
                if (ride) {
                    rideSpring(R.lookSpring.t, R.smooth.target, _camTarget, dt);
                    rideSpring(R.lookSpring.p, R.smooth.pos, _camPos, dt);
                } else {
                    var tw = R.shortCam && !R.chase ? C.LONG_CAM.SPRING : C.LONG_CAM.GAZE;
                    chaseSpring(R.lookSpring.t, R.smooth.target, _camTarget, dt, tw);
                    chaseSpring(R.lookSpring.p, R.smooth.pos, _camPos, dt, C.LONG_CAM.SPRING);
                }
            } else {
                R.lookSpring = null;
                /* A long way to go (V to another seat, a new address across
                   the green) is gone a long way at once at the spring's
                   ordinary stiffness: the view whipped round at 550°/s on
                   Follow → Side. So the further the seat is, the softer the
                   spring, by the square root, the same for the eye and the
                   look so the view turns as it travels; the steady lag of a
                   seat that is following something (a gap under SEAT_FAR) is
                   untouched. */
                _camPos.set(px, py, pz); _camTarget.set(tx, ty, tz);
                var gap = Math.max(R.smooth.pos.distanceTo(_camPos), R.smooth.target.distanceTo(_camTarget));
                var soft = gap > SEAT_FAR ? Math.sqrt(SEAT_FAR / gap) : 1;
                if (R.cam.hurry > 0) { R.cam.hurry -= dt; soft = Math.max(soft, MAP_SOFT); }
                if (R.cam.mode === 'over' && _mv.quick > 0) {
                    // Under two fingers the map goes where they go.
                    _mv.quick -= dt;
                    var stick = 1 - Math.exp(-30 * dt);
                    R.smooth.pos.lerp(_camPos, stick); R.smooth.target.lerp(_camTarget, stick);
                    R.smoothV.p.set(0, 0, 0); R.smoothV.t.set(0, 0, 0);
                } else {
                    seatSpring(R.smooth.pos, R.smoothV.p, _camPos, springW(k, dt) * soft, dt);
                    seatSpring(R.smooth.target, R.smoothV.t, _camTarget, springW(kt, dt) * soft, dt);
                }
                R.smoothV.on = true;
            }
            /* An eye left behind is not riding the seat, which keeps itself
               off the ground; a drive over a crest would otherwise drag it
               through the hill on the way to catching up. */
            /* Lifted, not lifted in one frame: under the chase nothing held
               the eye up, and the frame the chase let go this put it up four
               tenths of a unit at once on the Pop-Up Book's slope. It may
               not go nearer the ground than a sixth of the clearance. */
            if (lag > 0 || chased) {
                var under = P.surfaceTop(hole, R.smooth.pos.x, R.smooth.pos.z), CL = G3.realHole(hole) ? 0.18 : C.LAUNCH_CAM.CLEAR;
                if (under && R.smooth.pos.y < under.y + CL) {
                    R.smooth.pos.y += (under.y + CL - R.smooth.pos.y) * (1 - Math.pow(0.002, dt));
                    if (R.smooth.pos.y < under.y + CL / 6) R.smooth.pos.y = under.y + CL / 6;
                }
            }
        }
        R.camera.position.copy(R.smooth.pos);
        R.camera.lookAt(R.smooth.target);
        // The flight camera's bank (flightCam), only while a chase is on.
        if (!R.chase || !R.chase.fly || R.cam.mode !== 'follow') R.cam.roll = 0;
        if (R.cam.roll) R.camera.rotateZ(-R.cam.roll);
        capTurn(hole, dt);
        R.camera.updateMatrixWorld();
        /* How far the eye still has to travel to the seat, as a share of the
           seat's own reach — so the same reading means "arrived" on a putting
           green and on a par 5. A carried camera (loop, pipe) is never
           settled: the seat it is easing to is not the address. */
        if (!R.loopCam && !R.warpCam && !R.wipe && !R.shortCam) {
            var reach = Math.hypot(px - tx, py - ty, pz - tz) || 1;
            R.camGap = (R.smooth.pos.distanceTo(_camPos.set(px, py, pz)) +
                R.smooth.target.distanceTo(_camTarget.set(tx, ty, tz))) / reach;
        }
    }

    /* The camera director (director.js): the whole move of a shot, planned at
       the strike. game.js hands over the path flown ahead, how it ends, and
       which way the next shot will face; the next address is asked of
       seatFor, the way fitPitch asks it. Null, and the older cameras play,
       when it is off or the shot is not one it knows how to watch. */
    var _toSeat = {};
    function nextSeat(hole, ball, yaw, pitch) {
        var c = R.cam, keep = { yaw: c.yaw, pitch: c.pitch, view: c.view, kick: c.kick, pull: c.speedPull, chase: R.chase,
            short: R.shortCam, above: R.above, wind: R.windup, lift: R.liftS ? { y: R.liftS.y, v: R.liftS.v } : null, dt: R.seatDt };
        c.yaw = yaw; c.pitch = pitch; c.kick = 0; c.speedPull = 0;
        R.chase = R.shortCam = R.above = R.windup = null; R.seatDt = 0;
        try { seatFor(hole, ball, _toSeat); } finally {
            c.yaw = keep.yaw; c.pitch = keep.pitch; c.view = keep.view; c.kick = keep.kick; c.speedPull = keep.pull;
            R.chase = keep.chase; R.shortCam = keep.short; R.above = keep.above; R.windup = keep.wind; R.seatDt = keep.dt;
            if (keep.lift && R.liftS) { R.liftS.y = keep.lift.y; R.liftS.v = keep.lift.v; }
        }
        return { ex: _toSeat.px, ey: _toSeat.py, ez: _toSeat.pz, lx: _toSeat.tx, ly: _toSeat.ty, lz: _toSeat.tz };
    }
    function direct(q) {
        var LC = C.LONG_CAM, hole = q.hole, real = G3.realHole(hole), c = R.cam;
        R.dirMove = null;
        if (!G3.director || !LC.DIRECT || !G3.longHole(hole) || !R.smooth.started || c.mode !== 'follow' || c.lock || R.bay ||
            R.fly || R.dive || R.replay || R.lap || R.drop || (hole.loops && hole.loops.length) || (hole.warps && hole.warps.length && !hole.warps[0].sky)) return false;
        // A shot that goes down a rift is watched from the seat and then from the far end (watchWarp).
        if (hole.warps && hole.warps.length) for (var j = 1, a = q.path; j < a.n; j++) if (Math.abs(a.x[j] - a.x[j - 1]) + Math.abs(a.z[j] - a.z[j - 1]) > 4) return false;
        var e = R.smooth.pos, l = R.smooth.target, p = q.path, o = { x: p.x[0], y: p.y[0], z: p.z[0] }, last = p.n - 1;
        // Round the green it stands still and watches; a longer pitch is flown after.
        var m = hole.cup ? Math.hypot(o.x - hole.cup.x, o.z - hole.cup.z) * G3.distance.scale(hole) : Infinity;
        var putt = q.putt && LC.PUTT_FOLLOW, near = !putt && (q.putt || m < LC.DIRECTOR.WATCH.FROM);
        var tr = G3.director.plan({ path: p, end: q.end, putt: putt, watch: near, cup: hole.cup, rate: q.rate,
            from: { ex: e.x, ey: e.y, ez: e.z, lx: l.x, ly: l.y, lz: l.z },
            // Lost, it is walked up to on the line it was hit, until the drop; holed, it is left where it is for the lap.
            to: q.end === 'sunk' || q.end === 'moving' ? null :
                nextSeat(hole, { x: p.x[last], y: p.y[last], z: p.z[last] }, q.end === 'rest' ? q.yaw : c.yaw, q.end === 'rest' ? q.pitch : c.pitch),
            wide: real || hole.place ? 0 : LC.DIRECTOR.FAR, fov: R.camera.fov, aspect: R.camera.aspect, clear: real ? 0.18 : LC.CLEAR,
            ground: function (x, z) { var t = P.surfaceTop(hole, x, z); return t ? t.y : null; } });
        if (!tr) return false;
        var call = G3.replay && G3.replay.closeCall ? G3.replay.closeCall(p, hole) : null;
        R.dirMove = { tr: tr, hole: hole, world: q.world, path: p, yaw: q.yaw, out: {}, fix: null, rest: false,
            seen: { yaw: c.yaw, pitch: c.pitch, view: c.view, dist: c.dist }, call: call,
            close: real && call ? closeShot(hole, p, tr, q.rate, call) : null };
        R.chase = R.shortCam = R.above = null;
        return true;
    }
    /* The ball is down and the next shot faces `yaw` at `pitch`. Where that
       address differs at all from the planned one, the rest of the move
       takes the difference up. False if there is nothing to turn along. */
    function trackRest(ball, yaw, pitch) {
        var T = R.dirMove;
        if (!T || !T.tr.to) { R.dirMove = null; return false; }
        var D = G3.director, s = nextSeat(T.hole, ball, yaw, pitch), to = T.tr.to;
        var B = D.pose(s.ex, s.ey, s.ez, s.lx, s.ly, s.lz), f = (R.cam.shotT || 0) / T.tr.dt;
        T.fix = { at: Math.min(f, T.tr.n - 4), x: B.x - to.x, y: B.y - to.y, z: B.z - to.z, yaw: D.wrap(B.yaw - to.yaw), tilt: B.tilt - to.tilt, far: B.far - to.far };
        T.yaw = yaw; T.yawEnd = to.yaw + T.fix.yaw; T.rest = true;
        T.seen = { yaw: trackYaw(), pitch: pitch, view: R.cam.view, dist: R.cam.dist };
        return true;
    }
    // Still on where a short shot finished, before the walk to it.
    function holding() {
        var T = R.dirMove;
        // Nor in front of the close-up.
        return !!T && ((T.tr.hold > 0 && (R.cam.shotT || 0) < T.tr.hold) || (!!T.close && T.close.w > 0.25));
    }

    /* The close call, live (CONFIG.CLOSE_UP): a ball that will drop, knock on
       the cup or the flag, or only just miss is watched from beside the cup,
       slowed down. It is laid over the director's move rather than planned
       into it: the move goes on underneath on the ball's clock, and the view
       leaves it for the cup and comes back to it, blended in the same terms
       the director smooths (look, heading, tilt, distance), so the way back
       ends on the very address that was planned. From too far off it is a cut.
       It asks nothing of the player: the club going back or a hand on the
       camera lets go of it with the rest of the move. */
    function closeShot(hole, path, tr, rate, call) {
        var K = C.CLOSE_UP, RE = G3.replay;
        var cup = hole.cup, D = G3.director, M = C.LONG_M, i = Math.min(path.n - 1, Math.round(call.slow / path.dt)), k = i;
        // The line in: over the last of the way there.
        while (k > 0 && Math.hypot(path.x[k] - cup.x, path.z[k] - cup.z) * M < 0.3) k--;
        var line = Math.atan2(cup.x - path.x[k], cup.z - path.z[k]), o = D.sample(tr, call.slow, {});
        /* Which side: the way the view will turn afterwards anyway, so it never
           turns out only to come back; but a short putt from the side the
           golfer is not standing on, or they are in the way. +1 is the right. */
        var short = Math.hypot(path.x[0] - cup.x, path.z[0] - cup.z) * M < K.FEET_M;
        var free = G3.bag && G3.bag.address && G3.bag.address.lefty ? -1 : 1;
        var turn = tr.to ? tr.yawEnd - o.yaw : 0, side = short || Math.abs(turn) < 0.3 ? free : turn > 0 ? 1 : -1, seat = null, n, a, t, x, z, y;
        clearSlack = RE.tune(hole).CLEAR;
        for (n = 0; n < 4 && !seat; n++) {
            a = line + (n % 2 ? -side : side) * K.ANGLE * (n > 1 ? 1.7 : 1);
            x = cup.x - Math.sin(a) * K.DIST_M / M; z = cup.z - Math.cos(a) * K.DIST_M / M;
            t = P.surfaceTop(hole, x, z);
            y = Math.max(t ? t.y : cup.y, cup.y) + K.UP_M / M;
            if (clearTo({ x: x, y: y, z: z }, cup.x, cup.y + 0.3 * clearSlack, cup.z, true)) seat = { x: x, y: y, z: z };
        }
        if (!seat) return null;
        var far = Math.hypot(o.ex - seat.x, o.ey - seat.y, o.ez - seat.z) * M > K.CUT_M;
        return { call: call, seat: seat, back: 99, cut: far, from: Math.max(0.05, call.slow - (far ? 0.1 : K.IN) * rate), u: 0, v: 0, w: 0, yaw: null };
    }
    function closePace() {
        var T = R.dirMove;
        return T && T.call ? G3.replay.paceAt(T.call, R.cam.shotT || 0) : 1;
    }
    // The planned view `o`, moved over to the cup by as much as the moment asks.
    function closeUp(T, hole, ball, t, dt, o) {
        var K = C.CLOSE_UP, Z = T.close, D = G3.director, cup = hole.cup, s = Z.seat;
        if (t >= Z.from) Z.u = Z.cut ? 1 : Math.min(1, Z.u + dt / K.IN);
        if (!Z.call.sunk && t >= Z.call.done) Z.v = Math.min(1, Z.v + dt / K.OUT);
        var w = Z.w = ease5(Z.u) * (1 - ease5(Z.v));
        if (w <= 0) return;
        // Between the cup and the ball once it is there, and more on the ball the further off it is.
        var dx = ball.x - cup.x, dy = ball.y - cup.y, dz = ball.z - cup.z, m = Math.sqrt(dx * dx + dz * dz) * C.LONG_M;
        var k = 0.5 + 0.48 * m * m / (m * m + 0.6), B = D.pose(s.x, s.y, s.z, cup.x + dx * k, cup.y + dy * k, cup.z + dz * k);
        /* It comes in behind the ball rather than waiting by the hole: a ball
           rolling past a camera that stands there swung the view round after
           it at 150 degrees a second, and was out of the picture meanwhile. */
        var reach = Math.min(Math.max(0, m + K.BACK_M - K.DIST_M), K.FAR_M);
        Z.back = Math.min(Z.back, reach * reach / (reach + 0.25));
        var f = 1 + Z.back / K.DIST_M, sx = cup.x + (s.x - cup.x) * f, sz = cup.z + (s.z - cup.z) * f, sg = P.surfaceTop(hole, sx, sz);
        var sy = Math.max(s.y, (sg ? sg.y : s.y) + K.UP_M / C.LONG_M) + Z.back * 0.2 / C.LONG_M;
        B = D.pose(sx, sy, sz, B.x, B.y, B.z);
        var A = D.pose(o.ex, o.ey, o.ez, o.lx, o.ly, o.lz), d = D.wrap(B.yaw - A.yaw);
        // The same way round for the whole of it, whatever the move turns to underneath.
        Z.yaw = d = Z.yaw === null ? d : Z.yaw + D.wrap(d - Z.yaw);
        var yaw = A.yaw + d * w, tilt = A.tilt + (B.tilt - A.tilt) * w, r = Math.exp(A.far + (B.far - A.far) * w), h = Math.cos(tilt) * r;
        o.lx += (B.x - o.lx) * w; o.ly += (B.y - o.ly) * w; o.lz += (B.z - o.lz) * w;
        o.ex = o.lx - Math.sin(yaw) * h; o.ey = o.ly - Math.sin(tilt) * r; o.ez = o.lz - Math.cos(yaw) * h;
        o.fov *= 1 - w;
        var g = P.surfaceTop(hole, o.ex, o.ez);
        if (g && o.ey < g.y + 0.06) o.ey = g.y + 0.06;
    }
    /* On the water wheel (`hole.mill`) the planned view is a few units behind
       the ball, in among the spokes. It stands off towards the tee instead,
       with the whole wheel in the picture, and goes along beside the chute. */
    function millView(T, q, ball, dt, o) {
        var on = T.world.aboard, D = G3.director, A, B, u, w;
        T.mill = Math.max(0, Math.min(1, (T.mill || 0) + (on ? dt / 1.6 : ball.z > q.c1[2] + 6.5 || ball.z < q.c0[2] || !T.world.moving ? -dt / 1.8 : 0)));      // not back in through the trestles
        if (on || !T.millAt) T.millAt = { x: ball.x, y: ball.y, z: ball.z };
        if (!(w = ease5(T.mill))) return;
        // Out of the chute it stays by the end of it and turns after the ball.
        u = Math.max(0, Math.min(1, (T.millAt.z - q.c0[2]) / (q.c1[2] - q.c0[2])));
        B = D.pose(q.x + 6.2 - 0.4 * u, q.y + 4.6 + 4.2 * ease5(Math.min(1, u * 2)), q.z - 13 + 11 * u,
            q.x + (ball.x - q.x) * (0.55 + 0.45 * u), q.y + 3 + (ball.y - q.y - 3) * (0.45 + 0.55 * u), ball.z);
        A = D.pose(o.ex, o.ey, o.ez, o.lx, o.ly, o.lz);
        var yaw = A.yaw + D.wrap(B.yaw - A.yaw) * w, tilt = A.tilt + (B.tilt - A.tilt) * w, r = Math.exp(A.far + (B.far - A.far) * w), h = Math.cos(tilt) * r;
        o.lx += (B.x - o.lx) * w; o.ly += (B.y - o.ly) * w; o.lz += (B.z - o.lz) * w;
        o.ex = o.lx - Math.sin(yaw) * h; o.ey = o.ly - Math.sin(tilt) * r; o.ez = o.lz - Math.cos(yaw) * h;
    }
    /* With the dragon (`hole.ryu`): along the same line a little way back, off
       its side and over it, so that it never looks through rock the dragon has
       not flown past. It stays where the ball was let go until it is down. */
    var _rv = [0, 0, 0], _rn = [0, 0, 0];
    function ryuView(T, hole, ball, dt, o) {
        var on = T.world.aboard, q = hole.ryu, D = G3.director, L = P.ryuTrack(q), A, B, w, s, x, z, d, u;
        T.up = Math.max(0, Math.min(1, (T.up || 0) + (on && on.t > 0.5 ? dt / 1.3 : -dt / 1.6)));
        if (on) T.upAt = on.t;
        if (!(w = ease5(T.up)) || T.upAt === undefined) return;
        s = P.ryuHead(q, T.upAt); P.ryuAt(L, Math.max(L.rest - 3, s - 9), _rv); P.ryuAt(L, Math.max(L.rest - 1, s - 6), _rn);
        x = _rn[0] - _rv[0]; z = _rn[2] - _rv[2]; d = Math.hypot(x, z) || 1;
        // Close in behind it where it goes low, which is under the bridge.
        u = Math.max(0, Math.min(1, (_rv[1] - 1) / 5));
        B = D.pose(_rv[0] - z / d * (1.2 + 4.8 * u), _rv[1] + 1.1 + 3.7 * u, _rv[2] + x / d * (1.2 + 4.8 * u), ball.x, ball.y + 0.9, ball.z);
        A = D.pose(o.ex, o.ey, o.ez, o.lx, o.ly, o.lz);
        var yaw = A.yaw + D.wrap(B.yaw - A.yaw) * w, tilt = A.tilt + (B.tilt - A.tilt) * w, r = Math.exp(A.far + (B.far - A.far) * w), h = Math.cos(tilt) * r;
        o.lx += (B.x - o.lx) * w; o.ly += (B.y - o.ly) * w; o.lz += (B.z - o.lz) * w;
        o.ex = o.lx - Math.sin(yaw) * h; o.ey = o.ly - Math.sin(tilt) * r; o.ez = o.lz - Math.cos(yaw) * h;
    }
    /* On the Dala horse (`hole.dala`): from the tee's side all the way, so
       its gallop and its leap are seen from the side it is painted on. */
    function dalaView(T, hole, ball, dt, o) {
        var on = T.world.aboard, D = G3.director, A, B, w, g, u;
        T.up = Math.max(0, Math.min(1, (T.up || 0) + (on ? dt / 0.8 : -dt / 1.8)));
        // Smoothed, or the picture would hop with it.
        if (on) { u = T.upAt; g = 1 - Math.exp(-dt * 3.5); if (!u || on.t < 0.1) T.upAt = [ball.x, ball.y, ball.z]; else { u[0] += (ball.x - u[0]) * Math.min(1, g * 2); u[1] += (ball.y - u[1]) * g; u[2] += (ball.z - u[2]) * Math.min(1, g * 2); } }
        if (!(w = ease5(T.up)) || !T.upAt) return;
        g = on ? 0 : 1 - w; u = T.upAt;
        B = D.pose(17 + (u[0] - 17) * 0.55, u[1] + 2.8, u[2] - 18, u[0] + (ball.x - u[0]) * g, u[1] - 0.8 + (ball.y - u[1] + 0.8) * g, u[2] + (ball.z - u[2]) * g);
        A = D.pose(o.ex, o.ey, o.ez, o.lx, o.ly, o.lz);
        var yaw = A.yaw + D.wrap(B.yaw - A.yaw) * w, tilt = A.tilt + (B.tilt - A.tilt) * w, r = Math.exp(A.far + (B.far - A.far) * w), h = Math.cos(tilt) * r;
        o.lx += (B.x - o.lx) * w; o.ly += (B.y - o.ly) * w; o.lz += (B.z - o.lz) * w;
        o.ex = o.lx - Math.sin(yaw) * h; o.ey = o.ly - Math.sin(tilt) * r; o.ez = o.lz - Math.cos(yaw) * h;
        g = P.surfaceTop(hole, o.ex, o.ez);
        if (g && o.ey < g.y + 0.8) o.ey = g.y + 0.8;
    }
    /* With the mole (`hole.delver`): from behind and above, over the ridge it
       throws up, and close enough to see its face at both ends. */
    function delverView(T, hole, ball, dt, o) {
        var on = T.world.aboard, q = hole.delver, D = G3.director, A, B, w, p, g, u;
        T.up = Math.max(0, Math.min(1, (T.up || 0) + (on ? dt / 0.7 : -dt / 1.8)));
        if (on) T.upT = on.t;
        if (!(w = ease5(T.up)) || T.upT === undefined) return;
        p = P.delverAt(hole, P.delverRun(q, T.upT)); u = P.delverUp(q, T.upT);
        g = on ? 0 : 1 - w;
        // The bends of its line are its own: the camera goes up the middle.
        B = D.pose(q.x + (p[0] - q.x) * 0.5 + 4, p[1] + 6.2 - 0.9 * u, p[2] - 15.5, p[0] + (ball.x - p[0]) * g, p[1] + 1 + 1.4 * u + (ball.y - p[1] - 2.4) * g, p[2] + (ball.z - p[2]) * g);
        A = D.pose(o.ex, o.ey, o.ez, o.lx, o.ly, o.lz);
        var yaw = A.yaw + D.wrap(B.yaw - A.yaw) * w, tilt = A.tilt + (B.tilt - A.tilt) * w, r = Math.exp(A.far + (B.far - A.far) * w), h = Math.cos(tilt) * r;
        o.lx += (B.x - o.lx) * w; o.ly += (B.y - o.ly) * w; o.lz += (B.z - o.lz) * w;
        o.ex = o.lx - Math.sin(yaw) * h; o.ey = o.ly - Math.sin(tilt) * r; o.ez = o.lz - Math.cos(yaw) * h;
        g = P.surfaceTop(hole, o.ex, o.ez);
        if (g && o.ey < g.y + 0.8) o.ey = g.y + 0.8;
    }
    /* With the wild geese (`hole.goose`): along their own line, some way
       behind the white one, a little above and outside the bend. */
    function gooseView(T, hole, ball, dt, o) {
        var on = T.world.aboard, q = hole.goose, D = G3.director, A, B, w, p, c, g, s;
        T.up = Math.max(0, Math.min(1, (T.up || 0) + (on ? dt / 0.9 : -dt / 2)));
        if (on) T.upT = on.t;
        if (!(w = ease5(T.up)) || T.upT === undefined) return;
        s = P.gooseRun(q, T.upT); p = P.gooseAt(q, s); c = P.gooseAt(q, s - 21);
        g = on ? 0 : 1 - w;
        // The chord across a bend is short: never nearer than eighteen.
        var cx = c[0] + c[4] * 5 - p[0], cz = c[2] - c[3] * 5 - p[2], far = Math.max(1, 18 / Math.hypot(cx, cz));
        B = D.pose(p[0] + cx * far, Math.max(c[1], p[1]) + 5.5, p[2] + cz * far, p[0] + (ball.x - p[0]) * g, p[1] + 1.6 + (ball.y - p[1] - 1.6) * g, p[2] + (ball.z - p[2]) * g);
        A = D.pose(o.ex, o.ey, o.ez, o.lx, o.ly, o.lz);
        var yaw = A.yaw + D.wrap(B.yaw - A.yaw) * w, tilt = A.tilt + (B.tilt - A.tilt) * w, r = Math.exp(A.far + (B.far - A.far) * w), h = Math.cos(tilt) * r;
        o.lx += (B.x - o.lx) * w; o.ly += (B.y - o.ly) * w; o.lz += (B.z - o.lz) * w;
        o.ex = o.lx - Math.sin(yaw) * h; o.ey = o.ly - Math.sin(tilt) * r; o.ez = o.lz - Math.cos(yaw) * h;
        g = P.surfaceTop(hole, o.ex, o.ez);
        if (g && o.ey < g.y + 0.8) o.ey = g.y + 0.8;
    }
    /* With the frog (`hole.frog`): from the tee's side, far enough back for
       its whole face, and along with it over to the other lake. */
    function frogView(T, hole, ball, dt, o) {
        var on = T.world.aboard, q = hole.frog, D = G3.director, A, B, w, p, g;
        T.up = Math.max(0, Math.min(1, (T.up || 0) + (on ? dt / 0.7 : -dt / 1.8)));
        if (on) T.upT = on.t;
        if (!(w = ease5(T.up)) || T.upT === undefined) return;
        p = P.frogAt(q, T.upT);
        g = on ? 0 : 1 - w;
        B = D.pose(p[0] + 6.5, q.y + 5.6 + (p[1] - q.y) * 0.35, p[2] - 21, p[0] + (ball.x - p[0]) * g, p[1] + 2.6 + (ball.y - p[1] - 2.6) * g, p[2] + (ball.z - p[2]) * g);
        A = D.pose(o.ex, o.ey, o.ez, o.lx, o.ly, o.lz);
        var yaw = A.yaw + D.wrap(B.yaw - A.yaw) * w, tilt = A.tilt + (B.tilt - A.tilt) * w, r = Math.exp(A.far + (B.far - A.far) * w), h = Math.cos(tilt) * r;
        o.lx += (B.x - o.lx) * w; o.ly += (B.y - o.ly) * w; o.lz += (B.z - o.lz) * w;
        o.ex = o.lx - Math.sin(yaw) * h; o.ey = o.ly - Math.sin(tilt) * r; o.ez = o.lz - Math.cos(yaw) * h;
        g = P.surfaceTop(hole, o.ex, o.ez);
        if (g && o.ey < g.y + 0.8) o.ey = g.y + 0.8;
    }
    /* At the giant's feet (`hole.giant`): from behind and across the ball
       from him, far enough off for the whole of the swing, then after it. */
    function giantView(T, hole, ball, dt, o) {
        var on = T.world.aboard, q = hole.giant, D = G3.director, A, B, w, L = Math.hypot(q.tx - q.x, q.tz - q.z), x = (q.tx - q.x) / L, z = (q.tz - q.z) / L, g;
        if (on) T.thrown = true;
        else if (!T.thrown && T.world.moving && ball.y < q.y + 9 && Math.hypot(ball.x - q.x, ball.z - q.z) < P.GIANT.wide + 0.5) on = true;
        T.up = Math.max(0, Math.min(1, (T.up || 0) + (on ? dt / 0.9 : -dt / 2.2)));
        if (!(w = ease5(T.up))) return;
        g = T.thrown && !on ? 0.5 : 0;
        B = D.pose(q.x - x * 19 - z * 6.5, q.y + 4.4, q.z - z * 19 + x * 6.5, q.x + z * 1.8 + (ball.x - q.x) * g, q.y + 3.7 + (ball.y - q.y) * g, q.z - x * 1.6 + (ball.z - q.z) * g);
        A = D.pose(o.ex, o.ey, o.ez, o.lx, o.ly, o.lz);
        var yaw = A.yaw + D.wrap(B.yaw - A.yaw) * w, tilt = A.tilt + (B.tilt - A.tilt) * w, r = Math.exp(A.far + (B.far - A.far) * w), h = Math.cos(tilt) * r;
        o.lx += (B.x - o.lx) * w; o.ly += (B.y - o.ly) * w; o.lz += (B.z - o.lz) * w;
        o.ex = o.lx - Math.sin(yaw) * h; o.ey = o.ly - Math.sin(tilt) * r; o.ez = o.lz - Math.cos(yaw) * h;
        g = P.surfaceTop(hole, o.ex, o.ez);
        if (g && o.ey < g.y + 0.8) o.ey = g.y + 0.8;
    }
    /* In the whirlwind (`hole.whirl`): the planned view goes round with the
       ball. It stands off behind instead, still, and looks at the middle. */
    function whirlView(T, hole, ball, dt, o) {
        var on = T.world.aboard, q = hole.whirl, D = G3.director, A, B, w, c, g;
        T.up = Math.max(0, Math.min(1, (T.up || 0) + (on ? dt / 0.9 : -dt / 2.2)));
        if (on) T.upAt = P.whirlAt(q, T.world.time);
        if (!(w = ease5(T.up)) || !(c = T.upAt)) return;
        g = on ? 0 : 1 - w;
        B = D.pose((c[0] + ball.x) / 2 + 4, q.y + 4.2, q.z - 17, c[0] + (ball.x - c[0]) * (0.15 + 0.85 * g), q.y + 3.4 + (ball.y - q.y - 3.4) * (0.4 + 0.6 * g), c[1] + (ball.z - c[1]) * (0.15 + 0.85 * g));
        A = D.pose(o.ex, o.ey, o.ez, o.lx, o.ly, o.lz);
        var yaw = A.yaw + D.wrap(B.yaw - A.yaw) * w, tilt = A.tilt + (B.tilt - A.tilt) * w, r = Math.exp(A.far + (B.far - A.far) * w), h = Math.cos(tilt) * r;
        o.lx += (B.x - o.lx) * w; o.ly += (B.y - o.ly) * w; o.lz += (B.z - o.lz) * w;
        o.ex = o.lx - Math.sin(yaw) * h; o.ey = o.ly - Math.sin(tilt) * r; o.ez = o.lz - Math.cos(yaw) * h;
        g = P.surfaceTop(hole, o.ex, o.ez);
        if (g && o.ey < g.y + 0.8) o.ey = g.y + 0.8;
    }
    /* In the trebuchet's pouch (`hole.treb`): from behind it and to the left,
       the whole machine in the picture, until the ball is well on its way. */
    function trebView(T, hole, ball, dt, o) {
        var on = T.world.aboard, q = hole.treb, D = G3.director, A, B, w, L = Math.hypot(q.tx - q.x, q.tz - q.z), x = (q.tx - q.x) / L, z = (q.tz - q.z) / L, g;
        if (on) T.thrown = true;
        // From when it is in the yard, or the planned view goes in through the timbers after it.
        else if (!T.thrown && T.world.moving && ball.y < q.y + 7 && Math.hypot(ball.x - q.x, ball.z - q.z) < P.TREB.wide + 0.8) on = true;
        T.up = Math.max(0, Math.min(1, (T.up || 0) + (on ? dt / 0.9 : -dt / 2.2)));
        if (!(w = ease5(T.up))) return;
        B = D.pose(q.x - x * 17 + z * 8, q.y + 5.2, q.z - z * 17 - x * 8, q.x + (ball.x - q.x) * 0.7, q.y + 3.6 + (ball.y - q.y - 3.6) * 0.32, q.z + (ball.z - q.z) * 0.7);
        A = D.pose(o.ex, o.ey, o.ez, o.lx, o.ly, o.lz);
        var yaw = A.yaw + D.wrap(B.yaw - A.yaw) * w, tilt = A.tilt + (B.tilt - A.tilt) * w, r = Math.exp(A.far + (B.far - A.far) * w), h = Math.cos(tilt) * r;
        o.lx += (B.x - o.lx) * w; o.ly += (B.y - o.ly) * w; o.lz += (B.z - o.lz) * w;
        o.ex = o.lx - Math.sin(yaw) * h; o.ey = o.ly - Math.sin(tilt) * r; o.ez = o.lz - Math.cos(yaw) * h;
        g = P.surfaceTop(hole, o.ex, o.ez);
        if (g && o.ey < g.y + 0.8) o.ey = g.y + 0.8;
    }
    /* In the balloon's basket (`hole.balloon`) the planned view is under the
       envelope. It stands off behind and to the left, far enough back for the
       whole of it, and lets the meadow go by below. */
    function balloonView(T, hole, ball, dt, o) {
        var on = T.world.aboard, D = G3.director, A, B, w, g;
        T.up = Math.max(0, Math.min(1, (T.up || 0) + (on ? dt / 1.8 : -dt / 2)));
        if (on || !T.upAt) T.upAt = { x: ball.x, y: ball.y, z: ball.z };
        if (!(w = ease5(T.up))) return;
        B = D.pose(T.upAt.x + 9, T.upAt.y + 5.5, T.upAt.z - 21, ball.x + 0.4, ball.y + (on ? 1.6 : 0.4), ball.z);
        A = D.pose(o.ex, o.ey, o.ez, o.lx, o.ly, o.lz);
        var yaw = A.yaw + D.wrap(B.yaw - A.yaw) * w, tilt = A.tilt + (B.tilt - A.tilt) * w, r = Math.exp(A.far + (B.far - A.far) * w), h = Math.cos(tilt) * r;
        o.lx += (B.x - o.lx) * w; o.ly += (B.y - o.ly) * w; o.lz += (B.z - o.lz) * w;
        o.ex = o.lx - Math.sin(yaw) * h; o.ey = o.ly - Math.sin(tilt) * r; o.ez = o.lz - Math.cos(yaw) * h;
        g = P.surfaceTop(hole, o.ex, o.ez);
        if (g && o.ey < g.y + 0.8) o.ey = g.y + 0.8;
    }
    /* In the bay with the big wave (`hole.breaker`) the planned view is behind
       the ball, which is where the wave comes from. It goes round to the open
       side instead, a little ahead of the ball, and looks along the wave. */
    function surfView(T, q, ball, dt, o) {
        var on = T.world.aboard, D = G3.director, A, B, w;
        T.surf = Math.max(0, Math.min(1, (T.surf || 0) + (on ? dt / 1.7 : -dt / 1.9)));
        if (on || !T.surfAt) T.surfAt = { x: ball.x, y: ball.y, z: ball.z };
        if (!(w = ease5(T.surf))) return;
        B = D.pose(T.surfAt.x + 8.4, q.y + 2.4, T.surfAt.z + 5.2, ball.x - 0.6, ball.y * 0.5 + 0.8, ball.z - 0.9);
        A = D.pose(o.ex, o.ey, o.ez, o.lx, o.ly, o.lz);
        var yaw = A.yaw + D.wrap(B.yaw - A.yaw) * w, tilt = A.tilt + (B.tilt - A.tilt) * w, r = Math.exp(A.far + (B.far - A.far) * w), h = Math.cos(tilt) * r;
        o.lx += (B.x - o.lx) * w; o.ly += (B.y - o.ly) * w; o.lz += (B.z - o.lz) * w;
        o.ex = o.lx - Math.sin(yaw) * h; o.ey = o.ly - Math.sin(tilt) * r; o.ez = o.lz - Math.cos(yaw) * h;
        o.ey = Math.max(o.ey, q.y + 1.1);
    }
    function ease5(u) { return u * u * u * (u * (u * 6 - 15) + 10); }
    // The aim that goes with where the camera has got round to, or null once it is there or let go of.
    function trackYaw() {
        var T = R.dirMove;
        if (!T || !T.rest) return null;
        G3.director.sample(T.tr, R.cam.shotT || 0, T.out, T.fix);
        return T.yaw + T.out.yaw - T.yawEnd;
    }
    function trackCamera(hole, ball, dt) {
        var T = R.dirMove, c = R.cam, t = c.shotT || 0, s = T.seen;
        if (T.hole !== hole || !G3.director) { R.dirMove = null; return false; }
        /* A hand on the camera has it back at once, from where it is: a drag,
           a pinch, or the club going back. While the ball is in the air
           there is nothing to turn, as before. */
        var moved = Math.abs(c.view - s.view) > 1e-4 || Math.abs(c.pitch - s.pitch) > 1e-4 || Math.abs(c.dist - s.dist) > 1e-3 ||
            Math.abs(c.yaw - (T.rest ? trackYaw() : s.yaw)) > 1e-4;
        if (moved && !T.rest && t < T.tr.land * T.tr.dt) {
            s.view = c.view; s.pitch = c.pitch; s.dist = c.dist; s.yaw = c.yaw; moved = false;
        }
        if (moved || (T.rest && R.windup && R.windup.on)) { R.dirMove = null; return false; }
        if (!T.rest) {
            // The live ball is the planned one, tick for tick. If it ever is not, let the older camera find it.
            var p = T.path, i = Math.min(p.n - 1, Math.round(t / p.dt)), dx = ball.x - p.x[i], dy = ball.y - p.y[i], dz = ball.z - p.z[i];
            if (dx * dx + dy * dy + dz * dz > 4) { R.dirMove = null; return false; }
        }
        var o = G3.director.sample(T.tr, t, T.out, T.fix);
        if (T.close) closeUp(T, hole, ball, t, dt, o);
        if (hole.mill) millView(T, hole.mill, ball, dt, o);
        if (hole.breaker) surfView(T, hole.breaker, ball, dt, o);
        if (hole.balloon) balloonView(T, hole, ball, dt, o);
        if (hole.ryu) ryuView(T, hole, ball, dt, o);
        if (hole.treb) trebView(T, hole, ball, dt, o);
        if (hole.whirl) whirlView(T, hole, ball, dt, o);
        if (hole.giant) giantView(T, hole, ball, dt, o);
        if (hole.frog) frogView(T, hole, ball, dt, o);
        if (hole.goose) gooseView(T, hole, ball, dt, o);
        if (hole.delver) delverView(T, hole, ball, dt, o);
        if (hole.dala) dalaView(T, hole, ball, dt, o);
        R.smooth.pos.set(o.ex, o.ey, o.ez);
        R.smooth.target.set(o.lx, o.ly, o.lz);
        R.camera.position.copy(R.smooth.pos);
        R.camera.lookAt(R.smooth.target);
        R.camera.updateMatrixWorld();
        c.flyFov = o.fov; c.roll = 0;
        R.lookSpring = null; R.turnQ = null; R.turning = false; R.turnW = 0;
        if (T.rest && o.done && !(T.close && T.close.w > 0)) R.dirMove = null;
        return true;
    }

    /* The turn limits: the flight's (FLY.TURN_MAX / TURN_ACC), or, for the
       turn back to the cup after a putt, PUTT_TURN_MAX / PUTT_TURN_ACC (the
       owner, 2026-12-17: "I missed the flag on a put and have to do 180 turn
       … with the angle velocity max speed. It's way to slow"). The long
       shots keep theirs: "I now really like the long game shots". */
    var _lim = { max: 0, acc: 0 };
    function turnLimits(putt) {
        var F = C.LONG_CAM.FLY;
        _lim.max = putt && F.PUTT_TURN_MAX > 0 ? F.PUTT_TURN_MAX : F.TURN_MAX;
        _lim.acc = putt && F.PUTT_TURN_MAX > 0 ? F.PUTT_TURN_ACC : F.TURN_ACC;
        return _lim;
    }

    // For an automatic orbit the seat must turn no faster than the eye.
    // Brake over n frames: at a loss of dv each frame, the remaining
    // angle is dt * (n * speed - dv * n * (n - 1) / 2).
    function cupTurnRate(diff, prev, dt, putt) {
        if (!(dt > 0) || !diff) return 0;
        var F = turnLimits(putt), dir = Math.sign(diff);
        var left = Math.abs(diff) / dt, speed = Math.min(left, F.max);
        var dv = F.acc * dt;
        if (dv > 0) {
            var n = Math.max(1, Math.ceil(Math.sqrt(0.25 + 2 * left / dv) - 0.5));
            var brake = left / n + (n - 1) * dv / 2;
            speed = Math.min(speed, brake, Math.max(0, dir * prev) + dv);
        }
        return dir * speed;
    }

    /* How fast the eye may turn, on Home Turf (CONFIG.LONG_CAM.FLY.TURN_MAX
       radians a second, eased in over TURN_EASE per second): while the ball
       is moving, and until the eye has caught up with where it is looking
       after it stops. The owner, 2026-12-16, on the flight camera: "I still
       think it moves too much, I rather miss part of the journey. Set some
       max angular velocity on the camera movement and always do smoothing".
       So a lob that climbs out of the top of the frame stays out of it for a
       moment rather than the view whipping up after it. Only the turn is
       held back; where the eye stands is the seat's own. Off at address,
       where the aim drag must answer the thumb at once. */
    var _turnQ = new THREE.Quaternion();
    function capTurn(hole, dt) {
        var F = C.LONG_CAM.FLY, cam = R.camera;
        var on = hole && G3.realHole(hole) && R.cam.mode === 'follow' && F.TURN_MAX > 0 && dt > 0 && !R.wipe;
        if (!on || !R.turnQ) { R.turnQ = on ? cam.quaternion.clone() : null; R.turning = false; R.turnW = 0; return; }
        if (R.ballMoving) R.turning = true;
        var ang = R.turnQ.angleTo(cam.quaternion);
        if (!R.turning || ang > 2.6) { R.turnQ.copy(cam.quaternion); R.turning = R.turning && ang <= 2.6; R.turnW = 0; return; }
        if (!R.ballMoving && ang < 0.002) { R.turning = false; R.turnQ.copy(cam.quaternion); R.turnW = 0; return; }
        /* The turn's speed is a state of its own, and its change is capped at
           TURN_ACC rad/s² (the owner, v1.422.0: "Perhaps is the max angle
           acceleration that is the thing so we get smooth motions"): a turn
           gathers pace, cruises at most TURN_MAX, and brakes in time to stop
           on the view (no faster than sqrt(2·ACC·angle) left). A cap on speed
           alone started and stopped every turn in a frame. */
        // cupTurnRate already eases the orbit and brakes at the cup. Here
        // ang is just the lag behind that moving seat. Easing again puts
        // the ball at the edge of a portrait screen throughout the turn.
        var orbit = R.cam.cupOrbit && !R.chase;
        var ease = orbit ? 1 : 1 - Math.exp(-F.TURN_EASE * dt);
        var L = turnLimits(orbit && R.cam.puttTurn);
        var want = Math.min(ang * ease / dt, L.max);
        var acc = L.acc || 0;
        if (acc > 0) {
            if (!orbit) want = Math.min(want, Math.sqrt(2 * acc * ang));
            var w0 = R.turnW || 0;
            R.turnW = w0 + Math.max(-acc * dt, Math.min(acc * dt, want - w0));
        } else R.turnW = want;
        var step = Math.min(ang, R.turnW * dt);
        _turnQ.copy(cam.quaternion);
        R.turnQ.rotateTowards(_turnQ, step);
        cam.quaternion.copy(R.turnQ);
    }

    /* The ground beside the ball, for the golfer's feet (bag.js → footing):
       nothing above their knees, and water is not ground. */
    var _footHole = null, _footGround = null;
    function footGround(hole) {
        if (hole !== _footHole) {
            _footHole = hole;
            // On a real course a bank by the ball rises a metre and more in a stride.
            var reach = Math.max(1.2 * R.look, hole && G3.realHole(hole) ? 0.3 : 0);
            _footGround = hole ? function (x, z, y) {
                var t = P.surfaceUnder(hole, x, z, y + reach);
                var w = t && P.waterAt(hole, x, z);
                return t && !(w && w.y > t.y) ? t.y : null;
            } : null;
        }
        return _footGround;
    }

    var _lookWas = new THREE.Vector3();
    function springOf(at) { return { v: new THREE.Vector3(), was: new THREE.Vector3().copy(at) }; }
    // Follow the line the desired camera travelled over this frame.
    function rideSpring(S, t, want, dt) {
        if (dt <= 0) return;
        // Solve the damped spring relative to the moving seat. This keeps a
        // close camera from falling a full seat-length behind at the strike
        // or overtaking the ball between frames on a slower phone.
        var step = _lookWas.copy(want).sub(S.was);
        S.was.copy(want);
        if (step.lengthSq() > 80 * 80 * dt * dt) step.setScalar(0);
        t.add(step);
        step.multiplyScalar(1 / dt);
        S.v.sub(step);
        seatSpring(t, S.v, want, 22, dt);
        S.v.add(step);
    }

    function chaseSpring(S, t, want, dt, w) {
        if (dt <= 0) return;
        // How fast the look the seat asks for is going — not past what a
        // frame can honestly mean (a ball put back on the tee is a cut).
        _lookWas.copy(want).sub(S.was).multiplyScalar(1 / dt);
        if (_lookWas.length() > 80) _lookWas.setScalar(0);
        S.was.copy(want);
        var n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n, i, ax, ay, az;
        for (i = 0; i < n; i++) {
            ax = w * w * (want.x - t.x) + 2 * w * (_lookWas.x - S.v.x);
            ay = w * w * (want.y - t.y) + 2 * w * (_lookWas.y - S.v.y);
            az = w * w * (want.z - t.z) + 2 * w * (_lookWas.z - S.v.z);
            S.v.x += ax * h; S.v.y += ay * h; S.v.z += az * h;
            t.x += S.v.x * h; t.y += S.v.y * h; t.z += S.v.z * h;
        }
    }

    /* Has the camera come to rest on the seat? game.js's pin tag waits for it
       (the owner, v1.217.1: "should spawn after you settle on the tee … remove
       after you fire and in transitions"). */
    /* The gap is a share of the seat's reach. On a real course 4% of it was
       still a camera visibly gliding in, and the flag tag came up while it
       moved (the owner, v1.422.0: "the show flag distance comes up too
       early"). There it waits for 1.5%, the flight camera to have let go and
       the view to have stopped turning. */
    function camSettled() {
        if (R.hole && G3.realHole(R.hole)) return R.camGap < 0.015 && !R.chase && !R.turning;
        return R.camGap < 0.04;
    }

    /* The launch (CONFIG.LAUNCH_CAM). A strike is noticed as the ball
       starting to move from rest — frame() does that, so game.js has nothing
       to call — and how hard the seat lets go is how fast the ball left.
       Only from the seats you play from: the overview is not following
       anything, and the intro, the replay and the demo have cameras of
       their own. */
    function startLaunch(ball, speed) {
        var LC = C.LAUNCH_CAM;
        var s = Math.max(0, Math.min(1, (speed - LC.FROM) / LC.SPAN));
        if (Math.abs(ball.vy) < 0.5) s *= LC.ROLL;
        R.launch = s > 0.02 ? { s: s, t: 0 } : null;
    }

    // How much of the lag is left: all of it for HOLD, then given back.
    function launchLag() {
        var L = R.launch;
        if (!L) return 0;
        return L.s * (1 - DW.smooth01((L.t - C.LAUNCH_CAM.HOLD) / launchRelease()));
    }
    /* A long drive is up for two seconds and more, and given back in the
       mini golf's second and a half the seat closed on it in one lurch half
       way down (CONFIG.LONG_CAM.RELEASE). */
    function launchRelease() {
        return C.LAUNCH_CAM.RELEASE * (G3.longHole(R.hole) ? C.LONG_CAM.RELEASE : 1);
    }

    function stepLaunch(dt, world, speed) {
        var m = R.cam.mode;
        if (world.moving && !R.wasMoving && (m === 'follow' || m === 'side') &&
            !R.fly && !R.dive && !R.replay && !R.lap) startLaunch(world.ball, speed);
        R.wasMoving = !!world.moving;
        if (R.launch) {
            R.launch.t += dt;
            if (R.launch.t > C.LAUNCH_CAM.HOLD + launchRelease() || R.fly || R.dive || R.replay ||
                (m !== 'follow' && m !== 'side')) R.launch = null;
        }
    }

    /* The chase: a long shot in the air, followed (CONFIG.LONG_CAM).

       It used to be the follow seat with the launch's lag on it: the seat let
       the ball go at the strike, fell sixteen units behind it by the top with
       the eye looking up at a speck in the sky, and then, as the lag was given
       back and the ball slowed, closed on it in a rush on the way down (the
       owner: "fix the full chase so it feels better"). Every part of that
       was emergent — a lerp chasing a seat that was itself moving at the
       ball's speed — so none of it could be tuned.

       So the chase is a seat of its own, placed rather than eased: from
       where the camera stood at the strike it drops back to DIST behind the
       ball over GROW and rides there, turned along the ball's course on TURN;
       its eye climbs RISE of the ball's height over UP, and on the way down
       comes down slower than the ball (DIVE of what it has fallen from the
       top), so the flight ends looked down on to where it lands. It is
       blended in over IN at the strike and out over OUT from the first
       landing, on to the follow seat, which is the one place anything eases. */
    /* Short-game camera next to the hole on a long hole (CONFIG.LONG_CAM,
       v1.262.0): any chip, pitch or putt played from inside NEAR metres of
       the flag — and any putt on a long hole — stays planted where it was
       struck instead of pulling back to DIST and flying after the ball.
       The look anchors SHORT_CUP of the way toward the cup with restrained
       vertical lift on a soft SHORT_GAZE spring (only nudging further if the
       ball nears the edge of the frame), so the ball travels freely across
       the green instead of pinning itself to the centre. Once the ball stops
       it pauses SHORT_WAIT seconds and glides to the next address seat over
       SHORT_OUT seconds. */
    var _shortProj = new THREE.Vector3();
    function isShortLie(hole, p) {
        var LC = C.LONG_CAM;
        if (!hole || !G3.longHole(hole) || !(LC.NEAR > 0)) return false;
        if (R.aimClub === 'putter') return !LC.PUTT_FOLLOW;
        if (!hole.cup || !p) return false;
        var dx = p.x - hole.cup.x, dz = p.z - hole.cup.z;
        return Math.sqrt(dx * dx + dz * dz) * G3.distance.scale(hole) < LC.NEAR;
    }

    /* How much of a long pitch a short-game shot is: 0 for a chip from
       inside SHORT_FAR[0] metres of the flag, 1 from SHORT_FAR[1] and out. */
    function shortReach(hole, p) {
        var F = C.LONG_CAM.SHORT_FAR;
        if (!F || !hole || !hole.cup || !p) return 0;
        var m = Math.hypot(p.x - hole.cup.x, p.z - hole.cup.z) * G3.distance.scale(hole);
        return DW.smooth01((m - F[0]) / Math.max(1, F[1] - F[0]));
    }

    function watchShort(world, dt, struck) {
        var LC = C.LONG_CAM, b = world.ball, sc = R.shortCam;
        var activeMode = R.cam.mode === 'follow' && !R.fly && !R.dive && !R.replay && !R.lap && !world.warping && !world.ride;
        // Keep the putting view still through the drop until startLap.
        if (activeMode && world.sunk && sc) return;
        if (!activeMode || !G3.longHole(world.hole) || !(LC.NEAR > 0) || world.sunk) {
            R.shortCam = null;
            return;
        }
        if (struck && isShortLie(world.hole, world.origin)) {
            var cp = R.smooth.started ? R.smooth.pos : R.camera.position;
            var st = R.smooth.started ? R.smooth.target : _camTarget.set(b.x, b.y, b.z);
            R.chase = null;
            R.above = null;
            sc = R.shortCam = {
                t: 0, out: -1, wait: -1, w: 1, edge: 0,
                px: cp.x, py: cp.y, pz: cp.z,
                vx: 0, vy: 0, vz: 0,
                tx: st.x, ty: st.y, tz: st.z,
                tvx: 0, tvy: 0, tvz: 0,
                ax: st.x, ay: st.y, az: st.z,
                d0: Math.hypot(cp.x - b.x, cp.z - b.z),
                yaw0: R.cam.yaw, pitch0: R.cam.pitch, view0: R.cam.view,
                far: shortReach(world.hole, world.origin)
            };
        }
        if (!sc) return;
        sc.t += dt;

        // Soft gaze update runs while moving and during the brief settle beat
        // so the look decelerates smoothly to rest without freezing abruptly.
        if (world.moving || (sc.out < 0 && !world.splash && !world.out)) {
            var cup = world.hole.cup;
            var scale = G3.distance.scale(world.hole);
            var nearU = LC.NEAR / (scale || 1);
            var gUnder = P.surfaceTop(world.hole, b.x, b.z);
            var gY = gUnder ? gUnder.y : b.y;
            var loftH = Math.max(0, b.y - gY);
            var bySoft = gY + 0.25 + loftH * 0.35;
            var uCup = 0;
            if (cup) {
                var dCup = Math.hypot(b.x - cup.x, b.z - cup.z);
                uCup = (LC.SHORT_CUP !== undefined ? LC.SHORT_CUP : 0.48) * (1 - DW.smooth01(dCup / (nearU * 1.5)));
            }
            var fx = cup ? b.x + (cup.x - b.x) * uCup : b.x;
            var fy = cup ? bySoft + (cup.y + 0.25 - bySoft) * uCup : bySoft;
            var fz = cup ? b.z + (cup.z - b.z) * uCup : b.z;
            var mix = DW.smooth01(sc.t / 0.55);
            var wx = sc.ax + (fx - sc.ax) * mix;
            var wy = sc.ay + (fy - sc.ay) * mix;
            var wz = sc.az + (fz - sc.az) * mix;

            if (R.camera) {
                _shortProj.set(b.x, b.y, b.z).project(R.camera);
                var exX = Math.max(0, Math.abs(_shortProj.x) - 0.44) / 0.22;
                var exTop = Math.max(0, _shortProj.y - 0.36) / 0.22;
                var exBot = Math.max(0, -0.50 - _shortProj.y) / 0.24;
                var wantEdge = _shortProj.z >= 1 ? 1 : Math.min(1, Math.max(exX, exTop, exBot));
                sc.edge += (wantEdge - sc.edge) * (1 - Math.pow(0.015, dt));
                if (sc.edge > 0.001) {
                    wx += (b.x - wx) * sc.edge;
                    wy += (b.y - wy) * sc.edge;
                    wz += (b.z - wz) * sc.edge;
                }
            }

            var gw = (LC.SHORT_GAZE || 2.4) + sc.edge * 3.6;
            var n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n, i;
            for (i = 0; i < n; i++) {
                sc.tvx += (gw * gw * (wx - sc.tx) - 2 * gw * sc.tvx) * h;
                sc.tvy += (gw * gw * (wy - sc.ty) - 2 * gw * sc.tvy) * h;
                sc.tvz += (gw * gw * (wz - sc.tz) - 2 * gw * sc.tvz) * h;
                sc.tx += sc.tvx * h; sc.ty += sc.tvy * h; sc.tz += sc.tvz * h;
            }
        }

        var overshootRoll = false;
        if (world.moving && !world.inAir && world.hole.cup && world.origin) {
            var oCup = world.hole.cup;
            var ocx = oCup.x - world.origin.x, ocz = oCup.z - world.origin.z;
            var cbx = b.x - oCup.x, cbz = b.z - oCup.z;
            if (cbx * cbx + cbz * cbz > 0.35 * 0.35 &&
                cbx * ocx + cbz * ocz > 0 &&
                cbx * b.vx + cbz * b.vz > 0) {
                overshootRoll = true;
            }
        }

        if (world.moving && !overshootRoll && sc.out < 0) {
            sc.out = -1;
            sc.wait = -1;
            sc.w = 1;
            var ex = b.x - sc.px, ez = b.z - sc.pz;
            var D = Math.sqrt(ex * ex + ez * ez);
            /* A chip stays planted out to SHORT_LEASH; a longer pitch (`far`)
               lets the eye start walking after the ball much sooner, so a
               50 m wedge does not end as a speck 70 m away followed by a
               rush up to it. Forward only: it never backs off or climbs. */
            var stay0 = Math.max(LC.SHORT_LEASH || 12, sc.d0 + 5.5);
            var stay = stay0 + (sc.d0 + 2.5 - stay0) * (sc.far || 0);
            var gx = sc.px, gy = sc.py, gz = sc.pz;
            if (D > stay) {
                var pull = (D - stay) / (D || 1);
                gx = sc.px + ex * pull;
                gz = sc.pz + ez * pull;
                var gb = P.surfaceTop(world.hole, b.x, b.z);
                gy = Math.max(sc.py, (gb ? gb.y : b.y) + 2.2);
            } else if (D < 2.2 && D > 1e-4 && !G3.realHole(world.hole)) {
                var push = (2.2 - D) / D;
                gx = sc.px - ex * push;
                gz = sc.pz - ez * push;
            }
            follow(sc, gx, gy, gz, dt);
            var under = P.surfaceTop(world.hole, sc.px, sc.pz);
            var floorGap = G3.sizes(world.hole).camClear;
            if (under && sc.py < under.y + floorGap) {
                sc.py = under.y + floorGap;
                if (sc.vy < 0) sc.vy = 0;
            }
            return;
        }

        // Penalty hold (water/OOB): keep the steady view until the drop cuts.
        if (world.splash || world.out) return;

        if (sc.wait < 0) {
            sc.wait = 0;
            sc.yaw0 = R.cam.yaw; sc.pitch0 = R.cam.pitch; sc.view0 = R.cam.view;
        }
        var userMoved = Math.abs(R.cam.view - sc.view0) > 1e-4 || Math.abs(R.cam.pitch - sc.pitch0) > 1e-4 ||
            (R.windup && R.windup.on);
        var waitDur = LC.SHORT_WAIT !== undefined ? LC.SHORT_WAIT : 0.12;
        if (sc.out < 0) {
            sc.wait += dt;
            follow(sc, sc.px, sc.py, sc.pz, dt);
            if (overshootRoll || sc.wait >= waitDur || userMoved) {
                sc.out = 0;
                sc.orbR = Math.hypot(sc.px - b.x, sc.pz - b.z);
                sc.orbA = Math.atan2(sc.px - b.x, sc.pz - b.z);
                var rs0 = R.rawSeat;
                var a10 = rs0 ? Math.atan2(rs0.px - b.x, rs0.pz - b.z) : sc.orbA;
                sc.seatA = sc.orbA + Math.atan2(Math.sin(a10 - sc.orbA), Math.cos(a10 - sc.orbA));
                // Keep the spring active through the full cup turnaround so
                // handing back to the follow seat never brakes mid-orbit.
                var baseOut = Math.max(0.2, LC.SHORT_OUT || 0.75);
                var cup = world.hole.cup, turnDur = 0;
                if (cup && !userMoved) {
                    var toCup = Math.atan2(cup.x - b.x, cup.z - b.z);
                    var diff = toCup - R.cam.yaw;
                    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
                    var maxT = LC.TURN_MAX || 1.25;
                    turnDur = 0.65 + (maxT - 0.65) * Math.min(1, Math.abs(diff) / Math.PI);
                }
                /* The walk-up takes longer the further it has to go, so it
                   is never quicker than SHORT_PACE units a second: a chip's
                   few units keep SHORT_OUT, a long pitch's walk is not a rush. */
                var walk = R.rawSeat ? Math.hypot(R.rawSeat.px - sc.px, R.rawSeat.py - sc.py, R.rawSeat.pz - sc.pz) : 0;
                sc.outDur = Math.max(baseOut, turnDur + 0.08, walk / (LC.SHORT_PACE || 7));
            } else return;
        }
        // Unwrap the follow seat's bearing continuously around the ball so
        // crossing 180° from the planted vantage never flips orbit direction.
        if (R.rawSeat && sc.seatA !== undefined) {
            var nowA = Math.atan2(R.rawSeat.px - b.x, R.rawSeat.pz - b.z);
            sc.seatA += Math.atan2(Math.sin(nowA - sc.seatA), Math.cos(nowA - sc.seatA));
        }
        sc.out += dt;
        var outDur = sc.outDur || Math.max(0.2, LC.SHORT_OUT || 0.75);
        sc.w = 1 - DW.smooth01(sc.out / outDur);
        if (sc.out >= outDur) R.shortCam = null;
    }

    function watchChase(world, dt) {
        stepAbove(world, dt);
        var LC = C.LONG_CAM, b = world.ball, ch = R.chase;
        var flying = world.moving && world.inAir && !world.firstLand && !world.warping && !world.ride &&
            !R.shortCam && !isShortLie(world.hole, world.origin) &&
            G3.longHole(world.hole) && R.cam.mode === 'follow' && !R.fly && !R.dive && !R.replay && !R.lap;
        if (flying && (!ch || ch.out >= 0)) {
            var cp = R.camera.position, st = R.smooth.target;
            /* Where the look stood off the ball at the strike (`lx`…): the
               seat looks over the ball, and on a tee facing up a hill by a
               lot (the Pop-Up Book's: two units up the page in front of it).
               The chase looks at the ball itself, and taking that offset
               away at once dived the view ten degrees at the strike and
               swung it back up as the ball rose — the owner's phone: "very
               jarring … gives you motion sickness". So the offset rides
               with the ball and is given back over LOOK instead.

               Two kinds (`rides`, chaseRides): the driver's rides with the
               ball, blended from the seat as it stood at the strike carried
               along with it (`ox`…); every other club's eye (`px`…, with its
               velocity `vx`…) starts where the camera stands, in the world,
               and is held there (below). */
            var rides = chaseRides(), cup = world.hole.cup, o = world.origin;
            /* A shot from inside NEAR metres of the flag is the short game, and
               its eye is held HOLD seconds whatever the ball does (the owner:
               "within 20m of flag should perhaps almost be static. Perhaps
               around 1 s then move the camera"). */
            var fromCup = cup ? Math.hypot(o.x - cup.x, o.z - cup.z) * G3.distance.scale(world.hole) : Infinity;
            // The first physical step has already advanced the ball. The
            // Default camera takes its offset from the actual address.
            var start = LC.STEADY && rides ? o : b;
            if (LC.ABOVE > 0) R.above = { rest: 0, lift: 0, up: 0 };
            ch = R.chase = { hold: fromCup < LC.NEAR ? LC.HOLD : 0, t: 0, out: -1, w: rides ? 0 : 1, peak: 0, floor: world.origin.y, rides: rides,
                on: false, vx: 0, vy: 0, vz: 0,
                yaw: Math.atan2(b.vx, b.vz), d0: Math.hypot(cp.x - start.x, cp.z - start.z), y0: cp.y - start.y,
                d3: Math.hypot(cp.x - b.x, cp.y - b.y, cp.z - b.z),
                px: cp.x, py: cp.y, pz: cp.z,
                lx: st.x - start.x, ly: st.y - start.y, lz: st.z - start.z, lk: 1,
                ox: cp.x - start.x, oy: cp.y - start.y, oz: cp.z - start.z };
            if (LC.STEADY && rides) startFlight(world, ch, start);
            // The shot's path, flown ahead at the strike (game.js pathOf).
            if (ch.fly && R.plan && LC.PLAN && LC.PLAN.ON && G3.realHole(world.hole)) startPlan(world, ch);
            R.plan = null;
        }
        if (!ch) return;
        ch.t += dt;
        if (ch.out < 0 && !flying) ch.out = 0;
        else if (ch.out >= 0) ch.out += dt;
        if (ch.rides) { rideChase(world, ch, dt); return; }
        /* All of it from the strike: the eye starts where the camera stood,
           so there is nothing to blend in. Out once it has walked to the
           follow seat (below); SETTLE seconds after the landing at the most. */

        /* The ground under the ball, eased (FLOOR): off a raised tee the
           tee's height would leave the eye coming down with the ball the
           whole way to a fairway below it, and the ground read raw would
           bob it over every bunker lip. */
        var g = P.surfaceTop(world.hole, b.x, b.z);
        if (g && ch.out < 0) ch.floor += (g.y + G3.ballR(world.hole) - ch.floor) * (1 - Math.pow(LC.FLOOR, dt));
        var floor = Math.min(ch.floor, b.y);
        var h = b.y - floor;
        if (ch.out < 0 && h > ch.peak) ch.peak = h;

        /* Held, then followed (the owner, v1.238.0: "the chase camera should
           be a lot slower. Like keep it static then follow. Especially for
           short game … felt like it's going back and forth"). It used to
           drop back to DIST behind the ball at the strike and ride there at
           the ball's own speed, then come in again to the follow seat after
           the landing: on a chip that was back and then forth inside two
           seconds, and on a drive the eye set off at thirty units a second.

           Now the eye stands where it was at the strike and only the look
           turns after the ball, until the ball is LEASH units away across
           the ground. Then it is drawn after it towards LEASH behind the
           ball, on the line from the eye, by `follow` below: a critically
           damped spring that is never faster than MAX, so it sets off from
           rest, falls behind a drive and keeps walking, and never overshoots
           or goes backwards. Its height waits as well: held until the
           leash is taken up, then towards UP over the ground the ball left
           plus RISE of the ball's height, coming down slower than the ball
           (DIVE). From the first landing what it makes for is the follow
           seat at the ball (`R.rawSeat`, seatFor), at the same pace, and the
           picture is that seat's once the eye is there (ARRIVE). A pitch or
           a chip lands inside the leash, so the camera stands still while it
           is up and then walks forward to the next shot. */
        var gx = ch.px, gy = ch.py, gz = ch.pz, S = R.rawSeat;
        if (ch.out < 0) {
            var ex = b.x - ch.px, ez = b.z - ch.pz, D = Math.sqrt(ex * ex + ez * ez);
            if (D > LC.LEASH) ch.on = true;
            if (ch.on) {
                var pull = Math.max(0, D - LC.LEASH) / (D || 1);
                gx = ch.px + ex * pull; gz = ch.pz + ez * pull;
                gy = floor + LC.UP + h * LC.RISE + LC.DIVE * Math.max(0, ch.peak - h);
            }
        } else if (S) {
            gx = S.px; gy = S.py; gz = S.pz;
        }
        if (ch.t < ch.hold) { gx = ch.px; gy = ch.py; gz = ch.pz; }
        follow(ch, gx, gy, gz, dt);
        var under = P.surfaceTop(world.hole, ch.px, ch.pz);
        var clearance = G3.sizes(world.hole).camClear;
        if (under && ch.py < under.y + clearance) {
            ch.py = under.y + clearance;
            if (ch.vy < 0) ch.vy = 0;
        }
        /* Handed back once the eye is at the seat: its weight goes as the
           distance left inside ARRIVE, and only ever down, at no more than
           a share a frame that takes most of a second. */
        if (ch.out >= 0 && S && ch.t >= ch.hold) {
            var left = Math.hypot(S.px - ch.px, S.py - ch.py, S.pz - ch.pz);
            ch.w = Math.min(ch.w, Math.max(DW.smooth01(left / LC.ARRIVE), ch.w - dt / 0.8));
            if (ch.w <= 0.001 || ch.out > LC.SETTLE) { R.chase = null; return; }
        }
        ch.lk = 1 - DW.smooth01(ch.t / LC.LOOK);
    }

    /* The lift after a long shot (LONG_CAM.ABOVE): up while the ball is
       moving, on the same smooth curve, then down over ABOVE_T seconds from
       the moment it is at rest. Gone when it is down, or when the seat is no
       longer the follow seat. */
    function stepAbove(world, dt) {
        var A = R.above, LC = C.LONG_CAM;
        if (!A) return;
        if (R.cam.mode !== 'follow' || R.fly || R.dive || R.replay || !(LC.ABOVE > 0)) { R.above = null; return; }
        if (world.moving) { A.rest = 0; A.up = Math.min(1, A.up + dt / Math.max(0.05, LC.ABOVE_T)); }
        else A.rest += dt;
        var down = 1 - DW.smooth01(A.rest / Math.max(0.05, LC.ABOVE_T));
        A.lift = LC.ABOVE * DW.smooth01(A.up) * down;
        if (!world.moving && A.rest >= LC.ABOVE_T) R.above = null;
    }

    /* Which chase a shot gets: the driver's rides with the ball, as it did
       before v1.238.0 (the owner: "I think it looks quite ok for driver, but
       for any other club it's weird"); every other club's is held, then
       followed (watchChase). LONG_CAM.RIDE names the clubs that ride. The
       club is the one the frame was handed (`aim.club`, game.js). */
    function chaseRides() {
        return C.LONG_CAM.RIDE.indexOf(R.aimClub) >= 0;
    }

    /* Default holds the address framing. In Chase, from where the camera stood
       at the strike it drops back to DIST behind the ball over GROW and rides
       there, turned along the ball's course on TURN; its eye climbs RISE of
       the ball's height over UP, and on the way down comes down slower than
       the ball (DIVE), so the flight ends looked down on to where it lands.
       Blended in over IN at the strike and out over OUT from the first
       landing, on to the follow seat. */
    function rideChase(world, ch, dt) {
        var LC = C.LONG_CAM, b = world.ball, steady = LC.STEADY;
        if (ch.fly) { flightCam(world, ch, dt); return; }
        var outFrac = ch.out >= 0 ? Math.max(0, Math.min(1, ch.out / LC.OUT)) : 0;
        var outEase = outFrac * outFrac * outFrac * (outFrac * (outFrac * 6 - 15) + 10);
        ch.w = DW.smooth01(ch.t / LC.IN) * (ch.out >= 0 ? 1 - outEase : 1);
        if (ch.out >= LC.OUT) { R.chase = null; return; }
        var hs = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
        if (ch.out < 0 && hs > 1) {
            var turn = Math.atan2(b.vx, b.vz) - ch.yaw;
            turn = Math.atan2(Math.sin(turn), Math.cos(turn));
            var step = turn * (1 - Math.pow(LC.TURN, dt));
            // A trunk hit can reverse the ball in one frame. Let the camera
            // round the bend at most 60 degrees/s, still easing as it arrives.
            var limit = Math.PI / 3 * dt;
            ch.yaw += steady ? Math.max(-limit, Math.min(limit, step)) : step;
        }
        var g = P.surfaceTop(world.hole, b.x, b.z);
        if (g && ch.out < 0) ch.floor += (g.y + G3.ballR(world.hole) - ch.floor) * (1 - Math.pow(LC.FLOOR, dt));
        var floor = Math.min(ch.floor, b.y);
        var h = b.y - floor;
        if (ch.out < 0 && h > ch.peak) ch.peak = h;
        var grow = steady ? 0 : DW.smooth01(ch.t / LC.GROW);
        var d = ch.d0 + (LC.DIST - ch.d0) * grow;
        var up = ch.y0 + (LC.UP - ch.y0) * grow;
        ch.px = b.x - Math.sin(ch.yaw) * d;
        ch.pz = b.z - Math.cos(ch.yaw) * d;
        ch.py = steady ? b.y + up : floor + up + h * LC.RISE + LC.DIVE * Math.max(0, ch.peak - h);
        var under = P.surfaceTop(world.hole, ch.px, ch.pz);
        if (under) ch.py = Math.max(ch.py, under.y + G3.sizes(world.hole).camClear);
        if (ch.out >= 0) {
            ch.orbA = Math.atan2(ch.px - b.x, ch.pz - b.z);
            if (R.rawSeat) {
                var a1 = Math.atan2(R.rawSeat.px - b.x, R.rawSeat.pz - b.z);
                if (ch.seatA === undefined) {
                    ch.seatA = ch.orbA + Math.atan2(Math.sin(a1 - ch.orbA), Math.cos(a1 - ch.orbA));
                } else {
                    ch.seatA += Math.atan2(Math.sin(a1 - ch.seatA), Math.cos(a1 - ch.seatA));
                }
            }
        }
        // Hold the same pitch over the ball while its heading changes. The
        // eye and aim still go through chaseSpring together, including rollout.
        if (steady) {
            var lead = Math.hypot(ch.lx, ch.lz);
            ch.lx = Math.sin(ch.yaw) * lead;
            ch.lz = Math.cos(ch.yaw) * lead;
        }
        ch.lk = steady ? 1 : 1 - DW.smooth01(ch.t / LC.LOOK);
        // Looking AIM_LOW of the ball's height under it: down the hole, with
        // the ball high in the picture while it climbs, and level with it again
        // as it comes down.
        ch.drop = (LC.AIM_LOW || 0) * h;
    }

    /* The Default flight camera (LONG_CAM.STEADY, LONG_CAM.FLY; v1.415.0,
       the owner: "the follow is too strict and we don't have that nice lag
       and smooth acceleration (and zoom out and some fov spline when flying
       after the ball, also that it's a bit different on driver vs. lob
       wedge) … the tilt during the flight would be good and perhaps that it
       slows down before impact"). v1.413.4 bolted the eye to the ball at the
       address offset, so the picture never moved relative to the ball.

       Now the eye is a mass on a critically damped spring towards a seat
       behind the ball, told only a share (`ff`) of how fast that seat moves:
       at the strike it starts from rest and the ball runs away from it (the
       lag, then the acceleration), mid-flight it nearly keeps up, and in the
       last BRAKE_T seconds before the ball comes down it is told less again,
       so the camera brakes and the ball drops in ahead of it. The seat pulls
       back PULL on a spline over the flight, climbs UP over the ball (never
       under it) and holds DIVE of the fall, so the view tilts down on to the
       landing. The lens widens on the launch (FOV_UP) and closes past the base
       on the descent (FOV_IN), and the horizon banks a few degrees into the
       ball's sideways drift (ROLL). Every number is a [driver, lob] pair,
       read by the launch angle, so a drive is a low, long, wide chase and a
       lob a high, close look down on the arc. */
    function flyLerp(pair, k) { return pair[0] + (pair[1] - pair[0]) * k; }
    function startFlight(world, ch, start) {
        var F = C.LONG_CAM.FLY, b = world.ball, cp = R.camera.position;
        var hs = Math.hypot(b.vx, b.vz), ang = Math.atan2(b.vy, Math.max(0.01, hs));
        var k = Math.max(0, Math.min(1, (ang - F.ANGLE[0]) / (F.ANGLE[1] - F.ANGLE[0])));
        /* The scene's size, read off how far back the address stood: a real
           course's seat is two or three units off a small ball, a drawn
           course's six, and the pull, climb and lag go with it. */
        var sc = Math.max(0.35, Math.min(1.2, Math.hypot(cp.x - start.x, cp.z - start.z) / 6));
        ch.fly = { k: k, sc: sc, ex: cp.x, ey: cp.y, ez: cp.z, vx: 0, vy: 0, vz: 0, wx: NaN, wy: 0, wz: 0,
            g: P.gravityOf(world.hole), vyWas: b.vy, near: 0, land: 0, fov: 0, roll: 0 };
        ch.w = 1;
    }
    /* The planned flight camera (LONG_CAM.PLAN; v1.420.0, the owner: "Like
       a PID function for the follow. And tilt. I also assume you could pre
       calculate the path to better know how to move the camera").

       game.js flies the shot ahead on a copy of the world at the strike, so
       the whole path is known before the ball has left the club. A camera
       that follows a ball it cannot see ahead of has to lag it (the spring
       in flightCam is a PD controller: it can only answer where the ball has
       been). One that knows the path does not:

       - It looks at the path smoothed both ways in time (SMOOTH seconds
         either side, so no lag), a little ahead of the ball (LEAD), and
         leans the look towards where the ball will land (FRAME). The tilt
         follows TILT of the ball's height: up as it climbs, down to the
         landing, never all the way up into the sky.
       - The eye waits WAIT seconds, then glides down the line, on one
         smooth curve that starts and stops at rest, GO of the way to a seat
         behind the landing by the time the ball comes down. It climbs RISE
         of the smoothed ball height, so the picture is not looked up into.
       - No lens zoom and no bank. render.js capTurn still caps how fast the
         view can turn (FLY.TURN_MAX).

       Followed by where the ball is, not by the clock: the live flight runs
       at the playback speed and the frame rate, so each frame finds the
       nearest point of the path to the real ball (`pi`, only ever forward)
       and reads the plan at that point's time. If the live ball parts from
       the copy, the look keeps the difference, so it never loses the ball. */
    function startPlan(world, ch) {
        var p = R.plan, n = p.n, i, sx = [0], sy = [0], sz = [0];
        for (i = 0; i < n; i++) { sx.push(sx[i] + p.x[i]); sy.push(sy[i] + p.y[i]); sz.push(sz[i] + p.z[i]); }
        var cp = R.camera.position, o = world.origin, l = p.land;
        var dx = p.x[l] - o.x, dz = p.z[l] - o.z, dl = Math.hypot(dx, dz);
        if (dl < 1e-3) { dx = Math.sin(ch.yaw); dz = Math.cos(ch.yaw); dl = 1; }
        ch.plan = { p: p, sx: sx, sy: sy, sz: sz, pi: 0, e0x: cp.x, e0y: cp.y, e0z: cp.z,
            hx: dx / dl, hz: dz / dl, dl: dl, lx: p.x[l], ly: p.y[l], lz: p.z[l] };
    }
    /* The path's mean over samples a..b (inclusive), into `out`. The window
       is centred and shrinks evenly at either end of the path, so the mean
       starts at the strike itself and ends at rest with no jump (a window
       clipped on one side only jumped the riding eye at the strike). */
    function planMean(pl, a, b, out) {
        var n = pl.p.n, c = Math.round((a + b) / 2), h = Math.round((b - a) / 2);
        c = Math.max(0, Math.min(n - 1, c));
        h = Math.max(0, Math.min(h, c, n - 1 - c));
        a = c - h; b = c + h;
        var c = b - a + 1;
        out.x = (pl.sx[b + 1] - pl.sx[a]) / c; out.y = (pl.sy[b + 1] - pl.sy[a]) / c; out.z = (pl.sz[b + 1] - pl.sz[a]) / c;
        return out;
    }
    var _planA = { x: 0, y: 0, z: 0 }, _planH = { x: 0, y: 0, z: 0 }, _planE = { x: 0, y: 0, z: 0 };
    function planCam(world, ch, dt) {
        var LC = C.LONG_CAM, F = LC.FLY, PL = LC.PLAN, pl = ch.plan, p = pl.p, b = world.ball;
        var outFrac = ch.out >= 0 ? Math.max(0, Math.min(1, ch.out / F.OUT)) : 0;
        var outEase = outFrac * outFrac * outFrac * (outFrac * (outFrac * 6 - 15) + 10);
        ch.w = ch.out >= 0 ? 1 - outEase : 1;
        if (ch.out >= F.OUT) { R.chase = null; R.cam.flyFov = 0; R.cam.roll = 0; return; }
        if (!(dt > 0)) return;
        // Where on the path the real ball is now.
        var i = pl.pi, n = p.n;
        function d2(j) { var x = p.x[j] - b.x, y = p.y[j] - b.y, z = p.z[j] - b.z; return x * x + y * y + z * z; }
        while (i + 1 < n && d2(i + 1) <= d2(i)) i++;
        pl.pi = i;
        var T = i * p.dt, sm = Math.max(0, Math.round(PL.SMOOTH / p.dt)), at = i + Math.round(PL.LEAD / p.dt);
        // The look: the smoothed path ahead, plus however far the real ball is off the copy.
        var A = planMean(pl, at - sm, at + sm, _planA);
        var lx = A.x + (b.x - p.x[i]), ly = A.y + (b.y - p.y[i]), lz = A.z + (b.z - p.z[i]);
        lx += (pl.lx - lx) * PL.FRAME; ly += (pl.ly - ly) * PL.FRAME; lz += (pl.lz - lz) * PL.FRAME;
        /* The tilt: TILT of the look's height over the line from the strike
           to the landing. Under 1 the view stays on the hole and lets a high
           ball climb out of the top of the picture rather than tip up into
           the sky after it. */
        var along = Math.max(0, Math.min(1, ((lx - p.x[0]) * pl.hx + (lz - p.z[0]) * pl.hz) / Math.max(1e-3, pl.dl)));
        var lineY = p.y[0] + (pl.ly - p.y[0]) * along;
        ly = lineY + (ly - lineY) * (PL.MODE === 1 ? PL.RIDE_TILT : PL.TILT);
        ch.lx = lx - b.x; ch.ly = ly - b.y; ch.lz = lz - b.z; ch.lk = 1; ch.drop = 0;
        // The eye: one smooth glide down the line, from WAIT to the landing.
        var tLand = p.land * p.dt;
        var u = Math.max(0, Math.min(1, (T - PL.WAIT) / Math.max(0.1, tLand - PL.WAIT)));
        var s = u * u * u * (u * (u * 6 - 15) + 10) * PL.GO;
        var ex = pl.lx - pl.hx * ch.d0, ez = pl.lz - pl.hz * ch.d0, ey = pl.ly + ch.y0;
        var H = planMean(pl, i - sm, i + sm, _planH);
        var base = p.y[0] + (pl.ly - p.y[0]) * Math.min(1, T / Math.max(0.1, tLand));
        var px = pl.e0x + (ex - pl.e0x) * s, pz = pl.e0z + (ez - pl.e0z) * s;
        var py = pl.e0y + (ey - pl.e0y) * s + PL.RISE * Math.max(0, H.y - base);
        if (PL.MODE === 1) {
            /* Ride the path (the owner's sketch, v1.422.0: a curving shot from
               above, the camera at each point along it facing down the path,
               turning with the curve a little before the ball does, the lens
               opening early in the flight and closing at the landing). The
               eye sits on the smoothed path LAG seconds behind the ball, the
               address seat's distance back along the line to the look point
               and its height over it; that line is the chord to a point
               ahead, so the view swings into a bend before the ball reaches
               it. At the strike that is the address seat itself. */
            var tb = T - PL.LAG, ib = Math.round(tb / p.dt);
            var E = planMean(pl, ib - sm, ib + sm, _planE);
            var cx = lx - E.x, cz = lz - E.z, cd = Math.hypot(cx, cz);
            var kc = Math.min(1, cd / Math.max(1e-3, ch.d0));
            var dx = (cd > 1e-4 ? cx / cd : pl.hx) * kc + pl.hx * (1 - kc);
            var dz = (cd > 1e-4 ? cz / cd : pl.hz) * kc + pl.hz * (1 - kc), dn = Math.hypot(dx, dz) || 1;
            dx /= dn; dz /= dn;
            var eAlong = Math.max(0, Math.min(1, ((E.x - p.x[0]) * pl.hx + (E.z - p.z[0]) * pl.hz) / Math.max(1e-3, pl.dl)));
            var eLine = p.y[0] + (pl.ly - p.y[0]) * eAlong;
            var rx = E.x - dx * ch.d0, rz = E.z - dz * ch.d0;
            // Climbs RIDE_UP of the ball's height, so it stays over the ball
            // (the owner, v1.254.0: "be 'above' the ball at all times").
            var ry = eLine + ch.y0 + PL.RIDE_UP * Math.max(0, E.y - eLine);
            // Out of the address seat over the first moment, not cut to the path.
            var k0 = DW.smooth01(T / Math.max(0.05, PL.WAIT));
            px = pl.e0x + (rx - pl.e0x) * k0; py = pl.e0y + (ry - pl.e0y) * k0; pz = pl.e0z + (rz - pl.e0z) * k0;
            // The lens: open early in the flight, closed by the landing.
            var uf = Math.min(1, T / Math.max(0.1, tLand));
            pl.fov = PL.WIDE * DW.smooth01(uf / 0.3) * (1 - DW.smooth01((uf - 0.4) / 0.35)) - PL.TIGHT * DW.smooth01((uf - 0.55) / 0.45);
        }
        var under = P.surfaceTop(world.hole, px, pz);
        if (under && py < under.y + 0.18) py = under.y + 0.18;
        ch.px = px; ch.py = py; ch.pz = pz;
        if (ch.out >= 0) {
            ch.orbA = Math.atan2(ch.px - b.x, ch.pz - b.z);
            if (R.rawSeat) {
                var a1 = Math.atan2(R.rawSeat.px - b.x, R.rawSeat.pz - b.z);
                if (ch.seatA === undefined) ch.seatA = ch.orbA + Math.atan2(Math.sin(a1 - ch.orbA), Math.cos(a1 - ch.orbA));
                else ch.seatA += Math.atan2(Math.sin(a1 - ch.seatA), Math.cos(a1 - ch.seatA));
            }
        }
        R.cam.flyFov = PL.MODE === 1 ? (pl.fov || 0) * ch.w : 0;
        R.cam.roll = 0;
    }
    function flightCam(world, ch, dt) {
        if (ch.plan) { planCam(world, ch, dt); return; }
        var LC = C.LONG_CAM, F = LC.FLY, f = ch.fly, b = world.ball, k = f.k, rh = G3.realHole(world.hole);
        var outFrac = ch.out >= 0 ? Math.max(0, Math.min(1, ch.out / F.OUT)) : 0;
        var outEase = outFrac * outFrac * outFrac * (outFrac * (outFrac * 6 - 15) + 10);
        ch.w = ch.out >= 0 ? 1 - outEase : 1;
        if (ch.out >= F.OUT) { R.chase = null; R.cam.flyFov = 0; return; }
        if (!(dt > 0)) return;
        var hs = Math.sqrt(b.vx * b.vx + b.vz * b.vz), yawWas = ch.yaw;
        if (ch.out < 0 && hs > 1) {
            var turn = Math.atan2(b.vx, b.vz) - ch.yaw;
            turn = Math.atan2(Math.sin(turn), Math.cos(turn));
            var limit = Math.PI / 3 * dt;
            ch.yaw += Math.max(-limit, Math.min(limit, turn * (1 - Math.pow(LC.TURN, dt))));
        }
        var yawRate = (ch.yaw - yawWas) / dt;
        var g = P.surfaceTop(world.hole, b.x, b.z);
        if (g && ch.out < 0) ch.floor += (g.y + G3.ballR(world.hole) - ch.floor) * (1 - Math.pow(LC.FLOOR, dt));
        var floor = Math.min(ch.floor, b.y), h = b.y - floor;
        if (ch.out < 0 && h > ch.peak) ch.peak = h;
        /* How long until it comes down: the fall under the gravity the ball
           is actually showing (drag included), to the ground under it. */
        if (ch.out < 0) {
            var gNow = (f.vyWas - b.vy) / dt;
            if (gNow > 1 && gNow < 200) f.g += (gNow - f.g) * (1 - Math.pow(0.02, dt));
        }
        f.vyWas = b.vy;
        var hG = g ? Math.max(0, b.y - g.y - G3.ballR(world.hole)) : h;
        var tLand = ch.out >= 0 ? 0 : (b.vy + Math.sqrt(Math.max(0, b.vy * b.vy + 2 * f.g * hG))) / Math.max(1, f.g);
        var bt = flyLerp(F.BRAKE_T, k);
        var nearW = b.vy < 0 || ch.out >= 0 ? 1 - DW.smooth01(tLand / bt) : 0;
        f.near += (nearW - f.near) * (1 - Math.pow(0.001, dt));
        f.land = ch.out >= 0 ? DW.smooth01(ch.out / F.LAND) : 0;
        var launch = DW.smooth01(ch.t / flyLerp(F.ACCEL, k));
        /* The seat: behind the ball along its heading, PULL further back on
           the launch and some of it given back as it comes down; RISE of the
           ball's height over the address height, holding DIVE of the fall. */
        var sc = f.sc, pull = flyLerp(F.PULL, k) * sc * launch * (1 - F.GIVE * f.near) * (1 - f.land);
        var d = ch.d0 + pull;
        var rise = flyLerp(F.UP, k) * sc * launch + flyLerp(F.DIVE, k) * Math.max(0, ch.peak - h);
        var wx = b.x - Math.sin(ch.yaw) * d, wz = b.z - Math.cos(ch.yaw) * d;
        var wy = b.y + Math.max(ch.y0, F.ABOVE * sc) + rise * (1 - f.land);
        // How fast that seat moves, told to the spring only by a share.
        var svx = 0, svy = 0, svz = 0;
        if (f.wx === f.wx) {
            svx = (wx - f.wx) / dt; svy = (wy - f.wy) / dt; svz = (wz - f.wz) / dt;
            var sv = Math.sqrt(svx * svx + svy * svy + svz * svz);
            if (sv > 80) { svx = svy = svz = 0; }
        }
        f.wx = wx; f.wy = wy; f.wz = wz;
        var ff = (F.FF[0] + (F.FF[1] - F.FF[0]) * launch) * (1 - flyLerp(F.BRAKE, k) * f.near * (1 - f.land));
        ff += (1 - ff) * f.land;
        var w = flyLerp(F.W, k) / sc * (1 + F.LAND_W * f.land);
        var n = Math.max(1, Math.ceil(dt / (1 / 120))), st = dt / n, i;
        for (i = 0; i < n; i++) {
            f.vx += (w * w * (wx - f.ex) + 2 * w * (ff * svx - f.vx)) * st;
            f.vy += (w * w * (wy - f.ey) + 2 * w * (svy - f.vy)) * st;
            f.vz += (w * w * (wz - f.ez) + 2 * w * (ff * svz - f.vz)) * st;
            f.ex += f.vx * st; f.ey += f.vy * st; f.ez += f.vz * st;
        }
        /* Never let the lag lose the ball, and never let the eye get past
           it: held between MIN_BACK and the seat's reach plus MAX_LAG. */
        var ex = f.ex - b.x, ez = f.ez - b.z, fx = Math.sin(ch.yaw), fz = Math.cos(ch.yaw);
        var back = -(ex * fx + ez * fz), far = d + F.MAX_LAG * sc;
        if (back > far) {
            f.ex += fx * (back - far); f.ez += fz * (back - far);
            // …and it keeps up from there rather than winding up behind.
            var vAlong = f.vx * fx + f.vz * fz, bAlong = b.vx * fx + b.vz * fz;
            if (vAlong < bAlong) { f.vx += fx * (bAlong - vAlong); f.vz += fz * (bAlong - vAlong); }
        }
        else if (back < F.MIN_BACK) { f.ex -= fx * (F.MIN_BACK - back); f.ez -= fz * (F.MIN_BACK - back); }
        // Over the ball, always (the owner, v1.254.0: "be 'above' the ball at all times").
        if (ch.out < 0 && f.ey < b.y + F.ABOVE * sc * 0.5) { f.ey = b.y + F.ABOVE * sc * 0.5; if (f.vy < b.vy) f.vy = b.vy; }
        var under = P.surfaceTop(world.hole, f.ex, f.ez), clear = rh ? 0.18 : LC.CLEAR;
        if (under && f.ey < under.y + clear) { f.ey = under.y + clear; if (f.vy < 0) f.vy = 0; }
        ch.px = f.ex; ch.py = f.ey; ch.pz = f.ez;
        if (ch.out >= 0) {
            ch.orbA = Math.atan2(ch.px - b.x, ch.pz - b.z);
            if (R.rawSeat) {
                var a1 = Math.atan2(R.rawSeat.px - b.x, R.rawSeat.pz - b.z);
                if (ch.seatA === undefined) ch.seatA = ch.orbA + Math.atan2(Math.sin(a1 - ch.orbA), Math.cos(a1 - ch.orbA));
                else ch.seatA += Math.atan2(Math.sin(a1 - ch.seatA), Math.cos(a1 - ch.seatA));
            }
        }
        // The address's look over the ball, turned with it and given back over LOOK.
        var lead = Math.hypot(ch.lx, ch.lz);
        ch.lx = fx * lead; ch.lz = fz * lead;
        ch.lk = 1 - DW.smooth01(ch.t / LC.LOOK) * 0.6;
        ch.drop = 0;
        /* The lens: open on the launch, closed past the base as it comes
           down, and back to nothing over the hand-off (frame() eases it). */
        f.fov = (flyLerp(F.FOV_UP, k) * launch * (1 - f.near) - flyLerp(F.FOV_IN, k) * f.near) * (1 - f.land);
        R.cam.flyFov = f.fov;
        /* The bank: into the ball's drift across the picture and the turn. */
        var cfx = b.x - f.ex, cfz = b.z - f.ez, cl = Math.hypot(cfx, cfz) || 1;
        var lat = (b.vx * -cfz / cl + b.vz * cfx / cl) / Math.max(4, Math.hypot(b.vx, b.vy, b.vz));
        var rollMax = flyLerp(F.ROLL, k);
        var want = ch.out >= 0 ? 0 : Math.max(-rollMax, Math.min(rollMax, (lat * 5 - yawRate * 1.6) * rollMax * 2.5)) * launch;
        f.roll += (want - f.roll) * (1 - Math.pow(0.08, dt));
        R.cam.roll = f.roll * (1 - f.land);
    }

    /* The chase's eye after `g…`: a critically damped spring of FOLLOW per
       second, so it sets off from rest and comes to rest with no corner and
       no overshoot, and never faster than MAX — what makes it a camera that
       falls behind a drive and keeps walking, rather than one that keeps up
       with it. Its velocity is carried in `ch.v…`. */
    function follow(ch, gx, gy, gz, dt) {
        var LC = C.LONG_CAM, w = LC.FOLLOW, n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n, i, sp;
        for (i = 0; i < n; i++) {
            ch.vx += (w * w * (gx - ch.px) - 2 * w * ch.vx) * h;
            ch.vy += (w * w * (gy - ch.py) - 2 * w * ch.vy) * h;
            ch.vz += (w * w * (gz - ch.pz) - 2 * w * ch.vz) * h;
            sp = Math.sqrt(ch.vx * ch.vx + ch.vy * ch.vy + ch.vz * ch.vz);
            if (sp > LC.MAX) { ch.vx *= LC.MAX / sp; ch.vy *= LC.MAX / sp; ch.vz *= LC.MAX / sp; }
            ch.px += ch.vx * h; ch.py += ch.vy * h; ch.pz += ch.vz * h;
        }
    }

    /* Motion blur (CONFIG.MOTION_BLUR, postfx.js). What postfx needs is
       where each pixel's bit of course was on the screen a frame ago, and
       for that it needs a depth it does not have — the scene buffer is
       multisampled and its depth cannot be read back. So it assumes one:
       the ground is a level plane at the height of the ground under the
       ball, and anything above the horizon is far away. On a golf hole
       that is right where it matters (the grass streaming past the lens)
       and harmlessly wrong elsewhere. It is handed last frame's
       view-projection and this frame's camera and does the rest per pixel.

       On only while a shot is being watched from a seat that follows it,
       faded in with the ball's speed — and never across a cut: a camera
       that moved further in a frame than anything here can travel has been
       put somewhere, and a smear from the old place would be a smear of a
       different picture. */
    var _blurRot = new THREE.Matrix3(), _blurBall = new THREE.Vector3();
    function motionBlur(dt, world, speed) {
        if (!R.fx || !G3.postfx.motion) return;
        var MB = C.MOTION_BLUR, cam = R.camera, m = R.cam.mode;
        var seat = R.replay || ((m === 'follow' || m === 'side') && !R.fly && !R.dive && !R.lap);
        var want = world.moving && seat && !world.warping && !world.ride
            ? Math.max(0, Math.min(1, (speed - MB.FROM) / MB.SPAN)) : 0;
        // In over a few frames; out much faster, so a ball dropped back on
        // the tee after a penalty does not take the smear with it.
        R.blurK += (want - R.blurK) * (1 - Math.pow(want > R.blurK ? 0.02 : 1e-5, dt));
        if (want === 0 && R.blurK < 0.01) R.blurK = 0;
        cam.updateMatrixWorld();
        var prev = R.blurPrev;
        if (!prev) prev = R.blurPrev = { vp: new THREE.Matrix4(), pos: new THREE.Vector3(), ok: false };
        var jump = prev.ok ? cam.position.distanceTo(prev.pos) : Infinity;
        if (R.blurK > 0.01 && jump < 0.5 + 60 * dt) {
            var ball = world.ball;
            var under = P.surfaceTop(world.hole, ball.x, ball.z);
            _blurBall.set(ball.x, ball.y, ball.z).project(cam);
            G3.postfx.motion({
                k: R.blurK,
                vp: prev.vp,
                rot: _blurRot.setFromMatrix4(cam.matrixWorld),
                eye: cam.position,
                tanH: Math.tan(cam.fov * Math.PI / 360),
                aspect: cam.aspect,
                ground: under ? under.y : ball.y - 2,
                scale: MB.SHUTTER * (1 / 60) / Math.max(dt, 1 / 240),
                max: MB.MAX,
                ball: _blurBall.z < 1 ? [_blurBall.x * 0.5 + 0.5, _blurBall.y * 0.5 + 0.5] : [-9, -9],
                sharp: MB.SHARP
            });
        } else {
            G3.postfx.motion(null);
        }
        /* The bag's box, left sharp by the blur and the lens's colour split.
           Every frame while the picture blurs, now and then otherwise. */
        R.keepIn = (R.keepIn || 0) - 1;
        if (R.blurK > 0.01 || R.keepIn <= 0) {
            R.keepIn = 6;
            G3.postfx.keepSharp(G3.bag && G3.bag.screenBox && !R.replay && G3.bag.state.rig.visible
                ? G3.bag.screenBox(cam, cam.aspect) : null);
        }
        prev.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        prev.pos.copy(cam.position);
        prev.ok = true;
    }

    /* The camera on a loop (physics.js, "the loop").

       The seat behind the ball looks straight up the lane at a loop, and a
       loop seen from its foot is a hoop seen edge-on: the ride, which is the
       best thing on the course, was a ball going up and coming down a line.
       So while the ball is on the track — riding it, or falling off it — and
       for a third of a second after it comes out, turned to the ball by then, the camera stands off to the side and
       looks at the loop's face, on whichever side it already was so it never
       swings through the track. The ordinary easing in updateCamera carries
       it over and back; the seat itself is untouched, which is what the
       intro's hand-off is measured against. */
    var LOOP_HOLD = 0.3;   // seconds; 0.9 to v1.533.1 (the owner: "lingers for too long so you miss the ball")
    function watchLoop(world, dt) {
        var rd = world.ride || world.fall;
        if (rd && rd.loop) {
            R.loopCam = { L: rd.loop, F: rd.frame, base: rd.base, hold: LOOP_HOLD, side: R.loopCam ? R.loopCam.side : 0 };
        } else if (R.loopCam) {
            R.loopCam.hold -= dt;
            if (R.loopCam.hold <= 0 || !world.moving) R.loopCam = null;
        }
    }

    /* The camera through a pipe (physics.js, "the wormhole").

       From the seat behind the ball a pipe is a ball vanishing into the
       floor and then, across the hole, a ball dropping out of a sky the
       camera is not looking at. So the moment the ball is gone — the dark,
       while the portal opens — the picture cuts to a seat that holds both
       the portal and the exit: off to one side of the exit's heading and
       behind it, so the drop comes down across the frame and rolls on away
       from the lens. Cut, not eased, the way the replay cuts to the cup: the
       ball is nowhere for a fifth of a second, and a camera sweeping across
       the hole in that time is a smear. It holds for most of a second after
       the landing and then the ordinary easing carries it back to the seat.

       The seat is picked once, when the ride reaches the dark: the side the
       camera already stands on first, then the other, then wider and
       narrower, taking the first with a clear line to both the portal and
       the landing (a dome or a wall round the exit is exactly where a fixed
       seat would be looking at the back of something). */
    var WARP_SEATS = [0.8, 0.45, 1.2, 0.1, 1.6];
    function watchWarp(world, dt) {
        // A burrow is on one screen: the camera glides across with the ball.
        if (world.hole.mole) return;
        var wr = world.warping;
        if (wr && P.warpPhase(wr).phase !== 'swallow') {
            if (!R.warpCam || R.warpCam.key !== wr.px + ':' + wr.pz + ':' + wr.w.tx) R.warpCam = warpSeat(world.hole, wr);
            R.warpCam.hold = 0.85;
        } else if (R.warpCam) {
            R.warpCam.hold -= dt;
            /* Out of the exit the look goes with the ball. Held on the
               landing, a ball let go at any pace had left the side of a phone's
               picture before the seat let go of it (Three Doors Down). */
            if (!wr) {
                var wk = 1 - Math.exp(-dt * 7), wc = R.warpCam, wb = world.ball;
                wc.tx += (wb.x - wc.tx) * wk; wc.ty += (wb.y - wc.ty) * wk; wc.tz += (wb.z - wc.tz) * wk;
            }
            if (R.warpCam.hold <= 0 || !world.moving || wr) R.warpCam = null;
        }
    }

    function clearView(p, x, y, z) {
        _rayFrom.set(p.x, p.y, p.z);
        _rayDir.set(x - p.x, y - p.y, z - p.z);
        var len = _rayDir.length();
        if (len < 1e-3) return true;
        _rayDir.multiplyScalar(1 / len);
        _ray.set(_rayFrom, _rayDir);
        _ray.far = len;
        var hits = _ray.intersectObject(R.holeGroup, true), i;
        for (i = 0; i < hits.length; i++) {
            var o = hits[i].object;
            if (o.isMesh && o.visible && hits[i].distance < len - 0.5) return false;
        }
        return true;
    }

    function warpSeat(hole, wr) {
        var w = wr.w, fx = Math.sin(w.yaw), fz = Math.cos(w.yaw);
        // What it looks at: two fifths of the way from the landing to the portal.
        var tx = w.tx + (wr.px - w.tx) * 0.4, tz = w.tz + (wr.pz - w.tz) * 0.4;
        var ty = wr.ey + (wr.py - wr.ey) * 0.4;
        var dist = 5.4 + wr.back * 0.5 + (w.sky || 0) * 1.5;   // room for a rift hung high
        var cam = R.camera.position;
        var side = ((cam.x - w.tx) * fz - (cam.z - w.tz) * fx) < 0 ? -1 : 1;
        var best = null, i, k, a, s;
        for (i = 0; i < WARP_SEATS.length * 2 && !best; i++) {
            a = WARP_SEATS[i >> 1] * (i & 1 ? -side : side);
            var bx = -fx * Math.cos(a) + fz * Math.sin(a), bz = -fz * Math.cos(a) - fx * Math.sin(a);
            s = { x: tx + bx * dist, y: ty + 1.3, z: tz + bz * dist };
            var top = P.surfaceTop(hole, s.x, s.z);
            if (top && s.y < top.y + 1.1) s.y = top.y + 1.1;
            if (clearView(s, w.tx, wr.ey, w.tz) && clearView(s, wr.px, wr.py, wr.pz)) best = s;
            if (i === 0) k = s;
        }
        s = best || k;
        return { key: wr.px + ':' + wr.pz + ':' + w.tx, w: w, cut: true, hold: 0.85,
            px: s.x, py: s.y, pz: s.z, tx: tx, ty: ty, tz: tz };
    }

    function loopSeat(lc, out) {
        var L = lc.L, F = lc.F;
        // The middle of the circle, half way along the corkscrew's drift.
        var cx = L.x + F.lx * F.k * Math.PI, cz = L.z + F.lz * F.k * Math.PI, cy = lc.base + L.R;
        if (!lc.side) {
            var cam = R.camera.position;
            lc.side = ((cam.x - cx) * F.lx + (cam.z - cz) * F.lz) < 0 ? -1 : 1;
        }
        var d = L.R * 3.2 + 2.6;
        out.px = cx + F.lx * lc.side * d - F.fx * L.R * 0.6;
        out.pz = cz + F.lz * lc.side * d - F.fz * L.R * 0.6;
        out.py = cy + L.R * 0.4;
        out.tx = cx; out.ty = cy; out.tz = cz;
        return out;
    }

    /* Clearing the air for the map.

       An overview on a misty hole used to be a grey rectangle: the fog is set
       from the theme and scaled by the weather (buildHole), and both are
       chosen for a camera standing on the course, not one forty units above
       it. So is the rain, and so are the mist banks — which the overview looks
       at *through*, four sheets of it, from directly overhead.

       Rather than special-case the weather, the camera lifts it. `lift` runs 0
       to 1 with the view and eases over about a second, and three things ride
       on it: the fog's near and far are pushed out past whatever the map is
       standing back to, the rain and the mist thin out (weather.js's
       setAtmosphere), and the two markers below come up. Drop back to the
       course and every one of them returns to what the weather asked for.

       The weather on the ground is untouched: the hole is playing in exactly
       the mist it was, and looks it the moment you are back behind the ball. */

    /* The tracking lens (LONG_CAM.TRACK): under a held chase the camera
       stands still while the ball flies away from it, so on a fixed lens the
       ball shrank to a third of its size and grew back as the eye walked up
       after it — a zoom out and in made by the camera standing still. This
       zooms in as the ball leaves, the way a camera on a tripod at a
       tournament does, so the ball keeps TRACK of its size: the lens's
       half-angle goes as (distance at the strike / distance now) ^ TRACK.
       By the chase's weight, so it opens back as the eye arrives at the
       seat — where the distance is the strike's again anyway. */
    function trackFov(world, base) {
        var ch = R.chase, LC = C.LONG_CAM;
        if (!ch || ch.rides || !(LC.TRACK > 0) || !ch.d3 || R.cam.mode !== 'follow') return base;
        var b = world.ball, cp = R.camera.position;
        var d = Math.sqrt((cp.x - b.x) * (cp.x - b.x) + (cp.y - b.y) * (cp.y - b.y) + (cp.z - b.z) * (cp.z - b.z));
        var r = Math.min(1, ch.d3 / Math.max(d, 1e-3));
        var tight = 2 * Math.atan(Math.tan(base * Math.PI / 360) * Math.pow(r, LC.TRACK)) * 180 / Math.PI;
        tight = Math.max(LC.TRACK_MIN || 12, tight);
        return base + (tight - base) * Math.max(0, Math.min(1, ch.w));
    }
})(window.G3);
