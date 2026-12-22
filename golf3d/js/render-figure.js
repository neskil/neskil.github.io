/* The shade of the golfer and the ball on a real course. The sun's shadow map
   covers ninety units there and a golfer is a third of one, thinner than the
   map's bias, so it never showed one. Drawing the map finer would cost every
   tree again; this draws the golfer alone, from the sun, into a small texture
   of its own, and lays it on the ground as one patch that follows the turf.
   The ball needs no texture: from anywhere, its shade is a disc. */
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
    var LIFT = 0.015;         // onto the grass, which stands over the ground the ball rolls on
    var ACROSS = 6, ALONG = 26;

    var VS = [
        'uniform vec3 uMid; uniform vec3 uRight; uniform vec3 uUp;',
        'attribute float along;',
        'varying vec2 vAt; varying float vAlong;',
        '#include <common>',
        '#include <shadowmap_pars_vertex>',
        'void main() {',
        '    #include <beginnormal_vertex>',
        '    #include <defaultnormal_vertex>',
        '    #include <begin_vertex>',
        '    #include <worldpos_vertex>',
        '    #include <shadowmap_vertex>',
        '    vec3 d = worldPosition.xyz - uMid;',
        '    vAt = vec2(dot(d, uRight), dot(d, uUp)); vAlong = along;',
        '    vec4 mv = viewMatrix * worldPosition;',
        // Towards the eye by the depth of the grass, which moves nothing on the screen.
        '    mv.xyz *= 1.0 - min(0.5, 0.09 / max(0.001, length(mv.xyz)));',
        '    gl_Position = projectionMatrix * mv;',
        '}'].join('\n');
    var FS = [
        'uniform sampler2D uMap; uniform float uHalf; uniform float uBall; uniform float uDark;',
        'varying vec2 vAt; varying float vAlong;',
        '#include <common>',
        '#include <packing>',
        '#include <bsdfs>',
        '#include <lights_pars_begin>',
        '#include <shadowmap_pars_fragment>',
        '#include <shadowmask_pars_fragment>',
        'float at(vec2 p) { return texture2D(uMap, p / (2.0 * uHalf) + 0.5).r; }',
        'void main() {',
        '    float s;',
        '    if (uBall > 0.0) s = 1.0 - smoothstep(uBall * 0.7, uBall * 1.25, length(vAt));',
        '    else {',
        // Softer the further it falls from what casts it.
        '        float r = 0.004 + 0.007 * max(0.0, vAlong);',
        '        s = (at(vAt) * 2.0 + at(vAt + vec2(r, 0.0)) + at(vAt - vec2(r, 0.0)) + at(vAt + vec2(0.0, r)) + at(vAt - vec2(0.0, r))',
        '            + at(vAt + 0.7 * r) + at(vAt - 0.7 * r) + at(vAt + vec2(0.7, -0.7) * r) + at(vAt + vec2(-0.7, 0.7) * r)) * 0.1;',
        '    }',
        '    s *= uDark;',
        '    if (s < 0.004) discard;',
        // Nothing to take away where a tree already stands in the light.
        '    gl_FragColor = vec4(0.0, 0.0, 0.0, s * getShadowMask());',
        '}'].join('\n');

    function patch(ball) {
        var nx = ball ? 2 : ACROSS, nz = ball ? 4 : ALONG, g = new THREE.PlaneBufferGeometry(1, 1, nx, nz);
        var n = g.attributes.position.count, up = g.attributes.normal, i;
        for (i = 0; i < n; i++) up.setXYZ(i, 0, 1, 0);
        g.setAttribute('along', new THREE.BufferAttribute(new Float32Array(n), 1));
        g.attributes.position.setUsage(THREE.DynamicDrawUsage);
        var u = THREE.UniformsUtils.clone(THREE.UniformsLib.lights);
        u.uMap = { value: null }; u.uHalf = { value: HALF }; u.uBall = { value: 0 }; u.uDark = { value: 0 };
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
        R.figure = { man: patch(false), ball: patch(true), rt: null, cam: null, white: null, white2: null, in01: 0, none: null, kept: [] };
        scene.add(R.figure.man, R.figure.ball);
    }

    /* The patch on the ground: a strip from `back` before the point under the
       caster to `len` past it, away from the sun, `half` either side. Laid
       again only when it has moved. */
    function lay(m, x, y, z, half, back, len, ground) {
        var S = R.sunDir, h = Math.hypot(S.x, S.z) || 1, ax = -S.x / h, az = -S.z / h;
        var was = m.userData.was, key = [x, y, z, half, back, len, ax, az], i, j, k = 0;
        if (was && m.userData.ground === ground && key.every(function (v, n) { return Math.abs(v - was[n]) < 0.002; })) return;
        m.userData.was = key; m.userData.ground = ground;
        var p = m.geometry.attributes.position, al = m.geometry.attributes.along, nx = m.userData.nx, nz = m.userData.nz;
        for (j = 0; j <= nz; j++) {
            var t = -back + (len + back) * j / nz;
            for (i = 0; i <= nx; i++, k++) {
                var s = half * (2 * i / nx - 1), px = x + ax * t - az * s, pz = z + az * t + ax * s, py = ground(px, pz, y);
                p.setXYZ(k, px, (py === null || Math.abs(py - y) > 1.5 ? y : py) + LIFT, pz);
                al.setX(k, t);
            }
        }
        p.needsUpdate = al.needsUpdate = true;
    }

    function aim(m, x, y, z) {
        var S = R.sunDir, h = Math.hypot(S.x, S.z) || 1, u = m.material.uniforms;
        u.uMid.value.set(x, y, z);
        u.uRight.value.set(S.z / h, 0, -S.x / h);
        u.uUp.value.set(-S.y * S.x / h, h, -S.y * S.z / h);
    }

    // The golfer and the club in hand, white on black, as the sun sees them.
    function shoot(F, root) {
        var gl = R.renderer, u = F.man.material.uniforms, S = R.sunDir;
        if (!F.rt) {
            F.rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
            F.cam = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, 0.1, 8);
            F.cam.layers.enableAll();
            F.white = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false, side: THREE.DoubleSide, depthTest: false });
            F.white2 = F.white.clone(); F.white2.skinning = true;
            F.none = new THREE.MeshBasicMaterial({ visible: false });
            u.uMap.value = F.rt.texture;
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
            gl.setRenderTarget(F.rt);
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

    /* Every frame, after the golfer is posed. `rest` is a frame the sun's own
       map sits out (render.js shadowRests): the golfer's does too. */
    function stepFigure(dt, world, rest) {
        var F = R.figure, hole = R.hole;
        if (!F) return;
        var root = G3.bag && G3.bag.addressRoot && G3.bag.addressRoot(), S = R.sunDir;
        var on = !!(hole && hole.estate && !R.bay && !R.live && !R.fold.on && R.sun && S.y > 0.02 && world && world.ball && DW.footGround(hole));
        var man = on && root, ball = on && R.ball && R.ball.visible && !world.sunk;
        if (root && !man) mute(root, false);
        if (!on) { F.man.visible = F.ball.visible = false; return; }
        var ground = DW.footGround(hole), slope = Math.hypot(S.x, S.z) / S.y;
        // As much as the sun has of the light: under a cloud there is little to take.
        var dark = DARK * Math.min(1, (R.sun.userData.base || R.sun.intensity) / 0.9);
        if (man) {
            var p = root.position;
            lay(F.man, p.x, p.y, p.z, HALF, 0.3, Math.min(FAR, TALL * slope) + 0.3, ground);
            aim(F.man, p.x, p.y + 0.25, p.z);
            // In over a third of a second, once the golfer is out of the ground.
            var up01 = G3.bag.addressMan().userData.shade === false ? 0 : 1;
            F.in01 = Math.max(0, Math.min(up01, (F.man.visible ? F.in01 : 0) + (dt || 0) * 3));
            F.man.material.uniforms.uDark.value = dark * F.in01;
            if (!rest || !F.man.visible) shoot(F, root);
            mute(root, true);
        }
        F.man.visible = !!man;
        if (ball) {
            var b = R.ball.position, r = R.ball.scale.x * G3.CONFIG.BALL_R, y = ground(b.x, b.z, b.y);
            var high = y === null ? 9 : b.y - y;
            if (high > 2) ball = false;
            else {
                var way = high * slope, h = Math.hypot(S.x, S.z) || 1, gx = b.x - S.x / h * way, gz = b.z - S.z / h * way, gy = ground(gx, gz, b.y);
                if (gy === null) gy = y;
                lay(F.ball, gx, gy, gz, r * 1.4, r * (1 + 1.4 * slope), r * (1 + 1.4 * slope), ground);
                aim(F.ball, b.x, b.y, b.z);
                F.ball.material.uniforms.uBall.value = r;
                F.ball.material.uniforms.uDark.value = dark;
            }
        }
        F.ball.visible = !!ball;
    }
})(window.G3);
