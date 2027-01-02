/* What the drawing files share: `R`, the module state (scene, camera, the
   hole's meshes, the quality tier), and `G3.draw`, the table they reach each
   other through. The renderer is render.js with its larger subjects in files
   of their own: render-grass, -ground, -trees, -props, -machines, -land,
   -bunkers and -camera. A name one file defines and another uses goes on
   `G3.draw` (`DW`) at the top of the file that owns it, and is read as
   `DW.name` when it is needed. This file loads first and render.js last, so nothing may call
   another drawing file while it is loading. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;
    var DW = G3.draw = {};

    // Used by the other drawing files.
    DW.dprFor = dprFor;
    DW.shellCountFor = shellCountFor;
    DW.grassLift = grassLift;
    DW.shotForecast = shotForecast;
    DW.shotPathDist = shotPathDist;
    DW.shotBounds = shotBounds;
    DW.shotNear = shotNear;

    /* Where the ball was a moment ago, easing up to it: plants lean away from the
       line between and the mist is parted along it. */
    DW.WAKE = { value: new THREE.Vector4() };
    /* Gusts running over the long grass (shaders.js, turfGust): which way, how
       far the waves have come, how strong. */
    DW.GUST = { value: new THREE.Vector4(1, 0, 0, 0) };

    /* ── module state ───────────────────────────────────────────────────── */

    var R = {
        ready: false,
        cupR: G3.CONFIG.HOLE_R, cupD: G3.CONFIG.CUP_DEPTH,   // buildHole: G3.holeR / G3.cupDepth
        nest: { value: new THREE.Vector4(0, 0, 0, 0) },      // the turf's nest round the ball (nestBall)
        sight: { value: new THREE.Vector4(0, 0, 0, 0) },     // the see-through line from the eye to the ball (sightBall)
        bladeZone: { value: new THREE.Vector4(0, 0, 0, 0) }, // Home Turf 3D grass blade patch (cx, cz, innerR, outerR)
        bladeShow: { value: 0 },   // how much of that patch is standing, 0..1 (updateGrassBlades)
        cupHole: { value: new THREE.Vector4(0, 0, 0, 0) },   // the cup's mouth, kept open in the turf and the ground (openCup)
        // Splash waves on the water, filled in by groundfx.js, read by every water shader.
        ripN: { value: 0 },
        ripA: { value: (function () { var a = [], i; for (i = 0; i < 8; i++) a.push(new THREE.Vector4()); return a; })() },
        ripB: { value: (function () { var a = [], i; for (i = 0; i < 8; i++) a.push(new THREE.Vector4()); return a; })() },
        // Baked laser canopy cover driving tallhed forest-floor shading (setCanopy).
        canopyMap: { value: (function () { var t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; return t; })() },
        canopyBox: { value: new THREE.Vector4(0, 0, 0, 0) },
        // A course with a forest floor (render-forest.js): the colours of its two
        // kinds of growth that differ by course, and in the first's w whether there is one.
        forestA: { value: new THREE.Vector4(0, 0, 0, 0) },
        forestB: { value: new THREE.Vector4(0, 0, 0, 0) },
        // The soft edge of a traced fairway, feathered into the rough (syncFairwayEdge).
        fwyMap: { value: (function () { var t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat); t.needsUpdate = true; return t; })() },
        fwyBox: { value: new THREE.Vector4(0, 0, 0, 0) },
        // The track the ball rolls into the grass (trackBall; shaders.js → the turf).
        track: { value: (function () { var a = [], i; for (i = 0; i < 16; i++) a.push(new THREE.Vector4(0, 0, 0, -1)); return a; })() },
        trackBox: { value: new THREE.Vector4(0, 0, 0, 0) },
        trackW: { value: new THREE.Vector2(0, 0) },
        scene: null, camera: null, renderer: null,
        holeGroup: null, ball: null, aimGroup: null, pathCone: null, pathHead: null, arrow: null,
        flagCloth: null, flagPole: null, cupMesh: null,
        pin: null, flagSwivel: null, flagRest: null, pinShake: 0,
        movers: [],            // { mesh, wall } — updated from physics each frame
        shells: [],            // { mesh, x, z, k, phase } — the grass, leaned by the wind
        grassBlades: null,     // Home Turf instanced 3D curved grass blades mesh
        restSpot: null,        // where the shot in play lands & stops (game.js planCamera), for early grass & LODs
        shotMoving: false,     // whether the ball is currently moving on that shot
        bladeState: null,      // backing buffers & repack state for grassBlades
        waterMats: [],         // water shaders whose clock and wind we advance
        sky: null,             // the sky shader's material, for the same reason
        sun: null,             // the directional light, and where it is pointing
        sunDir: new THREE.Vector3(0, 1, 0),
        sunUv: new THREE.Vector2(0.5, 1.2),
        surf: null,            // the hole's shared surface materials
        pathBuilds: 0,         // preview recomputes, for the inspector
        theme: null, weather: null,
        cam: {
            yaw: 0, pitch: 0.46, dist: 9, target: new THREE.Vector3(),
            mode: 'follow',   // …or 'side' or 'over'; see updateCamera
            sideSign: 1,      // which side of the shot the side view stands on
            /* Where the player has walked round to, measured off the aim line
               rather than off the world: the shot still turns the camera with
               it, and this is the angle it is watched from. Zero is straight
               behind the ball, and a new hole puts it back there. It is an
               offset on whichever seat `mode` has chosen, so the dial still
               walks you round a hole you are looking at side on or from above. */
            view: 0,
            /* …unless the camera is locked, in which case it is measured off
               `bearing` — a fixed direction in the world — and the aim is free
               to turn underneath it without dragging the picture round. */
            lock: false, bearing: 0,
            kick: 0,          // impact flinch, decays
            speedPull: 0,     // extra distance while the ball is quick
            demoT: 0,         // how long the demo's orbit has been turning
            flight: { x: 0, y: 8, z: 0, yaw: 0, pitch: -0.25 },
            preFlightMode: 'follow'
        },
        smooth: { pos: new THREE.Vector3(), target: new THREE.Vector3(), started: false },
        particles: null, pAlive: 0,
        marks: null,           // the overview's ball ring and the two at the cup
        lift: 0,               // 0 on the course, 1 overhead; see atmosphere()
        fly: null,             // the intro sweep while one is running; see flyCamera()
        wipe: null,            // the wipe that covers its cut; see stepWipe()
        snapWanted: false,     // the frame to take the outgoing picture of (game.js)
        snapReady: false,
        replay: null,          // the ace replay's camera while one plays; see replayCamera()
        launch: null,          // the seat letting go at the strike; see launchLag()
        shortCam: null,        // calm cup-framed camera near the hole on long holes; see watchShort()
        wasMoving: false,      // …which is how a strike is noticed
        blurK: 0, blurPrev: null,   // motion blur's strength and last frame's camera; see motionBlur()
        overDist: 0, overRadius: 0,
        lastBall: new THREE.Vector3(),
        clock: 0,
        quality: 'auto'
    };

    function dprFor() {
        var T = C.QUALITY_TIERS && C.QUALITY_TIERS[R.quality];
        var cap = T && T.dprCap ? T.dprCap : 2;
        if (R.quality === 'auto' && R.autoStep !== undefined && C.QUALITY_AUTO) {
            var rung = DW.autoRung();
            cap = rung.dpr || cap;
            /* And no more pixels than the rung has for a touch screen. The
               ratio alone was set on phones, where 2 is under 1.7 million
               pixels; on an iPad it is 3.9 to 5.7 million, four samples each,
               on much the same chip. Never under 1. */
            if (R.liveCoarse && rung.mp && R.cssW && R.cssH) {
                cap = Math.min(cap, Math.max(1, Math.sqrt(rung.mp * 1e6 / (R.cssW * R.cssH))));
            }
            /* A computer may go under 1. A monitor at 100% scaling is 1
               already, so every rung drew the same pixels at the same cost and
               a slow machine had nowhere to go. A live world has `k` for it. */
            if (!R.liveCoarse && !R.live && rung.desk) cap = Math.min(cap, (window.devicePixelRatio || 1) * rung.desk);
        }
        return Math.min(window.devicePixelRatio || 1, cap);
    }

    function shellCountFor() {
        var T = C.QUALITY_TIERS && C.QUALITY_TIERS[R.quality];
        /* Never more than were built: a touch screen builds four, High asks for
           six, and the sixth is the one layer kept far off (render-trees.js,
           updateLOD). It was not there, so past the solid mat neither grass
           nor the ground under it was drawn, and Ashdown's greens were pits. */
        if (T && R.quality !== 'auto' && T.shells) return Math.min(DW.SHELL_LAYERS, T.shells);
        if (R.quality === 'auto' && R.autoStep !== undefined && C.QUALITY_AUTO) return Math.min(DW.SHELL_LAYERS, DW.autoRung().shells || DW.SHELL_LAYERS);
        return DW.SHELL_LAYERS;
    }

    /* How high the grass on a kind of ground stands as drawn: the top shell
       still showing at this quality (each layer stands at (i + 0.3) / layers
       of SHELL_HEIGHT, and the lowest `want` are shown). groundfx.js lays its
       dents, track and bare earth among the blades by it — a mark on the
       ground itself is under the lawn and cannot be seen. */
    function grassLift(kind) {
        var h = DW.SHELL_HEIGHT[kind];
        if (!h) return 0;
        var want = Math.min(DW.SHELL_LAYERS, shellCountFor());
        return want > 0 ? h * (want - 0.7) / DW.SHELL_LAYERS : 0;
    }

    /* Where the shot in play will land and roll to rest (game.js planCamera),
       so streaming grass/forest/roots and distance LODs can prepare that
       corridor while the ball is still in flight. */
    function shotForecast(hole) {
        var s = R.restSpot;
        return s && R.shotMoving && s.hole === (hole || R.hole) ? s : null;
    }
    function shotBounds(shot) {
        if (shot._box) return shot._box;
        var minX = shot.x, maxX = shot.x, minZ = shot.z, maxZ = shot.z, r = shot.roll;
        if (r && r.length >= 2) {
            for (var i = 0; i < r.length; i += 2) {
                if (r[i] < minX) minX = r[i];
                if (r[i] > maxX) maxX = r[i];
                if (r[i + 1] < minZ) minZ = r[i + 1];
                if (r[i + 1] > maxZ) maxZ = r[i + 1];
            }
        }
        return (shot._box = { minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ });
    }
    function shotPathDist(shot, x, z) {
        if (!shot) return Infinity;
        var r = shot.roll;
        if (!r || r.length < 4) return Math.hypot(x - shot.x, z - shot.z);
        var best = Infinity;
        for (var i = 0; i < r.length - 2; i += 2) {
            var ax = r[i], az = r[i + 1], dx = r[i + 2] - ax, dz = r[i + 3] - az;
            var l2 = dx * dx + dz * dz;
            var t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
            var px = x - (ax + dx * t), pz = z - (az + dz * t), d2 = px * px + pz * pz;
            if (d2 < best) best = d2;
        }
        return Math.sqrt(best);
    }
    function shotNear(shot, x, z, pad) {
        if (!shot) return false;
        var b = shotBounds(shot);
        if (x < b.minX - pad || x > b.maxX + pad || z < b.minZ - pad || z > b.maxZ + pad) return false;
        return shotPathDist(shot, x, z) <= pad;
    }

    DW.R = R;
})(window.G3);
