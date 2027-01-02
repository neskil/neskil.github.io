/* What moves or glows: belts, turntables, magnets, black holes, loops, and
   the grid world's floor, ripples and wake. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;
    var P = G3.physics;
    var TX = G3.textures;
    var SH = G3.shaders;
    var DW = G3.draw;
    var R = DW.R;

    // Used by the other drawing files.
    DW.addGrid = addGrid;
    DW.stepRipples = stepRipples;
    DW.ripple = ripple;
    DW.clearRipples = clearRipples;
    DW.stepWake = stepWake;
    DW.gridGlass = gridGlass;
    DW.addVoidRims = addVoidRims;
    DW.addWells = addWells;
    DW.addNeonBackdrop = addNeonBackdrop;
    DW.tintRainbow = tintRainbow;
    DW.rainbowGlass = rainbowGlass;
    DW.markMat = markMat;
    DW.chevronShape = chevronShape;
    DW.addBelt = addBelt;
    DW.stepBelts = stepBelts;
    DW.addTurntable = addTurntable;
    DW.raftGroup = raftGroup;
    DW.addRaft = addRaft;
    DW.addHoist = addHoist;
    DW.addMaze = addMaze;
    DW.addFerry = addFerry;
    DW.stepRafts = stepRafts;
    DW.addSurf = addSurf;
    DW.addSeesaw = addSeesaw;
    DW.addBurrow = addBurrow;
    DW.stepMole = stepMole;
    DW.addWheel = addWheel;
    DW.stepWheel = stepWheel;
    DW.addCoaster = addCoaster;
    DW.addHoops = addHoops;
    DW.addFan = addFan;
    DW.stepFans = stepFans;
    DW.addHatches = addHatches;
    DW.addGeyser = addGeyser;
    DW.addDragon = addDragon;
    DW.addSkate = addSkate;
    DW.addDrawbridge = addDrawbridge;
    DW.addStriker = addStriker;
    DW.stepStriker = stepStriker;
    DW.addCannon = addCannon;
    DW.stepCannon = stepCannon;
    DW.addSaucer = addSaucer;
    DW.stepSaucer = stepSaucer;
    DW.stepDragon = stepDragon;
    DW.stepGeyser = stepGeyser;
    DW.stepSurf = stepSurf;
    DW.addLoose = addLoose;
    DW.stepLoose = stepLoose;
    DW.addHouse = addHouse;
    DW.stepBroom = stepBroom;
    DW.addRiver = addRiver;
    DW.stepRiver = stepRiver;
    DW.addDuck = addDuck;
    DW.addBricks = addBricks;
    DW.stepBricks = stepBricks;
    DW.addHorde = addHorde;
    DW.stepHorde = stepHorde;
    DW.addTwins = addTwins;
    DW.stepTwins = stepTwins;
    DW.addHours = addHours;
    DW.stepHours = stepHours;
    DW.addMoonLine = addMoonLine;
    DW.addSpring = addSpring;
    DW.stepSprings = stepSprings;
    DW.addRollover = addRollover;
    DW.addMagnets = addMagnets;
    DW.stepMagnets = stepMagnets;
    DW.stepRollovers = stepRollovers;
    DW.blackHole = blackHole;
    DW.addMouth = addMouth;
    DW.smooth01 = smooth01;
    DW.swallowAt = swallowAt;
    DW.stepBlackHoles = stepBlackHoles;
    DW.lensList = lensList;
    DW.addLoop = addLoop;

    /* The grid off the course, for a theme that asks for one (Challenge
       mode's `neon`): a square of lines on the floor round the hole, out to
       the fog, unlit, so the bloom in postfx is what makes them glow. On the
       course the grid is in the glass itself (gridGlass). */
    var _hsl = new THREE.Color();
    // How bright the glass is in its own colour: dark, so the lines stay the
    // brightest thing on it — 0.13 read as painted plastic.
    var RAINBOW_GLASS = DW.RAINBOW_GLASS = 0.055;
    function addGrid(group, hole, theme) {
        var G = theme.grid, b = hole.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
        var R0 = 140, s = G.floorEvery || 3, fl = [], y = theme.surroundY + 0.02, v;
        for (v = -R0; v <= R0; v += s) {
            fl.push(cx + v, y, cz - R0, cx + v, y, cz + R0);
            fl.push(cx - R0, y, cz + v, cx + R0, y, cz + v);
        }
        var fgeo = new THREE.BufferGeometry();
        fgeo.setAttribute('position', new THREE.Float32BufferAttribute(fl, 3));
        group.add(new THREE.LineSegments(fgeo, new THREE.LineBasicMaterial({ color: G.floor || G.colour, fog: true })));
    }

    /* The grid, drawn by the glass itself. It used to be LineSegments laid
       over the ground, sampled off the true height field and lifted clear of
       it — and the ground is drawn as flat triangles a half unit across, so on
       every curve the lines and the floor parted company and the grid hovered
       (the owner's screenshot). Computing the lines in the fragment shader
       from the world position puts them exactly on the surface at any
       curvature: one line a unit, a pixel or so wide whatever the distance
       (fwidth), in the theme's colour or — on a rainbow pad — in the pad's
       own colour, brightened. */
    /* Ripples in the glass (the owner: "I'd rather have ripples as the ball
       rolls on the surface"). They used to be flat rings of light laid over
       the floor with the depth test off, which on a wave is a flat disc
       hanging over the hills — a second floor that ignored the grid. Now the
       glass draws them itself, off the same world position as the grid:
       each source is a ring running outwards that pushes the lines aside as
       it passes and lights them a little, so a ripple is exactly on the
       surface at any curvature. The sources are a small ring buffer that
       frame() ages and the ball feeds (stepRipples); the uniforms are one
       shared object, so both glass materials see the same ripples. */
    var RIPPLES = 8, RIPPLE_LIFE = 2.4;
    var RIPPLE_U = {
        pos: { value: [] },     // x, y, z, strength (0 = idle)
        age: { value: [] }      // seconds since it was dropped
    };
    (function () {
        for (var i = 0; i < RIPPLES; i++) {
            RIPPLE_U.pos.value.push(new THREE.Vector4(0, 0, 0, 0));
            RIPPLE_U.age.value.push(0);
        }
    })();
    var RIPPLE_GLSL = [
        'vec2 gwarp = vec2(0.0);',
        'float glit = 0.0, wglow = 0.0;',
        'for (int i = 0; i < ' + RIPPLES + '; i++) {',
        '  vec4 rp = ripPos[i];',
        '  if (rp.w <= 0.0) continue;',
        '  vec2 rd = vGridPos.xz - rp.xz;',
        '  float rr = length(rd) + 1e-4;',
        '  float ra = ripAge[i];',
        // The front runs out at 1.6 units a second; behind it a short train
        // of crests, fading with age, with distance, and on another level.
        '  float rx = rr - ra * 1.6;',
        '  float env = exp(-rx * rx * 3.0) * (1.0 - smoothstep(0.0, ' + RIPPLE_LIFE.toFixed(1) + ', ra));',
        '  env *= rp.w / (1.0 + rr * 0.6) * (1.0 - smoothstep(0.6, 1.4, abs(vGridPos.y - rp.y)));',
        '  float rw = sin(rx * 9.0) * env;',
        '  gwarp += rd / rr * rw * 0.09;',
        '  glit += max(rw, 0.0) * 0.35;',
        '}'
    ].join('\n');

    function stepRipples(dt) {
        var p = RIPPLE_U.pos.value, a = RIPPLE_U.age.value;
        for (var i = 0; i < RIPPLES; i++) {
            if (p[i].w <= 0) continue;
            a[i] += dt;
            if (a[i] > RIPPLE_LIFE) p[i].w = 0;
        }
    }
    var _ripAt = 0;
    function ripple(x, y, z, strength) {
        _ripAt = (_ripAt + 1) % RIPPLES;
        RIPPLE_U.pos.value[_ripAt].set(x, y, z, Math.min(1, strength));
        RIPPLE_U.age.value[_ripAt] = 0;
    }
    function clearRipples() {
        for (var i = 0; i < RIPPLES; i++) RIPPLE_U.pos.value[i].w = 0;
        clearWake();
    }

    /* The wake (the owner: "more like the wake from a boat when you roll").
       A rolling ball drops a breadcrumb every quarter unit; the glass finds
       the nearest stretch of that trail and draws the two arms of a V off
       it, opening at the Kelvin angle (about 19.5 degrees, so each arm sits
       0.354 of the distance behind the ball out to the side) and broken into
       little feathered crests, with a few transverse ripples between them.
       Like the rings, it pushes the grid lines rather than painting over
       them, so it lies on the surface. Each crumb is x, y, z and how far
       behind the ball it is now; wakeInfo is its age and its strength, so a
       ball that stops leaves a V that settles rather than vanishing, and a
       ball that leaves the ground breaks the trail (strength 0). Crumb 0 is
       the ball itself. */
    var WAKE = 20, WAKE_STEP = 0.25, WAKE_LIFE = 2.6;
    var WAKE_U = { pos: { value: [] }, info: { value: [] }, on: { value: 0 } };
    var _wake = [];      // the crumbs: x, y, z, at (distance rolled), born, strength
    (function () {
        for (var i = 0; i < WAKE; i++) {
            WAKE_U.pos.value.push(new THREE.Vector4(0, 0, 0, 0));
            WAKE_U.info.value.push(new THREE.Vector2(0, 0));
            _wake.push({ x: 0, y: 0, z: 0, at: 0, born: 0, k: 0 });
        }
    })();
    var WAKE_GLSL = [
        'if (wakeOn > 0.5) {',
        '  float wd = 1e9, ws = 0.0, wa = 0.0, wk = 0.0; vec2 wn = vec2(0.0), wt = vec2(0.0);',
        '  for (int i = 0; i < ' + (WAKE - 1) + '; i++) {',
        '    vec2 k0 = wakeInfo[i], k1 = wakeInfo[i + 1];',
        '    if (k0.y <= 0.0 || k1.y <= 0.0) continue;',
        '    vec4 p0 = wakePos[i], p1 = wakePos[i + 1];',
        '    if (abs(vGridPos.y - p0.y) > 1.2) continue;',
        '    vec2 sg = p1.xz - p0.xz, rel = vGridPos.xz - p0.xz;',
        '    float t = clamp(dot(rel, sg) / max(dot(sg, sg), 1e-5), 0.0, 1.0);',
        '    vec2 off = rel - sg * t;',
        '    float d = length(off);',
        '    if (d < wd) { wd = d; wn = off / max(d, 1e-4); wt = sg / max(length(sg), 1e-4); ws = mix(p0.w, p1.w, t);',
        '      wa = mix(k0.x, k1.x, t); wk = mix(k0.y, k1.y, t); }',
        '  }',
        '  if (wd < 1e8) {',
        '    float arm = 0.12 + ws * 0.354;',
        '    float wide = 0.09 + ws * 0.05;',
        '    float ax = (wd - arm) / wide;',
        '    float fade = wk * (1.0 - smoothstep(0.0, ' + WAKE_LIFE.toFixed(1) + ', wa))',
        '      * smoothstep(0.0, 0.35, ws) * (1.0 - smoothstep(' + ((WAKE - 3) * WAKE_STEP * 0.6).toFixed(2) + ', ' + ((WAKE - 2) * WAKE_STEP).toFixed(2) + ', ws));',
        // The arms: crests a few across, feathered along their length.
        '    float armW = exp(-ax * ax * 0.5) * sin(ax * 2.4) * (0.65 + 0.35 * sin(ws * 11.0 - wd * 6.0));',
        // Between them, faint transverse crests square to the track.
        '    float inside = (1.0 - smoothstep(arm * 0.7, arm, wd)) * sin(ws * 9.0) * 0.35;',
        // The arms push the lines outwards, the transverse crests along the
        // track: pushing those sideways too zig-zags the line down the middle.
        '    float wv = (armW + inside) * fade;',
        '    gwarp += (wn * armW + wt * inside) * fade * 0.14;',
        '    glit += max(wv, 0.0) * 0.6;',
        // And the crests shine a little on their own, so the V reads between
        // the lines as well as in them.
        '    wglow += max(wv, 0.0) * 0.22 + max(-wv, 0.0) * 0.04;',
        '  }',
        '}'
    ].join('\n');

    function clearWake() {
        for (var i = 0; i < WAKE; i++) { _wake[i].k = 0; WAKE_U.info.value[i].y = 0; }
        WAKE_U.on.value = 0;
        R.wakeRolled = 0;
        R.wakeLast = null;
    }
    /* Called every frame: lays a crumb when the ball has rolled far enough on
       glass, breaks the trail when it is in the air, keeps crumb 0 on the
       ball, and writes the distances and ages the shader reads. */
    function stepWake(world, speed) {
        var b = world.ball, i, c, live = false, head = _wake[0];
        if (world.moving) {
            var last = R.wakeLast;
            if (last) R.wakeRolled += Math.sqrt((b.x - last.x) * (b.x - last.x) + (b.z - last.z) * (b.z - last.z));
            R.wakeLast = { x: b.x, z: b.z };
        }
        function lay(k) {           // a new crumb at 1, the oldest recycled
            c = _wake.pop();
            _wake.splice(1, 0, c);
            c.x = b.x; c.y = b.y - G3.ballR(R.hole); c.z = b.z;
            c.at = R.wakeRolled; c.born = R.clock; c.k = k;
        }
        if (world.moving && world.grounded && speed > 0.2) {
            var k = Math.min(1, 0.3 + speed * 0.12);
            if (_wake[1].k <= 0 || R.wakeRolled - _wake[1].at >= WAKE_STEP) lay(k);
            head.x = b.x; head.y = b.y - G3.ballR(R.hole); head.z = b.z;
            head.at = R.wakeRolled; head.born = R.clock; head.k = k;
        } else if (world.moving && !world.grounded) {
            // In the air: what was drawn stays and settles, and a break goes
            // in so the next stretch on the ground starts a trail of its own.
            head.k = 0;
            if (_wake[1].k > 0) lay(0);
        }
        for (i = 0; i < WAKE; i++) {
            c = _wake[i];
            var age = R.clock - c.born, on = c.k > 0 && age < WAKE_LIFE;
            WAKE_U.pos.value[i].set(c.x, c.y, c.z, R.wakeRolled - c.at);
            WAKE_U.info.value[i].set(age, on ? c.k : 0);
            if (on) live = true;
        }
        WAKE_U.on.value = live ? 1 : 0;
    }

    function gridGlass(mat, theme) {
        var grid = theme.glassGrid || theme.grid;
        if (!grid) return mat;
        var col = new THREE.Color(grid.colour), every = grid.every || 1;
        mat.extensions = { derivatives: true };
        mat.onBeforeCompile = function (sh) {
            sh.uniforms.gridCol = { value: col };
            sh.uniforms.gridEvery = { value: every };
            sh.uniforms.ripPos = RIPPLE_U.pos;
            sh.uniforms.ripAge = RIPPLE_U.age;
            sh.uniforms.wakePos = WAKE_U.pos;
            sh.uniforms.wakeInfo = WAKE_U.info;
            sh.uniforms.wakeOn = WAKE_U.on;
            sh.vertexShader = 'varying vec3 vGridPos;\n' + sh.vertexShader.replace(
                '#include <project_vertex>',
                '#include <project_vertex>\n vGridPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
            sh.fragmentShader = 'varying vec3 vGridPos;\nuniform vec3 gridCol;\nuniform float gridEvery;\n' +
                'uniform vec4 ripPos[' + RIPPLES + '];\nuniform float ripAge[' + RIPPLES + '];\n' +
                'uniform vec4 wakePos[' + WAKE + '];\nuniform vec2 wakeInfo[' + WAKE + '];\nuniform float wakeOn;\n' +
                sh.fragmentShader.replace('#include <fog_fragment>', [
                    RIPPLE_GLSL,
                    WAKE_GLSL,
                    'vec2 gq = (vGridPos.xz - gwarp) / gridEvery;',
                    'vec2 gf = max(fwidth(gq), vec2(1e-4));',
                    'vec2 gw = abs(fract(gq - 0.5) - 0.5) / gf;',
                    'float gl = 1.0 - min(min(gw.x, gw.y), 1.0);',
                    // Where a unit of grid is down to a few pixels — far
                    // off, or a slope seen edge on — the lines would merge
                    // into a solid bright band and the bloom would spread it,
                    // so they fade out instead of crowding.
                    'gl *= 1.0 - smoothstep(0.22, 0.5, max(gf.x, gf.y));',
                    '#ifdef USE_COLOR',
                    'vec3 gc = min(vColor * 11.0, vec3(1.0));',
                    '#else',
                    'vec3 gc = gridCol;',
                    '#endif',
                    'gl_FragColor.rgb += gc * gl * (1.0 + glit) + gc * glit * 0.08 + gc * wglow;',
                    '#include <fog_fragment>'
                ].join('\n'));
        };
        mat.customProgramCacheKey = function () { return 'gridglass'; };
        return mat;
    }

    // A lit lip round each hole in the glass, on the ground's own height, so
    // a void reads from the tee as a mouth rather than a missing patch.
    function addVoidRims(group, pad) {
        var pts = [], i, k, v, a0, a1, n = 40;
        for (i = 0; i < pad.voids.length; i++) {
            v = pad.voids[i];
            for (k = 0; k < n; k++) {
                a0 = k / n * Math.PI * 2; a1 = (k + 1) / n * Math.PI * 2;
                pts.push(v.x + Math.cos(a0) * v.r, P.padHeight(pad, v.x + Math.cos(a0) * v.r, v.z + Math.sin(a0) * v.r) + 0.03, v.z + Math.sin(a0) * v.r,
                         v.x + Math.cos(a1) * v.r, P.padHeight(pad, v.x + Math.cos(a1) * v.r, v.z + Math.sin(a1) * v.r) + 0.03, v.z + Math.sin(a1) * v.r);
            }
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        group.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x27f0ff })));
    }

    /* A gravity well, drawn as the black hole it is (v1.129.0; the owner on
       the sphere and two flat rings it used to be: "very ugly"). Three parts,
       from the shader every black hole in the game shares (see "the black
       hole", below):

         · **the disc on the ground**, which is the reading that matters to a
           player: it reaches out to where the pull falls to a tenth of the
           hole's gravity (`wellReach`), so the ground it darkens and the rings
           feeding in across it are the ground the ball will be bent on. Its
           horizon is the core exactly — inside that the ball is gone.
         · **a black sphere** standing in the middle, which is the one solid
           -looking thing: it is drawn opaque and writes depth, so the near
           half of the disc passes in front of it and the far half behind,
           the way a disc round a black hole does.
         · **the glow round the sphere**, turned to the camera: a photon ring
           on its silhouette and a short bright halo — and postfx bends the
           picture round it (`lensList`), which is what lifts the far side of
           the disc up over the top. */
    function wellReach(hole, w) {
        if (w.reach) return w.reach;     // a whirlpool says where its water goes slack
        var g = P.gravityOf(hole);
        var d = Math.sqrt(Math.max(0, w.pull / (0.1 * g) - w.core * w.core));
        return Math.max(w.core * 3, Math.min(w.core * 6, d));
    }

    // A theme can paint the wells' discs in its own world's inks
    // (`wellHot`, `wellCool`); the default is gold into violet.
    function addWells(group, hole, theme) {
        var hot = theme && theme.wellHot, cool = theme && theme.wellCool;
        hole.wells.forEach(function (w) {
            var top = P.surfaceTop(hole, w.x, w.z), y = top ? markY(top.pad, w.x, w.z) : MARK_LIFT;
            var reach = wellReach(hole, w);
            var disc = blackHole({ size: reach, hor: w.core / reach,
                ring: Math.min(0.7, w.core * 1.9 / reach), feed: 2.4, shade: 0.95, beam: 0.35, gain: 1.3, rim: 0.9,
                hot: hot, cool: cool });
            disc.rotation.x = -Math.PI / 2;
            disc.position.set(w.x, y, w.z);
            group.add(disc);
            var rs = w.core * 0.66;
            var cy = y + rs * 0.42;
            var core = new THREE.Mesh(new THREE.SphereGeometry(rs, 32, 20),
                new THREE.MeshBasicMaterial({ color: 0x000000 }));
            core.position.set(w.x, cy, w.z);
            group.add(core);
            var glow = blackHole({ facing: true, size: rs * 2.6, hor: 1 / 2.6, ring: 1.25 / 2.6,
                feed: 0, shade: 0, beam: 0.55, order: 1, hot: hot, cool: cool });
            glow.position.set(w.x, cy, w.z);
            group.add(glow);
            R.wells.push({ w: w, disc: disc, glow: glow, core: core, cx: w.x, cy: cy, cz: w.z, rs: rs, gulp: 0 });
        });
    }

    /* The grid world's horizon: a striped sunset sun standing behind the
       flag, and a ring of wireframe mountains round the whole world — the
       two things every picture of the genre has, and the reason the sky is
       violet rather than black. Both are unfogged (they are two hundred units
       out, where the fog has long since closed) and unlit. */
    var NEON_SUN_VS = [
        'varying vec2 vUv;',
        'void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
    ].join('\n');
    var NEON_SUN_FS = [
        'varying vec2 vUv;',
        'void main() {',
        '  vec2 p = vUv * 2.0 - 1.0;',
        '  float r = length(p);',
        '  if (r > 1.0) discard;',
        '  vec3 top = vec3(1.0, 0.86, 0.32), bot = vec3(1.0, 0.16, 0.56);',
        '  vec3 c = mix(bot, top, smoothstep(-0.9, 0.85, p.y));',
        // Bands cut across the lower half, widening towards the bottom.
        '  if (p.y < 0.05) {',
        '    float t = (0.05 - p.y) / 1.05;',
        '    float band = fract((0.05 - p.y) * 7.0);',
        '    if (band < 0.18 + t * 0.55) discard;',
        '  }',
        // edge0 < edge1, always: smoothstep with them reversed is undefined in
        // GLSL, and this GPU's answer to it was zero — an invisible sun.
        '  float rim = 1.0 - smoothstep(0.92, 1.0, r);',
        '  gl_FragColor = vec4(c * 1.15, rim);',
        '}'
    ].join('\n');
    function addNeonBackdrop(group, hole, theme) {
        var b = hole.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
        var dir = Math.atan2(hole.cup.x - hole.tee.x, hole.cup.z - hole.tee.z), D = 230;
        var sun = new THREE.Mesh(new THREE.PlaneGeometry(76, 76), new THREE.ShaderMaterial({
            vertexShader: NEON_SUN_VS, fragmentShader: NEON_SUN_FS,
            transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide
        }));
        /* Setting, not risen: the play camera looks down at the ball and
           sees barely a degree above the horizon, so a sun up in the sky is a
           sun nobody sees. Its middle sits on the horizon and the floor hides
           the lower half, which is how the picture always goes. */
        sun.position.set(cx + Math.sin(dir) * D, theme.surroundY + 6, cz + Math.cos(dir) * D);
        sun.lookAt(cx, theme.surroundY + 6, cz);
        sun.renderOrder = -1;
        group.add(sun);

        // The mountains: a ridge round a circle, every vertex tied down to
        // the floor and to its neighbour's foot, which is what a wireframe
        // range looks like. Cyan at the foot, magenta at the peaks.
        var n = 180, R0 = 200, y0 = theme.surroundY, pts = [], cols = [], i, a, h, x, z, nx, nz, nh, an;
        var foot = new THREE.Color(0x27f0ff), peak = new THREE.Color(0xff3df2);
        function height(t) {
            return Math.max(0, 9 * Math.sin(t * 3) + 6 * Math.sin(t * 7 + 1.3) + 4 * Math.sin(t * 13 + 0.4) + 5) *
                (0.6 + 0.4 * Math.abs(Math.sin(t * 2.0 + 0.7)));
        }
        function push(ax, ay, az, ca, bx, by, bz, cb) {
            pts.push(ax, ay, az, bx, by, bz);
            cols.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b);
        }
        for (i = 0; i < n; i++) {
            a = i / n * Math.PI * 2; an = (i + 1) / n * Math.PI * 2;
            h = height(a); nh = height(an);
            x = cx + Math.cos(a) * R0; z = cz + Math.sin(a) * R0;
            nx = cx + Math.cos(an) * R0; nz = cz + Math.sin(an) * R0;
            push(x, y0 + h, z, peak, nx, y0 + nh, nz, peak);        // the ridge
            if (h > 0.5) push(x, y0, z, foot, x, y0 + h, z, peak);  // a rib
            push(x, y0 + h, z, peak, nx, y0, nz, foot);             // a facet
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        group.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, fog: false })));
    }

    /* Rainbow road, in glass: a pad with a `hue` ([start, spread], turns of
       the colour wheel) is coloured per vertex, drifting across the ground in
       long diagonal bands and climbing a little with height, so the shape of
       a surface shows in its colour as well as in the grid on it. Each
       Challenge hole carries its own range. `light` is how bright (RAINBOW_GLASS). */
    function rainbowAt(pad, x, y, z, light) {
        var t = 0.5 + 0.5 * Math.sin(x * 0.19 + z * 0.13) * Math.cos(z * 0.07 - x * 0.05);
        var h = pad.hue[0] + pad.hue[1] * t + y * 0.05;
        return _hsl.setHSL(h - Math.floor(h), 0.9, light);
    }
    function tintRainbow(geo, pad, ox, oy, oz, light) {
        var p = geo.attributes.position, n = p.count, col = new Float32Array(n * 3), i, c;
        for (i = 0; i < n; i++) {
            c = rainbowAt(pad, p.getX(i) + ox, p.getY(i) + oy, p.getZ(i) + oz, light);
            col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    // The glass, taking its colour from the vertices rather than from itself.
    function rainbowGlass() {
        if (!R.surf.rainbow) {
            var g = R.surf.pads.glass.slab[0];
            R.surf.rainbow = gridGlass(new THREE.MeshPhongMaterial({
                color: 0xffffff, vertexColors: true, emissive: g.emissive.clone().multiplyScalar(0.6),
                shininess: g.shininess, specular: new THREE.Color(0x000000)
            }), R.theme);
        }
        return R.surf.rainbow;
    }

    /* ── the machinery ──────────────────────────────────────────────────

       A belt, a launch pad and a pipe mouth are all the same problem: the
       ground does something, and the ground looks exactly like ground. There
       is nothing for the ball to hit, so there is no wall to see, and a player
       who cannot tell a travelator from a plank until the ball is on it is
       being asked to learn the hole by losing a stroke on it.

       So each of the three gets one mark, and the marks obey one rule: **flat
       and above the surface, never proud of it.** Anything with height on it
       reads as something the ball would bounce off, and none of these are —
       a belt is a floor, a launch pad is a floor, a mouth is a hole in one.
       Chevrons, a ring and a throat, all a centimetre up so they do not fight
       the pad they are drawn on, and all unlit `MeshBasicMaterial` so they
       stay legible in the works after dark and on the ice at noon alike.

       They are drawn from the same data the physics reads — `pad.push`,
       `pad.spring`, `hole.warps` — rather than from a second list of scenery,
       so a mark cannot end up pointing the wrong way or drawn where nothing
       happens. That is not tidiness: the first version of the belt had its
       arrows authored separately and the very first hole written with one had
       them backwards. */

    /* How far a mark floats above the ground it is painted on, and the two
       things it has to clear before it is visible at all.

       **INLAY_LIFT**, and not merely equal it: a launch pad is an inlay, an
       inlay is already lifted by that much to stop it z-fighting with the pad
       it is laid into, and a ring drawn at the same height as the disc it sits
       on comes out as a band of speckle. Which is exactly what the first one
       did.

       **The grass.** A green wears a stack of shells a little over a tenth of
       a unit tall (SHELL_HEIGHT), so a decal five centimetres up is a decal
       inside a lawn: from a low camera the near rim of it shows and the far
       rim is behind the blades, which is not a subtle bug to look at — a pipe
       mouth came out as a black hole with a pink smile under it. */
    var MARK_LIFT = 0.022;

    function markY(pad, x, z) {
        return P.padHeight(pad, x, z) +
            (pad.inlay ? DW.discLift(pad) || DW.INLAY_LIFT : 0) +
            (DW.SHELL_HEIGHT[pad.kind] || 0) + MARK_LIFT;
    }

    function markMat(colour, opacity) {
        return new THREE.MeshBasicMaterial({
            /* A solid mark writes its depth, or ground drawn after it
               (render.js, DRAW_LATE) would paint it out. */
            color: colour, transparent: opacity < 1, opacity: opacity,
            depthWrite: opacity >= 1, side: THREE.DoubleSide
        });
    }

    /* A chevron lying flat and pointing along +z, so that `rotation.y = yaw`
       turns it to face wherever the belt pushes.

       The sign of it is the one thing here that is easy to get wrong and
       impossible to notice in a still: a `ShapeGeometry` is built in the xy
       plane, and laying it down with rotateX(-90°) sends shape **+y to world
       -z**. So a chevron drawn pointing up the page comes out pointing back
       down the hole, and the arrows on the first belt ever written were
       exactly backwards. The apex is at -y here for that reason and no
       other. */
    function chevronShape(w, d, t) {
        var sh = new THREE.Shape();
        sh.moveTo(-w, d);
        sh.lineTo(0, 0);
        sh.lineTo(w, d);
        sh.lineTo(w, d - t);
        sh.lineTo(0, -t);
        sh.lineTo(-w, d - t);
        sh.closePath();
        return sh;
    }

    /* A travelator: a belt that runs. Seams across it and chevrons along
       it, all sliding the way the belt carries the ball and wrapping round at
       the far end, so it reads as a conveyor from the tee before a ball has
       touched it (the owner, v1.186.0: "some animation of moving line like a
       conveyor belt"). Still pictures carry the number too: the chevrons are
       spaced by how hard it pushes, so a fast belt is a dense one.

       The pace on screen is not the ball's. A belt's terminal speed is
       |push| / -ln(friction) — thirty units a second on The Springboard's —
       and seams going by at that rate strobe into nothing on a 30fps phone.
       BELT_PACE gives a slow belt a slow crawl and a hard one a run, in the
       same order, and never so fast that a seam jumps a gap in one frame.

       Each piece is shrunk to nothing over the last stretch of the run, so
       nothing pops into being at the near end and nothing hangs over a
       rounded corner at the far one. Pieces share a material per kind, so
       fading is done by scale, not opacity. stepBelts moves them. */
    var BELT_SEAM = 0.55;      // gap between seams, units
    var BELT_FADE = 0.7;       // the stretch at each end a piece shrinks over
    function beltPace(mag) { return Math.min(5.5, 1.1 + Math.sqrt(mag) * 0.95); }

    function addBelt(group, pad, theme) {
        var ax = pad.push.x, az = pad.push.z;
        var mag = Math.hypot(ax, az);
        if (!mag) return;
        var yaw = Math.atan2(ax, az);
        var run = Math.abs(Math.cos(yaw)) * pad.d + Math.abs(Math.sin(yaw)) * pad.w;
        var across = Math.abs(Math.cos(yaw)) * pad.w + Math.abs(Math.sin(yaw)) * pad.d;
        var wide = Math.min(0.62, across * 0.34);
        var step = Math.max(0.8, 2.4 - mag * 0.1);
        var n = Math.max(1, Math.floor(run / step));
        step = run / n;                       // whole chevrons round the loop
        var seams = Math.max(2, Math.round(run / BELT_SEAM));
        var cx = pad.x + pad.w / 2, cz = pad.z + pad.d / 2;
        var belt = {
            pad: pad, cx: cx, cz: cz, run: run, sx: Math.sin(yaw), sz: Math.cos(yaw),
            pace: beltPace(mag), lanes: []
        };
        /* A belt drawn as a picture (courses.form, then a `push`) is not a
           strip, so it has no seams across it: its chevrons run in rows side
           by side over its whole box, and a chevron shows only where all of
           it is on the belt (placeBelt). Smaller and closer than a strip's,
           since only the ones wholly on the shape show: the prism's first
           draft showed four, and nobody could read a belt from four. */
        var rows = pad.mask ? Math.max(1, Math.round(across / 0.8)) : 1;
        if (pad.mask) {
            wide = Math.min(0.3, across / rows * 0.36);
            n = Math.max(1, Math.floor(run / 1.1));
            step = run / n;
        }

        var seamGeo = new THREE.PlaneGeometry(across * 0.9, 0.07);
        seamGeo.rotateX(-Math.PI / 2);
        var seamMat = markMat(0x120e18, 0.5);
        var chevGeo = new THREE.ShapeGeometry(chevronShape(wide, wide * 0.85, wide * 0.42));
        chevGeo.rotateX(-Math.PI / 2);
        // `pad.mark` where the machine colour would vanish into the pad.
        var chevMat = markMat(pad.mark || theme.machine || 0xffd34d, 0.95);

        var kinds = [[seamGeo, seamMat, seams, run / seams, 0, 1, 0],
            [chevGeo, chevMat, n, step, 0.006, 2, 0]];
        if (pad.mask) {
            kinds = [];
            for (var row = 0; row < rows; row++) {
                kinds.push([chevGeo, chevMat, n, step, 0.006, 2, (row + 0.5 - rows / 2) * across / rows]);
            }
        }
        kinds.forEach(function (l) {
            var lane = { gap: l[3], lift: l[4], side: l[6], half: wide, n: l[2] };
            // One draw a lane; its box is the belt's, since the marks run over all of it.
            l[0].boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, markY(pad, cx, cz), cz), Math.hypot(pad.w, pad.d) + 1);
            var m = lane.mesh = new THREE.InstancedMesh(l[0], l[1], l[2]);
            m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            m.renderOrder = l[5];
            group.add(m);
            belt.lanes.push(lane);
        });
        placeBelt(belt, 0);
        (R.belts || (R.belts = [])).push(belt);
    }

    // A chevron `half` wide at (x, z) is all on a drawn belt: its tip, its
    // two wings and its notch.
    function onMask(pad, x, z, half, sx, sz) {
        var m = pad.mask;
        return P.maskHas(m, x + sx * half, z + sz * half) &&
            P.maskHas(m, x - sx * half + sz * half, z - sz * half - sx * half) &&
            P.maskHas(m, x - sx * half - sz * half, z - sz * half + sx * half);
    }

    /* Where every piece of a belt is `t` seconds into its run. */
    function placeBelt(b, t) {
        var half = b.run / 2, k, i, lane, off, f, s, x, z, m, e, o;
        for (k = 0; k < b.lanes.length; k++) {
            lane = b.lanes[k];
            off = (t * b.pace) % lane.gap;
            m = lane.mesh;
            e = m.instanceMatrix.array;
            o = 0;
            for (i = 0; i < lane.n; i++) {
                f = (i + 0.5) * lane.gap + off;
                if (f > b.run) f -= b.run;
                s = Math.min(1, f / BELT_FADE, (b.run - f) / BELT_FADE);
                s = s * s * (3 - 2 * s);
                f -= half;
                x = b.cx + b.sx * f + b.sz * lane.side;
                z = b.cz + b.sz * f - b.sx * lane.side;
                if (s <= 0.02 || (b.pad.mask && !onMask(b.pad, x, z, lane.half, b.sx, b.sz))) continue;
                // Turned to the belt's way (its sine and cosine are b.sx and b.sz) and sized by s.
                e[o] = e[o + 10] = b.sz * s;
                e[o + 2] = -b.sx * s;
                e[o + 8] = b.sx * s;
                e[o + 5] = e[o + 15] = 1;
                e[o + 1] = e[o + 3] = e[o + 4] = e[o + 6] = e[o + 7] = e[o + 9] = e[o + 11] = 0;
                e[o + 12] = x;
                e[o + 13] = markY(b.pad, x, z) + lane.lift;
                e[o + 14] = z;
                o += 16;
            }
            m.count = o / 16;
            m.instanceMatrix.needsUpdate = true;
        }
    }

    function stepBelts() {
        for (var i = 0; i < (R.belts || []).length; i++) placeBelt(R.belts[i], R.clock);
        for (i = 0; i < (R.turntables || []).length; i++) {
            var t = R.turntables[i], c = R.clock;
            // One a row of dominoes winds up (Chain Reaction) turns from when it is wound.
            if (t.after !== undefined) {
                if ((R.rungNow || 0) >> t.after & 1) t.ran = (t.ran || 0) + Math.max(0, c - (t.was === undefined ? c : t.was));
                t.was = c;
                c = t.ran || 0;
            }
            t.pivot.rotation.y = t.w * c;
        }
    }

    /* A turntable (`pad.turn`): the deck of a railway turntable, set in the
       floor and turning. Flat marks, the belt's rule — planks across the deck
       and chevrons round the rim pointing the way it carries the ball — all
       on one pivot that stepBelts turns by the same ω·t the physics uses
       (physics.substep, "a turntable"), so a mark cannot run the other way
       from the floor. The real ω is slow enough to draw as it is. */
    function addTurntable(group, pad, theme, cup) {
        var t = pad.turn, r = pad.r || Math.min(pad.w, pad.d) / 2;
        var pivot = new THREE.Object3D();
        pivot.position.set(t.cx, markY(pad, t.cx, t.cz), t.cz);
        if (pad.record) { addRecord(group, pad, pivot, r, t); return; }
        var seamMat = markMat(0x120e18, 0.45);
        var i, m, n = Math.max(6, Math.round(2 * r / 0.6));
        var away = cup ? Math.hypot(cup.x - t.cx, cup.z - t.cz) : Infinity;
        var clear = away < r + R.cupR + 0.08 ? [Math.max(0, away - R.cupR - 0.08), away + R.cupR + 0.08] : null;
        for (i = 1; i < n; i++) {
            var off = -r + 2 * r * i / n, half = Math.sqrt(Math.max(0, r * r - off * off)) * 0.94;
            if (half < 0.15) continue;
            seam(off, -half, half, clear);
        }
        /* One seam, broken where the turning deck carries it over the cup:
           the ring of the deck that passes the cup stays bare. */
        function seam(off, a, b, ring) {
            var lo = ring && ring[0] > Math.abs(off) ? Math.sqrt(ring[0] * ring[0] - off * off) : 0;
            var hi = ring && ring[1] > Math.abs(off) ? Math.sqrt(ring[1] * ring[1] - off * off) : 0;
            var runs = hi > lo ? [[a, -hi], [-lo, lo], [hi, b]] : [[a, b]];
            runs.forEach(function (q) {
                var x0 = Math.max(a, q[0]), x1 = Math.min(b, q[1]);
                if (x1 - x0 < 0.05) return;
                var g = new THREE.PlaneGeometry(x1 - x0, 0.06);
                g.rotateX(-Math.PI / 2);
                var s = new THREE.Mesh(g, seamMat);
                s.position.set((x0 + x1) / 2, 0, off);
                s.renderOrder = 1;
                pivot.add(s);
            });
        }
        var wide = Math.min(0.42, r * 0.14);
        var chevGeo = new THREE.ShapeGeometry(chevronShape(wide, wide * 0.85, wide * 0.42));
        chevGeo.rotateX(-Math.PI / 2);
        var chevMat = markMat(theme.machine || 0xffd34d, 0.95);
        var k = Math.max(6, Math.round(2 * Math.PI * r / 1.6)), ring = r - wide * 1.6;
        for (i = 0; i < k; i++) {
            var a = 2 * Math.PI * i / k;
            m = new THREE.Mesh(chevGeo, chevMat);
            m.position.set(Math.cos(a) * ring, 0.006, Math.sin(a) * ring);
            /* The deck at angle a moves along ω × r: for ω > 0 that is
               (sin a, −cos a)·ω in (x, z) — pointing a chevron (+z at
               yaw 0) along (vx, vz) is yaw atan2(vx, vz). */
            var vx = Math.sin(a) * t.w, vz = -Math.cos(a) * t.w;
            m.rotation.y = Math.atan2(vx, vz);
            m.renderOrder = 2;
            pivot.add(m);
        }
        DW.fuse(pivot);
        group.add(pivot);
        (R.turntables || (R.turntables = [])).push({ pivot: pivot, w: t.w, after: t.after });
    }

    /* A raft (`pad.raft`, physics.js "a raft"). Everything on it, the deck,
       its cup and pin, and the float round it, is built level in a group of
       its own, and stepRafts leans the group by the pad's own tilt. A shear
       rather than a turn, because that is what a tilted pad is: heights
       change and nothing moves sideways, so the deck is drawn where the ball
       rolls and the pin stands up straight. */
    function raftGroup(group, pad) {
        var i, g;
        for (i = 0; i < R.rafts.length; i++) if (R.rafts[i].pad === pad) return R.rafts[i].g;
        g = new THREE.Group();
        g.matrixAutoUpdate = false;
        g.userData.moves = true;
        group.add(g);
        R.rafts.push({ pad: pad, g: g, z: pad.z });
        return g;
    }

    function addRaft(group, pad) {
        var g = raftGroup(group, pad), r = pad.raft, own = new THREE.Group(), i, k, m;
        var red = new THREE.MeshLambertMaterial({ color: 0xd8433a }), white = new THREE.MeshLambertMaterial({ color: 0xf6f1e4 });
        // The float: a ring in red and white lengths, round-ended where it stops.
        var T = 0.13, RR = r.R - 0.12, y = r.y + 0.09;
        r.rim.forEach(function (a) {
            var n = Math.max(1, Math.round((a[1] - a[0]) * RR / 1.1)), step = (a[1] - a[0]) / n;
            for (i = 0; i < n; i++) {
                var t = new THREE.TorusGeometry(RR, T, 12, 14, step);
                t.rotateX(Math.PI / 2);         // its angle runs from +x towards +z, as an arc's does
                m = new THREE.Mesh(t, i % 2 ? white : red);
                m.position.set(r.cx, y, r.cz);
                m.rotation.y = -(a[0] + i * step);
                m.castShadow = m.receiveShadow = true;
                own.add(m);
            }
            for (k = 0; k < 2; k++) {
                m = new THREE.Mesh(new THREE.SphereGeometry(T, 12, 8), k && !(n % 2) ? white : red);
                m.position.set(r.cx + Math.cos(a[k]) * RR, y, r.cz + Math.sin(a[k]) * RR);
                own.add(m);
            }
        });
        // Its side in timber, and the barrels it floats on, half under water.
        var wood = new THREE.MeshLambertMaterial({ color: 0x6d4a2f });
        m = new THREE.Mesh(new THREE.CylinderGeometry(r.R + 0.012, r.R + 0.012, 0.3, 72, 1, true), wood);
        m.position.set(r.cx, r.y - 0.17, r.cz);
        own.add(m);
        for (i = 0; i < 8; i++) {
            var an = (i + 0.5) / 8 * Math.PI * 2;
            m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.1, 12), wood);
            m.rotation.set(0, -an, 0);
            m.rotateX(Math.PI / 2);
            m.position.set(r.cx + Math.cos(an) * (r.R - 0.2), r.y - 0.56, r.cz + Math.sin(an) * (r.R - 0.2));
            own.add(m);
        }
        DW.fuse(own);
        g.add(own);
    }

    /* A ferry (`pad.ferry`, courses.ferry): its deck is the pad, and this is
       the boat round it, in the group stepRafts moves up and down the hole.
       The white line across the deck is where a ball should stop: it is still
       moving with the boat as it gets off, and rolls on to the cup. */
    function addFerry(group, pad) {
        var g = raftGroup(group, pad), f = pad.ferry, m;
        var x = pad.x + pad.w / 2, z = pad.z + pad.d / 2, lie = Math.atan(pad.sx);
        function box(w, h, d, bx, by, bz, mat, tilt) {
            m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            m.position.set(bx, by, bz);
            m.rotation.z = tilt ? lie : 0;
            m.castShadow = m.receiveShadow = true;
            g.add(m);
            return m;
        }
        var y = P.padHeight(pad, x, z), hull = new THREE.MeshLambertMaterial({ color: 0x2f5d7c }), white = new THREE.MeshLambertMaterial({ color: 0xf6f1e4 });
        box(pad.w + 0.04, 0.42, pad.d + 0.04, x, y - 0.42, z, hull);
        box(pad.w + 0.08, 0.07, pad.d + 0.08, x, y - 0.24, z, white);
        // A lantern on a mast, at the corner the ball is never sent to.
        box(0.07, 1.5, 0.07, pad.x + 0.1, y + 0.7, pad.z + pad.d - 0.1, white);
        m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffd98a }));
        m.position.set(pad.x + 0.1, y + 1.5, pad.z + pad.d - 0.1);
        g.add(m);
        m = new THREE.Mesh(new THREE.PlaneGeometry(pad.w - 0.1, 0.12), markMat(0xfff6e0, 0.95));
        m.rotation.set(-Math.PI / 2, lie, 0);
        m.position.set(x, markY(pad, x, f.line), f.line);
        m.renderOrder = 1;
        g.add(m);
    }

    /* A lift (`pad.raft.sink`, courses.hoist): the deck is the pad, with a
       steel edge, in the group stepRafts lowers and leans. It hangs in a
       gantry that stands still, by four cables that pay out as it goes down
       (`cables`), and a red counterweight comes up beside it (`weight`). The
       yellow bar is the wall across the far edge, which stays at the top. */
    function addHoist(group, pad) {
        var g = raftGroup(group, pad), r = pad.raft, own = new THREE.Group(), m;
        var steel = new THREE.MeshLambertMaterial({ color: 0x2f5d7c }), yellow = new THREE.MeshLambertMaterial({ color: 0xe9b53a });
        var red = new THREE.MeshLambertMaterial({ color: 0xc8453a }), rope = new THREE.MeshLambertMaterial({ color: 0x2b2f36 });
        var hw = pad.w / 2, hd = pad.d / 2, top = r.y + 2.7;
        function box(to, w, h, d, x, y, z, mat) {
            m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            m.position.set(x, y, z);
            m.castShadow = m.receiveShadow = true;
            to.add(m);
            return m;
        }
        [-1, 1].forEach(function (s) {
            box(g, 0.08, 0.26, pad.d, r.cx + s * (hw + 0.04), r.y - 0.12, r.cz, steel);
            // Two legs a side, down into the water, and the beam over them.
            [-1, 1].forEach(function (e) {
                box(own, 0.16, top + 1.2, 0.16, r.cx + s * (hw + 0.42), (top - 1.2) / 2, r.cz + e * (hd - 0.3), steel);
            });
            box(own, 0.18, 0.18, pad.d - 0.1, r.cx + s * (hw + 0.42), top, r.cz, steel);
        });
        [-1, 1].forEach(function (e) {
            box(own, pad.w + 1.0, 0.16, 0.16, r.cx, top, r.cz + e * (hd - 0.3), steel);
        });
        // The bar at the front, on the gantry's own legs.
        m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, pad.w + 0.84, 14), yellow);
        m.rotation.z = Math.PI / 2;
        m.position.set(r.cx, r.y + 0.24, pad.z + pad.d - 0.07);
        m.castShadow = true;
        own.add(m);
        [-1, 1].forEach(function (s) {
            box(own, 0.1, 0.1, 0.34, r.cx + s * (hw + 0.42), r.y + 0.24, pad.z + pad.d - 0.2, yellow);
        });
        DW.fuse(own);
        group.add(own);
        var hang = R.rafts.filter(function (a) { return a.pad === pad; })[0];
        hang.top = top;
        hang.cables = [];
        [-1, 1].forEach(function (s) {
            [-1, 1].forEach(function (e) {
                m = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1, 6), rope);
                m.position.set(r.cx + s * (hw + 0.04), 0, r.cz + e * (hd - 0.3));
                m.userData.moves = true;
                group.add(m);
                hang.cables.push(m);
            });
        });
        hang.weight = box(group, 0.34, 0.6, 0.7, r.cx + hw + 0.42, 0, r.cz, red);
        hang.weight.userData.moves = true;
        poseHoist(hang);
    }
    /* A labyrinth's board (`pad.raft.tilt`, courses.labyrinth): the strips
       stand on the deck and lean with it, in the group stepRafts leans, and
       so does the line of the way round. The box it hangs in stands still,
       with a brass knob on two of its sides. */
    function addMaze(group, pad, hole) {
        var g = raftGroup(group, pad), r = pad.raft, own = new THREE.Group(), box = new THREE.Group(), m, i;
        var strip = new THREE.MeshLambertMaterial({ color: 0x8a5a34 }), dark = new THREE.MeshLambertMaterial({ color: 0x5b3820 });
        var brass = new THREE.MeshLambertMaterial({ color: 0xc79a3e }), ink = markMat(0x2a2a33, 0.8);
        // The deck's own sides are the theme's kerb white: wood here.
        g.children.forEach(function (o) {
            if (o.material === R.surf.side) o.material = dark;
            else if (Array.isArray(o.material)) o.material = o.material.map(function (q) { return q === R.surf.side ? dark : q; });
        });
        hole.walls.forEach(function (w) {
            if (w.kind !== 'maze') return;
            m = new THREE.Mesh(new THREE.BoxGeometry(w.w, 0.5, w.d), strip);
            m.position.set(w.x + w.w / 2, r.y + 0.17, w.z + w.d / 2);
            m.castShadow = m.receiveShadow = true;
            own.add(m);
        });
        var way = r.tilt.path;
        for (i = 1; i < way.length; i++) {
            var dx = way[i][0] - way[i - 1][0], dz = way[i][1] - way[i - 1][1], len = Math.hypot(dx, dz);
            if (i === way.length - 1) len = Math.max(0.1, len - 0.55);      // short of the cup
            m = new THREE.Mesh(new THREE.PlaneGeometry(0.07, len), ink);
            m.rotation.order = 'YXZ';
            m.rotation.set(-Math.PI / 2, Math.atan2(dx, dz), 0);
            m.position.set(way[i - 1][0] + dx / Math.hypot(dx, dz) * len / 2, r.y + 0.012, way[i - 1][1] + dz / Math.hypot(dx, dz) * len / 2);
            m.renderOrder = 1;
            own.add(m);
        }
        DW.fuse(own);
        g.add(own);
        // The box: four sides a little off the board's, low enough for it to lean over.
        var T = 0.3, off = 0.34, hw = pad.w / 2 + off, hd = pad.d / 2 + off, y = r.y - 0.75;
        [[0, -hd, 2 * hw + T, T], [0, hd, 2 * hw + T, T], [-hw, 0, T, 2 * hd], [hw, 0, T, 2 * hd]].forEach(function (q) {
            m = new THREE.Mesh(new THREE.BoxGeometry(q[2], 0.9, q[3]), dark);
            m.position.set(r.cx + q[0], y, r.cz + q[1]);
            m.castShadow = m.receiveShadow = true;
            box.add(m);
        });
        // Its floor, so a hole in the board is a dark hole and not the pond.
        m = new THREE.Mesh(new THREE.BoxGeometry(2 * hw, 0.06, 2 * hd), new THREE.MeshLambertMaterial({ color: 0x1d1512 }));
        m.position.set(r.cx, r.y - 1.02, r.cz);
        m.receiveShadow = true;
        box.add(m);
        [[-1, 0], [0, 1]].forEach(function (s) {
            m = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.3, 28), brass);
            if (s[0]) m.rotation.z = Math.PI / 2; else m.rotation.x = Math.PI / 2;
            m.position.set(r.cx + s[0] * (hw + 0.34), y + 0.1, r.cz + s[1] * (hd + 0.34));
            m.castShadow = true;
            box.add(m);
        });
        DW.fuse(box);
        group.add(box);
    }
    function poseHoist(a) {
        var r = a.pad.raft, dy = r.dy || 0;
        a.cables.forEach(function (c) {
            var foot = r.y + dy + a.pad.sz * (c.position.z - r.cz);
            c.scale.y = a.top - foot;
            c.position.y = (a.top + foot) / 2;
        });
        a.weight.position.y = r.y + 0.5 - dy;
    }

    /* A drawbridge (`pad.leaf`): the leaf is the pad, leant in its group by
       stepRafts, with steel along its edges and chevrons up the middle. The
       two towers it hangs from stand on the pier's corners, a wheel on each
       turning as the chains come in, and the lamps on top are green while it
       lies flat and red while it moves. */
    var BRIDGE_TOP = 3.1;
    function addDrawbridge(group, pad) {
        var g = raftGroup(group, pad), own = new THREE.Group(), x = pad.x + pad.w / 2, m, wheels = [], chains = [];
        var red = new THREE.MeshLambertMaterial({ color: 0xb23a2e }), iron = new THREE.MeshPhongMaterial({ color: 0x37424d, specular: 0x333b44, shininess: 14 });
        var stone = new THREE.MeshLambertMaterial({ color: 0xe9e2d0 }), lamp = new THREE.MeshBasicMaterial({ color: 0x4bd66b });
        function add(geo, mat, X, Y, Z, to) { m = new THREE.Mesh(geo, mat); m.position.set(X, Y, Z); m.castShadow = m.receiveShadow = true; (to || own).add(m); return m; }
        [-1, 1].forEach(function (s) {
            // On the leaf: a beam along the edge, under the planks' level.
            add(new THREE.BoxGeometry(0.1, 0.22, pad.d), red, x + s * (pad.w / 2 + 0.05), pad.y - 0.1, pad.z + pad.d / 2, g);
            var X = x + s * (pad.w / 2 + 0.42), Z = pad.z + 0.1;
            add(new THREE.BoxGeometry(0.62, 2.0, 0.62), stone, X, -0.4, Z);
            add(new THREE.BoxGeometry(0.74, 0.12, 0.74), stone, X, 0.64, Z);
            add(new THREE.CylinderGeometry(0.13, 0.2, BRIDGE_TOP - 0.6, 18), red, X, (BRIDGE_TOP + 0.6) / 2, Z);
            add(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 24), stone, X, BRIDGE_TOP + 0.03, Z);
            m = add(new THREE.SphereGeometry(0.17, 22, 14), lamp, X, BRIDGE_TOP + 0.22, Z); m.castShadow = false;
            var w = new THREE.Group();
            add(new THREE.TorusGeometry(0.3, 0.05, 10, 36), iron, 0, 0, 0, w);
            for (var k = 0; k < 3; k++) add(new THREE.BoxGeometry(0.05, 0.6, 0.05), iron, 0, 0, 0, w).rotation.z = k * Math.PI / 3;
            DW.fuse(w);
            w.rotation.order = 'YXZ'; w.rotation.y = Math.PI / 2; w.position.set(X - s * 0.27, BRIDGE_TOP - 0.45, Z);
            w.traverse(function (o) { o.userData.moves = true; });
            group.add(w); wheels.push(w);
            m = add(new THREE.CylinderGeometry(0.028, 0.028, 1, 8), iron, 0, 0, 0, group); m.userData.moves = true;
            chains.push({ m: m, a: new THREE.Vector3(X - s * 0.27, BRIDGE_TOP - 0.15, Z), x: x + s * (pad.w / 2 + 0.05) });
        });
        // Chevrons: this way, up the middle.
        for (var i = 0; i < 3; i++) [-1, 1].forEach(function (s) {
            m = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.62), markMat(0xf4c43a, 0.95));
            m.rotation.set(-Math.PI / 2, 0, -s * 0.85); m.position.set(x + s * 0.21, pad.y + 0.014, pad.z + 0.75 + i * 0.95); m.renderOrder = 1;
            g.add(m);
        });
        DW.fuse(own);
        group.add(own);
        R.bridge = { wheels: wheels, chains: chains, lamp: lamp };
        stepDrawbridge(pad, 0);
    }
    var _br = new THREE.Vector3(), _brUp = new THREE.Vector3(0, 1, 0);
    function stepDrawbridge(pad, t) {
        var B = R.bridge, lean = P.leafLean(pad.leaf, t);
        B.lamp.color.setHex(lean > 0 ? 0xf0483a : 0x4bd66b);
        B.wheels.forEach(function (w) { w.rotation.z = lean * 7; });
        B.chains.forEach(function (c) {
            _br.set(c.x, pad.y + lean * (pad.d - 0.2), pad.z + pad.d - 0.2).sub(c.a);
            var l = _br.length();
            c.m.position.copy(c.a).addScaledVector(_br, 0.5);
            c.m.scale.y = l;
            c.m.quaternion.setFromUnitVectors(_brUp, _br.divideScalar(l));
        });
    }

    /* A see-saw (`pad.saw`): the plank is the pad, in the group stepRafts
       leans, with a brass band round each end and a line across the pivot.
       What it turns on stands still: a brass wheel between two legs. */
    function addSeesaw(group, pad) {
        var g = raftGroup(group, pad), own = new THREE.Group(), s = pad.saw, x = pad.x + pad.w / 2, m, i;
        var brass = new THREE.MeshLambertMaterial({ color: 0xc79a3e }), iron = new THREE.MeshLambertMaterial({ color: 0x4b4038 });
        [pad.z + 0.09, pad.z + pad.d - 0.09].forEach(function (z) {
            m = new THREE.Mesh(new THREE.BoxGeometry(pad.w + 0.06, 0.13, 0.16), brass);
            m.position.set(x, s.y - 0.055, z);
            m.castShadow = true;
            g.add(m);
        });
        m = new THREE.Mesh(new THREE.PlaneGeometry(pad.w - 0.1, 0.1), markMat(0xc79a3e, 1));
        m.rotation.x = -Math.PI / 2;
        m.position.set(x, s.y + 0.012, s.cz);
        g.add(m);
        [-1, 1].forEach(function (e) {
            m = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.075, 10, 40), brass);
            m.rotation.y = Math.PI / 2;
            m.position.set(x + e * (pad.w / 2 + 0.1), s.y - 0.12, s.cz);
            own.add(m);
            for (i = 0; i < 3; i++) {
                m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.84, 0.05), brass);
                m.rotation.x = i * Math.PI / 3;
                m.position.set(x + e * (pad.w / 2 + 0.1), s.y - 0.12, s.cz);
                own.add(m);
            }
            [-1, 1].forEach(function (k) {
                m = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 2.1, 12), iron);
                m.position.set(x + e * (pad.w / 2 + 0.24), s.y - 1.1, s.cz + k * 0.36);
                m.rotation.x = -k * 0.35;
                own.add(m);
            });
        });
        m = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, pad.w + 0.6, 16), iron);
        m.rotation.z = Math.PI / 2;
        m.position.set(x, s.y - 0.2, s.cz);
        own.add(m);
        DW.fuse(own);
        group.add(own);
    }

    /* A wave on a beach (`pad.surf`, physics.js "a beach"): one sheet of
       water as wide as the sand, bent every frame into the wave where physics
       says the crest is. It is steep in front and long behind, white along
       the top, with foam thinning out over the sand after it, and it goes down
       as it reaches the top of the beach. */
    var SEA = { nx: 28, nz: 22, front: 0.75, back: 4.2, h: 0.42 };
    function addSurf(group, hole, pad) {
        var n = (SEA.nx + 1) * (SEA.nz + 1), g = new THREE.BufferGeometry(), idx = [], i, k, a;
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
        for (k = 0; k < SEA.nz; k++) for (i = 0; i < SEA.nx; i++) {
            a = k * (SEA.nx + 1) + i;
            idx.push(a, a + SEA.nx + 1, a + 1, a + 1, a + SEA.nx + 1, a + SEA.nx + 2);
        }
        g.setIndex(idx);
        var m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
        m.frustumCulled = false;
        m.renderOrder = 3;
        m.userData.moves = true;
        group.add(m);
        R.surfs.push({ pad: pad, m: m, jetty: hole.pads.filter(function (d) { return d.kind === 'wood' && d.z < pad.z; }), sea: hole.water.length ? hole.water[0].y : pad.y });
    }
    function stepSurf(world) {
        R.surfs.forEach(function (q) {
            var p = q.pad, c = P.crestAt(p.surf, world.time), i, k, x, z, u, f, y, h, foam, al, sand, j = 0;
            q.m.visible = c !== null;
            if (c === null) return;
            var pos = q.m.geometry.attributes.position, col = q.m.geometry.attributes.color;
            var end = smooth01((p.surf.to - c) / 2.2), start = smooth01((c - p.surf.from) / 2.5), top = p.z + p.d;
            for (k = 0; k <= SEA.nz; k++) {
                u = k / SEA.nz;
                u = -SEA.back + (SEA.back + SEA.front) * (1 - (1 - u) * (1 - u));   // closer together at the face
                for (i = 0; i <= SEA.nx; i++, j++) {
                    f = i / SEA.nx;
                    x = p.x + 0.06 + (p.w - 0.12) * f;
                    // The front is not ruled: it runs a little ahead here and there.
                    var bend = 0.16 * Math.sin(x * 1.3 + c * 0.5) + 0.08 * Math.sin(x * 3.1 - c);
                    z = Math.min(c + u + bend, top);
                    sand = smooth01((z - p.z + 0.3) / 0.6);
                    y = q.sea + 0.02;
                    // Up on the sand, and level with its edge from a little way out.
                    y += Math.max(0, P.padHeight(p, x, Math.max(z, p.z)) + 0.025 - y) * smooth01((z - p.z + 0.7) / 0.35);
                    h = u > 0 ? 1 - smooth01(u / SEA.front) : Math.pow(1 - smooth01(-u / 1.9), 1.3);
                    // Under a jetty, not through it.
                    if (z < p.z + 0.05 && q.jetty.some(function (d) { return x > d.x - 0.35 && x < d.x + d.w + 0.35 && z > d.z - 0.35; })) h = 0;
                    pos.setXYZ(j, x, y + SEA.h * h * end * start * (0.35 + 0.65 * smooth01((z - p.z) / 1.4)) * (sand + (1 - sand) * smooth01(Math.min(f, 1 - f) * 8)) * (0.85 + 0.15 * Math.sin(x * 2.3 + 1)), z);
                    foam = Math.max(smooth01((h - 0.55) / 0.35), u > 0.25 ? 0.9 : 0, 0.45 * sand * (0.5 + 0.5 * Math.sin(x * 5.3 + z * 4.1) * Math.sin(z * 6.7 - x * 2.2)));
                    al = (u > 0 ? 0.92 - 0.3 * (u / SEA.front) : 0.85 * (1 - smooth01((-u - 1) / (SEA.back - 1)))) * start * (0.35 + 0.65 * end);
                    if (k === 0 || k === SEA.nz) al = 0;
                    col.setXYZW(j, 0.05 + 1.1 * foam, 0.46 + 0.7 * foam, 0.6 + 0.6 * foam, al * (sand + (1 - sand) * smooth01(Math.min(f, 1 - f) * 8)));
                }
            }
            pos.needsUpdate = col.needsUpdate = true;
            q.m.geometry.computeVertexNormals();
        });
    }

    function stepRafts(world) {
        if (!R.rafts || !R.rafts.length || !world || !world.hole.rafts) return;
        P.poseRafts(world);
        for (var i = 0; i < R.rafts.length; i++) {
            var p = R.rafts[i].pad, r = p.raft, g = R.rafts[i].g;
            if (p.leaf) {
                g.matrix.set(1, 0, 0, 0, 0, 1, p.sz, -p.sz * p.z, 0, 0, 1, 0, 0, 0, 0, 1);
                if (R.bridge) stepDrawbridge(p, world.time);
                g.matrixWorldNeedsUpdate = true;
                continue;
            } else if (p.saw) {
                g.matrix.set(1, 0, 0, 0, 0, 1, p.sz, -p.sz * p.saw.cz, 0, 0, 1, 0, 0, 0, 0, 1);
                g.matrixWorldNeedsUpdate = true;
                continue;
            }
            if (!r) {
                g.matrix.makeTranslation(0, 0, p.z - R.rafts[i].z);
                g.matrixWorldNeedsUpdate = true;
                continue;
            }
            g.matrix.set(1, 0, 0, 0, p.sx, 1, p.sz, (r.dy || 0) - p.sx * r.cx - p.sz * r.cz, 0, 0, 1, 0, 0, 0, 0, 1);
            g.matrixWorldNeedsUpdate = true;
            if (r.sink && R.rafts[i].cables) poseHoist(R.rafts[i]);
        }
    }

    /* Loose balls (`hole.loose`, physics.js "loose balls"). A lawn bowl is one
       colour with ivory rings on its two flat sides, a pool ball has its
       number twice and, from nine up, its stripe. Each is a sphere turned by
       the ground it covers, so the marks roll with it. */
    var POOL_PAINT = [0xe3b22c, 0x2a4f9e, 0xc23a30, 0x5b3a85, 0xd9722a, 0x2d7a48, 0x7c2b2f, 0x17171a];
    function looseMap(look) {
        var c = document.createElement('canvas'), x = c.getContext('2d'), k;
        c.width = 512; c.height = 256;
        function css(n) { return '#' + ('000000' + n.toString(16)).slice(-6); }
        if (look.bowl !== undefined) {
            var ring = look.bowl > 0x808080 ? '#7c2f2a' : '#efe6d0';
            x.fillStyle = css(look.bowl); x.fillRect(0, 0, 512, 256);
            x.fillStyle = ring;
            [0, 1].forEach(function (s) {
                [[0, 14], [34, 6], [50, 4]].forEach(function (b) { x.fillRect(0, s ? 256 - b[0] - b[1] : b[0], 512, b[1]); });
            });
        } else {
            var paint = css(POOL_PAINT[(look.n - 1) % 8]);
            x.fillStyle = look.n > 8 ? '#f4efe2' : paint; x.fillRect(0, 0, 512, 256);
            if (look.n > 8) { x.fillStyle = paint; x.fillRect(0, 70, 512, 116); }
            x.textAlign = 'center'; x.textBaseline = 'middle';
            x.font = 'bold 62px Georgia, serif';
            for (k = 0; k < 2; k++) {
                x.fillStyle = '#f4efe2'; x.beginPath(); x.arc(128 + 256 * k, 128, 44, 0, 7); x.fill();
                x.fillStyle = '#17171a'; x.fillText(String(look.n), 128 + 256 * k, 132);
            }
        }
        var t = new THREE.CanvasTexture(c);
        t.anisotropy = 4;
        return t;
    }
    /* A curling stone: a turned granite body with a polished band, and the
       handle in its team's colour. It slides, so it only ever turns about
       the upright (stepLoose, `flat`). */
    function curlingStone(l) {
        var g = new THREE.Group(), r = l.r, at = [[0, 0.02], [0.72, 0.02], [0.95, 0.22], [1, 0.42], [1, 0.62], [0.93, 0.86], [0.66, 1.02], [0, 1.02]];
        var body = new THREE.Mesh(new THREE.LatheGeometry(at.map(function (p) { return new THREE.Vector2(p[0] * r, p[1] * r); }), 36),
            new THREE.MeshPhongMaterial({ color: 0x8b9299, shininess: 60, specular: 0x55595e }));
        var band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.012, r * 1.012, r * 0.17, 36, 1, true), new THREE.MeshPhongMaterial({ color: 0x5d646c, shininess: 20, specular: 0x222222 }));
        var paint = new THREE.MeshPhongMaterial({ color: l.look.stone, shininess: 50, specular: 0x444444 });
        var cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.56, r * 0.1, 28), paint);
        var post = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.1, r * 0.13, r * 0.34, 14), paint);
        var grip = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.1, r * 0.1, r * 0.72, 14), paint);
        band.position.y = r * 0.52; cap.position.y = r * 1.06;
        post.position.set(-r * 0.26, r * 1.24, 0);
        grip.position.set(r * 0.08, r * 1.42, 0); grip.rotation.z = Math.PI / 2 - 0.1;
        [body, band, cap, post, grip].forEach(function (m) { m.castShadow = m.receiveShadow = true; m.userData.moves = true; g.add(m); });
        g.rotation.y = l.look.yaw;
        g.userData.moves = true;
        return g;
    }
    function addLoose(group, loose) {
        R.loose = loose.map(function (l) {
            if (l.look.stone !== undefined) {
                var s = curlingStone(l);
                s.position.set(l.x, l.y + 0.01, l.z);
                group.add(s);
                return { m: s, r: l.r, y: l.y + 0.01, down: l.gone ? 1 : 0, flat: true };
            }
            var m = new THREE.Mesh(new THREE.SphereGeometry(l.r, 32, 20),
                new THREE.MeshPhongMaterial({ map: looseMap(l.look), shininess: 40, specular: 0x333333 }));
            m.castShadow = m.receiveShadow = true;
            m.userData.moves = true;
            m.position.set(l.x, l.y + l.r, l.z);
            if (l.look.bowl !== undefined) {
                m.rotation.set(0, l.look.yaw, Math.PI / 2 - 0.35);     // on its running edge, a flat side in view
            } else {
                m.rotation.set(-0.6, Math.PI / 2 + ((l.look.n * 7) % 5 - 2) * 0.2, 0, 'YXZ');
            }
            m.quaternion.setFromEuler(m.rotation);
            group.add(m);
            return { m: m, r: l.r, y: l.y + l.r, down: l.gone ? 1 : 0 };
        });
    }
    var _looseTurn = null, _looseAxis = null;
    function stepLoose(world, dt) {
        var all = world && world.loose, i, l, q, dx, dz, d, k;
        if (!R.loose || !all || all.length !== R.loose.length) return;
        _looseTurn = _looseTurn || new THREE.Quaternion();
        _looseAxis = _looseAxis || new THREE.Vector3();
        for (i = 0; i < all.length; i++) {
            l = all[i]; q = R.loose[i];
            // A ball that drops into a pocket goes down it, and comes back up on a hole played again.
            q.down = l.gone ? Math.min(1, q.down + dt * 5) : 0;
            q.m.visible = q.down < 1;
            q.m.position.y = q.y - 0.8 * q.down * q.down;
            dx = l.x - q.m.position.x; dz = l.z - q.m.position.z;
            d = Math.sqrt(dx * dx + dz * dz);
            if (d < 1e-5) continue;
            // What still rolled when the stroke was over is run out in one go (physics.layLoose): glide there.
            k = d > 0.6 ? Math.min(1, dt * 6) : 1;
            q.m.position.x += dx * k; q.m.position.z += dz * k;
            if (q.flat) { q.m.rotation.y += d * k * 0.35; continue; }      // a curling stone slides, turning slowly
            _looseTurn.setFromAxisAngle(_looseAxis.set(dz / d, 0, -dx / d), d * k / q.r);
            q.m.quaternion.premultiply(_looseTurn);
        }
    }

    /* A river (`pad.river`, courses.river): the water, drawn as one ribbon
       along the road with the current running in it, the islands planted on
       the walls that stand for them, and the rubber ring round a ball that is
       afloat (stepRiver). The water lies a little up the ball, and runs out
       to nothing at either end, where the ball rolls in and out. */
    var RIVER_DEEP = 0.1;
    function addRiver(group, pad) {
        var L = pad.lane, cuts = P.laneCuts(L, 0.25), n = cuts.length, across = 8, pos = [], uv = [], idx = [], i, k, p = [0, 0, 0, 0], u, a, y, long = [];
        // Straights too are cut fine, so that the ends can dip.
        for (i = 0; i < n; i++) {
            long.push(cuts[i]);
            if (i < n - 1) for (k = 1, a = Math.ceil((cuts[i + 1] - cuts[i]) / 0.25); k < a; k++) long.push(cuts[i] + (cuts[i + 1] - cuts[i]) * k / a);
        }
        long.forEach(function (s, j) {
            P.lanePoint(L, s, p);
            y = pad.y + 0.012 + RIVER_DEEP * smooth01(s / 0.9) * smooth01((L.length - s) / 0.9);
            for (k = 0; k <= across; k++) {
                u = 2 * k / across - 1;
                pos.push(p[0] + p[2] * L.hw * u, y, p[1] + p[3] * L.hw * u);
                uv.push(s, u * L.hw);
                if (j && k) { a = j * (across + 1) + k; idx.push(a, a - 1, a - across - 2, a, a - across - 2, a - across - 1); }
            }
        });
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        var mat = new THREE.ShaderMaterial({
            uniforms: { time: { value: 0 }, v: { value: pad.river.v }, hw: { value: L.hw }, len: { value: L.length } },
            transparent: true, depthWrite: false, side: THREE.DoubleSide,
            vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
            fragmentShader: [
                'uniform float time, v, hw, len; varying vec2 q;',
                'float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
                'float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
                '  return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }',
                'void main() {',
                '  float s = q.x - time * v, bank = hw - abs(q.y), end = min(q.x, len - q.x);',
                '  float w = n(vec2(s * 0.8, q.y * 3.2)) * 0.6 + n(vec2(s * 1.7 + 9.0, q.y * 7.0)) * 0.4;',
                '  float streak = smoothstep(0.62, 0.8, w);',
                '  float foam = smoothstep(0.34, 0.05, bank + 0.22 * (n(vec2(s * 2.4, 3.0)) - 0.5)) * 0.8;',
                '  foam = max(foam, smoothstep(0.5, 0.0, end + 0.3 * (n(vec2(q.y * 4.0, time * 1.3)) - 0.5)) * 0.7);',
                '  vec3 c = mix(vec3(0.05, 0.50, 0.66), vec3(0.16, 0.70, 0.80), w);',
                '  c = mix(c, vec3(0.93, 0.99, 1.0), max(streak * 0.55, foam));',
                '  gl_FragColor = vec4(c, mix(0.9, 0.0, smoothstep(0.25, 0.0, end)));',
                '}'
            ].join('\n')
        });
        var m = new THREE.Mesh(g, mat);
        m.renderOrder = 2;
        m.userData.moves = true;
        group.add(m);

        pad.river.isles.forEach(function (c) {
            function part(geo, colour, x, y0, z) {
                var o = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: colour }));
                o.position.set(c.x + x, y0, c.z + z);
                o.castShadow = o.receiveShadow = true;
                group.add(o);
                return o;
            }
            part(new THREE.CylinderGeometry(c.r, c.r * 1.04, 0.5, 40), 0xe9d3a0, 0, 0.12, 0);
            var top = part(new THREE.SphereGeometry(c.r * 0.86, 28, 12, 0, 2 * Math.PI, 0, Math.PI / 2), 0x59a85a, 0, 0.36, 0);
            top.scale.y = 0.35;
            var stem = part(new THREE.CylinderGeometry(0.035, 0.06, 1.3, 8), 0x9a7348, 0, 1.0, 0), a, leaf;
            stem.rotation.z = 0.08;
            for (a = 0; a < 7; a++) {
                leaf = part(new THREE.SphereGeometry(0.42, 10, 6), 0x3f9152, -0.05 + Math.cos(a * 0.9) * 0.34, 1.6, Math.sin(a * 0.9) * 0.34);
                leaf.scale.set(1, 0.09, 0.3);
                leaf.rotation.set(0, -a * 0.9, -0.42, 'YXZ');
            }
        });

        var ball = R.ballR || 0.2, tube = new THREE.Group();
        for (i = 0; i < 8; i++) {
            var arcPart = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.52, 12, 8, Math.PI / 4), new THREE.MeshPhongMaterial({ color: i % 2 ? 0xfaf6ec : 0xe2503c, shininess: 45, specular: 0x444444 }));
            arcPart.rotation.set(-Math.PI / 2, 0, i * Math.PI / 4);
            arcPart.castShadow = arcPart.userData.moves = true;
            tube.add(arcPart);
        }
        tube.visible = false;
        tube.userData.moves = true;
        group.add(tube);
        R.river = { mat: mat, tube: tube, size: 0, x: 0, z: 0, y: pad.y };
    }
    function stepRiver(world, dt) {
        var q = R.river, b = world.ball, r = G3.ballR(world.hole);
        q.mat.uniforms.time.value = world.time;
        q.size += ((world.afloat && world.moving ? 1 : 0) - q.size) * Math.min(1, dt * 12);
        q.tube.visible = q.size > 0.03;
        if (!q.tube.visible) return;
        q.tube.scale.setScalar(r * q.size);
        q.tube.position.set(b.x, b.y - r * 0.25 + 0.012 * Math.sin(world.time * 5), b.z);
        q.tube.rotation.set(0.07 * Math.sin(world.time * 3.1), world.time * 0.9, 0.07 * Math.cos(world.time * 2.3));
    }

    // A duck paddling to and fro (`duck` in courses.js): it looks where it is going.
    function addDuck(group, wall) {
        var g = new THREE.Group(), s = wall.w, body = new THREE.Group();
        function part(geo, colour, x, y, z) {
            var m = new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color: colour, shininess: 40, specular: 0x333333 }));
            m.position.set(x * s, y * s, z * s);
            m.castShadow = m.receiveShadow = m.userData.moves = true;
            body.add(m);
            return m;
        }
        part(new THREE.SphereGeometry(0.5 * s, 24, 16), 0xf7c531, 0, -0.12, 0).scale.set(0.86, 0.68, 1.08);
        part(new THREE.SphereGeometry(0.3 * s, 20, 14), 0xf7c531, 0, 0.42, 0.24);
        part(new THREE.SphereGeometry(0.15 * s, 12, 8), 0xe8772e, 0, 0.38, 0.56).scale.set(1, 0.42, 1);
        part(new THREE.ConeGeometry(0.17 * s, 0.34 * s, 10), 0xf7c531, 0, 0.12, -0.52).rotation.x = -0.9;
        [-1, 1].forEach(function (k) {
            part(new THREE.SphereGeometry(0.045 * s, 8, 6), 0x1d1a18, k * 0.17, 0.5, 0.46);
            part(new THREE.SphereGeometry(0.26 * s, 14, 10), 0xeab21f, k * 0.38, -0.06, -0.08).scale.set(0.4, 0.62, 1.1);
        });
        g.add(body);
        g.userData.moves = body.userData.moves = true;
        group.add(g);
        R.movers.push({ mesh: g, wall: wall, h: wall.h, duck: body });
    }

    /* A curling sheet (`hole.sheet`, courses.sheet): the house painted round
       the cup, the line down the middle and the two across, and the broom,
       which is only there while somebody sweeps (stepBroom). */
    function addHouse(group, hole) {
        var pad = hole.sheet, cup = hole.cup, y = markY(pad, cup.x, cup.z), hr = G3.holeR(hole) + 0.07, m;
        function flat(geo, colour, x, z, up) {
            m = new THREE.Mesh(geo, markMat(colour, 1));
            m.rotation.x = -Math.PI / 2;
            m.position.set(x, y + (up || 0), z);
            m.receiveShadow = false;
            group.add(m);
        }
        [[2.25, 1.5, 0x2f6fb5], [1.5, 0.85, 0xf2f7fa], [0.85, hr, 0xd8402f]].forEach(function (q) {
            flat(new THREE.RingGeometry(q[1], q[0], 72), q[2], cup.x, cup.z);
        });
        var from = pad.z + 0.3, to = cup.z - 2.25;
        flat(new THREE.PlaneGeometry(0.05, to - from), 0x5c7f9c, cup.x, (from + to) / 2);
        flat(new THREE.PlaneGeometry(pad.w - 0.3, 0.14), 0xd8402f, pad.x + pad.w / 2, pad.z + 2.4, 0.004);
        flat(new THREE.PlaneGeometry(pad.w - 0.3, 0.14), 0xd8402f, pad.x + pad.w / 2, cup.z - 4, 0.004);

        var g = new THREE.Group(), head = new THREE.Group();
        function part(geo, colour, px, py, pz) {
            m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: colour }));
            m.position.set(px, py, pz);
            m.castShadow = m.userData.moves = true;
            head.add(m);
            return m;
        }
        part(new THREE.BoxGeometry(0.52, 0.07, 0.17), 0x23272c, 0, 0.055, 0);
        part(new THREE.BoxGeometry(0.44, 0.06, 0.12), 0xe9b53a, 0, 0.115, 0);
        var len = 1.9, pole = part(new THREE.CylinderGeometry(0.028, 0.028, len, 10), 0xd8402f, 0, 0, 0);
        pole.rotation.set(0.75, 0, 0);
        pole.position.set(0, 0.13 + Math.cos(0.75) * len / 2, Math.sin(0.75) * len / 2);
        g.add(head);
        g.visible = false;
        g.userData.moves = head.userData.moves = true;
        group.add(g);
        R.broom = { g: g, head: head, x: cup.x, z: cup.z, t: 0, k: 0 };
    }
    function stepBroom(world, dt) {
        var q = R.broom, b = world.ball, w = world.broom, k = w && world.moving ? w.k : 0, dx = b.x - q.x, dz = b.z - q.z;
        q.x = b.x; q.z = b.z;
        q.k += (k - q.k) * Math.min(1, dt * 14);
        q.g.visible = q.k > 0.06;
        if (!q.g.visible) return;
        if (dx * dx + dz * dz > 1e-8) q.g.rotation.y = Math.atan2(dx, dz);
        q.t += dt * (12 + 12 * q.k);
        q.g.position.set(b.x, world.hole.sheet.y + 0.02, b.z);
        q.head.position.set((w ? w.side : 0) * 0.28 + Math.sin(q.t) * 0.2, 0, 0.42 + Math.cos(q.t * 0.5) * 0.04);
    }

    /* Bricks (`hole.bricks`, courses.brickwork, physics.js "bricks"). What is
       one wall to the ball is a stack of four courses here, whole bricks and
       halves by turns, all of them instances of one box. A stack that goes
       down is thrown the way the ball was going, bounces once or twice and is
       swept up (BRICK_LIE). */
    var BRICK_FALL = 14, BRICK_LIE = 1.6;
    function addBricks(group, hole) {
        var seed = 41, list = [], rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        hole.walls.forEach(function (w) {
            if (w.kind !== 'brick') return;
            var rows = 4, h = w.h / rows, k, i, n, bw;
            for (k = 0; k < rows; k++) {
                n = (k + w.brick) % 2 ? 2 : 1;
                bw = w.w / n;
                for (i = 0; i < n; i++) {
                    list.push({ id: w.brick, sx: bw - 0.025, sy: h - 0.022, sz: w.d,
                        x: w.x + bw * (i + 0.5), y: (w.base || 0) + h * (k + 0.5), z: w.z + w.d / 2, up: k / rows,
                        tone: new THREE.Color(w.soft ? 0xe8b93c : 0xa8452f).multiplyScalar(0.88 + 0.24 * rnd()), at: null });
                }
            }
        });
        var m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), list.length);
        list.forEach(function (p, i) { m.setColorAt(i, p.tone); });
        m.castShadow = m.receiveShadow = true;
        m.frustumCulled = false;
        m.userData.moves = true;
        group.add(m);
        R.bricks = { m: m, list: list, still: false };
        stepBricks(null, 0);
    }
    var _bm = null, _bq, _be, _bp, _bs;
    function stepBricks(world, dt) {
        var q, B = R.bricks, down = world && (world.down || world.hole.down) || [], b = world && world.ball, i, p, busy = false, s;
        if (!B) return;
        if (!_bm) { _bm = new THREE.Matrix4(); _bq = new THREE.Quaternion(); _be = new THREE.Euler(); _bp = new THREE.Vector3(); _bs = new THREE.Vector3(); }
        for (i = 0; i < B.list.length; i++) {
            p = B.list[i];
            if (down.indexOf(p.id) < 0) {
                if (p.at) busy = true;
                p.at = null;
            } else if (!p.at) {
                // Thrown on from where it stood, the higher ones the further.
                s = 0.35 + 0.35 * p.up;
                p.at = { x: p.x, y: p.y, z: p.z, vx: b.vx * s + (Math.random() - 0.5) * 2.4, vy: 1.2 + 2.6 * Math.random() * (0.5 + p.up),
                    vz: b.vz * s + (Math.random() - 0.5) * 1.6, a: 0, b: 0, wa: (Math.random() - 0.3) * 12, wb: (Math.random() - 0.5) * 9, t: 0 };
            }
            if (p.at && p.at.t < BRICK_LIE + 0.4) {
                q = p.at;
                busy = true;
                q.t += dt;
                q.vy -= BRICK_FALL * dt;
                q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
                q.a += q.wa * dt; q.b += q.wb * dt;
                if (q.y < p.sy / 2 && q.vy < 0) {
                    q.y = p.sy / 2;
                    q.vy = q.vy < -1.2 ? -q.vy * 0.35 : 0;
                    q.vx *= 0.55; q.vz *= 0.55; q.wa *= 0.4; q.wb *= 0.4;
                    if (!q.vy) q.a = Math.round(q.a / Math.PI) * Math.PI;
                }
            }
        }
        if (!busy && B.still) return;
        B.still = !busy;
        for (i = 0; i < B.list.length; i++) {
            p = B.list[i];
            q = p.at;
            s = q ? Math.max(0.0001, Math.min(1, (BRICK_LIE + 0.4 - q.t) / 0.4)) : 1;
            _bq.setFromEuler(_be.set(q ? q.a : 0, q ? q.b : 0, 0));
            _bm.compose(_bp.set(q ? q.x : p.x, q ? q.y : p.y, q ? q.z : p.z), _bq, _bs.set(p.sx * s, p.sy * s, p.sz * s));
            B.m.setMatrixAt(i, _bm);
        }
        B.m.instanceMatrix.needsUpdate = true;
    }

    /* The horde (`hole.horde`, courses.invaders): creatures drawn in blocks,
       three breeds of them with two steps each, marching on the world's clock.
       One that is hit goes to its blocks, which fly the way the ball went. */
    var BREEDS = [
        { tone: 0x2fd84a, a: ['..#....#..', '...#..#...', '..######..', '.##.##.##.', '##########', '#.######.#', '#.#....#.#', '...#..#...'],
          b: ['..#....#..', '#..#..#..#', '#.######.#', '###.##.###', '##########', '.########.', '..#....#..', '.#......#.'] },
        { tone: 0x1fa8f5, a: ['....##....', '...####...', '..######..', '.#.####.#.', '.########.', '...#..#...', '..#.##.#..', '.#.#..#.#.'],
          b: ['....##....', '...####...', '..######..', '.#.####.#.', '.########.', '..#.##.#..', '.#......#.', '..#....#..'] },
        { tone: 0xf5358f, a: ['...####...', '.########.', '##########', '##..##..##', '##########', '..##..##..', '.##.##.##.', '##......##'],
          b: ['...####...', '.########.', '##########', '##..##..##', '##########', '...#..#...', '..#.##.#..', '..##..##..'] }
    ];
    var HORDE_STEP = 0.5, BURST = 1.1;
    function hordeGeo(rows, s) {
        var pos = [], nor = [], idx = [], box = new THREE.BoxGeometry(s, s, s * 2.2), bp = box.attributes.position, bn = box.attributes.normal, at = 0;
        rows.forEach(function (line, r) {
            for (var c = 0; c < line.length; c++) {
                if (line[c] !== '#') continue;
                for (var i = 0; i < bp.count; i++) {
                    pos.push(bp.getX(i) + (c - (line.length - 1) / 2) * s, bp.getY(i) + (rows.length - r - 0.5) * s, bp.getZ(i));
                    nor.push(bn.getX(i), bn.getY(i), bn.getZ(i));
                }
                for (i = 0; i < box.index.count; i++) idx.push(at + box.index.getX(i));
                at += bp.count;
            }
        });
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setIndex(idx);
        return g;
    }
    function addHorde(group, hole) {
        var list = [], s = 0.092, H = { list: list, sets: [], s: s, was: '' }, k, m, y = DW.SHELL_HEIGHT[hole.pads[0].kind] || 0, seen = {};
        // The dark screen they march across, laid in the turf.
        var rows = hole.walls.filter(function (w) { return w.kind === 'alien'; }), z0 = rows[0].z - 1.1, z1 = rows[rows.length - 1].z + 1.4, W = hole.pads[0].w - 0.3, cv = document.createElement('canvas'), g = cv.getContext('2d');
        cv.width = 512; cv.height = Math.round(512 * (z1 - z0) / W);
        g.fillStyle = '#080d24'; g.fillRect(0, 0, 512, cv.height);
        g.fillStyle = 'rgba(80,120,255,0.13)';
        for (k = 0; k < cv.height; k += 8) g.fillRect(0, k, 512, 2);
        g.strokeStyle = '#3a4fd0'; g.lineWidth = 8; g.strokeRect(4, 4, 504, cv.height - 8);
        var tex = new THREE.CanvasTexture(cv);
        tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 8;
        m = new THREE.Mesh(new THREE.PlaneGeometry(W, z1 - z0), new THREE.MeshLambertMaterial({ map: tex, transparent: true, opacity: 0.97, depthWrite: false }));
        m.rotation.x = -Math.PI / 2; m.renderOrder = 1; m.receiveShadow = true;
        m.position.set(hole.pads[0].x + hole.pads[0].w / 2, y + 0.008, (z0 + z1) / 2);
        group.add(m);
        rows.forEach(function (w) {
            list.push({ w: w, at: null });
            // The line a row marches along, its breadth of the floor.
            if (seen[w.z]) return;
            seen[w.z] = 1;
            m = new THREE.Mesh(new THREE.PlaneGeometry(hole.pads[0].w - 0.3, 0.05), new THREE.MeshBasicMaterial({ color: BREEDS[w.breed].tone, transparent: true, opacity: 0.75, depthWrite: false }));
            m.rotation.x = -Math.PI / 2; m.renderOrder = 2;
            m.position.set(hole.pads[0].x + hole.pads[0].w / 2, y + 0.014, w.z + w.d / 2);
            group.add(m);
        });
        BREEDS.forEach(function (B, b) {
            var mat = new THREE.MeshLambertMaterial({ color: B.tone, emissive: B.tone, emissiveIntensity: 0.35 });
            ['a', 'b'].forEach(function (f, step) {
                m = new THREE.InstancedMesh(hordeGeo(B[f], s), mat, list.length);
                m.castShadow = true; m.frustumCulled = false; m.userData.moves = true;
                group.add(m);
                H.sets.push({ m: m, breed: b, step: step });
            });
            B.n = B.a.join('').split('#').length - 1;
        });
        k = list.reduce(function (n, p) { return n + BREEDS[p.w.breed].n; }, 0);
        H.bits = new THREE.InstancedMesh(new THREE.BoxGeometry(s, s, s), new THREE.MeshBasicMaterial({ color: 0xffffff }), k);
        H.bits.frustumCulled = false; H.bits.userData.moves = true;
        // The colours are made for as many as there can be, before any is hidden.
        H.bits.setColorAt(0, new THREE.Color(1, 1, 1));
        H.bits.count = 0; H.bits.visible = false;
        group.add(H.bits);
        R.horde = H;
        stepHorde({ time: 0, hole: hole, ball: { vx: 0, vz: 0 } }, 0);
    }
    var _hm = new THREE.Matrix4(), _hc = new THREE.Color();
    function stepHorde(world, dt) {
        var H = R.horde, t = world.time, down = world.down || world.hole.down || [], b = world.ball, step = Math.floor(t / HORDE_STEP) % 2, i, j, p, q, w, n = 0, x, k;
        H.sets.forEach(function (S) { S.n = 0; });
        for (i = 0; i < H.list.length; i++) {
            p = H.list[i]; w = p.w;
            x = w.x + w.w / 2 + Math.sin(t * w.move.speed + (w.move.phase || 0)) * w.move.amp;
            if (down.indexOf(w.brick) < 0) {
                p.at = null;
                for (j = 0; j < H.sets.length; j++) {
                    q = H.sets[j];
                    if (q.breed !== w.breed || q.step !== step) continue;
                    _hm.makeTranslation(x, step ? 0.05 : 0.02, w.z + w.d / 2);
                    q.m.setMatrixAt(q.n++, _hm);
                }
                continue;
            }
            if (!p.at) {
                p.at = { t: 0, bits: [] };
                BREEDS[w.breed].a.forEach(function (line, r) {
                    for (var c = 0; c < line.length; c++) if (line[c] === '#') p.at.bits.push({
                        x: x + (c - (line.length - 1) / 2) * H.s, y: (7.5 - r) * H.s, z: w.z + w.d / 2,
                        vx: b.vx * 0.3 + (c - (line.length - 1) / 2) * 0.35 + (Math.random() - 0.5) * 1.6, vy: 1.4 + Math.random() * 3, vz: b.vz * (0.25 + 0.4 * Math.random()) });
                });
            }
            p.at.t += dt;
            if (p.at.t > BURST) continue;
            k = Math.min(1, (BURST - p.at.t) / 0.45);
            _hc.set(BREEDS[w.breed].tone);
            for (j = 0; j < p.at.bits.length; j++) {
                q = p.at.bits[j];
                q.vy -= 11 * dt;
                q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
                if (q.y < H.s / 2 && q.vy < 0) { q.y = H.s / 2; q.vy *= -0.4; q.vx *= 0.6; q.vz *= 0.6; }
                _hm.makeScale(k, k, k); _hm.setPosition(q.x, q.y, q.z);
                H.bits.setMatrixAt(n, _hm); H.bits.setColorAt(n++, _hc);
            }
        }
        H.sets.forEach(function (S) {
            S.m.count = S.n; S.m.visible = S.n > 0;
            S.m.instanceMatrix.needsUpdate = true;
        });
        H.bits.count = n; H.bits.visible = n > 0;
        if (n) { H.bits.instanceMatrix.needsUpdate = true; H.bits.instanceColor.needsUpdate = true; }
    }

    /* The other two balls (physics.js "multiball"): gold ones, there from the
       lamp to the end of the stroke, and gone in a blink when it is over. */
    function addTwins(group) {
        var mat = new THREE.MeshPhongMaterial({ color: 0xffc22e, emissive: 0x6a3c00, emissiveIntensity: 0.5, specular: 0x554422, shininess: 24 });
        R.twins = [0, 1].map(function () {
            var m = new THREE.Mesh(new THREE.SphereGeometry(C.BALL_R, 28, 20), mat);
            m.castShadow = true; m.visible = false; m.userData.moves = true;
            group.add(m);
            return { m: m, k: 0 };
        });
    }
    function stepTwins(world, dt) {
        R.twins.forEach(function (q, i) {
            var w = world.twins && world.twins[i], on = !!w && !w.out && !w.splash && (world.moving || !!world.sunk && !w.sunk);
            q.k = on ? 1 : Math.max(0, q.k - dt * 6);
            if (w && on) q.m.position.set(w.ball.x, w.ball.y, w.ball.z);
            q.m.visible = q.k > 0;
            q.m.scale.setScalar(Math.max(0.001, q.k));
        });
    }

    /* The hour cup (`hole.hours`, physics.js "the hour cup"): a clock's face
       laid in the green, a brass ring at every hour the cup comes to, and the
       hand that points at the one it is at. The cup and its pin are built in
       a group of their own (`cup`), which stepHours moves to the hour; the
       opening in the turf is a uniform (R.cupHole) and goes with it. */
    function addHours(group, hole, cup) {
        var H = hole.hours, y = hole.cup.y + (DW.SHELL_HEIGHT.green || 0) + 0.022, R0 = Math.hypot(H.at[0].x - H.x, H.at[0].z - H.z), k, m, g;
        var brass = markMat(0xd9a441, 1), ivory = markMat(0xf3ead2, 1), dark = markMat(0x2a2118, 1), ROMAN = { 2: 'II', 4: 'IIII', 6: 'VI', 8: 'VIII', 10: 'X', 12: 'XII' };
        function flat(geo, mat, x, z, up, yaw) {
            geo.rotateX(-Math.PI / 2);
            m = new THREE.Mesh(geo, mat);
            m.position.set(x, y + (up || 0), z);
            m.rotation.y = yaw || 0;
            m.renderOrder = 1;
            m.receiveShadow = true;
            return m;
        }
        var face = new THREE.Group();
        face.add(flat(new THREE.RingGeometry(R0 + 1.36, R0 + 1.42, 96), ivory, H.x, H.z));
        for (k = 0; k < 60; k++) {
            var a = k / 60 * Math.PI * 2, five = k % 5 === 0;
            face.add(flat(new THREE.PlaneGeometry(five ? 0.07 : 0.03, five ? 0.2 : 0.1), ivory,
                H.x + Math.sin(a) * (R0 + 1.24), H.z + Math.cos(a) * (R0 + 1.24), 0, a));
        }
        H.at.forEach(function (at) {
            face.add(flat(new THREE.RingGeometry(C.HOLE_R + 0.04, C.HOLE_R + 0.12, 48), brass, at.x, at.z));
            var c = document.createElement('canvas'), x = c.getContext('2d');
            c.width = 256; c.height = 128;
            x.fillStyle = '#f3ead2'; x.font = 'bold 104px Georgia, serif';
            x.textAlign = 'center'; x.textBaseline = 'middle';
            x.fillText(ROMAN[at.n] || String(at.n), 128, 68, 240);
            var t = new THREE.CanvasTexture(c), d = Math.hypot(at.x - H.x, at.z - H.z), f = (R0 + 0.84) / d;
            t.anisotropy = 4;
            // Read from the tee, whichever hour it is.
            face.add(flat(new THREE.PlaneGeometry(1.1, 0.55), new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.45, depthWrite: false }),
                H.x + (at.x - H.x) * f, H.z + (at.z - H.z) * f, 0.002, Math.PI));
        });
        DW.fuse(face);
        group.add(face);
        // The hand, flat on the face so a ball rolls over it: a stem, a spade's head and the boss.
        var hand = new THREE.Group(), L = R0 - 0.62;
        hand.position.set(H.x, 0, H.z);
        g = new THREE.Shape();
        g.moveTo(-0.07, -0.7); g.lineTo(0.07, -0.7); g.lineTo(0.05, L - 0.7);
        g.quadraticCurveTo(0.34, L - 0.62, 0, L); g.quadraticCurveTo(-0.34, L - 0.62, -0.05, L - 0.7);
        g.lineTo(-0.07, -0.7);
        m = flat(new THREE.ShapeGeometry(g, 10), brass, 0, 0, 0.004, Math.PI);
        hand.add(m);
        hand.add(flat(new THREE.CircleGeometry(0.24, 32), dark, 0, 0, 0.006));
        hand.add(flat(new THREE.CircleGeometry(0.13, 32), brass, 0, 0, 0.008));
        hand.userData.moves = cup.userData.moves = true;
        group.add(hand);
        R.hours = { cup: cup, hand: hand, x: hole.cup.x, z: hole.cup.z, dx: 0, dz: 0, yaw: null, v: 0 };
    }
    function stepHours(world, dt) {
        var q = R.hours, H = world && world.hole.hours, cup, k, to;
        if (!q || !H) return;
        P.poseCup(world);
        cup = world.hole.cup;
        k = Math.min(1, dt * 16);
        q.dx += (cup.x - q.x - q.dx) * k;
        q.dz += (cup.z - q.z - q.dz) * k;
        q.cup.position.set(q.dx, 0, q.dz);
        R.cupHole.value.x = q.x + q.dx; R.cupHole.value.z = q.z + q.dz;
        // The hand goes round one way, a little past and back, as an escapement lets it.
        to = Math.atan2(cup.x - H.x, cup.z - H.z);
        if (q.yaw === null) q.yaw = to;
        while (to - q.yaw > 0.6) to -= Math.PI * 2;
        while (to - q.yaw < -Math.PI * 2 + 0.6) to += Math.PI * 2;
        var h = Math.min(dt, 0.03);
        q.v += ((to - q.yaw) * 420 - q.v * 22) * h;
        q.yaw += q.v * h;
        q.hand.rotation.y = q.yaw;
    }

    /* Printed vintage paper label for a vinyl LP (addRecord). Painted on a
       512² canvas in sRGB so typography, concentric rules, pressed ring and
       tracklist read cleanly both from the tee and close up, and give the
       player an unmistakable visual cue for the turntable's spin. */
    function recordLabelTexture(hex) {
        var cv = document.createElement('canvas'), g = cv.getContext('2d');
        var S = 512, c = S / 2, R0 = 252, i, a, col = new THREE.Color(hex || 0xc8283c);
        cv.width = S; cv.height = S;
        var r0 = Math.round(col.r * 215), g0 = Math.round(col.g * 215), b0 = Math.round(col.b * 215);
        var r1 = Math.round(col.r * 145), g1 = Math.round(col.g * 145), b1 = Math.round(col.b * 145);
        var bg = g.createRadialGradient(c, c, 95, c, c, R0);
        bg.addColorStop(0, 'rgb(' + r0 + ',' + g0 + ',' + b0 + ')');
        bg.addColorStop(0.78, 'rgb(' + Math.round((r0 + r1) * 0.5) + ',' + Math.round((g0 + g1) * 0.5) + ',' + Math.round((b0 + b1) * 0.5) + ')');
        bg.addColorStop(1, 'rgb(' + r1 + ',' + g1 + ',' + b1 + ')');
        g.fillStyle = bg;
        g.beginPath(); g.arc(c, c, R0, 0, Math.PI * 2); g.fill();

        // Subtle matte cardstock grain.
        for (i = 0; i < 900; i++) {
            a = (i * 2.399963) % (Math.PI * 2);
            var rad = 112 + (i * 137.5 % 138);
            g.fillStyle = (i & 1) ? 'rgba(255,245,220,0.035)' : 'rgba(20,8,10,0.04)';
            g.fillRect(c + Math.cos(a) * rad, c + Math.sin(a) * rad, 2, 2);
        }

        // Classic upper dark-burgundy/gold header band so the spin reads from afar.
        g.save();
        g.beginPath(); g.arc(c, c, R0 - 12, 0, Math.PI * 2); g.clip();
        g.fillStyle = 'rgba(26,10,14,0.34)';
        g.fillRect(0, 0, S, 152);
        g.fillStyle = '#e6c26b';
        g.fillRect(0, 148, S, 5);
        g.fillStyle = 'rgba(246,236,208,0.55)';
        g.fillRect(0, 156, S, 2);
        g.restore();

        // Concentric border rules and the pressed-in stamper ring.
        g.strokeStyle = 'rgba(246,236,208,0.82)'; g.lineWidth = 3.5;
        g.beginPath(); g.arc(c, c, R0 - 10, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = 'rgba(230,194,107,0.68)'; g.lineWidth = 1.8;
        g.beginPath(); g.arc(c, c, R0 - 18, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 2.5;
        g.beginPath(); g.arc(c, c, 184, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = 'rgba(255,245,225,0.14)'; g.lineWidth = 1.5;
        g.beginPath(); g.arc(c, c, 186.5, 0, Math.PI * 2); g.stroke();

        // Twin horizontal gold bars flanking the center cup opening.
        g.fillStyle = 'rgba(230,194,107,0.75)';
        g.fillRect(24, c - 26, 90, 2);
        g.fillRect(24, c + 24, 90, 2);
        g.fillRect(S - 114, c - 26, 90, 2);
        g.fillRect(S - 114, c + 24, 90, 2);

        // Typography: label title, side/speed stamps, and tracklist.
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#f8eed4';
        g.font = 'bold 31px Georgia, serif';
        g.fillText('RIFT RECORDS', c, 82);
        g.fillStyle = '#e8c772';
        g.font = 'bold 14px sans-serif';
        g.fillText('LONG PLAYING  ·  HIGH FIDELITY', c, 114);

        g.fillStyle = '#f6ecd2';
        g.font = 'bold 19px sans-serif';
        g.fillText('SIDE A', 70, c - 8);
        g.fillStyle = '#e8c772';
        g.font = 'bold 13px sans-serif';
        g.fillText('33\u2153 RPM', 70, c + 12);

        g.fillStyle = '#f6ecd2';
        g.font = 'bold 18px sans-serif';
        g.fillText('STEREO', S - 70, c - 8);
        g.fillStyle = '#e8c772';
        g.font = 'bold 13px sans-serif';
        g.fillText('LP-01', S - 70, c + 12);

        g.fillStyle = 'rgba(248,238,212,0.92)';
        g.font = '600 13px sans-serif';
        var tracks = ['1. TEE OFF AT MIDNIGHT', '2. GROOVE IN PAR', '3. SPIN DOCTOR', '4. FINAL PUTT'];
        for (i = 0; i < tracks.length; i++) g.fillText(tracks[i], c, 386 + i * 20);

        // Crisp gold collar framing the cup opening at the spindle.
        g.strokeStyle = '#e6c26b'; g.lineWidth = 5;
        g.beginPath(); g.arc(c, c, 120, 0, Math.PI * 2); g.stroke();
        g.strokeStyle = 'rgba(30,12,14,0.45)'; g.lineWidth = 2;
        g.beginPath(); g.arc(c, c, 124, 0, Math.PI * 2); g.stroke();

        var tex = new THREE.CanvasTexture(cv);
        tex.encoding = THREE.sRGBEncoding;
        tex.anisotropy = 8;
        return tex;
    }

    /* Glossy jet-black PVC vinyl shader with procedural anti-aliased
       microgrooves, four track bands separated by smooth silent rills,
       mirror-smooth dead-wax with a run-out groove, beveled outer lead-in
       rim, and world-space anisotropic bow-tie specular reflections so the
       light fans stay anchored to the lights while the LP turns beneath. */
    function vinylMaterial(r, cx, cz) {
        var mat = new THREE.MeshLambertMaterial({ color: 0x0a0a0e });
        mat.extensions = { derivatives: true };
        mat.customProgramCacheKey = function () { return 'vinyl-lp'; };
        mat.onBeforeCompile = function (sh) {
            sh.uniforms.uLpR = { value: r };
            sh.uniforms.uLpCenter = { value: new THREE.Vector2(cx, cz) };
            sh.uniforms.uLpSun = { value: R.sunDir || new THREE.Vector3(0.4, 0.85, 0.35) };
            sh.vertexShader = 'varying vec2 vLpLocal;\nvarying vec3 vLpWorld;\n' + sh.vertexShader.replace(
                '#include <project_vertex>',
                '#include <project_vertex>\n  vLpLocal = position.xz;\n  vLpWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;'
            );
            sh.fragmentShader = [
                'varying vec2 vLpLocal;',
                'varying vec3 vLpWorld;',
                'uniform float uLpR;',
                'uniform vec2 uLpCenter;',
                'uniform vec3 uLpSun;',
                'float lpAniso(vec3 L, vec3 V, vec2 radDir, vec2 tanDir, float aT, float aB) {',
                '  vec3 H = normalize(L + V);',
                '  float tH = dot(H.xz, tanDir);',
                '  float bH = dot(H.xz, radDir);',
                '  float nH = max(H.y, 0.04);',
                '  float e = -(tH * tH / (aT * aT) + bH * bH / (aB * aB)) / (nH * nH);',
                '  return exp(max(e, -24.0));',
                '}'
            ].join('\n') + '\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', [
                '#include <emissivemap_fragment>',
                'float rn = length(vLpLocal) / uLpR;',
                'float fw = max(fwidth(rn), 1e-4);',
                'float aa = 1.0 - smoothstep(0.0022, 0.011, fw);',
                // Track bands (0.435..0.955) split by three smooth silent rills.
                'float inMusic = smoothstep(0.430, 0.438, rn) * (1.0 - smoothstep(0.952, 0.960, rn));',
                'float rill1 = smoothstep(0.011, 0.004, abs(rn - 0.556));',
                'float rill2 = smoothstep(0.011, 0.004, abs(rn - 0.688));',
                'float rill3 = smoothstep(0.011, 0.004, abs(rn - 0.824));',
                'float rill = max(rill1, max(rill2, rill3));',
                'float grooved = inMusic * (1.0 - rill);',
                // Fine concentric microgrooves + acoustic track loudness variation.
                'float gFine = 0.5 + 0.5 * sin(rn * 560.0);',
                'float gMed = 0.5 + 0.5 * sin(rn * 235.0 + 1.4);',
                'float loud = 0.5 + 0.5 * sin(rn * 48.0 + sin(rn * 19.0) * 1.6);',
                'float gTex = mix(0.5, mix(gFine, gMed, 0.35), aa);',
                // Faint spiral run-out groove inside the glossy dead-wax zone.
                'float ang = atan(vLpLocal.y, vLpLocal.x);',
                'float runout = smoothstep(0.0045, 0.001, abs(rn - (0.398 + ang * 0.0028))) * aa;',
                // Outer lead-in bevel and inner pressed step around the label.
                'float rimBead = smoothstep(0.962, 0.988, rn) * (1.0 - smoothstep(0.992, 1.0, rn));',
                'float labelShadow = smoothstep(0.362, 0.378, rn);',
                // Deep jet-black PVC base; grooved bands scatter slightly more light than dead-wax/rills.
                'float baseVal = mix(0.012, 0.022 + 0.012 * loud + 0.009 * (gTex - 0.5), grooved);',
                'baseVal += runout * 0.014 + rimBead * 0.016;',
                'diffuseColor.rgb = vec3(baseVal * 0.96, baseVal * 0.97, baseVal * 1.05) * mix(0.55, 1.0, labelShadow);',
                // World-space radial bow-tie anisotropic specular from primary sun + opposite stage fill.
                'vec2 lpRel = vLpWorld.xz - uLpCenter;',
                'vec2 radDir = normalize(lpRel + vec2(1e-5, 0.0));',
                'vec2 tanDir = vec2(-radDir.y, radDir.x);',
                'vec3 V = normalize(cameraPosition - vLpWorld);',
                'vec3 L1 = normalize(uLpSun);',
                'vec3 L2 = normalize(vec3(-L1.x * 0.85, max(0.68, L1.y), -L1.z * 0.85));',
                'float aT = mix(0.15, 0.085, grooved);',
                'float aB = mix(0.15, 0.44, grooved);',
                'float spec1 = lpAniso(L1, V, radDir, tanDir, aT, aB);',
                'float spec2 = lpAniso(L2, V, radDir, tanDir, aT * 1.25, aB * 1.15);',
                'float fres = pow(1.0 - max(V.y, 0.0), 3.0);',
                'float grooveSheen = mix(0.68, 0.85 + 0.30 * gTex + 0.18 * loud, grooved);',
                'float lpLit = mix(0.28, 1.0, getShadowMask());',
                'vec3 specTint = mix(vec3(0.95, 0.96, 1.0), vec3(1.0, 0.95, 0.88), 0.5 + 0.5 * sin(rn * 95.0));',
                'vec3 spec = specTint * (spec1 * 0.42 * lpLit + spec2 * 0.18) * grooveSheen;',
                'spec += vec3(0.86, 0.90, 0.98) * (rimBead * (0.08 + 0.16 * fres) + runout * 0.06 + fres * 0.045 * (1.0 - grooved * 0.35));',
                'totalEmissiveRadiance += spec * mix(0.45, 1.0, labelShadow);'
            ].join('\n'));
        };
        return mat;
    }

    /* A record on its deck (Encore Hall, courses `record`): the turntable's
       rule drawn as a full 12-inch LP — glossy jet-black anisotropic vinyl
       covering the pad (hiding the wood grain beneath) with microgrooves,
       track bands, silent rills and dead-wax, a vintage printed center label
       that turns with the platter so spin reads clearly, a machined platter
       lip round the rim, and a hole left in the label for the cup at the
       spindle. */
    function addRecord(group, pad, pivot, r, t) {
        var hole = C.HOLE_R * 1.25, labelR = r * 0.365, m;
        // Brushed aluminum turntable platter lip framing the vinyl edge.
        var rimGeo = new THREE.RingGeometry(r - 0.01, r + 0.055, 96, 1);
        rimGeo.rotateX(-Math.PI / 2);
        var rimMat = new THREE.MeshLambertMaterial({ color: 0x9aa0aa });
        m = new THREE.Mesh(rimGeo, rimMat);
        m.position.y = -0.002;
        m.receiveShadow = true;
        m.renderOrder = 1;
        pivot.add(m);

        // Full opaque vinyl disc from the label edge out to the record rim.
        var discGeo = new THREE.RingGeometry(labelR - 0.015, r, 128, 1);
        discGeo.rotateX(-Math.PI / 2);
        m = new THREE.Mesh(discGeo, vinylMaterial(r, t.cx, t.cz));
        m.receiveShadow = true;
        m.renderOrder = 2;
        pivot.add(m);

        // Matte printed vintage paper label round the spindle cup.
        var labelGeo = new THREE.RingGeometry(hole, labelR, 72, 1);
        labelGeo.rotateX(-Math.PI / 2);
        var labelMat = new THREE.MeshLambertMaterial({ map: recordLabelTexture(pad.label || 0xc8283c) });
        m = new THREE.Mesh(labelGeo, labelMat);
        m.position.y = 0.0025;
        m.receiveShadow = true;
        m.renderOrder = 3;
        pivot.add(m);

        group.add(pivot);
        (R.turntables || (R.turntables = [])).push({ pivot: pivot, w: t.w });
    }

    /* A launch pad: a sprung face with a rim round it, drawn the same way the
       pipe mouth is and for the same reason — a decal on the floor is only a
       decal from the one angle the light happens to be at, and this is a thing
       the player has to be able to pick out from the tee and then aim a ball
       at from six units away. The face is flat (the pad under it is flat, and
       anything domed would be geometry the ball visibly passes through), so
       the reading comes from the rim and from the two rings inside it. */
    /* A launch pad is drawn round its own middle in a group of its own, so
       it can answer a firing (R.sprung, off physics' events.sprung): the
       face dips and wobbles back, the rim flashes, and a ring of its colour
       runs out across the floor (the owner on The Springboard, v1.277.0:
       "the bounce pad could be more fun"). The kick itself is the same kick. */
    /* The foot of a half moon (courses.moon): a painted line across the
       felt where the ramp starts, so the slope is a thing you can see from
       the tee and not only a thing the ball finds — the one slope on a
       classic course, and the owner's rule there is that what turns the ball
       is visible. Read from `pad.moon`, the way the ramp climbs. */
    function addMoonLine(group, pad) {
        var dir = pad.moon, alongX = dir === 'n' || dir === 's';
        var fx = dir === 'e' ? pad.x : dir === 'w' ? pad.x + pad.w : pad.x + pad.w / 2;
        var fz = dir === 'n' ? pad.z : dir === 's' ? pad.z + pad.d : pad.z + pad.d / 2;
        var len = (alongX ? pad.w : pad.d) - 0.16;
        // A shade inside the foot, so the line sits on the ramp's own felt
        // and is not half on the flat pad it meets.
        var inX = dir === 'e' ? 0.09 : dir === 'w' ? -0.09 : 0;
        var inZ = dir === 'n' ? 0.09 : dir === 's' ? -0.09 : 0;
        var line = new THREE.Mesh(new THREE.PlaneGeometry(alongX ? len : 0.1, alongX ? 0.1 : len), markMat(0xf6f3ea, 0.9));
        line.rotation.x = -Math.PI / 2;
        line.position.set(fx + inX, markY(pad, fx + inX, fz + inZ), fz + inZ);
        line.renderOrder = 1;
        group.add(line);
    }

    function addSpring(group, pad, theme) {
        var cx = pad.x + pad.w / 2, cz = pad.z + pad.d / 2;
        var r = pad.r || Math.min(pad.w, pad.d) / 2;
        var y = markY(pad, cx, cz);
        // The launch disc spans two grass decks. Clear both sets of blades.
        if (pad.throws) y += DW.SHELL_HEIGHT.green;
        var col = theme.machine || 0xffd34d;
        var g = new THREE.Group();
        g.position.set(cx, y, cz);
        // A shade wider than the pad it is drawn on, so no sliver of the
        // board underneath shows between the rim and the grass.
        var faceMat = markMat(col, 0.95);
        var face = new THREE.Mesh(new THREE.CircleGeometry(r * 1.0, 34), faceMat);
        face.rotation.x = -Math.PI / 2;
        g.add(face);
        // Two darker rings on the face, which is what a sprung membrane looks
        // like and, more usefully, what makes the middle of one findable.
        // (There was only ever one, at a third opacity, which under the grass
        // that used to cover the face nobody could tell.)
        var ringMat = markMat(0x1a1420, 0.5);
        [[0.3, 0.38], [0.64, 0.72]].forEach(function (b) {
            var ring = new THREE.Mesh(new THREE.RingGeometry(r * b[0], r * b[1], 32), ringMat);
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.004;
            g.add(ring);
        });
        var rimMat = new THREE.MeshLambertMaterial({ color: col, emissive: new THREE.Color(col), emissiveIntensity: 0 });
        var rim = new THREE.Mesh(new THREE.TorusGeometry(r * 1.02, 0.055, 8, 32), rimMat);
        rim.rotation.x = -Math.PI / 2;
        rim.position.y = 0.04;
        rim.castShadow = true;
        g.add(rim);
        group.add(g);
        // The ring that runs out when it fires: hidden until then.
        var wave = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 40), new THREE.MeshBasicMaterial({
            color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
            depthWrite: false, side: THREE.DoubleSide
        }));
        wave.rotation.x = -Math.PI / 2;
        // Over the blades of the grass round the pad, which stand taller than
        // a ring laid on the ground and hid it.
        wave.position.set(cx, y + 0.09, cz);
        // Drawn all along at nothing, not hidden: a mesh first shown mid-hole
        // is a program compiled mid-hole (README → "Nothing compiles mid-hole").
        group.add(wave);
        (R.springs || (R.springs = [])).push({ pad: pad, g: g, y: y, r: r, rim: rimMat, face: faceMat, wave: wave,
            col: col, base: new THREE.Color(col), t: -1 });
    }

    R.sprung = function (pad) {
        var i, s;
        if (pad.taiko && R.taiko) { R.taiko.at = null; return; }      // render-taiko.js
        for (i = 0; i < (R.springs || []).length; i++) {
            s = R.springs[i];
            if (s.pad !== pad) continue;
            s.t = 0;
            DW.burst(s.g.position.x, s.y + 0.1, s.g.position.z, s.col, 12, 2.2);
            return;
        }
    };

    var SPRING_T = 0.7, _white = new THREE.Color(0xffffff);
    function stepSprings(dt) {
        var i, s, t, e;
        for (i = 0; i < (R.springs || []).length; i++) {
            s = R.springs[i];
            if (s.t < 0) continue;
            s.t += dt;
            t = s.t;
            if (t > SPRING_T) {
                s.t = -1;
                s.g.position.y = s.y; s.g.scale.set(1, 1, 1);
                s.rim.emissiveIntensity = 0; s.wave.material.opacity = 0;
                s.face.color.copy(s.base);
                continue;
            }
            e = Math.exp(-7 * t);
            /* Up off the board and back, wobbling wider and narrower as it
               settles: a membrane, not a plate. Never down — the face is laid
               a hair over the board, and below it the board is what shows. */
            s.g.position.y = s.y + 0.05 * e * Math.abs(Math.sin(20 * t));
            var k = 1 + 0.16 * e * Math.sin(20 * t);
            s.g.scale.set(k, 1, k);
            s.rim.emissiveIntensity = 0.9 * e;
            s.face.color.copy(s.base).lerp(_white, 0.6 * e);
            var q = t / SPRING_T;
            s.wave.scale.setScalar(s.r * (1.1 + 2.6 * q));
            s.wave.material.opacity = 0.7 * (1 - q) * (1 - q);
        }
    }

    /* A speed tile (`pad.boost`): a pinball rollover. Its kick runs along
       whatever heading the ball already has, so its mark has no direction
       in it — a lamp in the floor, a dark face with a four-point star lit in
       the machine colour and a rim round it — and it answers a firing the way
       a launch pad does (R.boosted, off physics' events.boost): the star
       flashes white, the rim lights and a burst of its colour goes up. */
    function starShape(R0, r0, n) {
        var sh = new THREE.Shape(), i, a, rr;
        for (i = 0; i < 2 * n; i++) {
            a = Math.PI * i / n;
            rr = i % 2 ? r0 : R0;
            if (i === 0) sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
            else sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        sh.closePath();
        return sh;
    }
    function threeDots(r) {
        return new THREE.ShapeGeometry([[0, 0.42], [-0.4, -0.26], [0.4, -0.26]].map(function (p) {
            var s = new THREE.Shape();
            s.absarc(p[0] * r, p[1] * r, r * 0.3, 0, Math.PI * 2);
            return s;
        }), 20);
    }
    function addRollover(group, pad, theme) {
        var cx = pad.x + pad.w / 2, cz = pad.z + pad.d / 2;
        var r = pad.r || Math.min(pad.w, pad.d) / 2;
        var y = markY(pad, cx, cz);
        var col = theme.machine || 0xffd34d;
        var g = new THREE.Group();
        g.position.set(cx, y, cz);
        var face = new THREE.Mesh(new THREE.CircleGeometry(r, 32), markMat(0x16121c, 0.92));
        face.rotation.x = -Math.PI / 2;
        g.add(face);
        var starMat = markMat(col, 0.95);
        // Three balls on the lamp that makes three of one, a star on the rest.
        var star = new THREE.Mesh(pad.split ? threeDots(r) : new THREE.ShapeGeometry(starShape(r * 0.78, r * 0.22, 4)), starMat);
        star.rotation.x = -Math.PI / 2;
        star.position.y = 0.004;
        star.renderOrder = 2;
        g.add(star);
        var rimMat = new THREE.MeshLambertMaterial({ color: col, emissive: new THREE.Color(col), emissiveIntensity: 0.25 });
        var rim = new THREE.Mesh(new THREE.TorusGeometry(r * 1.0, 0.045, 8, 32), rimMat);
        rim.rotation.x = -Math.PI / 2;
        rim.position.y = 0.03;
        g.add(rim);
        group.add(g);
        (R.rollovers || (R.rollovers = [])).push({ pad: pad, g: g, y: y, rim: rimMat, star: starMat,
            col: col, base: new THREE.Color(col), t: -1 });
    }

    /* ── magnet strips ── (physics → magnet strips)

       A steel strip let into the floor along the magnet's segment: a dark
       rounded plate with the red and silver bands of a horseshoe magnet laid
       in it, a red north pole at one end and a blue south pole at the other,
       and a glowing core down the middle. Either side, a wash as wide as its
       reach that fades out from the strip and is crossed by faint field
       lines, so the pull can be read from the tee. Electric arcs crackle
       along it now and then; while the ball is inside the wash the wash
       brightens, the crackle quickens and some of the arcs jump to the ball
       (stepMagnets). The arcs are camera-facing ribbons rather than lines,
       since a WebGL line is one pixel wide on every phone. */
    var _magWashTex = null;
    function magnetWashTex() {
        if (_magWashTex) return _magWashTex;
        var c = document.createElement('canvas');
        c.width = 128; c.height = 64;
        var x = G3.paper(c), gr = x.createLinearGradient(0, 0, 128, 0);
        gr.addColorStop(0, 'rgba(255,255,255,0)');
        gr.addColorStop(0.22, 'rgba(255,255,255,0.18)');
        gr.addColorStop(0.42, 'rgba(255,255,255,0.6)');
        gr.addColorStop(0.5, 'rgba(255,255,255,1)');
        gr.addColorStop(0.58, 'rgba(255,255,255,0.6)');
        gr.addColorStop(0.78, 'rgba(255,255,255,0.18)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = gr;
        x.fillRect(0, 0, 128, 64);
        // Field lines across the strip, like iron filings.
        x.globalCompositeOperation = 'destination-out';
        x.fillStyle = 'rgba(0,0,0,0.55)';
        for (var k = 0; k < 4; k++) x.fillRect(0, k * 16 + 10, 128, 6);
        _magWashTex = G3.paperTex(c);
        _magWashTex.wrapS = THREE.ClampToEdgeWrapping;
        _magWashTex.wrapT = THREE.RepeatWrapping;
        return _magWashTex;
    }
    function stadiumShape(w, len) {
        var r = w / 2, h = len / 2, s = new THREE.Shape();
        s.moveTo(-r, -h);
        s.lineTo(-r, h);
        s.absarc(0, h, r, Math.PI, 0, true);
        s.lineTo(r, -h);
        s.absarc(0, -h, r, 0, -Math.PI, true);
        return s;
    }
    /* A curved strip (courses.js → magnetCurve), drawn as one bent plate: the
       same rim, plate, bands and poles as a straight one, each laid along the
       path, so there is no joint to see. */
    function magnetRibbon(path, y) {
        var g = new THREE.Group(), at = [0], i, n = path.length;
        for (i = 1; i < n; i++) at.push(at[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
        var L = at[n - 1];
        // The point at length s along the path, and the way it runs there.
        function point(s) {
            for (var k = 1; k < n - 1 && at[k] < s; k++);
            var a = path[k - 1], b = path[k], d = at[k] - at[k - 1] || 1, t = (s - at[k - 1]) / d;
            return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / d, dz: (b[1] - a[1]) / d };
        }
        function strip(s0, s1, off, w, mat, up, order) {
            var steps = Math.max(1, Math.ceil((s1 - s0) / 0.12)), pos = [], idx = [], k;
            for (k = 0; k <= steps; k++) {
                var s = s0 + (s1 - s0) * k / steps, p = point(s), q0 = point(Math.max(0, s - 0.2)), q1 = point(Math.min(L, s + 0.2));
                var dx = q0.dx + q1.dx, dz = q0.dz + q1.dz, l = Math.hypot(dx, dz) || 1, nx = dz / l, nz = -dx / l;
                pos.push(p.x + nx * (off + w), y + up, p.z + nz * (off + w), p.x + nx * (off - w), y + up, p.z + nz * (off - w));
                if (k) idx.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k, 2 * k - 1, 2 * k + 1);
            }
            var geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map(function (v, k) { return k % 3 === 1 ? 1 : 0; }), 3));
            geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
            geo.setIndex(idx);
            mat.side = THREE.DoubleSide;
            var me = new THREE.Mesh(geo, mat);
            me.renderOrder = order;
            g.add(me);
        }
        function dot(p, r, mat, up, order) {
            var me = new THREE.Mesh(new THREE.CircleGeometry(r, 20), mat);
            me.rotation.x = -Math.PI / 2;
            me.position.set(p.x, y + up, p.z);
            me.renderOrder = order;
            g.add(me);
        }
        var ends = [point(0), point(L)], rim = markMat(0x8d97a3, 0.98), plate = markMat(0x262b33, 0.98);
        strip(0, L, 0, 0.21, rim, 0.002, 5);
        ends.forEach(function (p) { dot(p, 0.21, rim, 0.002, 5); });
        strip(0, L, 0, 0.18, plate, 0.003, 5);
        ends.forEach(function (p) { dot(p, 0.18, plate, 0.003, 5); });
        var bands = Math.round(L / 0.42), bl = L / bands, red = markMat(0xe0303f, 0.98), steel = markMat(0xd9e0e8, 0.98), shine = markMat(0xffffff, 0.35);
        for (i = 0; i < bands; i++) {
            strip(bl * (i + 0.07), bl * (i + 0.93), 0, 0.13, i % 2 ? steel : red, 0.004, 6);
            strip(bl * (i + 0.07), bl * (i + 0.93), 0.095, 0.018, shine, 0.005, 7);
        }
        dot(ends[0], 0.1, markMat(0xff3344, 0.98), 0.006, 7);
        dot(ends[1], 0.1, markMat(0x3f8cff, 0.98), 0.006, 7);
        DW.fuse(g);
        return g;
    }
    var MAG_ARCS = 5, MAG_PTS = 10;
    function addMagnets(group, hole, theme) {
        (hole.magnets || []).forEach(function (m) {
            var ax = m.x1 - m.x0, az = m.z1 - m.z0, L = Math.sqrt(ax * ax + az * az);
            if (L < 1e-6) return;
            var reach = m.reach || 0.7;
            var mx = (m.x0 + m.x1) / 2, mz = (m.z0 + m.z1) / 2;
            var top = P.surfaceTop(hole, mx, mz);
            var y = top ? markY(top.pad, mx, mz) : MARK_LIFT;
            var g = new THREE.Group();
            g.position.set(mx, y, mz);
            g.rotation.y = Math.atan2(ax, az);      // local +z runs along the strip
            function flat(geo, mat, yy, order) {
                var me = new THREE.Mesh(geo, mat);
                me.rotation.x = -Math.PI / 2;
                me.position.y = yy;
                /* Drawn after the grass's shells: on a pad the terrain path
                   draws (one with holes in it), they are drawn after an
                   ordinary mark and paint over it. */
                me.renderOrder = order;
                g.add(me);
                return me;
            }
            var tex = magnetWashTex().clone();
            tex.needsUpdate = true;
            tex.repeat.set(1, Math.max(1, L / 0.5));
            var washMat = markMat(theme.magnet || 0xff3a4a, 0.22);
            washMat.map = tex;
            flat(new THREE.PlaneGeometry(2 * reach, m.part ? L : L + 0.3), washMat, 0, 4);
            if (m.path) group.add(magnetRibbon(m.path, y));
            if (!m.part) {

            // The plate, a rim of lighter steel round it, then the bands.
            flat(new THREE.ShapeGeometry(stadiumShape(0.42, L), 10), markMat(0x8d97a3, 0.98), 0.002, 5);
            flat(new THREE.ShapeGeometry(stadiumShape(0.36, L), 10), markMat(0x262b33, 0.98), 0.003, 5);
            var bands = Math.max(2, Math.round(L / 0.42)), bl = L / bands, k;
            var red = markMat(0xe0303f, 0.98), steel = markMat(0xd9e0e8, 0.98);
            var shine = markMat(0xffffff, 0.35), shade = markMat(0x000000, 0.18);
            for (k = 0; k < bands; k++) {
                var zc = -L / 2 + bl * (k + 0.5);
                flat(new THREE.PlaneGeometry(0.26, bl * 0.86), k % 2 ? steel : red, 0.004, 6).position.z = zc;
                flat(new THREE.PlaneGeometry(0.035, bl * 0.86), shine, 0.005, 7).position.set(-0.095, 0.005, zc);
                flat(new THREE.PlaneGeometry(0.035, bl * 0.86), shade, 0.005, 7).position.set(0.095, 0.005, zc);
            }
            // The poles: north red, south blue, at the ends of the plate.
            [[-1, 0xff3344], [1, 0x3f8cff]].forEach(function (p) {
                flat(new THREE.CircleGeometry(0.1, 20), markMat(p[1], 0.98), 0.006, 7).position.z = p[0] * (L / 2 + 0.06);
                flat(new THREE.RingGeometry(0.1, 0.125, 20), markMat(0xffffff, 0.55), 0.006, 7).position.z = p[0] * (L / 2 + 0.06);
            });
            }
            // The core: a soft blue-white line of light down the middle.
            var coreMat = new THREE.MeshBasicMaterial({
                color: 0x8fd4ff, map: tex, transparent: true, opacity: 0.5, depthWrite: false,
                side: THREE.DoubleSide, blending: THREE.AdditiveBlending
            });
            flat(new THREE.PlaneGeometry(0.16, L), coreMat, 0.007, 8);
            DW.fuse(g);
            group.add(g);

            // The arcs: MAG_ARCS slots, each a glow ribbon and a core ribbon.
            var nR = MAG_ARCS * 2, nV = nR * MAG_PTS * 2, idx = [], r, i;
            var uv = new Float32Array(nV * 2);
            for (i = 0; i < nV / 2; i++) { uv[i * 4] = 0.5; uv[i * 4 + 1] = 0; uv[i * 4 + 2] = 0.5; uv[i * 4 + 3] = 1; }
            for (r = 0; r < nR; r++) {
                for (i = 0; i < MAG_PTS - 1; i++) {
                    var v = (r * MAG_PTS + i) * 2;
                    idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
                }
            }
            var ag = new THREE.BufferGeometry();
            ag.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(nV * 3).fill(-9999), 3));
            ag.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(nV * 3), 3));
            ag.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
            ag.setIndex(idx);
            var arcMesh = new THREE.Mesh(ag, new THREE.MeshBasicMaterial({
                map: TX.dot, transparent: true, depthWrite: false, side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending, vertexColors: true
            }));
            arcMesh.frustumCulled = false;
            arcMesh.renderOrder = 9;
            group.add(arcMesh);
            var arcs = [];
            for (i = 0; i < MAG_ARCS; i++) arcs.push({ life: 0, max: 0, a: [0, 0, 0], b: [0, 0, 0], h: 0, flick: 0, pts: new Float32Array(MAG_PTS * 3) });
            R.magnets.push({ m: m, wash: washMat, core: coreMat, reach: reach, glow: 0, y: y, L: L,
                arcs: arcs, mesh: arcMesh, next: Math.random() * 0.6, ph: Math.random() * 6 });
        });
    }

    // Lays out one arc's jagged points between a and b, bowed upward.
    function jagArc(s, c) {
        var i, t, env, dx = c.b[0] - c.a[0], dz = c.b[2] - c.a[2];
        var len = Math.sqrt(dx * dx + dz * dz) || 1, px = -dz / len, pz = dx / len;
        var j = Math.min(0.09, 0.05 + len * 0.08);
        for (i = 0; i < MAG_PTS; i++) {
            t = i / (MAG_PTS - 1);
            env = Math.sin(Math.PI * t);
            var off = (Math.random() * 2 - 1) * j * env, up = (Math.random() * 2 - 1) * j * 0.6 * env;
            c.pts[i * 3] = c.a[0] + dx * t + px * off;
            c.pts[i * 3 + 1] = c.a[1] + (c.b[1] - c.a[1]) * t + c.h * env + up;
            c.pts[i * 3 + 2] = c.a[2] + dz * t + pz * off;
        }
    }

    function spawnArc(s, ballT, ballOn) {
        var c = null, i, m = s.m;
        for (i = 0; i < s.arcs.length; i++) if (s.arcs[i].life <= 0) { c = s.arcs[i]; break; }
        if (!c) return;
        var ax = m.x1 - m.x0, az = m.z1 - m.z0, y = s.y + 0.012, b = R.ball && R.ball.position;
        var t0, t1;
        if (ballOn && b && Math.random() < 0.6) {
            // From the strip, near where the ball is, up to the ball.
            t0 = Math.max(0, Math.min(1, ballT + (Math.random() - 0.5) * 0.25 / s.L));
            c.a[0] = m.x0 + ax * t0; c.a[1] = y; c.a[2] = m.z0 + az * t0;
            c.b[0] = b.x; c.b[1] = b.y; c.b[2] = b.z;
            c.h = 0.04 + Math.random() * 0.05;
            if (Math.random() < 0.35) DW.burst(b.x, b.y, b.z, 0xbfe6ff, 3, 1.1);
        } else {
            // A hop along the strip itself.
            t0 = Math.random();
            var hop = (0.12 + Math.random() * 0.3) / s.L * (Math.random() < 0.5 ? -1 : 1);
            t1 = Math.max(0, Math.min(1, t0 + hop));
            if (Math.abs(t1 - t0) * s.L < 0.06) t1 = Math.max(0, Math.min(1, t0 - hop));
            c.a[0] = m.x0 + ax * t0; c.a[1] = y; c.a[2] = m.z0 + az * t0;
            c.b[0] = m.x0 + ax * t1; c.b[1] = y; c.b[2] = m.z0 + az * t1;
            c.h = 0.03 + Math.random() * 0.09;
        }
        c.max = c.life = 0.07 + Math.random() * 0.13;
        c.flick = 0;
        jagArc(s, c);
    }

    function drawArcs(s) {
        var pos = s.mesh.geometry.attributes.position.array, col = s.mesh.geometry.attributes.color.array;
        var cam = R.camera.position, ci, i, k, o;
        // Nothing crackling, nothing drawn: most of the time, on a strip in many parts.
        s.mesh.layers.mask = s.arcs.some(function (c) { return c.life > 0; }) ? 1 : 0;
        if (!s.mesh.layers.mask) return;
        var widths = [0.11, 0.032], tints = [[0.25, 0.55, 1.0], [0.85, 0.95, 1.0]];
        for (ci = 0; ci < s.arcs.length; ci++) {
            var c = s.arcs[ci];
            for (k = 0; k < 2; k++) {
                var base = ((ci * 2 + k) * MAG_PTS) * 2;
                if (c.life <= 0) {
                    for (i = 0; i < MAG_PTS * 2; i++) pos[(base + i) * 3 + 1] = -9999;
                    continue;
                }
                var f = (c.life / c.max) * (0.6 + Math.random() * 0.4), w = widths[k] / 2;
                for (i = 0; i < MAG_PTS; i++) {
                    var p = i * 3, i0 = Math.max(0, i - 1) * 3, i1 = Math.min(MAG_PTS - 1, i + 1) * 3;
                    var tx = c.pts[i1] - c.pts[i0], ty = c.pts[i1 + 1] - c.pts[i0 + 1], tz = c.pts[i1 + 2] - c.pts[i0 + 2];
                    var vx = cam.x - c.pts[p], vy = cam.y - c.pts[p + 1], vz = cam.z - c.pts[p + 2];
                    var sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx;
                    var sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
                    sx *= w / sl; sy *= w / sl; sz *= w / sl;
                    o = (base + i * 2) * 3;
                    pos[o] = c.pts[p] - sx; pos[o + 1] = c.pts[p + 1] - sy; pos[o + 2] = c.pts[p + 2] - sz;
                    pos[o + 3] = c.pts[p] + sx; pos[o + 4] = c.pts[p + 1] + sy; pos[o + 5] = c.pts[p + 2] + sz;
                    var tc = tints[k];
                    col[o] = col[o + 3] = tc[0] * f;
                    col[o + 1] = col[o + 4] = tc[1] * f;
                    col[o + 2] = col[o + 5] = tc[2] * f;
                }
            }
        }
        s.mesh.geometry.attributes.position.needsUpdate = true;
        s.mesh.geometry.attributes.color.needsUpdate = true;
    }

    function stepMagnets(dt) {
        if (!R.magnets || !R.magnets.length || !R.ball) return;
        var b = R.ball.position, i, j, s, m, ax, az, L2, t, d, on;
        for (i = 0; i < R.magnets.length; i++) {
            s = R.magnets[i]; m = s.m;
            ax = m.x1 - m.x0; az = m.z1 - m.z0; L2 = ax * ax + az * az;
            t = ((b.x - m.x0) * ax + (b.z - m.z0) * az) / L2;
            d = Math.abs((b.x - m.x0) * az - (b.z - m.z0) * ax) / Math.sqrt(L2);
            on = t >= 0 && t <= 1 && d < s.reach && b.y < s.y + 0.4;
            s.glow += ((on ? 1 : 0) - s.glow) * Math.min(1, dt * 8);
            s.ph += dt;
            s.wash.opacity = 0.22 + 0.33 * s.glow;
            s.core.opacity = 0.4 + 0.15 * Math.sin(s.ph * 3.1) + 0.45 * s.glow;
            // The crackle: one now and then, a storm with the ball in it.
            s.next -= dt;
            if (s.next <= 0) {
                spawnArc(s, t, on);
                s.next = on ? 0.03 + Math.random() * 0.08 : 0.15 + Math.random() * (Math.random() < 0.3 ? 0.1 : 1.0);
            }
            for (j = 0; j < s.arcs.length; j++) {
                var c = s.arcs[j];
                if (c.life <= 0) continue;
                c.life -= dt;
                c.flick += dt;
                if (c.flick > 0.035) { c.flick = 0; jagArc(s, c); }
            }
            drawArcs(s);
        }
    }

    R.boosted = function (pad) {
        for (var i = 0; i < (R.rollovers || []).length; i++) {
            var s = R.rollovers[i];
            if (s.pad !== pad) continue;
            s.t = 0;
            DW.burst(s.g.position.x, s.y + 0.1, s.g.position.z, s.col, 10, 2.6);
            return;
        }
    };

    var ROLL_T = 0.55;
    function stepRollovers(dt) {
        for (var i = 0; i < (R.rollovers || []).length; i++) {
            var s = R.rollovers[i], e;
            if (s.t < 0) continue;
            s.t += dt;
            if (s.t > ROLL_T) {
                s.t = -1;
                s.rim.emissiveIntensity = 0.25;
                s.star.color.copy(s.base);
                s.g.rotation.y = 0;
                continue;
            }
            e = Math.exp(-6 * s.t);
            s.rim.emissiveIntensity = 0.25 + 1.2 * e;
            s.star.color.copy(s.base).lerp(_white, 0.8 * e);
            s.g.rotation.y = 1.2 * (1 - e);
        }
    }

    /* ── the black hole ─────────────────────────────────────────────────

       Everything in the game that eats a ball is drawn with one shader
       (shaders.js, BLACKHOLE_*, v1.129.0): a pipe's mouth, the hole that
       opens in the sky over its exit, and a gravity well. The owner's
       brief was Cargo Lander's black hole, and the parts of it that matter
       are an event horizon that is properly black, a disc of light turning
       round it, rings feeding in, and the picture behind it bending — the
       last of which is postfx.js's (`lens`), fed from `stepBlackHoles`.

       Each is a quad of side two made the size it should be by the shader's
       own `size` uniform, so its mesh is never scaled, and the raycasts that
       pick camera seats never see one: they are effects, not things, and
       nothing on the course is solid unless it is in `walls`. Every material
       is in R.holeMats so the frame can wind their clocks together. */
    var BH_HOT = 0xffb25a, BH_COOL = 0x7d3cff;
    // How far round the mouth the disc spreads, in mouth radii. The rim of
    // the mouth itself — where the ball goes in — is the bright band.
    var MOUTH_REACH = 1.75;
    var PORTAL_R = 1.0;

    function blackHoleMaterial(o) {
        var mat = new THREE.ShaderMaterial({
            defines: o.facing ? { FACING: '' } : {},
            uniforms: {
                time: { value: 0 },
                size: { value: o.size },
                open: { value: o.open === undefined ? 1 : o.open },
                hor: { value: o.hor },
                ring: { value: o.ring },
                feed: { value: o.feed === undefined ? 1 : o.feed },
                shade: { value: o.shade === undefined ? 0.6 : o.shade },
                gulp: { value: 0 },
                spin: { value: o.spin || 1 },
                beam: { value: o.beam || 0 },
                rim: { value: o.rim || 0 },
                hot: { value: DW.lin(o.hot || BH_HOT).multiplyScalar(o.gain || 1) },
                cool: { value: DW.lin(o.cool || BH_COOL).multiplyScalar(o.gain || 1) }
            },
            vertexShader: SH.BLACKHOLE_VS,
            fragmentShader: SH.BLACKHOLE_FS,
            transparent: true,
            depthWrite: false,
            premultipliedAlpha: true,
            side: THREE.DoubleSide
        });
        R.holeMats.push(mat);
        return mat;
    }

    function blackHole(o) {
        var m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blackHoleMaterial(o));
        m.frustumCulled = false;
        m.raycast = function () {};
        m.renderOrder = o.order || 0;
        return m;
    }

    /* A pipe mouth: a black hole lying in the floor. The horizon is a little
       over half the mouth, the bright band is the mouth's own rim — where a
       ball rolling past is taken — and the disc and the rings feeding in
       spread three quarters of a radius beyond it, darkening the ground as
       they go, so the hole reads as the floor falling away into it rather
       than as a decal on top. It flares and spins up while it swallows
       (`gulp`, stepBlackHoles).

       It used to be a black disc, a throat, and a torus in the machine
       colour. The torus was there because a flat ring under the grass could
       only be seen from one side (see the note on MARK_LIFT); a lit disc
       lifted clear of the shells has no far side to lose.

       And with it, shut, the portal that will open in the sky over the exit
       while a ball is in the pipe — a black hole of its own, turned to face
       the camera, at the place the ride says (physics.js, "the wormhole"). */
    function addMouth(group, hole, w, theme) {
        var s = P.surfaceTop(hole, w.x, w.z);
        var y = s ? markY(s.pad, w.x, w.z) : MARK_LIFT;
        var disc = blackHole({ size: w.r * MOUTH_REACH, hor: 0.55 / MOUTH_REACH,
            ring: 0.92 / MOUTH_REACH, feed: 1.1, shade: 0.8, beam: 0.3 });
        disc.rotation.x = -Math.PI / 2;
        disc.position.set(w.x, y, w.z);
        // On a floor that falls into the hole (Caldera) the light lies on the dish.
        var q = disc.geometry.parameters;
        if (s && s.pad.bumps && s.pad.bumps.length && q && q.width) {
            disc.geometry = new THREE.PlaneGeometry(q.width, q.height, 28, 28);
            var at = disc.geometry.attributes.position, k, sx = disc.scale.x, sy = disc.scale.y;
            for (k = 0; k < at.count; k++) {
                at.setZ(k, P.padHeight(s.pad, w.x + at.getX(k) * sx, w.z - at.getY(k) * sy) - s.y + 0.05);
            }
        }
        group.add(disc);
        var portal = blackHole({ facing: true, size: w.size || PORTAL_R, hor: 0.3, ring: 0.44,
            feed: 1.2, shade: 0.2, beam: 0.35, gain: 2.2, open: 0, order: 2 });
        portal.visible = false;
        group.add(portal);
        R.mouths.push({ w: w, disc: disc, portal: portal, gulp: 0, open: 0, after: 9, at: null });
    }

    /* A fan (`pad.wind`, physics.js): the machine stands outside the floor and
       blows across it. A round shroud on a foot, five blades, and the air
       itself as pale streaks that cross the strip at its own speed. */
    var STREAKS = 16;
    function addFan(group, pad) {
        var w = pad.wind, way = w.x > 0 ? 1 : -1, r = Math.min(1.25, pad.d / 2 - 0.1), i, m;
        var x = way > 0 ? pad.x - 0.6 : pad.x + pad.w + 0.6, z = pad.z + pad.d / 2, y = pad.y + r + 0.45;
        var shell = new THREE.MeshLambertMaterial({ color: 0xffb52e }), dark = new THREE.MeshLambertMaterial({ color: 0x3a4256 }), pale = new THREE.MeshLambertMaterial({ color: 0xeef3fa, side: THREE.DoubleSide });
        var still = new THREE.Group(), blades = new THREE.Group();
        // Built facing +z, then turned to blow up the wind.
        [-0.24, 0.24].forEach(function (d) {
            m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.09, 14, 64), shell); m.position.z = d; m.castShadow = true; still.add(m);
        });
        m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.48, 64, 1, true), new THREE.MeshLambertMaterial({ color: 0xffb52e, side: THREE.DoubleSide }));
        m.rotation.x = Math.PI / 2; still.add(m);
        for (i = 0; i < 4; i++) {
            m = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2 * r, 8), dark); m.position.z = -0.24; m.rotation.z = i * Math.PI / 4; still.add(m);
        }
        m = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.3, 1.6, 20), dark); m.position.set(0, -r - 0.8, 0); still.add(m);
        DW.fuse(still);
        for (i = 0; i < 5; i++) {
            var arm = new THREE.Group();
            m = new THREE.Mesh(new THREE.CircleGeometry(r * 0.42, 28), pale);
            m.scale.set(0.55, 1, 1); m.position.y = r * 0.5; m.rotation.y = 0.55; m.castShadow = true;
            arm.add(m); arm.rotation.z = i * Math.PI * 2 / 5;
            blades.add(arm);
        }
        m = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 16), dark); blades.add(m);
        DW.fuse(blades);
        var own = new THREE.Group();
        own.add(still); own.add(blades);
        own.position.set(x, y, z);
        own.rotation.y = Math.atan2(w.x, w.z);
        blades.userData.moves = own.userData.moves = true;
        group.add(own);

        var geo = new THREE.BufferGeometry(), idx = [];
        geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(STREAKS * 12), 3));
        for (i = 0; i < STREAKS; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
        geo.setIndex(idx);
        m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xdfeefc, side: THREE.DoubleSide }));
        m.frustumCulled = false;
        m.userData.moves = true;
        group.add(m);
        R.fans.push({ pad: pad, blades: blades, geo: geo });
        stepFans({ time: 0 });
    }
    /* An open hatch: the holes in a wind tunnel's floor, each a dark shaft
       with a striped collar, so it is not taken for a mark on the floor. */
    function addHatches(group, hole) {
        hole.pads.forEach(function (p) {
            (p.voids || []).forEach(function (v) {
                var N = 24, k, m, dark = new THREE.MeshBasicMaterial({ color: 0x0b0f1a, side: THREE.DoubleSide }), mats = [markMat(0xffc21e, 1), markMat(0x20242e, 1)], y = markY(p, v.x + v.r + 0.1, v.z);
                m = new THREE.Mesh(new THREE.CylinderGeometry(v.r + 0.02, v.r + 0.02, 1.5, 48, 1, true), dark);
                m.position.set(v.x, p.y - 0.8, v.z); group.add(m);
                m = new THREE.Mesh(new THREE.CircleGeometry(v.r + 0.02, 48), dark);
                m.rotation.x = -Math.PI / 2; m.position.set(v.x, p.y - 1.5, v.z); group.add(m);
                mats.forEach(function (mat, c) {
                    var own = new THREE.Group();
                    for (k = c; k < N; k += 2) {
                        m = new THREE.Mesh(new THREE.RingGeometry(v.r + 0.03, v.r + 0.2, 4, 1, k / N * Math.PI * 2, Math.PI * 2 / N), mat);
                        m.rotation.x = -Math.PI / 2; m.position.set(v.x, y + 0.003, v.z); own.add(m);
                    }
                    DW.fuse(own);
                    group.add(own);
                });
            });
        });
    }
    function stepFans(world) {
        R.fans.forEach(function (f) {
            var p = f.pad, w = p.wind, a = f.geo.attributes.position.array, i, k = 0, u, x, y, z, l, h = 0.07, run = p.w / Math.abs(w.x);
            f.blades.rotation.z = world.time * 14;
            for (i = 0; i < STREAKS; i++) {
                u = world.time * w.v * 0.6 / run + i * 0.618;
                u -= Math.floor(u);
                // Longest in the middle of the crossing, nothing at either end.
                l = 0.55 * Math.sin(u * Math.PI);
                x = (w.x > 0 ? p.x : p.x + p.w) + w.x * u * run;
                z = p.z + ((i + 0.5) / STREAKS) * (p.d - 0.3) + 0.15 + w.z * (u - 0.5) * run * 0.25;
                y = p.y + 0.1 + 0.55 * ((i * 7) % STREAKS) / STREAKS + 0.05 * Math.sin(u * 9 + i);
                // A dart: a point at the tail, widest near the head.
                a[k++] = x - w.x * l; a[k++] = y; a[k++] = z - w.z * l;
                a[k++] = x + w.x * l * 0.55; a[k++] = y; a[k++] = z + w.z * l * 0.55 - h * Math.min(1, l * 4);
                a[k++] = x + w.x * l; a[k++] = y; a[k++] = z + w.z * l;
                a[k++] = x + w.x * l * 0.55; a[k++] = y; a[k++] = z + w.z * l * 0.55 + h * Math.min(1, l * 4);
            }
            f.geo.attributes.position.needsUpdate = true;
        });
    }

    /* Skee-Ball's rings (`hole.hoops`): a painted band along the top of a
       raised ring, laid on the ground wherever that is. */
    function addHoops(group, hole) {
        hole.hoops.forEach(function (h) {
            var N = 96, pos = [], idx = [], i, j, a, q, x, z, s, B = 4, w = 0.11;
            for (i = 0; i <= N; i++) {
                a = i / N * Math.PI * 2;
                for (j = 0; j <= B; j++) {
                    q = h.r - w + 2 * w * j / B; x = h.x + Math.cos(a) * q; z = h.z + Math.sin(a) * q;
                    s = P.surfaceTop(hole, x, z);
                    pos.push(x, (s ? markY(s.pad, x, z) : 0) + 0.004, z);
                    if (i < N && j < B) { q = i * (B + 1) + j; idx.push(q, q + 1, q + B + 1, q + 1, q + B + 2, q + B + 1); }
                }
            }
            var geo = new THREE.BufferGeometry(), mat = markMat(h.color, 1), m;
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setIndex(idx);
            geo.computeVertexNormals();
            mat.side = THREE.DoubleSide;
            m = new THREE.Mesh(geo, mat);
            m.renderOrder = 1;
            group.add(m);
        });
    }

    /* The roller coaster (`hole.coaster`, physics.js "the roller coaster"):
       two running rails, a guard either side at the ball's middle, a tie
       every third of a unit and trestles down out of sight. */
    function addCoaster(group, hole) {
        var q = hole.coaster, pts = q.pts, own = new THREE.Group(), i, j, p, m, e;
        var paint = new THREE.MeshLambertMaterial({ color: 0xe8483a }), pale = new THREE.MeshLambertMaterial({ color: 0xf4efe4 }), steel = new THREE.MeshLambertMaterial({ color: 0x8f9bb0 });
        function spot(p, side, up) {
            // The way across the track: up x along.
            var sx = p.uy * p.tz - p.uz * p.ty, sy = p.uz * p.tx - p.ux * p.tz, sz = p.ux * p.ty - p.uy * p.tx;
            return [p.x + sx * side + p.ux * up, p.y + sy * side + p.uy * up, p.z + sz * side + p.uz * up];
        }
        function rail(side, up, rad, mat) {
            var N = 8, pos = [], nor = [], idx = [], n = pts.length, c, a, l, x, y;
            for (i = 0; i < n; i++) {
                c = spot(pts[i], side, up);
                for (j = 0; j <= N; j++) {
                    a = j / N * Math.PI * 2; x = Math.cos(a); y = Math.sin(a);
                    l = spot(pts[i], side + rad * x, up + rad * y);
                    pos.push(l[0], l[1], l[2]);
                    nor.push((l[0] - c[0]) / rad, (l[1] - c[1]) / rad, (l[2] - c[2]) / rad);
                    if (i < n - 1 && j < N) { e = i * (N + 1) + j; idx.push(e, e + N + 1, e + 1, e + 1, e + N + 1, e + N + 2); }
                }
            }
            var geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
            geo.setIndex(idx);
            mat.side = THREE.DoubleSide;
            m = new THREE.Mesh(geo, mat);
            m.castShadow = true;
            own.add(m);
        }
        function rod(a, b, rad, mat) {
            var A = new THREE.Vector3(a[0], a[1], a[2]), B = new THREE.Vector3(b[0], b[1], b[2]), d = B.clone().sub(A);
            m = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, d.length(), 8), mat);
            m.position.copy(A).add(B).multiplyScalar(0.5);
            m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
            m.castShadow = true;
            own.add(m);
        }
        rail(-0.1, -0.035, 0.035, paint); rail(0.1, -0.035, 0.035, paint);
        rail(-0.27, 0.15, 0.028, paint); rail(0.27, 0.15, 0.028, paint);
        for (i = 3; i < pts.length - 2; i += 4) {
            p = pts[i];
            rod(spot(p, -0.27, -0.09), spot(p, 0.27, -0.09), 0.025, pale);
            rod(spot(p, -0.27, -0.09), spot(p, -0.27, 0.15), 0.018, pale);
            rod(spot(p, 0.27, -0.09), spot(p, 0.27, 0.15), 0.018, pale);
        }
        // Trestles, where the track is the right way up.
        for (i = 14; i < pts.length - 10; i += 17) {
            p = pts[i];
            if (p.uy < 0.75) continue;
            for (e = -1; e <= 1; e += 2) rod(spot(p, e * 0.2, -0.09), [p.x + (spot(p, e * 0.2, 0)[0] - p.x) * 3.2, -2.6, p.z + (spot(p, e * 0.2, 0)[2] - p.z) * 3.2], 0.045, steel);
        }
        DW.fuse(own);
        group.add(own);
    }

    /* The geyser (`hole.geyser`, physics.js "the geyser"): a plug of lava
       crust in the crater's floor whose seams open and glow as the eruption
       nears, scorched ground round it, a fountain of lava drops when it blows
       and smoke over it always. All of it is read off the world's clock, the
       one the physics throws by. */
    var DROPS = 130, SMOKES = 9, GEYSER_G = 13;
    function softDisc(stops) {
        var c = document.createElement('canvas'), g, k;
        c.width = c.height = 128;
        g = c.getContext('2d');
        k = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        stops.forEach(function (s) { k.addColorStop(s[0], s[1]); });
        g.fillStyle = k; g.fillRect(0, 0, 128, 128);
        var t = new THREE.CanvasTexture(c);
        t.encoding = THREE.sRGBEncoding;
        return t;
    }
    // A disc laid on the crater's floor, whatever its shape.
    function laid(hole, x, z, r, lift) {
        var RINGS = 12, SEG = 48, pos = [], uv = [], idx = [], i, j, a, q, s, o;
        for (i = 0; i <= RINGS; i++) for (j = 0; j <= SEG; j++) {
            a = j / SEG * Math.PI * 2; q = r * i / RINGS;
            s = P.surfaceTop(hole, x + Math.cos(a) * q, z + Math.sin(a) * q);
            pos.push(x + Math.cos(a) * q, (s ? s.y : 0) + (DW.SHELL_HEIGHT[s && s.pad.kind] || 0) + lift, z + Math.sin(a) * q);
            uv.push(0.5 + Math.cos(a) * i / RINGS / 2, 0.5 + Math.sin(a) * i / RINGS / 2);
            if (i && j) { o = i * (SEG + 1) + j; idx.push(o, o - 1, o - SEG - 2, o, o - SEG - 2, o - SEG - 1); }
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx); g.computeVertexNormals();
        return g;
    }
    function addGeyser(group, hole, theme, lavaMaterial) {
        var q = hole.geyser, i, m, y = P.surfaceTop(hole, q.cx, q.cz).y, G = { q: q, y: y, seeds: [], smoke: [] };
        // The plug, then the scorched ground over its edge: neither writes depth, so they go down in this order.
        G.plug = lavaMaterial(theme, { set: 1, sheet: true, flow: [0, 0] });
        m = new THREE.Mesh(laid(hole, q.cx, q.cz, 2.4, 0.004), G.plug);
        m.renderOrder = 1; m.userData.moves = true; group.add(m);
        m = new THREE.Mesh(laid(hole, q.cx, q.cz, 3.3, 0.006), new THREE.MeshBasicMaterial({
            map: softDisc([[0, 'rgba(24,17,18,0)'], [0.5, 'rgba(24,17,18,0)'], [0.7, 'rgba(24,17,18,1)'], [0.78, 'rgba(30,22,21,0.9)'], [1, 'rgba(40,30,28,0)']]),
            transparent: true, depthWrite: false }));
        m.renderOrder = 2; group.add(m);
        G.halo = new THREE.Mesh(laid(hole, q.cx, q.cz, 3.1, 0.008), new THREE.MeshBasicMaterial({
            map: softDisc([[0, 'rgba(255,170,70,0.6)'], [0.45, 'rgba(255,110,30,0.25)'], [1, 'rgba(255,70,10,0)']]),
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
        G.halo.renderOrder = 3; G.halo.userData.moves = true; group.add(G.halo);
        // The fountain.
        var rnd = function (k) { var s = Math.sin(k * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
        G.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), DROPS);
        G.drops.frustumCulled = false; G.drops.userData.moves = true;
        for (i = 0; i < DROPS; i++) {
            G.seeds.push({ a: rnd(i) * Math.PI * 2, out: 0.3 + 2 * Math.pow(rnd(i + 500), 1.6), up: 7 + 9.5 * rnd(i + 900), at: q.blow * rnd(i + 1300), s: 0.05 + 0.09 * rnd(i + 1700) });
            G.drops.setColorAt(i, new THREE.Color(0xffa030));
        }
        group.add(G.drops);
        var puff = softDisc([[0, 'rgba(255,255,255,0.75)'], [0.5, 'rgba(255,255,255,0.32)'], [1, 'rgba(255,255,255,0)']]);
        for (i = 0; i < SMOKES; i++) {
            m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: 0x6b5a60, transparent: true, depthWrite: false, opacity: 0 }));
            m.raycast = function () {};           // a sprite needs a camera to be asked
            m.userData.moves = true; group.add(m); G.smoke.push(m);
        }
        R.geyser = G;
        stepGeyser({ time: 0 });
    }
    var _gm = new THREE.Matrix4(), _gc = new THREE.Color(), GOLD = new THREE.Color(0xffa21a), EMBER = new THREE.Color(0xd8340a);
    function stepGeyser(world) {
        var G = R.geyser, q = G.q, t = world.time, i, s, u, y, k, m;
        var heat = P.geyserHeat(q, t), in0 = t - Math.floor(t / q.every) * q.every, since = in0 - (q.every - q.blow);
        if (since < 0) since += t > q.blow ? q.every : 99;     // since the last eruption began
        var hot = since < 1 ? 1 - since : 0;
        G.plug.uniforms.warn.value = Math.max(Math.pow(heat, 1.5), hot);
        G.plug.uniforms.set.value = since < q.blow + 0.25 ? 0 : 1;
        G.halo.material.opacity = Math.max(heat * heat * (0.6 + 0.12 * Math.sin(t * 21)), hot);
        for (i = 0; i < DROPS; i++) {
            s = G.seeds[i]; u = since - s.at;
            y = G.y + s.up * u - GEYSER_G / 2 * u * u;
            k = u > 0 && y > G.y - 1.6 ? s.s * Math.min(1, u * 8) : 0;
            _gm.makeScale(k, k * 1.25, k);
            _gm.setPosition(q.cx + Math.cos(s.a) * s.out * u, y, q.cz + Math.sin(s.a) * s.out * u);
            G.drops.setMatrixAt(i, _gm);
            G.drops.setColorAt(i, _gc.copy(GOLD).lerp(EMBER, Math.min(1, Math.max(0, u) / 1.3)));
        }
        G.drops.instanceMatrix.needsUpdate = true;
        G.drops.instanceColor.needsUpdate = true;
        G.drops.visible = since < 3;
        for (i = 0; i < SMOKES; i++) {
            m = G.smoke[i];
            u = t * 0.22 + i / SMOKES; u -= Math.floor(u);
            m.position.set(q.cx + Math.sin(i * 2.4) * 0.5 + u * 0.8, G.y + 0.3 + u * 4.2, q.cz + 0.5 + Math.cos(i * 1.7) * 0.4);
            k = 0.7 + u * 2.2; m.scale.set(k, k, 1);
            m.material.opacity = 0.2 * Math.sin(u * Math.PI);
        }
    }
    /* The Lighthouse (physics.js, "a high striker"). The tower is open down
       the front, from the door to the lantern room, so the ball is seen all
       the way up and back; the gold band beside the slot is the heights that
       win. The slide goes round it on the same path the ball does. The lamp's
       two beams turn once it is lit. */
    function addStriker(group, hole) {
        var q = hole.striker, H = q.high, x = q.tx, z = q.tz, i, j, m, own = new THREE.Group(), GAP = 0.44, TAPER = 0.2, HEAD = 1.35, y0 = -0.1;
        var white = new THREE.MeshLambertMaterial({ color: 0xf4efe2, side: THREE.DoubleSide }), red = new THREE.MeshLambertMaterial({ color: 0xc73a2c, side: THREE.DoubleSide });
        var inside = new THREE.MeshLambertMaterial({ color: 0x3c5a78, emissive: 0x16222e, side: THREE.DoubleSide }), gold = new THREE.MeshLambertMaterial({ color: 0xffc83a, emissive: 0x6a4a08 });
        var iron = new THREE.MeshPhongMaterial({ color: 0x2f3a46, specular: 0x333b44, shininess: 14 });
        function add(geo, mat, X, Y, Z, to) { m = new THREE.Mesh(geo, mat); m.position.set(X, Y, Z); m.castShadow = m.receiveShadow = true; (to || own).add(m); return m; }
        function rad(y) { return q.r + 0.1 - TAPER * y / H; }
        // Six bands of paint, each a shell with the slot left out of the front.
        for (i = 0; i < 6; i++) {
            var a = i * H / 6, b = (i + 1) * H / 6;
            add(new THREE.CylinderGeometry(rad(b), rad(a), b - a, 60, 1, true, Math.PI + GAP, 2 * Math.PI - 2 * GAP), i % 2 ? white : red, x, y0 + (a + b) / 2, z);
        }
        // The shaft behind the slot, its cheeks, and a frame round it.
        add(new THREE.PlaneGeometry(1.3, H), inside, x, y0 + H / 2, z - 0.42).rotation.y = Math.PI;
        [-1, 1].forEach(function (s) {
            var p0 = rad(0), sx = Math.sin(GAP) * p0, sz = Math.cos(GAP) * p0, tilt = Math.atan2(TAPER * Math.cos(GAP), H);
            add(new THREE.BoxGeometry(0.05, H, 0.75), inside, x + s * (sx - 0.02), y0 + H / 2, z - 0.72);
            m = add(new THREE.CylinderGeometry(0.065, 0.065, H, 12), white, x + s * (sx - 0.04), y0 + H / 2, z - sz + TAPER / 2 * Math.cos(GAP)); m.rotation.x = tilt;
        });
        // The scale: a rung for every tenth, and the gold one at the top.
        for (i = 1; i < 10; i++) if (i / 10 < q.lo - 0.05) add(new THREE.BoxGeometry(i % 5 ? 0.34 : 0.62, 0.04, 0.02), white, x, y0 + H * i / 10, z - 0.44).castShadow = false;
        add(new THREE.BoxGeometry(1.04, H * (1 - q.lo), 0.03), gold, x, y0 + H * (1 + q.lo) / 2, z - 0.45).castShadow = false;
        // The gallery, the lantern room and its roof.
        var top = y0 + H, g = new THREE.Shape(); g.absarc(0, 0, 1.5, 0, Math.PI * 2);
        var hatch = new THREE.Path(); hatch.absarc(0, -(z - (q.z + q.in)), 0.3, 0, Math.PI * 2, true); g.holes.push(hatch);
        m = add(new THREE.ExtrudeGeometry(g, { depth: 0.12, bevelEnabled: false, curveSegments: 48 }), iron, x, top, z); m.rotation.x = Math.PI / 2; m.position.y = top + 0.12;
        [0.34, 0.6].forEach(function (y) { add(new THREE.TorusGeometry(1.44, 0.025, 8, 64), iron, x, top + y, z).rotation.x = Math.PI / 2; });
        for (i = 0; i < 16; i++) add(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 8), iron, x + Math.cos((i + 0.5) * Math.PI / 8) * 1.44, top + 0.35, z + Math.sin((i + 0.5) * Math.PI / 8) * 1.44);
        for (i = 0; i < 8; i++) add(new THREE.CylinderGeometry(0.035, 0.035, HEAD, 8), white, x + Math.cos((i + 0.5) * Math.PI / 4) * 0.92, top + 0.12 + HEAD / 2, z + Math.sin((i + 0.5) * Math.PI / 4) * 0.92);
        add(new THREE.LatheGeometry([[1.12, 0], [1.1, 0.08], [0.86, 0.36], [0.5, 0.66], [0.16, 0.86], [0.1, 0.98], [0, 1.0]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 56), red, x, top + 0.12 + HEAD, z);
        add(new THREE.SphereGeometry(0.13, 18, 14), gold, x, top + HEAD + 1.2, z);
        // The slide: a trough swept along the ball's own path.
        var pts = q.path.pts, n = pts.length, N = 14, rr = 0.36, pos = [], idx = [], rows = 0, p, e, k, lip = [[], []];
        for (i = 0; i < n; i += 2, rows++) {
            p = pts[i]; e = [p.uy * p.tz - p.uz * p.ty, p.uz * p.tx - p.ux * p.tz, p.ux * p.ty - p.uy * p.tx];
            for (j = 0; j <= N; j++) {
                a = -Math.PI * (0.08 + 0.84 * j / N);
                var cx = Math.cos(a) * rr, cy = Math.sin(a) * rr + rr - 0.03;
                pos.push(p.x + e[0] * cx + p.ux * cy, p.y + e[1] * cx + p.uy * cy, p.z + e[2] * cx + p.uz * cy);
                if (rows && j) { k = rows * (N + 1) + j; idx.push(k, k - 1, k - N - 2, k, k - N - 2, k - N - 1); }
                if (j === 0 || j === N) lip[j ? 1 : 0].push(new THREE.Vector3(pos[pos.length - 3], pos[pos.length - 2], pos[pos.length - 1]));
            }
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
        add(geo, new THREE.MeshLambertMaterial({ color: 0xf0b83c, side: THREE.DoubleSide }), 0, 0, 0);
        lip.forEach(function (l) { add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(l), 220, 0.045, 8), red, 0, 0, 0); });
        // Brackets from the tower to the slide.
        for (i = Math.round(n * 0.06); i < n * 0.8; i += Math.round(n / 14)) {
            p = pts[i]; a = Math.atan2(p.z - z, p.x - x);
            if (Math.abs(Math.sin(a) + 1) < 0.12) continue;            // not across the slot
            m = add(new THREE.CylinderGeometry(0.035, 0.035, 0.75, 8), iron, x + Math.cos(a) * 1.5, p.y - 0.08, z + Math.sin(a) * 1.5);
            m.rotation.set(0, -a, Math.PI / 2, 'YXZ');
        }
        DW.fuse(own);
        group.add(own);
        // The lamp and its beams.
        var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.34, 26, 18), new THREE.MeshBasicMaterial({ color: 0x8a8f86 }));
        lamp.position.set(x, top + 0.12 + HEAD * 0.55, z); lamp.userData.moves = true; group.add(lamp);
        var c = document.createElement('canvas'), gg = c.getContext('2d'), f;
        c.width = 4; c.height = 128; f = gg.createLinearGradient(0, 0, 0, 128);
        f.addColorStop(0, 'rgba(255,226,140,0)'); f.addColorStop(0.55, 'rgba(255,222,130,0.4)'); f.addColorStop(1, 'rgba(255,232,160,0.95)');
        gg.fillStyle = f; gg.fillRect(0, 0, 4, 128);
        var beams = new THREE.Group(), glow = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0 });
        [-1, 1].forEach(function (s) {
            m = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 0.3, 11, 40, 1, true), glow);
            m.rotation.z = -s * Math.PI / 2; m.position.x = s * 5.7; m.scale.z = 0.8; m.renderOrder = 4; m.userData.moves = true; beams.add(m);
        });
        beams.position.copy(lamp.position); beams.userData.moves = true; group.add(beams);
        R.striker = { q: q, lamp: lamp, beams: beams, glow: glow };
        stepStriker({ time: 0, litAt: null });
    }
    var LAMP_COLD = new THREE.Color(0x8a8f86), LAMP_HOT = new THREE.Color(0xfff3c0);
    function stepStriker(world) {
        var G = R.striker, on = world.litAt === null || world.litAt === undefined ? 0 : Math.min(1, Math.max(0, (world.time - world.litAt) * 4));
        G.lamp.material.color.copy(LAMP_COLD).lerp(LAMP_HOT, on);
        G.lamp.scale.setScalar(1 + 0.18 * on);
        G.beams.visible = on > 0;
        G.glow.opacity = 0.42 * on;
        G.beams.rotation.y = world.time * 1.7;
    }

    /* The Half-Pipe's dressing (`hole.skate`): steel along the lips the ball
       goes over, a half moon painted on the planks, and a board on the lawn. */
    function addSkate(group, hole) {
        var S = hole.skate, m, c = document.createElement('canvas'), g = c.getContext('2d'), i, a, k;
        var steel = new THREE.MeshPhongMaterial({ color: 0xaab4bd, specular: 0x3c444c, shininess: 18 });
        S.lips.forEach(function (l) {
            m = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, l[2] - l[1], 18), steel);
            m.rotation.x = Math.PI / 2; m.position.set(l[0], S.y + 0.02, (l[1] + l[2]) / 2);
            m.castShadow = m.receiveShadow = true; group.add(m);
        });
        c.width = c.height = 512;
        g.fillStyle = '#23335c'; g.beginPath(); g.arc(256, 256, 250, 0, 7); g.fill();
        g.strokeStyle = '#f2c14e'; g.lineWidth = 12; g.beginPath(); g.arc(256, 256, 232, 0, 7); g.stroke();
        g.fillStyle = '#f7dc8c'; g.beginPath(); g.arc(256, 256, 150, 0, 7); g.fill();
        g.fillStyle = '#23335c'; g.beginPath(); g.arc(318, 226, 132, 0, 7); g.fill();
        [[340, 180, 26], [390, 270, 17], [300, 290, 14], [330, 370, 12]].forEach(function (p) {
            g.fillStyle = '#f7dc8c'; g.beginPath();
            for (i = 0; i < 10; i++) { a = i * Math.PI / 5 - Math.PI / 2; k = i % 2 ? p[2] * 0.42 : p[2]; g.lineTo(p[0] + Math.cos(a) * k, p[1] + Math.sin(a) * k); }
            g.closePath(); g.fill();
        });
        var tex = new THREE.CanvasTexture(c); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 8;
        m = new THREE.Mesh(laid(hole, S.moon.x, S.moon.z, S.moon.r, 0.014), new THREE.MeshLambertMaterial({ map: tex, transparent: true, opacity: 0.92, depthWrite: false }));
        m.receiveShadow = true; m.renderOrder = 1; group.add(m);
        // The skateboard: a deck turned up at both ends, on four wheels.
        var b = new THREE.Group(), pos = [], idx = [], u, v, w, y, o, N = 28, n = 8, geo = new THREE.BufferGeometry();
        for (i = 0; i <= N; i++) for (k = 0; k <= n; k++) {
            u = i / N * 2 - 1; v = k / n * 2 - 1;
            w = 0.27 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u), 7)));
            y = 0.24 + 0.3 * Math.pow(Math.max(0, Math.abs(u) - 0.66), 1.4) + 0.03 * v * v;
            pos.push(v * w, y, u * 1.05);
            if (i && k) { o = i * (n + 1) + k; idx.push(o, o - 1, o - n - 2, o, o - n - 2, o - n - 1); }
        }
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
        m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xc9452f, side: THREE.DoubleSide })); m.castShadow = true; b.add(m);
        var rubber = new THREE.MeshLambertMaterial({ color: 0xf0e2b6 });
        [-0.62, 0.62].forEach(function (z) {
            m = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.09), steel); m.position.set(0, 0.17, z); b.add(m);
            [-0.19, 0.19].forEach(function (x) { m = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.1, 20), rubber); m.rotation.z = Math.PI / 2; m.position.set(x, 0.095, z); m.castShadow = true; b.add(m); });
        });
        DW.fuse(b);
        b.position.set(S.board.x, R.groundAt ? R.groundAt(S.board.x, S.board.z) : -0.9, S.board.z); b.rotation.y = S.board.yaw;
        group.add(b);
    }

    /* ── Fire! (physics.js, "a ship's cannon") ───────────────────────────────
       The cannon on the dock and the ship it is aimed at. The hull is one
       skin over ribs: `half` is how far out it is at each place along it, so
       the deck the ball lands on lies in the wide middle of it with the bow
       and the stern running out to either side. A ring of light goes over the
       deck where a ball fired now would come down, and with a ball loaded a
       row of dots shows the way there. */
    var SHOT_DOTS = 13, PUFFS = 9;
    function planks(w, h, rows, base, seam, paint) {
        var c = document.createElement('canvas'), g, i, j, v;
        c.width = w; c.height = h; g = c.getContext('2d');
        for (i = 0; i < rows; i++) {
            v = 0.9 + 0.2 * (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) / 2;
            g.fillStyle = 'rgb(' + base.map(function (k) { return Math.min(255, Math.round(k * v)); }).join() + ')';
            g.fillRect(0, i * h / rows, w, h / rows);
            g.fillStyle = seam;
            g.fillRect(0, i * h / rows, w, 2);
            for (j = 0; j < 3; j++) g.fillRect(((i * 0.37 + j / 3) % 1) * w, i * h / rows, 2, h / rows);
        }
        if (paint) paint(g, w, h);
        var t = new THREE.CanvasTexture(c);
        t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
        return t;
    }
    function addCannon(group, hole) {
        var q = hole.cannon, sh = q.ship, i, j, k, m, u, a, b;
        var ship = new THREE.Group(), y0 = -0.8, x0 = sh.x - 3.6, x1 = sh.x + sh.w + 4.4, zc = sh.z + 4.4;
        var side = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, map: planks(1024, 256, 9, [126, 74, 42], 'rgba(40,20,10,0.55)', function (g, w, h) {
            g.fillStyle = '#d8a63c'; g.fillRect(0, h * 0.08, w, 9);
            g.fillStyle = '#8f2a24'; g.fillRect(0, h * 0.12, w, 26);
            g.fillStyle = '#d8a63c'; g.fillRect(0, h * 0.24, w, 7);
            for (i = 3; i < 11; i++) {
                g.fillStyle = '#d8a63c'; g.fillRect(w * i / 14 - 21, h * 0.4, 42, 42);
                g.fillStyle = '#1a1210'; g.fillRect(w * i / 14 - 15, h * 0.4 + 6, 30, 30);
            }
        }) });
        var deck = new THREE.MeshLambertMaterial({ map: planks(256, 256, 12, [186, 138, 88], 'rgba(70,40,20,0.45)'), side: THREE.DoubleSide });
        var spar = new THREE.MeshLambertMaterial({ color: 0x6d4526 }), iron = new THREE.MeshPhongMaterial({ color: 0x30343b, specular: 0x3a4048, shininess: 14 });
        var brass = new THREE.MeshLambertMaterial({ color: 0xd8a63c }), dark = new THREE.MeshBasicMaterial({ color: 0x0c0a0a });
        function half(u) { return 4.75 * Math.min(1, 0.68 + 0.32 * Math.sin(Math.min(1, u / 0.2) * Math.PI / 2)) * (u > 0.68 ? Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.68) / 0.32, 2.2))) : 1); }
        function top(u) { return sh.y - 0.12 + 1.5 * Math.pow(Math.max(0, 0.2 - u) / 0.2, 1.4) + 1.5 * Math.pow(Math.max(0, u - 0.74) / 0.26, 1.7); }
        function mesh(geo, mat, x, y, z, to) { m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = m.receiveShadow = true; (to || ship).add(m); return m; }
        function skin(rows, cols, at, mat) {
            var pos = [], uv = [], idx = [], g = new THREE.BufferGeometry(), p, o;
            for (i = 0; i <= cols; i++) for (j = 0; j <= rows; j++) {
                p = at(i / cols, j / rows); pos.push(p[0], p[1], p[2]); uv.push(p[3], p[4]);
                if (i && j) { o = i * (rows + 1) + j; idx.push(o, o - 1, o - rows - 2, o, o - rows - 2, o - rows - 1); }
            }
            g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
            g.setIndex(idx); g.computeVertexNormals();
            return mesh(g, mat);
        }
        function along(u) { return x0 + (x1 - x0) * u; }
        [-1, 1].forEach(function (s) {
            // From the water up, flaring; the bow leans out over it.
            skin(10, 72, function (u, v) { var f = 0.8 + 0.2 * Math.sqrt(v); return [along(u) + (u > 0.8 ? (v - 1) * (u - 0.8) * 7 : 0), y0 + (top(u) - y0) * v, zc + s * half(u) * f, u, v]; }, side);
            // The rail along the top of it.
            var line = [];
            for (k = 0; k <= 40; k++) { u = k / 40; line.push(new THREE.Vector3(along(u), top(u), zc + s * half(u))); }
            mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(line), 90, 0.09, 10), brass);
        });
        // The stern's flat end, and the deck from side to side.
        skin(4, 8, function (u, v) { var f = 0.8 + 0.2 * Math.sqrt(v); return [x0, y0 + (top(0) - y0) * v, zc + (u * 2 - 1) * half(0) * f, u * 0.2, v]; }, side);
        // (Under the green it drops out of the way: the cup goes down through it.)
        skin(30, 72, function (u, v) {
            var x = along(u), z = zc + (v * 2 - 1) * half(u), under = x > sh.x + 0.5 && x < sh.x + sh.w - 0.5 && z > sh.z + 0.5 && z < sh.z + sh.d - 0.5;
            return [x, under ? y0 : top(u) - 0.42, z, u * 9, v * 5];
        }, deck);
        // Bowsprit, masts, yards and sails, all behind the green.
        m = mesh(new THREE.CylinderGeometry(0.07, 0.15, 4.2, 14), spar, x1 + 1.2, top(1) + 0.45, zc); m.rotation.z = -1.15;
        var cloth = new THREE.MeshLambertMaterial({ color: 0xf3e6c8, side: THREE.DoubleSide }), red = new THREE.MeshLambertMaterial({ color: 0xb8392f, side: THREE.DoubleSide });
        function sail(x, y, z, w, h, mat) {
            // Bellied away from the tee, its foot drawn in a little.
            var N = 5, w0;
            for (k = 0; k < N; k++) (function (k) {
                skin(12, 6, function (u, v) {
                    w0 = (k + u) / N * 2 - 1;
                    return [x + w0 * w / 2 * (1 - 0.1 * v), y - h * v, z + 0.9 * Math.sin(v * Math.PI * 0.85) * (1 - 0.55 * w0 * w0), 0, 0];
                }, k % 2 ? mat : cloth).receiveShadow = false;
            })(k);
            m = mesh(new THREE.CylinderGeometry(0.07, 0.07, w + 0.7, 12), spar, x, y + 0.05, z); m.rotation.z = Math.PI / 2;
        }
        [[sh.x + 1.5, 8.6, 5], [sh.x + sh.w - 1.4, 7.4, 4.3]].forEach(function (t) {
            mesh(new THREE.CylinderGeometry(0.1, 0.19, t[1], 18), spar, t[0], sh.y + t[1] / 2 - 0.2, zc + 2.6);
            sail(t[0], sh.y + t[1] * 0.62, zc + 2.4, t[2], t[1] * 0.38, red);
            sail(t[0], sh.y + t[1] * 0.93, zc + 2.4, t[2] * 0.72, t[1] * 0.25, red);
            mesh(new THREE.SphereGeometry(0.15, 16, 12), brass, t[0], sh.y + t[1] - 0.18, zc + 2.6);
        });
        // The black flag at the taller mast, with its skull.
        var c = document.createElement('canvas'), g = c.getContext('2d');
        c.width = 192; c.height = 128;
        g.fillStyle = '#17161b'; g.fillRect(0, 0, 192, 128);
        g.strokeStyle = g.fillStyle = '#f2ead8'; g.lineWidth = 11; g.lineCap = 'round';
        g.beginPath(); g.moveTo(52, 100); g.lineTo(140, 66); g.moveTo(52, 66); g.lineTo(140, 100); g.stroke();
        g.beginPath(); g.arc(96, 52, 29, 0, 7); g.fill(); g.fillRect(80, 66, 32, 24);
        g.fillStyle = '#17161b'; g.beginPath(); g.arc(85, 52, 8, 0, 7); g.arc(107, 52, 8, 0, 7); g.fill();
        var jolly = new THREE.CanvasTexture(c); jolly.encoding = THREE.sRGBEncoding;
        skin(4, 16, function (u, v) { return [sh.x + 1.5 - u * 1.9, sh.y + 9.5 - v * 1.2, zc + 2.6 + 0.16 * Math.sin(u * 7) * u, u, 1 - v]; }, new THREE.MeshLambertMaterial({ map: jolly, side: THREE.DoubleSide }));
        mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.8, 10), spar, sh.x + 1.5, sh.y + 9, zc + 2.6);
        DW.fuse(ship);
        group.add(ship);

        // The cannon: a turning carriage, and the barrel up on it. Its breech is open, and the ball rolls in under it.
        var gun = new THREE.Group(), body = new THREE.Group(), tube = new THREE.Group(), L = q.len + 0.12;
        function gunMesh(geo, mat, x, y, z, to) { mesh(geo, mat, x, y, z, to).userData.moves = true; return m; }
        [-1, 1].forEach(function (s) {
            gunMesh(new THREE.BoxGeometry(0.14, 0.5, 1.1), spar, s * 0.45, q.y - 0.28, 0.02, body);
            [-0.36, 0.42].forEach(function (z) { gunMesh(new THREE.CylinderGeometry(0.21, 0.21, 0.13, 26), spar, s * 0.6, 0.23, z, body).rotation.z = Math.PI / 2; gunMesh(new THREE.CylinderGeometry(0.07, 0.07, 0.17, 16), brass, s * 0.6, 0.23, z, body).rotation.z = Math.PI / 2; });
        });
        gunMesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 16), iron, 0, q.y - 0.02, 0, body).rotation.z = Math.PI / 2;
        var prof = [[0, -0.62], [0.1, -0.61], [0.13, -0.52], [0.09, -0.45], [0.3, -0.4], [0.42, -0.24], [0.43, -0.02], [0.46, 0.02], [0.46, 0.1], [0.41, 0.14], [0.33, L - 0.36], [0.36, L - 0.32], [0.4, L - 0.1], [0.37, L], [0.24, L], [0.22, L - 0.5]];
        gunMesh(new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 44), iron, 0, 0, 0, tube);
        [0.06, L * 0.55].forEach(function (y, n) { gunMesh(new THREE.TorusGeometry(n ? 0.375 : 0.465, 0.03, 10, 44), brass, 0, y, 0, tube).rotation.x = Math.PI / 2; });
        gunMesh(new THREE.CircleGeometry(0.235, 30), dark, 0, L - 0.2, 0, tube).rotation.x = -Math.PI / 2;
        tube.rotation.x = Math.PI / 2 - q.up;
        tube.position.y = q.y;
        gun.add(body); gun.add(tube);
        gun.position.set(q.x, DW.SHELL_HEIGHT[hole.pads[0].kind] || 0, q.z);
        gun.userData.moves = body.userData.moves = tube.userData.moves = true;
        group.add(gun);

        // Where it would come down, and the way there.
        var ring = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, color: 0xffd34a,
            map: softDisc([[0, 'rgba(255,255,255,0.95)'], [0.16, 'rgba(255,255,255,0.9)'], [0.22, 'rgba(255,255,255,0.12)'], [0.6, 'rgba(255,255,255,0.2)'], [0.7, 'rgba(255,255,255,1)'], [0.86, 'rgba(255,255,255,1)'], [0.96, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0)']]) }));
        ring.renderOrder = 3; ring.userData.moves = true; group.add(ring);
        var dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffc93a }), SHOT_DOTS);
        dots.frustumCulled = false; dots.userData.moves = true; group.add(dots);
        var puff = softDisc([[0, 'rgba(255,255,255,0.85)'], [0.55, 'rgba(255,255,255,0.4)'], [1, 'rgba(255,255,255,0)']]), smoke = [];
        for (i = 0; i < PUFFS; i++) {
            m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: 0xe8e4e0, transparent: true, depthWrite: false, opacity: 0 }));
            m.raycast = function () {};
            m.userData.moves = true; group.add(m); smoke.push(m);
        }
        R.cannon = { q: q, hole: hole, gun: gun, tube: tube, ring: ring, dots: dots, smoke: smoke, y: (DW.SHELL_HEIGHT[hole.pads[1].kind] || 0) + 0.015 };
        stepCannon({ time: 0, hole: hole });
    }
    var _cs = {}, _cm = new THREE.Matrix4();
    function stepCannon(world) {
        var G = R.cannon, q = G.q, t = world.time, sh = q.ship, i, k, a = P.cannonYaw(q, t), on = !!world.aboard;
        var since = world.flipAt === null || world.flipAt === undefined || on ? 9 : t - world.flipAt;
        G.gun.rotation.y = a;
        // It kicks back and rolls up again.
        k = since < 0.06 ? since / 0.06 : Math.exp(-(since - 0.06) * 4);
        G.tube.position.z = -0.28 * k * Math.cos(q.up);
        G.tube.position.y = q.y - 0.1 * k;
        P.cannonShot(G.hole, t, 1, _cs);
        var over = _cs.x > sh.x && _cs.x < sh.x + sh.w && _cs.z > sh.z && _cs.z < sh.z + sh.d;
        G.ring.position.set(_cs.x, over ? sh.y + G.y : -0.6, _cs.z);       // past the deck it lies on the sea
        G.ring.visible = since > 1.5;
        G.ring.material.opacity = (on ? 0.95 : 0.55) * (over ? 1 : 0.5);
        G.dots.visible = on;
        if (on) {
            for (i = 0; i < SHOT_DOTS; i++) { P.cannonShot(G.hole, t, (i + (t * 1.6) % 1) / SHOT_DOTS, _cs); G.dots.setMatrixAt(i, _cm.makeTranslation(_cs.x, _cs.y, _cs.z)); }
            G.dots.instanceMatrix.needsUpdate = true;
        }
        if (since < 2.2) P.cannonShot(G.hole, world.flipAt, 0, _cs);
        for (i = 0; i < PUFFS; i++) {
            k = since / (1.1 + 0.12 * i);
            G.smoke[i].visible = k < 1;
            if (k >= 1) continue;
            var out = (0.25 + 0.16 * i) * (1 - Math.exp(-since * 5)), h = P.cannonYaw(q, world.flipAt);
            G.smoke[i].position.set(_cs.x + Math.sin(h) * out * 0.6 + Math.sin(i * 2.4) * out * 0.35, _cs.y + out * 0.8 + since * 0.35, _cs.z + Math.cos(h) * out * 0.6 + Math.cos(i * 2.4) * out * 0.3);
            G.smoke[i].scale.setScalar(0.5 + 1.3 * Math.sqrt(k));
            G.smoke[i].material.opacity = 0.8 * (1 - k) * (1 - k);
        }
    }

    /* The flying saucer (`hole.saucer`, physics.js "a flying saucer"): a hull
       turned on a lathe, lamps round its edge, a pilot under a dome, a beam
       under it, and on the deck the circle that is a map of the green, with a
       small flag of light where the pin is. */
    var SAUCER_LAMPS = 14;
    function addSaucer(group, hole) {
        var q = hole.saucer, ship = new THREE.Group(), hull = new THREE.Group(), k, i, m, a, y = DW.SHELL_HEIGHT[hole.pads[0].kind] || 0;
        var metal = new THREE.MeshPhongMaterial({ color: 0xb9c6d8, specular: 0x4a5666, shininess: 22, side: THREE.DoubleSide });
        var dark = new THREE.MeshPhongMaterial({ color: 0x39445c, specular: 0x222a38, shininess: 14, side: THREE.DoubleSide });
        var alien = new THREE.MeshLambertMaterial({ color: 0x7fdc5a }), black = new THREE.MeshBasicMaterial({ color: 0x0b1018 });
        function lathe(pts, mat) {
            var path = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], 0); })).getPoints(40);
            m = new THREE.Mesh(new THREE.LatheGeometry(path.map(function (p) { return new THREE.Vector2(Math.max(0, p.x), p.y); }), 64), mat);
            m.castShadow = true; hull.add(m);
        }
        lathe([[0.75, 0.62], [1.05, 0.5], [1.7, 0.27], [2.12, 0.08], [2.2, 0]], metal);
        lathe([[2.2, 0], [2.08, -0.1], [1.6, -0.26], [1.15, -0.42], [0.85, -0.44]], dark);
        m = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.07, 14, 48), dark); m.rotation.x = Math.PI / 2; m.position.y = 0.62; hull.add(m);
        // The pilot: a round head, two big eyes, two feelers.
        function ball(mat, x, py, z, sx, sy, sz) { m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), mat); m.scale.set(sx, sy, sz); m.position.set(x, py, z); hull.add(m); }
        ball(alien, 0, 0.92, 0, 0.3, 0.27, 0.27); ball(alien, 0, 0.6, 0, 0.24, 0.24, 0.2);
        [-1, 1].forEach(function (s) {
            ball(black, s * 0.13, 0.94, -0.21, 0.085, 0.12, 0.07);
            ball(alien, s * 0.17, 1.27, 0, 0.05, 0.05, 0.05);
            m = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.18, 8), alien); m.position.set(s * 0.155, 1.18, 0); m.rotation.z = -s * 0.2; hull.add(m);
        });
        DW.fuse(hull);
        ship.add(hull);
        m = new THREE.Mesh(new THREE.SphereGeometry(0.76, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2),
            new THREE.MeshPhongMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.24, depthWrite: false, specular: 0xffffff, shininess: 60 }));
        m.position.y = 0.62; ship.add(m);
        m = new THREE.Mesh(new THREE.CircleGeometry(0.86, 40), new THREE.MeshBasicMaterial({ color: 0xc8fff4 })); m.rotation.x = Math.PI / 2; m.position.y = -0.43; ship.add(m);
        var lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }), SAUCER_LAMPS), mat4 = new THREE.Matrix4();
        for (i = 0; i < SAUCER_LAMPS; i++) {
            a = i / SAUCER_LAMPS * Math.PI * 2;
            mat4.makeTranslation(Math.cos(a) * 1.78, 0.25, Math.sin(a) * 1.78); lamps.setMatrixAt(i, mat4); lamps.setColorAt(i, new THREE.Color(0xffc83a));
        }
        ship.add(lamps);
        ship.userData.moves = true;
        ship.traverse(function (o) { o.userData.moves = true; });
        group.add(ship);

        // The beam: an open cone, brightest at the top.
        var c = document.createElement('canvas'), g = c.getContext('2d');
        c.width = 4; c.height = 128;
        k = g.createLinearGradient(0, 0, 0, 128);
        k.addColorStop(0, 'rgba(190,255,240,0.95)'); k.addColorStop(0.5, 'rgba(120,240,225,0.5)'); k.addColorStop(1, 'rgba(90,220,215,0.16)');
        g.fillStyle = k; g.fillRect(0, 0, 4, 128);
        var beam = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1, 1, 56, 1, true), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c),
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: 0.3 }));
        beam.renderOrder = 4; beam.userData.moves = true; group.add(beam);

        // The map: the green in small, its rings, and the pin's mark.
        c = document.createElement('canvas'); c.width = c.height = 512; g = c.getContext('2d');
        var S = 256 / q.r, mk = P.saucerMark(hole), mx = 256 + (mk.x - q.x) * S, mz = 256 + (mk.z - q.z) * S;
        g.fillStyle = 'rgba(10,40,52,0.86)'; g.beginPath(); g.arc(256, 256, 250, 0, 7); g.fill();
        g.strokeStyle = 'rgba(94,240,225,0.55)'; g.lineWidth = 3;
        for (i = 1; i < 4; i++) { g.beginPath(); g.arc(mx, mz, q.mark * S * (1 + i * 1.1), 0, 7); g.save(); g.clip(); g.restore(); g.stroke(); }
        g.globalCompositeOperation = 'destination-in'; g.fillStyle = '#000'; g.beginPath(); g.arc(256, 256, 250, 0, 7); g.fill();
        g.globalCompositeOperation = 'source-over';
        g.strokeStyle = '#7ff7e6'; g.lineWidth = 12; g.beginPath(); g.arc(256, 256, 246, 0, 7); g.stroke();
        g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(mx, mz, q.mark * S, 0, 7); g.fill();
        g.fillStyle = '#10222c'; g.beginPath(); g.arc(mx, mz, 13, 0, 7); g.fill();
        var tex = new THREE.CanvasTexture(c);
        tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 8;
        // Laid flat, the picture's x along the hole's x and its y along z.
        var flat = new THREE.PlaneGeometry(2 * q.r, 2 * q.r); flat.rotateX(-Math.PI / 2);
        m = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
        m.position.set(q.x, y + 0.012, q.z); m.renderOrder = 1; group.add(m);
        var holo = new THREE.Group(), light = new THREE.MeshBasicMaterial({ color: 0xffd23a, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
        m = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.95, 10), light); m.position.y = 0.475; holo.add(m);
        var cloth = new THREE.Shape(); cloth.moveTo(0, 0.95); cloth.lineTo(-0.42, 0.8); cloth.lineTo(0, 0.62);
        holo.add(new THREE.Mesh(new THREE.ShapeGeometry(cloth), light));
        holo.position.set(mk.x, y, mk.z); group.add(holo);
        R.saucer = { q: q, hole: hole, ship: ship, hull: hull, lamps: lamps, beam: beam, y: y };
        stepSaucer({ time: 0, hole: hole });
    }
    var _su = {}, _lamp = new THREE.Color(), LAMP_ON = new THREE.Color(0xffe27a), LAMP_OFF = new THREE.Color(0x7a4a1c);
    function stepSaucer(world) {
        var G = R.saucer, q = G.q, on = world.aboard, t = world.time, T = P.SAUCER, trip = on ? on.t : 0, i, top, foot, k, glow;
        // Let go, it goes home the way it came.
        if (!on && world.dropped !== undefined) trip = Math.max(0, T.up + T.fly * (1 - Math.max(0, t - world.dropped - 0.5) / 1.6));
        P.saucerAt(G.hole, trip, _su);
        var bob = on ? 0 : 0.08 * Math.sin(t * 1.7);
        G.ship.position.set(_su.x, _su.y + bob, _su.z);
        G.ship.rotation.z = 0.05 * Math.sin(t * 1.1);
        G.lamps.rotation.y = t * 0.9;
        for (i = 0; i < SAUCER_LAMPS; i++) {
            k = 0.5 + 0.5 * Math.sin(t * (on ? 14 : 5) - i * Math.PI * 4 / SAUCER_LAMPS);
            G.lamps.setColorAt(i, _lamp.copy(LAMP_OFF).lerp(LAMP_ON, k));
        }
        G.lamps.instanceColor.needsUpdate = true;
        top = _su.y + bob - 0.44;
        foot = P.surfaceTop(G.hole, _su.x, _su.z);
        foot = (foot ? foot.y + G.y : top - 1.6);
        G.beam.position.set(_su.x, (top + foot) / 2, _su.z);
        k = foot > top - 1.7 ? 0.9 : q.r;
        G.beam.scale.set(k, Math.max(0.1, top - foot), k);
        glow = on ? 0.62 + 0.12 * Math.sin(t * 17) : 0.26 + 0.05 * Math.sin(t * 2.6);
        G.beam.material.opacity = !on && trip > 0 ? 0.08 : glow;
    }

    /* The dragon (`hole.dragon`, physics.js "a dragon"): a scaled tube laid
       along the path the ball takes, so its humps dive into the lava and come
       out of it, a head on the tee's deck whose upper half is hinged, and an
       open tail. A lump glows its way along the body where the ball is. */
    function scaleSkin() {
        var c = document.createElement('canvas'), g, x, y, i, belly;
        c.width = c.height = 256;
        g = c.getContext('2d');
        g.fillStyle = '#17705f'; g.fillRect(0, 0, 256, 256);
        for (y = 8; y >= -1; y--) for (x = -1; x < 9; x++) {
            var X = x * 32 + (y % 2 ? 16 : 0), Y = y * 32;
            g.beginPath(); g.moveTo(X, Y); g.bezierCurveTo(X + 1, Y + 26, X + 11, Y + 38, X + 16, Y + 44); g.bezierCurveTo(X + 21, Y + 38, X + 31, Y + 26, X + 32, Y); g.closePath();
            i = g.createLinearGradient(0, Y, 0, Y + 44);
            i.addColorStop(0, '#1b7a68'); i.addColorStop(0.75, '#2fae90'); i.addColorStop(1, '#7fe0b8');
            g.fillStyle = i; g.fill();
            g.strokeStyle = '#0d4a40'; g.lineWidth = 2; g.stroke();
        }
        // The belly, in plates across: the quarter of the way round that faces down.
        belly = g.createLinearGradient(150, 0, 234, 0);
        belly.addColorStop(0, '#c98a34'); belly.addColorStop(0.5, '#f3cd7c'); belly.addColorStop(1, '#c98a34');
        g.fillStyle = belly; g.fillRect(150, 0, 84, 256);
        g.fillStyle = 'rgba(110,64,20,0.55)';
        for (y = 0; y < 256; y += 32) g.fillRect(150, y, 84, 4);
        var t = new THREE.CanvasTexture(c);
        t.encoding = THREE.sRGBEncoding;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4;
        return t;
    }
    function dragonGirth(u) {               // the body's radius, u from the throat to the tail's tip
        return 0.6 + 0.12 * Math.sin(Math.min(1, u / 0.6) * Math.PI) - 0.3 * Math.pow(u, 1.8);
    }
    var DRAGON_UP = 0.14, DRAGON_NECK = 0.75;
    function addDragon(group, hole) {
        var q = hole.dragon, pts = q.path.pts, n = pts.length, i, j, k, a, p, m, e, N = 28;
        var a0 = pts[0], own = new THREE.Group(), head = new THREE.Group(), jaw = new THREE.Group();
        var hide = new THREE.MeshPhongMaterial({ map: scaleSkin(), specular: 0x1c3a32, shininess: 14 });
        var jade = new THREE.MeshPhongMaterial({ color: 0x1c7f69, specular: 0x1c3a32, shininess: 12 });
        var bone = new THREE.MeshPhongMaterial({ color: 0xf2e6c8, specular: 0x222218, shininess: 12 });
        var red = new THREE.MeshPhongMaterial({ color: 0xd9452c, specular: 0x2a1108, shininess: 10 });
        var gum = new THREE.MeshPhongMaterial({ color: 0xa8323a, specular: 0x2a1111, shininess: 16 });
        var gold = new THREE.MeshBasicMaterial({ color: 0xffd23a }), black = new THREE.MeshBasicMaterial({ color: 0x120a0c });

        var from = Math.round(DRAGON_NECK / q.path.length * (n - 1)), pos = [], uv = [], idx = [], rows = 0;
        function across(p) { return [p.uy * p.tz - p.uz * p.ty, p.uz * p.tx - p.ux * p.tz, p.ux * p.ty - p.uy * p.tx]; }
        for (i = from; i < n; i++, rows++) {
            p = pts[i]; e = across(p);
            var r = dragonGirth((i - from) / (n - 1 - from));
            for (j = 0; j <= N; j++) {
                a = j / N * Math.PI * 2;
                var cx = Math.cos(a) * r, cy = Math.sin(a) * r + DRAGON_UP;
                pos.push(p.x + e[0] * cx + p.ux * cy, p.y + e[1] * cx + p.uy * cy, p.z + e[2] * cx + p.uz * cy);
                uv.push(j / N, i / (n - 1) * q.path.length / 1.9);
                if (rows && j) { k = rows * (N + 1) + j; idx.push(k, k - 1, k - N - 2, k, k - N - 2, k - N - 1); }
            }
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx); geo.computeVertexNormals();
        hide.side = THREE.DoubleSide;
        m = new THREE.Mesh(geo, hide); m.castShadow = m.receiveShadow = true;
        own.add(m);
        // A row of spines down its back.
        var up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3();
        for (i = from + 4; i < n - 6; i += 5) {
            p = pts[i];
            var g0 = dragonGirth((i - from) / (n - 1 - from)), tall = 0.62 * g0 + 0.08;
            m = new THREE.Mesh(new THREE.ConeGeometry(0.17 * g0 + 0.03, tall, 14), red);
            m.scale.z = 1.7;
            v.set(p.ux + p.tx * 0.45, p.uy + p.ty * 0.45, p.uz + p.tz * 0.45).normalize();
            m.quaternion.setFromUnitVectors(up, v);
            m.position.set(p.x + p.ux * (g0 + DRAGON_UP + tall * 0.36), p.y + p.uy * (g0 + DRAGON_UP + tall * 0.36), p.z + p.uz * (g0 + DRAGON_UP + tall * 0.36));
            m.castShadow = true;
            own.add(m);
        }
        // The tail's mouth: a lip, and dark inside.
        p = pts[n - 1]; g0 = dragonGirth(1);
        m = new THREE.Mesh(new THREE.TorusGeometry(g0, 0.07, 14, 40), red);
        m.position.set(p.x, p.y + DRAGON_UP, p.z); m.rotation.y = Math.atan2(p.tx, p.tz); m.castShadow = true; own.add(m);
        m = new THREE.Mesh(new THREE.CircleGeometry(g0, 32), black);
        m.position.set(p.x - p.tx * 0.25, p.y + DRAGON_UP, p.z - p.tz * 0.25); m.rotation.y = Math.atan2(p.tx, p.tz); own.add(m);

        function ball(to, mat, x, y, z, sx, sy, sz) {
            m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), mat);
            m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; to.add(m);
            return m;
        }
        function tooth(to, x, y, z, h, down) {
            m = new THREE.Mesh(new THREE.ConeGeometry(0.065, h, 12), bone);
            m.position.set(x, y + (down ? -h / 2 : h / 2), z); if (down) m.rotation.x = Math.PI; m.castShadow = true; to.add(m);
        }
        // The lower half lies on the deck: gums and teeth either side, a tongue to roll up, and fire down its throat.
        [-1, 1].forEach(function (s) {
            var pts2 = [new THREE.Vector3(s * 0.5, 0.05, -1.12), new THREE.Vector3(s * 0.76, 0.1, -0.7), new THREE.Vector3(s * 0.86, 0.16, 0.1), new THREE.Vector3(s * 0.74, 0.34, 1.1)];
            var lip = new THREE.CatmullRomCurve3(pts2), at;
            m = new THREE.Mesh(new THREE.TubeGeometry(lip, 30, 0.13, 16), jade); m.castShadow = true; head.add(m);
            ball(head, jade, s * 0.5, 0.05, -1.12, 0.13, 0.13, 0.13);
            for (i = 0; i < 5; i++) { at = lip.getPoint(0.03 + i * 0.12); tooth(head, at.x, at.y + 0.09, at.z, 0.26 - i * 0.025, false); }
        });
        var grass = DW.SHELL_HEIGHT[hole.pads[0].kind] || 0;
        // The chin, flat on the deck between them, so the ball rolls over it.
        var chin = new THREE.Shape();
        chin.moveTo(-0.8, 0.9); chin.lineTo(-0.8, -0.5); chin.bezierCurveTo(-0.8, -1.5, 0.8, -1.5, 0.8, -0.5); chin.lineTo(0.8, 0.9);
        jade.side = THREE.DoubleSide;
        m = new THREE.Mesh(new THREE.ShapeGeometry(chin, 24), jade);
        m.rotation.x = Math.PI / 2; m.position.y = grass + 0.012; m.receiveShadow = true; head.add(m);
        var tongue = new THREE.Shape();
        tongue.moveTo(-0.42, 0.9); tongue.lineTo(-0.4, -0.7); tongue.bezierCurveTo(-0.38, -1.15, -0.26, -1.3, -0.26, -1.72);
        tongue.lineTo(0, -1.4); tongue.lineTo(0.26, -1.72); tongue.bezierCurveTo(0.26, -1.3, 0.38, -1.15, 0.4, -0.7); tongue.lineTo(0.42, 0.9);
        m = new THREE.Mesh(new THREE.ShapeGeometry(tongue, 16), gum);
        m.rotation.x = Math.PI / 2; m.position.y = grass + 0.02; gum.side = THREE.DoubleSide; m.receiveShadow = true; head.add(m);
        m = new THREE.Mesh(new THREE.CircleGeometry(0.82, 40), new THREE.MeshBasicMaterial({ map: softDisc([[0, '#fff0a0'], [0.3, '#ffb030'], [0.65, '#d8380c'], [1, '#2a0808']]) }));
        m.rotation.y = Math.PI; m.position.set(0, 0.55, 0.62); head.add(m);
        ball(head, jade, 0, 0.6, 1.62, 0.84, 0.74, 0.7);

        // The upper half, on its hinge.
        jaw.position.set(0, 0.62, 0.95);
        ball(jaw, jade, 0, 0.34, -0.3, 0.88, 0.56, 0.95);                 // skull
        ball(jaw, jade, 0, 0.1, -1.25, 0.72, 0.36, 0.95);                 // snout
        ball(jaw, gum, 0, -0.1, -0.95, 0.62, 0.24, 1);                    // its roof
        [-1, 1].forEach(function (s) {
            ball(jaw, jade, s * 0.27, 0.34, -1.88, 0.2, 0.16, 0.24);      // nostrils
            ball(jaw, black, s * 0.29, 0.4, -2.05, 0.075, 0.07, 0.07);
            ball(jaw, gold, s * 0.6, 0.55, -0.82, 0.2, 0.23, 0.17);       // eyes
            ball(jaw, black, s * 0.635, 0.56, -0.965, 0.045, 0.16, 0.045);
            m = ball(jaw, jade, s * 0.58, 0.78, -0.78, 0.3, 0.1, 0.32); m.rotation.z = s * -0.35;   // brow
            var hp = [new THREE.Vector3(s * 0.4, 0.72, -0.1), new THREE.Vector3(s * 0.62, 1.15, 0.3), new THREE.Vector3(s * 0.8, 1.35, 0.95), new THREE.Vector3(s * 0.74, 1.75, 1.45)];
            var curve = new THREE.CatmullRomCurve3(hp);
            for (i = 0; i < 26; i++) { var c0 = curve.getPoint(i / 25); k = 0.17 * (1 - i / 27); ball(jaw, bone, c0.x, c0.y, c0.z, k, k, k); }
            for (i = 0; i < 5; i++) tooth(jaw, s * (0.34 + 0.075 * i), -0.02, -1.98 + i * 0.26, i === 1 ? 0.46 : 0.3, true);
            // The frill behind the cheek.
            for (i = 0; i < 3; i++) {
                m = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.75 - i * 0.12, 14), red);
                m.scale.z = 0.4; m.position.set(s * (0.95 + i * 0.03), 0.42 - i * 0.26, 0.12); m.rotation.z = -s * (1.05 + i * 0.35); m.rotation.y = s * 0.5; m.castShadow = true; jaw.add(m);
            }
        });
        tooth(jaw, 0, -0.02, -2.08, 0.26, true);
        DW.fuse(own); DW.fuse(jaw); DW.fuse(head);
        head.add(jaw);
        head.position.set(a0.x, a0.y, a0.z);
        head.userData.moves = jaw.userData.moves = true;
        own.add(head);
        var lump = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), new THREE.MeshPhongMaterial({ map: hide.map, emissive: 0xb03000, specular: 0x111111, shininess: 8 }));
        lump.visible = false; lump.userData.moves = true; own.add(lump);
        var puff = softDisc([[0, 'rgba(255,255,255,0.8)'], [0.5, 'rgba(255,255,255,0.3)'], [1, 'rgba(255,255,255,0)']]), smoke = [];
        for (i = 0; i < 8; i++) {
            m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: 0xd8c8c0, transparent: true, depthWrite: false, opacity: 0 }));
            m.raycast = function () {};
            m.userData.moves = true; own.add(m); smoke.push(m);
        }
        group.add(own);
        R.dragon = { q: q, jaw: jaw, lump: lump, smoke: smoke, from: from / (n - 1) * q.path.length };
        stepDragon({ time: 0 });
    }
    var _dp = {};
    function stepDragon(world) {
        var G = R.dragon, q = G.q, a = q.path.pts[0], t = world.time, on = world.aboard, u, r, i, m;
        G.jaw.rotation.x = 0.02 + 0.9 * P.dragonJaw(q, t);
        G.lump.visible = !!on && on.s > G.from + 0.3;
        if (G.lump.visible) {
            P.trackAt(q.path, on.s, _dp);
            r = dragonGirth((on.s - G.from) / (q.path.length - G.from)) * 1.22;
            G.lump.position.set(_dp.x + _dp.ux * DRAGON_UP, _dp.y + _dp.uy * DRAGON_UP, _dp.z + _dp.uz * DRAGON_UP);
            G.lump.scale.set(r, r, r);
        }
        // A snort from each nostril as the jaws shut.
        u = t - Math.floor(t / q.every) * q.every - q.open;
        for (i = 0; i < G.smoke.length; i++) {
            m = G.smoke[i];
            r = (u - (i >> 1) * 0.13) / 1.3;
            m.visible = r > 0 && r < 1;
            if (!m.visible) continue;
            m.position.set(a.x + (i % 2 ? 1 : -1) * (0.3 + r * 0.5), a.y + 0.95 + r * 0.9, a.z - 1.2 - r * 0.7);
            m.scale.set(0.25 + r * 0.9, 0.25 + r * 0.9, 1);
            m.material.opacity = 0.5 * (1 - r);
        }
    }
    /* The great wheel (`hole.wheel`, physics.js "the great wheel"): two brass
       rims on an axle between posts, and a car hung at each spoke. The cars
       stay level. The gold one is the one that goes to the top. */
    var WHEEL_HANG = 1.0;      // from a car's floor up to its pin on the rim
    function addWheel(group, hole) {
        var q = hole.wheel, hy = q.y + q.R + WHEEL_HANG, i, e, m, a;
        var brass = new THREE.MeshLambertMaterial({ color: 0xb98a3a }), iron = new THREE.MeshLambertMaterial({ color: 0x4b4038 });
        var turn = new THREE.Group(), still = new THREE.Group(), cars = [], ZF = -0.62, ZB = 0.62;
        function rod(to, x0, y0, x1, y1, z, r, mat) {
            var l = Math.hypot(x1 - x0, y1 - y0), c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 12), mat);
            c.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
            c.rotation.z = Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2;
            c.castShadow = true;
            to.add(c);
        }
        [ZF, ZB].forEach(function (z) {
            m = new THREE.Mesh(new THREE.TorusGeometry(q.R, 0.06, 12, 96), brass);
            m.position.z = z; m.castShadow = true;
            turn.add(m);
            m = new THREE.Mesh(new THREE.TorusGeometry(q.R * 0.32, 0.04, 10, 48), brass);
            m.position.z = z;
            turn.add(m);
            for (i = 0; i < q.cars * 2; i++) {
                a = i * Math.PI / q.cars;
                rod(turn, 0, 0, Math.sin(a) * q.R, -Math.cos(a) * q.R, z, i % 2 ? 0.022 : 0.035, brass);
            }
        });
        for (i = 0; i < q.cars; i++) {
            a = -q.side * i * 2 * Math.PI / q.cars;
            m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, ZB - ZF, 12), iron);
            m.rotation.x = Math.PI / 2;
            m.position.set(Math.sin(a) * q.R, -Math.cos(a) * q.R, 0);
            turn.add(m);
        }
        DW.fuse(turn);
        turn.position.set(q.x, hy, q.z);
        turn.userData.moves = true;
        group.add(turn);

        m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.1, 20), iron);
        m.rotation.x = Math.PI / 2; m.position.set(q.x, hy, q.z);
        still.add(m);
        [-0.86, 0.86].forEach(function (z) {
            m = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 32), brass);
            m.rotation.x = Math.PI / 2; m.position.set(q.x, hy, q.z + z);
            still.add(m);
            for (e = -1; e <= 1; e += 2) rod(still, q.x, hy, q.x + e * (q.R * 0.5 + 0.35), q.y - 0.9, q.z + z, 0.075, iron);
        });
        DW.fuse(still);
        group.add(still);

        for (i = 0; i < q.cars; i++) {
            var car = new THREE.Group(), gold = i === 0;
            var skin = new THREE.MeshLambertMaterial(gold ? { color: 0xffc81e, emissive: 0x6a4400 } : { color: 0x2f6f8f });
            // An open tray: a floor, a low side each way, and a bow up to the pin.
            m = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.07, 1.0), skin); m.position.y = -0.01; car.add(m);
            for (e = -1; e <= 1; e += 2) {
                m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 1.0), skin); m.position.set(e * 0.62, 0.13, 0); car.add(m);
                rod(car, e * 0.62, 0.28, 0, WHEEL_HANG, 0, 0.03, skin);
            }
            if (gold) {
                m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 16), skin); m.position.y = WHEEL_HANG + 0.1; car.add(m);
            }
            DW.fuse(car);
            car.userData.moves = true;
            group.add(car);
            cars.push(car);
        }
        R.wheel = { turn: turn, cars: cars, at: {} };
        stepWheel({ hole: hole, time: 0 });
    }
    function stepWheel(world) {
        var w = R.wheel, q = world.hole.wheel, i;
        if (!q) return;
        for (i = 0; i < w.cars.length; i++) {
            P.wheelCar(q, i, world.time, w.at);
            w.cars[i].position.set(w.at.x, w.at.y, q.z);
        }
        w.turn.rotation.z = q.side * P.wheelTurn(q, 0, world.time) * 2 * Math.PI;
    }

    /* Molehills (`hole.mole`, physics.js "molehills"): a dark hole in a ring of
       loose earth, low enough to roll over, at each end of the burrow, and the
       one mole, who comes up at whichever hill physics says he is at. He goes
       down for the ball as it comes out past him. */
    function addBurrow(group, hole) {
        var earth = new THREE.MeshLambertMaterial({ color: 0x5b3f29 }), dark = markMat(0x120c08, 1);
        var own = new THREE.Group(), i, k, m, a, q;
        hole.warps.forEach(function (w, n) {
            var s = P.surfaceTop(hole, w.x, w.z), y = s ? s.y : 0;
            m = new THREE.Mesh(new THREE.CircleGeometry(w.r * 0.98, 32), dark);
            m.rotation.x = -Math.PI / 2;
            m.position.set(w.x, s ? markY(s.pad, w.x, w.z) : MARK_LIFT, w.z);
            m.renderOrder = 1;
            group.add(m);
            m = new THREE.Mesh(new THREE.TorusGeometry(w.r * 1.12, w.r * 0.32, 10, 40), earth);
            m.rotation.x = -Math.PI / 2;
            m.scale.z = 0.42;
            m.position.set(w.x, y, w.z);
            m.receiveShadow = true;
            own.add(m);
            // Crumbs of it, thrown about.
            for (i = 0; i < 14; i++) {
                a = i * 2.4 + n; q = w.r * (1.45 + 0.45 * ((i * 37 + n * 11) % 10) / 10);
                k = 0.035 + 0.04 * ((i * 53 + n * 7) % 10) / 10;
                m = new THREE.Mesh(new THREE.SphereGeometry(k, 8, 6), earth);
                m.position.set(w.x + Math.cos(a) * q, y + k * 0.4, w.z + Math.sin(a) * q);
                own.add(m);
            }
        });
        DW.fuse(own);
        group.add(own);

        var mole = new THREE.Group(), r = hole.warps[0].r * 0.78, mats = {};
        function ball(rad, sx, sy, sz, x, y, z, colour) {
            var mat = mats[colour] || (mats[colour] = new THREE.MeshLambertMaterial({ color: colour }));
            var b = new THREE.Mesh(new THREE.SphereGeometry(rad, 20, 14), mat);
            b.scale.set(sx, sy, sz); b.position.set(x, y, z); b.castShadow = true;
            mole.add(b);
        }
        ball(r, 1, 1.55, 0.95, 0, 0, 0, 0x4a4550);
        ball(r * 0.52, 1, 0.8, 1.15, 0, r * 0.72, r * 0.78, 0x6b6472);
        ball(r * 0.2, 1.1, 0.9, 1, 0, r * 0.86, r * 1.4, 0xe58a94);
        [-1, 1].forEach(function (e) {
            ball(r * 0.11, 1, 1, 1, e * r * 0.38, r * 1.12, r * 0.72, 0x0e0c10);
            ball(r * 0.3, 1.25, 0.5, 1, e * r * 0.8, r * 0.28, r * 0.72, 0xe9a7a3);
        });
        // A yellow hard hat, so he shows against the grass from the tee.
        ball(r * 0.86, 1, 0.72, 1, 0, r * 1.18, -r * 0.06, 0xf2c230);
        ball(r * 0.98, 1, 0.1, 1.12, 0, r * 1.2, r * 0.06, 0xf2c230);
        DW.fuse(mole);
        mole.userData.moves = true;
        group.add(mole);
        R.mole = { g: mole, at: -1, up: 0, r: r };
    }
    function stepMole(world, dt) {
        var q = R.mole, hole = world.hole, at = P.moleAt(hole, world.time), w, s, left, want;
        left = hole.mole.every - (world.time % hole.mole.every);
        if (at !== q.at) { q.at = at; q.up = 0; }
        want = left < 0.16 || (world.warping && world.warping.w.up === hole.warps[at] && P.warpPhase(world.warping).phase === 'drop') ? 0 : 1;
        q.up += (want - q.up) * (1 - Math.exp(-dt * 16));
        w = hole.warps[at];
        s = P.surfaceTop(hole, w.x, w.z);
        q.g.visible = q.up > 0.03;
        q.g.position.set(w.x, (s ? s.y : 0) + q.r * (2.5 * q.up - 2.3) + 0.06 * Math.sin(R.clock * 5) * q.up, w.z);
        // He looks the way the ball will go.
        q.g.rotation.y = w.yaw + 0.12 * Math.sin(R.clock * 2.3);
    }

    /* How the ball is shown on the ride: shrinking into the mouth over the
       back half of the swallow, gone in the dark, and grown back to full as
       it leaves the portal. Drawing only — the ball is the same size to the
       physics throughout, and nothing is colliding with it anyway. */
    function warpScale(wr) {
        if (!wr) return 1;
        var ph = P.warpPhase(wr);
        if (ph.phase === 'swallow') return 1 - smooth01((ph.s - 0.45) / 0.55);
        if (ph.phase === 'dark') return 0;
        return smooth01(ph.s / 0.22);
    }
    function smooth01(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
    function nearestWell(x, z) {
        var best = null, bd = Infinity, i, m, d;
        for (i = 0; i < R.wells.length; i++) {
            m = R.wells[i];
            d = (m.cx - x) * (m.cx - x) + (m.cz - z) * (m.cz - z);
            if (d < bd) { bd = d; best = m; }
        }
        return best;
    }
    /* The moment a well takes the ball: a violet spit off the horizon and a
       flinch of the camera. The flare and the spiral run on from there. */
    function swallowAt(x, y, z) {
        var m = nearestWell(x, z);
        if (m) { x = m.cx; y = m.cy; z = m.cz; }
        DW.burst(x, y, z, 0xb68cff, 30, 1.9);
        R.cam.kick = Math.max(R.cam.kick, 0.3);
    }

    /* The frame's work for every black hole on the hole: the shared clock,
       the mouth's gulp, the sky portal opening and closing, the ball's size,
       and the list of lenses for postfx. The portal runs off the ride's own
       clock while there is a ride, so a replay — which carries the ride on
       its tape — opens it at exactly the moment the shot did; after the
       landing it closes on the renderer's clock, because by then there is no
       ride to ask. */
    // Preview variable-speed exits at mid distance until the shot sets the actual arc.
    function restAt(hole, w) {
        var s = P.surfaceTop(hole, w.tx, w.tz), D = !w.pace ? (C.WARP_BACK[0] + C.WARP_BACK[1]) / 2 : Math.max(C.WARP_BACK[0], Math.min(C.WARP_BACK[1], w.pace * C.WARP_DROP * 0.5));
        return { x: w.tx - Math.sin(w.yaw) * D, y: (s ? s.y : 0) + G3.ballR(hole) + w.sky, z: w.tz - Math.cos(w.yaw) * D };
    }
    var _lensPt = new THREE.Vector3();
    var _lenses = [];
    function stepBlackHoles(dt, world) {
        var i, m, wr = world.warping || null, ph = null;
        for (i = 0; i < R.holeMats.length; i++) R.holeMats[i].uniforms.time.value = R.clock;
        if (wr) ph = P.warpPhase(wr);
        for (i = 0; i < R.mouths.length; i++) {
            m = R.mouths[i];
            var mine = !!wr && wr.w === m.w;
            var eat = mine && ph.phase === 'swallow' ? 1 : 0;
            m.gulp += (eat - m.gulp) * (1 - Math.pow(eat ? 0.002 : 0.08, dt));
            m.disc.material.uniforms.gulp.value = m.gulp;
            var pu = m.portal.material.uniforms;
            if (mine) {
                m.at = { x: wr.px, y: wr.py, z: wr.pz };
                m.after = 0;
                if (ph.phase === 'swallow') m.open = 0;
                else if (ph.phase === 'dark') m.open = smooth01(ph.s) * 0.9;
                else m.open = 0.9 + 0.1 * smooth01(ph.s * 3);
                // It spits the ball out: a flare as the drop starts.
                pu.gulp.value = ph.phase === 'drop' ? Math.max(0, 1 - ph.s * 2.5) : (ph.phase === 'dark' ? ph.s * 0.6 : 0);
            } else if (m.at) {
                m.after += dt;
                m.open = 1 - smooth01((m.after - 0.15) / 0.55);
                pu.gulp.value = 0;
                if (m.open <= 0) m.at = null;
            }
            /* A long hole's rift is never shut: it hangs over the far stones, small,
               so that the tee shows where the near one goes. */
            if (m.w.sky && (!m.at || m.open < 0.45) && !mine) {
                m.at = m.rest || (m.rest = restAt(world.hole, m.w));
                m.open = 0.45; m.after = 9;
            }
            m.portal.visible = !!m.at && m.open > 0.002;
            if (m.portal.visible) {
                m.portal.position.set(m.at.x, m.at.y, m.at.z);
                pu.open.value = m.open;
            }
        }
        /* A well that has the ball (physics.js `swallowed`, The Three-Body
           Problem) flares and spins up for as long as it holds it, and its
           lens swells (lensList), while game.js's holdBall spirals the ball
           down into the core — the owner, v1.388.0: "should be some effect
           when ball is swallowed". The penalty's fresh world lets it settle. */
        var sw = world.swallowed ? nearestWell(world.ball.x, world.ball.z) : null;
        for (i = 0; i < R.wells.length; i++) {
            m = R.wells[i];
            var full = m === sw ? 1 : 0;
            m.gulp += (full - m.gulp) * (1 - Math.pow(full ? 0.004 : 0.15, dt));
            m.disc.material.uniforms.gulp.value = m.gulp;
            m.glow.material.uniforms.gulp.value = m.gulp;
        }
        var k = warpScale(wr);
        R.ball.scale.setScalar(Math.max(1e-3, k) * R.look);   // and its drawn size (`lookFor`)
        R.ball.visible = k > 0.01;
    }

    /* Where the lenses are on the screen this frame, for postfx: a centre in
       uv, a horizon radius in units of the screen's height, and a strength
       (the square of the Einstein radius over the horizon's, so 1 bends the
       light right round at the horizon). Only the portal and the wells' cores,
       because they are round on the screen. A mouth is a disc on the floor
       seen at a slant, and a round lens over an ellipse was tried and looked
       like a fault: it dragged the grass in over the horizon and the black
       came out brown. Called after the camera has moved, which is the only
       camera it can be right for. */
    function lensList() {
        _lenses.length = 0;
        var cam = R.camera, i, m;
        cam.updateMatrixWorld();
        var t = Math.tan(cam.fov * Math.PI / 360);
        function add(x, y, z, r, k) {
            if (_lenses.length >= 4 || k <= 0) return;
            _lensPt.set(x, y, z);
            var d = _lensPt.distanceTo(cam.position);
            _lensPt.project(cam);
            if (_lensPt.z > 1 || _lensPt.z < -1 || d < 0.3) return;
            var u = _lensPt.x * 0.5 + 0.5, v = _lensPt.y * 0.5 + 0.5;
            if (u < -0.5 || u > 1.5 || v < -0.5 || v > 1.5) return;
            _lenses.push({ x: u, y: v, r: r / (2 * d * t), k: k });
        }
        for (i = 0; i < R.mouths.length; i++) {
            m = R.mouths[i];
            if (m.portal.visible) add(m.at.x, m.at.y, m.at.z, PORTAL_R * 0.3 * m.open, 0.9 * m.open);
        }
        for (i = 0; i < R.wells.length; i++) {
            m = R.wells[i];
            add(m.cx, m.cy, m.cz, m.rs * (1 + 0.7 * m.gulp), 0.8 + 0.15 * m.gulp);
        }
        DW.celeLenses(add);
        if (R.dive && R.diveBH && R.diveBH.visible) {
            var bhOpen = R.diveBH.material.uniforms.open.value;
            add(R.diveBH.position.x, R.diveBH.position.y, R.diveBH.position.z, G3.holeR(R.hole) * 1.15 * bhOpen, 0.95 * bhOpen);
        }
        return _lenses;
    }

    /* A loop-the-loop: the track the ball rides round (physics.js, "the
       loop"), drawn from the same loop the physics reads — its foot, its
       radius, its corkscrew — so the rails are exactly where the ball is.

       Open track, not a solid chute, and that is the whole of the design. A
       loop seen from the tee is seen edge-on, and a solid deck edge-on is a
       wall: the first version was a pink band you watched the ball vanish
       into and come out of. Two running rails the ball sits between, a guard
       rail outside each, and a tie across the back every few degrees is what
       a fairground loop is made of, and the ball shows through it from every
       seat. Not solid either way: the ball is carried round, never collided.

       The rails are swept by hand rather than as a TubeGeometry along a Curve
       because a Curve has to be subclassed and the vendored three.js is an
       ES6 build. Everything is built in the loop's own frame — forward along
       +z, the corkscrew stepping along +x — inside a group turned to its yaw,
       which is exactly physics.loopFrame's axes.

       Then a post either side of the foot, up to an axle through the middle
       of the circle, because a loop with nothing holding it up is a ribbon
       hanging in the air. */
    var LOOP_SEGS = 120;

    function addLoop(group, hole, L, theme) {
        var F = P.loopFrame(L);
        var floor = P.loopBase(hole, L) - C.BALL_R;
        var deck = L.R + C.BALL_R;             // where the ball touches
        var cy = L.R + C.BALL_R;               // the middle of the circle, over the floor
        var col = theme.machine || 0xffd34d;
        var steel = new THREE.MeshLambertMaterial({ color: new THREE.Color(col).multiplyScalar(0.55) });
        var paint = new THREE.MeshLambertMaterial({ color: col });
        var g = new THREE.Group();
        g.position.set(L.x, floor, L.z);
        g.rotation.y = L.yaw;
        group.add(g);

        function at(th, side, rad) {
            return [F.k * th + side, cy - rad * Math.cos(th), rad * Math.sin(th)];
        }
        // A square bar of half-width `w` swept round the loop with its middle
        // at (side, rad), each face its own strip so the edges stay sharp.
        function bar(side, rad, w, mat) {
            var sq = [[-w, -w], [w, -w], [w, w], [-w, w]];
            var pos = [], idx = [], j, i, a, b, base, k, th;
            for (j = 0; j < 4; j++) {
                a = sq[j]; b = sq[(j + 1) % 4];
                base = pos.length / 3;
                for (i = 0; i <= LOOP_SEGS; i++) {
                    th = i / LOOP_SEGS * Math.PI * 2;
                    Array.prototype.push.apply(pos, at(th, side + a[0], rad + a[1]));
                    Array.prototype.push.apply(pos, at(th, side + b[0], rad + b[1]));
                    if (i < LOOP_SEGS) {
                        k = base + i * 2;
                        idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
                    }
                }
            }
            var geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setIndex(idx);
            geo.computeVertexNormals();
            var m = new THREE.Mesh(geo, mat);
            m.castShadow = true;
            g.add(m);
        }
        var run = 0.11, rw = 0.035;            // the running rails: either side of the ball's line
        var guard = 0.3;                        // and the guards, up at the ball's middle
        bar(-run, deck + rw, rw, paint);
        bar(run, deck + rw, rw, paint);
        bar(-guard, deck - C.BALL_R, rw, paint);
        bar(guard, deck - C.BALL_R, rw, paint);

        // A tie across the back every fifteen degrees, holding the four
        // together: a flat bar behind the running rails, turned to the radius.
        var n = 24, i, th, tie, p;
        for (i = 0; i < n; i++) {
            th = (i + 0.5) / n * Math.PI * 2;
            p = at(th, 0, deck + 2 * rw + 0.02);
            tie = new THREE.Mesh(new THREE.BoxGeometry(2 * guard + 2 * rw, 0.04, 0.06), steel);
            tie.position.set(p[0], p[1], p[2]);
            tie.rotation.x = Math.PI - th;
            g.add(tie);
            // and a strut out from the tie to each guard
            var sa = new THREE.Mesh(new THREE.BoxGeometry(0.04, C.BALL_R + 2 * rw + 0.02, 0.04), steel);
            var q = at(th, -guard, deck + rw - C.BALL_R / 2 + 0.01);
            sa.position.set(q[0], q[1], q[2]);
            sa.rotation.x = Math.PI - th;
            g.add(sa);
            var sb = sa.clone();
            q = at(th, guard, deck + rw - C.BALL_R / 2 + 0.01);
            sb.position.set(q[0], q[1], q[2]);
            g.add(sb);
        }

        var sides = [-guard - 0.3, L.shift + guard + 0.3], k2;
        for (k2 = 0; k2 < 2; k2++) {
            var post = new THREE.Mesh(new THREE.BoxGeometry(0.16, cy + 0.3, 0.16), steel);
            post.position.set(sides[k2], (cy + 0.3) / 2 - 0.3, 0);
            post.castShadow = true;
            g.add(post);
        }
        var axle = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, sides[1] - sides[0], 10), steel);
        axle.rotation.z = Math.PI / 2;
        axle.position.set((sides[0] + sides[1]) / 2, cy, 0);
        axle.castShadow = true;
        g.add(axle);
        DW.fuse(g);
    }
})(window.G3);
