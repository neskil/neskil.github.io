/* The shade of the golfer, the ball and the flag on a real course. The sun's shadow map
   covers ninety units there and a golfer is a third of one, thinner than the
   map's bias, so it never showed one. Drawing the map finer would cost every
   tree again; this draws the golfer alone, from the sun, into a small texture
   of its own, and lays it on the ground as one patch that follows the turf.
   The ball needs no texture: from anywhere, its shade is a disc. Stems and
   bushes, as thin or as low, get a strip each from the foot (footMesh). */
(function (G3) {
    'use strict';

    var DW = G3.draw;
    var R = DW.R;

    DW.stepFigure = stepFigure;
    DW.buildFigure = buildFigure;

    var SIZE = 256;           // of the golfer's texture; a texel is about half a centimetre of turf
    var HALF = 0.62;          // half the square it covers, in units: the club at the top of the swing fits
    var TALL = 0.62;          // the highest thing in it over the ground
    var FAR = 3.4;            // the longest shade laid down, for a sun on the horizon
    var DARK = 0.62;          // how much light it takes away at most, in a full sun
    var LIFT = 0.004;         // clear of the turf it lies on; not counted in where the shade falls
    var ACROSS = 6, ALONG = 26;

    var VS = [
        'uniform vec3 uMid; uniform vec3 uRight; uniform vec3 uUp;',
        'attribute float along;',
        'varying vec2 vAt; varying float vAlong; varying vec3 vFrom; varying vec3 vGround;',
        '#include <common>',
        '#include <shadowmap_pars_vertex>',
        'void main() {',
        '    #include <beginnormal_vertex>',
        '    #include <defaultnormal_vertex>',
        '    #include <begin_vertex>',
        '    #include <worldpos_vertex>',
        '    #include <shadowmap_vertex>',
        '    vec3 d = worldPosition.xyz - uMid; d.y -= ' + LIFT.toFixed(4) + ';',
        '    vAt = vec2(dot(d, uRight), dot(d, uUp)); vAlong = along; vFrom = d; vGround = worldPosition.xyz;',
        '    vec4 mv = viewMatrix * worldPosition;',
        // Towards the eye by the depth of the grass, which moves nothing on the screen.
        '    mv.xyz *= 1.0 - min(0.5, 0.09 / max(0.001, length(mv.xyz)));',
        '    gl_Position = projectionMatrix * mv;',
        '}'].join('\n');
    var FS = [
        'uniform sampler2D uMap; uniform float uHalf; uniform float uBall; uniform float uDark; uniform float uTouch; uniform vec3 uSun; uniform vec4 uHide;',
        'varying vec2 vAt; varying float vAlong; varying vec3 vFrom; varying vec3 vGround;',
        '#include <common>',
        '#include <packing>',
        '#include <bsdfs>',
        '#include <lights_pars_begin>',
        '#include <shadowmap_pars_fragment>',
        '#include <shadowmask_pars_fragment>',
        'float at(vec2 p) { vec2 q = p / (2.0 * uHalf) + 0.5, o = step(abs(q - 0.5), vec2(0.5)); return texture2D(uMap, q).r * o.x * o.y; }',
        /* The patch is brought towards the eye to clear the grass, by many times
           the ball's size, so the depth test alone laid the shade of the ground
           behind the ball across the ball itself. 0 where the ball is in the way. */
        'float clearOfBall() {',
        '    if (uHide.w <= 0.0) return 1.0;',
        '    vec3 o = cameraPosition - uHide.xyz, d = vGround - cameraPosition;',
        '    float far = length(d); d /= far;',
        // On to the turf itself: the patch lies LIFT over it, most of a ball's radius.
        '    far += ' + LIFT.toFixed(4) + ' / max(0.05, -d.y);',
        '    float off = length(cross(o, d));',
        // Ground nearer than the ball's own face is in front of it.
        '    if (dot(-o, d) - sqrt(max(0.0, uHide.w * uHide.w - off * off)) > far) return 1.0;',
        '    return smoothstep(0.95 * uHide.w, 1.02 * uHide.w, off);',
        '}',
        'void main() {',
        '    float s, seen = clearOfBall();',
        '    if (seen < 0.004) discard;',
        // The ball: a disc with no edge to it, and under it the dark of the sky
        // it hides, which is there in a wood's shade as well.
        '    if (uBall > 0.0) {',
        '        s = (1.0 - smoothstep(uBall * 0.15, uBall * 1.7, length(vAt))) * uDark * getShadowMask();',
        // Nothing on the sun's side of it, which a bank there can reach up into.
        '        s *= 1.0 - smoothstep(-0.2 * uBall, 0.6 * uBall, dot(vFrom, uSun));',
        '        float d = length(vFrom.xz) / uBall;',
        '        s = 1.0 - (1.0 - s) * (1.0 - uTouch * exp(-0.35 * d * d));',
        '        s *= seen;',
        '        if (s < 0.004) discard;',
        '        gl_FragColor = vec4(0.0, 0.0, 0.0, s);',
        '        return;',
        '    } else {',
        // Softer the further it falls from what casts it.
        '        float r = 0.004 + 0.007 * max(0.0, vAlong);',
        '        s = (at(vAt) * 2.0 + at(vAt + vec2(r, 0.0)) + at(vAt - vec2(r, 0.0)) + at(vAt + vec2(0.0, r)) + at(vAt - vec2(0.0, r))',
        '            + at(vAt + 0.7 * r) + at(vAt - 0.7 * r) + at(vAt + vec2(0.7, -0.7) * r) + at(vAt + vec2(-0.7, 0.7) * r)) * 0.1;',
        '    }',
        '    s *= 1.0 - smoothstep(2.9, 3.6, vAlong);',
        '    s *= uDark * seen;',
        '    if (s < 0.004) discard;',
        // Nothing to take away where a tree already stands in the light.
        // …but right at the foot, where the sky is hidden too: in a wood's shade
        // a figure with nothing under it floats.
        '    float close = 0.5 * (1.0 - smoothstep(0.0, 0.3, vAlong));',
        '    gl_FragColor = vec4(0.0, 0.0, 0.0, s * max(getShadowMask(), close));',
        '}'].join('\n');

    // The drawn ball and its radius, for all three patches; none when it is not drawn.
    var hideBall = new THREE.Vector4();

    function patch(ball) {
        var nx = ball ? 2 : ACROSS, nz = ball ? 6 : ALONG, g = new THREE.PlaneBufferGeometry(1, 1, nx, nz);
        var n = g.attributes.position.count, up = g.attributes.normal, i;
        for (i = 0; i < n; i++) up.setXYZ(i, 0, 1, 0);
        g.setAttribute('along', new THREE.BufferAttribute(new Float32Array(n), 1));
        g.attributes.position.setUsage(THREE.DynamicDrawUsage);
        var u = THREE.UniformsUtils.clone(THREE.UniformsLib.lights);
        u.uMap = { value: null }; u.uHalf = { value: HALF }; u.uBall = { value: 0 }; u.uDark = { value: 0 }; u.uTouch = { value: 0 }; u.uSun = { value: new THREE.Vector3() }; u.uHide = { value: hideBall };
        u.uMid = { value: new THREE.Vector3() }; u.uRight = { value: new THREE.Vector3() }; u.uUp = { value: new THREE.Vector3() };
        var m = new THREE.Mesh(g, new THREE.ShaderMaterial({
            uniforms: u, vertexShader: VS, fragmentShader: FS, lights: true, transparent: true, depthWrite: false, side: THREE.DoubleSide
        }));
        m.name = ball ? 'ball-shade' : 'golfer-shade';
        m.receiveShadow = true; m.frustumCulled = false; m.visible = false; m.renderOrder = -1;
        m.userData.nx = nx; m.userData.nz = nz;
        return m;
    }

    // With the scene, before anything is compiled, so its program is ready with the rest.
    function buildFigure(scene) {
        if (R.figure) return;
        R.figure = { man: patch(false), ball: patch(true), pin: patch(false), rt: null, cam: null, white: null, white2: null, in01: 0, none: null, kept: [] };
        R.figure.pin.name = 'pin-shade';
        scene.add(R.figure.man, R.figure.ball, R.figure.pin);
        // One bare strip, never seen, so the feet's program is compiled here too.
        R.feet = { mat: footMat(), group: new THREE.Group(), cells: null, hole: null, sun: new THREE.Vector3() };
        R.feet.group.name = 'tree-feet';
        R.feet.group.add(footMesh([{ x: 0, z: 0, y: 0, r: 0.01, len: 0.01, bush: 0 }], function () { return -500; }));
        scene.add(R.feet.group);
    }

    /* ---- Where a tree stands ----------------------------------------------
       The sun's map on a real course has texels about as wide as a pine's
       stem, and its bias starts a shade a stride off under a low sun, so a
       near tree stood on the grass with no shade at its foot (the owner, on
       Sveg: "the trees got no shadow on sveg?"). Each stem and bush therefore
       lays its own strip from its foot, away from the sun: as wide as it is,
       softer the further it falls, and gone where the crown's shade in the
       map takes over. The strips are built a cell at a time as the camera
       first comes near, belong to the ground and not to the view, and fade
       out with distance before their cell is left out. */
    var FEET = { cell: 24, far: 46, near: 30, rows: 7, longest: 12 };

    function footMat() {
        var u = THREE.UniformsUtils.clone(THREE.UniformsLib.lights);
        u.uDark = { value: 0 };
        return new THREE.ShaderMaterial({
            uniforms: u, lights: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
            vertexShader: [
                'attribute vec4 foot; attribute float bush;',       // across, along, half width, length
                'varying vec4 vFoot; varying float vBush; varying float vNear;',
                '#include <common>',
                '#include <shadowmap_pars_vertex>',
                'void main() {',
                '    #include <beginnormal_vertex>',
                '    #include <defaultnormal_vertex>',
                '    #include <begin_vertex>',
                '    #include <worldpos_vertex>',
                '    #include <shadowmap_vertex>',
                '    vFoot = foot; vBush = bush;',
                '    vec4 mv = viewMatrix * worldPosition;',
                '    vNear = 1.0 - smoothstep(' + FEET.near.toFixed(1) + ', ' + FEET.far.toFixed(1) + ', length(mv.xyz));',
                '    mv.xyz *= 1.0 - min(0.5, 0.02 / max(0.001, length(mv.xyz)));',
                '    gl_Position = projectionMatrix * mv;',
                '}'].join('\n'),
            fragmentShader: [
                'uniform float uDark;',
                'varying vec4 vFoot; varying float vBush; varying float vNear;',
                '#include <common>',
                '#include <packing>',
                '#include <bsdfs>',
                '#include <lights_pars_begin>',
                '#include <shadowmap_pars_fragment>',
                '#include <shadowmask_pars_fragment>',
                'void main() {',
                '    float t = vFoot.y, w = vFoot.z, k = clamp(t / vFoot.w, 0.0, 1.0);',
                '    w *= mix(1.0, sqrt(max(0.0, 1.0 - k * k)), vBush);',
                // The edge of a shade that far from its caster, blurred evenly.
                '    float e = 2.0 * (0.008 + 0.012 * max(0.0, t) + 0.25 * vBush * vFoot.z);',
                '    float s = clamp((w - vFoot.x) / e + 0.5, 0.0, 1.0) - clamp((-w - vFoot.x) / e + 0.5, 0.0, 1.0);',
                '    s *= smoothstep(-0.2 * vFoot.z, 0.3 * vFoot.z, t) * (1.0 - smoothstep(0.6, 1.0, k)) * vNear * uDark;',
                '    if (s < 0.004) discard;',
                '    float close = 0.9 * (1.0 - smoothstep(0.0, 9.0 * vFoot.z + 0.4, t));',
                '    gl_FragColor = vec4(0.0, 0.0, 0.0, s * max(getShadowMask(), close));',
                '}'].join('\n')
        });
    }

    function footMesh(list, ground) {
        var S = R.sunDir || { x: 0, y: 1, z: 1 }, h = Math.hypot(S.x, S.z) || 1, ax = -S.x / h, az = -S.z / h;
        var rows = FEET.rows, n = list.length * (rows + 1) * 2, pos = new Float32Array(n * 3), up = new Float32Array(n * 3);
        var foot = new Float32Array(n * 4), bush = new Float32Array(n), idx = [], k = 0;
        list.forEach(function (f) {
            // From the lawn at its foot: a tree is planted deep, half a unit on a slope.
            var top = R.hole && G3.physics.surfaceTop(R.hole, f.x, f.z), y = top ? (typeof top === 'number' ? top : top.y) : f.y;
            for (var j = 0; j <= rows; j++) {
                // Rows closer together at the foot, where it is looked at.
                var q = j / rows, t = -f.r + (f.len + f.r) * q * (0.4 + 0.6 * q), half = f.r * (1 + 0.5 * f.bush) + 0.01 + 0.012 * Math.max(0, t);
                for (var i = -1; i <= 1; i += 2, k++) {
                    var px = f.x + ax * t - az * half * i, pz = f.z + az * t + ax * half * i, g = ground(px, pz, y);
                    if (g !== null && Math.abs(g - y) < 1.5) { if (i > 0) y = g; } else g = y;
                    pos[k * 3] = px; pos[k * 3 + 1] = g + LIFT; pos[k * 3 + 2] = pz; up[k * 3 + 1] = 1;
                    foot[k * 4] = half * i; foot[k * 4 + 1] = t; foot[k * 4 + 2] = f.r; foot[k * 4 + 3] = f.len; bush[k] = f.bush;
                    if (j && i > 0) idx.push(k - 3, k - 2, k - 1, k - 2, k, k - 1);
                }
            }
        });
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(up, 3));
        geo.setAttribute('foot', new THREE.BufferAttribute(foot, 4));
        geo.setAttribute('bush', new THREE.BufferAttribute(bush, 1));
        geo.setIndex(idx);
        var m = new THREE.Mesh(geo, R.feet ? R.feet.mat : footMat());
        m.name = 'tree-feet'; m.receiveShadow = true; m.renderOrder = -1;
        m.userData.noSSAO = true;
        return m;
    }

    // Every stem and bush of the hole by the cell it stands in.
    function footCells() {
        var S = R.sunDir, slope = Math.hypot(S.x, S.z) / S.y, cells = {}, size = FEET.cell;
        function add(x, y, z, r, tall, bush) {
            var key = Math.floor(x / size) + ',' + Math.floor(z / size), c = cells[key];
            if (!c) c = cells[key] = { x: (Math.floor(x / size) + 0.5) * size, z: (Math.floor(z / size) + 0.5) * size, list: [], mesh: null };
            c.list.push({ x: x, y: y, z: z, r: r, len: Math.min(FEET.longest, tall * slope), bush: bush });
        }
        // Half the width of the stem at its foot, and how high it is bare.
        [[R.pineLOD, 0.03, 0.46], [R.birchLOD, 0.036, 0.42]].forEach(function (k) {
            if (k[0]) k[0].items.forEach(function (t) {
                if (!t.far) add(t.x, t.mT[13], t.z, Math.hypot(t.mT[0], t.mT[2]) * k[1], t.mT[5] * k[2], 0);
            });
        });
        (R.trunkFeet || []).forEach(function (t) { add(t.x, t.y, t.z, t.r, t.h, 0); });
        (R.bushFeet || []).forEach(function (b) { add(b.x, b.y, b.z, b.r, b.h, 1); });
        return Object.keys(cells).map(function (k) { return cells[k]; });
    }

    function dropFeet(F) {
        F.group.children.slice().forEach(function (m) { F.group.remove(m); m.geometry.dispose(); });
        F.cells = null; F.hole = null;
    }

    function stepFeet(on, hole, dark) {
        var F = R.feet;
        if (!F) return;
        F.group.visible = on;
        if (!on) { if (F.cells && F.hole !== hole) dropFeet(F); return; }
        if (F.hole !== hole || !F.cells || F.trees !== R.pineLOD || F.sun.distanceToSquared(R.sunDir) > 1e-6) {
            dropFeet(F);
            F.hole = hole; F.trees = R.pineLOD; F.sun.copy(R.sunDir); F.cells = footCells(); F.first = true;
        }
        F.mat.uniforms.uDark.value = dark;
        // What stands right by the camera at once, the rest a cell a frame.
        var cam = R.camera.position, side = FEET.cell * 0.71, film = !!DW.lodProfile().film, left = film && !F.film ? 1e9 : 1;
        F.film = film;
        F.cells.forEach(function (c) {
            var d = Math.hypot(c.x - cam.x, c.z - cam.z) - side;
            if (!c.mesh && d < FEET.far + FEET.longest && (F.first ? d < 6 : left-- > 0)) {
                c.mesh = footMesh(c.list, (turf(hole), _tips));
                c.mesh.geometry.computeBoundingSphere();
                F.group.add(c.mesh);
            }
            if (!c.mesh) return;
            var b = c.mesh.geometry.boundingSphere;
            c.mesh.visible = b.center.distanceTo(cam) < FEET.far + b.radius;
        });
        F.first = false;
    }

    /* The turf as it is drawn. Greens, fairways and mats lie a little over the
       ground the ball rolls on (render.js, rollBall lifts the ball by the same),
       and a low sun makes six times that of it along the ground: a shade laid
       on the ground itself lay well away from the ball and the shoes. */
    var _topHole = null, _top = null, _tips = null;
    function turf(hole) {
        if (hole !== _topHole) {
            _topHole = hole;
            var ground = DW.footGround(hole), cup = hole.cup, wide = G3.holeR(hole) * 1.05;
            _top = function (x, z, y) {
                // The green has a hole cut in it: over that it is as high as at the
                // rim, not the ground below, which a shade laid there folded down to.
                var cx = cup ? x - cup.x : 9, cz = cup ? z - cup.z : 9, off = Math.hypot(cx, cz);
                if (off < wide) {
                    x = off > 1e-6 ? cup.x + cx * wide / off : cup.x + wide;
                    z = off > 1e-6 ? cup.z + cz * wide / off : cup.z;
                }
                var g = ground(x, z, y), t = g === null ? null : G3.physics.surfaceUnder(hole, x, z, y + 1.2 * R.look);
                return t && t.pad.inlay ? g + (t.pad.mat ? 0.047 : DW.discLift(t.pad)) : g;
            };
            // …and on the tips of the grass there: seen from far off, along the
            // ground, blades hide whatever lies between them.
            _tips = function (x, z, y) {
                var g = _top(x, z, y), t = g === null ? null : G3.physics.surfaceUnder(hole, x, z, y + 1.2 * R.look);
                return t && !t.pad.mat && !t.pad.teeGrass && t.pad.kind !== 'green' ? g + (DW.SHELL_HEIGHT[t.pad.kind] || 0) : g;
            };
        }
        return _top;
    }

    /* The patch on the ground: a strip from `back` before the point under the
       caster to `len` past it, away from the sun, `half` either side. Laid
       again only when it has moved. */
    function lay(m, x, y, z, half, back, len, ground, rise) {
        var S = R.sunDir, h = Math.hypot(S.x, S.z) || 1, ax = -S.x / h, az = -S.z / h;
        var was = m.userData.was, key = [x, y, z, half, back, len, ax, az, rise || 0], i, j, k = 0;
        if (was && m.userData.ground === ground && key.every(function (v, n) { return Math.abs(v - was[n]) < 0.002; })) return;
        m.userData.was = key; m.userData.ground = ground;
        var p = m.geometry.attributes.position, al = m.geometry.attributes.along, nx = m.userData.nx, nz = m.userData.nz;
        for (j = 0; j <= nz; j++) {
            var t = -back + (len + back) * j / nz;
            for (i = 0; i <= nx; i++, k++) {
                var s = half * (2 * i / nx - 1), px = x + ax * t - az * s, pz = z + az * t + ax * s, py = ground(px, pz, y);
                p.setXYZ(k, px, (py === null || Math.abs(py - y) > 1.5 ? y : py + (rise || 0)) + LIFT, pz);
                al.setX(k, t);
            }
        }
        p.needsUpdate = al.needsUpdate = true;
    }

    function aim(m, x, y, z) {
        var S = R.sunDir, h = Math.hypot(S.x, S.z) || 1, u = m.material.uniforms;
        u.uMid.value.set(x, y, z);
        u.uSun.value.copy(S);
        u.uRight.value.set(S.z / h, 0, -S.x / h);
        u.uUp.value.set(-S.y * S.x / h, h, -S.y * S.z / h);
    }

    // The golfer and the club in hand, white on black, as the sun sees them.
    function shoot(F, m, root) {
        var gl = R.renderer, u = m.material.uniforms, S = R.sunDir, rt = m.userData.rt;
        if (!F.cam) {
            F.cam = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, 0.1, 8);
            F.cam.layers.enableAll();
            F.white = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false, side: THREE.DoubleSide, depthTest: false });
            F.white2 = F.white.clone(); F.white2.skinning = true;
            F.none = new THREE.MeshBasicMaterial({ visible: false });
        }
        if (!rt) {
            // The flagstick is a tenth as thick as an arm: twice the texels.
            var size = m === F.pin ? SIZE * 2 : SIZE;
            rt = m.userData.rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
            if (m === F.man) F.rt = rt;
            u.uMap.value = rt.texture;
        }
        F.cam.position.copy(u.uMid.value).addScaledVector(S, 4);
        F.cam.up.copy(u.uUp.value);
        F.cam.lookAt(u.uMid.value);
        F.cam.updateMatrixWorld(true);
        var kept = F.kept, n = 0, i;
        root.traverse(function (o) {
            if (!o.material) return;
            kept[n++] = o; kept[n++] = o.material;
            o.material = casts(o) ? (o.isSkinnedMesh ? F.white2 : F.white) : F.none;
        });
        var target = gl.getRenderTarget(), alpha = gl.getClearAlpha(), auto = gl.autoClear;
        gl.getClearColor(_clear);
        try {
            gl.autoClear = true;
            gl.setClearColor(0x000000, 1);
            gl.setRenderTarget(rt);
            gl.render(root, F.cam);
        } finally {
            for (i = 0; i < n; i += 2) kept[i].material = kept[i + 1];
            kept.length = 0;
            gl.setRenderTarget(target);
            gl.setClearColor(_clear, alpha);
            gl.autoClear = auto;
        }
    }
    var _clear = new THREE.Color();

    /* They leave the sun's own map, where they were drawn for nothing: that
       pays for this drawing. What they said before is kept in `shade`, which
       golfer.js also writes as the golfer comes up out of the ground. */
    function casts(o) {
        if (!o.isMesh) return false;
        if (o.userData.shade === undefined) o.userData.shade = o.castShadow;
        return o.userData.shade;
    }
    function mute(root, off) {
        root.traverse(function (o) { if (o.isMesh) { var c = casts(o); o.castShadow = off ? false : c; } });
    }

    // The trees of a made-up long hole stand on roots as a real course's do (render-roots.js).
    function madeRoots(world, root, dt) {
        var hole = R.hole, on = !!(hole && !hole.estate && hole.pads && R.crownsTogether && R.stems && R.stems.length && !R.bay && !R.live);
        if (!on) { DW.stepRoots(false); return; }
        DW.stepRoots(true, hole, dt, R.ball && R.ball.visible && world && !world.sunk ? R.ball.position : null, root && root.visible ? root.position : null);
    }

    /* Every frame, after the golfer is posed. `rest` is a frame the sun's own
       map sits out (render.js shadowRests): the golfer's does too. */
    function stepFigure(dt, world, rest) {
        var F = R.figure, hole = R.hole;
        if (!F) return;
        var root = G3.bag && G3.bag.addressRoot && G3.bag.addressRoot(), S = R.sunDir;
        var on = !!(hole && hole.estate && !R.bay && !R.live && !R.fold.on && R.sun && S.y > 0.02 && world && world.ball && DW.footGround(hole));
        var man = on && root, ball = on && R.ball && R.ball.visible && !world.sunk;
        if (root && !man) mute(root, false);
        if (!on) { F.man.visible = F.ball.visible = F.pin.visible = false; if (R.pin) mute(R.pin, false); stepFeet(false, hole, 0); madeRoots(world, root, dt); DW.stepForest(false); DW.stepRough(false); return; }
        var ground = turf(hole), slope = Math.hypot(S.x, S.z) / S.y;
        // As much as the sun has of the light: under a cloud there is little to take.
        var dark = DARK * Math.min(1, (R.sun.userData.base || R.sun.intensity) / 0.9);
        stepFeet(true, hole, dark);
        if (R.ball && R.ball.visible) hideBall.set(R.ball.position.x, R.ball.position.y, R.ball.position.z, R.ball.scale.x * G3.CONFIG.BALL_R);
        else hideBall.w = 0;
        DW.stepRoots(true, hole, dt, ball ? R.ball.position : null, man ? root.position : null);
        DW.stepForest(true, hole, dt, ball ? R.ball.position : null, man ? root.position : null);
        DW.stepRough(true, hole, R.roughTheme, man ? root.position : null);
        if (man) {
            var p = root.position;
            // Lying down to read a putt they reach further back, which may be towards the sun.
            lay(F.man, p.x, p.y, p.z, HALF, G3.bag.address.reading() ? 0.5 : 0.3, Math.min(FAR, TALL * slope) + 0.3, ground);
            aim(F.man, p.x, p.y + 0.25, p.z);
            // In over a third of a second, once the golfer is out of the ground.
            var up01 = G3.bag.addressMan().userData.shade === false ? 0 : 1;
            F.in01 = Math.max(0, Math.min(up01, (F.man.visible ? F.in01 : 0) + (dt || 0) * 3));
            F.man.material.uniforms.uDark.value = dark * F.in01;
            if (!rest || !F.man.visible) shoot(F, F.man, root);
            mute(root, true);
        }
        F.man.visible = !!man;
        if (ball) {
            var b = R.ball.position, r = R.ball.scale.x * G3.CONFIG.BALL_R, y = ground(b.x, b.z, b.y);
            // On the closed floor of the grass the ball is drawn on (render.js, turfLift).
            var lie = y === null ? null : G3.physics.surfaceUnder(hole, b.x, b.z, b.y);
            var rise = lie ? lie.y + G3.render.turfLift(lie, b.x, b.z) - y : 0;
            if (y !== null) y += rise;
            // Its middle over the turf: a radius when it lies there, and then
            // the shade starts right under it.
            var high = y === null ? 9 : Math.max(r, b.y - y);
            // Down in the cup it has none on the grass.
            if (high > 2 || b.y < y) ball = false;
            else {
                // Down a slope the shade falls further on and is drawn out by as much.
                var way = high * slope, h = Math.hypot(S.x, S.z) || 1, gx, gz, gy, k = 1;
                for (var n = 0; n < 4; n++) {
                    gx = b.x - S.x / h * way; gz = b.z - S.z / h * way; gy = ground(gx, gz, b.y);
                    if (gy === null) { gy = y; break; }
                    gy += rise;
                    if (n < 3) { k = Math.max(0.5, Math.min(3, (high + y - gy) / high)); way = high * k * slope; }
                }
                var long = r * (1 + 1.4 * slope * Math.max(1, k * 1.2));
                // Room for the dark right under it, back at the ball.
                lay(F.ball, gx, gy, gz, r * 3, Math.max(long * 1.35, way + r * 3), Math.max(long * 1.35, r * 3 - way), ground, rise);
                F.ball.material.uniforms.uTouch.value = 0.7 * Math.max(0, 1 - (high - r) / (4 * r));
                aim(F.ball, b.x, b.y, b.z);
                F.ball.material.uniforms.uBall.value = r;
                F.ball.material.uniforms.uDark.value = dark;
            }
        }
        F.ball.visible = !!ball;
        stepPin(F, hole, rest, ground, slope, dark);
    }

    /* The flagstick and the cloth, from the cup, the way the golfer is done.
       A stick is a seventh of a texel in the sun's map (the owner: "The flag
       has no shadow?"). The line is thin and softens on its way out, so it
       never reads as a line to putt along, and it goes with distance before
       it is no longer drawn. */
    var PIN_NEAR = 34, PIN_FAR = 48;
    function stepPin(F, hole, rest, ground, slope, dark) {
        var pin = R.pin, m = F.pin, was = m.visible;
        m.visible = false;
        if (!pin || !hole.cup) return;
        var far = pin.position.distanceTo(R.camera.position);
        if (!pin.visible || far > PIN_FAR) return;
        // Level with the lip across the cup, whose floor and dished edge bent the line.
        if (F.lipOf !== ground) {
            F.lipOf = ground;
            F.lip = function (px, pz, y) {
                var dx = px - hole.cup.x, dz = pz - hole.cup.z, d = Math.hypot(dx, dz), out = (R.cupR || 0.05) * 1.6;
                if (d >= out) return ground(px, pz, y);
                var g = ground(hole.cup.x + (d ? dx / d : 1) * out, hole.cup.z + (d ? dz / d : 0) * out, y);
                return g === null ? null : R.cupTop + (g - R.cupTop) * d / out;
            };
        }
        var x = pin.position.x, z = pin.position.z, y = R.cupTop, top = pin.userData.top * pin.scale.y;
        // How far a putt has lifted it (render.js, frame): the shade goes that much further.
        var rise = Math.max(0, pin.position.y - pin.userData.seat);
        // Lifted right out of the cup (the celebration), it has left its shade behind.
        if (rise > Math.max(top * 0.15, G3.CONFIG.REAL_PIN.LIFT * pin.scale.y * 1.01)) return;
        lay(m, x, y, z, HALF * 0.55, 0, Math.min(FAR, (top + rise) * slope) + 0.2, F.lip);
        aim(m, x, y + top * 0.5, z);
        m.material.uniforms.uDark.value = dark * Math.max(0, Math.min(1, (PIN_FAR - far) / (PIN_FAR - PIN_NEAR)));
        // A pin sliding back into its cup moves on after the ball is at rest.
        if (!rest || !was || F.pinY !== pin.position.y) {
            F.pinY = pin.position.y;
            /* A half-inch pole is under a texel wide and stands on the line
               between two of them, so it was in neither: a cloth's shade with
               no pole. For the shot it is thick enough for both. */
            var pole = R.flagPole, own = pole.scale.x, thick = Math.max(own, 0.75 * HALF / SIZE / (G3.CONFIG.REAL_M.POLE * pin.scale.x));
            pole.scale.x = pole.scale.z = thick;
            pin.updateMatrixWorld(true);
            shoot(F, m, pin);
            pole.scale.x = pole.scale.z = own;
            pole.updateMatrixWorld(true);
        }
        mute(pin, true);
        m.visible = true;
    }
})(window.G3);
