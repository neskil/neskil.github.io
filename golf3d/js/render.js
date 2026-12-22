/* The course, in three.js. The simulation never appears in here and this
   file never decides anything about a shot — it is handed a world and a
   camera intent and it draws them.

   Two rules keep the picture honest:

   - A moving wall's mesh is placed from physics.wallBox(), the same function
     the collision solver calls. A blade you can see and a blade you can hit
     therefore cannot drift apart, however the movement is later retuned.
   - The pads are drawn from the same rectangles the ball rolls on, sheared by
     the same gradient, so what looks like a ramp is a ramp.

   The three files next to this one are the three jobs it is not doing:
   themes.js is the palette, textures.js draws every canvas the game uses (and
   owns the rule that keeps one grass serving a whole course), and shaders.js
   holds the sky and the water, which are the two places where the answer is
   GLSL rather than a material property. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;
    var P = G3.physics;

    /* The palettes live in themes.js, the procedural textures in
       textures.js and the two hand-written shaders in shaders.js. What is
       left in here is the part that actually builds a hole. */
    var TX = G3.textures;
    var SH = G3.shaders;
    var DW = G3.draw;
    var R = DW.R;

    // Used by the other drawing files.
    DW.keptOff = keptOff;
    DW.burst = burst;
    DW.celeLenses = celeLenses;
    DW.sunShadowBounds = sunShadowBounds;
    DW.updateCullChunks = updateCullChunks;
    DW.buildInstancedChunks = buildInstancedChunks;
    DW.updateInstCull = updateInstCull;
    DW.mergeStaticGroup = mergeStaticGroup;
    DW.mergePlacedGeos = mergePlacedGeos;
    DW.stand = stand;
    DW.roundRailGeo = roundRailGeo;
    DW.addSails = addSails;
    DW.waterMaterial = waterMaterial;
    DW.autoRung = autoRung;

    /* ── soft shadows, and how much of them a tier gets (v1.328.0) ────────

       The sun's shadow was asked to be soft — `radius` was set from the
       cloud, sharp on a clear day and broad under overcast — and never was:
       three.js r128's PCFSoftShadowMap is a fixed 2×2 bilinear filter that
       does not read `radius` at all. Only the plain PCF filter reads it, and
       its seventeen taps on a square grid show as stacked copies of the edge
       once the radius is more than a texel or two.

       So the PCF branch of three.js's shadow chunk is replaced, once, before
       anything is compiled: twelve taps on a Poisson disc, the disc turned
       per pixel by interleaved gradient noise. A wide penumbra comes out as
       one smooth gradient with a fine grain in it — which postfx's own grain
       already covers — for fewer taps than the grid it replaces. The type is
       set once and never changed, because a change of shadow type recompiles
       every lit program in the scene; everything a tier changes is a uniform
       (the radius) or the size of the map (a new texture, no new shader). */
    function softShadowChunk() {
        var src = THREE.ShaderChunk.shadowmap_pars_fragment;
        if (!src || src.indexOf('g3PoissonShadow') >= 0) return !!src;
        var a = src.indexOf('#if defined( SHADOWMAP_TYPE_PCF )');
        var b = src.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )', a);
        if (a < 0 || b < 0) return false;
        var taps = [[-0.326, -0.406], [-0.840, -0.074], [-0.696, 0.457], [-0.203, 0.621],
            [0.962, -0.195], [0.473, -0.480], [0.519, 0.767], [0.185, -0.893],
            [0.507, 0.064], [0.896, 0.412], [-0.322, -0.933], [-0.792, -0.598]];
        var body = ['#if defined( SHADOWMAP_TYPE_PCF )',
            '      // g3PoissonShadow (render.js softShadowChunk)',
            '      vec2 g3Texel = shadowRadius / shadowMapSize;',
            '      float g3Ang = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));',
            '      float g3C = cos(g3Ang), g3S = sin(g3Ang);',
            '      mat2 g3Rot = mat2(g3C, g3S, -g3S, g3C);',
            '      shadow = 0.0;'];
        taps.forEach(function (t) {
            body.push('      shadow += texture2DCompare( shadowMap, shadowCoord.xy + g3Rot * vec2(' +
                t[0].toFixed(3) + ', ' + t[1].toFixed(3) + ') * g3Texel, shadowCoord.z );');
        });
        body.push('      shadow *= ' + (1 / taps.length).toFixed(6) + ';');
        THREE.ShaderChunk.shadowmap_pars_fragment = src.slice(0, a) + body.join('\n') + '\n    ' + src.slice(b);
        return true;
    }

    /* The shadow map's size and how soft its edge is, for the tier in force:
       a fixed preset's own (CONFIG.QUALITY_TIERS → shadow, shadowSoft), or
       Auto's current rung's. Softness is in world terms — the radius is
       scaled by the map size so a smaller map is not a blurrier one. */
    function shadowFor() {
        var T = C.QUALITY_TIERS && C.QUALITY_TIERS[R.quality], size = 2048, soft = 1;
        if (T && R.quality !== 'auto') {
            size = T.shadow || size; soft = T.shadowSoft === undefined ? soft : T.shadowSoft;
        } else if (R.autoStep !== undefined && C.QUALITY_AUTO) {
            var r = autoRung();
            size = r.shadow || size; soft = r.shadowSoft === undefined ? soft : r.shadowSoft;
        }
        var cap = R.renderer && R.renderer.capabilities ? R.renderer.capabilities.maxTextureSize : 4096;
        return { size: Math.min(size, cap || 4096), soft: soft };
    }

    function syncShadow() {
        var sun = R.sun;
        if (!sun || !sun.shadow) return;
        var f = shadowFor();
        if (sun.shadow.mapSize.x !== f.size) {
            sun.shadow.mapSize.set(f.size, f.size);
            // three.js only makes the map when there is none: drop it and the
            // next frame's shadow pass builds it at the new size.
            if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
        }
        sun.shadow.radius = (R.sunSoft || 2) * f.soft * f.size / 2048;
    }

    /* A mesh the live world stands in for (R.ghosts, R.veils): marked when
       it is listed, so nothing that shows and hides shells by distance or
       quality turns it back on while the world is drawn. */
    function liveHidden(o) {
        if (o) o.userData.liveHidden = true;
        return o;
    }
    function keptOff(o) {
        return !!(R.live && o && o.userData.liveHidden);
    }

    function syncShellLayers() {
        var want = DW.shellCountFor(), i, sh;
        for (i = 0; i < R.shells.length; i++) {
            sh = R.shells[i];
            if (sh && sh.mesh && sh.layer !== undefined) {
                sh.mesh.visible = sh.layer < want && !keptOff(sh.mesh);
            }
        }
    }

    function init(canvas) {
        /* The canvas is not antialiased where the picture reaches it through
           postfx.js — which is every WebGL2 device. The course is drawn into
           that file's own multisampled buffer, and all that is ever drawn on
           the canvas itself is one full-screen triangle with no edge in it;
           an antialiased canvas under that was a second multisampled buffer
           the size of the screen, and a resolve of it every frame, smoothing
           nothing. So the WebGL2 context is asked for by hand, without it
           (three.js would otherwise ask with the one flag for both kinds). A
           device with only WebGL1 has no multisampled buffer to draw into
           and keeps the canvas's antialiasing, as before. */
        var gl2 = null;
        try {
            if (G3.postfx && THREE.WebGLMultisampleRenderTarget && window.WebGL2RenderingContext) {
                gl2 = canvas.getContext('webgl2', {
                    alpha: false, depth: true, stencil: true, antialias: false,
                    premultipliedAlpha: true, preserveDrawingBuffer: false,
                    powerPreference: 'high-performance'
                });
            }
        } catch (e) { gl2 = null; }
        /* 'high-performance' asks for the strongest GPU the machine has: on a
           laptop with a built-in and a discrete chip, the browser otherwise
           tends to pick the built-in one to save battery. Phones have one GPU,
           so there it changes nothing. */
        R.renderer = gl2
            ? new THREE.WebGLRenderer({ canvas: canvas, context: gl2, antialias: false, alpha: false })
            : new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
        R.renderer.setPixelRatio(DW.dprFor());
        R.renderer.shadowMap.enabled = true;
        // The soft filter (softShadowChunk) rides on the PCF branch; if the
        // chunk could not be patched, the stock soft filter as before.
        R.renderer.shadowMap.type = softShadowChunk() ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
        if (THREE.sRGBEncoding !== undefined) R.renderer.outputEncoding = THREE.sRGBEncoding;

        /* The picture goes through postfx.js if the context will have it, and
           straight to the canvas if it will not. Everything downstream of here
           is written so that either is a complete game: the grade is the last
           word on how a hole looks, not the only word. */
        R.fx = G3.postfx ? G3.postfx.init(R.renderer) : false;
        if (G3.postfx && G3.postfx.setQuality) G3.postfx.setQuality(R.quality);
        syncLiveScale();

        R.scene = new THREE.Scene();
        R.scene.matrixAutoUpdate = false;
        R.scene.updateMatrixWorld(true);
        R.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 400);
        // The bag draws on a layer of its own (bag.js LAYER); the camera looks
        // at it as well as the course, except in the picker's split pass.
        R.camera.layers.enable(1);

        // The surface textures are shared and live in textures.js; this is
        // the point where the context is known, and the anisotropy limit with
        // it, so it is where they are allowed to exist.
        TX.prepare(R.renderer);

        buildBall();
        buildAim();
        buildMarkers();
        buildTrail();
        buildTracer();
        buildParticles();
        buildCelebration();
        if (G3.sandfx) G3.sandfx.build(R.scene);
        if (G3.groundfx) G3.groundfx.build(R.scene);
        if (G3.bag) G3.bag.build(R.scene);

        R.ready = true;
        resize();
        return R;
    }

    /* Shared WebGL2 context hand-off between golf3d (three.js r128) and
       backdrop.mjs (Portals three.js r170). Whenever the other renderer ran
       WebGL commands (a live-world frame or an async background prepare slice),
       the incoming renderer unbinds any active VAO and resets its cached
       WebGLState / WebGLBindingStates before drawing or compiling. */
    var glOwner = 'golf';
    function claimGL(who, renderer) {
        if (glOwner === who) return;
        if (renderer) {
            var gl = renderer.getContext();
            if (gl && gl.bindVertexArray) gl.bindVertexArray(null);
            if (renderer.resetState) renderer.resetState();
        }
        glOwner = who;
    }

    function resize() {
        if (!R.ready) return;
        claimGL('golf', R.renderer);
        var el = R.renderer.domElement;
        var w = el.clientWidth || el.width, h = el.clientHeight || el.height;
        R.cssW = w;
        R.cssH = h;
        R.renderer.setPixelRatio(DW.dprFor());
        R.renderer.setSize(w, h, false);
        R.camera.aspect = w / Math.max(1, h);
        R.camera.updateProjectionMatrix();
        if (G3.sandfx) G3.sandfx.resize(h * R.renderer.getPixelRatio());
        if (G3.groundfx) G3.groundfx.resize(h * R.renderer.getPixelRatio());
        if (R.fx) {
            var dpr = R.renderer.getPixelRatio();
            G3.postfx.resize(w * dpr, h * dpr);
        }
    }

    /* ── persistent objects ─────────────────────────────────────────────── */

    var BALL_MODES = {
        tour: 0, optic: 1, matte: 2, triple: 3, divide: 4,
        pix: 5, truvis: 6, splatter: 7, camo: 8, carbon: 9,
        rainbow: 10, holo: 11, magma: 12, cyber: 13,
        featherie: 14, aurora: 15,
        tennis: 16, beach: 17, basketball: 18, baseball: 19,
        eightball: 20, football: 21, bowling: 22, disco: 23,
        plasma: 24,
        volley: 25, cricket: 26, circuit: 27, lavalamp: 28, chrome: 29,
        moon: 30
    };

    function makeBallBundle() {
        var u = {
            uGbTime: { value: 0 },
            uGbMode: { value: 0 },
            uGbTint: { value: new THREE.Color(1, 1, 1) },
            uGbSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.4) },
            uGbSkyTop: { value: new THREE.Color(0x3f93cf) },
            // Shared uniforms for glass & singularity ShaderMaterials
            time: { value: 0 },
            sunDir: { value: new THREE.Vector3(0.4, 0.8, 0.4) },
            sunColour: { value: new THREE.Color(0xfff3dc) },
            skyTop: { value: new THREE.Color(0x3f93cf) },
            skyColour: { value: new THREE.Color(0xc9e8f7) },
            fogColour: { value: new THREE.Color(0xc9e8f7) },
            fogNear: { value: 30 },
            fogFar: { value: 140 },
            tint: { value: new THREE.Color(1, 1, 1) }
        };
        var phong = new THREE.MeshPhongMaterial({
            color: 0xffffff,
            shininess: 85,
            specular: 0xd0d8de
        });
        if (SH.BALL_VS_HEAD && SH.BALL_FS_HEAD) {
            // The dimples ask how much ball a pixel covers (`fwidth`): core in
            // WebGL 2, an extension to declare in WebGL 1.
            phong.extensions = { derivatives: true };
            phong.userData.gbMode = 0;
            phong.onBeforeCompile = function (shader) {
                shader.uniforms.uGbTime = u.uGbTime;
                shader.uniforms.uGbMode = u.uGbMode;
                shader.uniforms.uGbTint = u.uGbTint;
                shader.uniforms.uGbSunDir = u.uGbSunDir;
                shader.uniforms.uGbSkyTop = u.uGbSkyTop;
                var bs = SH.ballShader ? SH.ballShader(phong.userData.gbMode | 0) : { head: SH.BALL_FS_HEAD, color: SH.BALL_FS_COLOR };
                shader.vertexShader = SH.BALL_VS_HEAD +
                    shader.vertexShader.replace('#include <begin_vertex>', SH.BALL_VS_BODY);
                shader.fragmentShader = bs.head +
                    shader.fragmentShader
                        .replace('#include <color_fragment>', bs.color)
                        .replace('#include <normal_fragment_maps>', SH.BALL_FS_NORMAL)
                        .replace('#include <emissivemap_fragment>', SH.BALL_FS_EMISSIVE);
            };
            phong.customProgramCacheKey = function () { return 'golfball-phong-v3-' + (phong.userData.gbMode | 0); };
        } else {
            phong.bumpMap = TX.dimple;
            phong.bumpScale = 0.012;
        }
        /* What the ball wears while its own program is still compiling
           (`userData.late`, buildBall): a white ball with drawn dimples,
           which is all the shader above is on most balls anyway. */
        var plain = phong.onBeforeCompile === THREE.Material.prototype.onBeforeCompile ? phong :
            new THREE.MeshPhongMaterial({ color: 0xffffff, shininess: 85, specular: 0xd0d8de,
                bumpMap: TX.dimple, bumpScale: 0.012 });

        var glass = SH.BALL_GLASS_VS && SH.BALL_GLASS_FS ? new THREE.ShaderMaterial({
            uniforms: u,
            vertexShader: SH.BALL_GLASS_VS,
            fragmentShader: SH.BALL_GLASS_FS,
            transparent: true,
            extensions: { derivatives: true }
        }) : phong;

        var voidMat = SH.BALL_VOID_VS && SH.BALL_VOID_FS ? new THREE.ShaderMaterial({
            uniforms: u,
            vertexShader: SH.BALL_VOID_VS,
            fragmentShader: SH.BALL_VOID_FS,
            extensions: { derivatives: true }
        }) : phong;

        return { phong: phong, plain: plain, glass: glass, voidMat: voidMat, uniforms: u };
    }

    function applyBallStyleTo(mesh, bundle, styleId, tintHex) {
        if (!mesh || !bundle) return;
        var def = G3.ballById ? G3.ballById(styleId) : null;
        var modeName = def ? def.mode : 'tour';
        var u = bundle.uniforms;
        if (tintHex !== undefined && tintHex !== null) {
            u.uGbTint.value.setHex(tintHex);
            u.tint.value.setHex(tintHex);
        }
        if (modeName === 'glass') {
            mesh.material = bundle.glass;
            return;
        }
        if (modeName === 'singularity') {
            mesh.material = bundle.voidMat;
            return;
        }
        mesh.material = bundle.phong.userData.late ? bundle.plain : bundle.phong;
        var modeNum = BALL_MODES[modeName] !== undefined ? BALL_MODES[modeName] : 0;
        u.uGbMode.value = modeNum;
        if (bundle.phong.userData.gbMode !== modeNum) {
            bundle.phong.userData.gbMode = modeNum;
            bundle.phong.needsUpdate = true;
        }
        // Surface finish per material family: velvet matte vs tour urethane vs holo/carbon clearcoat
        if (modeName === 'featherie') {
            bundle.phong.shininess = 14;
            bundle.phong.specular.setHex(0x4a3a2a);
        } else if (modeName === 'matte' || modeName === 'camo') {
            bundle.phong.shininess = 22;
            bundle.phong.specular.setHex(0x6e736b);
        } else if (modeName === 'plasma' || modeName === 'lavalamp') {
            // Glass round a lamp: a highlight that does not outshine the core.
            bundle.phong.shininess = 140;
            bundle.phong.specular.setHex(0x5a4a70);
        } else if (modeName === 'chrome') {
            // A mirror: its own reflection is the colour; this is the sun's pin of light on it.
            bundle.phong.shininess = 320;
            bundle.phong.specular.setHex(0xffffff);
        } else if (modeName === 'cricket') {
            // Polished leather: a soft, warm shine.
            bundle.phong.shininess = 70;
            bundle.phong.specular.setHex(0x7a5a5a);
        } else if (modeName === 'circuit') {
            bundle.phong.shininess = 60;
            bundle.phong.specular.setHex(0x9aa59a);
        } else if (modeName === 'moon') {
            // Painted armour plate: a dull metal sheen, not a polish.
            bundle.phong.shininess = 34;
            bundle.phong.specular.setHex(0x3c3f43);
        } else if (modeName === 'holo' || modeName === 'carbon' || modeName === 'rainbow') {
            bundle.phong.shininess = 120;
            bundle.phong.specular.setHex(0xffffff);
        } else if (modeName === 'tennis' || modeName === 'baseball' || modeName === 'basketball') {
            // Felt, hide and pebbled rubber: barely any shine.
            bundle.phong.shininess = modeName === 'tennis' ? 4 : 14;
            bundle.phong.specular.setHex(modeName === 'tennis' ? 0x1a1a14 : 0x3c3a36);
        } else if (modeName === 'eightball' || modeName === 'bowling' || modeName === 'disco') {
            // Lacquer, polished resin and mirror: a hard, tight highlight.
            bundle.phong.shininess = modeName === 'disco' ? 240 : 170;
            bundle.phong.specular.setHex(0xffffff);
        } else if (modeName === 'beach' || modeName === 'football' || modeName === 'volley') {
            bundle.phong.shininess = 60;
            bundle.phong.specular.setHex(0xb8bcc0);
        } else if (modeName === 'magma' || modeName === 'cyber' || modeName === 'aurora') {
            bundle.phong.shininess = 68;
            bundle.phong.specular.setHex(0x8fa4b8);
        } else {
            bundle.phong.shininess = 88;
            bundle.phong.specular.setHex(0xd6dde2);
        }
        if (bundle.plain !== bundle.phong) {
            bundle.plain.shininess = bundle.phong.shininess;
            bundle.plain.specular.copy(bundle.phong.specular);
            bundle.plain.color.copy(u.uGbTint.value);
        }
    }

    function syncBallUniforms(bundle, t, sunDir, theme, weather, fogNear, fogFar) {
        if (!bundle) return;
        var u = bundle.uniforms;
        u.uGbTime.value = t;
        u.time.value = t;
        if (sunDir) {
            u.uGbSunDir.value.copy(sunDir);
            u.sunDir.value.copy(sunDir);
        }
        if (theme) {
            var w = weather || { cloud: 0, warm: theme.sun };
            u.uGbSkyTop.value.copy(DW.skyTint(theme.sky[0], w, false));
            u.skyTop.value.copy(DW.skyTint(theme.sky[0], w, true));
            u.skyColour.value.copy(DW.skyTint(theme.sky[1], w, true));
            u.sunColour.value.copy(DW.lin(w.warm || theme.sun));
            u.fogColour.value.copy(DW.skyTint(theme.fog, w, true));
        }
        if (fogNear !== undefined) u.fogNear.value = fogNear;
        if (fogFar !== undefined) u.fogFar.value = fogFar;
    }

    function buildBall() {
        var geo = new THREE.SphereGeometry(C.BALL_R, 56, 40);
        R.ballMats = makeBallBundle();
        R.ballStyleId = R.ballStyleId || 'tour-white';
        R.ballTintHex = R.ballTintHex !== undefined ? R.ballTintHex : 0xffffff;
        // Per-mode ball shader specialization compiles only the active mode
        // (~30–100 ms), so the ball no longer needs late/plain-twin deferral.
        R.ball = new THREE.Mesh(geo, R.ballMats.phong);
        R.ball.castShadow = true;
        applyBallStyleTo(R.ball, R.ballMats, R.ballStyleId, R.ballTintHex);
        R.scene.add(R.ball);
    }

    function buildAim() {
        R.aimGroup = new THREE.Group();

        /* Ground arrow: a strip on the ground ahead of the ball with soft
           chevrons drifting along it, fading in off the ball and out at the
           tip. It used to be a solid wedge, which the owner found a bit on
           the nose; this says "that way" as quietly as it can and still
           grows and warms with power. Drawn without depth testing so it is
           never swallowed by the pad it lies on. `color` is kept as a
           property because the cone and its head take their red off it. */
        var shape = new THREE.BufferGeometry();
        shape.setAttribute('position', new THREE.Float32BufferAttribute(new Array(6 * 3).fill(0), 3));
        // Across (-1..1) and along (0..1) the strip, for the shader.
        shape.setAttribute('uv', new THREE.Float32BufferAttribute(
            [-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1], 2));
        var arrowCol = new THREE.Color(0xffffff);
        R.arrow = new THREE.Mesh(shape, new THREE.ShaderMaterial({
            uniforms: {
                col: { value: arrowCol }, time: { value: 0 },
                len: { value: 1 }, halfW: { value: 0.25 }
            },
            vertexShader: [
                'varying vec2 vUv;',
                'void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
            ].join('\n'),
            fragmentShader: [
                'uniform vec3 col; uniform float time, len, halfW;',
                'varying vec2 vUv;',
                'void main() {',
                '  float s = vUv.y * len, x = vUv.x * halfW;',
                // Chevrons pointing down the shot, a third of a unit apart,
                // drifting forward; each a soft line about 0.06 thick.
                '  float ph = (s + abs(x) * 1.1) / 0.34 - time * 1.3;',
                '  float d = abs(fract(ph) - 0.5) * 0.34;',
                '  float band = 1.0 - smoothstep(0.018, 0.04, d);',
                // The strip narrows to a point, so the chevrons do too.
                '  float edge = halfW * (1.0 - smoothstep(len * 0.55, len, s));',
                '  float m = 1.0 - smoothstep(edge * 0.55, edge, abs(x));',
                '  m *= smoothstep(0.2, 0.55, s) * (1.0 - smoothstep(len * 0.7, len, s));',
                '  float a = band * m;',
                '  if (a < 0.01) discard;',
                '  gl_FragColor = vec4(col, a * 0.85);',
                '}'
            ].join('\n'),
            transparent: true, side: THREE.DoubleSide, depthTest: false, depthWrite: false
        }));
        R.arrow.material.color = arrowCol;
        R.arrow.renderOrder = 5;
        R.aimGroup.add(R.arrow);

        /* Predicted path, as a cone. It follows the arc the ball will fly —
           real physics, sampled — and opens out sideways as it goes, by the
           spread the shot will actually be played with: nothing inside a full
           swing, which draws a narrow wedge that means "exactly here", and a
           wide mouth on an overdrawn one, which means "somewhere in this".

           Four components across the strip in place of three, so the colour
           attribute carries an alpha and the far end can be faded out rather
           than chopped off. That fade is the point: the cone is cut at
           CONE_RANGE and goes quiet on the way, so it never draws a promise
           about a stretch of hole it has not simulated. */
        var perPath = 48;
        R.pathPerPath = perPath;
        /* Scratch for the cone: the centreline and its two edges, one object
           per sample, allocated once. The preview runs on the frame and this
           is the one place it would otherwise churn a hundred and fifty
           vectors a rebuild. */
        R.coneMid = []; R.coneL = []; R.coneR = [];
        for (var ci = 0; ci < perPath; ci++) {
            R.coneMid.push({ x: 0, y: 0, z: 0, d: 0 });
            R.coneL.push({ x: 0, y: 0, z: 0 });
            R.coneR.push({ x: 0, y: 0, z: 0 });
        }
        R.coneHead = { x: 0, y: 0, z: 0 };
        R.coneBack = { x: 0, y: 0, z: 0 };
        var pvcount = (perPath - 1) * 6;
        var pg = new THREE.BufferGeometry();
        pg.setAttribute('position', new THREE.Float32BufferAttribute(new Array(pvcount * 3).fill(0), 3));
        pg.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pvcount * 4).fill(1), 4));
        R.pathCone = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 1, side: THREE.DoubleSide,
            vertexColors: true, depthTest: false
        }));
        R.pathCone.renderOrder = 6;
        R.pathCone.frustumCulled = false;
        R.pathCone.visible = false;
        R.aimGroup.add(R.pathCone);

        /* A hairline down the middle of the cone, on the same samples and in
           the same pass. The cone answers "how sure is this", which is the
           question that matters once the meter is past a full swing — and in
           answering it, a soft-edged fan a metre wide stopped answering the
           plainer one underneath: *where exactly is this going*. So the centre
           gets a line. It is added after the cone and shares its render order,
           so it lands on top of it, and it is the only new geometry the
           preview draws. */
        var lg = new THREE.BufferGeometry();
        lg.setAttribute('position', new THREE.Float32BufferAttribute(new Array(pvcount * 3).fill(0), 3));
        lg.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pvcount * 4).fill(1), 4));
        R.pathLine = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 1, side: THREE.DoubleSide,
            vertexColors: true, depthTest: false
        }));
        R.pathLine.renderOrder = 6;
        R.pathLine.frustumCulled = false;
        R.pathLine.visible = false;
        R.aimGroup.add(R.pathLine);
        // Its own edges, so filling it cannot disturb the cone's.
        R.lineL = []; R.lineR = [];
        for (ci = 0; ci < perPath; ci++) {
            R.lineL.push({ x: 0, y: 0, z: 0 });
            R.lineR.push({ x: 0, y: 0, z: 0 });
        }

        var hg = new THREE.BufferGeometry();
        hg.setAttribute('position', new THREE.Float32BufferAttribute(new Array(3 * 3).fill(0), 3));
        R.pathHead = new THREE.Mesh(hg, new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, opacity: 0.95, side: THREE.DoubleSide,
            depthTest: false
        }));
        R.pathHead.renderOrder = 7;
        R.pathHead.frustumCulled = false;
        R.pathHead.visible = false;
        R.aimGroup.add(R.pathHead);

        R.scene.add(R.aimGroup);
    }

    /* One quad of the cone, as two triangles: pA-pB-pC and pA-pC-pD. A and B
       are the near edge of the strip, C and D the far one, which is what lets
       the shading below fade along the cone rather than across it. */
    function putPathQuad(arr, base, pA, pB, pC, pD) {
        var idx = base * 3;
        arr[idx] = pA.x; arr[idx + 1] = pA.y; arr[idx + 2] = pA.z;
        arr[idx + 3] = pB.x; arr[idx + 4] = pB.y; arr[idx + 5] = pB.z;
        arr[idx + 6] = pC.x; arr[idx + 7] = pC.y; arr[idx + 8] = pC.z;
        arr[idx + 9] = pA.x; arr[idx + 10] = pA.y; arr[idx + 11] = pA.z;
        arr[idx + 12] = pC.x; arr[idx + 13] = pC.y; arr[idx + 14] = pC.z;
        arr[idx + 15] = pD.x; arr[idx + 16] = pD.y; arr[idx + 17] = pD.z;
    }

    /* The same quad's colour: a brightness and an alpha at each end of it.
       Vertices 0, 1 and 3 are the near edge and 2, 4 and 5 the far one — the
       order putPathQuad writes them in. */
    var QUAD_FAR = [0, 0, 1, 0, 1, 1];

    function setPathQuadShade(col, base, shadeA, alphaA, shadeB, alphaB) {
        var idx = base * 4;
        for (var v = 0; v < 6; v++) {
            var far = QUAD_FAR[v];
            var shade = far ? shadeB : shadeA;
            var i = idx + v * 4;
            col[i] = col[i + 1] = col[i + 2] = shade;
            col[i + 3] = far ? alphaB : alphaA;
        }
    }

    /* A tail of where the ball has just been: a speed streak, not a string
       of beads (the owner, v1.218.0: "fix the dots be more like a speed
       trail"). It was one soft sprite per frame, so a drive — several units
       a frame — left them strung out a ball-length apart along the whole of
       its flight. Now the samples are joined into one ribbon, turned to face
       the camera at every sample, as wide as the ball at the head and
       narrowing to nothing behind it, and fading with *time* rather than
       sample count, so it is the same length of streak on a phone at 30 fps
       as at 60 and a slow putt leaves a short smear where a drive leaves a
       long one. Additive blending and a colour that darkens with age still do
       the fading; across its width the soft dot texture gives it a soft edge.

       Built once with the course and always in the scene — collapsed off the
       world when idle — so its program is compiled up front rather than on
       the first strike (shader-tests → "Nothing is compiled while a hole is
       played"). */
    function buildTrail() {
        var n = C.TRAIL, i;
        var g = new THREE.BufferGeometry();
        var uv = new Float32Array(n * 4), idx = [];
        for (i = 0; i < n; i++) { uv[i * 4] = 0.5; uv[i * 4 + 1] = 0; uv[i * 4 + 2] = 0.5; uv[i * 4 + 3] = 1; }
        for (i = 0; i < n - 1; i++) {
            var v = i * 2;
            idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        }
        g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 6).fill(-9999), 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 6), 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.setDrawRange(0, 6);   // one triangle pair, off the world: see clearTrail
        R.trail = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
            map: TX.dot, transparent: true, depthWrite: false, side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending, vertexColors: true
        }));
        R.trail.frustumCulled = false;
        R.trail.renderOrder = 2;
        // The samples, newest first once read round from trailAt: where, when
        // (R.clock), and how fast the ball was going there.
        R.trailPts = new Float32Array(n * 3);
        R.trailT = new Float64Array(n);
        R.trailV = new Float32Array(n);
        R.trailN = 0;
        R.trailAt = 0;
        R.trailOn = false;
        R.trailW = 1;
        R.scene.add(R.trail);
        /* What a bought trail pours off the ball (trails.js): two point
           clouds, light and matter, in world coordinates. Built here and
           always in the scene, empty when idle, so they are compiled with
           everything else rather than on the first shot that wears one. */
        R.trailId = R.trailId || 'trail-classic';
        R.trailFx = G3.trails ? G3.trails.start(R.trailId) : null;
        R.trailMatter = celeCloud(TRAIL_MATTER, false, TRAIL_FS_MATTER);
        R.trailLight = celeCloud(TRAIL_LIGHT, true);
        R.trailMatter.renderOrder = 3;
        R.trailLight.renderOrder = 4;
        R.scene.add(R.trailMatter);
        R.scene.add(R.trailLight);
    }

    // The trail the save wears (game.js → applyEquippedBall).
    function setTrail(id) {
        id = id || 'trail-classic';
        if (id === R.trailId && R.trailFx) return;
        R.trailId = id;
        R.trailFx = G3.trails ? G3.trails.start(id) : null;
        fillTrailFx();
    }

    // How long a sample of the ribbon lasts: the trail's own, or the White Line's.
    function trailLife() {
        return G3.trails ? G3.trails.style(R.trailId).life : C.TRAIL_LOOK.LIFE;
    }

    // The particles moved on and copied into the two clouds.
    function stepTrailFx(dt) {
        if (!R.trailFx) return;
        G3.trails.step(R.trailFx, Math.min(dt, 0.05));
        fillTrailFx();
    }
    function fillTrailFx() {
        if (!R.trailLight) return;
        var parts = R.trailFx ? R.trailFx.parts : [];
        [[R.trailLight, true, TRAIL_LIGHT], [R.trailMatter, false, TRAIL_MATTER]].forEach(function (e) {
            var g = e[0].geometry, pos = g.attributes.position.array, tint = g.attributes.tint.array;
            var al = g.attributes.alpha.array, sz = g.attributes.size.array, n = 0;
            for (var i = 0; i < parts.length && n < e[2]; i++) {
                var p = parts[i];
                if (p.add !== e[1] || p.oa <= 0.002) continue;
                pos[n * 3] = p.ox; pos[n * 3 + 1] = p.oy; pos[n * 3 + 2] = p.oz;
                tint[n * 3] = p.or; tint[n * 3 + 1] = p.og; tint[n * 3 + 2] = p.ob;
                // A matter particle's sign says puff (soft) or drop: TRAIL_FS_MATTER.
                al[n] = p.soft ? -p.oa : p.oa;
                sz[n] = p.os;
                n++;
            }
            if (!n && !g.drawRange.count) return;
            g.setDrawRange(0, n);
            g.attributes.position.needsUpdate = g.attributes.tint.needsUpdate = true;
            g.attributes.alpha.needsUpdate = g.attributes.size.needsUpdate = true;
        });
    }

    var _tA = null, _tB = null, _tC = null;
    function pushTrail(x, y, z, speed) {
        var n = C.TRAIL, T = C.TRAIL_LOOK;
        R.trailAt = (R.trailAt + 1) % n;
        var j = R.trailAt * 3;
        R.trailPts[j] = x; R.trailPts[j + 1] = y; R.trailPts[j + 2] = z;
        R.trailT[R.trailAt] = R.clock;
        R.trailV[R.trailAt] = speed;
        if (R.trailN < n) R.trailN++;
        drawTrail(T);
    }

    /* The ribbon, rebuilt from the samples for this frame's camera. */
    function drawTrail(T) {
        if (!_tA) { _tA = new THREE.Vector3(); _tB = new THREE.Vector3(); _tC = new THREE.Vector3(); }
        var n = C.TRAIL, pts = R.trailPts, cam = R.camera.position;
        var pos = R.trail.geometry.attributes.position.array;
        var col = R.trail.geometry.attributes.color.array;
        /* The White Line is white on a course and neon magenta in the grid
           world; a bought trail (trails.js) is its own colour everywhere. */
        var tr = G3.trails && !(R.glow && R.trailId === 'trail-classic') ? G3.trails.style(R.trailId) : null;
        var life = tr ? tr.life : T.LIFE;
        var unit = C.BALL_R * R.trailW;
        var half = (tr ? tr.width : R.glow ? T.GLOW_WIDTH : T.WIDTH) * unit;
        var m = 0, k, s, sp, sn, f, w, c, rb, jx = 0, jy = 0, jz = 0;
        for (k = 0; k < R.trailN; k++) {
            s = (R.trailAt - k + n) % n;
            f = 1 - (R.clock - R.trailT[s]) / life;
            if (f <= 0) break;
            // Along the ribbon: from the next-older sample to the next-newer.
            sp = (s - 1 + n) % n;                   // older
            sn = k > 0 ? (s + 1) % n : s;           // newer (the head has none)
            if (k + 1 >= R.trailN) sp = s;
            _tA.set(pts[sn * 3] - pts[sp * 3], pts[sn * 3 + 1] - pts[sp * 3 + 1], pts[sn * 3 + 2] - pts[sp * 3 + 2]);
            _tB.set(cam.x - pts[s * 3], cam.y - pts[s * 3 + 1], cam.z - pts[s * 3 + 2]);
            _tC.crossVectors(_tA, _tB);
            var len = _tC.length();
            if (len < 1e-6) _tC.set(0, 0, 0); else _tC.multiplyScalar(1 / len);
            // A putt is a fainter smear than a drive.
            var strength = Math.min(1, Math.max(T.SLOW, R.trailV[s] / T.FULL_SPEED));
            w = half * f;
            c = f * f * strength;
            if (tr) {
                rb = G3.trails.ribbon(R.trailId, f, R.clock, R.trailT[s]);
                w *= rb[3];
                jx = _tC.x * rb[4] * unit; jy = _tC.y * rb[4] * unit; jz = _tC.z * rb[4] * unit;
            }
            var o = m * 6;
            var bx = pts[s * 3] + jx, by = pts[s * 3 + 1] + jy, bz = pts[s * 3 + 2] + jz;
            pos[o] = bx + _tC.x * w; pos[o + 1] = by + _tC.y * w; pos[o + 2] = bz + _tC.z * w;
            pos[o + 3] = bx - _tC.x * w; pos[o + 4] = by - _tC.y * w; pos[o + 5] = bz - _tC.z * w;
            if (tr) { col[o] = col[o + 3] = c * rb[0]; col[o + 1] = col[o + 4] = c * rb[1]; col[o + 2] = col[o + 5] = c * rb[2]; }
            else if (R.glow) { col[o] = col[o + 3] = c * 1.2; col[o + 1] = col[o + 4] = c * 0.25; col[o + 2] = col[o + 5] = c * 1.1; }
            else { col[o] = col[o + 3] = c * 0.9; col[o + 1] = col[o + 4] = c * 0.95; col[o + 2] = col[o + 5] = c * 0.85; }
            m++;
        }
        if (m < 2) { parkTrail(); return; }
        R.trail.geometry.setDrawRange(0, (m - 1) * 6);
        R.trail.geometry.attributes.position.needsUpdate = true;
        R.trail.geometry.attributes.color.needsUpdate = true;
    }

    /* Idle, it is still one triangle pair, parked far off the world — never
       an empty draw, which could leave its program uncompiled until the first
       strike of the round. */
    function clearTrail() {
        R.trailN = 0;
        parkTrail();
    }
    function parkTrail() {
        var pos = R.trail.geometry.attributes.position.array, i;
        for (i = 0; i < 12; i++) pos[i] = -9999;
        R.trail.geometry.attributes.position.needsUpdate = true;
        R.trail.geometry.setDrawRange(0, 6);
    }

    /* The tracer (CONFIG.TRACER): the long game's flight drawn as one line,
       from the strike to where it first comes down, the way a broadcast draws
       a drive. The streak above is a tail a fraction of a second long, which
       on a lane is the shot and on a long hole the last few metres of it — and the
       shape of a flight (how high, where it turned over, whether it bent) is
       the thing a long shot is played for and the one thing it never showed.

       A ribbon turned to face the camera every frame, never thinner than
       PX pixels however far off it is, so a drive that has gone a long way
       is still a line and not a hair. It stays drawn while the ball runs out
       and fades once it has stopped. Built with the hole's other furniture
       and drawn from the first frame (a degenerate pair when there is no
       shot), so its program is compiled with the hole, never mid-shot. */
    function buildTracer() {
        var n = C.TRACER.MAX, i, a, idx = [];
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 6), 3));
        g.setAttribute('alpha', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 1));
        for (i = 0; i < n - 1; i++) { a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        g.setIndex(idx);
        R.tracer = new THREE.Mesh(g, new THREE.ShaderMaterial({
            uniforms: { col: { value: new THREE.Color(C.TRACER.COLOR) }, fade: { value: 0 } },
            vertexShader: [
                'attribute float alpha; varying float vA;',
                'void main() { vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
            ].join('\n'),
            fragmentShader: [
                'uniform vec3 col; uniform float fade; varying float vA;',
                'void main() { gl_FragColor = vec4(col, vA * fade); }'
            ].join('\n'),
            transparent: true, depthWrite: false, side: THREE.DoubleSide
        }));
        R.tracer.frustumCulled = false;
        R.tracer.renderOrder = 2;
        R.tracerPts = [];
        R.tracerOn = false;     // recording: the ball is up
        R.tracerHold = 0;       // seconds the ball has been at rest since
        clearTracer();
        R.scene.add(R.tracer);
    }

    function clearTracer() {
        if (!R.tracer) return;
        R.tracerPts.length = 0;
        R.tracerOn = false;
        R.tracer.material.uniforms.fade.value = 0;
        R.tracer.geometry.setDrawRange(0, 6);
    }

    /* Once a frame: start a line at a lofted strike on a long hole, add to
       it while the ball is up, and fade it once the ball has stopped. */
    function stepTracer(dt, world) {
        var T = C.TRACER, pts = R.tracerPts, b = R.ball.position, last;
        if (!G3.longHole(world.hole) || world.warping || world.ride) {
            if (pts.length) clearTracer();
            return;
        }
        /* In the simulator bay there is no line in the room: it starts where
           the flight went through the screen and is the picture's (the
           owner: "no trail for in room, only when it hit the screen"). */
        var bay = R.bay && R.bay.userData.drop;
        if (bay) {
            if (world.moving && !bay.on) { if (pts.length) clearTracer(); return; }
            b = world.ball;
        }
        if (world.moving && !R.tracerOn && !world.firstLand && !world.grounded &&
            (!pts.length || R.tracerHold > 0 || !R.wasMoving)) {
            pts.length = 0;
            if (bay) pts.push(b.x, b.y, b.z);
            else pts.push(world.origin.x, b.y, world.origin.z);
            R.tracerOn = true;
            R.tracerFirst = false;  // the first landing is not in the line yet
        }
        if (R.tracerOn) {
            /* Through the first bounce to where the hop comes down (the
               owner, v1.237.0: "have like one bounce after it hits the
               floor"), or to the first landing if the ball stayed down
               there. Each touchdown goes in exactly where the physics had
               it, at the height the ball is drawn at, and before this
               frame's ball, which may already be past it. */
            var fl = world.firstLand, hop = world.hopLand;
            if (fl && !R.tracerFirst) {
                R.tracerFirst = true;
                pts.push(fl.x, fl.y, fl.z);
            }
            var done = hop || !world.moving || (fl && (world.grounded || !world.inAir));
            if (hop) pts.push(hop.x, hop.y, hop.z);
            else if (!done) {
                last = pts.length - 3;
                var dx = b.x - pts[last], dy = b.y - pts[last + 1], dz = b.z - pts[last + 2];
                if (dx * dx + dy * dy + dz * dz > T.STEP * T.STEP && pts.length < T.MAX * 3 - 9) pts.push(b.x, b.y, b.z);
            }
            if (done) R.tracerOn = false;
        }
        if (!pts.length) return;
        // Held while the ball is going anywhere; faded after it stops.
        var u = R.tracer.material.uniforms.fade;
        if (world.moving) { R.tracerHold = 0; u.value = 1; }
        else {
            /* Where it stopped, and gone if the ball is put anywhere else: a
               drop after a splash is a ball back on the tee with the line it
               just flew standing out of it. */
            if (!R.tracerHold) R.tracerRest = { x: b.x, z: b.z };
            else if (Math.abs(b.x - R.tracerRest.x) + Math.abs(b.z - R.tracerRest.z) > 0.05) { clearTracer(); return; }
            R.tracerHold += dt;
            u.value = 1 - DW.smooth01((R.tracerHold - T.HOLD) / T.FADE);
            if (u.value <= 0) { clearTracer(); return; }
        }
        drawTracer(R.tracerOn ? b : null);
    }

    var _trA = new THREE.Vector3(), _trT = new THREE.Vector3(), _trV = new THREE.Vector3();
    function drawTracer(head) {
        var T = C.TRACER, pts = R.tracerPts, cam = R.camera;
        var n = pts.length / 3 + (head ? 1 : 0), i, j, k;
        if (n < 2) { R.tracer.geometry.setDrawRange(0, 6); return; }
        var pos = R.tracer.geometry.attributes.position.array;
        var al = R.tracer.geometry.attributes.alpha.array;
        var perPx = 2 * Math.tan(cam.fov * Math.PI / 360) / Math.max(1, R.cssH || R.renderer.domElement.clientHeight || 600);
        /* On a real course the camera rides a few units behind a life-size
           ball, and 2.5–5 units of fade (14–28 m) hid the whole line from it
           (v1.423.0); there it fades inside REAL_NEAR. */
        var near = G3.sizes(R.hole).tracerNear;
        function at(m, out) {
            if (m >= pts.length / 3) return out.copy(head);
            return out.set(pts[m * 3], pts[m * 3 + 1], pts[m * 3 + 2]);
        }
        for (i = 0; i < n; i++) {
            at(i, _trA);
            at(Math.min(n - 1, i + 1), _trT);
            at(Math.max(0, i - 1), _trV);
            _trT.sub(_trV);                                  // along the line
            _trV.copy(cam.position).sub(_trA);               // towards the eye
            var dist = _trV.length();
            _trT.cross(_trV);                                // across it, as seen
            var len = _trT.length();
            if (len < 1e-6) _trT.set(0, 1, 0); else _trT.multiplyScalar(1 / len);
            var half = Math.min(T.MAX_W, Math.max(T.W, T.PX * perPx * dist));
            // The far end tapers in, and the line comes up out of the turf at
            // the strike rather than starting at full strength.
            var s = i / (n - 1);
            var w = half * (head ? Math.min(1, (1 - s) * 6 + 0.25) : 1);
            j = i * 6; k = i * 2;
            pos[j] = _trA.x + _trT.x * w; pos[j + 1] = _trA.y + _trT.y * w; pos[j + 2] = _trA.z + _trT.z * w;
            pos[j + 3] = _trA.x - _trT.x * w; pos[j + 4] = _trA.y - _trT.y * w; pos[j + 5] = _trA.z - _trT.z * w;
            /* And it goes out near the lens: a flight that has passed over the
               eye, or a line from the ball the camera is standing over, is a
               beam across the picture rather than a line in it. */
            al[k] = al[k + 1] = T.ALPHA * Math.min(1, 0.35 + s * 2.2) * DW.smooth01((dist - near) / near);
        }
        R.tracer.geometry.attributes.position.needsUpdate = true;
        R.tracer.geometry.attributes.alpha.needsUpdate = true;
        R.tracer.geometry.setDrawRange(0, (n - 1) * 6);
    }

    function buildParticles() {
        var n = 90;
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(new Array(n * 3).fill(0), 3));
        R.particles = new THREE.Points(g, new THREE.PointsMaterial({
            size: 0.13, map: TX.dot, transparent: true, opacity: 0.9, depthWrite: false
        }));
        R.particles.visible = false;
        R.particles.userData.v = [];
        for (var i = 0; i < n; i++) R.particles.userData.v.push({ x: 0, y: 0, z: 0, life: 0 });
        R.scene.add(R.particles);
    }

    /* The shared bursts (the cup's pop, the strike, a hard bounce) and the
       camera's kick were the long game's size on Home Turf: the pop off a
       holed putt spread about 12 m round a 4 cm ball. On a real hole they
       take the ground effects' scale (GROUND_FX.REAL), sped, sized and
       pulled down by it together so the burst keeps its shape and time. */
    function fxScale() { return G3.sizes(R.hole).fx; }
    function burst(x, y, z, color, count, speed) {
        var pts = R.particles.userData.v, i, p, n = 0, k = fxScale();
        speed *= k;
        R.pK = k;
        R.particles.material.size = 0.13 * k;
        R.particles.material.color = new THREE.Color(color);
        for (i = 0; i < pts.length && n < count; i++) {
            p = pts[i];
            if (p.life > 0) continue;
            p.life = 0.55 + Math.random() * 0.35;
            p.px = x; p.py = y; p.pz = z;
            var a = Math.random() * Math.PI * 2, r = Math.random();
            p.x = Math.cos(a) * r * speed;
            p.z = Math.sin(a) * r * speed;
            p.y = speed * (0.6 + Math.random() * 0.8);
            n++;
        }
        R.particles.visible = true;
        R.pAlive = 1;
    }

    function stepParticles(dt) {
        if (!R.pAlive) return;
        var pts = R.particles.userData.v;
        var arr = R.particles.geometry.attributes.position.array;
        var alive = 0, i, p;
        for (i = 0; i < pts.length; i++) {
            p = pts[i];
            if (p.life <= 0) { arr[i * 3 + 1] = -999; continue; }
            p.life -= dt;
            p.y -= 14 * (R.pK || 1) * dt;
            p.px += p.x * dt; p.py += p.y * dt; p.pz += p.z * dt;
            arr[i * 3] = p.px; arr[i * 3 + 1] = p.py; arr[i * 3 + 2] = p.pz;
            alive++;
        }
        R.particles.geometry.attributes.position.needsUpdate = true;
        R.pAlive = alive;
        R.particles.visible = alive > 0;
    }

    /* ── the hole-in celebration ─────────────────────────────────────────

       The Pro Shop's third shelf (balls.js → CELEBRATIONS), played over the
       cup by sinkAt. js/celebrate.js moves it; this only draws what it says.
       Everything is built once here and sits in the scene hidden, which is
       enough for warmPrograms to compile it with every hole (r128's compile
       walks hidden objects too), so a celebration costs no program and no
       light mid-hole: two point clouds — light, drawn additively, and matter
       (paper, dust), drawn over — four flat rings and two beams. */
    var CELE_LIGHT = 1500, CELE_MATTER = 420, CELE_DUCKS = 32;
    // The ball trail's particles (trails.js MAX_PARTS between the two).
    var TRAIL_LIGHT = 700, TRAIL_MATTER = 400;

    /* A rubber duck, modelled: one geometry with its colours in it, a unit
       long, its origin under its middle and its beak to +x — the shape
       celebrate.js's ducks collide as (DUCK_SHAPE), dressed. Shared by the
       course's flock and the shop's picture of it. */
    var _duckGeo = null;
    function duckGeometry() {
        if (_duckGeo) return _duckGeo;
        var S = (G3.celebrate && G3.celebrate.DUCK_SHAPE) || {
            body: { c: [-0.04, 0.30, 0], r: [0.46, 0.30, 0.34] }, head: { c: [0.24, 0.70, 0], r: 0.21 } };
        var parts = [], YEL = 0xffd21f, DEEP = 0xf2b705, ORANGE = 0xff7a1a, INK = 0x15110a, WHITE = 0xffffff;
        function blob(c, r, rot, hex, ws, hs) {
            var g = new THREE.SphereGeometry(1, ws || 24, hs || 16);
            var m = new THREE.Matrix4().compose(new THREE.Vector3(c[0], c[1], c[2]),
                new THREE.Quaternion().setFromEuler(new THREE.Euler(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0)),
                new THREE.Vector3(r[0], r[1], r[2]));
            g.applyMatrix4(m);
            parts.push({ g: g.toNonIndexed(), c: new THREE.Color(hex) });
        }
        var B = S.body, H = S.head;
        blob(B.c, B.r, null, YEL, 28, 18);
        // The tail, turned up behind.
        blob([B.c[0] - 0.36, B.c[1] + 0.12, 0], [0.17, 0.11, 0.15], [0, 0, 0.75], YEL, 14, 10);
        blob(H.c, [H.r, H.r, H.r], null, YEL, 24, 16);
        // Wings, a shade deeper, lying along the flanks.
        [1, -1].forEach(function (k) {
            blob([B.c[0] - 0.02, B.c[1] + 0.06, k * (B.r[2] - 0.035)], [0.22, 0.12, 0.05], [k * 0.12, 0, 0.22], DEEP, 16, 10);
        });
        // The beak: an upper and a lower bill.
        blob([H.c[0] + 0.21, H.c[1] - 0.025, 0], [0.13, 0.045, 0.10], [0, 0, -0.08], ORANGE, 16, 10);
        blob([H.c[0] + 0.18, H.c[1] - 0.075, 0], [0.10, 0.03, 0.08], [0, 0, 0.12], ORANGE, 14, 8);
        // Eyes with a glint.
        [1, -1].forEach(function (k) {
            blob([H.c[0] + 0.13, H.c[1] + 0.07, k * 0.125], [0.038, 0.042, 0.03], null, INK, 10, 8);
            blob([H.c[0] + 0.155, H.c[1] + 0.088, k * 0.142], [0.012, 0.012, 0.01], null, WHITE, 6, 4);
        });
        var n = 0;
        parts.forEach(function (p) { n += p.g.attributes.position.count; });
        var pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), o = 0;
        parts.forEach(function (p) {
            var pa = p.g.attributes.position.array, na = p.g.attributes.normal.array;
            pos.set(pa, o * 3);
            nor.set(na, o * 3);
            for (var i = 0; i < p.g.attributes.position.count; i++) {
                col[(o + i) * 3] = p.c.r; col[(o + i) * 3 + 1] = p.c.g; col[(o + i) * 3 + 2] = p.c.b;
            }
            o += p.g.attributes.position.count;
            p.g.dispose();
        });
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.computeBoundingSphere();
        _duckGeo = geo;
        return geo;
    }
    // Gloss rubber: lit, a soft highlight, nothing of metal.
    function duckMaterial() {
        return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0 });
    }
    // A soft dark pool under each duck, so a duck on the green is on it.
    var _duckShadowTex = null;
    function duckShadowTex() {
        if (_duckShadowTex) return _duckShadowTex;
        _duckShadowTex = celeCanvas(function (x) {
            var gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
            gr.addColorStop(0, 'rgba(0,0,0,0.55)');
            gr.addColorStop(0.6, 'rgba(0,0,0,0.25)');
            gr.addColorStop(1, 'rgba(0,0,0,0)');
            x.fillStyle = gr;
            x.fillRect(0, 0, 128, 128);
        });
        return _duckShadowTex;
    }
    function duckFlock(n) {
        var flock = new THREE.InstancedMesh(duckGeometry(), duckMaterial(), n);
        flock.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        flock.frustumCulled = false;
        flock.count = 0;
        var sg = new THREE.PlaneGeometry(1, 1);
        sg.rotateX(-Math.PI / 2);
        var shade = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({
            map: duckShadowTex(), transparent: true, depthWrite: false, fog: false,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        }), n);
        shade.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        shade.frustumCulled = false;
        shade.renderOrder = 3;
        shade.count = 0;
        return { mesh: flock, shade: shade, n: n };
    }
    var _dm = null, _dq = null, _dv = null, _ds = null;
    // Lay the effect's ducks into a flock's instances; `k` is the effect's drawn scale.
    function poseFlock(F, parts) {
        if (!_dm) { _dm = new THREE.Matrix4(); _dq = new THREE.Quaternion(); _dv = new THREE.Vector3(); _ds = new THREE.Vector3(); }
        var n = 0;
        for (var i = 0; i < parts.length && n < F.n; i++) {
            var p = parts[i];
            if (!p.duck || p.oa <= 0.002 || p.os <= 0.001) continue;
            _dq.set(p.oq[0], p.oq[1], p.oq[2], p.oq[3]);
            _dv.set(p.ox, p.oy, p.oz);
            _ds.set(p.os, p.os, p.os);
            _dm.compose(_dv, _dq, _ds);
            F.mesh.setMatrixAt(n, _dm);
            // The shadow: under it on the green, smaller and fainter the higher it is.
            var lift = Math.max(0, p.oy), fade = Math.max(0.15, 1 - lift / 3.5);
            _dq.set(0, 0, 0, 1);
            _dv.set(p.ox, 0.012, p.oz);
            _ds.set(p.os * 1.05 * fade, 1, p.os * 0.85 * fade);
            _dm.compose(_dv, _dq, _ds);
            F.shade.setMatrixAt(n, _dm);
            n++;
        }
        F.mesh.count = F.shade.count = n;
        F.mesh.instanceMatrix.needsUpdate = F.shade.instanceMatrix.needsUpdate = true;
        F.mesh.visible = F.shade.visible = n > 0;
    }
    var CELE_VS = [
        'attribute float size;',
        'attribute float alpha;',
        'attribute vec3 tint;',
        'uniform float uHalfH;',
        'varying vec3 vTint;',
        'varying float vAlpha;',
        'void main() {',
        '    vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '    gl_Position = projectionMatrix * mv;',
        // World-true size: the projection's own focal length, over the depth.
        '    gl_PointSize = clamp(abs(size) * projectionMatrix[1][1] * uHalfH / max(0.05, -mv.z), 0.0, 256.0);',
        '    vTint = tint;',
        '    vAlpha = alpha;',
        '}'
    ].join('\n');
    var CELE_FS_LIGHT = [
        'varying vec3 vTint;',
        'varying float vAlpha;',
        'void main() {',
        '    float d = length(gl_PointCoord - 0.5) * 2.0;',
        '    if (d > 1.0) discard;',
        // A hot white core inside a soft coloured halo.
        '    float halo = pow(1.0 - d, 1.2);',
        '    float core = smoothstep(0.3, 0.0, d);',
        '    gl_FragColor = vec4(mix(vTint * 1.25, vec3(1.0), core * 0.35), min(1.0, halo * 1.3) * vAlpha);',
        '}'
    ].join('\n');
    var CELE_FS_MATTER = [
        'varying vec3 vTint;',
        'varying float vAlpha;',
        'void main() {',
        // A strip of paper (or a fleck of dust), not a disc.
        '    vec2 q = abs(gl_PointCoord - 0.5);',
        '    if (q.y > 0.22 || q.x > 0.48) discard;',
        '    gl_FragColor = vec4(vTint, vAlpha);',
        '}'
    ].join('\n');

    /* A bought trail's matter (trails.js): round, where a celebration's is a
       strip of paper. The alpha's sign picks the look — negative a soft puff
       of smoke or mist, positive a glossy drop of slime with a highlight. */
    var TRAIL_FS_MATTER = [
        'varying vec3 vTint;',
        'varying float vAlpha;',
        'void main() {',
        '    vec2 q = gl_PointCoord - 0.5;',
        '    float d = length(q) * 2.0;',
        '    if (d > 1.0) discard;',
        '    float soft = step(vAlpha, 0.0);',
        '    float a = mix(1.0 - smoothstep(0.78, 1.0, d), pow(1.0 - d, 1.6), soft);',
        '    float hi = (1.0 - soft) * (1.0 - smoothstep(0.0, 0.3, length(q - vec2(-0.16, -0.17)) * 2.0));',
        '    vec3 c = vTint * mix(mix(1.0, 0.62, smoothstep(0.4, 1.0, d)), 1.0, soft);',
        '    gl_FragColor = vec4(mix(c, vec3(1.0), hi * 0.7), a * abs(vAlpha));',
        '}'
    ].join('\n');

    function celeCloud(n, light, fs) {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
        g.setAttribute('tint', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
        g.setAttribute('alpha', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
        g.setAttribute('size', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
        g.setDrawRange(0, 0);
        var m = new THREE.ShaderMaterial({
            uniforms: { uHalfH: { value: 400 } },
            vertexShader: CELE_VS,
            fragmentShader: fs || (light ? CELE_FS_LIGHT : CELE_FS_MATTER),
            transparent: true, depthWrite: false,
            blending: light ? THREE.AdditiveBlending : THREE.NormalBlending
        });
        var pts = new THREE.Points(g, m);
        pts.frustumCulled = false;
        pts.renderOrder = light ? 6 : 5;
        // Sized to whatever it is being drawn into: the screen or the post chain's target.
        pts.onBeforeRender = function (renderer) {
            var rt = renderer.getRenderTarget();
            m.uniforms.uHalfH.value = 0.5 * (rt ? rt.height : renderer.getContext().drawingBufferHeight);
        };
        return pts;
    }

    function celeCanvas(draw) {
        var c = document.createElement('canvas');
        c.width = c.height = 128;
        draw(c.getContext('2d'));
        return new THREE.CanvasTexture(c);
    }

    function buildCelebration() {
        var grp = new THREE.Group();
        grp.visible = false;
        var light = celeCloud(CELE_LIGHT, true), matter = celeCloud(CELE_MATTER, false);
        /* The Easter egg's ducks, in 3D: one instanced mesh, built and warmed
           with the hole like everything else here, so the first duck costs no
           compile. Lit by the course's own lights, which it adds none to. */
        var ducks = duckFlock(CELE_DUCKS);
        grp.add(ducks.shade);
        grp.add(ducks.mesh);
        grp.add(matter);
        grp.add(light);
        // A soft ring: bright at its rim, nothing inside or out.
        var ringTex = celeCanvas(function (x) {
            var gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
            gr.addColorStop(0, 'rgba(255,255,255,0)');
            gr.addColorStop(0.72, 'rgba(255,255,255,0)');
            gr.addColorStop(0.9, 'rgba(255,255,255,1)');
            gr.addColorStop(1, 'rgba(255,255,255,0)');
            x.fillStyle = gr;
            x.fillRect(0, 0, 128, 128);
        });
        var ringGeo = new THREE.PlaneGeometry(2, 2);
        ringGeo.rotateX(-Math.PI / 2);
        var rings = [];
        for (var i = 0; i < 4; i++) {
            var rm = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
                map: ringTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
                side: THREE.DoubleSide, fog: false
            }));
            rm.renderOrder = 4;
            rm.frustumCulled = false;
            grp.add(rm);
            rings.push(rm);
        }
        // A beam: brightest at its foot, gone by its top.
        var beamTex = celeCanvas(function (x) {
            var gr = x.createLinearGradient(0, 128, 0, 0);
            gr.addColorStop(0, 'rgba(255,255,255,1)');
            gr.addColorStop(0.35, 'rgba(255,255,255,0.55)');
            gr.addColorStop(1, 'rgba(255,255,255,0)');
            x.fillStyle = gr;
            x.fillRect(0, 0, 128, 128);
        });
        var beamGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true);
        beamGeo.translate(0, 0.5, 0);
        var beams = [];
        for (i = 0; i < 2; i++) {
            var bm = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
                map: beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
                side: THREE.DoubleSide, fog: false
            }));
            bm.renderOrder = 4;
            bm.frustumCulled = false;
            grp.add(bm);
            beams.push(bm);
        }
        /* Singularity's black hole: the game's own black-hole shader, the
           one a pipe opens in the sky (addMouth), turned to the camera. Its
           own material rather than one from blackHoleMaterial, which belongs
           to the hole and is thrown away with it; the same source and defines,
           so it is the same program. */
        var bhMat = new THREE.ShaderMaterial({
            defines: { FACING: '' },
            uniforms: {
                time: { value: 0 }, size: { value: 2.4 }, open: { value: 0.01 },
                hor: { value: 0.3 }, ring: { value: 0.44 }, feed: { value: 1.4 }, shade: { value: 0.2 },
                gulp: { value: 0 }, spin: { value: 1.6 }, beam: { value: 0.45 }, rim: { value: 0 },
                hot: { value: DW.lin(0xd6b0ff).multiplyScalar(2.2) }, cool: { value: DW.lin(0x5a3cff).multiplyScalar(2.2) }
            },
            vertexShader: SH.BLACKHOLE_VS,
            fragmentShader: SH.BLACKHOLE_FS,
            transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide
        });
        var hole = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bhMat);
        hole.frustumCulled = false;
        hole.renderOrder = 3;
        hole.raycast = function () {};
        hole.visible = false;
        grp.add(hole);
        R.scene.add(grp);
        R.cele = { group: grp, light: light, matter: matter, ducks: ducks, rings: rings, beams: beams, hole: hole,
            fx: null, at: new THREE.Vector3(), scale: 1 };
        R.celeId = R.celeId || 'cele-classic';
    }

    // Which one goes off: the equipped celebration (game.js, from the save).
    function setCelebration(id) { R.celeId = id || 'cele-classic'; }

    /* Now and then, whatever is equipped, the ducks come out instead (the
       owner: "have it also as random chance … for all celebrations"). Only
       for the equipped one — a named celebration (the shop, a test) is what
       it says it is. */
    var DUCK_CHANCE = 0.06;
    function celebrate(x, y, z, id) {
        if (!R.cele || !G3.celebrate) return false;
        if (!id && Math.random() < DUCK_CHANCE) id = 'cele-ducks';
        R.cele.fx = G3.celebrate.start(id || R.celeId);
        // Keep the victory lap's 1.5× boost at the course's particle scale.
        // The group moves the sparks, while the point shader needs their size separately.
        R.cele.scale = 1.5 * fxScale();
        R.cele.group.scale.setScalar(R.cele.scale);
        R.cele.at.set(x, y, z);
        R.cele.group.position.set(x, y, z);
        R.cele.group.visible = true;
        stepCelebration(0);
        return true;
    }

    function stepCelebration(dt) {
        var c = R.cele;
        if (!c || !c.fx) return;
        var live = G3.celebrate.step(c.fx, Math.min(dt, 0.05));
        var fx = c.fx;
        poseFlock(c.ducks, fx.parts);
        [[c.light, true, CELE_LIGHT], [c.matter, false, CELE_MATTER]].forEach(function (e) {
            var g = e[0].geometry, pos = g.attributes.position.array, tint = g.attributes.tint.array;
            var al = g.attributes.alpha.array, sz = g.attributes.size.array, n = 0;
            for (var i = 0; i < fx.parts.length && n < e[2]; i++) {
                var p = fx.parts[i];
                if (p.duck || p.add !== e[1] || p.oa <= 0.002) continue;
                pos[n * 3] = p.ox; pos[n * 3 + 1] = p.oy; pos[n * 3 + 2] = p.oz;
                tint[n * 3] = p.or; tint[n * 3 + 1] = p.og; tint[n * 3 + 2] = p.ob;
                al[n] = p.oa; sz[n] = p.os * c.scale;
                n++;
            }
            g.setDrawRange(0, n);
            g.attributes.position.needsUpdate = g.attributes.tint.needsUpdate = true;
            g.attributes.alpha.needsUpdate = g.attributes.size.needsUpdate = true;
        });
        c.rings.forEach(function (m, i) {
            var r = fx.rings[i];
            m.visible = !!(r && r.oa > 0.002);
            if (!m.visible) return;
            m.position.y = r.y;
            m.scale.set(r.or, 1, r.or);
            m.material.color.setRGB(r.c[0], r.c[1], r.c[2]);
            m.material.opacity = r.oa;
        });
        c.beams.forEach(function (m, i) {
            var b = fx.beams[i];
            m.visible = !!(b && b.oa > 0.002);
            if (!m.visible) return;
            m.scale.set(b.or, Math.max(0.01, b.oh), b.or);
            m.material.color.setRGB(b.c[0], b.c[1], b.c[2]);
            m.material.opacity = b.oa;
        });
        // What the effect says out loud (the duck's squeaks), once each.
        var now = R.clock;
        while (fx.events.length) {
            var ev = fx.events.shift();
            // A shower of ducks landing together is a few squeaks, not forty at once.
            if (ev === 'squeak') { if (now - (c.squeakAt || -1) < 0.09) continue; c.squeakAt = now; }
            if (G3.audio && G3.audio[ev]) G3.audio[ev]();
        }
        var h = fx.hole;
        c.hole.visible = !!h;
        if (h) {
            var u = c.hole.material.uniforms;
            c.hole.position.set(0, h.y, 0);
            u.size.value = h.size * c.scale;
            u.open.value = h.open;
            u.gulp.value = h.gulp;
            u.time.value = R.clock;
        }
        if (!live) { c.fx = null; c.group.visible = false; }
    }

    /* What the celebration bends on the screen (postfx lens, through
       lensList): its black hole while it is open, and any ripple running out. */
    function celeLenses(add) {
        var c = R.cele;
        if (!c || !c.fx || !c.group.visible) return;
        var fx = c.fx, sc = c.scale, at = c.at, i;
        if (fx.hole && fx.hole.k > 0.01) {
            add(at.x, at.y + fx.hole.y * sc, at.z, fx.hole.size * sc * 0.3 * fx.hole.open, fx.hole.k);
        }
        for (i = 0; i < fx.lenses.length; i++) {
            var L = fx.lenses[i];
            if (L.ok > 0.01) add(at.x, at.y + L.y * sc, at.z, L.or * sc * 0.22, L.ok);
        }
    }

    function celebrating() { return !!(R.cele && R.cele.fx); }

    function stopCelebration() {
        if (!R.cele) return;
        R.cele.fx = null;
        R.cele.group.visible = false;
    }

    /* ── scene assembly ─────────────────────────────────────────────────── */

    /* The hole's geometry and its materials go together; its textures do not.
       A material is now shared by every pad or rail wearing it, so the same
       object turns up on a dozen meshes and must be disposed once and not a
       dozen times — releasing a program more often than it was claimed is how
       a renderer ends up drawing nothing. Textures belong to textures.js,
       which knows when they stop being the current theme's. */
    function disposeGroup(g) {
        var seen = [];
        function drop(m) {
            if (!m || seen.indexOf(m) >= 0) return;
            seen.push(m);
            m.dispose();
        }
        g.traverse(function (o) {
            if (o.geometry) o.geometry.dispose();
            if (Array.isArray(o.material)) o.material.forEach(drop);
            else drop(o.material);
        });
        R.scene.remove(g);
    }

    /* ── what stands still is drawn together ────────────────────────────

       A rail is a box, a trunk is a cylinder and a rock is three lumps, and
       each used to be a mesh of its own: a mesh is a draw call, and a draw
       call is paid twice a frame, once for the picture and once for the
       sun's shadow map. The Marble Run is eighty boxes — 166 of the 387
       calls its frame made — and a parkland hole's trunks and stones were
       another two hundred. None of them ever moves and each kind wears one
       material, so `stand` collects them as a hole is built and `standAll`
       leaves one mesh per material in their place: the same triangles in
       the same places, sent in a handful of calls.

       Only what is still. A gate, a blade or a flipper is placed every
       frame (R.movers) and a tree's crown leans in the wind (R.canopies);
       those stay meshes of their own. */
    /* ── spatial chunking & camera-frustum culling for large estates ─────

       Three.js r128 does not frustum-cull InstancedMesh against instance
       bounds, and merging an entire 1.3 km estate into a single geometry
       prevents frustum culling in both the main camera and shadow passes.
       Grouping static instances/meshes into ~32–48 u spatial cells and
       testing each cell's bounding sphere against the active camera frustum
       (with a shadow-reach margin inside the sun's shadow box) skips
       off-screen woods, bushes, distant props, pads and shells cleanly. */
    var _cullFrust = DW._cullFrust = new THREE.Frustum(), _cullProj = DW._cullProj = new THREE.Matrix4();
    var _cullSph = DW._cullSph = new THREE.Sphere(), _cullV = new THREE.Vector3();
    var _cullFwd = DW._cullFwd = new THREE.Vector3(), _cullMat4 = new THREE.Matrix4();

    function registerCull(obj, cx, cy, cz, r, opts) {
        if (!R.cullChunks) R.cullChunks = [];
        var o = opts || {};
        R.cullChunks.push({
            mesh: obj, cx: cx, cy: cy, cz: cz, r: r,
            shadow: o.shadow !== undefined ? !!o.shadow : !!obj.castShadow,
            maxDist: o.maxDist || 0
        });
    }

    function sunShadowBounds() {
        var sun = R.sun;
        if (!sun || !sun.castShadow || !sun.shadow || !sun.shadow.camera || !sun.target) return null;
        var span = (sun.shadow.camera.right || 40) + 14;
        var tx = sun.target.position.x, tz = sun.target.position.z;
        return { x0: tx - span, x1: tx + span, z0: tz - span, z1: tz + span };
    }

    function updateCullChunks(cam) {
        var list = R.cullChunks;
        if (!list || !list.length || !cam) return;
        cam.updateMatrixWorld();
        _cullProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        _cullFrust.setFromProjectionMatrix(_cullProj);
        var cx = cam.position.x, cz = cam.position.z;
        var over = !!R.fly || (R.lift || 0) > 0.3;
        var sb = sunShadowBounds();
        var i, c, pad, vis, dx, dz;
        for (i = 0; i < list.length; i++) {
            c = list[i];
            if (!c.mesh) continue;
            if (!over && c.maxDist > 0) {
                dx = c.cx - cx; dz = c.cz - cz;
                if (dx * dx + dz * dz > c.maxDist * c.maxDist) {
                    c.mesh.visible = false;
                    continue;
                }
            }
            // Shadow casters inside the active sun shadow box keep a wider
            // margin so an off-screen tree just beside the camera still casts
            // its shadow into the view.
            pad = (c.shadow && sb && c.cx + c.r >= sb.x0 && c.cx - c.r <= sb.x1 &&
                c.cz + c.r >= sb.z0 && c.cz - c.r <= sb.z1) ? 16 : 3.5;
            _cullSph.center.set(c.cx, c.cy, c.cz);
            _cullSph.radius = c.r + pad;
            vis = _cullFrust.intersectsSphere(_cullSph);
            c.mesh.visible = vis;
        }
    }

    // Build ONE InstancedMesh per lot (preserving exact mesh names & full
    // counts on buildHole for tests). On large estates (> 64 u span, >= 24
    // instances), register compact typed arrays in R.instCull so updateLOD
    // packs only in-frustum / in-range instances each time the camera moves —
    // 1 draw call per lot instead of splitting into hundreds of chunk draws.
    function buildInstancedChunks(group, geo, mat, entries, name, opts) {
        var n = entries.length, i, o = opts || {};
        if (!n) return;
        var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        var hasColor = false;
        for (i = 0; i < n; i++) {
            var ex = entries[i].x, ez = entries[i].z;
            if (ex < minX) minX = ex; if (ex > maxX) maxX = ex;
            if (ez < minZ) minZ = ez; if (ez > maxZ) maxZ = ez;
            if (entries[i].c) hasColor = true;
        }
        var mesh = new THREE.InstancedMesh(geo, mat, n);
        for (i = 0; i < n; i++) {
            mesh.setMatrixAt(i, entries[i].m);
            if (hasColor && entries[i].c) mesh.setColorAt(i, entries[i].c);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        if (o.depth) mesh.customDepthMaterial = o.depth;
        mesh.castShadow = !!o.castShadow;
        mesh.receiveShadow = o.receiveShadow !== false;
        mesh.frustumCulled = false;
        if (name) mesh.name = name;
        group.add(mesh);

        if (n >= 24 && Math.max(maxX - minX, maxZ - minZ) > 64) {
            var m16 = new Float32Array(n * 16);
            var xs = new Float32Array(n), ys = new Float32Array(n), zs = new Float32Array(n);
            var c3 = hasColor ? new Float32Array(n * 3) : null;
            for (i = 0; i < n; i++) {
                var it = entries[i];
                it.m.toArray(m16, i * 16);
                xs[i] = it.x; ys[i] = it.y; zs[i] = it.z;
                if (c3 && it.c) {
                    c3[i * 3] = it.c.r; c3[i * 3 + 1] = it.c.g; c3[i * 3 + 2] = it.c.b;
                }
            }
            if (!R.instCull) R.instCull = [];
            R.instCull.push({
                mesh: mesh, n: n, m16: m16, c3: c3, xs: xs, ys: ys, zs: zs,
                yOff: o.yOff || 2, r: (o.yRad || 4) + (o.padR || 3),
                shadow: !!o.castShadow, maxDist: o.maxDist || 0
            });
        }
    }

    function updateInstCull(cx, cz, over, hasFrust, sb) {
        var list = R.instCull;
        if (!list || !list.length) return;
        var fogLim = (R.fogFar || 180) + 18;
        var k, L, mesh, n, m16, c3, xs, ys, zs, outM, outC, out, i, r, yOff, sh, maxD, maxD2, dx, dz, inF, inSh, x, z;
        for (k = 0; k < list.length; k++) {
            L = list[k];
            mesh = L.mesh;
            if (!mesh) continue;
            n = L.n; m16 = L.m16; c3 = L.c3;
            outM = mesh.instanceMatrix.array;
            outC = c3 && mesh.instanceColor ? mesh.instanceColor.array : null;
            if (!hasFrust) {
                if (mesh.count !== n || !mesh.visible) {
                    outM.set(m16);
                    if (outC) outC.set(c3);
                    mesh.count = n;
                    mesh.visible = true;
                    mesh.instanceMatrix.needsUpdate = true;
                    if (outC) mesh.instanceColor.needsUpdate = true;
                }
                continue;
            }
            xs = L.xs; ys = L.ys; zs = L.zs;
            r = L.r; yOff = L.yOff; sh = L.shadow && !over && !!sb;
            maxD = over ? 0 : (L.maxDist > 0 ? Math.min(L.maxDist, fogLim) : fogLim);
            maxD2 = maxD * maxD;
            out = 0;
            for (i = 0; i < n; i++) {
                x = xs[i]; z = zs[i];
                if (maxD > 0) {
                    dx = x - cx; dz = z - cz;
                    if (dx * dx + dz * dz > maxD2) continue;
                }
                _cullSph.center.set(x, ys[i] + yOff, z);
                _cullSph.radius = r + 5;
                inF = _cullFrust.intersectsSphere(_cullSph);
                if (!inF) {
                    if (!sh) continue;
                    inSh = x + r >= sb.x0 && x - r <= sb.x1 && z + r >= sb.z0 && z - r <= sb.z1;
                    if (!inSh) continue;
                }
                outM.set(m16.subarray(i * 16, i * 16 + 16), out * 16);
                if (outC) {
                    outC[out * 3] = c3[i * 3];
                    outC[out * 3 + 1] = c3[i * 3 + 1];
                    outC[out * 3 + 2] = c3[i * 3 + 2];
                }
                out++;
            }
            mesh.count = out;
            mesh.visible = out > 0;
            mesh.instanceMatrix.needsUpdate = true;
            if (outC) mesh.instanceColor.needsUpdate = true;
        }
    }

    // Merge world-space shoreSheet BufferGeometries (position, shore, optional flow).
    function mergeWaterSheets(parts) {
        var verts = 0, idx = 0, i, k, g, pos, sh, fl, ix, hasFlow = false;
        for (i = 0; i < parts.length; i++) {
            g = parts[i];
            pos = g.attributes.position;
            verts += pos.count;
            idx += g.index ? g.index.count : pos.count;
            if (g.attributes.flow) hasFlow = true;
        }
        var P3 = new Float32Array(verts * 3), S4 = new Float32Array(verts * 4);
        var F2 = hasFlow ? new Float32Array(verts * 2) : null;
        var I = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
        var at = 0, ia = 0;
        for (i = 0; i < parts.length; i++) {
            g = parts[i];
            pos = g.attributes.position; sh = g.attributes.shore; fl = g.attributes.flow; ix = g.index;
            P3.set(pos.array, at * 3);
            if (sh) S4.set(sh.array, at * 4);
            if (F2 && fl) F2.set(fl.array, at * 2);
            if (ix) for (k = 0; k < ix.count; k++) I[ia++] = ix.getX(k) + at;
            else for (k = 0; k < pos.count; k++) I[ia++] = at + k;
            at += pos.count;
            g.dispose();
        }
        var out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.BufferAttribute(P3, 3));
        out.setAttribute('shore', new THREE.BufferAttribute(S4, 4));
        if (F2) out.setAttribute('flow', new THREE.BufferAttribute(F2, 2));
        out.setIndex(new THREE.BufferAttribute(I, 1));
        out.computeBoundingSphere();
        return out;
    }

    // Open-top box geometry (5 faces, no +y lid) so water murk sides draw in
    // 1 single-material draw call instead of 5 multi-material box groups.
    function openTopBoxGeo(w, h, d) {
        var g = new THREE.BoxGeometry(w, h, d);
        var ix = g.index, arr = ix.array, out = new Uint16Array(30), o = 0, i;
        // BoxGeometry groups: 0:+x (0..5), 1:-x (6..11), 2:+y (12..17), 3:-y (18..23), 4:+z (24..29), 5:-z (30..35)
        for (i = 0; i < 36; i++) {
            if (i >= 12 && i < 18) continue;
            out[o++] = arr[i];
        }
        g.setIndex(new THREE.BufferAttribute(out, 1));
        g.clearGroups();
        return g;
    }

    function flushWaterBatch(group) {
        var wb = R.waterBatch, wsb = R.waterSheetBatch, bs = R.burnShores, br = R.burnReeds;
        var key, lot, geo, mesh, k, i, o, verts, idx, P3, C4, N3, I, at, ia;
        R.waterBatch = null;
        R.waterSheetBatch = null;
        R.burnShores = null;
        R.burnReeds = null;
        for (key in wb || {}) {
            lot = wb[key];
            if (!lot.parts.length) continue;
            geo = mergePlacedGeos(lot.parts, 0, 0, 0);
            mesh = new THREE.Mesh(geo, lot.mat);
            mesh.receiveShadow = !!lot.receiveShadow;
            mesh.castShadow = false;
            mesh.frustumCulled = true;
            group.add(mesh);
        }
        for (key in wsb || {}) {
            lot = wsb[key];
            if (!lot.parts.length) continue;
            geo = mergeWaterSheets(lot.parts);
            mesh = new THREE.Mesh(geo, lot.mat);
            mesh.name = 'pond-water';
            mesh.frustumCulled = true;
            group.add(mesh);
        }
        if (bs) {
            var shoreMat = new THREE.MeshLambertMaterial({
                vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
                polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
            });
            for (key in bs) {
                lot = bs[key];
                if (!lot.length) continue;
                verts = 0; idx = 0;
                for (i = 0; i < lot.length; i++) { verts += lot[i].pos.length / 3; idx += lot[i].idx.length; }
                P3 = new Float32Array(verts * 3); C4 = new Float32Array(verts * 4); N3 = new Float32Array(verts * 3);
                I = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
                at = 0; ia = 0;
                for (i = 0; i < lot.length; i++) {
                    o = lot[i];
                    P3.set(o.pos, at * 3);
                    C4.set(o.col, at * 4);
                    for (k = 0; k < o.idx.length; k++) I[ia++] = o.idx[k] + at;
                    at += o.pos.length / 3;
                }
                for (k = 1; k < N3.length; k += 3) N3[k] = 1;
                geo = new THREE.BufferGeometry();
                geo.setAttribute('position', new THREE.BufferAttribute(P3, 3));
                geo.setAttribute('color', new THREE.BufferAttribute(C4, 4));
                geo.setAttribute('normal', new THREE.BufferAttribute(N3, 3));
                geo.setIndex(new THREE.BufferAttribute(I, 1));
                geo.computeBoundingSphere();
                mesh = new THREE.Mesh(geo, shoreMat);
                mesh.receiveShadow = true;
                mesh.renderOrder = 1;
                mesh.name = 'burn-shore';
                mesh.frustumCulled = true;
                group.add(mesh);
            }
        }
        if (br && br.length) {
            var reedGeo = new THREE.ConeGeometry(0.06, 1, 3, 1);
            reedGeo.translate(0, 0.5, 0);
            var reedMat = DW.addSway(new THREE.MeshLambertMaterial({ color: 0xffffff }), 0.07, 0.05);
            buildInstancedChunks(group, reedGeo, reedMat, br, 'burn-reeds', {
                castShadow: true, receiveShadow: true, yOff: 0.4, yRad: 1, padR: 2, maxDist: 85
            });
        }
    }

    // Merge static same-material direct Mesh children inside an estate decor
    // group (farmhouse, clubhouse, pylon, bale, sleeper, etc.) in local space
    // so a 44-box clubhouse draws in 4 calls instead of 44 (x2 with shadows).
    function mergeStaticGroup(dg) {
        var lots = {}, ch = dg.children.slice(), i, c, g, k, mat, key;
        for (i = 0; i < ch.length; i++) {
            c = ch[i];
            if (!c.isMesh || c.isInstancedMesh || !c.geometry || !c.material || Array.isArray(c.material)) continue;
            mat = c.material;
            if (mat.type !== 'MeshLambertMaterial' || mat.transparent || mat.vertexColors || c.customDepthMaterial) continue;
            g = c.geometry;
            if (!g.attributes.position || !g.attributes.normal || g.attributes.color) continue;
            key = mat.uuid + '|' + (c.castShadow ? 1 : 0) + '|' + (c.receiveShadow ? 1 : 0);
            (lots[key] || (lots[key] = { mat: mat, cs: c.castShadow, rs: c.receiveShadow, list: [] })).list.push(c);
        }
        for (key in lots) {
            var lot = lots[key], list = lot.list;
            if (list.length < 2) continue;
            var verts = 0, idx = 0, hasUv = true;
            for (i = 0; i < list.length; i++) {
                g = list[i].geometry;
                verts += g.attributes.position.count;
                idx += g.index ? g.index.count : g.attributes.position.count;
                if (!g.attributes.uv) hasUv = false;
            }
            var P3 = new Float32Array(verts * 3), N3 = new Float32Array(verts * 3);
            var U2 = hasUv ? new Float32Array(verts * 2) : null;
            var I = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
            var at = 0, ia = 0;
            for (i = 0; i < list.length; i++) {
                c = list[i]; g = c.geometry;
                c.updateMatrix();
                _sn.getNormalMatrix(c.matrix);
                var pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv, ix = g.index;
                for (k = 0; k < pos.count; k++) {
                    _sv.fromBufferAttribute(pos, k).applyMatrix4(c.matrix);
                    P3[(at + k) * 3] = _sv.x; P3[(at + k) * 3 + 1] = _sv.y; P3[(at + k) * 3 + 2] = _sv.z;
                    _sv.fromBufferAttribute(nor, k).applyMatrix3(_sn).normalize();
                    N3[(at + k) * 3] = _sv.x; N3[(at + k) * 3 + 1] = _sv.y; N3[(at + k) * 3 + 2] = _sv.z;
                    if (U2 && uv) { U2[(at + k) * 2] = uv.getX(k); U2[(at + k) * 2 + 1] = uv.getY(k); }
                }
                if (ix) for (k = 0; k < ix.count; k++) I[ia++] = ix.getX(k) + at;
                else for (k = 0; k < pos.count; k++) I[ia++] = at + k;
                at += pos.count;
                dg.remove(c);
                g.dispose();
            }
            var out = new THREE.BufferGeometry();
            out.setAttribute('position', new THREE.BufferAttribute(P3, 3));
            out.setAttribute('normal', new THREE.BufferAttribute(N3, 3));
            if (U2) out.setAttribute('uv', new THREE.BufferAttribute(U2, 2));
            out.setIndex(new THREE.BufferAttribute(I, 1));
            out.computeBoundingSphere();
            var m = new THREE.Mesh(out, lot.mat);
            m.castShadow = lot.cs;
            m.receiveShadow = lot.rs;
            dg.add(m);
        }
    }

    // Merge a list of BufferGeometry pieces translated by (ox, oy, oz) into one
    // indexed BufferGeometry (all pieces share the same material).
    function mergePlacedGeos(parts, shiftX, shiftY, shiftZ) {
        var verts = 0, idx = 0, i, k, p, g, pos, nor, uv, ix;
        var rim;
        for (i = 0; i < parts.length; i++) {
            g = parts[i].geo;
            pos = g.attributes.position;
            verts += pos.count;
            idx += g.index ? g.index.count : pos.count;
        }
        var P3 = new Float32Array(verts * 3), N3 = new Float32Array(verts * 3), U2 = new Float32Array(verts * 2);
        var I = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
        var at = 0, ia = 0, sx = shiftX || 0, sy = shiftY || 0, sz = shiftZ || 0;
        for (i = 0; i < parts.length; i++) {
            p = parts[i]; g = p.geo;
            pos = g.attributes.position; nor = g.attributes.normal; uv = g.attributes.uv; ix = g.index;
            if (g.attributes.fwyRim) {
                if (!rim) rim = new Uint8Array(verts);
                rim.set(g.attributes.fwyRim.array, at);
            }
            var dx = p.x - sx, dy = p.y - sy, dz = p.z - sz;
            for (k = 0; k < pos.count; k++) {
                P3[(at + k) * 3] = pos.getX(k) + dx;
                P3[(at + k) * 3 + 1] = pos.getY(k) + dy;
                P3[(at + k) * 3 + 2] = pos.getZ(k) + dz;
                if (nor) {
                    N3[(at + k) * 3] = nor.getX(k);
                    N3[(at + k) * 3 + 1] = nor.getY(k);
                    N3[(at + k) * 3 + 2] = nor.getZ(k);
                }
                if (uv) {
                    U2[(at + k) * 2] = uv.getX(k);
                    U2[(at + k) * 2 + 1] = uv.getY(k);
                }
            }
            if (ix) for (k = 0; k < ix.count; k++) I[ia++] = ix.getX(k) + at;
            else for (k = 0; k < pos.count; k++) I[ia++] = at + k;
            at += pos.count;
            g.dispose();
        }
        var out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.BufferAttribute(P3, 3));
        out.setAttribute('normal', new THREE.BufferAttribute(N3, 3));
        out.setAttribute('uv', new THREE.BufferAttribute(U2, 2));
        if (rim) out.setAttribute('fwyRim', new THREE.BufferAttribute(rim, 1, true));
        out.setIndex(new THREE.BufferAttribute(I, 1));
        out.computeBoundingSphere();
        return out;
    }

    function flushPadBatch(group) {
        var batch = R.padBatch, key, lot, mesh, geo;
        R.padBatch = null;
        for (key in batch || {}) {
            lot = batch[key];
            if (!lot.parts.length) continue;
            geo = mergePlacedGeos(lot.parts, 0, 0, 0);
            mesh = new THREE.Mesh(geo, lot.mat);
            mesh.receiveShadow = true;
            mesh.castShadow = !!lot.castShadow;
            mesh.frustumCulled = true;
            group.add(mesh);
        }
    }

    function flushShellBatch(group) {
        var batch = R.shellBatch, key, lot, i, sx, sz, n, p, geo, mesh, maxR;
        R.shellBatch = null;
        for (key in batch || {}) {
            lot = batch[key];
            n = lot.parts.length;
            if (!n) continue;
            sx = 0; sz = 0;
            for (i = 0; i < n; i++) { sx += lot.parts[i].x; sz += lot.parts[i].z; }
            sx /= n; sz /= n;
            maxR = 0;
            for (i = 0; i < n; i++) {
                p = lot.parts[i];
                maxR = Math.max(maxR, Math.hypot(p.x - sx, p.z - sz) + (p.r || 0));
            }
            geo = mergePlacedGeos(lot.parts, sx, 0, sz);
            mesh = new THREE.Mesh(geo, lot.mat);
            mesh.position.set(sx, 0, sz);
            mesh.receiveShadow = true;
            mesh.renderOrder = 1;
            mesh.visible = lot.layer < DW.shellCountFor();
            mesh.frustumCulled = true;
            mesh.matrixAutoUpdate = false;
            mesh.updateMatrix();
            group.add(mesh);
            R.shells.push({
                mesh: mesh, x: sx, z: sz, r: maxR, layer: lot.layer, batched: true,
                k: lot.k, phase: (sx * 0.7 + sz * 1.3) % 6.283 + lot.f * 1.4
            });
        }
    }

    var _standAt = new THREE.Object3D();
    function stand(group, geo, mat, x, y, z, rx, ry, rz, sx, sy, sz, swayY) {
        if (!R.standing) {
            // Not inside a build (nothing calls it so): a mesh, as it was.
            var one = new THREE.Mesh(geo, mat);
            one.position.set(x, y, z);
            one.rotation.set(rx || 0, ry || 0, rz || 0);
            one.scale.set(sx || 1, sy || 1, sz || 1);
            one.castShadow = one.receiveShadow = true;
            if (mat.alphaTest && mat.map) one.customDepthMaterial = DW.leafDepth();
            group.add(one);
            return;
        }
        _standAt.position.set(x, y, z);
        _standAt.rotation.set(rx || 0, ry || 0, rz || 0);
        _standAt.scale.set(sx || 1, sy || 1, sz || 1);
        _standAt.updateMatrix();
        var lot = R.standing[mat.uuid] || (R.standing[mat.uuid] = { mat: mat, parts: [], verts: 0, idx: 0 });
        var n = geo.attributes.position.count;
        lot.parts.push({ geo: geo, m: _standAt.matrix.clone(), x: x, z: z, swayY: swayY });
        lot.verts += n;
        lot.idx += geo.index ? geo.index.count : n;
    }

    var _sv = new THREE.Vector3(), _sn = new THREE.Matrix3();
    function standAll(group) {
        var lots = R.standing, key, lot, i, k, part, pos, nor, uv, ix, at, ia, mesh, geo;
        R.standing = null;
        for (key in lots || {}) {
            lot = lots[key];
            // On large estates (> 56 u span, >= 24 pieces), split into 36×36 u
            // spatial cells so Three.js frustum-culls each chunk in both the
            // main camera pass and the sun's shadow pass.
            var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
            for (i = 0; i < lot.parts.length; i++) {
                part = lot.parts[i];
                if (part.x < minX) minX = part.x; if (part.x > maxX) maxX = part.x;
                if (part.z < minZ) minZ = part.z; if (part.z > maxZ) maxZ = part.z;
            }
            var cells = {};
            if (lot.parts.length >= 24 && Math.max(maxX - minX, maxZ - minZ) > 56) {
                for (i = 0; i < lot.parts.length; i++) {
                    part = lot.parts[i];
                    var ck = Math.floor(part.x / 36) + ',' + Math.floor(part.z / 36);
                    var cl = cells[ck] || (cells[ck] = { parts: [], verts: 0, idx: 0 });
                    var pn = part.geo.attributes.position.count;
                    cl.parts.push(part);
                    cl.verts += pn;
                    cl.idx += part.geo.index ? part.geo.index.count : pn;
                }
            } else {
                cells['0'] = lot;
            }
            var hasSway = !!(lot.mat.userData && lot.mat.userData.worldSway);
            for (var cKey in cells) {
                var sub = cells[cKey];
                var P3 = new Float32Array(sub.verts * 3), N3 = new Float32Array(sub.verts * 3);
                var U2 = new Float32Array(sub.verts * 2);
                /* A leaf-card crown (addTree, a thicket's) carries its shade in
                   its vertex colours and which part is leaf in `aLeaf`; a
                   material that reads colours gets them merged too. */
                var C3 = lot.mat.vertexColors ? new Float32Array(sub.verts * 3) : null;
                var L1 = C3 ? new Float32Array(sub.verts) : null, col, lf;
                var SW3 = hasSway ? new Float32Array(sub.verts * 3) : null;
                var I = sub.verts > 65535 ? new Uint32Array(sub.idx) : new Uint16Array(sub.idx);
                at = 0; ia = 0;
                for (i = 0; i < sub.parts.length; i++) {
                    part = sub.parts[i];
                    pos = part.geo.attributes.position; nor = part.geo.attributes.normal;
                    uv = part.geo.attributes.uv; ix = part.geo.index;
                    col = part.geo.attributes.color; lf = part.geo.attributes.aLeaf;
                    _sn.getNormalMatrix(part.m);
                    var swBase = part.swayY !== undefined ? part.swayY : 0;
                    for (k = 0; k < pos.count; k++) {
                        _sv.fromBufferAttribute(pos, k).applyMatrix4(part.m);
                        P3[(at + k) * 3] = _sv.x; P3[(at + k) * 3 + 1] = _sv.y; P3[(at + k) * 3 + 2] = _sv.z;
                        if (SW3) {
                            SW3[(at + k) * 3] = part.x;
                            SW3[(at + k) * 3 + 1] = part.z;
                            SW3[(at + k) * 3 + 2] = part.swayY !== undefined ? Math.max(0, _sv.y - swBase) : 0;
                        }
                        if (nor) {
                            _sv.fromBufferAttribute(nor, k).applyMatrix3(_sn).normalize();
                            N3[(at + k) * 3] = _sv.x; N3[(at + k) * 3 + 1] = _sv.y; N3[(at + k) * 3 + 2] = _sv.z;
                        }
                        if (uv) { U2[(at + k) * 2] = uv.getX(k); U2[(at + k) * 2 + 1] = uv.getY(k); }
                        if (C3) {
                            C3[(at + k) * 3] = col ? col.getX(k) : 1; C3[(at + k) * 3 + 1] = col ? col.getY(k) : 1;
                            C3[(at + k) * 3 + 2] = col ? col.getZ(k) : 1;
                            L1[at + k] = lf ? lf.getX(k) : 1;
                        }
                    }
                    if (ix) for (k = 0; k < ix.count; k++) I[ia++] = ix.getX(k) + at;
                    else for (k = 0; k < pos.count; k++) I[ia++] = at + k;
                    at += pos.count;
                    part.geo.dispose();
                }
                geo = new THREE.BufferGeometry();
                geo.setAttribute('position', new THREE.BufferAttribute(P3, 3));
                geo.setAttribute('normal', new THREE.BufferAttribute(N3, 3));
                geo.setAttribute('uv', new THREE.BufferAttribute(U2, 2));
                if (C3) {
                    geo.setAttribute('color', new THREE.BufferAttribute(C3, 3));
                    geo.setAttribute('aLeaf', new THREE.BufferAttribute(L1, 1));
                }
                if (SW3) geo.setAttribute('aSway', new THREE.BufferAttribute(SW3, 3));
                geo.setIndex(new THREE.BufferAttribute(I, 1));
                geo.computeBoundingSphere();
                mesh = new THREE.Mesh(geo, lot.mat);
                mesh.castShadow = mesh.receiveShadow = true;
                mesh.frustumCulled = true;
                if (lot.mat.alphaTest && lot.mat.map) mesh.customDepthMaterial = DW.leafDepth();
                // How many things this mesh is, for the inspector and the tests.
                mesh.userData.standing = sub.parts.length;
                group.add(mesh);
            }
        }
    }

    function skyDome(theme, weather) {
        var mat = new THREE.ShaderMaterial({
            side: THREE.BackSide, depthWrite: false, fog: false,
            uniforms: {
                top: { value: DW.skyTint(theme.sky[0], weather, true) },
                bottom: { value: DW.skyTint(theme.sky[1], weather, true) },
                /* Not converted, unlike everything else in here. This is the
                   colour the horizon has to *match*, and what it is matching
                   is three.js's own fog on the lit materials — which reads the
                   hex as a linear value, the way this game's whole palette
                   does. Convert it and the sky ends a visibly different colour
                   from the ground it is supposed to be meeting, which is a
                   seam right across the middle of the picture. */
                fogColour: { value: DW.skyTint(theme.fog, weather, false) },
                sunColour: { value: DW.lin(theme.sun) },
                // Cloud colours are written for daylight. On the course that
                // is played after dark the same cloud is lit by a fraction as
                // much, and a white one over a night sky reads as a hole in it.
                cloudTop: { value: DW.lin(weather.cloudTop).multiplyScalar(theme.cloudLum || 1) },
                cloudBase: { value: DW.lin(weather.cloudBase).multiplyScalar(theme.cloudLum || 1) },
                sunDir: { value: new THREE.Vector3(0, 1, 0) },
                cover: { value: weather.cloud },
                sunI: { value: weather.sun },
                sharp: { value: weather.sunSharp },
                // Thick air, tall haze. Clamped so a clear sky still gets a
                // few degrees of it rather than a hard edge at the water line.
                hazeTop: { value: Math.max(0.10, Math.min(0.34, 0.40 - 0.17 * weather.fog)) },
                // Only after dark, and a solid overcast puts them out.
                starI: { value: (theme.stars || 0) * (1 - weather.cloud * 0.85) },
                drift: { value: new THREE.Vector2() }
            },
            vertexShader: SH.SKY_VS,
            fragmentShader: SH.SKY_FS
        });
        var mesh = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), mat);
        mesh.renderOrder = -1;
        R.sky = mat;
        R.skyMesh = mesh;
        return mesh;
    }

    /* ── a rail with a rounded top (v1.325.0) ────────────────────────────

       A rail was a box: two hard top edges, each a single line where the
       lit top met the shaded side, which is what made a course read as
       grey blocks laid on a green. A moulded mini golf rail is rounded
       over at the top, so it is drawn that way — a cross-section with its
       two top corners turned on a radius, swept along the rail (straight)
       or round its centre (a bend), with the normals of a true round so
       the light rolls over the edge as a soft highlight instead of
       stopping at a crease. Ends and the underside are closed flat.

       The ball still meets the box (physics never sees this): the radius
       is a few centimetres off the top corners, well above where a ball
       touches a rail. The profile is the same for a straight and a bend
       of the same thickness, so where they meet the joint is seamless. */
    function railProfile(t, h, y0) {
        var r = Math.min(t * 0.42, 0.12, h * 0.3), hw = t / 2, top = y0 + h, k, a, segs = [], arc;
        segs.push([[hw, y0, 1, 0], [hw, top - r, 1, 0]]);
        arc = [];
        for (k = 0; k <= 4; k++) {
            a = k / 4 * Math.PI / 2;
            arc.push([hw - r + Math.cos(a) * r, top - r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]);
        }
        segs.push(arc);
        segs.push([[hw - r, top, 0, 1], [-hw + r, top, 0, 1]]);
        arc = [];
        for (k = 0; k <= 4; k++) {
            a = Math.PI / 2 + k / 4 * Math.PI / 2;
            arc.push([-hw + r + Math.cos(a) * r, top - r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]);
        }
        segs.push(arc);
        segs.push([[-hw, top - r, -1, 0], [-hw, y0, -1, 0]]);
        segs.push([[-hw, y0, 0, -1], [hw, y0, 0, -1]]);
        // The outline for the end caps, once round, counter-clockwise in (s, y).
        var ring = [];
        segs.forEach(function (sg, i) {
            for (k = 0; k < sg.length - 1; k++) ring.push(sg[k]);
        });
        return { segs: segs, ring: ring };
    }

    // `frames`: [{ o: [x, y, z], s: [x, z] (unit, across), t: [x, z] (unit, along) }].
    // The side vector must be along × up, which keeps every face facing out.
    function sweepRail(prof, frames) {
        var pos = [], nrm = [], idx = [], n = frames.length, j, k, si, sg, base, f;
        for (si = 0; si < prof.segs.length; si++) {
            sg = prof.segs[si];
            base = pos.length / 3;
            for (j = 0; j < n; j++) {
                f = frames[j];
                for (k = 0; k < sg.length; k++) {
                    var p = sg[k], sh = (f.k || 0) * p[0];
                    pos.push(f.o[0] + f.s[0] * p[0] + f.t[0] * sh, f.o[1] + p[1], f.o[2] + f.s[1] * p[0] + f.t[1] * sh);
                    nrm.push(f.s[0] * p[2], p[3], f.s[1] * p[2]);
                }
            }
            for (j = 0; j < n - 1; j++) {
                for (k = 0; k < sg.length - 1; k++) {
                    var A = base + j * sg.length + k, B = A + 1, C = A + sg.length, D = C + 1;
                    idx.push(A, C, B, B, C, D);
                }
            }
        }
        // Flat ends: a fan off the outline's middle, facing back along the rail.
        [[frames[0], -1], [frames[n - 1], 1]].forEach(function (e) {
            var fr = e[0], sgn = e[1], ring = prof.ring, cs = 0, cy = 0, m;
            for (m = 0; m < ring.length; m++) { cs += ring[m][0]; cy += ring[m][1]; }
            cs /= ring.length; cy /= ring.length;
            var b0 = pos.length / 3;
            pos.push(fr.o[0] + fr.s[0] * cs, fr.o[1] + cy, fr.o[2] + fr.s[1] * cs);
            nrm.push(fr.t[0] * sgn, 0, fr.t[1] * sgn);
            var fk = fr.k || 0;
            pos[b0 * 3] += fr.t[0] * fk * cs; pos[b0 * 3 + 2] += fr.t[1] * fk * cs;
            for (m = 0; m < ring.length; m++) {
                var rs = ring[m][0];
                pos.push(fr.o[0] + fr.s[0] * rs + fr.t[0] * fk * rs, fr.o[1] + ring[m][1], fr.o[2] + fr.s[1] * rs + fr.t[1] * fk * rs);
                nrm.push(fr.t[0] * sgn, 0, fr.t[1] * sgn);
            }
            for (m = 0; m < ring.length; m++) {
                var p0 = b0 + 1 + m, p1 = b0 + 1 + (m + 1) % ring.length;
                if (sgn < 0) idx.push(b0, p0, p1); else idx.push(b0, p1, p0);
            }
        });
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
        geo.setIndex(idx);
        return geo;
    }

    function roundRailOK(wall) {
        var kind = wall.kind || 'rail';
        if (kind !== 'rail' || wall.slope || wall.tower || !(wall.h > 0.2)) return false;
        if (wall.move || wall.spin || wall.swing || wall.orbit || wall.bend) return false;
        var along = wall.w >= wall.d, len = along ? wall.w : wall.d, t = along ? wall.d : wall.w;
        return t <= 0.7 && len >= t * 1.5;
    }

    /* Where two rounded rails meet (v1.356.1). A rail used to be a box, and
       two boxes overlapping at a corner made a clean square block. Rounded
       over, the same overlap does not: at an outside corner each rail's
       flat end stands proud of the other's rounded edge (a square post with
       the profile cut off it), and at the inside corner the two rounded
       edges cross and leave a pit — the little ▽ notch on top of every
       corner, and on every joint of a curve laid as chords (the owner,
       Endless's gold rails). So the drawn rails are joined the way a
       moulding is: each end that meets another rail at an angle is run to
       where the two centre lines cross and cut on the bisector (a mitre), so
       the profile turns the corner whole; a rail that ends against the side
       of another (a T) is run to that one's centre line, inside it. Only the
       drawing changes — the ball still meets the boxes.

       Returns, per wall, null or [end0, end1]: each null or { d, k } —
       `d` how far the end moves outward along the rail, `k` how far the
       end face leans outward per unit across it (the mitre's shear). */
    function railJoins(walls) {
        var info = [], i, j, a;
        for (i = 0; i < walls.length; i++) {
            var w = walls[i];
            if (!roundRailOK(w)) { info.push(null); continue; }
            var B = P.wallBox(w, 0), along = w.w >= w.d, cy = Math.cos(B.yaw), sy = Math.sin(B.yaw);
            var tl = along ? [1, 0] : [0, 1], sl = along ? [0, 1] : [-1, 0];
            info.push({
                c: [B.cx, B.cz], L: (along ? w.w : w.d) / 2, th: along ? w.d : w.w,
                top: B.base + w.h,
                T: [tl[0] * cy + tl[1] * sy, -tl[0] * sy + tl[1] * cy],
                S: [sl[0] * cy + sl[1] * sy, -sl[0] * sy + sl[1] * cy]
            });
        }
        function cross(u, v) { return u[0] * v[1] - u[1] * v[0]; }
        var out = [];
        for (i = 0; i < walls.length; i++) {
            var I = info[i];
            if (!I) { out.push(null); continue; }
            var ends = [null, null];
            for (a = 0; a < 2; a++) {
                var sgn = a ? 1 : -1, e = [I.T[0] * sgn, I.T[1] * sgn], best = null;
                for (j = 0; j < walls.length; j++) {
                    var J = info[j];
                    if (j === i || !J) continue;
                    var cr = cross(I.T, J.T);
                    if (Math.abs(cr) < 0.03) continue;
                    var df = [J.c[0] - I.c[0], J.c[1] - I.c[1]];
                    var al = cross(df, J.T) / cr, be = cross(df, I.T) / cr;
                    var dl = (al - sgn * I.L) * sgn;           // > 0: the crossing lies past this end
                    if (Math.abs(dl) > Math.max(I.th, J.th) + 0.02) continue;
                    if (Math.abs(be) > J.L + I.th + 0.02) continue;
                    var cand;
                    if (J.L - Math.abs(be) < I.th + 0.02) {
                        // A corner: both rails end here. Mitre, if they match.
                        if (Math.abs(I.top - J.top) > 0.03 || Math.abs(I.th - J.th) > 0.02) continue;
                        var ej = be > 0 ? J.T : [-J.T[0], -J.T[1]];
                        var n = [e[0] - ej[0], e[1] - ej[1]], nl = Math.hypot(n[0], n[1]);
                        if (nl < 1e-6) continue;
                        n = [n[0] / nl, n[1] / nl];
                        var en = e[0] * n[0] + e[1] * n[1];
                        if (en < 0.3) continue;
                        cand = { d: dl, k: -(I.S[0] * n[0] + I.S[1] * n[1]) / en, rank: 0 };
                    } else {
                        // A T: this one ends against the side of that one.
                        if (I.top > J.top + 0.03) continue;
                        cand = { d: dl, k: 0, rank: 1 };
                    }
                    if (!best || cand.rank < best.rank ||
                        (cand.rank === best.rank && Math.abs(cand.d) < Math.abs(best.d))) best = cand;
                }
                ends[a] = best;
            }
            out.push(ends[0] || ends[1] ? ends : null);
        }
        return out;
    }

    /* A still rail's geometry, centred as BoxGeometry(w, h, d) would be, or
       null when the wall is not a rail shape (a block, a slab, a sloped top).
       `jn` is its entry from railJoins, if any. */
    function roundRailGeo(wall, jn) {
        if (!roundRailOK(wall)) return null;
        var along = wall.w >= wall.d, len = along ? wall.w : wall.d, t = along ? wall.d : wall.w;
        var prof = railProfile(t, wall.h, -wall.h / 2);
        // along x: s = (0, 1) in (x, z); along z: s = (-1, 0) — along × up both times.
        var T = along ? [1, 0] : [0, 1], S = along ? [0, 1] : [-1, 0];
        var e0 = (jn && jn[0]) || { d: 0, k: 0 }, e1 = (jn && jn[1]) || { d: 0, k: 0 };
        var h0 = len / 2 + e0.d, h1 = len / 2 + e1.d;
        return sweepRail(prof, [
            { o: [-T[0] * h0, 0, -T[1] * h0], s: S, t: T, k: -e0.k },
            { o: [T[0] * h1, 0, T[1] * h1], s: S, t: T, k: e1.k }
        ]);
    }

    // A bend's rounded sweep, in the bend mesh's own frame (origin at its centre, y up from its base).
    function roundBendGeo(b) {
        if ((b.kind || 'rail') !== 'rail' || b.slope || !(b.h > 0.2) || b.t > 0.7) return null;
        var n = Math.max(10, Math.ceil(b.R * Math.abs(b.a1 - b.a0) / 0.07)), k, a, fr = [];
        var sg = b.a1 >= b.a0 ? 1 : -1, prof = railProfile(b.t, b.h, 0);
        for (k = 0; k <= n; k++) {
            a = b.a0 + (b.a1 - b.a0) * k / n;
            var T = [-Math.sin(a) * sg, Math.cos(a) * sg];
            fr.push({ o: [Math.cos(a) * b.R, 0, Math.sin(a) * b.R], s: [-T[1], T[0]], t: T });
        }
        return sweepRail(prof, fr);
    }

    /* The kerb round a rounded corner (courses.cornerRails), or a curved wall
       that asked to be drawn (`arc`'s `drawn`, in `b.kind`'s material), drawn
       as the one curve it is rather than as the chords the solver meets. A band of rail
       swept round the corner's centre, extruded up — and then its two curved
       faces given the radial normal they would have on a true cylinder, since
       an extrusion is shaded a facet at a time and a lit fan of facets is the
       very thing this replaces. The flat ends, top and bottom keep theirs. */
    function addBend(group, b) {
        var ro = b.R + b.t / 2, ri = b.R - b.t / 2;
        var n = Math.max(10, Math.ceil(b.R * Math.abs(b.a1 - b.a0) / 0.07)), k, a;
        var shape = new THREE.Shape();
        for (k = 0; k <= n; k++) {
            a = b.a0 + (b.a1 - b.a0) * k / n;
            if (k) shape.lineTo(Math.cos(a) * ro, -Math.sin(a) * ro);
            else shape.moveTo(Math.cos(a) * ro, -Math.sin(a) * ro);
        }
        for (k = n; k >= 0; k--) {
            a = b.a0 + (b.a1 - b.a0) * k / n;
            shape.lineTo(Math.cos(a) * ri, -Math.sin(a) * ri);
        }
        shape.closePath();
        var geo = roundBendGeo(b) || new THREE.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false });
        var rounded = !(geo instanceof THREE.ExtrudeGeometry);
        if (!rounded) geo.rotateX(-Math.PI / 2);
        if (b.slope) DW.slopeTop(geo, b.slope, b.cx, b.base, b.cz, 0, b.h);
        var pos = geo.attributes.position, nrm = geo.attributes.normal, i, x, z, l, d;
        for (i = 0; i < pos.count && !rounded; i++) {
            if (Math.abs(nrm.getY(i)) > 0.5) continue;
            x = pos.getX(i); z = pos.getZ(i); l = Math.hypot(x, z) || 1;
            d = (nrm.getX(i) * x + nrm.getZ(i) * z) / l;
            if (d > 0.7) nrm.setXYZ(i, x / l, 0, z / l);
            else if (d < -0.7) nrm.setXYZ(i, -x / l, 0, -z / l);
        }
        nrm.needsUpdate = true;
        var mat = R.surf.walls[b.kind] || R.surf.walls.rail;
        var mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(b.cx, b.base, b.cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        /* An end that stops in the open (`cap0`/`cap1`: a kerb broken by a
           gap, or a wall standing on its own) is finished round rather than
           cut off square. The cap's far side is where the chord under it
           ends — `arc` runs each chord half a thickness past its own end —
           so what is drawn is what the ball meets, near enough. */
        [[b.cap0, b.a0], [b.cap1, b.a1]].forEach(function (e) {
            if (!e[0]) return;
            var ex = b.cx + Math.cos(e[1]) * b.R, ez = b.cz + Math.sin(e[1]) * b.R, eh = b.h;
            if (b.slope) eh = b.slope.y + b.slope.sx * (ex - b.slope.x0) + b.slope.sz * (ez - b.slope.z0) + b.slope.h - b.base;
            /* On a rounded kerb the cap is turned on the rail's own profile
               (a post with the same rounded-over top), or a flat-topped
               cylinder stands proud of the rail as a knob at every end. */
            var cg;
            if (rounded) {
                var cr = Math.min(b.t * 0.42, 0.12, eh * 0.3), hw = b.t / 2, lp = [new THREE.Vector2(0, -eh / 2)], q;
                lp.push(new THREE.Vector2(hw, -eh / 2), new THREE.Vector2(hw, eh / 2 - cr));
                for (q = 1; q <= 4; q++) {
                    var qa = q / 4 * Math.PI / 2;
                    lp.push(new THREE.Vector2(hw - cr + Math.cos(qa) * cr, eh / 2 - cr + Math.sin(qa) * cr));
                }
                lp.push(new THREE.Vector2(0, eh / 2));
                cg = new THREE.LatheGeometry(lp, 20);
            } else cg = new THREE.CylinderGeometry(b.t / 2, b.t / 2, eh, 16);
            var cap = new THREE.Mesh(cg, mat);
            cap.position.set(ex, b.base + eh / 2, ez);
            cap.castShadow = true;
            cap.receiveShadow = true;
            group.add(cap);
        });
    }

    /* A windmill's sails (courses.mill), and the cap they turn on.

       What the ball meets is the foot of one sail (physics.millSail); what is
       drawn is all four, on a hub, turned by the same angle off straight down
       — so a sail is drawn exactly where its tip is solid. Each is a spar
       with a cloth panel on it and three cross-bars, which is about the least
       that reads as a sail rather than as a blade. Behind the hub the mill's
       tower carries on above the house as a tapered cap with a roof, so the
       sails are hung on something. */
    function addSails(group, wall) {
        var sl = wall.sails, W = R.surf.walls, L = sl.len, k, arm, part;
        var hz = wall.z + wall.d / 2;
        var rotor = new THREE.Group();
        rotor.position.set(sl.hx, sl.hy, hz);
        /* Three layers, front (−z, the tee's side) to back, and no two faces
           at the same depth: the spar, the cross-bars through it, then the
           cloth behind both. The cloth used to sit *inside* the spar with
           its front face level with the spar's, and two coplanar faces
           z-fight — the spar showed through the cloth as a ragged stripe
           that crawled across the blade as it turned, which on a phone read
           as a flickering sail that bent (the owner, v1.237.1). The back of
           the stack stays a hand short of the tower behind it. */
        for (k = 0; k < 4; k++) {
            arm = new THREE.Group();
            arm.rotation.z = k * Math.PI / 2;
            part = new THREE.Mesh(new THREE.BoxGeometry(0.1, L, 0.1), W.sails);
            part.position.set(0, -L / 2, -0.06);                    // −0.11 … −0.01
            arm.add(part);
            part = new THREE.Mesh(new THREE.BoxGeometry(sl.width, L * 0.76, 0.025), W.cloth);
            part.position.set(0, -L * 0.6, 0.0225);                 // +0.01 … +0.035
            arm.add(part);
            for (var b = 0; b < 3; b++) {
                part = new THREE.Mesh(new THREE.BoxGeometry(sl.width + 0.08, 0.06, 0.05), W.sails);
                part.position.set(0, -L * (0.3 + b * 0.32), -0.045); // −0.07 … −0.02
                arm.add(part);
            }
            arm.traverse(function (o) { o.castShadow = true; });
            rotor.add(arm);
        }
        part = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.34, 12), W.cap);
        part.rotation.x = Math.PI / 2;
        rotor.add(part);
        group.add(rotor);
        R.movers.push({ rotor: rotor, wall: wall });

        // The tower: from the wings' top, over the door, up past the hub,
        // and a roof on it. Narrow enough at the foot to stand clear of the
        // sails turning in front of it.
        var hs = sl.house;
        if (hs) {
            var mz = hs.z + hs.deep / 2, rise = sl.hy + 0.55 - hs.top;
            var body = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.88, rise, 8), W.tower);
            body.position.set(sl.hx, hs.top + rise / 2, mz);
            body.castShadow = true; body.receiveShadow = true;
            group.add(body);
            var roof = new THREE.Mesh(new THREE.ConeGeometry(0.86, 0.95, 8), W.cap);
            roof.position.set(sl.hx, hs.top + rise + 0.45, mz);
            roof.castShadow = true;
            group.add(roof);
            var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, mz - hz, 8), W.sails);
            shaft.rotation.x = Math.PI / 2;
            shaft.position.set(sl.hx, sl.hy, (mz + hz) / 2);
            group.add(shaft);
        }
    }

    /* Pretty water on or off, for the whole game. It is one define rather than
       one shader: the two seas are the same source, so there is no second copy
       to keep in step, and switching costs a recompile of a material that is
       drawn on at most a handful of meshes. Kept on R so a hole built after
       the switch comes out the same as the one that was on screen during it —
       buildHole throws every water material away and makes new ones. */
    R.prettyWater = true;

    function setWaterQuality(on) {
        on = !!on;
        if (on === R.prettyWater) return on;
        R.prettyWater = on;
        for (var i = 0; i < R.waterMats.length; i++) {
            var m = R.waterMats[i];
            if (on) m.defines.PRETTY = '';
            else delete m.defines.PRETTY;
            m.needsUpdate = true;
        }
        return on;
    }

    /* One reusable environment cubemap for water reflections. Baked once per
       hole (bakeWaterEnv) so every pond, burn and sea reflects the real sky
       dome, clouds, trees, banks and clubhouse at zero per-frame render cost. */
    function waterEnvTarget() {
        if (!R.waterEnvRT && THREE.WebGLCubeRenderTarget) {
            R.waterEnvRT = new THREE.WebGLCubeRenderTarget(128, {
                format: THREE.RGBAFormat,
                generateMipmaps: true,
                minFilter: THREE.LinearMipmapLinearFilter
            });
            R.waterCubeCam = new THREE.CubeCamera(0.25, 450, R.waterEnvRT);
        }
        return R.waterEnvRT;
    }

    function waterMaterial(theme, opts) {
        var alpha = opts && opts.alpha !== undefined ? opts.alpha : 1;
        var shore = !!(opts && opts.shore), flow = !!(opts && opts.flow);
        var wKey = alpha + '|' + (shore ? 1 : 0) + '|' + (flow ? 1 : 0) + '|' + (R.prettyWater ? 1 : 0);
        if (R.waterMatCache && R.waterMatCache[wKey]) return R.waterMatCache[wKey];
        var deep = DW.lin(theme.water);
        var shallow = deep.clone().lerp(DW.lin(0xffffff), 0.18);
        var defs = R.prettyWater ? { PRETTY: '' } : {};
        // Long-game water (shoreSheet, addCreek) carries per-vertex shore
        // data; mini golf water never does and compiles without it.
        if (shore) defs.SHORE = '';
        if (flow) defs.FLOW = '';
        var envRT = waterEnvTarget();
        var mat = new THREE.ShaderMaterial({
            defines: defs,
            uniforms: {
                deep: { value: deep },
                shallow: { value: shallow },
                skyColour: { value: DW.lin(theme.sky[1]) },
                // The dome's own two stops, so a reflection of the sky is a
                // reflection of *this* sky and not of a remembered blue.
                skyTop: { value: DW.lin(theme.sky[0]) },
                sunColour: { value: DW.lin(theme.sun) },
                fogColour: { value: new THREE.Color(theme.fog) },   // see skyDome
                sunDir: { value: new THREE.Vector3(0, 1, 0) },
                time: { value: 0 },
                gloss: { value: 1 },
                chop: { value: 1 },
                rain: { value: 0 },
                fogNear: { value: 24 },
                fogFar: { value: 95 },
                alpha: { value: alpha },
                wind: { value: new THREE.Vector2(0.4, 0.9) },
                envMap: { value: envRT ? envRT.texture : null },
                envMix: { value: 0 },
                cupHole: R.cupHole
            },
            vertexShader: SH.WATER_VS,
            fragmentShader: SH.WATER_FS,
            transparent: alpha < 1
        });
        R.waterMats.push(mat);
        if (R.waterMatCache) R.waterMatCache[wKey] = mat;
        return mat;
    }

    function bakeWaterEnv(hole, theme) {
        if (!R.renderer || !R.waterMats.length || !R.holeGroup) return;
        // Live World Tour portals replace the sky dome with a screen-space
        // plate that a CubeCamera cannot see; fall back to the linear sky.
        if (R.place) return;
        var rt = waterEnvTarget();
        if (!rt || !R.waterCubeCam) return;

        var seaOnly = !!(theme && theme.surround === 'water');
        var px = 0, py = (theme && theme.surroundY !== undefined ? theme.surroundY : -0.9) + 2.5, pz = 0;
        var teeX = hole && hole.tee ? hole.tee.x : 0;
        var teeZ = hole && hole.tee ? hole.tee.z : 0;
        var best = null, bestD2 = Infinity, i;
        var waters = !seaOnly && hole && hole.water ? hole.water : [];
        for (i = 0; i < waters.length; i++) {
            var w = waters[i];
            if (!w || w.lava) continue;
            var wx, wz;
            if (w.line && w.line.length) {
                var mid = w.line[Math.floor(w.line.length / 2)];
                wx = mid[0]; wz = mid[1];
            } else {
                wx = w.x + w.w * 0.5; wz = w.z + w.d * 0.5;
            }
            var dx = wx - teeX, dz = wz - teeZ, d2 = dx * dx + dz * dz;
            if (d2 < bestD2) { bestD2 = d2; best = { x: wx, y: w.y + 0.45, z: wz }; }
        }
        if (best) {
            px = best.x; py = best.y; pz = best.z;
        } else if (hole && hole.tee && hole.cup) {
            px = (hole.tee.x + hole.cup.x) * 0.5;
            pz = (hole.tee.z + hole.cup.z) * 0.5;
        }

        // Hide water meshes (avoid self-reflection feedback) and transient HUD
        // elements during the 1-shot cubemap capture. On open-sea courses,
        // capture only the outer environment (sky, clouds, distant islands and
        // coast) so a close-up lighthouse or rail does not stretch across the
        // whole ocean.
        var hidden = [];
        function hide(o) {
            if (o && o.visible) { o.visible = false; hidden.push(o); }
        }
        if (seaOnly && R.outer) {
            for (i = 0; i < R.holeGroup.children.length; i++) {
                var ch = R.holeGroup.children[i];
                if (ch !== R.outer) hide(ch);
            }
        }
        R.holeGroup.traverse(function (o) {
            if (!o.isMesh || !o.visible || !o.material) return;
            var m = o.material;
            var isWater = Array.isArray(m)
                ? m.some(function (x) { return R.waterMats.indexOf(x) >= 0; })
                : R.waterMats.indexOf(m) >= 0;
            if (isWater) hide(o);
        });
        // Hide transient gameplay objects directly on R.scene (ball, aim,
        // address club, bag, trails, FX) while keeping every light visible so
        // the scene's light count — and compiled programs — never change.
        for (i = 0; i < R.scene.children.length; i++) {
            var sc = R.scene.children[i];
            if (sc !== R.holeGroup && !sc.isLight) hide(sc);
        }
        // Restore any frustum-culled estate chunks and instanced woods so the
        // 360° water cubemap reflects trees and hills behind the camera as well.
        var shownCull = [];
        for (i = 0; i < (R.cullChunks || []).length; i++) {
            var cm = R.cullChunks[i].mesh;
            if (cm && !cm.visible) { cm.visible = true; shownCull.push(cm); }
        }
        var hadInstCull = !!(R.instCull && R.instCull.length);
        if (hadInstCull) updateInstCull(0, 0, true, false, null);
        // Turf shells are stacked alpha-tested grass layers; the solid grass
        // pad underneath is the same green, so skipping them cuts bake fill
        // rate sharply on phones and SwiftShader with no visible difference.
        for (i = 0; i < (R.shells || []).length; i++) hide(R.shells[i].mesh);

        var skyMesh = R.skyMesh, prevSkyPos = null;
        if (skyMesh) {
            prevSkyPos = skyMesh.position.clone();
            skyMesh.position.set(px, py, pz);
            skyMesh.updateMatrixWorld(true);
        }

        var prevShadowAuto = R.renderer.shadowMap.autoUpdate;
        var prevRT = R.renderer.getRenderTarget();
        rt.texture.encoding = R.renderer.outputEncoding;
        R.renderer.shadowMap.autoUpdate = false;
        try {
            R.waterCubeCam.position.set(px, py, pz);
            R.waterCubeCam.updateMatrixWorld(true);
            R.waterCubeCam.update(R.renderer, R.scene);
            for (i = 0; i < R.waterMats.length; i++) {
                R.waterMats[i].uniforms.envMix.value = 1.0;
            }
        } finally {
            R.renderer.setRenderTarget(prevRT);
            R.renderer.shadowMap.autoUpdate = prevShadowAuto;
            if (skyMesh && prevSkyPos) {
                skyMesh.position.copy(prevSkyPos);
                skyMesh.updateMatrixWorld(true);
            }
            for (i = 0; i < hidden.length; i++) hidden[i].visible = true;
            for (i = 0; i < shownCull.length; i++) shownCull[i].visible = false;
            if (hadInstCull && R.camera) {
                if (R.lodCam) R.lodCam.noFrust = true;
                DW.updateLOD(R.camera.position, true);
            }
        }
    }

    /* The rim a pond is held in.

       A water rectangle on a course whose surround is not the sea is a box
       standing on the ground the course stands on, and its surface is wherever
       the hole says it is — which on a quarry hole is the best part of two
       units above the quarry floor. Drawn as it was, that came out as a slab
       of water floating over the desert with four dark blue walls: from the
       tee it was hidden behind the pads, and from any low angle it was the
       most obviously wrong thing in the picture. Thirteen of them, over five
       courses; the turntable found every one and no assertion could have.

       Nothing about the *data* is wrong — a pond has to be at the height the
       ball splashes at. What was missing is the thing that would hold water
       there, so this is it: a kerb of the ground the course itself is standing
       on, run round the rectangle from the surface down to the surround. The
       pond then reads as a hole cut in the same block of rock the greens are
       sitting on, which is exactly what every other pad on the hole already
       looks like.

       **Its top is level with the water and never above it.** A rim standing
       proud would be a wall the ball goes straight through — the shoreline is
       a splash, not a bounce — and the one rule the scenery in this game obeys
       is that what you can see is what the ball hits.

       Four boxes rather than one grown box, because a grown box has a top face
       under the water as well and two surfaces at the same height flicker
       against each other. Where a pad borders the pond the kerb is under it,
       inside a slab that reaches the same ground, and is never seen. */
    var BANK_W = 0.4;

    function addBank(group, w, theme, depth, skip) {
        // Nothing to hold up: on a theme whose floor is near the waterline the
        // flanks are a few centimetres and the kerb would be a hairline.
        if (depth < 0.45) return;
        // A pond in a hollow (courses.pond) is held in by its own ground, and
        // a rim round its bounding box would draw the very square it is not.
        if (w.dip) return;
        var mat = DW.groundMaterial(theme);
        // Middle, middle, width, depth. The two long sides run the whole way
        // and overlap the short ones at the corners, which is how the rim
        // closes without a mitre.
        var y = w.y - depth / 2, i, s, mesh;
        var sides = [
            [w.x - BANK_W / 2, w.z + w.d / 2, BANK_W, w.d + BANK_W * 2],
            [w.x + w.w + BANK_W / 2, w.z + w.d / 2, BANK_W, w.d + BANK_W * 2],
            [w.x + w.w / 2, w.z - BANK_W / 2, w.w, BANK_W],
            [w.x + w.w / 2, w.z + w.d + BANK_W / 2, w.w, BANK_W]
        ];
        for (i = 0; i < sides.length; i++) {
            if (skip && skip.indexOf(i) >= 0) continue;
            s = sides[i];
            mesh = new THREE.Mesh(new THREE.BoxGeometry(s[2], depth, s[3]), mat);
            mesh.position.set(s[0], y, s[1]);
            mesh.receiveShadow = true;
            mesh.castShadow = true;
            group.add(mesh);
        }
    }

    /* A pond on a world's own ground (`w.grid`: the baked grid of a forged
       or sculpted hole, forge.js). The world draws its ground, so there is
       nothing to hold the water in and nothing to stand a box in: what is
       drawn is the surface alone, cut to the waterline — every cell's two
       triangles clipped to where the ground is under the water, the edge
       found along each side by where the height crosses the level. So the
       pond is the shape of its hollow, as the ball finds it (physics drowns
       only where the ground is under the level), and not the rectangle that
       bounds it (the owner's first look at one: a box of water standing in
       front of the tee). */
    function addPondOnGrid(group, w, theme) {
        var G = w.grid, pos = [], i, k;
        function corner(ci, ck) {
            var x = G.x0 + ci * G.d, z = G.z0 + ck * G.d;
            return [x, z, w.y - G.h[ck * G.nx + ci]];
        }
        function clip(tri) {
            var out = [], j, a, b, t;
            for (j = 0; j < 3; j++) {
                a = tri[j]; b = tri[(j + 1) % 3];
                if (a[2] > 0) out.push(a);
                if ((a[2] > 0) !== (b[2] > 0)) {
                    t = a[2] / (a[2] - b[2]);
                    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0]);
                }
            }
            for (j = 1; j + 1 < out.length; j++) {
                pos.push(out[0][0], w.y, out[0][1], out[j + 1][0], w.y, out[j + 1][1], out[j][0], w.y, out[j][1]);
            }
        }
        for (k = 0; k < G.nz - 1; k++) for (i = 0; i < G.nx - 1; i++) {
            var cx = G.x0 + (i + 0.5) * G.d, cz = G.z0 + (k + 0.5) * G.d;
            if (cx < w.x - G.d || cx > w.x + w.w + G.d || cz < w.z - G.d || cz > w.z + w.d + G.d) continue;
            var a = corner(i, k), b = corner(i + 1, k), c = corner(i + 1, k + 1), d = corner(i, k + 1);
            if (a[2] <= 0 && b[2] <= 0 && c[2] <= 0 && d[2] <= 0) continue;
            clip([a, b, c]); clip([a, c, d]);
        }
        if (!pos.length) return;
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        var mesh = new THREE.Mesh(geo, w.lava ? lavaMaterial(theme, { set: w.set, flow: w.flow })
            : waterMaterial(theme, { alpha: 0.8 }));
        // A hair over the level, so it does not fight the world's ground at the shore.
        mesh.position.y = 0.01;
        group.add(mesh);
    }

    /* The world's own water on a tour hole (`hole.wetGrid`, physics →
       wetCell), for when the world is not on screen. Live, the world draws
       its stream and this is put away with the ghosts; without it nothing
       drew the water at all, so the Glowwood's stand-in was a dry gully with
       a teal fairway beside it that read as the stream (the owner: "this map
       is broken"). Drawn where the ball drowns: a sheet draped over the bed
       of the wet cells, its shore about half way to the next dry grid point,
       which is where wetCell's box ends. */
    function addWetOnGrid(group, hole, theme) {
        var G = hole.wetGrid, pos = [], i, k;
        if (!G || !G.n) return;
        /* The shore is the bed's own contour at the level nine wet cells in
           ten lie under, taken only next to the wet cells: the grid's mask
           alone drew a staircase down a diagonal stream. */
        var lv = [];
        for (k in G.on) lv.push(G.h[k]);
        lv.sort(function (p, q) { return p - q; });
        var L = lv[Math.min(lv.length - 1, Math.floor(lv.length * 0.9))] + 0.02;
        function wet(ci, ck) {
            var di, dk, ii, kk;
            for (dk = -1; dk <= 1; dk++) for (di = -1; di <= 1; di++) {
                ii = ci + di; kk = ck + dk;
                if (ii < 0 || kk < 0 || ii >= G.nx || kk >= G.nz) continue;
                if (G.on[kk * G.nx + ii]) return L - G.h[ck * G.nx + ci];
            }
            return -1;
        }
        function corner(ci, ck) {
            var c = ck * G.nx + ci;
            return [G.x0 + ci * G.d, G.z0 + ck * G.d, wet(ci, ck), G.h[c]];
        }
        function clip(tri) {
            var out = [], j, a, b, t;
            for (j = 0; j < 3; j++) {
                a = tri[j]; b = tri[(j + 1) % 3];
                if (a[2] > 0) out.push(a);
                if ((a[2] > 0) !== (b[2] > 0)) {
                    t = a[2] / (a[2] - b[2]);
                    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0, a[3] + (b[3] - a[3]) * t]);
                }
            }
            for (j = 1; j + 1 < out.length; j++) {
                pos.push(out[0][0], out[0][3], out[0][1], out[j + 1][0], out[j + 1][3], out[j + 1][1], out[j][0], out[j][3], out[j][1]);
            }
        }
        for (k = 0; k < G.nz - 1; k++) for (i = 0; i < G.nx - 1; i++) {
            var a = corner(i, k), b = corner(i + 1, k), c = corner(i + 1, k + 1), d = corner(i, k + 1);
            if (a[2] <= 0 && b[2] <= 0 && c[2] <= 0 && d[2] <= 0) continue;
            clip([a, b, c]); clip([a, c, d]);
        }
        if (!pos.length) return;
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        var mat = waterMaterial(theme, { alpha: 0.85 });
        /* Level with the tips of the rough it is laid over, not with the
           ground under them: a sheet a hair over the bed was drowned in the
           grass, which stands taller than the stream is drawn deep. */
        mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
        var mesh = new THREE.Mesh(geo, mat);
        mesh.position.y = (DW.SHELL_HEIGHT.rough || 0.2) + 0.03;
        mesh.renderOrder = 1;
        group.add(mesh);
    }

    /* Lava (physics → "lava, and the crust"; the shader is SH.LAVA_FS). One
       material per surface, so a crust's sheet can be told its own phase. */
    function lavaMaterial(theme, opts) {
        opts = opts || {};
        var mat = new THREE.ShaderMaterial({
            uniforms: {
                fogColour: { value: new THREE.Color(theme.fog) },
                fogNear: { value: 24 },
                fogFar: { value: 95 },
                time: { value: 0 },
                set: { value: opts.set !== undefined ? opts.set : 0.48 },
                warn: { value: 0 },
                alpha: { value: 1 },
                flow: { value: new THREE.Vector2(opts.flow ? opts.flow[0] : 0.05, opts.flow ? opts.flow[1] : 0.12) }
            },
            vertexShader: SH.WATER_VS,
            fragmentShader: SH.LAVA_FS,
            transparent: !!opts.sheet,
            depthWrite: !opts.sheet
        });
        R.lavaMats.push(mat);
        return mat;
    }

    /* A lava pool is drawn as the pond is — a box from its surface down to
       the surround, held in by the same kerb of the course's ground — with
       the lava on top and cooled black rock for its sides. No bed: it is
       not something you see into. */
    function addLava(group, w, theme) {
        var depth = Math.max(0.6, w.y - theme.surroundY + 0.2);
        var rock = new THREE.MeshLambertMaterial({ color: 0x1a1412 });
        var top = lavaMaterial(theme, { set: w.set, flow: w.flow });
        /* `spill` names the sides that pour into a lower pool next door
           (0 −x, 1 +x, 2 −z, 3 +z, as addBank counts them): that face is
           drawn in lava too — in world space the shader smears it down the
           face, which is a lavafall — and gets no kerb. */
        var spill = w.spill || [];
        var side = function (k) { return spill.indexOf(k) >= 0 ? top : rock; };
        // Box material order: +x, -x, +y, -y, +z, -z.
        var mesh = new THREE.Mesh(new THREE.BoxGeometry(w.w, depth, w.d),
            [side(1), side(0), top, rock, side(3), side(2)]);
        mesh.position.set(w.x + w.w / 2, w.y - depth / 2, w.z + w.d / 2);
        group.add(mesh);
        /* The kerb a hair under the surface rather than level with it: a
           pool flush with the lawn (a crust's) would otherwise stand its
           kerb a few centimetres proud along the lawn's edge. */
        addBank(group, { x: w.x, z: w.z, w: w.w, d: w.d, y: w.y - 0.04, dip: w.dip }, theme, depth,
            spill.concat(w.held || []));
    }

    /* A crust: a sheet of the same lava laid a hair over its pool, all
       plates (`set` 1), shown while the crust is set and gone while it is
       molten. stepLava reads its phase off the world's clock every frame —
       the clock physics.drown asks — so what is drawn is what the ball
       meets: the seams start to glow CRUST_WARN before the melt. */
    function addCrust(group, c, hole, theme) {
        var lw = P.waterAt(hole, c.x + c.w / 2, c.z + c.d / 2);
        var y = (lw ? lw.y : 0) + 0.006;
        var geo = new THREE.PlaneGeometry(c.w, c.d);
        geo.rotateX(-Math.PI / 2);
        var mat = lavaMaterial(theme, { set: 1, sheet: true, flow: lw && lw.flow });
        var mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(c.x + c.w / 2, y, c.z + c.d / 2);
        mesh.renderOrder = 2;
        group.add(mesh);
        R.crusts.push({ crust: c, mesh: mesh, mat: mat });
    }

    var _crust = {};
    function stepLava(world) {
        var i, u, k, c, f, fade;
        for (i = 0; i < (R.lavaMats || []).length; i++) {
            u = R.lavaMats[i].uniforms;
            u.time.value = R.clock;
            if (R.scene.fog) {
                u.fogNear.value = R.scene.fog.near;
                u.fogFar.value = R.scene.fog.far;
                u.fogColour.value.copy(R.scene.fog.color);
            }
        }
        for (k = 0; k < (R.crusts || []).length; k++) {
            c = R.crusts[k];
            f = P.crustPhase(c.crust, world ? world.time : R.clock, _crust);
            // It sets at once (the physics does), and so does the picture;
            // molten, the sheet is simply not there.
            fade = f.set;
            c.mesh.visible = fade > 0.001;
            c.mat.uniforms.alpha.value = fade;
            c.mat.uniforms.warn.value = f.warn * f.set;
        }
    }

    /* The surface of a long-game pond or burn, as a sheet that knows its
       shore (the water shader's SHORE path). A grid over the water's
       rectangle, every point asked how deep the water is over the ground
       there (physics' own surfaceTop: a hollow's floor, a pad's top, or
       nothing at all, which is the open box of a dug pond); then a signed
       distance to the waterline, seeded where the depth crosses zero along
       a grid edge and swept out both ways, so the fringe the shader draws
       lands on the line where the ground actually cuts the water. The
       rectangle's own edge counts as shore too: there the water meets its
       kerb. A burn (`w.line`) also gets its distance down and across the
       line and the direction downstream, which is what makes it run. */
    function shoreSheet(w, hole, openDepth) {
        var h = Math.max(0.3, Math.sqrt(w.w * w.d / 14000));
        var nx = Math.max(2, Math.ceil(w.w / h) + 1), nz = Math.max(2, Math.ceil(w.d / h) + 1);
        var hx = w.w / (nx - 1), hz = w.d / (nz - 1), N = nx * nz;
        var dep = new Float32Array(N), sd = new Float32Array(N), i, k, c;
        for (k = 0; k < nz; k++) for (i = 0; i < nx; i++) {
            var su = P.surfaceTop(hole, w.x + i * hx, w.z + k * hz);
            dep[k * nx + i] = su ? w.y - su.y : openDepth;
        }
        var BIG = 1e4;
        for (c = 0; c < N; c++) sd[c] = BIG;
        // Seeds: along each grid edge whose ends disagree, the crossing.
        function seed(a, b, len) {
            var da = dep[a], db = dep[b];
            if ((da > 0) === (db > 0)) return;
            var t = da / (da - db);
            var va = t * len, vb = (1 - t) * len;
            if (va < Math.abs(sd[a])) sd[a] = da > 0 ? va : -va;
            if (vb < Math.abs(sd[b])) sd[b] = db > 0 ? vb : -vb;
        }
        for (k = 0; k < nz; k++) for (i = 0; i < nx; i++) {
            c = k * nx + i;
            if (i + 1 < nx) seed(c, c + 1, hx);
            if (k + 1 < nz) seed(c, c + nx, hz);
        }
        // Sweep (8-neighbour chamfer), keeping each side's sign.
        var dd = Math.hypot(hx, hz), mag = new Float32Array(N);
        for (c = 0; c < N; c++) mag[c] = Math.abs(sd[c]);
        function relax(c, o, len) { if (mag[o] + len < mag[c]) mag[c] = mag[o] + len; }
        for (k = 0; k < nz; k++) for (i = 0; i < nx; i++) {
            c = k * nx + i;
            if (i > 0) relax(c, c - 1, hx);
            if (k > 0) { relax(c, c - nx, hz); if (i > 0) relax(c, c - nx - 1, dd); if (i + 1 < nx) relax(c, c - nx + 1, dd); }
        }
        for (k = nz - 1; k >= 0; k--) for (i = nx - 1; i >= 0; i--) {
            c = k * nx + i;
            if (i + 1 < nx) relax(c, c + 1, hx);
            if (k + 1 < nz) { relax(c, c + nx, hz); if (i + 1 < nx) relax(c, c + nx + 1, dd); if (i > 0) relax(c, c + nx - 1, dd); }
        }
        var line = w.line && w.line.length > 1 ? w.line : null, cum = [0];
        if (line) for (c = 1; c < line.length; c++) {
            cum.push(cum[c - 1] + Math.hypot(line[c][0] - line[c - 1][0], line[c][1] - line[c - 1][1]));
        }
        var pos = new Float32Array(N * 3), sh = new Float32Array(N * 4), fl = line ? new Float32Array(N * 2) : null;
        for (k = 0; k < nz; k++) for (i = 0; i < nx; i++) {
            c = k * nx + i;
            var x = w.x + i * hx, z = w.z + k * hz;
            var edge = Math.min(i * hx, (nx - 1 - i) * hx, k * hz, (nz - 1 - k) * hz);
            var m = dep[c] > 0 ? Math.min(mag[c], edge) : -mag[c];
            pos[c * 3] = x; pos[c * 3 + 1] = w.y; pos[c * 3 + 2] = z;
            sh[c * 4] = m; sh[c * 4 + 1] = dep[c];
            if (line) {
                var best = Infinity, bs = 0, bv = 0, btx = 1, btz = 0;
                for (var j = 0; j + 1 < line.length; j++) {
                    var ax = line[j][0], az = line[j][1], ex = line[j + 1][0] - ax, ez = line[j + 1][1] - az;
                    var L = Math.hypot(ex, ez) || 1, tx = ex / L, tz = ez / L;
                    var u = (x - ax) * tx + (z - az) * tz, uc = Math.max(0, Math.min(L, u));
                    var v = -(x - ax) * tz + (z - az) * tx;
                    var d2 = (u - uc) * (u - uc) + v * v;
                    if (d2 < best) { best = d2; bs = cum[j] + uc; bv = v; btx = tx; btz = tz; }
                }
                sh[c * 4 + 2] = bs; sh[c * 4 + 3] = bv;
                fl[c * 2] = btx; fl[c * 2 + 1] = btz;
            }
        }
        var idx = [];
        for (k = 0; k + 1 < nz; k++) for (i = 0; i + 1 < nx; i++) {
            c = k * nx + i;
            // Cells wholly dry are under the ground; leave them out.
            if (dep[c] <= 0 && dep[c + 1] <= 0 && dep[c + nx] <= 0 && dep[c + nx + 1] <= 0) continue;
            idx.push(c, c + nx, c + 1, c + 1, c + nx, c + nx + 1);
        }
        if (!idx.length) return null;
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('shore', new THREE.BufferAttribute(sh, 4));
        if (fl) geo.setAttribute('flow', new THREE.BufferAttribute(fl, 2));
        geo.setIndex(idx);
        return geo;
    }

    function addWater(group, w, theme, hole) {
        if (w.grid) { addPondOnGrid(group, w, theme); return; }
        if (w.lava) { addLava(group, w, theme); return; }
        /* A box rather than a plane: the pads reach down to the surrounding
           ground, so a pond between two of them is a filled channel, and a
           sheet floating in the gap would read as a decal. Only the top face
           gets the water shader; the sides are the murk underneath it.

           What the box did not have was a **bottom**. The surface was drawn at
           nine tenths opaque over nothing at all, so a pond was a coloured lid:
           the same tone whether it was a hand deep or three metres, and the
           only thing telling you which was the height of the rail beside it. So
           there is a bed now — the bunkers' own sand, sunk and drowned in the
           water's colour — and the surface is let down to let it through. Deep
           water still comes out opaque, because the bed is genuinely far away
           and the fog inside the shader closes over it; a shallow one shows
           its floor, which is the whole difference between a pond and a hole
           full of paint.

           The bed is a *shade* inside the box rather than on its floor. A
           water rectangle is usually wider than the pond it draws — it runs on
           under the pads either side, which is how the shoreline comes out
           ragged instead of ruled — so its true floor is under the course, and
           what has to be visible is the part in the middle. */
        var depth = Math.max(0.6, w.y - theme.surroundY + 0.2);
        var tint = new THREE.Color(theme.water);
        var murk = R.waterMurkMat || (R.waterMurkMat = new THREE.MeshLambertMaterial({
            color: tint.clone().multiplyScalar(0.45)
        }));
        var bx = w.x + w.w / 2, bz = w.z + w.d / 2;
        /* The long game's ponds and burns get a top that knows its shore
           (shoreSheet); mini golf keeps the box's own face, as it was. */
        var depthOpen = Math.min(depth * 0.7, 0.8);
        var sheet = hole && hole.open && theme.surround !== 'water' ? shoreSheet(w, hole, depthOpen) : null;
        if (sheet) {
            var sMat = waterMaterial(theme, { alpha: 0.86, shore: true, flow: !!sheet.attributes.flow });
            if (R.waterSheetBatch && !w.ghost) {
                var wsKey = (sheet.attributes.flow ? 'f|' : 's|') + Math.floor(bx / 48) + ',' + Math.floor(bz / 48);
                var wsLot = R.waterSheetBatch[wsKey] || (R.waterSheetBatch[wsKey] = { mat: sMat, parts: [] });
                wsLot.parts.push(sheet);
            } else {
                var sm = new THREE.Mesh(sheet, sMat);
                sm.name = 'pond-water';
                group.add(sm);
            }
        }
        /* On a course whose whole surround is sea, the box's dark sides stood
           a few centimetres proud of the sea plane and drew a black line
           ruled across the ocean where the rectangle stopped. The sea needs
           no sides; it gets the top alone. */
        if (sheet) {
            // Top face is drawn by shoreSheet; emit a single-material open-top
            // box (1 draw call instead of 5 multi-material box groups), batched
            // spatially on large estates.
            var murkGeo = openTopBoxGeo(w.w, depth, w.d);
            if (R.waterBatch && !w.ghost) {
                var mkKey = 'murk|' + Math.floor(bx / 36) + ',' + Math.floor(bz / 36);
                var mkLot = R.waterBatch[mkKey] || (R.waterBatch[mkKey] = { mat: murk, receiveShadow: false, parts: [] });
                mkLot.parts.push({ geo: murkGeo, x: bx, y: w.y - depth / 2, z: bz });
            } else {
                var mesh = new THREE.Mesh(murkGeo, murk);
                mesh.position.set(bx, w.y - depth / 2, bz);
                group.add(mesh);
            }
        } else {
            var top = waterMaterial(theme, { alpha: 0.86 });
            var sides = theme.surround === 'water' ? new THREE.MeshBasicMaterial({ visible: false }) : murk;
            // Box material order: +x, -x, +y, -y, +z, -z.
            var mesh2 = new THREE.Mesh(new THREE.BoxGeometry(w.w, depth, w.d),
                [sides, sides, top, sides, sides, sides]);
            mesh2.position.set(bx, w.y - depth / 2, bz);
            group.add(mesh2);
        }

        /* …but only where the pond is a hole in the ground. On a course whose
           whole surround is water the rectangle is a piece of the sea rather
           than a pool, it sits a few centimetres proud of the surround plane,
           and a bed under it shows as a dark line ruled across the ocean at
           the depth of its own edge. The sea does not need a floor drawn for
           it; it has the horizon. */
        if (theme.surround === 'water') return;

        addBank(group, w, theme, depth);

        var bedGeo = new THREE.PlaneGeometry(w.w, w.d);
        bedGeo.rotateX(-Math.PI / 2);
        DW.worldUv(bedGeo, TX.SCALE.sand, bx, bz);
        var bedMat = R.waterBedMat || (R.waterBedMat = new THREE.MeshLambertMaterial({
            // Drowned: the sand keeps its grain and gives its colour up to the
            // water standing on it, which is what silt under a pond looks like.
            map: TX.surfaces(theme).sand,
            /* Darkened hard. A bed at the brightness of dry sand comes back
               through the surface as a sandbar rather than as a floor — the
               eye reads "shallow" from how *dim* the bottom is, not from
               seeing it at all. */
            color: tint.clone().lerp(new THREE.Color(0xa89974), 0.45).multiplyScalar(0.5)
        }));
        if (R.waterBatch && !w.ghost) {
            var bdKey = 'bed|' + Math.floor(bx / 36) + ',' + Math.floor(bz / 36);
            var bdLot = R.waterBatch[bdKey] || (R.waterBatch[bdKey] = { mat: bedMat, receiveShadow: true, parts: [] });
            bdLot.parts.push({ geo: bedGeo, x: bx, y: w.y - depthOpen, z: bz });
        } else {
            var bed = new THREE.Mesh(bedGeo, bedMat);
            bed.position.set(bx, w.y - depthOpen, bz);
            bed.receiveShadow = true;
            group.add(bed);
        }
    }

    /* A burn in play dressed as the scenery creek is (v1.359.0, the owner on
       the creek round Burnside: "That should be part of maps design instead
       of just being background decor"). `courses.burn` hands its water the
       line it was laid along (`w.line`, `w.lineR`); on each side of every
       point the shore is found where the ground climbs out of the water, and
       there go the same two things addCreek puts on its banks: a wash of mud
       or gravel fading into the grass, its reach wandering, and clumps of
       green reeds. No stones: this bank is in play, and anything drawn
       there that the ball went through would be a lie about it. Reeds are
       grass, as the fescue is. */
    function dressBurn(group, w, hole, theme) {
        var spec = theme.creek || {}, line = w.line, n = line.length, R0 = w.lineR || 1.5;
        // A unit is 5.5 m on a scanned estate. Keep the reeds around
        // knee to shoulder height and out of dry stretches of the creek.
        var scanned = G3.realHole(hole);
        if (n < 2) return;
        var wet = R.weather ? (R.weather.wet || 0) : 0;
        var mud = new THREE.Color(spec.mud || 0x6a5a40).multiplyScalar(0.85 * (1 - wet * 0.25));
        var grit = new THREE.Color(spec.stone || 0x8a857c).lerp(mud, 0.35);
        var pos = [], col = [], idx = [], reeds = [], k, side, j;
        function top(x, z) {
            var su = P.surfaceTop(hole, x, z);
            return su ? su : null;
        }
        // From the line out to where the ground stands over the water.
        function shoreAt(px, pz, nx, nz) {
            for (var d = 0; d < R0 * 3; d += 0.08) {
                var su = top(px + nx * d, pz + nz * d);
                if (!su) return null;
                if (su.y > w.y + 0.01) return d;
            }
            return null;
        }
        for (side = -1; side <= 1; side += 2) {
            var run = [];
            for (k = 0; k < n; k++) {
                var p0 = line[Math.max(0, k - 1)], p1 = line[Math.min(n - 1, k + 1)];
                var tx = p1[0] - p0[0], tz = p1[1] - p0[1], tl = Math.hypot(tx, tz) || 1;
                var nx = -tz / tl * side, nz = tx / tl * side, px = line[k][0], pz = line[k][1];
                var d0 = shoreAt(px, pz, nx, nz);
                if (d0 === null) { run.push(null); continue; }
                var reach = Math.max(0, Math.min(1, (DW.surNoise(px * 0.11 + side * 13, pz * 0.11 - side * 7) - 0.25) * 1.6));
                var gravel = DW.surNoise(px * 0.07 - 21, pz * 0.07 + side * 5) > 0.58 && reach > 0.3;
                var outs = [d0 - 0.25, d0 + 0.1 + reach * 0.5, d0 + 0.25 + reach * 1.2];
                var al = [0.25 + 0.6 * reach, 0.1 + 0.6 * reach, 0];
                var c = gravel ? grit : mud, base = pos.length / 3;
                for (j = 0; j < 3; j++) {
                    var qx = px + nx * outs[j], qz = pz + nz * outs[j], su = top(qx, qz);
                    var y = su ? Math.max(su.y, w.y) + (su.y > w.y ? DW.turfTop(su.pad) * 0.5 : 0) + 0.02 : w.y + 0.02;
                    pos.push(qx, y, qz);
                    col.push(c.r, c.g, c.b, al[j]);
                }
                run.push(base);
                // Reeds where the bank is reedy: a clump at the waterline.
                var reedy = DW.surNoise(px * 0.13 + side * 3, pz * 0.13 - side * 11);
                var h1 = DW.treeHash(px * 1.7 + side, pz * 2.3);
                if (reedy > 0.5 && h1 < 0.8) {
                    var nb = 5 + Math.floor(h1 * 7), rcx = px + nx * (d0 + 0.05), rcz = pz + nz * (d0 + 0.05);
                    for (var q = 0; q < nb; q++) {
                        var ra = q * 2.4 + h1 * 6, rq = 0.08 + 0.3 * DW.treeHash(q + rcx, rcz - q);
                        var bx = rcx + Math.cos(ra) * rq, bz = rcz + Math.sin(ra) * rq, bs = top(bx, bz);
                        if (!bs) continue;
                        var hgt = (0.45 + 0.75 * DW.treeHash(bx * 3.1, bz * 2.7)) * (0.7 + 0.5 * reedy);
                        DW._fe.set((DW.treeHash(bx, q) - 0.5) * 0.5, ra, (DW.treeHash(q, bz) - 0.5) * 0.5);
                        if (scanned && bs.y > w.y + 0.085) continue;
                        var width = scanned ? 0.23 : 1;
                        DW._fm.makeRotationFromEuler(DW._fe); DW._fm.scale(DW._fs.set(width, scanned ? hgt * 0.25 : hgt, width));
                        DW._fm.setPosition(bx, Math.max(bs.y, w.y) + 0.02, bz);
                        reeds.push(DW._fm.clone());
                    }
                }
            }
            for (k = 1; k < n; k++) {
                if (run[k] === null || run[k - 1] === null) continue;
                var o0 = run[k - 1], o1 = run[k];
                for (j = 0; j < 2; j++) idx.push(o0 + j, o1 + j, o1 + j + 1, o0 + j, o1 + j + 1, o0 + j + 1);
            }
        }
        if (idx.length) {
            if (R.burnShores) {
                var bsKey = Math.floor((w.x + w.w * 0.5) / 48) + ',' + Math.floor((w.z + w.d * 0.5) / 48);
                (R.burnShores[bsKey] || (R.burnShores[bsKey] = [])).push({ pos: pos, col: col, idx: idx });
            } else {
                var geo = new THREE.BufferGeometry();
                geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
                geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
                var nrm = new Float32Array(pos.length);
                for (k = 1; k < nrm.length; k += 3) nrm[k] = 1;
                geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
                geo.setIndex(idx);
                var mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({
                    vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
                    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
                }));
                mesh.receiveShadow = true;
                mesh.renderOrder = 1;
                mesh.name = 'burn-shore';
                group.add(mesh);
            }
        }
        if (reeds.length) {
            var straw = new THREE.Color(spec.reeds || 0x8a8a4a), green = straw.clone().lerp(new THREE.Color(0x4f7a32), 0.6), rc = new THREE.Color();
            if (R.burnReeds) {
                var _rp = new THREE.Vector3();
                for (k = 0; k < reeds.length; k++) {
                    _rp.setFromMatrixPosition(reeds[k]);
                    var hv2 = DW.treeHash(k * 0.37, k * 1.91);
                    rc.copy(green).lerp(straw, hv2 < 0.15 ? 0.8 : 0).multiplyScalar((0.8 + 0.35 * DW.treeHash(k * 1.3, k * 0.7)) * (1 - wet * 0.2));
                    R.burnReeds.push({ m: reeds[k], x: _rp.x, y: _rp.y, z: _rp.z, c: rc.clone() });
                }
            } else {
                var reedGeo = new THREE.ConeGeometry(0.06, 1, 3, 1);
                reedGeo.translate(0, 0.5, 0);
                var rm = new THREE.InstancedMesh(reedGeo, DW.addSway(new THREE.MeshLambertMaterial({ color: 0xffffff }), 0.07, 0.05), reeds.length);
                for (k = 0; k < reeds.length; k++) {
                    rm.setMatrixAt(k, reeds[k]);
                    var hv = DW.treeHash(k * 0.37, k * 1.91);
                    rc.copy(green).lerp(straw, hv < 0.15 ? 0.8 : 0).multiplyScalar((0.8 + 0.35 * DW.treeHash(k * 1.3, k * 0.7)) * (1 - wet * 0.2));
                    rm.setColorAt(k, rc);
                }
                rm.instanceMatrix.needsUpdate = true;
                rm.instanceColor.needsUpdate = true;
                rm.castShadow = true; rm.receiveShadow = true;
                rm.name = 'burn-reeds';
                group.add(rm);
            }
        }
    }

    /* The out-of-bounds line, as the only thing that can honestly mark one on
       a course with no fence: a row of white stakes.

       They are scenery — the ball passes through them, because the boundary is
       a rule about where the ball *stops* and a stake that bounced it back
       would be a wall telling a lie about that rule. What they have to do is
       be visible from the tee at forty units and from the overview at eighty,
       which is why they are as tall as they are and why they get the brightest
       white on the hole. Spaced by eye rather than by division, so a long side
       and a short side have stakes the same distance apart.

       Half as many as there were, shorter and off-white (v1.155.0): at one
       every four and a half units in the brightest white on the hole they
       were the first thing in every picture of the long game (the owner:
       "too much out of bounds white markers"). A line needs enough posts to
       be read as a line, and that is one every nine. */
    function addStakes(group, hole, theme) {
        // A hole whose boundary is the edge of the world marks nothing
        // (Challenge mode: the glass runs out, and that is the line).
        if (hole.stakes === false || (hole.estate && hole.estate.noStakes)) return;
        var rects = P.fenceRects(hole);
        if (!rects.length) return;
        var mat = new THREE.MeshPhongMaterial({
            color: 0xd9d4c2, shininess: 12, specular: 0x33342f
        });
        var geo = new THREE.CylinderGeometry(0.06, 0.08, 0.8, 6);
        var gap = hole.estate ? 13 : 9, r, i, k;
        /* Nothing within this of the tee. A boundary can legitimately run
           behind a teeing ground and two of these holes have one that does,
           but the bag rides in front of the camera at a fixed offset and a
           stake a few units away lines up behind it looking like a marble
           column. No real course puts a stake on the tee either. */
        var CLEAR_OF_TEE = 7;

        /* A stake goes on the edge of a rectangle unless that edge is inside
           another one — where two rectangles overlap or touch (a dogleg, or
           Lyngvik's three-rectangle estate), the line through the middle is
           not a boundary at all and a row of stakes across it would describe
           a wall that is not there. Nudged a hair outwards along the edge's
           normal (and forward along its tangent at corners) before testing,
           because the shared edge of two touching rectangles lies on the
           boundary of both. */
        function inside(x, z, skip) {
            var q;
            for (q = 0; q < rects.length; q++) {
                if (q === skip) continue;
                if (x > rects[q].x + 0.01 && x < rects[q].x + rects[q].w - 0.01 &&
                    z > rects[q].z + 0.01 && z < rects[q].z + rects[q].d - 0.01) return true;
            }
            return false;
        }

        for (r = 0; r < rects.length; r++) {
            var f = rects[r];
            // [x0, z0, x1, z1, outNx, outNz, tanX, tanZ]
            var sides = [
                [f.x, f.z, f.x + f.w, f.z, 0, -1, 1, 0],
                [f.x + f.w, f.z, f.x + f.w, f.z + f.d, 1, 0, 0, 1],
                [f.x + f.w, f.z + f.d, f.x, f.z + f.d, 0, 1, -1, 0],
                [f.x, f.z + f.d, f.x, f.z, -1, 0, 0, -1]
            ];
            for (i = 0; i < sides.length; i++) {
                var s0 = sides[i];
                var len = Math.hypot(s0[2] - s0[0], s0[3] - s0[1]);
                var n = Math.max(1, Math.round(len / gap));
                for (k = 0; k < n; k++) {
                    var t = k / n;
                    var x = s0[0] + (s0[2] - s0[0]) * t;
                    var z = s0[1] + (s0[3] - s0[1]) * t;
                    if (inside(x + s0[4] * 0.15 + s0[6] * 0.05, z + s0[5] * 0.15 + s0[7] * 0.05, r)) continue;
                    if (Math.hypot(x - hole.tee.x, z - hole.tee.z) < CLEAR_OF_TEE) continue;
                    var top = P.surfaceTop(hole, x, z);
                    if (!top) continue;
                    var m = new THREE.Mesh(geo, mat);
                    m.position.set(x, top.y + 0.35, z);
                    m.castShadow = true;
                    group.add(m);
                }
            }
        }
    }

    /* ── a creek through the country (v1.310.0) ──────────────────────────

       The owner: "more geometry to the maps … creek". A stream winding
       round the far side of the hole, beyond the green, out where the
       country is still nearly level (just past the surround's flat, before
       its relief grows), through the woods with a glade cut for it. Muddy
       banks, stones along them and reeds at the water's edge.

       Scenery only, like the woods and the range: it is past the bank and
       far past the stakes, where a ball is never simulated, so nothing in
       it is solid. Laid on R.groundAt a hair above it — the surround is too
       coarse out here to be cut for a channel three units wide — so the
       banks are a ribbon of their own, darker than the country, and the
       water a ribbon on top in the course's own water material. The woods
       ask R.creekAt and leave its line clear. */
    function addCreek(group, hole, theme, plan) {
        if (hole.estate && hole.estate.noCreek) return;
        var spec = theme.creek;
        if (!spec || !hole.open || !hole.fence || hole.stakes === false || hole.portal) return;
        var b = hole.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
        var cup = hole.cup || { x: cx, z: b.maxZ };
        var fences = P.fenceRects(hole);
        var seed = DW.treeHash(cx * 0.37 + b.maxZ * 0.11, cz * 0.53 - b.minX * 0.07);
        var aC = Math.atan2(cup.z - cz, cup.x - cx) + (seed - 0.5) * 0.6;
        var W = spec.w || 1.3, BANK = W + (spec.bank || 1.1), OUT = (spec.out || 4.5) + BANK;
        var span = spec.span || 1.25, pts = [], a, rr, x, z, wob;
        /* Its line: on each bearing from the middle of the hole, march out
           until the stakes are OUT behind — so it follows the hole's own
           shape a few units past the stakes, beyond the green and round
           both shoulders — and then let it wander a little further out. */
        function footOn(ang) {
            var ca = Math.cos(ang), sa = Math.sin(ang), r0;
            for (r0 = 2; r0 < 400; r0 += 0.5) {
                if (DW.fenceDist(fences, cx + ca * r0, cz + sa * r0) > OUT) return r0;
            }
            return null;
        }
        var rC = footOn(aC);
        if (!rC) return;
        var step = 1.3 / rC;
        for (a = aC - span; a <= aC + span; a += step) {
            rr = footOn(a);
            if (rr === null) continue;
            wob = 1.6 + 1.5 * Math.sin(a * 6 + seed * 9) + 0.7 * Math.sin(a * 15 - seed * 4);
            pts.push([cx + Math.cos(a) * (rr + wob), cz + Math.sin(a) * (rr + wob)]);
        }
        // Smooth the march's corners out (a rectangle's corner is a kink).
        for (var pass = 0; pass < 3; pass++) {
            for (var si = 1; si < pts.length - 1; si++) {
                pts[si] = [(pts[si - 1][0] + pts[si][0] * 2 + pts[si + 1][0]) / 4,
                           (pts[si - 1][1] + pts[si][1] * 2 + pts[si + 1][1]) / 4];
            }
        }
        if (pts.length < 6) return;
        /* The ground under it: the hole's own country past the stakes where
           the slab still runs, else the bank down to the plain, else the
           plain. */
        function hAt(qx, qz) {
            var s0 = P.surfaceTop(hole, qx, qz);
            if (s0) return s0.y;
            var y0 = DW.skirtAt(plan, theme, qx, qz);
            return y0 === null ? R.groundAt(qx, qz) : y0;
        }
        var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, i;
        for (i = 0; i < pts.length; i++) {
            minX = Math.min(minX, pts[i][0]); maxX = Math.max(maxX, pts[i][0]);
            minZ = Math.min(minZ, pts[i][1]); maxZ = Math.max(maxZ, pts[i][1]);
        }
        R.creekAt = function (qx, qz, m) {
            var lim = BANK + (m || 0);
            if (qx < minX - lim || qx > maxX + lim || qz < minZ - lim || qz > maxZ + lim) return false;
            for (var k = 0; k < pts.length - 1; k++) {
                var ax = pts[k][0], az = pts[k][1], dx = pts[k + 1][0] - ax, dz = pts[k + 1][1] - az;
                var t = ((qx - ax) * dx + (qz - az) * dz) / (dx * dx + dz * dz);
                t = t < 0 ? 0 : t > 1 ? 1 : t;
                if (Math.hypot(qx - ax - dx * t, qz - az - dz * t) < lim) return true;
            }
            return false;
        };
        // A ribbon `half` wide either side of the line, `lift` over the ground,
        // tapering to nothing over the last few points at each end.
        function ribbon(half, lift, edgeLift, flat) {
            var pos = [], idx = [], n = pts.length, k;
            for (k = 0; k < n; k++) {
                var p0 = pts[Math.max(0, k - 1)], p1 = pts[Math.min(n - 1, k + 1)];
                var tx = p1[0] - p0[0], tz = p1[1] - p0[1], tl = Math.hypot(tx, tz) || 1;
                var nx = -tz / tl, nz = tx / tl, end = Math.min(1, Math.min(k, n - 1 - k) / 6);
                var hw = half * (0.35 + 0.65 * end) * (0.85 + 0.3 * DW.surNoise(pts[k][0] * 0.2, pts[k][1] * 0.2));
                var lx = pts[k][0] + nx * hw, lz = pts[k][1] + nz * hw;
                var rx = pts[k][0] - nx * hw, rz = pts[k][1] - nz * hw;
                // The water lies level across: the low side of the bed.
                var yl = hAt(lx, lz), ym = hAt(pts[k][0], pts[k][1]), yr = hAt(rx, rz);
                var lev = Math.min(yl, ym, yr);
                // The bank's middle is the bed, under the water's level; its
                // edges meet the ground.
                pos.push(lx, (flat ? lev : yl) + edgeLift, lz,
                         pts[k][0], lev + lift, pts[k][1],
                         rx, (flat ? lev : yr) + edgeLift, rz);
                if (k) {
                    var o = (k - 1) * 3;
                    idx.push(o, o + 3, o + 4, o, o + 4, o + 1, o + 1, o + 4, o + 5, o + 1, o + 5, o + 2);
                }
            }
            var geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setIndex(idx);
            geo.computeVertexNormals();
            // Wound one way or the other depending on the arc: make the face look up.
            if (geo.attributes.normal.getY(1) < 0) {
                for (k = 0; k < idx.length; k += 3) { var t2 = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t2; }
                geo.setIndex(idx); geo.computeVertexNormals();
            }
            return geo;
        }
        var wet = R.weather ? (R.weather.wet || 0) : 0;
        var tint = new THREE.Color(theme.water);
        /* The channel under the water: the ponds' own bed (addWater), sand
           drowned in the water's colour and darkened, so the creek and a
           pond on the same hole are one water (v1.358.0, the owner: "why
           green water and blue in the same map?" — over the old brown mud
           bed the see-through creek came out grey-green beside a blue pond). */
        var bed = new THREE.Mesh(ribbon(W * 0.95, 0.0, 0.02),
            new THREE.MeshLambertMaterial({ color: tint.clone().lerp(new THREE.Color(0xa89974), 0.45).multiplyScalar(0.5 * (1 - wet * 0.2)) }));
        bed.receiveShadow = true;
        bed.name = 'creek-bed';
        group.add(bed);
        var water = new THREE.Mesh(waterRibbon(W), waterMaterial(theme, { alpha: 0.86, shore: true, flow: true }));
        water.name = 'creek-water';
        group.add(water);
        group.add(shore());

        /* The water's sheet, laid on the country a few centimetres up at
           every point. Level across with its low edge (as it was) it ran
           under the country wherever the far bank stood higher, and from
           the tee the creek came and went in blue dashes; level with the
           high edge it stood up off the low bank as a slab. The country
           here is too coarse to be cut for a channel, and across a creek a
           unit or so wide the tilt of the ground does not read. */
        function waterRibbon(half) {
            // `shore` and `flow` for the long-game water path: the banks are
            // the ribbon's edges, the middle is about a third of a unit deep,
            // and it runs the way the line was laid.
            var pos = [], idx = [], sh = [], fl = [], n = pts.length, k, s0 = 0;
            for (k = 0; k < n; k++) {
                var p0 = pts[Math.max(0, k - 1)], p1 = pts[Math.min(n - 1, k + 1)];
                var tx = p1[0] - p0[0], tz = p1[1] - p0[1], tl = Math.hypot(tx, tz) || 1;
                var nx = -tz / tl, nz = tx / tl, end = Math.min(1, Math.min(k, n - 1 - k) / 6);
                var hw = half * (0.35 + 0.65 * end) * (0.85 + 0.3 * DW.surNoise(pts[k][0] * 0.2, pts[k][1] * 0.2));
                var lx = pts[k][0] + nx * hw, lz = pts[k][1] + nz * hw, rx = pts[k][0] - nx * hw, rz = pts[k][1] - nz * hw;
                if (k) s0 += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
                pos.push(lx, hAt(lx, lz) + 0.06, lz, pts[k][0], hAt(pts[k][0], pts[k][1]) + 0.06, pts[k][1], rx, hAt(rx, rz) + 0.06, rz);
                // v measured as shoreSheet measures it: positive on the left of the way down.
                sh.push(0, 0.05, s0, hw, hw, 0.35, s0, 0, 0, 0.05, s0, -hw);
                fl.push(tx / tl, tz / tl, tx / tl, tz / tl, tx / tl, tz / tl);
                if (k) {
                    var o = (k - 1) * 3;
                    idx.push(o, o + 4, o + 3, o, o + 1, o + 4, o + 1, o + 5, o + 4, o + 1, o + 2, o + 5);
                }
            }
            var geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setAttribute('shore', new THREE.Float32BufferAttribute(sh, 4));
            geo.setAttribute('flow', new THREE.Float32BufferAttribute(fl, 2));
            geo.setIndex(idx);
            geo.computeVertexNormals();
            if (geo.attributes.normal.getY(1) < 0) {
                for (k = 0; k < idx.length; k += 3) { var t2 = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t2; }
                geo.setIndex(idx); geo.computeVertexNormals();
            }
            return geo;
        }

        /* The shore (v1.358.0, the owner: "real life water ponds have some
           grass at the shore line … perhaps some variance"). It was one
           even strip of mud the whole way along both banks, a tan ruled
           band. Now it is a wash laid over the country's own grass and faded
           out into it: wet mud at the waterline, and how far it reaches —
           from nothing, grass down to the water, to a gravel beach a couple
           of units wide — wanders along each bank on its own slow noise,
           and so does whether it is mud or pale gravel. */
        function shore() {
            var pos = [], col = [], idx = [], n = pts.length, k, side, j;
            var mud = new THREE.Color(spec.mud || 0x5a4a36).multiplyScalar(0.85 * (1 - wet * 0.25));
            var grit = new THREE.Color(spec.stone || 0x8a857c).lerp(mud, 0.35), c = new THREE.Color();
            for (side = -1; side <= 1; side += 2) {
                var base = pos.length / 3;
                for (k = 0; k < n; k++) {
                    var p0 = pts[Math.max(0, k - 1)], p1 = pts[Math.min(n - 1, k + 1)];
                    var tx = p1[0] - p0[0], tz = p1[1] - p0[1], tl = Math.hypot(tx, tz) || 1;
                    var nx = -tz / tl * side, nz = tx / tl * side, end = Math.min(1, Math.min(k, n - 1 - k) / 6);
                    var px = pts[k][0], pz = pts[k][1];
                    var reach = DW.surNoise(px * 0.11 + side * 13, pz * 0.11 - side * 7);   // 0 grass to the water … 1 a beach
                    reach = Math.max(0, Math.min(1, (reach - 0.25) * 1.6));
                    var gravel = DW.surNoise(px * 0.07 - 21, pz * 0.07 + side * 5) > 0.58;
                    var hw = W * (0.35 + 0.65 * end) * (0.85 + 0.3 * DW.surNoise(px * 0.2, pz * 0.2));
                    var outs = [hw * 0.8, hw + 0.15 + reach * (BANK - W) * 0.5, hw + 0.3 + reach * (BANK - W) * 1.1];
                    var alphas = [0.2 + 0.7 * reach, 0.1 + 0.7 * reach, 0];
                    c.copy(gravel && reach > 0.3 ? grit : mud);
                    for (j = 0; j < 3; j++) {
                        var qx = px + nx * outs[j], qz = pz + nz * outs[j];
                        pos.push(qx, hAt(qx, qz) + 0.035, qz);
                        col.push(c.r, c.g, c.b, alphas[j]);
                    }
                    if (k) {
                        var o = base + (k - 1) * 3;
                        for (j = 0; j < 2; j++) idx.push(o + j, o + j + 3, o + j + 4, o + j, o + j + 4, o + j + 1);
                    }
                }
            }
            var geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
            geo.setIndex(idx);
            geo.computeVertexNormals();
            for (k = 0; k < geo.attributes.normal.count; k++) geo.attributes.normal.setXYZ(k, 0, 1, 0);
            var mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({
                vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
                polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
            }));
            mesh.receiveShadow = true;
            mesh.renderOrder = 1;
            mesh.name = 'creek-bank';
            return mesh;
        }

        // Stones along both banks, and reeds at the water's edge.
        var rock = new THREE.DodecahedronGeometry(1, 0);
        rock.scale(1, 0.55, 0.8);
        /* Reeds in clumps of thin green blades (v1.358.0): they were fat
           tan cones three to a step down the whole of both banks, a picket
           fence of spikes. Now a blade is a third as thick, clumps fall
           where a slow noise says the bank is reedy and nowhere else, and
           each blade leans and takes its own green off the theme's reed
           colour, pulled well over to green: straw is the tips, not the bed. */
        var reed = new THREE.ConeGeometry(0.06, 1, 3, 1);
        reed.translate(0, 0.5, 0);
        var stones = [], reeds = [], k, side, h1, h2, nx, nz, d, px, pz;
        for (k = 1; k < pts.length - 1; k++) {
            nx = -(pts[k + 1][1] - pts[k - 1][1]); nz = pts[k + 1][0] - pts[k - 1][0];
            d = Math.hypot(nx, nz) || 1; nx /= d; nz /= d;
            for (side = -1; side <= 1; side += 2) {
                h1 = DW.treeHash(pts[k][0] * 1.7 + side, pts[k][1] * 2.3);
                h2 = DW.treeHash(pts[k][1] * 0.9 - side, pts[k][0] * 1.3);
                if (h1 < 0.55) {
                    d = W + (BANK - W) * (0.15 + 0.7 * h2);
                    px = pts[k][0] + nx * d * side; pz = pts[k][1] + nz * d * side;
                    var sz = 0.22 + 0.5 * h1;
                    DW._fm.makeRotationY(h2 * 6.28); DW._fm.scale(DW._fs.set(sz, sz, sz));
                    DW._fm.setPosition(px, hAt(px, pz) + 0.02, pz);
                    stones.push(DW._fm.clone());
                }
                var reedy = DW.surNoise(pts[k][0] * 0.13 + side * 3, pts[k][1] * 0.13 - side * 11);
                if (spec.reeds && reedy > 0.52 && h2 < 0.75) {
                    var nb = 5 + Math.floor(h1 * 7);
                    d = W * (0.8 + 0.3 * h2);
                    var rcx = pts[k][0] + nx * d * side, rcz = pts[k][1] + nz * d * side;
                    for (var q = 0; q < nb; q++) {
                        var ra = q * 2.4 + h1 * 6, rq = 0.08 + 0.3 * DW.treeHash(q + rcx, rcz - q);
                        px = rcx + Math.cos(ra) * rq; pz = rcz + Math.sin(ra) * rq;
                        var hgt = (0.45 + 0.75 * DW.treeHash(px * 3.1, pz * 2.7)) * (0.7 + 0.5 * reedy);
                        DW._fe.set((DW.treeHash(px, q) - 0.5) * 0.5, ra, (DW.treeHash(q, pz) - 0.5) * 0.5);
                        DW._fm.makeRotationFromEuler(DW._fe); DW._fm.scale(DW._fs.set(1, hgt, 1));
                        DW._fm.setPosition(px, hAt(px, pz) + 0.02, pz);
                        reeds.push(DW._fm.clone());
                    }
                }
            }
        }
        var reedGreen = spec.reeds ? new THREE.Color(spec.reeds).lerp(new THREE.Color(0x4f7a32), 0.6) : null;
        [[rock, stones, spec.stone || 0x8a857c, 'creek-stones'], [reed, reeds, spec.reeds, 'creek-reeds']].forEach(function (L) {
            if (!L[1].length) return;
            var isReed = L[3] === 'creek-reeds';
            var mat = new THREE.MeshLambertMaterial({ color: isReed ? 0xffffff : L[2] });
            if (isReed) DW.addSway(mat, 0.075, 0.05, 0.85);
            var m = new THREE.InstancedMesh(L[0], mat, L[1].length);
            for (var j = 0; j < L[1].length; j++) m.setMatrixAt(j, L[1][j]);
            if (isReed) {
                var rc = new THREE.Color();
                for (j = 0; j < L[1].length; j++) {
                    var hv = DW.treeHash(j * 0.37, j * 1.91);
                    rc.copy(reedGreen).lerp(new THREE.Color(spec.reeds), hv < 0.15 ? 0.8 : 0).multiplyScalar((0.8 + 0.35 * DW.treeHash(j * 1.3, j * 0.7)) * (1 - wet * 0.2));
                    m.setColorAt(j, rc);
                }
                m.instanceColor.needsUpdate = true;
            }
            m.instanceMatrix.needsUpdate = true;
            m.castShadow = true; m.receiveShadow = true;
            m.name = L[3];
            group.add(m);
        });
    }

    function addRidges(group, hole, theme, weather) {
        var ridge = theme.ridge;
        // No hills on a theme that has none: the arcade is a basement and the
        // works is a shed, and neither has a horizon.
        if (!ridge) return;

        var cx = (hole.bounds.minX + hole.bounds.maxX) / 2;
        var cz = (hole.bounds.minZ + hole.bounds.maxZ) / 2;
        var mat = new THREE.ShaderMaterial({
            vertexShader: SH.RIDGE_VS, fragmentShader: SH.RIDGE_FS, fog: false
        });
        for (var b = 0; b < DW.RIDGE_BANDS.length; b++) {
            var mesh = new THREE.Mesh(
                DW.ridgeBand(DW.RIDGE_BANDS[b], ridge, theme, weather, cx, cz), mat);
            mesh.position.set(cx, theme.surroundY - DW.RIDGE_SINK, cz);
            // Drawn after the dome and before everything near, and it neither
            // casts nor catches a shadow: the shadow camera is 120 units deep
            // and these are past two hundred.
            mesh.renderOrder = -1 + (b === 0 ? 0.2 : 0.1);
            group.add(mesh);
        }
    }

    /* The hole through the green is real geometry (see punchedSlab); what is
       added here is the liner that makes the shaft read as a shaft, the floor
       the ball comes to rest on, the white rim, and the pin.

       **The pin stands in the cup**, which is where a pin stands. It used to
       be planted beside it, on the grounds that a flagstick down the middle of
       a hole this size is something the ball ought to hit and would instead go
       straight through — an honest dodge that made every hole look wrong. It
       stands vertical, as a real flagstick does; the ball passes through the
       green geometry around the cup, not through the pin itself.

       The pin also does a job nothing else on the course does: it is the only
       instrument telling you what the wind is doing. The cloth streams
       downwind, snaps in a gust and hangs limp when it drops — so a glance at
       the flag is a reading, not a decoration. */
    function addCup(group, hole, themeName) {
        var cup = hole.cup, HR = G3.holeR(hole), CD = G3.cupDepth(hole);
        // Insets inside the rim, at most a few per cent of it: a life-size
        // cup on a real course is 5.4 cm, and 6 mm of collar hid half of it.
        var IN4 = Math.min(0.004, HR * 0.025), IN6 = Math.min(0.006, HR * 0.037);

        /* Everything below is placed off the *rendered* height of the green
           the cup is cut into, which is not always its real one: an inlaid
           green is drawn a hair proud of the ground it is laid into, and a rim
           painted at the true height would be six millimetres under the
           putting surface and therefore invisible. That is not a small
           cosmetic loss — the white ring is the only thing that says "hole"
           from more than a few units away, and without it the links greens
           read as having no cup at all. */
        var lift = 0, i;
        for (i = 0; i < hole.pads.length; i++) {
            if (hole.pads[i].inlay && P.padContains(hole.pads[i], cup.x, cup.z) &&
                Math.abs(P.padHeight(hole.pads[i], cup.x, cup.z) - cup.y) < 0.06) {
                lift = Math.max(lift, DW.discLift(hole.pads[i]) || DW.INLAY_LIFT);
            }
        }

        // From the floor (which stays at cup.y - CD) all the way up to the
        // lip as drawn: lifted by `lift` and no taller, a cup on a raised disc
        // green had a band of daylight between its wall and its floor. On Home
        // Turf the lift is more than the cup is deep, so there the floor and
        // the pin come up with the lip: left down, the shaft was drawn two and
        // a half times too deep and the ball fell through all of it.
        var up = G3.realHole(hole) ? lift : 0;
        var liner = new THREE.Mesh(
            new THREE.CylinderGeometry(HR - IN4, HR - IN4, CD + lift - up, 28, 1, true),
            new THREE.MeshLambertMaterial({ color: 0x14170f, side: THREE.BackSide })
        );
        liner.position.set(cup.x, cup.y + (lift + up - CD) / 2, cup.z);
        group.add(liner);

        /* The collar: a dark ring from the liner out under the grass, a hair
           below the lip. The grass is cut a shade wider than the cup (×1.08,
           so no blade hangs over the rim), and where nothing under it fills
           that sliver — Coral Keys' greens, laid into sand over the sea — the
           sea a half-unit down showed through as a pale ring round every cup,
           plainest on the victory lap after a hole-out (the owner's
           screenshot). Where a cap does fill it, the cap is above this and
           wins, so it changes nothing there. */
        var collarG = new THREE.RingGeometry(HR - IN6, HR * 1.16, 32, 1);
        collarG.rotateX(-Math.PI / 2);
        var collar = new THREE.Mesh(collarG, new THREE.MeshLambertMaterial({ color: 0x14170f }));
        collar.position.set(cup.x, cup.y + lift - 0.004, cup.z);
        group.add(collar);

        /* On a sculpted hole with its world on screen there is no green:
           the ground is the world's picture, and inside the hole's plan the
           plate pushes that picture to the far plane. So nothing hid the
           shaft below the rim, and the cup stood on the fairway as a black
           tube with its floor showing through the turf. This is the ground
           the shaft is cut into, as depth only: a disc round the hole laid
           on the hole's own ground, drawn after the plate and before the
           shaft. stepPlace shows
           it only while the world is live; without the world the green
           slab does this itself. */
        // Wide, because from a low seat the shaft stands up out of the
        // ground: seen five degrees over the turf a floor 0.42 down shows
        // nearly five units short of the lip.
        var ringG = new THREE.RingGeometry(HR - IN4, HR + 6, 40, 14);
        ringG.rotateX(-Math.PI / 2);
        /* Laid on the ground the ball rolls on (which is what the world was
           pressed to), a hair under it, so a green with a fall to it does
           not have a flat ring standing out of the slope over a ball. */
        var rp = ringG.attributes.position, rx, rz, rr, top;
        for (i = 0; i < rp.count; i++) {
            rx = rp.getX(i); rz = rp.getZ(i); rr = Math.sqrt(rx * rx + rz * rz) || 1;
            var out = Math.max(rr, HR + Math.min(0.02, HR)) / rr;
            top = P.surfaceTop(hole, cup.x + rx * out, cup.z + rz * out);
            rp.setY(i, (top ? top.y : cup.y - 1) - cup.y - 0.01);
        }
        var mask = new THREE.Mesh(
            ringG,
            new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide })
        );
        mask.position.set(cup.x, cup.y + lift, cup.z);
        mask.renderOrder = -1e5;
        mask.visible = false;
        group.add(mask);
        R.cupMask = mask;

        var floor = new THREE.Mesh(
            new THREE.CircleGeometry(HR, 28),
            new THREE.MeshLambertMaterial({ color: 0x1d2416 })
        );
        floor.rotation.x = -Math.PI / 2;
        floor.position.set(cup.x, cup.y + up - CD, cup.z);
        floor.receiveShadow = true;
        group.add(floor);

        R.cupMesh = liner;
        // The lip as drawn, for a camera that goes down the cup (startDive).
        R.cupTop = cup.y + lift;

        /* The pin. Everything below hangs off one group standing at the
           centre of the cup, tilted away down the line of play, so the lean is
           set once and the flag, the ferrule and the wobble all inherit it. */
        var away = Math.atan2(cup.x - hole.tee.x, cup.z - hole.tee.z);
        var pin = new THREE.Group();
        pin.position.set(cup.x, cup.y + up - CD + 0.01, cup.z);
        pin.rotation.y = away;             // a real flagstick stands vertical
        // Real courses (Home Turf) are drawn at life size (LONG_M m/unit);
        // other long-game holes keep the original unscaled flagstick and cloth.
        var real = G3.realHole(hole);
        if (real) pin.scale.setScalar(1 / C.LONG_M);
        group.add(pin);
        R.pin = pin;
        R.pinLean = 0;

        // The pole starts down inside the cup. Measure height from the lip.
        var H = real ? C.REAL_PIN_M + (CD - 0.01) * C.LONG_M : C.PIN.TOP;
        pin.userData.top = H;
        var pole = new THREE.Mesh(
            new THREE.CylinderGeometry(real ? C.REAL_M.POLE * 0.85 : 0.021, real ? C.REAL_M.POLE : 0.030, H, 10),
            new THREE.MeshPhongMaterial({ color: 0xf4f6f4, shininess: 40, specular: 0x556066 })
        );
        pole.position.y = H / 2;
        pole.castShadow = true;
        pin.add(pole);
        R.flagPole = pole;

        // The weighted foot that sits on the floor of the cup, and the black
        // band at the lip: both are what a real flagstick has, and between
        // them they stop the pole reading as a wire pushed into the grass.
        var foot = new THREE.Mesh(
            new THREE.CylinderGeometry(real ? 0.02 : 0.055, real ? 0.025 : 0.075, 0.07, 12),
            new THREE.MeshLambertMaterial({ color: 0x23262a })
        );
        foot.position.y = 0.035;
        pin.add(foot);

        var band = new THREE.Mesh(
            new THREE.CylinderGeometry(real ? C.REAL_M.POLE * 1.3 : 0.033, real ? C.REAL_M.POLE * 1.3 : 0.033, 0.16, 10),
            new THREE.MeshLambertMaterial({ color: 0x23262a })
        );
        band.position.y = real ? (CD - 0.01) * C.LONG_M - 0.04 : CD + 0.10;   // life size, it only just clears the grass
        pin.add(band);

        /* The cloth turns about the pole rather than with the hole, because a
           flag points where the wind is going and nowhere else. It is built
           with its hoist at the origin so that rotating the group swings it
           round the stick instead of round its own middle. */
        var swivel = new THREE.Group();
        swivel.position.y = H - 0.10;
        // Home Turf is life size: a real cloth, 0.53 x 0.30 m.
        if (real) swivel.scale.setScalar(C.REAL_M.FLAG);
        pin.add(swivel);
        R.flagSwivel = swivel;

        addFlagCloth(swivel, hole, themeName);
        R.pinShake = 0;
    }

    /* The cloth itself (flag.js): a printed sheet per course, simulated on a
       coarse grid and drawn through a finer one up close.

       Two meshes share one material: the coarse sheet, which is the
       simulation's own grid, and a sheet FLAG_FINE times finer whose every
       vertex is a Catmull-Rom blend of the coarse one (flag.js → fill). Only
       one is shown at a time (flapFlag picks by how big the flag is on the
       screen), and sharing the material means the swap compiles nothing.

       The print is on both faces and reads the right way round from either
       side: the canvas carries the front in its top half and a mirror-laid
       back (sleeve on the right, type unmirrored) in its bottom half, and
       the fragment shader picks the half by gl_FrontFacing. */
    var FLAG_H = 0.43, FLAG_COLS = 13, FLAG_ROWS = 8, FLAG_FINE = 3;
    var flagTextures = [];     // [{ key, tex }], newest last; a few are kept between holes

    function flagTexture(design) {
        var lo = R.quality === 'low', key = design.key + (lo ? '|lo' : '|hi'), i, hit;
        for (i = 0; i < flagTextures.length; i++) {
            if (flagTextures[i].key === key) {
                hit = flagTextures.splice(i, 1)[0];
                flagTextures.push(hit);
                return hit.tex;
            }
        }
        var canvas = document.createElement('canvas');
        canvas.width = canvas.height = lo ? 512 : 1024;      // a power of two, for the mips
        G3.flag.paint(canvas, design, DW.FLAG_W / FLAG_H);
        var tex = new THREE.CanvasTexture(canvas);
        var aniso = R.renderer && R.renderer.capabilities ? R.renderer.capabilities.getMaxAnisotropy() : 1;
        tex.anisotropy = Math.min(lo ? 2 : 8, aniso || 1);
        // Painted again once the typeface has arrived, if it had not yet.
        G3.flag.whenFont(function () { G3.flag.paint(canvas, design, DW.FLAG_W / FLAG_H); tex.needsUpdate = true; });
        flagTextures.push({ key: key, tex: tex });
        while (flagTextures.length > 3) flagTextures.shift().tex.dispose();
        return tex;
    }

    // The front of the canvas is its top half, the back its bottom half.
    function flagSides(sh) {
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', [
            '#ifdef USE_MAP',
            '    vec2 flagUv = gl_FrontFacing ? vec2(vUv.x, 0.5 + vUv.y * 0.5) : vec2(1.0 - vUv.x, vUv.y * 0.5);',
            '    vec4 texelColor = texture2D(map, flagUv);',
            '    texelColor = mapTexelToLinear(texelColor);',
            '    diffuseColor *= texelColor;',
            '#endif'
        ].join('\n'));
    }
    function flagProgramKey() { return 'flag-cloth-v1'; }

    // A cols × rows sheet in the z = 0 plane, hoist at x = 0, hanging from y = 0.
    function sheetGeometry(cols, rows, w, h) {
        var n = cols * rows, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = [], i, j, k;
        for (j = 0; j < rows; j++) {
            for (i = 0; i < cols; i++) {
                k = j * cols + i;
                pos[k * 3] = i / (cols - 1) * w;
                pos[k * 3 + 1] = -j / (rows - 1) * h;
                uv[k * 2] = i / (cols - 1);
                uv[k * 2 + 1] = 1 - j / (rows - 1);
                if (i < cols - 1 && j < rows - 1) idx.push(k, k + cols, k + 1, k + 1, k + cols, k + cols + 1);
            }
        }
        var g = new THREE.BufferGeometry();
        var at = new THREE.BufferAttribute(pos, 3);
        if (at.setUsage) at.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute('position', at);
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        return g;
    }

    function addFlagCloth(swivel, hole, themeName) {
        var F = G3.flag;
        var design = F ? F.designFor(hole, themeName) : null;
        var mat = new THREE.MeshPhongMaterial({
            color: design ? 0xffffff : 0xe23b3b, side: THREE.DoubleSide, shininess: 6,
            specular: design ? 0x1c1c1c : 0x2a1010, map: design ? flagTexture(design) : null
        });
        mat.onBeforeCompile = flagSides;
        mat.customProgramCacheKey = flagProgramKey;
        var cols = FLAG_COLS, rows = FLAG_ROWS;
        var cloth = new THREE.Mesh(sheetGeometry(cols, rows, DW.FLAG_W, FLAG_H), mat);
        cloth.castShadow = true;
        cloth.frustumCulled = false;
        swivel.add(cloth);
        R.flagCloth = cloth;
        R.flagDesign = design;
        R.flagSim = null; R.flagFine = null;
        R.flagMode = null; R.flagNear = false; R.flagLast = null;
        if (F) {
            R.flagSim = F.create(cols, rows, DW.FLAG_W, FLAG_H);
            R.flagRest = R.flagSim.rest;
            R.flagSmooth = F.smooth(R.flagSim, FLAG_FINE);
            var fine = new THREE.Mesh(sheetGeometry(R.flagSmooth.x.n, R.flagSmooth.y.n, DW.FLAG_W, FLAG_H), mat);
            fine.castShadow = true;
            fine.frustumCulled = false;
            fine.visible = false;
            swivel.add(fine);
            R.flagFine = fine;
        } else {
            R.flagRest = cloth.geometry.attributes.position.array.slice();
        }
    }

    /* Three lights, and the weather sets all three.

       The sun is the one that changes most: overcast takes it down to a fifth
       and hands the difference to the sky, which is exactly what a cloud does,
       and the golden-hour kinds drop it towards the horizon and warm it, which
       is what gives those holes their long shadows. The shadow *softens* with
       the cloud rather than merely fading, by widening the sampling radius —
       a sharp shadow under a solid overcast is the single loudest way to tell
       a player that the sky is a picture.

       The third is a fill from the opposite side at a fraction of the sun's
       strength. Without it the shaded face of every rail on the course is the
       flat ambient colour and the hole reads as a diagram; with it there is a
       bounce off the ground and the boxes turn into objects. */
    // How much of the course's light is taken away with the bag fully open.
    var COURSE_DIM = 0.7;
    /* How dark the blurred course behind the open picker is: see-through,
       but quiet enough that a card reads against any sky. It was 0.3, which
       left the course a black hole behind the cards (the owner, v1.413.4:
       "dark and weird"); the cards are all but opaque, so half is enough. */
    var BACK_DIM = 0.5;

    function lights(group, hole, theme, weather) {
        var cx = (hole.bounds.minX + hole.bounds.maxX) / 2;
        var cz = (hole.bounds.minZ + hole.bounds.maxZ) / 2;
        var span = Math.max(hole.bounds.maxX - hole.bounds.minX, hole.bounds.maxZ - hole.bounds.minZ) * 0.75 + 4;
        // On shared ground (`estate`, Lyngvik), `bounds` is the whole ~100×120
        // property, which stretches the shadow map twice as thin as a normal
        // long hole. Frame the active hole with margin for the neighbouring
        // strips instead.
        if (hole.estate && hole.tee && hole.cup) {
            cx = (hole.tee.x + hole.cup.x) / 2;
            cz = (hole.tee.z + hole.cup.z) / 2;
            span = Math.min(span, Math.max(26, Math.max(Math.abs(hole.cup.x - hole.tee.x), Math.abs(hole.cup.z - hole.tee.z)) * 0.54 + 16), 54);
        }

        /* The fill light is the sky, so it is the same colour as the sky: an
           overcast one goes grey, a golden one goes orange. Skipping this is
           what leaves a sunset looking like a warm filter over a scene still
           lit by a blue afternoon. */
        var skyLight = DW.skyTint(theme.ambient, weather, false);
        if (weather.cloud > 0.6) skyLight.lerp(new THREE.Color(0xc6d2de), (weather.cloud - 0.6) * 1.2);
        var amb = new THREE.HemisphereLight(skyLight, 0x3c4436, theme.ambientI * weather.amb);
        group.add(amb);

        var sunColour = new THREE.Color(weather.warm || theme.sun);
        var pos = theme.sunPos;
        // A low sun is a long shadow: pull the height down and push the reach
        // out, keeping the bearing the hole was designed around.
        var lift = weather.low ? 0.30 : 1;
        var reach = weather.low ? 1.9 : 1;
        var sun = new THREE.DirectionalLight(sunColour, 0.95 * weather.sun);
        sun.position.set(cx + pos[0] * reach, Math.max(2.5, pos[1] * lift), cz + pos[2] * reach);
        sun.target.position.set(cx, 0, cz);
        sun.castShadow = true;
        sun.shadow.camera.left = -span;
        sun.shadow.camera.right = span;
        sun.shadow.camera.top = span;
        sun.shadow.camera.bottom = -span;
        /* Near and far fitted to the hole rather than 1 to 120. Every unit of
           depth range the shadow camera does not need is precision taken off
           the units it does, and a phone's shadow map has far less of it than
           a desktop's: the owner's screenshots of Apogee and Clockwork Court
           showed acne as sawtooth along every face the sun grazes — the cut
           sides of a raised pad, the length of a divider — that SwiftShader
           and a desktop GPU never draw. The sun sits `dist` from the middle
           of the hole and the hole is `span` either side of it, so that is
           all the range there is, plus room for the tallest decor. The normal
           bias goes up for the same faces; 0.035 still keeps a ball's shadow
           attached to the ball. */
        var dist = Math.hypot(pos[0] * reach, Math.max(2.5, pos[1] * lift), pos[2] * reach);
        sun.shadow.camera.near = Math.max(0.5, dist - span * 1.5 - 8);
        sun.shadow.camera.far = dist + span * 1.5 + 8;
        sun.shadow.mapSize.set(shadowFor().size, shadowFor().size);
        sun.shadow.bias = -0.0009;
        sun.shadow.normalBias = 0.035;
        // In texels of a 2048 map: a clear sun's edge is a few centimetres of
        // penumbra, an overcast one's a soft smudge (syncShadow scales it).
        R.sunSoft = 1.6 + weather.cloud * 6;
        group.add(sun);
        group.add(sun.target);
        R.sun = sun;
        syncShadow();
        // The sand's spray is drawn unlit, so it is told what light the sand is in.
        if (G3.sandfx) G3.sandfx.light(amb, sun, weather.wet || 0);
        if (G3.groundfx) G3.groundfx.light(amb, sun, weather.wet || 0);
        R.sunDir.set(pos[0] * reach, Math.max(2.5, pos[1] * lift), pos[2] * reach).normalize();
        R.sunOff = new THREE.Vector3(pos[0] * reach, Math.max(2.5, pos[1] * lift), pos[2] * reach);
        R.sunSpan = span;
        DW.LEAF_U.sunDir.value.copy(R.sunDir);
        DW.LEAF_U.sunCol.value.copy(DW.lin(weather.warm || theme.sun)).multiplyScalar(0.85 * (weather.sun || 0));

        var fill = new THREE.DirectionalLight(skyLight, 0.16 + weather.cloud * 0.10);
        fill.position.set(cx - pos[0], Math.abs(pos[1]) * 0.45, cz - pos[2]);
        fill.target.position.set(cx, 0, cz);
        group.add(fill);
        group.add(fill.target);
        // Kept with what they were lit at, for the bag to turn down (frame).
        R.courseLights = [amb, sun, fill];
        R.courseLights.forEach(function (l) {
            l.userData.base = l.intensity;
            // Counted in the picker's bag-only pass as well (passLights).
            l.layers.enable(1);
        });
        R.courseDim = 1;
    }

    /* The open picker is drawn in two passes (postfx.js `backdrop`): the
       course alone, blurred, and then the bag alone on top, each lit by its
       own lights and none of the other's. That used to be left to the
       layers — a light is only counted on a layer the camera is looking at —
       and a light that stops being counted is a different program for every
       lit material in the pass: opening the picker compiled the whole course
       and the whole bag a second time, and closing it a third. So every
       light is on both layers now, the count never changes, and a pass
       switches the other side's lights to nothing instead. `which` is
       'course', 'bag', or nothing for the ordinary single draw. */
    function passLights(which) {
        var c = which === 'bag' ? 0 : R.courseDim, i, l;
        for (i = 0; i < (R.courseLights || []).length; i++) {
            l = R.courseLights[i];
            l.intensity = l.userData.base * c;
        }
        if (G3.bag && G3.bag.lightPass) G3.bag.lightPass(which !== 'course');
    }

    /* How far a hole asks you to see.

       The fog distances above are absolute metres, and they were chosen on a
       mini-golf hole: twenty-four to the near edge and ninety-five to the far
       one, against a hole you could putt across in thirteen. That is a
       backdrop. The long game plays the same numbers against a hole ten times
       the area — Gorse Corner is a thirty-three metre par four — and a mist
       (the thickest sky there is, fog 0.42) puts its far edge at forty. The
       flag is then nine tenths of the way into the cloud and the hole is a
       white rectangle with a ball in it: not weather, a fault.

       So the fog is measured in holes rather than in metres. `reach` is what
       this hole actually asks the eye to cross — the shot in front of you, or
       half the ground the hole stands on, whichever is further — and the far
       edge is held at three of them. Three is not a taste: it is what the
       thickest sky on a mini hole already comes to, so the rule is a floor
       that reads as "at least as much air as Seaside Green gets in a mist"
       and nothing else. A clear sky is never near it, a mini hole moves by a
       metre or two at most, and what actually changes is the long game under
       a thick sky — which is the case that was broken. A mist on a big hole
       becomes the same mist seen across more ground, not a thinner one.

       Both edges are scaled together, so the curve keeps its shape — the air
       thickens over the same fraction of the view it always did.

       The cap is the surround: `addSurround` draws ground to three hundred
       units and the sky dome takes over past it, so fog that reached the rim
       would show the seam. A hand-built hole from the level editor can be any
       size at all, which is the case that needs the guard. */
    function fogReach(hole) {
        var b = hole.bounds;
        var half = Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2;
        var shot = Math.hypot(hole.cup.x - hole.tee.x, hole.cup.z - hole.tee.z);
        return Math.max(half, shot);
    }

    /* The near edge, held off the hole on a clear day.

       `fogScale` keeps the *far* edge beyond the hole, which is what stops a
       mist from swallowing the flag. It says nothing about where the air
       starts thickening, and on a clear sky that was forty-two units out —
       so on a sixty-unit par four the back half of the hole, the green with
       it, was already going pale from the tee, and from above every hole was
       the same green haze with a strip of course in the middle of it. The
       ground on the long game has shape now, and the fog was hiding it.

       So the near edge is at least the hole's own reach, scaled by how clear
       the sky is: the clearest one puts the whole hole in clean air, and a
       mist (fog 0.42) gets a quarter of that, which is less than it already
       had — so a mist is still exactly the mist it was. */
    function fogClear(hole, weather) {
        if (!hole || !hole.bounds) return 0;
        var clear = Math.max(0, Math.min(1, weather.fog / 1.75));
        return fogReach(hole) * clear * clear;
    }

    function fogScale(hole, far) {
        if (!hole || !hole.bounds || !far) return 1;
        var k = Math.max(1, fogReach(hole) * 3 / far);
        return Math.min(k, 260 / far);
    }

    /* A hole is built once, and the weather it is built under is baked into
       every material in it — the wetness of the grass, the softness of the
       shadows, the colour of the fill. That is why changing the weather
       rebuilds the hole rather than tweening: half of it is uniforms and would
       tween beautifully, and the other half is material state that would not,
       and a hole that is half sunny is worse than a cut. */
    /* The range's distance boards: a post at the left-hand edge of each
       target green with its distance on a board that always faces the camera.
       A sprite rather than a plane because the whole job is being read from
       the tee, fifty units off, at whatever angle the seat happens to be;
       unfogged for the same reason. The faces are drawn once and kept — there
       are five of them and the range is rebuilt every time it is entered, so
       making new ones each time would be five textures leaked a visit
       (disposeGroup frees materials, not the maps under them). */
    var boardFaces = {};

    function boardFace(text) {
        if (boardFaces[text]) return boardFaces[text];
        var cv = document.createElement('canvas');
        cv.width = 256;
        cv.height = 128;
        var c = cv.getContext('2d');
        // A painted yardage board: club green, a cream rule, cream figures.
        c.fillStyle = '#1f3a26';
        c.beginPath();
        if (c.roundRect) c.roundRect(4, 4, 248, 120, 8); else c.rect(4, 4, 248, 120);
        c.fill();
        c.lineWidth = 5;
        c.strokeStyle = '#ece3c8';
        c.stroke();
        c.fillStyle = '#ece3c8';
        // Three figures and a unit have to fit inside the frame.
        for (var px = 72; px > 40; px -= 4) {
            c.font = '800 ' + px + 'px "Barlow Semi Condensed", system-ui, sans-serif';
            if (c.measureText(text).width <= 216) break;
        }
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(text, 128, 68);
        var t = new THREE.CanvasTexture(cv);
        t.anisotropy = 4;
        boardFaces[text] = t;
        return t;
    }

    function addBoards(g, hole) {
        var postMat = new THREE.MeshLambertMaterial({ color: 0xe8e2d0 });
        var postGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.3, 6);
        /* Alternate sides, so from the tee the boards fan out either side of
           the line rather than queueing behind the nearest one; and a farther
           board is a bigger one, so all five read at about the same size. */
        hole.targets.forEach(function (t, i) {
            var x = i % 2 ? t.x1 + 0.7 : t.x0 - 0.7, z = (t.z0 + t.z1) / 2;
            var k = 0.55 + t.dist / G3.distance.scale(hole) * 0.02;   // off the units, not the words
            var post = new THREE.Mesh(postGeo, postMat);
            post.scale.y = k;
            post.position.set(x, 0.65 * k, z);
            g.add(post);
            var board = new THREE.Sprite(new THREE.SpriteMaterial({
                map: boardFace(t.dist + ' m'), fog: false, transparent: true
            }));
            board.scale.set(2 * k, 1 * k, 1);
            board.position.set(x, 1.3 * k + 0.5 * k, z);
            g.add(board);
        });
    }

    /* ── the simulator bay ────────────────────────────────────────────────

       The range is played indoors, in a golf simulator's bay (the owner:
       "would be fun if it was modeled as being indoors"): a carpeted room
       round the mat, dark acoustic walls, a ceiling of light panels, the
       launch monitor on the floor behind the ball, and in front of it the
       impact screen — which is the range itself, seen through a black bezel
       with a faint glow round its edge, as a projected picture would be.
       The ball flies out through the screen into the picture, which is what
       a simulator shows you.

       All decoration: physics.js never hears of it, and nothing in it is
       tall enough on the line of a shot to stand in front of the ball's
       flight from the seat (the header's foot is above every club's apex
       where the line of sight crosses it). No lights — the panels are
       unlit materials, so the scene keeps its light count (see "The number
       of lights in the scene must never change"). Sized off the tee, so a
       moved tee carries its room with it. */
    var BAY = { HALF: 4.6, BACK: 9, FRONT: 6.5, H: 4.2, HEADER: 2.9 };

    function addBay(g, hole) {
        var t = hole.tee, B = BAY;
        var x0 = t.x - B.HALF, x1 = t.x + B.HALF, z0 = t.z - B.BACK, z1 = t.z + B.FRONT;
        var bay = new THREE.Group();
        bay.name = 'bay';
        function box(w, h, d, x, y, z, mat) {
            var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            m.position.set(x, y, z);
            m.receiveShadow = false;
            m.castShadow = false;
            bay.add(m);
            return m;
        }
        var wall = new THREE.MeshLambertMaterial({ color: 0x23282c });
        var panel = new THREE.MeshLambertMaterial({ color: 0x2c3237 });
        var carpet = new THREE.MeshLambertMaterial({ color: 0x1b2a22 });
        var black = new THREE.MeshBasicMaterial({ color: 0x07090a });
        var lamp = new THREE.MeshBasicMaterial({ color: 0xf4f1e6 });
        var glow = new THREE.MeshBasicMaterial({ color: 0x5be3a6 });
        var cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W = x1 - x0, D = z1 - z0;
        // Carpet, under the deck and the mat (both stand proud of it).
        box(W, 0.06, D, cx, 0.03, cz, carpet);
        // The two side walls and the back, with a darker band of acoustic
        // panels along each side wall at head height.
        box(0.25, B.H, D, x0 - 0.125, B.H / 2, cz, wall);
        box(0.25, B.H, D, x1 + 0.125, B.H / 2, cz, wall);
        box(W + 0.5, B.H, 0.25, cx, B.H / 2, z0 - 0.125, wall);
        for (var k = 0; k < 4; k++) {
            var pz = z0 + 1.2 + k * (D - 2.4) / 3;
            box(0.06, 1.4, 2.2, x0 + 0.03, 1.9, pz, panel);
            box(0.06, 1.4, 2.2, x1 - 0.03, 1.9, pz, panel);
        }
        // The ceiling, and its light panels in two rows.
        box(W + 0.5, 0.2, D, cx, B.H + 0.1, cz, wall);
        for (var r = 0; r < 3; r++) {
            var lz = z0 + 1.5 + r * (D - 3) / 2;
            box(1.4, 0.04, 0.7, t.x - 1.6, B.H - 0.02, lz, lamp);
            box(1.4, 0.04, 0.7, t.x + 1.6, B.H - 0.02, lz, lamp);
        }
        // The projector, hung over the mat and aimed at the screen.
        box(0.7, 0.3, 0.6, t.x, B.H - 0.3, t.z - 0.5, black);
        box(0.08, 0.15, 0.08, t.x, B.H - 0.08, t.z - 0.5, black);
        // The impact screen's bezel: a header down to HEADER, two posts and
        // a sill, and a thin glow round the picture's edge.
        var post = 0.45, sill = 0.25;
        box(W + 0.5, B.H - B.HEADER, 0.3, cx, (B.H + B.HEADER) / 2, z1, black);
        box(post, B.HEADER, 0.3, x0 + post / 2, B.HEADER / 2, z1, black);
        box(post, B.HEADER, 0.3, x1 - post / 2, B.HEADER / 2, z1, black);
        box(W, sill, 0.3, cx, sill / 2, z1, black);
        var e = 0.035, iw = W - 2 * post, ih = B.HEADER - sill;
        box(iw, e, 0.02, cx, B.HEADER - e / 2, z1 - 0.16, glow);
        box(iw, e, 0.02, cx, sill + e / 2, z1 - 0.16, glow);
        box(e, ih, 0.02, x0 + post + e / 2, sill + ih / 2, z1 - 0.16, glow);
        box(e, ih, 0.02, x1 - post - e / 2, sill + ih / 2, z1 - 0.16, glow);
        // The launch monitor: a squat unit on the carpet beside and behind
        // the mat (out of the seat's line), its face lit, turned to the ball.
        var unit = new THREE.MeshLambertMaterial({ color: 0x111417 });
        var mon = new THREE.Group();
        mon.position.set(t.x - 2.3, 0, t.z - 1.6);
        mon.rotation.y = 0.55;
        bay.add(mon);
        function part(w, h, d, x, y, z, mat) {
            var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
            m.position.set(x, y, z);
            mon.add(m);
        }
        part(0.5, 0.3, 0.2, 0, 0.24, 0, unit);
        part(0.38, 0.16, 0.02, 0, 0.26, 0.11, glow);
        part(0.05, 0.1, 0.05, -0.18, 0.05, 0, unit);
        part(0.05, 0.1, 0.05, 0.18, 0.05, 0, unit);
        // A little inside the walls, so the camera never shows a wall edge-on.
        bay.userData.box = { x0: x0 + 0.2, x1: x1 - 0.2, z0: z0 + 0.2, z1: z1 - 0.3, y1: B.H - 0.5 };
        /* Where the picture is: the plane the ball goes through, and the
           opening it can go through (inside the posts, over the sill, under
           the header). */
        bay.userData.screen = { z: z1 - 0.16, x0: x0 + post, x1: x1 - post, y0: sill, y1: B.HEADER };
        /* The readout on the screen: carry and total at the foot of the
           picture, as a simulator projects them (the owner: "would be cool if
           the carry and range would show on the screen"). A canvas, drawn
           only when its words change (stepReadout); see-through, so a ball
           behind it is still seen. */
        var rc = document.createElement('canvas');
        rc.width = 512; rc.height = 96;
        var rtex = new THREE.CanvasTexture(rc);
        var rw = Math.min(3.4, iw * 0.8), rh = rw * rc.height / rc.width;
        var read = new THREE.Mesh(new THREE.PlaneGeometry(rw, rh),
            new THREE.MeshBasicMaterial({ map: rtex, transparent: true, depthWrite: false }));
        read.rotation.y = Math.PI;
        // At the foot of the picture: the top is under the view controls
        // and the launch monitor on a phone.
        read.position.set(cx, sill + e + 0.06 + rh / 2, z1 - 0.18);
        read.visible = false;
        read.renderOrder = 3;
        bay.add(read);
        bay.userData.read = { mesh: read, canvas: rc, tex: rtex, text: '' };
        // The ball that hits the screen and drops (stepBayBall). Plain white:
        // it is the real ball in the room, not the one in the picture.
        var drop = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12),
            new THREE.MeshLambertMaterial({ color: 0xf2f2ee }));
        drop.visible = false;
        drop.castShadow = false;
        bay.add(drop);
        bay.userData.drop = { mesh: drop, on: false, landed: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, prevZ: null };
        // …and the ball in the picture, once the flight is through the screen.
        var pic = new THREE.Mesh(drop.geometry, drop.material);
        pic.visible = false;
        bay.add(pic);
        bay.userData.pic = pic;
        g.add(bay);
        R.bay = bay;
        R.bayAnchor = null;
        R.bayFly = null;
    }

    /* The simulator's two balls (the owner: "the camera should stop at tee
       and the screen should continue but the ball drop to the ground"). The
       ball the physics flies is the one in the picture: it goes out through
       the screen and on down the range, watched from the seat, which stays
       where it was at address (bayAnchor, frame). The ball in the room hits
       the screen where the flight crossed it and drops to the carpet, the
       way a real ball does in a bay. Decoration: physics never hears of it. */
    /* In the bay the eye never moves (the owner: "there should not be
       parallax effect when moving camera inside the trackman"). Turning the
       aim, looking up or down, a backswing, a zoom: each turns the view
       about one fixed eye behind the mat, so the screen and the room never
       slide across each other — a turn about the eye has no parallax. */
    /* The look turns only TURN of the way the aim does: turned the whole
       way about an eye behind the mat, the ball left a phone's picture at
       thirteen degrees of aim. Turned less, the ball stays in view and the
       aim line shows the angle, as it would on a simulator's screen. */
    var BAY_EYE = { BACK: 5.2, UP: 1.75, TURN: 0.4 };
    function bayEye(seat) {
        var a = R.bayAnchor, h = R.hole;
        var ex = a.x, ey = a.y + BAY_EYE.UP, ez = a.z - BAY_EYE.BACK;
        var dx = seat.tx - seat.px, dy = seat.ty - seat.py, dz = seat.tz - seat.pz;
        var flat = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
        var ahead = h && h.cup && h.tee ? Math.atan2(h.cup.x - h.tee.x, h.cup.z - h.tee.z) : 0;
        var off = Math.atan2(Math.sin(yaw - ahead), Math.cos(yaw - ahead));
        yaw = ahead + off * BAY_EYE.TURN;
        seat.px = ex; seat.py = ey; seat.pz = ez;
        seat.tx = ex + Math.sin(yaw) * flat; seat.ty = ey + dy; seat.tz = ez + Math.cos(yaw) * flat;
    }
    /* Once the ball is struck the seat stays put but looks up from the mat
       to the middle of the screen, where the flight is (frame eases `w`). */
    function bayLook(seat, w) {
        var S = R.bay.userData.screen, yaw = R.cam.lock ? R.cam.bearing : R.cam.yaw;
        var d = Math.max(1, (S.z - seat.pz) / Math.max(0.3, Math.cos(yaw)));
        var tx = seat.px + Math.sin(yaw) * d, tz = seat.pz + Math.cos(yaw) * d, ty = (S.y0 + S.y1) * 0.45;
        seat.tx += (tx - seat.tx) * w; seat.ty += (ty - seat.ty) * w; seat.tz += (tz - seat.tz) * w;
    }
    var BAY_DROP = { BACK: 0.12, SIDE: 0.4, G: 9.8, BOUNCE: 0.35, ROLL: 2.5, FLOOR: 0.06 };
    function stepBayBall(dt, world, struck) {
        var D = R.bay.userData.drop, S = R.bay.userData.screen, b = world.ball, m = D.mesh;
        var r = C.BALL_R * R.look;
        if (struck) { D.on = false; D.landed = false; m.visible = false; D.prevZ = null; }
        if (world.moving && !D.on && D.prevZ !== null && D.prevZ < S.z && b.z >= S.z) {
            // Through the screen: the room's ball stops on it and drops.
            D.on = true;
            D.x = Math.max(S.x0 + r, Math.min(S.x1 - r, b.x));
            D.y = Math.max(S.y0 + r, Math.min(S.y1 - r, b.y));
            D.z = S.z - r;
            D.vx = b.vx * BAY_DROP.SIDE;
            D.vy = Math.min(b.vy, 0) * 0.2;
            D.vz = -Math.abs(b.vz) * BAY_DROP.BACK;
        }
        D.prevZ = world.moving ? b.z : null;
        var pic = R.bay.userData.pic;
        R.bayFly = null;
        if (!D.on) { pic.visible = false; return; }
        var floor = BAY_DROP.FLOOR + r, h = Math.min(dt || 0, 0.05);
        D.vy -= BAY_DROP.G * h;
        D.x += D.vx * h; D.y += D.vy * h; D.z += D.vz * h;
        var bx = R.bay.userData.box;
        if (D.x < bx.x0 + r || D.x > bx.x1 - r) { D.x = Math.max(bx.x0 + r, Math.min(bx.x1 - r, D.x)); D.vx = -D.vx * 0.3; }
        if (D.y <= floor) {
            D.y = floor;
            D.landed = true;
            D.vy = Math.abs(D.vy) > 0.6 ? -D.vy * BAY_DROP.BOUNCE : 0;
            var f = Math.exp(-BAY_DROP.ROLL * h);
            D.vx *= f; D.vz *= f;
        }
        /* Until the range ball is back on the tee, the ball as it is drawn,
           with its skin, is the one in the room (R.bayFly), and the flight
           on the screen is a plain white ball. The trail, a bought trail's
           particles and the tracer are the other way round: nothing in the
           room, and on the picture's flight from the screen on (the owner:
           "no trail for in room, only when it hit the screen"). Back on the
           tee, the dropped ball stays on the carpet as a plain ball and the
           real one is the tee's again. */
        var home = !world.moving && world.hole.tee &&
            Math.abs(b.x - world.hole.tee.x) + Math.abs(b.z - world.hole.tee.z) < 0.5;
        if (home) {
            pic.visible = false;
            showBayMesh(m, D.x, D.y, D.z, r);
            return;
        }
        m.visible = false;
        R.bayFly = { x: D.x, y: D.y, z: D.z, landed: D.landed };
        R.ball.position.set(D.x, D.y, D.z);
        showBayMesh(pic, b.x, b.y, b.z, r);
    }
    /* Carry once the flight has come down, total once it has stopped; up
       from the first strike, cleared at the next, left up between shots. */
    function stepReadout(world, struck) {
        var Rd = R.bay.userData.read, h = world.hole, o = world.origin, fl = world.firstLand, b = world.ball;
        if (struck) Rd.shot = true;
        if (!Rd.shot || !o) return;
        var D = G3.distance, carry = '—', total = '—';
        var home = !world.moving && h.tee && Math.abs(b.x - h.tee.x) + Math.abs(b.z - h.tee.z) < 0.5;
        if (!home || !Rd.text) {
            if (fl) carry = D.said(Math.hypot(fl.x - o.x, fl.z - o.z), h);
            else if (world.sunk) carry = D.said(Math.hypot(b.x - o.x, b.z - o.z), h);
            if (!world.moving) total = D.said(Math.hypot(b.x - o.x, b.z - o.z), h);
            Rd.next = carry + '|' + total;
        }
        if (Rd.next === Rd.text) return;
        Rd.text = Rd.next;
        var parts = Rd.text.split('|'), c = Rd.canvas, g = c.getContext('2d');
        g.clearRect(0, 0, c.width, c.height);
        g.fillStyle = 'rgba(7, 12, 10, 0.55)';
        g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = '#5be3a6';
        g.fillRect(0, c.height - 4, c.width, 4);
        [['CARRY', parts[0]], ['TOTAL', parts[1]]].forEach(function (kv, i) {
            var x = c.width * (0.25 + 0.5 * i);
            g.textAlign = 'center';
            g.fillStyle = 'rgba(220, 240, 230, 0.75)';
            g.font = '600 20px system-ui, sans-serif';
            g.fillText(kv[0], x, 28);
            g.fillStyle = '#ffffff';
            g.font = '700 44px system-ui, sans-serif';
            g.fillText(kv[1], x, 78);
        });
        Rd.tex.needsUpdate = true;
        Rd.mesh.visible = true;
        Rd.mesh.updateMatrix();
        Rd.mesh.updateMatrixWorld(true);
    }

    // The hole's dressing is frozen once built (matrixAutoUpdate off), and
    // the bay's two balls are in it: their matrices are kept by hand.
    function showBayMesh(m, x, y, z, r) {
        m.visible = true;
        m.scale.setScalar(r);
        m.position.set(x, y, z);
        m.updateMatrix();
        m.updateMatrixWorld(true);
    }

    /* ── gravity tiles: the hole folds, the physics does not ─────────────

       A gravity hole is authored as a flat net, like a box unfolded on the
       table (courses `faces`): `hole.faces = { x0, x1, hinges: [{ z, angle }] }`,
       each hinge a line across the net at z where the strip beyond it is
       folded up by `angle` (π/2 a wall, π more for a ceiling, −π/2 back down
       to a shelf). physics.js plays the net exactly as it plays any hole —
       one plane, one gravity — and the picture is folded: crossing a hinge,
       the ball rolls up the wall, and "down" is into whatever face it is on.

       The fold is done in the vertex stage, once, for everything: three.js's
       own project_vertex and worldpos_vertex chunks carry it behind G3_FOLD
       (normals are left unfolded on purpose — see installFold), so a hole without faces compiles exactly the
       programs it always did, and on one with faces every course material is
       given the define and two shared uniforms (patchFold). The ball, the aim
       line, the trail, the grass — anything drawn at a net position — lands
       on the folded face with no code of its own. What is not folded is
       whatever reads world position in a fragment for its own purposes (the
       cup's cut, the turf's patches): those see the net, which is the same
       net the physics sees, so they stay right.

       Only the x-parallel hinge exists: the fold is a profile in the (z, y)
       plane, x unchanged, and a net strip may jog sideways between hinges
       (The Barrel comes back down beside where it went up). Each segment is
       a rigid transform — its start along the profile, the profile point it
       starts at, and the angle it is turned through — so foldSeg is all the
       camera needs to turn the whole view with the face the ball is on. */
    /* The bends (v1.316.0). A hinge is not a crease: the turn is spread over
       an arc of the net centred on the hinge's z, `r` round (the hinge's own
       `r`, else the hole's `faces.r`, else FOLD_R), so the floor curves up
       into the wall and the wall over into the ceiling like the inside of a
       pipe. The net is unchanged — an arc is as long as the strip it is
       drawn from — so physics.js, the bot and the suite still see the flat
       hole, and the ball rolls round the bend at the speed it had. A net
       piece is then one of two kinds: straight (k = 0) or an arc of constant
       curvature k = angle / length, and a point a height y over the net at z
       is drawn at the piece's centre line plus y along its normal there.

       A mesh only bends where it has vertices, so everything on the hole is
       cut across every arc into strips a tenth of a unit deep when the hole
       is built (sliceForFold); a deck drawn as four corners would otherwise
       cross the bend as a straight chord. */
    /* FOLD_MAX is pieces, not hinges: the floor, then an arc and a straight
       for every hinge, so it allows (FOLD_MAX − 1) / 2 hinges — nine. It was
       twelve (five hinges) until the gravity course's staircase and
       corkscrew wanted more; it costs two uniform arrays of that length and
       a loop of that length per folded vertex, on a gravity hole only.
       shader-tests holds every hole's bends to its hinges, so a hole with
       more than this is a failure, never a hole quietly drawn flat. */
    var FOLD_MAX = 20, FOLD_R = 1.2, FOLD_STEP = 0.1;
    /* Nothing below this height is folded: the country round a gravity hole
       (its surround, its props) stays where it is, and the hole's own slabs
       are decks thin enough to stand above it (addPad). Nor is anything
       beyond the net's own ends (g3Box): the scenery's posts stand up
       through FOLD_FLOOR, and before the box a post a dozen units past the
       ceiling had its top folded back over the hole — a yellow line drawn
       across the whole sky from the post to the room. */
    var FOLD_FLOOR = -0.9;
    (function installFold() {
        var SC = THREE.ShaderChunk;
        if (SC.common.indexOf('g3FoldP') >= 0) return;
        SC.common += [
            '',
            '#ifdef G3_FOLD',
            'uniform vec4 g3Seg[' + FOLD_MAX + '];',
            'uniform float g3K[' + FOLD_MAX + '];',
            'uniform vec4 g3Fold;',
            'uniform vec4 g3Box;',
            '#define FOLD_FLOOR ' + FOLD_FLOOR.toFixed(2),
            'bool g3In(vec4 w) { return g3Fold.x > 1.5 && w.x >= g3Fold.y && w.x <= g3Fold.z && w.y >= FOLD_FLOOR && w.z >= g3Box.x && w.z <= g3Box.y; }',
            'vec4 g3FoldP(vec4 w) {',
            '    if (!g3In(w)) return w;',
            '    vec4 s = g3Seg[0]; float k = g3K[0];',
            '    for (int i = 1; i < ' + FOLD_MAX + '; i++) {',
            '        if (float(i) < g3Fold.x && w.z >= g3Seg[i].x) { s = g3Seg[i]; k = g3K[i]; }',
            '    }',
            '    float d = w.z - s.x, t = s.w + k * d;',
            '    vec2 p = abs(k) < 1e-5 ? vec2(s.y + d * cos(s.w), s.z + d * sin(s.w))',
            '                           : vec2(s.y + (sin(t) - sin(s.w)) / k, s.z + (cos(s.w) - cos(t)) / k);',
            '    return vec4(w.x, p.y + w.y * cos(t), p.x - w.y * sin(t), w.w);',
            '}',
            '#endif',
            ''
        ].join('\n');
        SC.project_vertex = SC.project_vertex.replace(
            'mvPosition = modelViewMatrix * mvPosition;',
            '#ifdef G3_FOLD\nmvPosition = viewMatrix * g3FoldP( modelMatrix * mvPosition );\n#else\nmvPosition = modelViewMatrix * mvPosition;\n#endif');
        /* Normals are deliberately not folded. Each face of a gravity hole
           has its own "down", and it takes the sun as the floor does: folded
           normals left the ceiling — its turf facing away from the sun —
           dark, and a wall lit edge-on. One exception: a face that points
           down the net past the first bend is the outside of the room (the
           back of the wall, the roof over the ceiling), and unfolded it
           faced the ground and drew nearly black. It takes the sun as the
           floor's top does. */
        SC.defaultnormal_vertex = SC.defaultnormal_vertex +
            '\n#ifdef G3_FOLD\n{\n' +
            '    vec4 g3w = modelMatrix * vec4( position, 1.0 );\n' +
            '    if ( g3In( g3w ) && g3Fold.x > 1.5 && g3w.z >= g3Seg[1].x ) {\n' +
            '        vec3 g3n = ( vec4( transformedNormal, 0.0 ) * viewMatrix ).xyz;\n' +
            '        if ( g3n.y < -0.3 ) { g3n.y = -g3n.y; transformedNormal = ( viewMatrix * vec4( g3n, 0.0 ) ).xyz; }\n' +
            '    }\n' +
            '}\n#endif\n';
        SC.worldpos_vertex = SC.worldpos_vertex.replace(
            'worldPosition = modelMatrix * worldPosition;',
            'worldPosition = modelMatrix * worldPosition;\n\t#ifdef G3_FOLD\n\tworldPosition = g3FoldP( worldPosition );\n\t#endif');
    })();

    R.fold = {
        on: false, segs: [], arcs: [], x0: 0, x1: 0, z0: 0, z1: 0,
        seg: { value: (function () { var a = [], i; for (i = 0; i < FOLD_MAX; i++) a.push(new THREE.Vector4()); return a; })() },
        k: { value: (function () { var a = [], i; for (i = 0; i < FOLD_MAX; i++) a.push(0); return a; })() },
        info: { value: new THREE.Vector4() },
        box: { value: new THREE.Vector4() },
        cam: null
    };

    // A piece's centre line at net z: [z, y, angle].
    function foldLine(s, z) {
        var d = z - s.z0, t = s.th + s.k * d;
        if (Math.abs(s.k) < 1e-5) return [s.pz + d * Math.cos(s.th), s.py + d * Math.sin(s.th), t];
        return [s.pz + (Math.sin(t) - Math.sin(s.th)) / s.k, s.py + (Math.cos(s.th) - Math.cos(t)) / s.k, t];
    }

    /* The pieces of a hole's net, worked out from its hinges: straight, then
       an arc round each hinge, then straight again. An arc is shortened if
       it would run into the next one. */
    function setFold(hole) {
        var F = R.fold, f = hole && hole.faces, i, s, h, segs = [{ z0: 0, pz: 0, py: 0, th: 0, k: 0 }], arcs = [];
        if (f && f.hinges && f.hinges.length) {
            var hs = f.hinges.slice().sort(function (a, b) { return a.z - b.z; });
            for (i = 0; i < hs.length && segs.length + 1 < FOLD_MAX; i++) {
                h = hs[i];
                var r = h.r || f.r || FOLD_R, L = Math.abs(h.angle) * r;
                if (i > 0) L = Math.min(L, (h.z - hs[i - 1].z) * 0.9);
                if (i < hs.length - 1) L = Math.min(L, (hs[i + 1].z - h.z) * 0.9);
                L = Math.max(L, 0.05);
                var a0 = h.z - L / 2, a1 = h.z + L / 2;
                s = segs[segs.length - 1];
                var e = foldLine(s, a0);
                segs.push({ z0: a0, pz: e[0], py: e[1], th: e[2], k: h.angle / L });
                e = foldLine(segs[segs.length - 1], a1);
                segs.push({ z0: a1, pz: e[0], py: e[1], th: e[2], k: 0 });
                arcs.push([a0, a1, L / Math.abs(h.angle)]);
            }
        }
        F.on = segs.length > 1;
        F.segs = segs;
        F.arcs = arcs;
        F.x0 = F.on ? f.x0 : 0;
        F.x1 = F.on ? f.x1 : 0;
        // A horizontal slider anchored on the net (Blast Doors) must stay
        // inside the fold box over its full sweep, or vertices that cross
        // x0/x1 stay unfolded on the floor while the rest rides the ceiling.
        if (F.on) (hole.walls || []).forEach(function (w) {
            if (!w.move || w.move.axis === 'z') return;
            if (w.x + w.w < F.x0 || w.x > F.x1) return;
            var amp = Math.abs(w.move.amp || 0);
            F.x0 = Math.min(F.x0, w.x - amp - 0.5);
            F.x1 = Math.max(F.x1, w.x + w.w + amp + 0.5);
        });
        // The net's ends, from its pads, with room for the rails round them.
        var zLo = Infinity, zHi = -Infinity;
        if (F.on) (hole.pads || []).forEach(function (p) {
            if (p.x + p.w < F.x0 || p.x > F.x1) return;
            zLo = Math.min(zLo, p.z); zHi = Math.max(zHi, p.z + p.d);
        });
        if (!isFinite(zLo)) { zLo = -1e4; zHi = 1e4; }
        F.z0 = zLo - 1; F.z1 = zHi + 1;
        /* Where along the net there is a deck at all — the stretches the
           camera's line of sight is tested against (foldBlocked). */
        F.solid = [];
        if (F.on) {
            (hole.pads || []).filter(function (p) { return p.x + p.w >= F.x0 && p.x <= F.x1; })
                .map(function (p) { return [p.z, p.z + p.d]; })
                .sort(function (a, b) { return a[0] - b[0]; })
                .forEach(function (r) {
                    var last = F.solid[F.solid.length - 1];
                    if (last && r[0] <= last[1] + 0.05) last[1] = Math.max(last[1], r[1]);
                    else F.solid.push([r[0], r[1]]);
                });
        }
        F.camY = F.on && f.camY ? f.camY : 2.2;
        F.cam = null;
        F.late = 0;
        for (i = 0; i < FOLD_MAX; i++) {
            s = segs[Math.min(i, segs.length - 1)];
            F.seg.value[i].set(s.z0, s.pz, s.py, s.th);
            F.k.value[i] = s.k;
        }
        F.info.value.set(F.on ? segs.length : 0, F.x0, F.x1, 0);
        F.box.value.set(F.z0, F.z1, 0, 0);
    }

    function foldSegAt(z) {
        var segs = R.fold.segs, s = segs[0], i;
        for (i = 1; i < segs.length; i++) if (z >= segs[i].z0) s = segs[i];
        return s;
    }
    // The angle of the face at net z: what "up" is for a ball there.
    function foldAngleAt(z) { return foldLine(foldSegAt(z), z)[2]; }
    // A net point through the piece at its z.
    function foldThrough(s, x, y, z, out) {
        var l = foldLine(s, z);
        return out.set(x, l[1] + y * Math.cos(l[2]), l[0] - y * Math.sin(l[2]));
    }
    // A net point where it is drawn: through the piece it lies in.
    function foldPoint(x, y, z, out) {
        var F = R.fold;
        if (!F.on || x < F.x0 || x > F.x1 || y < FOLD_FLOOR || z < F.z0 || z > F.z1) return out.set(x, y, z);
        return foldThrough(foldSegAt(z), x, y, z, out);
    }
    R.foldPoint = foldPoint;

    /* Cut a mesh across every arc of the fold, so it has vertices to bend
       with. Each triangle is clipped into strips between fixed world-z cuts
       (the arc's ends and every FOLD_STEP between); the cuts are the same
       for every mesh, so two triangles sharing an edge split it at the same
       points and the bend opens no cracks. Every attribute is interpolated,
       and groups are kept, so a deck keeps its lawn on top and its earth
       below. Done once, when the hole is built, on the hole's own meshes;
       a geometry shared with something else is cloned first. */
    function foldCuts() {
        var cuts = [];
        R.fold.arcs.forEach(function (a) {
            var n = Math.max(2, Math.ceil((a[1] - a[0]) / FOLD_STEP)), j;
            for (j = 0; j <= n; j++) cuts.push(a[0] + (a[1] - a[0]) * j / n);
        });
        return cuts;
    }
    function sliceForFold(root) {
        var F = R.fold, cuts = foldCuts(), seen = [];
        if (!cuts.length) return;
        var box = new THREE.Box3();
        root.updateMatrixWorld(true);
        root.traverse(function (o) {
            if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry || !o.geometry.isBufferGeometry) return;
            if (o.userData.g3Sliced) return;
            var geo = o.geometry, pos = geo.attributes.position;
            if (!pos || pos.usage === THREE.DynamicDrawUsage || Object.keys(geo.morphAttributes || {}).length) return;
            if (!geo.boundingBox) geo.computeBoundingBox();
            box.copy(geo.boundingBox).applyMatrix4(o.matrixWorld);
            if (box.max.x < F.x0 || box.min.x > F.x1 || box.max.y < FOLD_FLOOR || box.max.z < F.z0 || box.min.z > F.z1) return;
            var hit = false, i;
            for (i = 0; i < F.arcs.length && !hit; i++) hit = box.max.z > F.arcs[i][0] && box.min.z < F.arcs[i][1];
            if (!hit) return;
            var out = sliceGeometry(geo, o.matrixWorld, cuts);
            if (out) {
                if (seen.indexOf(geo) < 0) seen.push(geo);
                o.geometry = out;
            }
            o.userData.g3Sliced = true;
        });
    }
    function sliceGeometry(geo, mw, cuts) {
        var names = Object.keys(geo.attributes), attrs = names.map(function (n) { return geo.attributes[n]; });
        var e = mw.elements, idx = geo.index, posA = geo.attributes.position;
        var count = idx ? idx.count : posA.count, any = false, i, j;
        if (attrs.some(function (a) { return a.isInterleavedBufferAttribute; })) return null;
        function vert(v) {
            var x = posA.getX(v), y = posA.getY(v), z = posA.getZ(v);
            var vals = attrs.map(function (a) {
                var r = [], c; for (c = 0; c < a.itemSize; c++) r.push(a.array[v * a.itemSize + c]); return r;
            });
            return { w: e[2] * x + e[6] * y + e[10] * z + e[14], v: vals };
        }
        function lerp(p, q, t) {
            return { w: p.w + (q.w - p.w) * t, v: p.v.map(function (arr, a) {
                return arr.map(function (x, c) { return x + (q.v[a][c] - x) * t; });
            }) };
        }
        // Clip a polygon to w >= lo (sign 1) or w <= hi (sign -1).
        function clip(poly, c, sign) {
            var res = [], n = poly.length, k;
            for (k = 0; k < n; k++) {
                var p = poly[k], q = poly[(k + 1) % n];
                var dp = sign * (p.w - c), dq = sign * (q.w - c);
                if (dp >= 0) res.push(p);
                if ((dp >= 0) !== (dq >= 0)) res.push(lerp(p, q, dp / (dp - dq)));
            }
            return res;
        }
        var outV = attrs.map(function () { return []; }), groups = [];
        var srcGroups = geo.groups.length ? geo.groups : [{ start: 0, count: count, materialIndex: 0 }];
        function emit(p) { p.v.forEach(function (arr, a) { for (var c = 0; c < arr.length; c++) outV[a].push(arr[c]); }); }
        srcGroups.forEach(function (g) {
            var start = outV[0].length / attrs[0].itemSize, end = Math.min(g.start + g.count, count);
            for (i = g.start; i + 2 < end; i += 3) {
                var tri = [0, 1, 2].map(function (k) { return vert(idx ? idx.getX(i + k) : i + k); });
                var lo = Math.min(tri[0].w, tri[1].w, tri[2].w), hi = Math.max(tri[0].w, tri[1].w, tri[2].w);
                var inside = cuts.filter(function (c) { return c > lo + 1e-6 && c < hi - 1e-6; });
                if (!inside.length) { tri.forEach(emit); continue; }
                any = true;
                var bounds = [-Infinity].concat(inside, [Infinity]);
                for (j = 0; j + 1 < bounds.length; j++) {
                    var poly = tri;
                    if (bounds[j] > -Infinity) poly = clip(poly, bounds[j], 1);
                    if (bounds[j + 1] < Infinity) poly = clip(poly, bounds[j + 1], -1);
                    for (var k = 1; k + 1 < poly.length; k++) { emit(poly[0]); emit(poly[k]); emit(poly[k + 1]); }
                }
            }
            var n = outV[0].length / attrs[0].itemSize - start;
            groups.push({ start: start, count: n, materialIndex: g.materialIndex });
        });
        if (!any) return null;
        var out = new THREE.BufferGeometry();
        names.forEach(function (nm, a) {
            var src = attrs[a];
            out.setAttribute(nm, new THREE.BufferAttribute(new src.array.constructor(outV[a]), src.itemSize, src.normalized));
        });
        if (geo.groups.length) groups.forEach(function (g) { out.addGroup(g.start, g.count, g.materialIndex); });
        out.computeBoundingBox();
        out.computeBoundingSphere();
        return out;
    }

    /* Give every course material the fold: the define, the two shared
       uniforms, and a cache key of its own so a folded program is never
       handed to an unfolded material that happens to share its source. The
       bag and the club in hand are drawn in front of the camera and are
       left alone. */
    /* The ball is the one thing whose materials are not all on it. Its own
       coat is compiled late (compileTogether) and worn only once stepLate
       hands it back, and glass or the void are worn only when chosen — so a
       walk of the scene folded whichever one it had on at the time, and on
       a phone (which has the parallel-compile extension) the real coat came
       back unfolded: the ball was drawn on the flat net, behind the wall it
       was rolling up (the owner, on Bulkhead). All four get the fold; on a
       hole with no faces g3Fold says so and the fold is a no-op. */
    function patchFold(root) {
        var bagLayer = G3.bag && G3.bag.LAYER;
        if (R.ballMats) {
            var B = R.ballMats;
            foldMats([B.phong, B.plain, B.glass, B.voidMat]);
        }
        root.traverse(function (o) {
            if (!o.material) return;
            if (bagLayer !== undefined && o.layers && o.layers.test && o.layers.mask === (1 << bagLayer)) return;
            o.frustumCulled = false;
            foldMats(Array.isArray(o.material) ? o.material : [o.material]);
        });
    }
    function foldMats(mats) {
        mats.forEach(function (m) {
            if (!m || m.userData.g3Fold) return;
            if (m.isShaderMaterial || m.isRawShaderMaterial) {
                var vs = m.vertexShader || '';
                if (vs.indexOf('<common>') < 0 || vs.indexOf('<project_vertex>') < 0) return;
            }
            var key0 = m.customProgramCacheKey();
            var prev = m.onBeforeCompile;
            m.onBeforeCompile = function (sh, r) {
                if (prev) prev.call(this, sh, r);
                sh.uniforms.g3Seg = R.fold.seg;
                sh.uniforms.g3Fold = R.fold.info;
                sh.uniforms.g3K = R.fold.k;
                sh.uniforms.g3Box = R.fold.box;
            };
            m.customProgramCacheKey = function () { return key0 + '|g3fold'; };
            m.defines = Object.assign({}, m.defines || {}, { G3_FOLD: '' });
            m.userData.g3Fold = true;
            m.needsUpdate = true;
        });
    }

    /* The gravity bands: a strip of chevrons across each hinge, pointing on
       up the net, drawn flat on the net and folded with it — so a band bends
       round the corner it marks. "Cross the band and down changes." */
    function addHinges(group, hole, theme) {
        var f = hole.faces, col = theme.machine || 0xffd34d;
        var mat = DW.markMat(col, 0.9), i, k;
        var geo = new THREE.ShapeGeometry(DW.chevronShape(0.32, 0.28, 0.13));
        geo.rotateX(-Math.PI / 2);
        for (i = 0; i < f.hinges.length; i++) {
            var hz = f.hinges[i].z, n = Math.max(2, Math.floor((f.x1 - f.x0) / 0.9));
            for (k = 0; k < n; k++) {
                var x = f.x0 + (k + 0.5) * (f.x1 - f.x0) / n;
                var surf = P.surfaceUnder(hole, x, hz - 0.05, 50) || P.surfaceUnder(hole, x, hz + 0.05, 50);
                if (!surf) continue;
                [-0.32, 0.32].forEach(function (dz) {
                    var m = new THREE.Mesh(geo, mat);
                    m.position.set(x, surf.y + 0.03, hz + dz);
                    m.renderOrder = 2;
                    group.add(m);
                });
            }
        }
    }

    /* The camera, folded for the draw and put back after it. Everything that
       places the camera works in the net, as on any hole. For the draw, the
       camera and what it looks at are each folded where they are — a
       camera still behind the ball on the floor while the ball climbs the
       wall stays on the floor looking up at it — and the camera's up follows
       the face under the ball, which turns smoothly through each bend now
       that the bends are curved; it is eased (FOLD_EASE) so a ball rolling
       fast round a bend turns the room round the player rather than
       snapping it. (Carrying the whole view through the ball's face instead
       put a camera behind a ball on the wall underneath the floor.) */
    var FOLD_EASE = 0.35, _fA = new THREE.Vector3(), _fB = new THREE.Vector3(),
        _fU = new THREE.Vector3();
    /* How high over the net the camera may be at z. Inside a bend a point
       higher over the net than the bend's radius is past its centre and
       would be drawn backwards, so near an arc the cap comes down to under
       the radius, and rises again (continuously) away from it. */
    function foldCamCap(z, cap) {
        R.fold.arcs.forEach(function (a) {
            var out = Math.max(0, a[0] - z, z - a[1]);
            cap = Math.min(cap, a[2] * 0.85 + out * 1.5);
        });
        return cap;
    }
    /* Round the outside of a corner the camera has to change sides. Folded
       where it is, a camera left on the near face of a convex bend — over
       the top of a wall on to its shelf, round the lip of a ceiling on to
       the roof, under an overhang — looks at the ball through the deck the
       ball has just rolled round. So the line of sight is tried against the
       folded net, in the (z, y) plane the fold lives in and with every deck
       taken as solid across the whole width (`solid`, from setFold), and
       when it is blocked the camera is *carried* instead: its offset from
       the ball in the net is laid into the ball's own face, which round a
       convex corner is open air behind the ball. Round a concave one the
       carried camera is the one under the floor (the note above), which is
       why it is only ever the second choice, taken when it can see and the
       folded one cannot. `cam.w` eases in between the two; the way back is a
       cut, since a seat half way across a fold is inside the net (v1.341.2). */
    var FOLD_SIDE = 0.1, FOLD_HOLD = 0.8, FOLD_SEAT = 1.2, _fP = new THREE.Vector3(), _fC = new THREE.Vector3(), _fN = new THREE.Vector3();
    function foldCross(ax, ay, bx, by, cx, cy, dx, dy) {
        var d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        var d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
        var d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
        var d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
        return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
    }
    // Does the folded net stand between a camera at A and the ball at P?
    // The deck under the ball, a little either side of it, is the ball's own.
    function foldBlocked(A, P, ballZ) {
        var F = R.fold, i, z, l, prev;
        for (i = 0; i < F.solid.length; i++) {
            prev = null;
            for (z = F.solid[i][0]; z <= F.solid[i][1] + 1e-6; z += 0.2) {
                if (Math.abs(z - ballZ) < 0.7) { prev = null; continue; }
                l = foldLine(foldSegAt(z), z);
                if (prev && foldCross(A.z, A.y, P.z, P.y, prev[0], prev[1], l[0], l[1])) return true;
                prev = l;
            }
        }
        return false;
    }
    function foldCamera(ball, target, dt) {
        var F = R.fold, ballZ = ball.z, want = foldAngleAt(ballZ);
        if (!F.cam) F.cam = { th: want, w: 0 };
        F.cam.th += (want - F.cam.th) * (1 - Math.exp(-dt / FOLD_EASE));
        var p = R.camera.position;
        F.saved = { p: p.clone(), q: R.camera.quaternion.clone(), up: R.camera.up.clone() };
        /* Off the floor, the camera stays inside the room: its height over
           the net is height over whatever face it is folded on to, and in a
           tube three units high a seat four units up is through the far wall
           and out under the floor (The Tube's first try was a black screen).
           `faces.camY` caps it, a little under the room's own height. */
        var camY = p.y, a0 = F.arcs.length ? F.arcs[0][0] : Infinity;
        if (ballZ >= a0 || p.z >= a0) camY = Math.min(camY, F.camY);
        var roomY = camY;
        camY = Math.min(camY, foldCamCap(p.z, Infinity));
        /* Folded through the net whatever its x or z. foldPoint leaves
           anything off the net's box flat, which is right for scenery and
           wrong for the camera: with the ball high on Bulkhead's wall the
           seat behind it swung out past faces.x0/x1 (or the net's end),
           stayed flat, and that is behind the wall — the deck drawn from
           underneath, the cup's liner sticking out of it (v1.345.2). */
        foldThrough(foldSegAt(p.z), p.x, Math.max(camY, FOLD_FLOOR), p.z, _fA);
        foldThrough(foldSegAt(target.z), target.x, Math.max(Math.min(target.y, foldCamCap(target.z, Infinity)), FOLD_FLOOR), target.z, _fB);
        // The carried camera, and which of the two can see the ball.
        var side = 0;
        if (F.arcs.length && F.solid.length) {
            foldThrough(foldSegAt(ballZ), ball.x, Math.max(ball.y, 0.05), ballZ, _fP);
            if (foldBlocked(_fA, _fP, ballZ)) {
                var l = foldLine(foldSegAt(ballZ), ballZ), t = l[2], dz = p.z - ballZ, up = Math.max(roomY, FOLD_SEAT);
                _fC.set(p.x, l[1] + up * Math.cos(t) + dz * Math.sin(t), l[0] - up * Math.sin(t) + dz * Math.cos(t));
                if (_fC.y > 0.05 && !foldBlocked(_fC, _fP, ballZ)) side = 1;
            }
            /* Commit to a seat. The two tests flip as the ball crosses an
               edge, and a camera that swaps on every flip blends through the
               wall each time (a white frame on Giant Steps): once carried it
               stays carried for FOLD_HOLD seconds after the last frame that
               wanted it. */
            if (side === 1) F.cam.hold = FOLD_HOLD;
            else if (F.cam.hold > 0) { F.cam.hold -= dt; if (F.cam.w > 1e-3) side = 1; }
            // Held long enough and still clear of it: cut back to the plain seat. A blend in either direction goes through the net.
            else if (F.cam.w > 0) F.cam.w = 0;
        }
        F.cam.w += (side - F.cam.w) * (1 - Math.exp(-dt / FOLD_SIDE));
        if (F.cam.w > 1e-3) {
            if (side === 0) {
                // Easing back: the carried seat as it is now, not as it was.
                var l2 = foldLine(foldSegAt(ballZ), ballZ), t2 = l2[2], dz2 = p.z - ballZ, up2 = Math.max(roomY, FOLD_SEAT);
                _fC.set(p.x, l2[1] + up2 * Math.cos(t2) + dz2 * Math.sin(t2), l2[0] - up2 * Math.sin(t2) + dz2 * Math.cos(t2));
            }
            // A carried seat under the floor is inside the slab: grey screen. Cut back instead.
            if (_fC.y < 0.05) { F.cam.w = 0; F.cam.hold = 0; }
            else _fA.lerp(_fC, F.cam.w);
        }
        _fU.set(0, Math.cos(F.cam.th), -Math.sin(F.cam.th));
        R.camera.position.copy(_fA);
        R.camera.up.copy(_fU);
        R.camera.lookAt(_fB);
        R.camera.updateMatrixWorld();
    }
    function unfoldCamera() {
        var F = R.fold;
        if (!F.saved) return;
        R.camera.position.copy(F.saved.p);
        R.camera.quaternion.copy(F.saved.q);
        R.camera.up.copy(F.saved.up);
        R.camera.updateMatrixWorld();
        F.saved = null;
    }

    /* When a dot running downhill along each metre line of a real green passes
       each vertex, in PERIODs: dt = ds / speed, summed along the line and
       counting down where the ground falls the other way. `m` is the mesh,
       GREEN_SUB steps to the metre and laid on the lines, so the vertices
       either side of a line can carry the line's own time: a time that varied
       across the line drew its dots as slanted streaks. The speed is
       GREEN_ARROW_FS's own (uDots); the two have to agree. */
    var GREEN_SUB = 3;
    function greenFlow(flow, m, slopeAt) {
        var D = C.GREEN_DOTS;
        function line(axis, at, count, ds, vertex, slope) {
            var t = 0, prev = 0;
            for (var i = 0; i < count; i++) {
                var s = slope(i, at);
                var rate = (s > 0 ? -1 : 1) / (Math.min(D.MIN + Math.abs(s) * D.GAIN, D.MAX) * D.PERIOD);
                if (i) t += (prev + rate) / 2 * ds * C.LONG_M;
                prev = rate;
                for (var side = -1; side <= 1; side++) {
                    var v = vertex(i, at + side);
                    if (v >= 0) flow[v * 2 + axis] = t;
                }
            }
        }
        function vert(ix, iz) {
            return ix < 0 || iz < 0 || ix >= m.cols || iz >= m.rows ? -1 : m.vmap[iz * m.cols + ix];
        }
        // From one line outside the mesh to one past it: its first and last rows may belong to those.
        for (var iz = -1; iz <= m.rows; iz++) {
            if ((m.kz + iz) % GREEN_SUB) continue;
            line(0, iz, m.cols, m.dx, vert, function (i, at) { return slopeAt(m.x + i * m.dx, m.z + at * m.dz, 0); });
        }
        for (var ix = -1; ix <= m.cols; ix++) {
            if ((m.kx + ix) % GREEN_SUB) continue;
            line(1, ix, m.rows, m.dz, function (i, at) { return vert(at, i); },
                function (i, at) { return slopeAt(m.x + at * m.dx, m.z + i * m.dz, 1); });
        }
    }

    /* Subtle green-reading slope grid: one draped BufferGeometry over every
       green pad on the hole, with per-vertex terrain slope (aSlope) and
       fringe feathering (aEdge). Toggled live with setGreenGrid(on). */
    function addGreenGrid(g, hole) {
        if (!hole || !hole.pads || !G3.shaders || !G3.shaders.GREEN_GRID_VS) return;
        var greens = [], i, p;
        for (i = 0; i < hole.pads.length; i++) {
            p = hole.pads[i];
            if (p.kind === 'green' && !p.ghost) greens.push(p);
        }
        if (!greens.length) return;
        var pos = [], slp = [], edg = [], flow = [], idx = [], vCount = 0, maxSlope = 0;
        /* Home Turf's greens are life size, a few units across, and its seat
           is a dozen times closer to the ball: the long game's lattice (an
           arrow every 3.45 units) left one arrow on a real green or none,
           and the 0.85-unit edge fade ate most of the rest (the owner,
           2026-12-17: "missing the effect to show how the green is rising
           and falling"). Scale the slope sampling and edge fade to it; its mesh
           lies on the metre grid, for greenFlow. */
        var real = G3.realHole(hole);
        var gk = G3.sizes(hole).greenRead;
        var eps = 0.15 * gk, fDist = 0.85 * gk;
        function slopeAt(x, z, axis) {      // of green p, along x (0) or z (1)
            return (axis ? P.padHeight(p, x, z + eps) - P.padHeight(p, x, z - eps)
                : P.padHeight(p, x + eps, z) - P.padHeight(p, x - eps, z)) / (2 * eps);
        }
        for (i = 0; i < greens.length; i++) {
            p = greens[i];
            var span = Math.max(p.w, p.d);
            var ds = (p.bumps ? 0.36 : (span < 8 ? 0.45 : span > 22 ? 0.65 : 0.50)) * gk;
            var nx = Math.max(2, Math.min(54, Math.ceil(p.w / ds)));
            var nz = Math.max(2, Math.min(54, Math.ceil(p.d / ds)));
            var dx = p.w / nx, dz = p.d / nz, ox = p.x, oz = p.z, kx = 0, kz = 0;
            if (real) {
                dx = dz = 1 / (C.LONG_M * GREEN_SUB);
                kx = Math.floor((p.x - hole.cup.x) / dx);
                kz = Math.floor((p.z - hole.cup.z) / dz);
                ox = hole.cup.x + kx * dx;
                oz = hole.cup.z + kz * dz;
                nx = Math.ceil((p.x + p.w - ox) / dx);
                nz = Math.ceil((p.z + p.d - oz) / dz);
            }
            var lift = (p.inlay ? (DW.discLift(p) || DW.INLAY_LIFT) : 0) + 0.016 * Math.max(gk, 0.25);
            var cols = nx + 1;
            var inside = new Uint8Array(cols * (nz + 1));
            var vmap = new Int32Array(cols * (nz + 1));
            var ix, iz, x, z, k;
            for (iz = 0; iz <= nz; iz++) {
                z = oz + iz * dz;
                for (ix = 0; ix <= nx; ix++) {
                    x = ox + ix * dx;
                    k = iz * cols + ix;
                    inside[k] = P.padContains(p, x, z) ? 1 : 0;
                    vmap[k] = -1;
                }
            }
            for (iz = 0; iz < nz; iz++) {
                for (ix = 0; ix < nx; ix++) {
                    var k00 = iz * cols + ix;
                    var k10 = k00 + 1;
                    var k01 = k00 + cols;
                    var k11 = k01 + 1;
                    if (!inside[k00] && !inside[k10] && !inside[k01] && !inside[k11]) continue;
                    var ks = [k00, k10, k01, k11];
                    for (var c = 0; c < 4; c++) {
                        var ck = ks[c];
                        if (vmap[ck] !== -1) continue;
                        var cx = ox + (ck % cols) * dx;
                        var cz = oz + Math.floor(ck / cols) * dz;
                        var cy = P.padHeight(p, cx, cz) + lift;
                        var sx = slopeAt(cx, cz, 0);
                        var sz = slopeAt(cx, cz, 1);
                        var sm = Math.sqrt(sx * sx + sz * sz);
                        if (sm > maxSlope) maxSlope = sm;
                        var ef = 0;
                        if (inside[ck]) {
                            if (P.padContains(p, cx + fDist, cz)) ef += 0.25;
                            if (P.padContains(p, cx - fDist, cz)) ef += 0.25;
                            if (P.padContains(p, cx, cz + fDist)) ef += 0.25;
                            if (P.padContains(p, cx, cz - fDist)) ef += 0.25;
                        }
                        pos.push(cx, cy, cz);
                        slp.push(sx, sz);
                        edg.push(ef);
                        vmap[ck] = vCount++;
                    }
                    idx.push(vmap[k00], vmap[k01], vmap[k10], vmap[k10], vmap[k01], vmap[k11]);
                }
            }
            if (real) greenFlow(flow, { vmap: vmap, cols: cols, rows: nz + 1, x: ox, z: oz, dx: dx, dz: dz, kx: kx, kz: kz }, slopeAt);
        }
        if (!idx.length || (!real && maxSlope < 0.008)) return;
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('aSlope', new THREE.Float32BufferAttribute(slp, 2));
        geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edg, 1));
        if (real) geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
        geo.setIndex(idx);
        var longH = G3.longHole(hole);
        var GD = C.GREEN_DOTS;
        var mat = new THREE.ShaderMaterial({
            defines: real ? { REAL_GREEN: 1 } : {},
            vertexShader: G3.shaders.GREEN_GRID_VS,
            fragmentShader: (longH && G3.shaders.GREEN_ARROW_FS) || G3.shaders.GREEN_GRID_FS,
            uniforms: {
                uTime: { value: R.clock || 0 },
                uStep: { value: real ? 1 / C.LONG_M : longH ? 1.15 : 0.95 },
                uCup: { value: new THREE.Vector3(hole.cup.x, hole.cup.z, R.cupR || G3.holeR(hole)) },
                uMaxDist: { value: longH ? 58.0 : 28.0 },
                uDots: { value: new THREE.Vector4(GD.MIN, GD.GAIN, GD.MAX, GD.PERIOD) },
                uAlpha: { value: 0 }
            },
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
            extensions: { derivatives: true }
        });
        var mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = 3;
        mesh.visible = false;
        g.add(mesh);
        R.greenGrid = mesh;
        R.greenGridMat = mat;
        R.greenGridAlpha = 0;
    }

    function setGreenGrid(on) {
        R.greenGridOn = !!on;
        if (!R.greenGridOn) {
            R.greenGridAlpha = 0;
            if (R.greenGrid) R.greenGrid.visible = false;
        }
    }

    function buildHole(hole, themeName, weatherKind, deferWarm) {
        setFold(hole);          // first: addPad reads it for the depth of a slab
        stopCelebration();
        // The cup this hole's greens are cut for (G3.holeR: a long hole's is smaller).
        R.cupR = G3.holeR(hole);
        R.cupD = G3.cupDepth(hole);
        DW.openCup(hole);
        var theme = G3.themeFor(themeName);
        DW.syncCanopy(theme);
        DW.syncFairwayEdge(hole);
        DW.setGrass(hole);
        var W = G3.weather;
        if (typeof weatherKind === 'string' && W && W.KINDS && W.KINDS[weatherKind]) weatherKind = W.KINDS[weatherKind];
        var weather = weatherKind || (W ? W.now : null) || { cloud: 0.4, fog: 1.3, sun: 1, amb: 1, sunSharp: 1, cloudTop: '#ffffff', cloudBase: '#b9c6d4', grade: {} };
        R.theme = theme;
        R.weather = weather;
        R.loopCam = null;
        R.dive = null;
        R.diveBH = null;
        R.lap = null;
        if (R.holeGroup) disposeGroup(R.holeGroup);
        R.movers = [];
        R.waterMats = [];
        R.waterMatCache = {};
        R.waterMurkMat = null;
        R.waterBedMat = null;
        R.skyMesh = null;
        R.lavaMats = [];
        R.crusts = [];
        // The black holes (see "the black hole"): every material, every
        // mouth with its sky portal, every well — and the camera that
        // watches a ball come out of the sky.
        R.holeMats = [];
        R.mouths = [];
        R.wells = [];
        R.warpCam = null;
        R.waterHidden = false;
        R.shells = [];
        R.cullChunks = [];
        R.instCull = [];
        R.canopies = [];
        R.bobbers = [];
        R.rotors = [];
        R.bgFlags = [];
        R.swings = [];
        R.belts = [];
        R.turntables = [];
        R.posts = [];
        R.springs = [];
        R.rollovers = [];
        R.magnets = [];
        R.lamps = [];
        R.greenGrid = null;
        R.greenGridMat = null;

        /* One set of surfaces per hole: the textures behind them are the
           theme's and are only redrawn when the theme changes (textures.js),
           and the materials are the weather's, which is what a hole is
           rebuilt for. */
        DW.buildSurfaces(theme);

        var g = new THREE.Group();
        // The weather scales the theme's own fog, which is what makes mist a
        // different hole rather than a different filter over the same one.
        R.fogNear = 24 * weather.fog;
        R.fogFar = 95 * weather.fog;
        // ...and the hole scales it again, because those two numbers were
        // written for a mini-golf hole. See fogReach().
        var fogK = fogScale(hole, R.fogFar);
        R.fogNear *= fogK;
        R.fogFar *= fogK;
        // ...and on a clear day the hole itself stands in clear air. See fogClear().
        R.fogNear = Math.max(R.fogNear, fogClear(hole, weather));
        R.fogFar = Math.max(R.fogFar, R.fogNear * 2.4);
        /* …and a theme with thin air in it (`air`, the mountain's) pushes the
           whole fade back, short of the surround's rim, so the ranges stand
           sharp against the sky rather than paling into it. */
        if (theme.air) {
            R.fogNear *= theme.air;
            R.fogFar = Math.min(R.fogFar * theme.air, 280);
            /* The far end is capped and the near one was not, so on a
               big estate (Halmstad's, Falsterbo's) the fade began past where
               it ended, and a fog that runs backwards greys out the whole
               hole. Every course before them starts its fade short of this. */
            R.fogNear = Math.min(R.fogNear, R.fogFar * 0.75);
        }
        R.scene.fog = new THREE.Fog(DW.skyTint(theme.fog, weather, false), R.fogNear, R.fogFar);
        /* Everything that is the place rather than the hole — sky, ground
           out to the horizon, ridges, a world's set piece — goes in a group of
           its own, so that a hole played inside a live world (backdrop.mjs)
           can put all of it away at once and take it back if the world goes. */
        var og = new THREE.Group();
        g.add(og);
        R.outer = og;
        og.add(skyDome(theme, weather));
        lights(g, hole, theme, weather);
        var skirt = DW.skirtPlan(hole, theme);
        DW.addSurround(og, hole, theme, skirt);
        DW.addSkirt(og, hole, theme, skirt);
        addRidges(og, hole, theme, weather);
        DW.addRange(og, hole, theme, skirt);
        addCreek(og, hole, theme, skirt);

        var i;
        // The country past the stakes is drawn as country (splitCountry).
        R.country = hole.open && hole.fence && hole.stakes !== false ? hole : null;
        /* A `ghost` pad or water is ground the live world already draws — a
           tour hole sculpted to its world's own terrain is played on that
           terrain, and only its tee, fairway and green are laid over it. So
           a ghost is built like anything else and put away while the world
           is on screen (stepPlace); without the world it is the ground. */
        /* …and what is laid over it is a `veil`: a strip, a tee or the
           green draped on that ground. With the world on screen every veil
           is put away like the ghost, and nothing takes its place: the
           world's own ground is the course, and the hole is the cup and the
           flag (addCup draws those on their own). Until v1.183.0 the strips
           were painted into the world's picture and the green was drawn
           over it, and on a phone they showed as a sheet laid on the world
           that came and went (the owner: "it overlaps the fairway… but
           sometimes it shows again… the hole don't have to have a green, it
           can just be a hole"). */
        R.ghosts = [];
        R.veils = [];
        var n0, sculpted = hole.pads.some(function (p) { return p.ghost; });
        // Spatially batch static terrain pads, skirts, and grass shells into
        // frustum-culled cells on all multi-pad long courses (Sveg, Tyresö,
        // Lyngvik, and the 6-hole long courses) for a major draw-call drop.
        var batchLong = !!(hole.open && !sculpted && !R.fold.on && hole.pads.length > 18);
        // Real estates stitch adjacent ground tiles along shared edges.
        R.estateEdges = G3.realHole(hole) ? DW.estateEdges(hole.pads) : null;
        R.padBatch = batchLong ? {} : null;
        R.shellBatch = batchLong ? {} : null;
        for (i = 0; i < hole.pads.length; i++) {
            n0 = g.children.length;
            DW.addPad(g, hole.pads[i], theme, hole.cup, hole.pads);
            if (hole.pads[i].ghost) while (n0 < g.children.length) R.ghosts.push(liveHidden(g.children[n0++]));
            else if (sculpted && hole.pads[i].inlay) {
                while (n0 < g.children.length) R.veils.push(liveHidden(g.children[n0++]));
            }
        }
        R.estateEdges = null;
        if (batchLong) {
            flushPadBatch(g);
            flushShellBatch(g);
        }
        DW.addFins(g, hole);
        DW.addBunkerShade(g, hole, theme);
        addGreenGrid(g, hole);
        R.country = null;
        // What grows where the hole ends (addFringe), with the rest of the place.
        R.fringe = 0;
        DW.addFringe(og, hole, theme);
        R.woods = 0;
        DW.addWoods(og, hole, theme, skirt);
        // The grid on the floor is off the course, with the rest of the
        // scenery: in a live world it put a band of lines across the horizon.
        if (theme.grid) DW.addGrid(og, hole, theme);
        if (theme.glow) DW.addNeonBackdrop(og, hole, theme);
        if (hole.wells) DW.addWells(g, hole, theme);
        if (hole.magnets) DW.addMagnets(g, hole, theme);
        // The grid world's effects switch on with the theme (see hitAt), and
        // its tail is drawn larger, because it is a light and not a smudge.
        R.glow = !!theme.glow;
        // The marks on the machinery, after the ground they are drawn on.
        for (i = 0; i < hole.pads.length; i++) {
            if (hole.pads[i].push) DW.addBelt(g, hole.pads[i], theme);
            if (hole.pads[i].spring) DW.addSpring(g, hole.pads[i], theme);
            if (hole.pads[i].turn) DW.addTurntable(g, hole.pads[i], theme);
            if (hole.pads[i].boost) DW.addRollover(g, hole.pads[i], theme);
            if (hole.pads[i].moon) DW.addMoonLine(g, hole.pads[i]);
        }
        for (i = 0; i < (hole.warps || []).length; i++) DW.addMouth(g, hole, hole.warps[i], theme);
        for (i = 0; i < (hole.loops || []).length; i++) DW.addLoop(g, hole, hole.loops[i], theme);
        var bends = [];
        // Rails, trunks and rocks that stand still are gathered as they are
        // built and left as one mesh a material (stand, standAll).
        R.standing = {};
        R.pinePool = [];
        R.pineLOD = null;
        R.birchPool = [];
        R.birchLOD = null;
        R.lodCam = null;
        var jl = railJoins(hole.walls);
        R.joins = { get: function (w) { var ix = hole.walls.indexOf(w); return ix < 0 ? null : jl[ix]; } };
        for (i = 0; i < hole.walls.length; i++) {
            if (!hole.walls[i].bend) { DW.addWall(g, hole.walls[i]); continue; }
            if (bends.indexOf(hole.walls[i].bend) < 0) {
                bends.push(hole.walls[i].bend);
                addBend(g, hole.walls[i].bend);
            }
        }
        R.joins = null;
        standAll(g);
        DW.buildPineLOD(g);
        DW.buildBirchLOD(g);
        DW.addRailShade(g, hole);
        DW.addMoverShade(hole);
        DW.addWear(g, hole);
        var batchWater = !!(hole.open && !sculpted && !R.fold.on && hole.water.length > 3);
        R.waterBatch = batchWater ? {} : null;
        R.waterSheetBatch = batchWater ? {} : null;
        R.burnShores = batchWater ? {} : null;
        R.burnReeds = batchWater ? [] : null;
        for (i = 0; i < hole.water.length; i++) {
            n0 = g.children.length;
            addWater(g, hole.water[i], theme, hole);
            if (hole.water[i].line && !hole.water[i].ghost) dressBurn(g, hole.water[i], hole, theme);
            if (hole.water[i].ghost) while (n0 < g.children.length) R.ghosts.push(liveHidden(g.children[n0++]));
        }
        if (batchWater) flushWaterBatch(g);
        if (sculpted && hole.wetGrid) {
            n0 = g.children.length;
            addWetOnGrid(g, hole, theme);
            while (n0 < g.children.length) R.ghosts.push(liveHidden(g.children[n0++]));
        }
        for (i = 0; i < (hole.crusts || []).length; i++) addCrust(g, hole.crusts[i], hole, theme);
        addCup(g, hole, themeName);
        // No ring on the tee any more: it sat round the ball at every
        // address and said where the ball was while the ball said so itself
        // (the owner, v1.74.0).
        addStakes(g, hole, theme);
        for (i = 0; i < (hole.decor || []).length; i++) {
            n0 = g.children.length;
            var decItem = hole.decor[i];
            DW.addDecor(g, decItem, theme, hole);
            if (hole.estate && decItem && typeof decItem.x === 'number' && typeof decItem.z === 'number') {
                var tinyProp = decItem.kind === 'svegpost' || decItem.kind === 'bale' ||
                    decItem.kind === 'bellpost' || decItem.kind === 'sleeper';
                var decR = decItem.kind === 'turbine' ? (decItem.h || 8) + (decItem.w || 4) :
                    decItem.kind === 'pylon' ? 18 : decItem.kind === 'farmhouse' ? 10 :
                    decItem.kind === 'footbridge' ? 6 : decItem.kind === 'hedge' ? (decItem.w || 6) : 3.5;
                var decY = decItem.y !== undefined ? decItem.y : 1;
                for (var di = n0; di < g.children.length; di++) {
                    registerCull(g.children[di], decItem.x, decY + 1.5, decItem.z, decR, {
                        shadow: true, maxDist: tinyProp ? 95 : 0
                    });
                }
            }
        }
        DW.addDecorContactShade(g, hole);
        // The long game's dressing, and what lives on it (life.js).
        var lifeGroup = null;
        if (G3.life) {
            lifeGroup = new THREE.Group();
            g.add(lifeGroup);
            G3.life.build(lifeGroup, hole, themeName, theme.surround === 'water', R.groundAt, R.groundMat);
        }
        R.bay = null;
        if (hole.targets) { addBoards(g, hole); addBay(g, hole); }
        // A portal world's set piece, and the door past its flag (worlds.js).
        var worldsGroup = null;
        if (G3.worlds) {
            worldsGroup = new THREE.Group();
            og.add(worldsGroup);
            G3.worlds.build(worldsGroup, hole, theme);
        }

        // The rain, the mist banks and whatever is drifting in the air are
        // parented to the hole, so the next hole disposes them with it.
        var weatherGroup = W ? W.build(hole, theme, weather) : null;
        if (weatherGroup) g.add(weatherGroup);
        /* A theme may carry a grade of its own over the weather's. Only the
           grid world does: the clear sky's bloom, made for sunlight on grass,
           took the bright lines and rails and spread them over the whole
           floor as a violet wash, with the rays on top of that. */
        if (R.fx) G3.postfx.setGrade(theme.grade ? Object.assign({}, weather.grade, theme.grade) : weather.grade);

        // Every water shader on the hole is told the same sky it is going to
        // be reflecting, once, here.
        for (i = 0; i < R.waterMats.length; i++) {
            var u = R.waterMats[i].uniforms;
            u.sunDir.value.copy(R.sunDir);
            u.sunColour.value.copy(DW.lin(weather.warm || theme.sun));
            u.gloss.value = weather.sun;
            u.rain.value = weather.rain || 0;
            u.fogNear.value = R.fogNear;
            u.fogFar.value = R.fogFar;
            // An overcast sea reflects an overcast sky, not the blue one the
            // theme was drawn against.
            u.skyColour.value.copy(DW.skyTint(theme.sky[1], weather, true)).lerp(DW.lin(weather.cloudBase), weather.cloud * 0.8 * DW.tintScale());
            // Overcast flattens the gradient as well as darkening it: a solid
            // deck reflects as one grey sheet, not as a dome with a bright top.
            u.skyTop.value.copy(DW.skyTint(theme.sky[0], weather, true)).lerp(DW.lin(weather.cloudBase), weather.cloud * 0.85 * DW.tintScale());
            u.fogColour.value.copy(DW.skyTint(theme.fog, weather, false));
        }
        if (R.sky) R.sky.uniforms.sunDir.value.copy(R.sunDir);
        if (R.ballMats) syncBallUniforms(R.ballMats, R.clock || 0, R.sunDir, theme, weather, R.fogNear, R.fogFar);

        setPlace(hole);
        R.scene.add(g);
        R.holeGroup = g;
        R.smooth.started = false;
        // The lap and flyover bypass capTurn. Otherwise the first frame back
        // at the tee can resume the last putt's turn from its old heading.
        R.turnQ = null;
        R.turning = false;
        R.turnW = 0;
        R.dirMove = null;
        // Whatever was being flown over is no longer the course. game.js starts
        // the next one, if the player wants one at all.
        R.fly = null;
        R.wipe = null;
        // A new hole is a new world; nothing the last one's preview was
        // computed from can be assumed to mean the same thing.
        clearPathCache();
        R.clock = 0;
        R.waterClock = 0;
        R.swayPhase = 0;
        DW.clearRipples();
        clearTrack();
        R.cam.kick = 0;
        R.cam.speedPull = 0;
        R.launch = null;
        R.chase = null;
        R.shortCam = null;
        R.above = null;
        R.lookSpring = null;
        R.liftS = null;
        R.drop = null;
        R.windup = null;
        R.blurK = 0;
        R.blurPrev = null;
        clearTrail();
        if (R.trailFx) { R.trailFx = G3.trails.start(R.trailId); fillTrailFx(); }
        clearTracer();
        // The last hole's furrows and craters were in the last hole's sand.
        if (G3.sandfx) G3.sandfx.clear();
        if (G3.groundfx) G3.groundfx.clear(R.theme);
        // A hole changed with a ball inside a pipe would leave it shrunk.
        R.ball.scale.setScalar(1);
        R.ball.visible = true;
        /* A gravity hole: its bands, then the fold on everything there is to
           fold, before the programs are warmed so they compile with it. On a
           gravity hole nothing in the hole casts a shadow — the sun's shadow
           pass draws the net unfolded, and the shadow of a net lying flat on
           the ground under a box is a lie. The ball still casts one. */
        if (R.fold.on) {
            addHinges(g, hole, theme);
            sliceForFold(g);
            patchFold(R.scene);
            // Merged meshes (every rail on the hole in one) span the folds,
            // so the rule is the whole hole, not a mesh at a time.
            g.traverse(function (o) { if (o.isMesh) o.castShadow = false; });
        }
        // Compute world matrices once, then freeze every static hole mesh and
        // group (`matrixAutoUpdate = false`) so three.js skips per-frame matrix
        // composition on static pads, rails, trees, rocks and decor while still
        // updating every animated subtree (movers, flag, swaying foliage, etc.).
        R.scene.updateMatrixWorld(true);
        freezeStaticHole(g, lifeGroup, worldsGroup, weatherGroup);
        DW.updateLOD(hole.tee || { x: 0, z: 0 }, true, true);
        if (!deferWarm) warmPrograms();
        R.waterEnvDirty = true;
    }

    function freezeStaticHole(g, lifeGroup, worldsGroup, weatherGroup) {
        var dyn = new Set(), i, j, k;
        if (R.pin) dyn.add(R.pin);
        if (R.skyMesh) dyn.add(R.skyMesh);  // follows the eye, including the high estate orbit
        if (R.sun) { dyn.add(R.sun); if (R.sun.target) dyn.add(R.sun.target); }
        if (lifeGroup) dyn.add(lifeGroup);
        if (worldsGroup) dyn.add(worldsGroup);
        if (weatherGroup) dyn.add(weatherGroup);
        for (i = 0; i < (R.movers || []).length; i++) {
            if (R.movers[i].mesh) dyn.add(R.movers[i].mesh);
            if (R.movers[i].rotor) dyn.add(R.movers[i].rotor);
        }
        // Unbatched shells stay live; batched estate shell chunks stay frozen
        // and swayShells updates matrices only for the nearby chunks that sway.
        for (i = 0; i < (R.shells || []).length; i++) if (R.shells[i].mesh && !R.shells[i].batched) dyn.add(R.shells[i].mesh);
        for (i = 0; i < (R.canopies || []).length; i++) if (R.canopies[i].g) dyn.add(R.canopies[i].g);
        for (i = 0; i < (R.bobbers || []).length; i++) if (R.bobbers[i].g) dyn.add(R.bobbers[i].g);
        for (i = 0; i < (R.rotors || []).length; i++) if (R.rotors[i].g) dyn.add(R.rotors[i].g);
        for (i = 0; i < (R.bgFlags || []).length; i++) if (R.bgFlags[i].m) dyn.add(R.bgFlags[i].m);
        for (i = 0; i < (R.swings || []).length; i++) if (R.swings[i].g) dyn.add(R.swings[i].g);
        for (i = 0; i < (R.turntables || []).length; i++) if (R.turntables[i].pivot) dyn.add(R.turntables[i].pivot);
        for (i = 0; i < (R.springs || []).length; i++) {
            if (R.springs[i].g) dyn.add(R.springs[i].g);
            if (R.springs[i].wave) dyn.add(R.springs[i].wave);
        }
        for (i = 0; i < (R.rollovers || []).length; i++) if (R.rollovers[i].g) dyn.add(R.rollovers[i].g);
        for (i = 0; i < (R.mouths || []).length; i++) if (R.mouths[i].portal) dyn.add(R.mouths[i].portal);
        for (i = 0; i < (R.belts || []).length; i++) {
            var lanes = R.belts[i].lanes || [];
            for (j = 0; j < lanes.length; j++) {
                var ms = lanes[j].meshes || [];
                for (k = 0; k < ms.length; k++) dyn.add(ms[k]);
            }
        }
        function walk(node) {
            if (!node || dyn.has(node)) return;
            node.matrixAutoUpdate = false;
            var ch = node.children;
            for (var c = 0; c < ch.length; c++) walk(ch[c]);
        }
        walk(g);
    }

    /* Every shader the hole will need, compiled now.

       three.js compiles a material's program the first time it draws
       something wearing it, on the frame that needs it, and the page waits
       while the driver does it. Left to that, a hole was compiled a piece at
       a time while it was played: what the flyover showed on its first
       frame, then the bag, the club at the ball and the aim on the frame the
       sweep landed, then the spray off the first bounce, the ring round the
       cup, the sparks — each a stall at exactly the moment something was
       happening. A hole is built behind the loading screen or the wipe
       between two holes, where nobody is watching the frame rate, so the lot
       is compiled here instead: everything in the scene, shown or not.

       It only works because the list of lights no longer changes (bag.js
       `lightRig`, `passLights` above): a material's program is compiled for
       a count of lights, and this compiles for the one count there is. */
    function warmPrograms(progress) {
        if (!R.renderer || !R.renderer.compile || !R.scene || !R.camera) return;
        claimGL('golf', R.renderer);
        var t0 = performance.now();
        function finish() {
            keepPrograms();
            R.warmMs = performance.now() - t0;
        }
        try {
            R.scene.updateMatrixWorld();
            var batch = compileTogether(progress);
            if (!batch) R.renderer.compile(R.scene, R.camera);
            if (batch && batch.then) return batch.then(finish, finish);
            finish();
        } catch (e) { /* the first frame compiles whatever this did not */ }
    }

    /* …all at once, rather than one after another.

       three.js r128 asks the driver for a program's list of uniforms the
       moment it has asked for the program to be linked, and that question
       cannot be answered until the link is done — so each program was
       compiled start to finish before the next one was even handed over.
       Where the driver keeps its own copy of what it compiled last time that
       is quick, and a reload is a second and a half. On a first visit it is
       not: Chrome on Windows turns every shader into Direct3D's, and the
       first hole's sixty-odd programs took 36 to 53 seconds on an RTX 3070 Ti
       before the page came up at all (the owner: "the load is very slow on
       desktop").

       KHR_parallel_shader_compile says the driver compiles on threads of its
       own and only makes you wait when you ask about one. So pass one hands
       it every program with nothing asked back: no error check, and the
       uniform count answered as nought, so three.js files an empty list.
       Then each new program is given a list that is looked up for real the
       first time it is wanted, the link status is asked of each (which is
       the wait — for all of them together), and pass two throws away the
       empty lists the materials took: dispose() drops a material's hold on
       its program and compile() takes it back, finding the very program pass
       one made. Every program is lent one extra user while that happens so
       none is deleted in between. Without the extension this is not tried
       and the hole compiles one program at a time as it always did.

       Some programs are not waited for at all. The ball's own (every ball in
       the shop, in one shader) was ten seconds on its own on that machine,
       and the club finishes' 2.6 apiece, and parallel or not the page waits
       for the slowest. So a material its maker flags `userData.late` (the
       ball, bag.js's finishes) is taken off its meshes before anything is
       compiled and a plain twin put on instead — the ball's dimpled coat, a
       club's own material without the pattern. Pass one hands the real one
       over on a stand-in mesh that is never drawn, and stepLate puts it back
       on the frame the driver says it is done (the owner: "can you have them
       load later?"). */
    var ACTIVE_UNIFORMS = 0x8B86, COMPLETION_STATUS = 0x91B1;
    var lateReg = [], lateWorn = [], latePending = null, stubbing = false, fxWarmed = false;
    function parallelExt() {
        if (R.parallelExt === undefined) {
            R.parallelExt = !!(R.renderer && R.renderer.info.programs &&
                R.renderer.getContext().getExtension('KHR_parallel_shader_compile'));
        }
        return R.parallelExt;
    }
    /* Two-pass batched compile does not require KHR_parallel_shader_compile:
       even on Firefox (which does not expose the extension), submitting every
       compileShader + linkProgram in pass one without querying LINK_STATUS or
       ACTIVE_UNIFORMS lets ANGLE's worker threads compile all programs in
       parallel before pass two waits for them. Only `late` polling uses
       COMPLETION_STATUS and needs the extension. */
    function parallelCompile() {
        if (R.parallel === undefined) {
            R.parallel = !!(R.renderer && R.renderer.info && R.renderer.info.programs);
        }
        return R.parallel;
    }
    // One per late material: its twin, and a shape to compile it on. The
    // twin is not kept in userData, which clone() copies through JSON.
    function lateEntry(m) {
        for (var i = 0; i < lateReg.length; i++) if (lateReg[i].m === m) return lateReg[i];
        var ballCoat = R.ballMats && m === R.ballMats.phong;
        var twin = ballCoat ? R.ballMats.plain : m.clone();
        if (!ballCoat) twin.userData = {};
        var e = { m: m, twin: twin, geo: null, issued: false };
        lateReg.push(e);
        return e;
    }
    function compileTogether(progress) {
        var r = R.renderer, gl = r.getContext();
        if (!parallelCompile()) return false;
        var useLate = parallelExt();
        if (useLate) {
            R.scene.traverse(function (o) {
                var m = o.material;
                if (!o.isMesh || !m || Array.isArray(m) || !m.userData.late) return;
                var e = lateEntry(m);
                e.geo = e.geo || o.geometry;
                o.material = e.twin;
                lateWorn.push({ mesh: o, e: e });
            });
            // The ball may be wearing glass: its own coat is still to come.
            if (R.ballMats && R.ballMats.phong.userData.late) {
                var be = lateEntry(R.ballMats.phong);
                be.geo = be.geo || R.ball.geometry;
            }
        }
        var warmFx = !fxWarmed && R.fx && G3.postfx && G3.postfx.compile;
        var before = r.info.programs.slice(), mid = null, fresh = [], late = [], stands = [], held, seen = [], i;
        var realParam = gl.getProgramParameter, check = r.debug.checkShaderErrors;
        gl.getProgramParameter = function (prog, name) {
            return name === ACTIVE_UNIFORMS ? 0 : realParam.call(gl, prog, name);
        };
        r.debug.checkShaderErrors = false;
        stubbing = true;
        try {
            r.compile(R.scene, R.camera);
            if (warmFx) G3.postfx.compile(false);
            if (useLate) {
                lateReg.forEach(function (e) {
                    if (e.issued || !e.geo) return;
                    var s = new THREE.Mesh(e.geo, e.m);
                    s.visible = false;
                    e.issued = true;
                    stands.push(s);
                    R.scene.add(s);
                });
                if (stands.length) {
                    mid = r.info.programs.slice();
                    r.compile(R.scene, R.camera);
                }
            }
        } finally {
            stands.forEach(function (s) { R.scene.remove(s); });
            stubbing = false;
            gl.getProgramParameter = realParam;
            r.debug.checkShaderErrors = check;
        }

        for (i = 0; i < r.info.programs.length; i++) {
            var p = r.info.programs[i];
            if (before.indexOf(p) < 0) fresh.push(p);
            if (mid && mid.indexOf(p) < 0) late.push(p);
        }
        if (stands.length) {
            // Kept for good: nothing else holds them until their meshes do.
            late.forEach(function (p) { p.usedTimes++; p.kept = true; });
            latePending = (latePending || []).concat(late);
        }
        /* Pass two runs even when pass one made no new program. Every
           material pass one met was filed an empty uniform list, new
           program or kept one, and only pass two's dispose-and-compile
           gives it a real one. A hole made entirely of kept programs (the
           third hole of a course, often) used to return here, and was
           drawn with no colour, map or alpha of its own: each material
           took whatever the last one on its program left behind, and the
           ground went black and the leaf cards white squares (the owner,
           v1.339.1, on desktop Chrome, which has the extension). */
        var pending = [];
        if (fresh.length) {
            var Uniforms = fresh[0].getUniforms().constructor, none = fresh[0].getUniforms();
            fresh.forEach(function (p) {
                var list = null;
                /* Looked up for real the first time it is wanted — but not while
                   the count is still being answered as nought, or a late program
                   that a later hole's pass one meets would keep an empty list. */
                p.getUniforms = function () {
                    return stubbing ? none : list || (list = new Uniforms(gl, p.program));
                };
                if (late.indexOf(p) >= 0) return;
                if (progress) pending.push(p);
                else linkCheck(gl, p);
            });
        }

        function passTwo() {
            claimGL('golf', r);
            held = r.info.programs.slice();
            held.forEach(function (p) { p.usedTimes++; });
            R.scene.traverse(function (o) {
                var m = o.material, k;
                if (!m) return;
                m = Array.isArray(m) ? m : [m];
                for (k = 0; k < m.length; k++) {
                    if (seen.indexOf(m[k]) < 0) { seen.push(m[k]); m[k].dispose(); }
                }
            });
            r.compile(R.scene, R.camera);
            if (warmFx) { G3.postfx.compile(true); fxWarmed = true; }
            held.forEach(function (p) { p.usedTimes--; });
        }
        if (pending.length) return waitForLinks(gl, pending, progress).then(passTwo);
        passTwo();
        return true;
    }

    /* Only the opening hole yields between passes. The GL hooks have
       already been restored and the game loop hasn't started. With KHR,
       poll without blocking. Otherwise check links in short batches (one
       driver call can still run long). A driver stuck reporting "pending"
       falls back to those same link checks. Never wait for cosmetic coats. */
    function waitForLinks(gl, pending, progress) {
        var total = pending.length, until = performance.now() + 15000;
        var polling = parallelExt();
        return new Promise(function (resolve) {
            function check() {
                var start = performance.now();
                if (start >= until || gl.isContextLost()) polling = false;
                var before = pending.length;
                for (var i = pending.length - 1; i >= 0; i--) {
                    var p = pending[i];
                    if (polling && !gl.getProgramParameter(p.program, COMPLETION_STATUS)) continue;
                    linkCheck(gl, p);
                    pending.splice(i, 1);
                    if (performance.now() - start >= 8) break;
                }
                if (pending.length !== before) progress(total - pending.length, total);
                if (pending.length) requestAnimationFrame(check);
                else resolve();
            }
            progress(0, total);
            requestAnimationFrame(check);
        });
    }

    // What three.js would have said, had it been let ask.
    function linkCheck(gl, p) {
        if (gl.getProgramParameter(p.program, gl.LINK_STATUS)) return true;
        console.error('THREE.WebGLProgram: shader error: ', p.name,
            gl.getProgramInfoLog(p.program), gl.getShaderInfoLog(p.vertexShader),
            gl.getShaderInfoLog(p.fragmentShader));
        return false;
    }

    /* The late materials back on their meshes, on the frame they are all
       ready: asked every sixth frame, which costs nothing — that question is
       the one that never waits. Each took an empty uniform list in pass one,
       so it is disposed of first and finds its program again, filled in, the
       next time it is drawn. A program that failed leaves the twins on. */
    function stepLate() {
        var gl, i, done;
        if (!latePending || R.frameNo % 6) return;
        gl = R.renderer.getContext();
        for (i = 0; i < latePending.length; i++) {
            if (!gl.getProgramParameter(latePending[i].program, COMPLETION_STATUS)) return;
        }
        done = latePending;
        latePending = null;
        for (i = 0; i < done.length; i++) if (!linkCheck(gl, done[i])) return;
        lateReg.forEach(function (e) {
            if (!e.issued) return;
            e.m.userData.late = false;
            e.m.dispose();
        });
        lateWorn.forEach(function (w) {
            if (w.e.issued && w.mesh.material === w.e.twin) w.mesh.material = w.e.m;
        });
        lateWorn = lateWorn.filter(function (w) { return !w.e.issued; });
        lateReg = lateReg.filter(function (e) { return !e.issued; });
        if (R.ball && R.ballMats) applyBallStyleTo(R.ball, R.ballMats, R.ballStyleId, R.ballTintHex);
    }

    /* …and kept, so the next hole does not compile them again.

       three.js counts the materials using a program and deletes it when the
       last one is disposed of — which is every time a hole is taken down,
       since a hole's materials are its own. The next hole then makes
       materials that want the very same programs (a rail is a rail: the
       colour is a uniform, not a different shader) and has them compiled
       afresh, twenty-odd of them behind every wipe between two holes. So
       each program is given one user that never lets go. A program is only
       ever reused by a material that asks for exactly its source and
       settings, so a kept one cannot be the wrong one; and there are only so
       many kinds of surface in the game, but the number kept is capped all
       the same, past which a program lives and dies with its materials as
       before. */
    var KEEP_PROGRAMS = 260, keptProgLen = 0;
    function keepPrograms() {
        var list = R.renderer.info.programs || [], i, n = 0;
        for (i = 0; i < list.length; i++) if (list[i].kept) n++;
        for (i = 0; i < list.length && n < KEEP_PROGRAMS; i++) {
            if (list[i].kept || list[i].usedTimes === undefined) continue;
            list[i].kept = true;
            list[i].usedTimes++;
            n++;
        }
        keptProgLen = list.length;
    }

    /* ── the live world behind a tour hole ──────────────────────────────

       A hole that names a `place` is played inside a world from Portals,
       drawn by that project's own engine into a canvas of its own
       (backdrop.mjs has how). Here it is only a picture: the canvas becomes
       the scene's background, the hole's own sky and country are put away
       (R.outer), and the fog is pushed out past the hole so the far end of a
       green does not fade to a sky that is no longer there.

       All of it is conditional on the world actually being drawn this frame.
       While it is building, on a machine that cannot run it, or with live
       worlds switched off, `stepPlace` does nothing and the hole stands in
       its theme's own sky with worlds.js's simple set piece — a complete
       hole either way. */
    /* Live worlds are on at the start of every visit, on every device, and
       nothing carries an "off" over to the next one (the owner, v1.155.0,
       v1.167.1 and v1.186.1: "should always be on as default … each start it
       refreshes to on"). The switch in Settings and the frame-rate net in
       stepPlace turn them off for this visit alone (R.liveSession); the next
       page load is on again.

       Two things used to start a visit with them off, and both are gone:
       a stored '0' under 'golf3d.live', which the switch wrote and which a
       safety net once wrote too; and a mark backdrop.mjs leaves while a world
       builds, read at the next load as "the build killed the page" — but on
       a phone a tab closed while a world was loading leaves exactly that
       mark, so an ordinary visit turned the next one's worlds off. Both keys
       are cleared here so no old value lingers. */
    try { localStorage.removeItem('golf3d.live'); localStorage.removeItem('golf3d.worldBuilding'); } catch (e) { /* ignore */ }
    function liveWanted() {
        if (R.liveOverride !== undefined) return R.liveOverride;
        return R.liveSession !== false;
    }
    function setLive(on) {
        R.liveOverride = undefined;
        R.liveSession = on ? undefined : false;   // this visit only
        if (R.hole) setPlace(R.hole);
        return liveWanted();
    }

    function setPlace(hole) {
        R.hole = hole;
        var place = hole && hole.place && liveWanted() ? hole.place : null;
        R.place = place;
        if (place) {
            var yaw = Math.atan2(hole.cup.x - hole.tee.x, hole.cup.z - hole.tee.z);
            R.placeSeat = { x: hole.tee.x - Math.sin(yaw) * 9, y: (hole.tee.y || 0) + 4.2, h: 4.2,
                z: hole.tee.z - Math.cos(yaw) * 9, yaw: yaw,
                // the middle of the hole, for seating it on the world's ground
                cx: (hole.tee.x + hole.cup.x) / 2, cz: (hole.tee.z + hole.cup.z) / 2 };
        }
        if (place) {
            /* The hole's own ground plan, which the world never covers:
               each pad's box and a margin, up to eight of them. A hole of
               more pads than that, or one whose ground is the world's own
               (a `ghost` pad, hidden when the world is live — the ball rolls
               on rough that is only there as the world's picture), keeps
               its whole bounding box instead. */
            var boxes = [], all = [Infinity, Infinity, -Infinity, -Infinity], ghost = false, maxPadY = 0;
            var ghostHole = (hole.pads || []).some(function (p) { return p.ghost; });
            (hole.pads || []).forEach(function (p) {
                if (p.ghost) ghost = true;
                var py = (p.y || 0) + Math.max(0, (p.sx || 0) * (p.w || 0)) + Math.max(0, (p.sz || 0) * (p.d || 0));
                if (!p.ghost && py > maxPadY) maxPadY = py;
                // A pad is written from its corner; a round inlay from its middle.
                var m = 1.2, bx = p.w === undefined
                    ? [p.x - p.r - m, p.z - p.r - m, p.x + p.r + m, p.z + p.r + m]
                    : [p.x - m, p.z - m, p.x + p.w + m, p.z + p.d + m];
                all = [Math.min(all[0], bx[0]), Math.min(all[1], bx[1]), Math.max(all[2], bx[2]), Math.max(all[3], bx[3])];
                if (!p.ghost) boxes.push(bx);
            });
            R.placeKeep = boxes.length > 8 ? [all] : boxes;
            R.placeSoftY = ghostHole ? -1e9 : maxPadY + 1.5;
            /* Round the whole of a hole the world is set back a little
               (0.7 of a unit along the eye's line). A placed hole stands on
               the world's ground and a sculpted one's rough *is* that
               ground, seen as the world's picture over a baked copy that is
               smoother than the original; either way a wrinkle of ice or
               turf a hand high must not cut a rail or bury a ball. A tree,
               a stall or a pillar is far more than that in front, and still
               is. */
            R.placeSoft = [all[0] - 2.5, all[1] - 2.5, all[2] + 2.5, all[3] + 2.5];
            /* A sculpted hole hands the world two things (backdrop.mjs →
               sculpt): the ground it was baked to, so the world's own
               terrain is pressed to exactly that shape — a levelled tee is
               level in the world's picture too; and the strips laid on it,
               which the world clears of trees and stones, because the ball
               would roll through them. Nothing is painted on the world any
               more (v1.183.0): the plate's decals are left switched off, and
               the strips are only where the clearing is. */
            R.placeDecals = null;
            place.grid = null; place.clear = [];
            var gp = (hole.pads || []).filter(function (p) { return p.ghost && p.field && p.field[0] && p.field[0].grid; })[0];
            /* …except on a hole that asks for it (`hole.paint`, the forge's
               maps from batch 4: "these realistic maps must have some
               fairway and green to become good"). There the tee and the
               strips are painted the world's own grass, mown, and the green
               a lighter disc, into the world's picture: a change of colour
               in its ground, never a sheet on it. What came and went on a
               phone before v1.183.0 was the veils, rebuilt under a live
               world and not put away; they are put away every frame now. */
            /* The colour is the world's own (batch 5): each decal carries
               only what it is — [green?, 0, 0] — and the plate lifts and
               calms the world's pixel there, leaning it a little towards
               turf. Batch 4 laid turf's own #4c8f3a and #6fbd4c over every
               world at nine tenths, and six of the nine maps rated came back
               `ugly`: "Fairways color is way off and inorganic" (glowwood),
               "Fairway color is off" (the House of Four Seasons). A road
               (the fairway band, forge.js → `fairway`) is sent as its
               centreline and a negative corner, its half width. */
            var rects = [];
            if (gp) {
                (hole.pads || []).forEach(function (p) {
                    if (p.ghost || !p.inlay || p.w === undefined) return;
                    /* A road is cleared along its own band, not its box
                       (batch 6: a dogleg's slanted leg has a box twice its
                       width, and the trees cleared from it all stood where
                       the hole still has them hard or out — backdrop.mjs →
                       sculpt reads a 'cap' entry as a capsule). */
                    if (p.lane && p.lane.segs.every(function (g) { return !g.R; })) place.clear.push([p.lane.x0, p.lane.z0, p.lane.x1, p.lane.z1, 'cap', p.lane.hw + 0.8]);
                    else place.clear.push([p.x - 0.8, p.z - 0.8, p.x + p.w + 0.8, p.z + p.d + 0.8]);
                    if (!hole.paint) return;
                    /* Only the green is painted (batch 7's third copy,
                       v1.356.0). The fairway band and the tee came back
                       wrong on every world they were laid on — "Fairway
                       colors off" (the Falls), "fairway and green coloring a
                       bit off" (the Bamboo Sea), "some fuzzy shader of some
                       transparent thing still left" (the moor) — and the
                       owner's word on two released keeps was that they were
                       not wanted at all: "the fairways dont need to be
                       painted. Everything can be a fairway here" (the Tree
                       City), "the fairway paint is bad … so not to ruin the
                       look of the world" (the Glowwood). So the world's own
                       ground is the fairway, all of it (forge.mjs `rough`
                       off), and the one mark on it is the target. */
                    if (p.lane || p.kind !== 'green') return;
                    var e = 0.3;
                    rects.push([p.x - e, p.z - e, p.x + p.w + e, p.z + p.d + e, [1, 0, 0], p.w / 2 + e]);
                });
                place.grid = gp.field[0].grid;
                if (rects.length) R.placeDecals = { grid: place.grid, rects: rects.slice(0, 6), dirty: true };
            }
        }
        R.live = false;
        R.eventFired = false;
        if (G3.backdrop && G3.backdrop.rewind) G3.backdrop.rewind();
        if (R.plate) R.plate.visible = false;
        if (G3.backdrop) G3.backdrop.want(place ? place.world : null);
    }
    // backdrop.mjs is a module and arrives after the first hole is built.
    window.addEventListener('g3-backdrop', function () {
        if (G3.backdrop && G3.backdrop.setQuality) G3.backdrop.setQuality(R.quality);
        if (R.quality === 'auto') syncLiveScale();
        if (R.place && G3.backdrop) G3.backdrop.want(R.place.world);
    });

    /* Auto: a ladder the frame rate climbs and descends (CONFIG.QUALITY_AUTO).

       Each rung is a world resolution, a cap on this canvas's pixel ratio,
       the world's bloom and the grass shells. Frame time is read in windows
       of about three quarters of a second (the slowest tenth trimmed, so a
       one-off hitch is not a verdict): under ~44 fps steps down a rung, a
       steady ~57 fps for two windows steps back up. The first version of
       this (v1.169) could only fall from a resolution higher than before to
       a floor of 0.58, judged 90 frames at a time after three and a half
       seconds' wait, and napped five minutes after any drop that did not
       help — so on a phone it mostly sat at its sharpest and slowest. Now:

       - a drop that did not speed the frame up by 7% is undone (the
         bottleneck is not pixels; sharper is free) and drops wait 20 s;
       - a rise that has to be taken back within two windows holds rises
         off for 30 s, doubling to two minutes, so it does not see-saw;
       - a frame far too slow (under ~22 fps) takes two rungs at once;
       - nothing is judged while the next world is building in the
         background, nor for a moment after a rung changes (the resize).

       It runs on every hole, live world or not: the pixel ratio and the
       grass are this canvas's, and on a phone they are most of the cost.
       Named presets pin their rung outright and the governor stands aside. */
    var gov = {
        samples: [],
        lastNow: 0,
        settle: 3,
        lastDrop: null,     // { from, ms } — undone if the next window did not improve
        lastRise: 0,        // windows since the last rise (0 = none pending)
        dropHold: 0,        // performance.now() before which no drop
        riseHold: 0,        // …and no rise
        riseBack: 30000,    // how long a taken-back rise holds rises off
        goodWins: 0,
        badWins: 0,
        ms: 0
    };

    function govReset(settleSecs) {
        gov.samples.length = 0;
        gov.lastNow = 0;
        gov.settle = settleSecs === undefined ? 3 : settleSecs;
        gov.lastDrop = null;
        gov.lastRise = 0;
        gov.goodWins = 0;
        gov.badWins = 0;
    }

    function autoSteps() { return C.QUALITY_AUTO || [{ k: 0.8, maxW: 1440, dpr: 2, bloom: true, shells: DW.SHELL_LAYERS }]; }

    function autoRung() {
        var S = autoSteps();
        return S[Math.max(0, Math.min(S.length - 1, R.autoStep || 0))];
    }

    // Puts the current rung (or the named preset) into effect.
    function syncLiveScale() {
        R.liveCoarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
        var T = C.QUALITY_TIERS && C.QUALITY_TIERS[R.quality];
        if (T && R.quality !== 'auto') {
            R.liveK = R.liveKMax = T.liveK;
            R.liveMaxW = T.liveMaxW || 1600;
            if (G3.postfx && G3.postfx.setSSAO) G3.postfx.setSSAO(T.ssao || 0);
            return;
        }
        if (R.autoStep === undefined) R.autoStep = R.liveCoarse ? 1 : 0;
        var s = autoRung();
        R.liveK = R.liveKMax = s.k;
        // A phone's world is narrower than a desktop's at the same rung.
        R.liveMaxW = Math.round(s.maxW * (R.liveCoarse ? 0.85 : 1));
        if (G3.backdrop && G3.backdrop.setAutoBloom) G3.backdrop.setAutoBloom(s.bloom !== false);
        if (G3.postfx && G3.postfx.setSSAO) G3.postfx.setSSAO(s.ssao || 0);
    }

    function setAutoStep(n) {
        var S = autoSteps();
        n = Math.max(0, Math.min(S.length - 1, n));
        if (n === R.autoStep) return false;
        var dprWas = DW.dprFor();
        R.autoStep = n;
        syncLiveScale();
        syncShellLayers();
        if (R.camera) DW.updateLOD(R.camera.position, true);
        syncShadow();
        if (R.ready && DW.dprFor() !== dprWas) resize();
        gov.samples.length = 0;
        gov.settle = Math.max(gov.settle, 0.8);
        return true;
    }

    function setQuality(q) {
        if (!C.QUALITY_TIERS || !C.QUALITY_TIERS[q]) q = 'auto';
        R.quality = q;
        gov.dropHold = gov.riseHold = 0;
        gov.riseBack = 30000;
        R.liveK = undefined;
        R.autoStep = undefined;
        syncLiveScale();
        govReset(2.0);
        if (G3.postfx && G3.postfx.setQuality) G3.postfx.setQuality(q);
        if (G3.backdrop && G3.backdrop.setQuality) G3.backdrop.setQuality(q);
        syncLiveScale();
        syncShellLayers();
        if (R.camera) DW.updateLOD(R.camera.position, true);
        syncShadow();
        if (R.ready) resize();
        return R.quality;
    }

    var GOV_DOWN_MS = 22.5, GOV_PANIC_MS = 45, GOV_UP_MS = 17.6, GOV_WIN_S = 0.75;

    function setFpsCap(cap) {
        var n = +cap || 0;
        R.fpsCap = n > 0 ? n : 0;
        gov.samples.length = 0;
        gov.settle = Math.max(gov.settle, 0.5);
        return R.fpsCap;
    }

    /* `at` is a test's own clock (govFeed, below); while a test holds the
       governor, the real frames leave it alone. */
    function stepGovernor(B, live, at) {
        if (at === undefined && R.govTest) return false;
        var now = at !== undefined ? at : performance.now();
        var rawDt = gov.lastNow ? (now - gov.lastNow) / 1000 : 0;
        gov.lastNow = now;
        if (R.quality !== 'auto' || (live && R.liveOverride)) return false;
        // Never judge steady-state frame rate while a next world is compiling
        // in the background, or during the intro flyover (which intentionally
        // runs max LOD for a clean hole preview and accepts lower FPS).
        if ((B && B.building) || R.fly) {
            gov.samples.length = 0;
            gov.settle = Math.max(gov.settle, 1);
            return false;
        }
        // A tab coming back is not a frame. A long frame is counted, capped
        // (a lone hitch is trimmed off the window below), so a machine that
        // only manages a few frames a second is still judged and let down.
        if (rawDt <= 0 || rawDt > 1) return false;
        if (gov.settle > 0) { gov.settle -= Math.min(rawDt, 0.1); return false; }
        gov.samples.push(Math.min(rawDt, 0.25) * 1000);
        var span = 0, i;
        for (i = 0; i < gov.samples.length; i++) span += gov.samples[i];
        if (span < GOV_WIN_S * 1000 || gov.samples.length < 6) return false;
        var sorted = gov.samples.slice().sort(function (a, b) { return a - b; });
        gov.samples.length = 0;
        var keep = Math.max(1, Math.floor(sorted.length * 0.9)), sum = 0;
        for (i = 0; i < keep; i++) sum += sorted[i];
        var ms = gov.ms = sum / keep;
        var top = autoSteps().length - 1;
        // When the player intentionally caps below 60 fps (e.g. 30 fps), scale
        // the governor's target budget so it doesn't mistake the cap for lag.
        var cap = R.fpsCap > 0 && R.fpsCap < 60 ? R.fpsCap : 0;
        var budget = cap ? 1000 / cap : 0;
        var downMs = cap ? Math.max(GOV_DOWN_MS, budget * 1.35) : GOV_DOWN_MS;
        var upMs = cap ? Math.max(GOV_UP_MS, budget * 1.06) : GOV_UP_MS;
        var panicMs = cap ? Math.max(GOV_PANIC_MS, budget * 2.2) : GOV_PANIC_MS;

        // Did the last drop help? If not, pixels are not what is slow: undo it.
        if (gov.lastDrop) {
            var prev = gov.lastDrop;
            gov.lastDrop = null;
            if (ms >= prev.ms * 0.93) {
                setAutoStep(prev.from);
                gov.dropHold = now + 20000;
                return false;
            }
        }
        // A rise that is too much shows up in the next two windows.
        if (gov.lastRise) {
            if (ms > downMs) {
                gov.lastRise = 0;
                setAutoStep(R.autoStep + 1);
                gov.riseHold = now + gov.riseBack;
                gov.riseBack = Math.min(120000, gov.riseBack * 2);
                gov.goodWins = 0;
                return false;
            }
            if (++gov.lastRise > 2) gov.lastRise = 0;
        }

        if (ms > downMs) {
            gov.goodWins = 0;
            if (R.autoStep < top && now >= gov.dropHold) {
                var from = R.autoStep;
                setAutoStep(R.autoStep + (ms > panicMs ? 2 : 1));
                gov.lastDrop = { from: from, ms: ms };
                gov.badWins = 0;
            } else if (live && ms > 83 && R.autoStep >= top) {
                gov.badWins++;
            }
        } else {
            gov.badWins = 0;
            if (ms < upMs && R.autoStep > 0 && now >= gov.riseHold) {
                if (++gov.goodWins >= 2) {
                    gov.goodWins = 0;
                    setAutoStep(R.autoStep - 1);
                    gov.lastRise = 1;
                }
            } else {
                gov.goodWins = 0;
            }
        }
        if (live && gov.badWins >= 3 && R.liveOverride === undefined) {
            gov.badWins = 0;
            // This visit only — see liveWanted.
            R.liveSession = false;
            setPlace(R.hole);
            window.dispatchEvent(new CustomEvent('g3-live-off', { detail: 'slow' }));
            return true;
        }
        return false;
    }

    // Synthetic frames for shader-tests.html: `n` frames of `ms` each.
    function govFeed(n, ms, live) {
        if (!R.govTest) { R.govTest = true; govReset(0); gov.lastNow = 1000; gov.dropHold = gov.riseHold = 0; }
        var t = gov.lastNow;
        for (var i = 0; i < n; i++) { t += ms; stepGovernor(null, !!live, t); }
        return R.autoStep;
    }
    function govRelease() { R.govTest = false; govReset(1); gov.dropHold = gov.riseHold = 0; gov.riseBack = 30000; }

    function stepPlace(dt, world) {
        var B = G3.backdrop, live = false;
        /* Something in the world that happens because of the golf: a place
           may name an `event`, and it is set going the first time the ball
           is that far from the tee towards the flag (half way, unless it
           says), or passes through its `gate` — a spot on the hole,
           [x, z, r] — or drops. The Marble Run's is the dominoes beside it
           going over in a wave, set off as the ball lands on the tray (the
           owner: "Domino's should fall when you land on the green"; a merge
           once put the first turn's gate back, v1.386.1). backdrop.mjs
           plays it; a new hole rewinds it. */
        if (R.place && R.place.event && B && B.play && world && world.ball && !R.eventFired) {
            var h = world.hole, tx = h.cup.x - h.tee.x, tz = h.cup.z - h.tee.z;
            var along = ((world.ball.x - h.tee.x) * tx + (world.ball.z - h.tee.z) * tz) / Math.max(1e-6, tx * tx + tz * tz);
            var eg = R.place.event.gate, hit;
            if (eg) hit = (world.ball.x - eg[0]) * (world.ball.x - eg[0]) + (world.ball.z - eg[1]) * (world.ball.z - eg[1]) < eg[2] * eg[2];
            else if (R.place.event.sink) hit = false;   // the drop alone sets it going
            else hit = along >= (R.place.event.at === undefined ? 0.5 : R.place.event.at);
            if (world.sunk || hit) {
                R.eventFired = true;
                B.play();
                if (R.live && R.place.event.say) window.dispatchEvent(new CustomEvent('g3-world-event', { detail: R.place.event.say }));
            }
        }
        if (R.place && B) {
            var cv = R.renderer.domElement;
            if (R.liveK === undefined) syncLiveScale();
            var k = Math.min(R.liveK, (R.liveMaxW || 1600) / Math.max(1, cv.width));
            R.camera.updateMatrixWorld();
            /* How far ahead of the camera the ball is, along the view: the
               world is drawn from just over half of that, so a bookcase, a
               pillar or a stair that stands between the camera and the ball
               is cut away rather than drawn across the shot (the owner's
               phone, the Orrery: a ball at the table's edge put the seat
               behind the library's card catalogue and showed only that). */
            var clear = 0;
            if (world && world.ball) {
                var cm = R.camera.matrixWorld.elements;
                clear = -((world.ball.x - cm[12]) * cm[8] + (world.ball.y - cm[13]) * cm[9] + (world.ball.z - cm[14]) * cm[10]) * 0.55;
                /* Except on the world's own line in the intro: Portals keeps
                   that clear of its things already, and cutting away half the
                   view to the ball out there would cut away the world the
                   sweep is there to show. It comes back over the landing. */
                if (R.fly && R.fly.plan.line) {
                    var fp = Math.min(1, R.fly.t / R.fly.plan.dur);
                    var fk = Math.max(0, Math.min(1, (fp - 0.7) / 0.3));
                    clear *= fk * fk;
                }
            }
            /* A riding hole (Endless) is not cut, or hardly. Its lane is on
               the world's own flight, which Portals keeps clear, but the
               world goes by under and round it: a cut that moved with the
               ball sliced the sea, the snow and the street under the lane
               into a flat edge with nothing behind it, and showed and hid
               the world's things as the camera followed the ball (the
               owner: "the occlusion sometimes is weird"). So the cut is a
               fifth of the way to the ball, which nothing under the lane
               is ever inside, and the rest of the way to the half is the
               plate's (`pushNear`): painted, but behind the hole, so a
               lamp or a branch that comes between is seen without hiding
               the shot. */
            /* A sculpted hole (the World Turtle's) is the same: its ground
               is the world's own, so a cut half way to the ball sliced the
               fairway between the camera and the ball into a flat edge
               with the sea and the waterfall under it showing (the owner's
               phone, Across the Shell: "clipping issues"). Same answer. */
            var push = 0;
            if (R.place.drift || R.place.grid) { push = clear; clear *= 0.36; }
            // A camera held under the sea's ceiling (updateCamera) looks past
            // what is near it: half the way to what it looks at is cut.
            if (R.ceilCut > 0) clear = Math.max(clear, R.ceilCut * 0.5);
            live = B.frame(dt, R.camera, R.place, R.placeSeat,
                Math.max(2, Math.round(cv.width * k)), Math.max(2, Math.round(cv.height * k)), clear);
        }
        if (stepGovernor(B, live)) return;
        if (live && B.shared && !B.glColor) live = false;
        if (live) {
            if (!R.plate) addWorldPlate(B);
            var u = R.plate.material.uniforms, I = B.info, P = R.camera.projectionMatrix.elements;
            if (B.shared) {
                var rProps = R.renderer.properties;
                rProps.get(R.sharedColorTex).__webglTexture = B.glColor;
                u.map.value = R.sharedColorTex;
                if (B.glDepth) {
                    rProps.get(R.sharedDepthTex).__webglTexture = B.glDepth;
                    u.depthMap.value = R.sharedDepthTex;
                    u.hasDepth.value = 1;
                } else {
                    u.depthMap.value = null;
                    u.hasDepth.value = 0;
                }
                u.shared.value = 1;
            } else {
                u.map.value = R.bgTex;
                u.depthMap.value = null;
                u.shared.value = 0;
                u.hasDepth.value = 0;
                var bw = B.canvas.width, bh = B.canvas.height;
                var bgProps = R.renderer.properties.get(R.bgTex);
                if (bgProps && bgProps.__webglTexture && R.bgW === bw && R.bgH === bh) {
                    claimGL('golf', R.renderer);
                    var gl = R.renderer.getContext();
                    R.renderer.state.activeTexture(gl.TEXTURE0);
                    R.renderer.state.bindTexture(gl.TEXTURE_2D, bgProps.__webglTexture);
                    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
                    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
                    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, B.canvas);
                } else {
                    R.bgW = bw; R.bgH = bh;
                    R.bgTex.needsUpdate = true;
                }
            }
            u.size.value.set(I.w, I.h);
            u.dSize.value.set(I.dw || I.w, I.dh || I.h);
            u.wNear.value = I.near; u.wFar.value = I.far; u.scale.value = I.scale;
            u.pushNear.value = push;
            u.pA.value = P[10]; u.pB.value = P[14];
            u.invProj.value.copy(R.camera.projectionMatrixInverse);
            u.camWorld.value.copy(R.camera.matrixWorld);
            u.soft.value.set(R.placeSoft[0], R.placeSoft[1], R.placeSoft[2], R.placeSoft[3]);
            u.softY.value = R.placeSoftY !== undefined ? R.placeSoftY : -1e9;
            var D = R.placeDecals;
            u.decalOn.value = D ? 1 : 0;
            if (D && D.dirty) {
                D.dirty = false;
                if (R.gridTex) R.gridTex.dispose();
                var gd = new Float32Array(D.grid.nx * D.grid.nz * 4), gi;
                for (gi = 0; gi < D.grid.nx * D.grid.nz; gi++) gd[gi * 4] = D.grid.h[gi];
                R.gridTex = new THREE.DataTexture(gd, D.grid.nx, D.grid.nz, THREE.RGBAFormat, THREE.FloatType);
                R.gridTex.minFilter = R.gridTex.magFilter = THREE.NearestFilter;
                R.gridTex.needsUpdate = true;
                u.gridTex.value = R.gridTex;
                u.gridBox.value.set(D.grid.x0, D.grid.z0, D.grid.d, 0);
                u.gridN.value.set(D.grid.nx, D.grid.nz);
                for (gi = 0; gi < 6; gi++) {
                    var dr = D.rects[gi] || [0, 0, 0, 0, [0, 0, 0], 1.4];
                    u.decal.value[gi].set(dr[0], dr[1], dr[2], dr[3]);
                    u.decalTint.value[gi].set(dr[4][0], dr[4][1], dr[4][2], dr[5]);
                }
            }
            for (var kq = 0; kq < 8; kq++) {
                var kb = R.placeKeep[kq] || [0, 0, 0, 0];
                u.keep.value[kq].set(kb[0], kb[1], kb[2], kb[3]);
            }
            var gc = R.fx && G3.postfx && G3.postfx.ok ? G3.postfx.state.uComp : null;
            u.gOn.value = gc ? 1 : 0;
            if (gc) {
                u.gExp.value = gc.exposure.value; u.gSat.value = gc.saturation.value; u.gCon.value = gc.contrast.value;
                u.gTint.value.copy(gc.tint.value); u.gLift.value.copy(gc.lift.value);
            }
        }
        /* What the world's picture replaces is put away every frame, not
           only on the frame the world comes on: the hole is rebuilt under a
           live world now and then (a quality step changes the grass), and a
           rebuilt ghost or strip used to come back on top of the world and
           stay there — the sheet the owner saw over the sculpted holes that
           "sometimes shows again". */
        if (R.plate) R.plate.visible = live;
        if (R.outer) R.outer.visible = !live;
        for (var q = 0; q < (R.ghosts || []).length; q++) R.ghosts[q].visible = !live;
        // …and the strips and green laid on it: the world's own ground is the course.
        for (q = 0; q < (R.veils || []).length; q++) R.veils[q].visible = !live;
        // …and with no green drawn, the cup's own (addCup).
        if (R.cupMask) R.cupMask.visible = live && R.veils && R.veils.length > 0;
        if (live === R.live) return;
        R.live = live;
        if (live) govReset(3.5);
        if (live) {
            R.fogKeep = { near: R.fogNear, far: R.fogFar };
            R.fogNear = 400; R.fogFar = 1200;
        } else if (R.fogKeep) {
            R.fogNear = R.fogKeep.near; R.fogFar = R.fogKeep.far;
        }
    }

    /* The world's picture, and how far away each pixel of it is.

       backdrop.mjs hands over one canvas: the world as its camera saw it in
       the top half, and under it the distance to each pixel (16 bits on a
       log scale in red and green). This is one sheet across the whole view,
       drawn before anything else, that paints the picture and writes that
       distance into the depth buffer — in this camera's units, a world unit
       being `scale` of ours. Everything the game then draws is tested
       against it like any other geometry: a pillar of the world between
       the camera and the green is in front of the green.

       With one exception, which is the game. Whatever of the world stands
       inside the hole's own plan (`keep`, each pad's box and a margin) is painted
       but pushed to the far plane: the playing surface is never cut by a
       fold of somebody else's terrain, and a ball is never lost under it. */
    function addWorldPlate(B) {
        // Dummy zero-version textures for shared-WebGL2 mode: r128 never uploads
        // them (`version === 0`), it only binds `__webglTexture` from Portals'
        // already-on-GPU color RT and hardware DepthTexture.
        R.sharedColorTex = new THREE.Texture();
        R.sharedColorTex.version = 0;
        R.sharedDepthTex = new THREE.Texture();
        R.sharedDepthTex.version = 0;
        // Fallback two-canvas texture (used only when WebGL2 sharing is unavailable).
        R.bgTex = new THREE.CanvasTexture(B.canvas);
        R.bgTex.minFilter = R.bgTex.magFilter = THREE.LinearFilter;
        R.bgTex.generateMipmaps = false;
        // Skip UNPACK_FLIP_Y_WEBGL during per-frame canvas upload so Firefox
        // avoids row-by-row vertical inversion in WebGLImageConverter.
        R.bgTex.flipY = false;
        R.bgW = 0; R.bgH = 0;
        var mat = new THREE.ShaderMaterial({
            depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth, fog: false, toneMapped: false,
            uniforms: {
                map: { value: B.shared ? R.sharedColorTex : R.bgTex },
                depthMap: { value: null },
                shared: { value: B.shared ? 1 : 0 },
                hasDepth: { value: 0 },
                size: { value: new THREE.Vector2(2, 2) },
                dSize: { value: new THREE.Vector2(2, 2) },
                wNear: { value: 0.1 }, wFar: { value: 5000 }, scale: { value: 1 },
                pA: { value: -1 }, pB: { value: -0.2 },
                invProj: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() },
                keep: { value: [0, 1, 2, 3, 4, 5, 6, 7].map(function () { return new THREE.Vector4(); }) },
                soft: { value: new THREE.Vector4() }, softY: { value: -1e9 }, pushNear: { value: 0 },
                decalOn: { value: 0 },
                decal: { value: [0, 1, 2, 3, 4, 5].map(function () { return new THREE.Vector4(); }) },
                decalTint: { value: [0, 1, 2, 3, 4, 5].map(function () { return new THREE.Vector4(); }) },
                gridTex: { value: null }, gridBox: { value: new THREE.Vector4(0, 0, 1, 0) }, gridN: { value: new THREE.Vector2(1, 1) },
                gOn: { value: 0 }, gExp: { value: 1 }, gSat: { value: 1 }, gCon: { value: 1 },
                gTint: { value: new THREE.Color(1, 1, 1) }, gLift: { value: new THREE.Color(0, 0, 0) }
            },
            vertexShader: [
                'uniform mat4 invProj;',
                'varying vec2 vUv; varying vec3 vRay;',
                'void main() {',
                '    vUv = uv;',
                '    vec4 v = invProj * vec4(position.xy, 1.0, 1.0);',
                '    v.xyz /= v.w;',
                '    vRay = v.xyz / -v.z;',      // the view ray, one unit deep
                '    gl_Position = vec4(position.xy, 0.0, 1.0);',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform sampler2D map, depthMap; uniform vec2 size, dSize;',
                'uniform float shared, hasDepth;',
                'uniform float wNear, wFar, scale, pA, pB, softY, pushNear;',
                'uniform mat4 camWorld; uniform vec4 keep[8]; uniform vec4 soft;',
                'uniform float gOn, gExp, gSat, gCon; uniform vec3 gTint, gLift;',
                'uniform float decalOn; uniform vec4 decal[6]; uniform vec4 decalTint[6];',
                'uniform sampler2D gridTex; uniform vec4 gridBox; uniform vec2 gridN;',
                'varying vec2 vUv; varying vec3 vRay;',
                // postfx.js's tone curve, backwards.
                'vec3 unaces(vec3 y) {',
                '    vec3 a = 2.43 * y - 2.51, b = 0.59 * y - 0.03, c = 0.14 * y;',
                '    return (-b - sqrt(max(b * b - 4.0 * a * c, 0.0))) / (2.0 * a);',
                '}',
                // One over the distance to one texel of the depth buffer, in
                // this game's units; nothing there is nought.
                'float inv(vec2 t) {',
                '    t = clamp(t, vec2(0.0), dSize - 1.0);',
                '    if (shared > 0.5) {',
                '        if (hasDepth < 0.5) return 0.0;',
                '        float d = texture2D(depthMap, (t + 0.5) / dSize).r;',
                '        return d < 0.999999 ? scale * max(wFar - d * (wFar - wNear), 1e-6) / (wFar * wNear) : 0.0;',
                '    }',
                '    vec3 e = texture2D(map, vec2((t.x + 0.5) / size.x, 1.0 - (t.y + 0.5) / (size.y + dSize.y))).rgb;',
                '    float n = (floor(e.r * 255.0 + 0.5) * 256.0 + floor(e.g * 255.0 + 0.5)) / 65534.0;',
                '    return n < 0.9995 ? scale / (wNear * pow(wFar / wNear, n)) : 0.0;',
                '}',
                'void main() {',
                '    vec2 cuv = shared > 0.5 ? vUv : vec2(vUv.x, (size.y - clamp(vUv.y, 0.75 / size.y, 1.0) * size.y) / (size.y + dSize.y));',
                '    vec3 c = clamp(texture2D(map, cuv).rgb, 0.0, 1.0);',
                '    c = pow(c, vec3(2.2));',
                /* The depth buffer. Four texels round the pixel, each read at
                   its own centre and decoded, then blended as 1/distance
                   (sky is 0): where the world's outline crosses the hole
                   the edge is a line through the texels, not their
                   staircase. */
                '    vec2 dp = vUv * dSize - 0.5, df = fract(dp), dt = floor(dp);',
                '    float i00 = inv(dt), i10 = inv(dt + vec2(1.0, 0.0)), i01 = inv(dt + vec2(0.0, 1.0)), i11 = inv(dt + vec2(1.0, 1.0));',
                '    float minI = min(min(i00, i10), min(i01, i11)), maxI = max(max(i00, i10), max(i01, i11));',
                '    float iz = minI > maxI * 0.8 ? mix(mix(i00, i10, df.x), mix(i01, i11, df.x), df.y) : inv(floor(vUv * dSize));',
                '    float depth = 0.9999995;',
                '    float pa = 0.0, pg = 0.0, stripe = 0.0;',
                '    if (iz > 0.00002) {',
                '        float z = 1.0 / iz;',
                '        vec3 at = (camWorld * vec4(vRay * z, 1.0)).xyz;',
                '        bool ours = false;',
                '        for (int i = 0; i < 8; i++) {',
                '            vec4 k = keep[i];',
                '            if (at.x > k.x && at.x < k.z && at.z > k.y && at.z < k.w) ours = true;',
                '        }',
                // `clear` (c.near in stepPlace/backdrop) drops world geometry between the
                // camera and the ball; on non-sculpted holes, ground scatter just
                // beyond c.near (such as Spore Rain's leaves around the tee) still
                // pokes above the tee pad unless pushed behind the course here.
                // A riding hole pushes further: everything short of half the
                // way to the ball (`pushNear`, set where the cut is).
                // (It once held only while nothing was painted; v1.222.0 paints the
                // forge's maps and keeps the push, as every sculpted hole has had it.)
                '        if (z < max(6.2, pushNear)) ours = true;',
                /* The mown ground of a sculpted hole is not a sheet laid on
                   the world: it is paint on the world's own picture. This
                   pixel of the world is at `at` in the hole's own
                   coordinates; if that is on the hole's ground (within a
                   stride of the baked height there) and inside a tee, the
                   fairway or the green, it is mown: its own colour softened,
                   lifted and leant a little towards turf (below, after the
                   grade is undone), striped the way a mower leaves it, with
                   a soft edge that wanders a little. So a
                   fairway follows every fold of the land exactly, because
                   it is the land. */
                '        if (decalOn > 0.5) {',
                '            vec2 gq = (at.xz - gridBox.xy) / gridBox.z;',
                '            if (gq.x > -0.5 && gq.y > -0.5 && gq.x < gridN.x - 0.5 && gq.y < gridN.y - 0.5) {',
                '                float gh = texture2D(gridTex, (floor(gq + 0.5) + 0.5) / gridN).r;',
                // On the ground and nothing standing on it: the world is pressed to the
                // grid to a few hundredths (forge-sculpt), and at 1.3 the paint climbed
                // a sauropod's legs and the foot of every trunk.
                '                if (abs(at.y - gh) < 0.3) {',
                /* Edges that wander the way mown grass does: two slow waves,
                   a tenth of a unit or so — and cut clean (batch 7, the
                   Tree City: "the brush work for fairway a bit off and non
                   sharp"). It was a unit-wide fade with a quicker ripple on
                   it, which read as a smudge. */
                '                    float wob = 0.12 * sin(at.x * 0.9 + at.z * 0.45) * sin(at.z * 0.7 - at.x * 0.3);',
                '                    for (int j = 0; j < 6; j++) {',
                '                        vec4 k = decal[j]; vec4 t = decalTint[j];',
                '                        float d;',
                '                        if (t.w < 0.0) {',
                // A band: the distance to its centreline, less its half width (a road, round-ended).
                '                            vec2 ab = k.zw - k.xy;',
                '                            float h = clamp(dot(at.xz - k.xy, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);',
                '                            d = length(at.xz - k.xy - ab * h) + t.w;',
                '                        } else {',
                // A rounded box, its corner the fourth number: the green's is half its side, a disc.
                '                            float rc = min(t.w, 0.5 * min(k.z - k.x, k.w - k.y));',
                '                            vec2 q = abs(at.xz - 0.5 * (k.xy + k.zw)) - 0.5 * (k.zw - k.xy) + rc;',
                '                            d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rc;',
                '                        }',
                '                        float a = (1.0 - smoothstep(-0.07, 0.07, d + wob)) * step(0.001, abs(k.z - k.x) + abs(k.w - k.y));',
                '                        pa = max(pa, a); pg = max(pg, a * t.r);',
                '                    }',
                /* The world's own picture is left sharp under the paint (batch
                   7). It used to be softened over a few texels first, "calmer
                   than what grows round it", but four taps three texels apart
                   doubled every leaf and smeared whatever stood beside the
                   fairway on to it: "weeds blur on the fairways? From the
                   hills?" (Wool on the Thorn). The mown look is the tone and
                   the stripes below. */
                '                    if (pa > 0.001) stripe = smoothstep(-0.2, 0.2, sin(at.z * 1.9 + at.x * 0.3));',
                '                }',
                '            }',
                '        }',
                '        if (at.x > soft.x && at.x < soft.z && at.z > soft.y && at.z < soft.w) { if (at.y < softY) ours = true; z += 0.7; }',
                '        if (!ours) depth = clamp(0.5 * (pB - pA * z) / z + 0.5, 0.0, 0.9999995);',
                '    }',
                /* The paint, from the world's own colour. What makes a fairway
                   read is that it parts from what grows round it, and which
                   way depends on the world: on dark ground it is lighter, on
                   anything brighter (leaves, sand, snow, paper) darker — with
                   no middle where the two cancel, which hid it on the Tree
                   City's leaves at first — a green more so
                   than a fairway. Its hue is the world's, a touch richer and
                   leaning only a little towards turf, and it is striped the
                   way a mower leaves it. Batch 4's paint was turf's own
                   green at nine tenths, and on a violet night or on snow
                   that was "way off and inorganic"; a first try at only
                   lifting the world's colour could not be seen on either.
                   Done on the world's picture as it arrived, before the grade
                   is undone: undone, bright ground is past white, and snow
                   darkened by a fifth was still white. */
                '    if (pa > 0.001) {',
                // In perceptual lightness, so the parting is as plain on a night as on snow.
                '        vec3 g = pow(max(c, 0.0), vec3(1.0 / 2.2));',
                '        float l = max(dot(g, vec3(0.2126, 0.7152, 0.0722)), 1e-3), gk = pg / pa;',
                '        float br = smoothstep(0.24, 0.34, l);',
                '        float lt = mix(l * mix(1.35, 1.6, gk) + mix(0.05, 0.08, gk), l * mix(mix(0.74, 0.84, smoothstep(0.7, 0.9, l)), 0.66, gk), br);',
                '        lt *= 1.0 + mix(0.07, 0.0, gk) * (stripe - 0.5);',
                '        vec3 s = max(mix(vec3(l), g, 1.1), 0.0) * (lt / l);',
                '        s = mix(s, vec3(0.45, 0.68, 0.36) * (lt / 0.6), mix(0.2, 0.28, gk));',
                '        c = mix(c, pow(clamp(s, 0.0, 0.97), vec3(2.2)), pa * 0.95);',
                '    }',
                /* The world arrives graded by its own makers, and this
                   game's grade (postfx.js: tone curve, tint, saturation,
                   contrast) is about to be laid over the whole frame. So the
                   picture is put through that grade backwards first, and
                   comes out the other side the colour it went in. The
                   brightest end is held back: undone exactly it would be
                   several times white, and bloom a second time. */
                '    if (gOn > 0.5) {',
                '        c = (c - 0.5) / gCon + 0.5;',
                '        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));',
                '        c = mix(vec3(l), c, 1.0 / gSat);',
                '        c = clamp((c - gLift) / max(gTint, vec3(0.05)), 0.0, 0.93);',
                '        c = unaces(c) / max(gExp, 0.05);',
                '    }',
                '    gl_FragDepth = depth;',
                '    gl_FragColor = vec4(c, 1.0);',
                '    #include <encodings_fragment>',
                '}'
            ].join('\n')
        });
        mat.extensions = { fragDepth: true };
        R.plate = new THREE.Mesh(new THREE.PlaneBufferGeometry(2, 2), mat);
        R.plate.frustumCulled = false;
        R.plate.matrixAutoUpdate = false;
        R.plate.renderOrder = -1e6;
        R.plate.visible = false;
        R.scene.add(R.plate);
    }

    /* ── per-frame ──────────────────────────────────────────────────────── */

    // Walls that move are placed from the same function the solver uses.
    // The box is read and thrown away in the same two lines, so it is handed
    // somewhere to land: wallBox allocates when it is not.
    var _box = {};
    function syncMovers(t) {
        var i, m, B;
        for (i = 0; i < R.movers.length; i++) {
            m = R.movers[i];
            if (m.rotor) {
                // Sails turn by the angle physics.millSail reads the tip off.
                m.rotor.rotation.z = t * m.wall.sails.speed + (m.wall.sails.phase || 0);
                continue;
            }
            if (m.dial) {
                // A ring turns by the angle physics.wallBox turns its chords by.
                m.mesh.rotation.y = t * m.wall.orbit.w + (m.wall.orbit.phase || 0);
                continue;
            }
            B = P.wallBox(m.wall, t, _box);
            m.mesh.position.set(B.cx, B.base + m.h / 2, B.cz);
            m.mesh.rotation.y = B.yaw;
            // A gear rolls along its rack by how far it has slid (addGear).
            if (m.roll) m.roll.rotation.x = (m.wall.move.axis === 'z' ? B.cz - m.z0 : B.cx - m.x0) / m.r;
            if (m.fade) {
                var a = DW.trainSeen(m.wall, t), j;
                if (a !== m.seen) {
                    m.seen = a;
                    m.mesh.visible = a > 0;
                    for (j = 0; j < m.fade.length; j++) m.fade[j].opacity = a;
                }
            }
        }
    }

    // The axis, the camera's two lerp targets and the wind below are the
    // things this file would otherwise allocate on every single frame. They
    // are scratch: written before they are read, never held on to.
    var _axis = new THREE.Vector3();
    var _camPos = new THREE.Vector3();
    var _camTarget = new THREE.Vector3();
    var _seat = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0 };
    var _wind = { x: 0.4, z: 0.9, speed: 0.5 };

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

    /* The glide (the owner on The Sluice, v1.277.0: "some subtle animation
       for the glide"). On ice the ball is skating, not rolling: nothing grips
       it, so its spin eases to a lazy GLIDE_SPIN of what a roll would turn,
       and it throws up a sparse spray of ice-blue glints (white ones vanish on
       white ice), one every GLIDE_EVERY
       units it slides, more as it goes quicker. Drawn only: the physics has
       never heard of it, and a ball that leaves the ice rolls at once. */
    var GLIDE_SPIN = 0.35, GLIDE_EVERY = 0.9, GLIDE_EASE = 3;
    function onIce(pos) {
        var hole = R.hole;
        if (!hole || !hole.pads) return false;
        if (R.iceFor !== hole) {
            R.iceFor = hole;
            R.iceHas = hole.pads.some(function (p) { return p.kind === 'ice'; });
        }
        if (!R.iceHas) return false;
        var top = P.surfaceUnder(hole, pos.x, pos.z, pos.y + P.stepUp(hole));
        return !!(top && top.pad.kind === 'ice' && pos.y - top.y < C.BALL_R * 1.6);
    }
    function rollBall(pos, dt) {
        var dx = pos.x - R.lastBall.x, dz = pos.z - R.lastBall.z;
        var d = Math.hypot(dx, dz);
        var s = R.look = lookFor(R.hole);
        // A unit in a frame is not a roll, it is a pipe: the ball crossing the
        // hole to the sky portal, unseen, would otherwise spin fifty turns.
        if (d > 1e-5 && d < 1) {
            var ice = onIce(pos), grip = R.grip === undefined ? 1 : R.grip;
            grip += ((ice ? GLIDE_SPIN : 1) - grip) * Math.min(1, (dt || 0.016) * GLIDE_EASE);
            R.grip = grip;
            R.ball.rotateOnWorldAxis(_axis.set(dz / d, 0, -dx / d), grip * d / (C.BALL_R * s));
            if (ice) {
                R.glideCarry = (R.glideCarry || 0) + d / GLIDE_EVERY;
                if (R.glideCarry >= 1) {
                    R.glideCarry = 0;
                    var v = d / Math.max(dt || 0.016, 1e-3);
                    burst(pos.x - dx / d * C.BALL_R, pos.y - C.BALL_R * 0.7, pos.z - dz / d * C.BALL_R,
                        0x86c9ff, v > 6 ? 3 : v > 2.5 ? 2 : 1, 0.5 + Math.min(v, 10) * 0.05);
                }
            }
        } else if (d >= 1) R.grip = 1;
        R.lastBall.set(pos.x, pos.y, pos.z);
        R.ball.scale.setScalar(s);
        R.ball.position.set(pos.x, pos.y, pos.z);
        // The grass overlays sit above the collision surface to stop z-fighting.
        // On Home Turf that gap is a whole ball radius. Carry the *drawn* ball
        // and the club up to the turf or deck and ease off as it leaves the lie.
        if (G3.realHole(R.hole)) {
            R.ball.position.y += C.BALL_R * s - G3.ballR(R.hole);
            var lie = P.surfaceTop(R.hole, pos.x, pos.z);
            if (lie && lie.pad.kind === 'cup') {
                // The surface lookup changes to the floor at the lip. The
                // whole cup is drawn up by the green's lift (addCup), so the
                // ball keeps it all the way down.
                var above = pos.y - G3.ballR(R.hole) - R.hole.cup.y;
                var lift = R.cupTop - R.hole.cup.y;
                R.ball.position.y += lift * Math.max(0, 1 - Math.max(0, above) / 0.12);
            } else if (lie && lie.pad.inlay) {
                var lip = lie.pad.mat ? 0.047 : DW.discLift(lie.pad);
                var gap = pos.y - G3.ballR(R.hole) - lie.y;
                R.ball.position.y += lip * Math.max(0, 1 - Math.abs(gap) / 0.12);
            }
        }
        teePeg(pos);
        nestBall(pos);
        trackBall(pos, d >= 1);
    }

    /* The peg (the owner, v1.427.0: "We're missing a peg on the tee?"). On a
       long hole the ball is teed up: a wooden tee stands in the tee box, the
       drawn ball sits PEG_LIFT radii up on its cup — PEG_DRIVER with the
       driver in hand, teed high the way a driver is (the owner, v1.428.0:
       "make the peg higher for the driver") — and the peg stays stuck
       in the turf for the rest of the hole once the ball has gone. Drawn
       only — the physics ball lies on the turf as it always did (the driver
       off the deck is what CONFIG.DECK charges for), and the lift eases off
       over the first PEG_EASE units the ball travels, so nothing jumps. */
    var PEG_LIFT = 0.85, PEG_DRIVER = 1.9, PEG_EASE = 0.5;
    function buildPeg() {
        var wood = new THREE.MeshLambertMaterial({ color: 0xf2e6cc });
        var g = new THREE.Group();
        // In ball radii: a cup the ball sits in, a shank down into the turf.
        var head = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.14, 0.22, 16, 1, true), wood);
        head.position.y = -0.11;
        var rim = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.035, 6, 20), wood);
        rim.rotation.x = Math.PI / 2;
        var shank = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.05, 3, 10), wood);
        shank.position.y = -0.22 - 1.5;
        head.material.side = THREE.DoubleSide;
        [head, rim, shank].forEach(function (m) { m.castShadow = true; g.add(m); });
        g.visible = false;
        R.scene.add(g);
        return g;
    }
    /* Where the club is addressed on Home Turf: the drawn ball, less the
       peg. A teed ball stands PEG_DRIVER radii off the turf, and a club
       soled at the ball's underside hovered there, level with the ball and
       hiding it from the seat behind (the owner's screenshot, v1.430.7).
       The sole goes on the turf and the ball sits up over the crown. */
    var _addr = new THREE.Vector3();
    function addressAt() {
        return _addr.copy(R.ball.position).setY(R.ball.position.y - (R.pegNow || 0));
    }
    function teePeg(pos) {
        R.pegNow = 0;
        var hole = R.hole, tee = hole && hole.tee;
        if (!R.peg) R.peg = buildPeg();
        if (R.pegFor !== hole) { R.pegFor = hole; R.pegSet = false; R.peg.visible = false; }
        if (!tee || !G3.longHole(hole)) return;
        var br = G3.ballR(hole);
        var away = Math.sqrt((pos.x - tee.x) * (pos.x - tee.x) + (pos.z - tee.z) * (pos.z - tee.z));
        if (away < 0.02) {
            // At rest on the tee: plant the peg where the ball's underside is.
            var top = P.surfaceUnder(hole, pos.x, pos.z, pos.y);
            if (top && pos.y - br - top.y < br * 0.3) {
                // The club in hand sets the height; frozen once the ball goes.
                R.pegLift = R.aimClub === 'driver' ? PEG_DRIVER : PEG_LIFT;
                R.peg.position.set(pos.x, R.ball.position.y - C.BALL_R * R.look + br * R.pegLift, pos.z);
                R.peg.scale.setScalar(br);
                R.peg.visible = R.pegSet = true;
            }
        }
        if (R.pegSet && away < PEG_EASE) {
            R.pegNow = br * R.pegLift * (1 - away / PEG_EASE);
            R.ball.position.y += R.pegNow;
        }
    }

    /* The track a rolling ball leaves in the grass (the owner, v1.272.0: a
       line pressed behind a putt). The turf already parts round a long-game
       ball at rest (the nest); this is the same idea drawn out along where the
       ball has been: the last TRACK_N places it rolled through, a ball's width
       apart, each with the ground under it and the moment it was there. The
       turf presses the blades down along the line those make — to a third of
       their height under the ball's middle, less towards the edge — and lets
       them back up over TRACK_LIFE seconds, so a putt leaves a darker, laid
       line on the green that is gone by the next shot's address.

       The last entry is the ball itself, moved every frame, so the line ends
       at the ball rather than a step behind it. A ball in the air leaves no
       track and breaks the line (an entry with w −1), and so does a ball
       carried a unit in a frame — a pipe, a ride, a drop. `trackBox` is the
       line's bounds, so the turf only walks the list where it can matter. */
    var TRACK_N = 16, TRACK_LIFE = SH.TRACK_LIFE;
    function trackBall(pos, jumped) {
        var T = R.track.value, n = TRACK_N, i, br, top, head = T[n - 1], prev = T[n - 2];
        var W = R.trackW.value;
        W.y = R.clock;
        if (!R.hole) { W.x = 0; return; }
        br = C.BALL_R * (R.look || 1);
        W.x = br * 1.05;
        top = P.surfaceUnder(R.hole, pos.x, pos.z, pos.y);
        // Not on a green: there it read as a white line behind every putt
        // (the owner, v1.307.0: "don't like this white line on the green").
        var grows = top && top.pad && top.pad.kind !== 'green' && DW.SHELL_HEIGHT[top.pad.kind];
        var rolling = grows && pos.y - br - top.y < br * 0.4 && !jumped;
        if (!rolling) {
            // Break the line once; the head stays where the ball left the grass.
            if (head.w >= 0) shiftTrack(T).set(0, 0, 0, -1);
            return;
        }
        if (head.w < 0) {
            // Back on the grass: start a new line here.
            shiftTrack(T).set(pos.x, top.y, pos.z, R.clock);
            shiftTrack(T).set(pos.x, top.y, pos.z, R.clock);
        } else {
            var dx = pos.x - prev.x, dz = pos.z - prev.z;
            if (prev.w < 0 || dx * dx + dz * dz > br * br * 1.4) shiftTrack(T);
            T[n - 1].set(pos.x, top.y, pos.z, R.clock);
        }
        boxTrack(T, W.x);
    }
    // Drop the oldest entry and hand back the (new) last one.
    function shiftTrack(T) {
        var first = T[0], i;
        for (i = 0; i < T.length - 1; i++) T[i] = T[i + 1];
        T[T.length - 1] = first;
        return first.set(T[T.length - 2].x, T[T.length - 2].y, T[T.length - 2].z, T[T.length - 2].w);
    }
    function boxTrack(T, w) {
        var b = R.trackBox.value, i, any = false;
        b.set(Infinity, Infinity, -Infinity, -Infinity);
        for (i = 0; i < T.length; i++) {
            if (T[i].w < 0 || R.clock - T[i].w > TRACK_LIFE) continue;
            any = true;
            b.x = Math.min(b.x, T[i].x - w); b.y = Math.min(b.y, T[i].z - w);
            b.z = Math.max(b.z, T[i].x + w); b.w = Math.max(b.w, T[i].z + w);
        }
        if (!any) b.set(0, 0, 0, 0);
    }
    function clearTrack() {
        R.track.value.forEach(function (v) { v.set(0, 0, 0, -1); });
        R.trackBox.value.set(0, 0, 0, 0);
    }

    /* The grass parted round the ball (shaders.js → the turf's nest): on a
       long hole only, NEST balls across, at the ball's underside. The mini
       golf ball stands over its green's mat and needs none. */
    var NEST = 5;
    function nestBall(pos) {
        var n = R.nest.value;
        if (!R.hole || !G3.longHole(R.hole)) { n.w = 0; return; }
        var br = G3.ballR(R.hole), cup = R.hole.cup;
        /* Not once it has dropped. The nest takes every blade above the
           ball's underside within NEST balls of it, and from the bottom of
           the cup that is the whole lawn round the hole: a bald ring, the
           ground under the grass showing, for as long as the ball lay in
           there after a hole-out (the owner's screenshot, Coral Keys 3). */
        if (cup && pos.y < cup.y - br * 0.5 &&
            (pos.x - cup.x) * (pos.x - cup.x) + (pos.z - cup.z) * (pos.z - cup.z) < R.cupR * R.cupR * 1.2) {
            n.w = 0; return;
        }
        // Test the drop against physics above, but part the grass at the
        // drawn ball. On Home Turf a lifted inlay can stand several ball
        // radii above the collision surface.
        var drawn = C.BALL_R * R.look;
        n.set(pos.x, R.ball.position.y - drawn, pos.z, drawn * NEST);
    }

    /* The line from the eye to the ball, cut see-through in the grass
       (shaders.js → the turf's sight line), on Home Turf only: there the
       ball is life size and the rough stands several balls tall, so the
       seat no longer climbs over the blades (sightLift) and the blades in
       the way give instead. SIGHT_W balls either side of the line, which
       takes the club head laid behind the ball too. Read after the camera
       has moved, so the cut is this frame's. */
    var SIGHT_W = 3;
    function sightBall() {
        var v = R.sight.value, n = R.nest.value;
        if (!R.hole || !G3.realHole(R.hole) || !(n.w > 0) || !R.camera) { v.w = 0; return; }
        var e = R.camera.position;
        v.set(e.x, e.y, e.z, n.w / NEST * SIGHT_W);
    }

    /* The aiming furniture: a wedge on the ground pointing where the ball will
       set off, and the first stretch of the predicted path as dots. The path
       comes from the physics module rather than a formula of its own, which is
       why it is right about rails and ramps. */
    /* The predicted path, which is where the frame's time goes: three runs
       of the simulation, up to a second each, at a hundred and twenty steps
       a second. On the slowest hole in the game that is about six
       milliseconds — a third of a frame at 60Hz, and rather more than a
       frame on a phone — and it was being paid on every frame the player
       spent looking at a shot they had not changed.

       So it is computed when the shot changes and not otherwise. What the
       path depends on is small and knowable: where the ball is, where it is
       aimed, how hard, at what loft — and, on a hole with a gate or a blade
       on it, the clock, because those keep moving while you stand still.
       Only those holes pay anything at all while the aim is held, and even
       there at PATH_HZ rather than at the frame rate. The gate itself still
       moves every frame — syncMovers places it from the solver's own clock —
       so what is refreshed at PATH_HZ is the translucent band of the
       prediction, which is the one thing on screen already allowed to snap: a
       hair's difference in timing is what turns "through the gap" into "off
       the gate", and no smoothing would make that continuous anyway.

       Nothing has to be invalidated by hand. The geometry it writes is
       persistent, so a frame that skips the work leaves the last answer on
       screen — and the last answer is still the right one, because the
       inputs it was computed from are exactly what is being compared. */
    var PATH_HZ = 24;
    // How solid the cone is at its strongest — everything else is a fraction
    // of this, written into the vertex alpha.
    var CONE_ALPHA = 0.62;
    /* The centre line: solid enough to be the thing you follow, and half a
       finger wide at the ball. It widens very slightly down its length for the
       same reason a road marking does — a constant world width is a shrinking
       screen width, and the far end of a long drive is where the line is doing
       the most work. */
    var LINE_ALPHA = 0.92;
    var LINE_HALF = 0.032;
    var LINE_GROW = 0.0035;
    var _path = { valid: false, x: 0, y: 0, z: 0, yaw: 0, power: 0, loft: 0, over: 0, bend: 0, spin: 0, bite: 0, topped: false, t: 0 };

    function clearPathCache() { _path.valid = false; }

    function pathStale(world, aim) {
        var b = world.ball;
        // A hole with nothing moving on it has a path that does not depend
        // on the clock at all, so it is not in the comparison.
        var t = R.movers.length ? Math.floor(world.time * PATH_HZ) : 0;
        if (_path.valid && _path.x === b.x && _path.y === b.y && _path.z === b.z &&
            _path.yaw === aim.yaw && _path.power === aim.power &&
            _path.loft === aim.loft && _path.over === (aim.over || 0) &&
            _path.bend === (aim.bend || 0) && _path.spin === (aim.spin || 0) &&
            _path.bite === (aim.bite || 0) && _path.topped === !!aim.topped && _path.t === t) return false;
        _path.valid = true;
        _path.x = b.x; _path.y = b.y; _path.z = b.z;
        _path.yaw = aim.yaw; _path.power = aim.power; _path.loft = aim.loft;
        _path.over = aim.over || 0;
        // A shaped shot (swing.js) is the same aim on a different flight.
        _path.bend = aim.bend || 0; _path.spin = aim.spin || 0; _path.bite = aim.bite || 0; _path.topped = !!aim.topped;
        _path.t = t;
        return true;
    }

    /* The cone.

       One simulated path, not three. The old preview drew a plane spanned by a
       lighter and a heavier version of the same shot, which said something
       true about touch on a meter and nothing at all about the shot being
       played; this draws the flight the physics actually predicts and opens a
       cone around it, whose half-angle is the spread the shot will really be
       played with — CONE_ANGLE for an honest one (a sliver, so it reads as a
       wedge rather than a hairline) plus whatever physics.spray will add to an
       overdrawn one. Inside a full swing the cone is narrow and it is a
       promise. Past one it opens, and the mouth of it is the miss.

       And it ends. The path is walked in ground distance rather than in
       simulation time — a driver covers half a hole in the second a putt takes
       to cover a metre — cut at CONE_RANGE, and faded out over the last of
       whatever it drew. Where the shot lands inside that range the arrowhead
       marks the spot; where the cone was cut short there is no arrowhead,
       because at that point the game genuinely is not saying. */
    function updatePath(world, aim, frac) {
        R.pathBuilds++;      // what the inspector counts (debug.js)
        var perPath = R.pathPerPath;
        var i, j;

        var longH = G3.longHole(world.hole);
        var lp = C.LONG_PATH;
        var over = Math.max(0, Math.min(1, aim.over || 0));
        var spread = P.spray(over);
        var bandT = longH ? Math.max(0, Math.min(1, (over - lp.BAND_FROM) / (1 - lp.BAND_FROM))) : 1;
        var bandK = longH ? Math.pow(bandT, 1.35) : 1;
        var showCone = !longH || bandK > 0.005;
        var angle = (longH ? C.CONE_ANGLE * bandK : C.CONE_ANGLE) + spread.yaw;
        var seconds = longH && lp && lp.SECONDS
            ? lp.SECONDS * (0.75 + frac * 0.25)
            : 0.5 + frac * 0.5;
        var pts = P.previewPath(world, aim.yaw + (aim.bend || 0), aim.power, aim.loft, seconds, aim.bite, aim.spin, aim.topped);

        /* Under MIN_POWER there is no shot to preview: launch() refuses it and
           previewPath hands back nothing. Park the cone and the arrowhead
           rather than reading the last point of an empty path — which is what
           a freshly loaded hole does until the player winds a swing on. The
           wedge is drawn only when there is no shot, so the shot preview never
           carries a duplicate arrow. */
        var hasPath = pts.length > 1;
        R.pathLine.visible = hasPath;
        R.pathCone.visible = hasPath && showCone;
        R.pathHead.visible = hasPath;
        if (!hasPath) return;

        // Ground distance to each sample, and to the first bounce.
        var cum = [0], turnD = -1;
        for (i = 1; i < pts.length; i++) {
            cum[i] = cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
            if (turnD < 0 && pts[i].bounce) turnD = cum[i];
        }
        var total = cum[pts.length - 1];
        var maxRange = longH && lp && lp.RANGE ? lp.RANGE : C.CONE_RANGE;
        var cut = total > maxRange;                 // the cone ran out before the shot did
        var reach = Math.min(total, maxRange);
        if (reach < 0.05) {
            R.pathCone.visible = R.pathLine.visible = R.pathHead.visible = false;
            return;
        }

        /* Resample the path evenly in distance. `scan` is where the last
           lookup left off, so walking the cone from the ball outwards is one
           pass over the points — and it rewinds as well as advances, because
           the arrowhead below is looked up after that walk and sits behind
           where it finished. */
        var scan = 0;
        function sampleAt(d, out) {
            while (scan < pts.length - 2 && cum[scan + 1] < d) scan++;
            while (scan > 0 && cum[scan] > d) scan--;
            var a = pts[scan], b = pts[scan + 1];
            var span = cum[scan + 1] - cum[scan];
            var t = span > 1e-6 ? (d - cum[scan]) / span : 0;
            out.x = a.x + (b.x - a.x) * t;
            out.y = a.y + (b.y - a.y) * t;
            out.z = a.z + (b.z - a.z) * t;
            return out;
        }

        var mid = R.coneMid, left = R.coneL, right = R.coneR;
        var lineL = R.lineL, lineR = R.lineR;
        for (j = 0; j < perPath; j++) {
            var d = reach * (j / (perPath - 1));
            sampleAt(d, mid[j]);
            mid[j].d = d;
        }
        /* Sideways is perpendicular to where the ball is going *here*, so the
           cone bends with a shot that bends — held to whichever world side it
           started on. Without that last part a ricochet, which reverses the
           direction of travel, swaps the two edges over and the strip ties
           itself into a bow across the rail. */
        var baseW = longH ? C.CONE_WIDTH * R.look : C.CONE_WIDTH;
        /* LINE_HALF is for the long game's ball; Home Turf's is a twelfth
           of it, and the line was a 16 cm band under a 4 cm ball (the owner,
           2026-12-17: "The aim arrow is to wide"). So it goes with the ball. */
        var lineK = longH ? R.look / C.LONG_BALL.BALL : 1;
        var lineHalf = longH ? lp.LINE_HALF * lineK : LINE_HALF;
        var lineGrow = longH ? lp.LINE_GROW * lineK : LINE_GROW;
        var lineAlpha = longH ? lp.LINE_ALPHA : LINE_ALPHA;
        var conePeak = CONE_ALPHA * (longH ? lp.BAND_ALPHA * bandK : 1);
        var sideX = 0, sideZ = 0;
        for (j = 0; j < perPath; j++) {
            var a = mid[Math.max(0, j - 1)], b = mid[Math.min(perPath - 1, j + 1)];
            var dx = b.x - a.x, dz = b.z - a.z;
            var len = Math.hypot(dx, dz);
            if (len < 1e-6) { dx = Math.sin(aim.yaw); dz = Math.cos(aim.yaw); len = 1; }
            dx /= len; dz /= len;
            if (j && (dz * sideX - dx * sideZ) < 0) { dx = -dx; dz = -dz; }
            sideX = dz; sideZ = -dx;
            if (showCone) {
                /* The cone opens with distance — that is the whole shape of it —
                   but it stops opening at the first bounce. Past a ricochet the
                   spread is no longer a fan out of the clubface, it is one line
                   off a rail, and a cone that kept flaring there drew a wedge the
                   size of the hole out of a shot that has one place to go. */
                var od = turnD >= 0 ? Math.min(mid[j].d, turnD) : mid[j].d;
                var half = baseW + od * Math.tan(angle);
                left[j].x = mid[j].x + dz * half;
                left[j].y = right[j].y = mid[j].y;
                left[j].z = mid[j].z - dx * half;
                right[j].x = mid[j].x - dz * half;
                right[j].z = mid[j].z + dx * half;
            }
            // The line rides the same normal, a hair either side of centre.
            var lh = lineHalf + mid[j].d * lineGrow;
            lineL[j].x = mid[j].x + dz * lh;
            lineL[j].y = lineR[j].y = mid[j].y;
            lineL[j].z = mid[j].z - dx * lh;
            lineR[j].x = mid[j].x - dz * lh;
            lineR[j].z = mid[j].z + dx * lh;
        }

        /* The fade. It starts earlier the wilder the shot is — a thrash is
           vaguer about where it ends up, and the picture should be too — and
           it goes all the way to nothing when the cone was cut short. When the
           shot lands inside the range the tail keeps a little substance, since
           there is an arrowhead sitting on it saying where. */
        var fadeFrom = Math.max(0.25, 1 - (C.CONE_FADE + spread.power * 1.4));
        var tailAlpha = (cut || longH) ? 0 : 0.34;
        function kAt(t) {
            if (t <= fadeFrom) return 1;
            var k = (t - fadeFrom) / (1 - fadeFrom);
            return tailAlpha + (1 - tailAlpha) * Math.pow(1 - k, 1.7);
        }
        /* Past the first bounce the cone is a fainter claim — the line off the
           rail is right, but everything after a ricochet compounds — and it
           says so by going see-through rather than by going dark. Darkening it
           put a brown smear on the grass; dropping the alpha reads as "less
           sure" against any surface a hole is made of. */
        function fadeAt(d) { return (turnD >= 0 && d > turnD) ? 0.45 : 1; }
        function shadeAt(t) { return 1 - t * 0.15; }

        var pos = R.pathCone.geometry.attributes.position.array;
        var col = R.pathCone.geometry.attributes.color.array;
        var lpos = R.pathLine.geometry.attributes.position.array;
        var lcol = R.pathLine.geometry.attributes.color.array;
        for (i = 0; i < perPath - 1; i++) {
            var base = i * 6;
            var tA = i / (perPath - 1), tB = (i + 1) / (perPath - 1);
            var kA = kAt(tA), kB = kAt(tB);
            if (showCone) {
                putPathQuad(pos, base, left[i], right[i], right[i + 1], left[i + 1]);
                setPathQuadShade(col, base,
                    shadeAt(tA), conePeak * kA * fadeAt(mid[i].d),
                    shadeAt(tB), conePeak * kB * fadeAt(mid[i + 1].d));
            }
            /* The line fades on the same curve as the cone it sits in — it is
               the same claim, drawn tighter, so it must not outlive it — but
               scaled off its own ceiling. */
            putPathQuad(lpos, base, lineL[i], lineR[i], lineR[i + 1], lineL[i + 1]);
            setPathQuadShade(lcol, base,
                1, lineAlpha * kA * fadeAt(mid[i].d),
                1, lineAlpha * kB * fadeAt(mid[i + 1].d));
        }
        if (showCone) {
            R.pathCone.geometry.attributes.position.needsUpdate = true;
            R.pathCone.geometry.attributes.color.needsUpdate = true;
            R.pathCone.geometry.computeBoundingSphere();
        }
        R.pathLine.geometry.attributes.position.needsUpdate = true;
        R.pathLine.geometry.attributes.color.needsUpdate = true;
        R.pathLine.geometry.computeBoundingSphere();
        // White while the shot is honest, and it takes on the arrow's red as
        // the overdraw comes on: the cone widening and the cone reddening are
        // the same fact told twice, and one of them reads from any angle.
        R.pathCone.material.color.set(0xffffff)
            .lerp(R.arrow.material.color, Math.min(1, over * 1.15));
        R.pathLine.material.color.copy(R.pathCone.material.color);

        /* The arrowhead: where the loaded shot itself lands, or first meets a
           wall. Only if that point is inside the cone — a shot that outruns
           the preview gets no arrowhead, because the honest answer to "where
           does this stop" is off the end of what was drawn. */
        var headD = turnD >= 0 ? turnD : total;
        R.pathHead.visible = !longH && headD <= reach + 1e-6;
        if (!R.pathHead.visible) return;

        var headPos = sampleAt(headD, R.coneHead);
        var back = sampleAt(Math.max(0, headD - 0.25), R.coneBack);
        var hdx = headPos.x - back.x, hdz = headPos.z - back.z;
        var hlen = Math.hypot(hdx, hdz) || 1;
        hdx /= hlen; hdz /= hlen;
        var hpx = -hdz, hpz = hdx;
        var hs = (0.14 + frac * 0.05) * (longH ? Math.max(0.55, R.look) : 1);
        var hp = R.pathHead.geometry.attributes.position.array;
        hp[0] = headPos.x - hpx * hs; hp[1] = headPos.y; hp[2] = headPos.z - hpz * hs;
        hp[3] = headPos.x + hpx * hs; hp[4] = headPos.y; hp[5] = headPos.z + hpz * hs;
        hp[6] = headPos.x + hdx * hs * 2; hp[7] = headPos.y; hp[8] = headPos.z + hdz * hs * 2;
        R.pathHead.geometry.attributes.position.needsUpdate = true;
        R.pathHead.geometry.computeBoundingSphere();
        R.pathHead.material.color.copy(R.arrow.material.color);
        R.pathHead.material.opacity = longH ? lp.HEAD_ALPHA : 0.95;
    }

    function updateAim(world, aim) {
        // The cone is where *this* shot is going, and during the intro there is
        // no shot yet — only the hole. It comes back the frame the sweep ends.
        var show = !!(aim && aim.show && !world.moving && !world.sunk && !R.fly);
        R.aimGroup.visible = show;
        if (!show) return;

        var b = world.ball;
        var dirX = Math.sin(aim.yaw), dirZ = Math.cos(aim.yaw);
        var rawFrac = Math.max(0, Math.min(1, aim.power / C.MAX_POWER));
        // The wedge keeps a floor so the shot direction is always visible even
        // at no power at all: the meter is what reads the number, the arrow is
        // only there to say which way.
        var frac = Math.max(0.08, rawFrac);
        var len = 0.7 + frac * 2.6;
        // The arrow is only up before a shot is loaded (the cone takes over),
        // so it can afford the room for three chevrons rather than one.
        var arrowLen = Math.max(1.5, len);
        var halfW = 0.11 + frac * 0.05;
        var y = b.y - G3.ballR(world.hole) + 0.02;

        /* Green through amber to red as the swing fills, hard red once it is
           into the last of it, and brighter still once the meter is past a
           full swing — aim.over is 0 up to the club's ceiling and 1 at the end
           of the overdraw, so the arrow only glows for a shot that is actually
           being thrashed. */
        var over = Math.max(0, Math.min(1, aim.over || 0));
        var hot = over > 0 || frac > C.OVERSWING;
        var hue = hot ? 0 : 0.33 * (1 - frac / C.OVERSWING);
        // Pale at a tap, filling with colour as the swing loads.
        R.arrow.material.color.setHSL(hue, hot ? 0.85 : 0.35 + 0.5 * frac / C.OVERSWING,
            hot ? 0.62 + over * 0.16 : 0.7 - 0.12 * frac / C.OVERSWING);

        // The path is the expensive half of this function, and most frames
        // do not need it recomputed — see updatePath.
        if (pathStale(world, aim)) updatePath(world, aim, frac);

        // The ground arrow only shows the aim line before a shot is loaded;
        // once the preview path is active, hide it so the two never overlap.
        R.arrow.visible = !R.pathLine.visible;

        if (R.arrow.visible) {
            // The strip: two triangles, written straight into the buffer so
            // nothing is allocated per frame.
            var px = -dirZ, pz = dirX;   // perpendicular
            var a = R.arrow.geometry.attributes.position.array;
            function put(i, sx, sz) {
                a[i * 3] = b.x + dirX * sx + px * sz;
                a[i * 3 + 1] = y;
                a[i * 3 + 2] = b.z + dirZ * sx + pz * sz;
            }
            var w = halfW * 2.4;
            /* Drawn at the ball's size (`lookFor`); the shader is handed the
               unscaled numbers, so its chevrons shrink with the strip. */
            var lk = R.look, wl = w * lk, ll = arrowLen * lk;
            put(0, 0, -wl); put(1, 0, wl); put(2, ll, wl);
            put(3, 0, -wl); put(4, ll, wl); put(5, ll, -wl);
            var u = R.arrow.material.uniforms;
            u.len.value = arrowLen; u.halfW.value = w; u.time.value = R.clock;
            R.arrow.geometry.attributes.position.needsUpdate = true;
            R.arrow.geometry.computeBoundingSphere();
        }
    }

    /* Camera. The player never flies it directly — there are three seats and V
       walks between them, and all three are placed off the aim line, which is
       what makes "drag left, aim left" true from any of them.

         follow   behind the ball, down the shot. The one you play from.
         side     square on to the shot, low. A ball's flight has a height as
                  well as a length in this game, and from behind the ball the
                  height is the one thing you cannot read: a wedge over a rail
                  and a wedge into it look identical until it lands. This is
                  the view that answers "will it clear".
         over     the whole hole from above, for working out where to go.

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
       makes "drag left, aim left" true, and is exactly wrong when you are
       reading a map: on the overview, a drag to aim spins the whole hole under
       you. Locked, the reference is `c.bearing`, a fixed direction in the
       world, and the shot turns underneath a camera that stays put. The seat
       still does its job either way — follow still follows the ball down the
       course, it simply stops swinging round with the aim. */
    var VIEWS = ['follow', 'side', 'over'];

    function viewLabel(mode) {
        if (mode === 'flight') return 'Flight';
        if (mode === 'over') return 'Overview';
        if (mode === 'side') return 'Side on';
        return mode === 'demo' ? 'Demo' : 'Follow';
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
        var i = VIEWS.indexOf(R.cam.mode);
        R.cam.mode = VIEWS[(i + 1) % VIEWS.length];
        return R.cam.mode;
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
    var SIGHT_CLEAR = 1.1;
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
        // Keep the chosen angle for reading a short putt. A flagstick this
        // close can fill the frame even at the lowest pitch.
        var real = G3.realHole(hole);
        if (real && Math.hypot(ball.x - hole.cup.x, ball.z - hole.cup.z) * C.LONG_M < 12) return most;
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
        var top = hole.cup.y + (real ? C.REAL_PIN_M / C.LONG_M : F.TOP);
        var p = most, fits = false, best = most;
        for (; p > F.MIN; p -= 0.02) {
            c.pitch = p;
            seatFor(hole, ball, _fitSeat);
            /* Flatter is lower, and lower is into whatever stands behind the
               ball: a bunker's face, a dune. Once the eye or its line to the
               ball would be in the ground, it goes no flatter. */
            if (!fitClear(hole, _fitSeat)) break;
            best = p;
            _fitCam.position.set(_fitSeat.px, _fitSeat.py, _fitSeat.pz);
            _fitCam.lookAt(_fitSeat.tx, _fitSeat.ty, _fitSeat.tz);
            _fitCam.updateMatrixWorld();
            _fitP.set(hole.cup.x, top, hole.cup.z).project(_fitCam);
            if (_fitP.z < 1 && _fitP.y <= (ndc || F.NDC)) { fits = true; break; }
        }
        c.yaw = keep.yaw; c.pitch = keep.pitch; c.kick = keep.kick; c.speedPull = keep.pull;
        if (R.chase) R.chase.w = keep.chase;
        if (R.shortCam) R.shortCam.w = keep.shortW;
        if (R.windup) R.windup.w = keep.wind;
        R.liftS = keep.lift; R.seatDt = keep.dt;
        return fits ? p : best;
    }
    function fitClear(hole, s) {
        var scale = G3.sizes(hole).fitClear;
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
            // Fit the pad bounding box: back off along the aim line far enough
            // that the hole's bounding radius is inside the narrower of the two
            // frustum half-angles, with a little air around it.
            var ex = (hole.bounds.maxX - hole.bounds.minX) / 2;
            var ez = (hole.bounds.maxZ - hole.bounds.minZ) / 2;
            var radius = Math.hypot(ex, ez) * 1.12;
            var vFov = R.camera.fov * Math.PI / 360;
            var hFov = Math.atan(Math.tan(vFov) * R.camera.aspect);
            dist = radius / Math.tan(Math.min(vFov, hFov));
            // How far back the map is standing, which is what the fog has to
            // be pushed past for the hole to be visible at all — see
            // atmosphere() below.
            R.overDist = dist;
            R.overRadius = radius;
            var tilt = 1.02;                  // ~58° down, so it still reads as 3D
            tx = bx; ty = 0; tz = bz;
            px = bx - Math.sin(yaw) * Math.cos(tilt) * dist;
            py = Math.sin(tilt) * dist;
            pz = bz - Math.cos(yaw) * Math.cos(tilt) * dist;
        } else if (c.mode === 'demo') {
            /* Nobody is aiming, so nothing here is measured off the aim. The
               camera stands far enough back to hold the hole, turns round it
               on its own clock, and looks at the middle of it — except on a
               hole too long to hold, where the look point walks towards the
               ball by DEMO_CAM.FOLLOW and the shot stays in the frame. The
               walk is not smoothed here; updateCamera's lerp is what smooths
               every seat, and this is a seat like the others. */
            var D = C.DEMO_CAM;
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
            var real = G3.realHole(hole);
            if (real) {
                // Bring the smaller ball into view at address. Ease out from
                // a tap-in over 2–12 m and keep the full manual zoom-out.
                var metres = Math.hypot(ball.x - hole.cup.x, ball.z - hole.cup.z) * C.LONG_M;
                var blend = Math.min(1, Math.max(0, (metres - 2) / 10));
                var close = (0.115 + 0.065 * blend * blend * (3 - 2 * blend)) * C.REAL_M.SEAT;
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
            }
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
            var tilt = Math.min(rise, C.AIM_RISE) * C.AIM_TILT;
            var by = ball.y + (real ? Math.min(dist * 0.18, dist * 0.105 + tilt) : 0.35 * look + tilt);
            /* A mini hole looks a little down the line too (CONFIG.MINI_LEAD).
               Looking straight at the ball put it mid-frame, and on a phone
               the half below it was the outside of the tee's own wall. */
            var down = LS.LEAD * look * lead;
            if (!hole.longGame && hole.cup) {
                down = Math.min(C.MINI_LEAD.MOST, C.MINI_LEAD.SHARE *
                    Math.hypot(hole.cup.x - ball.x, hole.cup.z - ball.z));
            }
            tx = ball.x + Math.sin(yaw) * down;
            ty = by;
            tz = ball.z + Math.cos(yaw) * down;
            // Never a point under the hill it is looking at: sightLift would
            // stand the seat on its head to see over it.
            var there = lead > 0 ? P.surfaceTop(hole, tx, tz) : null;
            if (there) ty = Math.max(ty, there.y + 0.35 * look);
            var back = dist * Math.cos(pitch);
            px = ball.x - Math.sin(yaw) * back;
            py = ball.y + dist * Math.sin(pitch);
            pz = ball.z - Math.cos(yaw) * back;
            // The ball has to be seen over a bank behind it: the line to it, not to the lead.
            py += easedLift(sightLift(hole, ball, ball.x, by, ball.z, px, py, pz));
            // …and never inside the world drawn round a sculpted hole, nor looking at the ball through it, where its own ground has run out (worldFloor).
            py = worldSight(hole, px, py, pz, ball.x, by, ball.z);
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
        var opts = null;
        if (hole.worldId) {
            opts = { tour: true, line: null };
            var B = G3.backdrop;
            if (R.place && R.place.flyLine !== false && R.live && B && B.line) {
                try { opts.line = B.line(R.place, R.placeSeat, 360); } catch (e) { opts.line = null; }
            }
            // A forged hole rides in forwards on that line, as Endless and Portals do (flyover.js → worldRide).
            if (hole.forge) opts.ride = true;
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
    function startLap(hole) {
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
            y1: top + Math.max(L.UP_MIN, Math.min(L.UP_MAX, rad * L.UP))
        };
        return true;
    }
    function lapCamera(hole, dt) {
        var l = R.lap, L = C.LAP, cup = hole.cup;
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
        _lt.set(cup.x, l.top + L.LOOK_UP * e, cup.z);
        lapLook(hole, l, dt);
        /* And never behind something. A windmill, a castle or a cliff can
           stand on the circle, so a ray goes out from over the cup to where
           the lap wants to be — a few times a second, not every frame — and
           the camera is drawn in in front of the first thing it meets, quick
           to come in and slow to go back out, the way a boom camera does. */
        _lf.set(cup.x, l.top + 0.6, cup.z);
        l.chk -= dt;
        if (l.chk <= 0) { l.chk = L.PROBE; l.want = reach(_lf, _lp); }
        l.frac += (l.want - l.frac) * Math.min(1, dt * (l.want < l.frac ? L.PULL_IN : L.PULL_OUT));
        if (l.frac < 0.999) _lp.sub(_lf).multiplyScalar(l.frac).add(_lf);
        var k = 1 - Math.pow(L.EASE, dt);
        if (!R.smooth.started) { R.smooth.pos.copy(_lp); R.smooth.target.copy(_lt); }
        R.smooth.pos.lerp(_lp, k);
        R.smooth.target.lerp(_lt, k);
        R.smooth.started = true;
        R.camera.position.copy(R.smooth.pos);
        R.camera.lookAt(R.smooth.target);
        R.overDist = R.smooth.pos.distanceTo(R.smooth.target);
        R.overRadius = l.rad;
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
                burst(foot.x, foot.y, foot.z, 0xffb347, pu < 0.15 ? 2 : 4, 0.9 + pu * 1.6);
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

    function stopReplay() { R.replay = null; }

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
        if (!r || !r.seat || !celebrating() || !G3.celebrate) return;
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
        if (R.baySeatOn && R.bay) bayEye(_seat);
        if (R.bayLook > 0 && R.bay) bayLook(_seat, R.bayLook);
        if (R.bayHold) { _seat.px = R.bayHold.x; _seat.py = R.bayHold.y; _seat.pz = R.bayHold.z; }
        stepWipe(dt);
        R.camGap = Infinity;   // camSettled(): set below, only on the plain seat
        if (R.drop || R.dive || R.fly || R.replay || R.lap || R.loopCam || R.warpCam || R.cam.mode !== 'follow') R.dirMove = null;
        if (R.dirMove && trackCamera(hole, ball)) return;
        if (R.drop && dropCamera(dt)) return;
        if (R.dive && diveCamera(hole, dt)) return;
        if (R.fly && flyCamera(hole, ball, dt)) return;
        if (R.replay && replayCamera(hole, ball, dt)) return;
        if (R.lap && lapCamera(hole, dt)) return;

        var px = _seat.px, py = _seat.py, pz = _seat.pz;
        var tx = _seat.tx, ty = _seat.ty, tz = _seat.tz;
        if (R.loopCam && R.cam.mode !== 'over' && R.cam.mode !== 'editor' && R.cam.mode !== 'flight') {
            loopSeat(R.loopCam, _seat);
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
                seatSpring(R.smooth.pos, R.smoothV.p, _camPos, springW(k, dt) * soft, dt);
                seatSpring(R.smooth.target, R.smoothV.t, _camTarget, springW(kt, dt) * soft, dt);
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
        if (!G3.director || !LC.DIRECT || !G3.longHole(hole) || !R.smooth.started || c.mode !== 'follow' || c.lock || R.bay || R.place ||
            R.fly || R.dive || R.replay || R.lap || R.drop || (hole.loops && hole.loops.length) || (hole.warps && hole.warps.length)) return false;
        var e = R.smooth.pos, l = R.smooth.target, p = q.path, o = { x: p.x[0], y: p.y[0], z: p.z[0] }, last = p.n - 1;
        // A chip stands still and watches, as watchShort has it; a longer pitch lets go of that by degrees.
        var m = hole.cup ? Math.hypot(o.x - hole.cup.x, o.z - hole.cup.z) * G3.distance.scale(hole) : Infinity;
        var putt = q.putt && LC.PUTT_FOLLOW, near = putt ? 0 : q.putt ? 1 : m < LC.NEAR ? 1 - shortReach(hole, o) : 0;
        var tr = G3.director.plan({ path: p, end: q.end, putt: putt, near: near, cup: hole.cup, rate: q.rate,
            from: { ex: e.x, ey: e.y, ez: e.z, lx: l.x, ly: l.y, lz: l.z },
            // Lost, it is walked up to on the line it was hit, until the drop; holed, it is left where it is for the lap.
            to: q.end === 'sunk' || q.end === 'moving' ? null :
                nextSeat(hole, { x: p.x[last], y: p.y[last], z: p.z[last] }, q.end === 'rest' ? q.yaw : c.yaw, q.end === 'rest' ? q.pitch : c.pitch),
            wide: real ? 0 : LC.DIRECTOR.FAR, fov: R.camera.fov, aspect: R.camera.aspect, clear: real ? 0.18 : LC.CLEAR,
            ground: function (x, z) { var t = P.surfaceTop(hole, x, z); return t ? t.y : null; } });
        if (!tr) return false;
        R.dirMove = { tr: tr, hole: hole, world: q.world, path: p, yaw: q.yaw, out: {}, fix: null, rest: false,
            seen: { yaw: c.yaw, pitch: c.pitch, view: c.view, dist: c.dist } };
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
    // The aim that goes with where the camera has got round to, or null once it is there or let go of.
    function trackYaw() {
        var T = R.dirMove;
        if (!T || !T.rest) return null;
        G3.director.sample(T.tr, R.cam.shotT || 0, T.out, T.fix);
        return T.yaw + T.out.yaw - T.yawEnd;
    }
    function trackCamera(hole, ball) {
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
        R.smooth.pos.set(o.ex, o.ey, o.ez);
        R.smooth.target.set(o.lx, o.ly, o.lz);
        R.camera.position.copy(R.smooth.pos);
        R.camera.lookAt(R.smooth.target);
        R.camera.updateMatrixWorld();
        c.flyFov = o.fov; c.roll = 0;
        R.lookSpring = null; R.turnQ = null; R.turning = false; R.turnW = 0;
        if (T.rest && o.done) R.dirMove = null;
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
            _footGround = hole ? function (x, z, y) {
                var t = P.surfaceUnder(hole, x, z, y + 1.2 * R.look);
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
       for a moment after it comes out, the camera stands off to the side and
       looks at the loop's face, on whichever side it already was so it never
       swings through the track. The ordinary easing in updateCamera carries
       it over and back; the seat itself is untouched, which is what the
       intro's hand-off is measured against. */
    function watchLoop(world, dt) {
        var rd = world.ride || world.fall;
        if (rd && rd.loop) {
            R.loopCam = { L: rd.loop, F: rd.frame, base: rd.base, hold: 0.9, side: R.loopCam ? R.loopCam.side : 0 };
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
        var wr = world.warping;
        if (wr && P.warpPhase(wr).phase !== 'swallow') {
            if (!R.warpCam || R.warpCam.key !== wr.px + ':' + wr.pz + ':' + wr.w.tx) R.warpCam = warpSeat(world.hole, wr);
            R.warpCam.hold = 0.85;
        } else if (R.warpCam) {
            R.warpCam.hold -= dt;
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
        var dist = 5.4 + wr.back * 0.5;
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
    /* The air for a camera looking down on the hole from `dist` away: past
       the far corner of the hole, with the horizon still fading — a map with
       no distance at all reads as a cardboard cut-out. A theme with thin air
       (`air`) pushes both back by half as much again as it pushes the
       ground-level fog, so the hole itself stands clear of the haze from
       above and only the country round it fades. The turntable photographs
       through this same function. */
    function overFog(dist, radius) {
        var k = R.theme && R.theme.air ? 1 + (R.theme.air - 1) * 0.5 : 1;
        return {
            near: Math.max(R.fogNear, dist * 0.85 * k),
            far: Math.max(R.fogFar, (dist * 1.5 + radius * 2.2) * k)
        };
    }

    function atmosphere(dt) {
        var want = R.cam.mode === 'over' ? 1
                 : (R.cam.mode === 'demo' ? C.DEMO_CAM.LIFT
                 : (R.cam.mode === 'editor' ? 0.75 : 0));
        if (R.cam.mode === 'flight' && R.hole) {
            var fOver = R.cam.flight.y - flyGround(R.hole, R.cam.flight.x, R.cam.flight.z, 0);
            want = Math.max(0, Math.min(1, (fOver - C.FLY.AIR_FROM) / C.FLY.AIR_SPAN));
        }
        /* The intro sweep asks for the same thing, in proportion to how far off
           the ground it is: at the apex it is as far up as the map and looking
           through as much weather, and near the tee it is on the course and
           wants the hole's own air back. It eases through this on the way down
           rather than at the end, so there is no pop as it lands. */
        if (R.fly && R.fly.lift > want) want = R.fly.lift;
        R.lift += (want - R.lift) * (1 - Math.pow(0.008, dt));
        if (R.lift < 0.002) R.lift = 0;
        if (R.lift > 0.998) R.lift = 1;

        var over = overFog(R.overDist || 40, R.overRadius || 20);
        if (R.scene.fog) {
            R.scene.fog.near = R.fogNear + (over.near - R.fogNear) * R.lift;
            R.scene.fog.far = R.fogFar + (over.far - R.fogFar) * R.lift;
        }
        // Not quite nothing: a trace of rain still falling says the hole has
        // not stopped being wet just because you are looking down at it.
        if (G3.weather) G3.weather.setAtmosphere(1 - R.lift * 0.86);
    }

    /* The two things the map has to show, and the two the eye loses first from
       forty units up: where the ball is and where it is going. A ring on the
       ground under each, drawn with the depth test off so a ridge between them
       hides neither, and fading in with the lift rather than snapping on.

       The cup used to get a beacon too — an open cylinder four metres tall
       standing in the hole, unlit, drawn through everything. Straight down it
       was invisible, which is the only angle it was ever designed for; from
       the tilt the overview actually sits at it was a fat yellow post beside
       the pin, taller than the pin, brighter than the flag, and passing
       through every rail between it and the camera because the depth test was
       off. The flagstick already marks the cup and is the right height for it.
       What the ring gets instead is a second ring outside it, breathing
       slowly, which says *here* without standing in the picture. */
    function buildMarkers() {
        R.marks = new THREE.Group();
        R.marks.visible = false;

        function flat(inner, outer, colour, opacity) {
            var geo = new THREE.RingGeometry(inner, outer, 40);
            geo.rotateX(-Math.PI / 2);
            var m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
                color: colour, transparent: true, opacity: opacity,
                depthTest: false, depthWrite: false, fog: false,
                side: THREE.DoubleSide
            }));
            m.renderOrder = 8;
            return m;
        }

        /* There was a white ring under the ball as well, breathing so a
           four-pixel ball could be found from the overview. It went in
           v1.74.0 (the owner: "redundant — you clearly see the ball"). */
        R.markCup = flat(0.5, 0.66, 0xffd166, 0.9);
        R.markCupHalo = flat(0.88, 0.98, 0xffd166, 0.36);

        R.marks.add(R.markCup, R.markCupHalo);
        R.scene.add(R.marks);
    }

    function placeMarkers(hole, ball) {
        if (!R.marks) return;
        /* Not during the intro. These rings are a map's legend — drawn
           through the ground so a ridge hides neither — and a sweep over the
           course with the depth test off is a sweep with two glowing discs
           riding over the hills in front of it. */
        R.marks.visible = R.lift > 0.01 && !R.fly && R.cam.mode !== 'flight';
        if (!R.marks.visible) return;
        R.markCup.position.set(hole.cup.x, hole.cup.y + 0.02, hole.cup.z);
        R.markCupHalo.position.set(hole.cup.x, hole.cup.y + 0.02, hole.cup.z);
        // A slow breath on the cup's outer ring, because from up here a
        // moving thing is easier to find.
        var pulse = 0.72 + 0.28 * Math.sin(R.clock * 2.4);
        R.markCup.material.opacity = 0.9 * R.lift;
        R.markCupHalo.material.opacity = 0.36 * R.lift * (1.44 - pulse);
    }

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

    function frame(dt, world, aim) {
        if (!R.ready || !R.holeGroup) return;
        R.clock += dt;
        R.frameNo = (R.frameNo || 0) + 1;     // worldFloor asks the world one new cell a frame
        if (aim && aim.club) R.aimClub = aim.club;

        syncMovers(world.time);
        rollBall(world.ball, dt);
        if (R.bay) {
            stepBayBall(dt, world, !!(world.moving && !R.wasMoving));
            stepReadout(world, !!(world.moving && !R.wasMoving));
        }
        stepLate();
        if (R.ballMats) {
            R.ballMats.uniforms.uGbTime.value = R.clock;
            R.ballMats.uniforms.time.value = R.clock;
            R.ballMats.uniforms.fogNear.value = R.scene.fog ? R.scene.fog.near : R.fogNear;
            R.ballMats.uniforms.fogFar.value = R.scene.fog ? R.scene.fog.far : R.fogFar;
        }
        if (R.greenGridMat && R.greenGrid) {
            var wantGrid = false;
            if (R.greenGridOn !== false && world && !world.moving && !world.sunk && !R.fly && !R.replay) {
                var aiming = !!(aim && aim.power > 0);
                var onGreen = false;
                if (world.hole && world.ball) {
                    var sur = P.surfaceUnder(world.hole, world.ball.x, world.ball.z, world.ball.y + P.stepUp(world.hole));
                    onGreen = !!(sur && sur.pad && sur.pad.kind === 'green');
                }
                wantGrid = onGreen || aiming;
            }
            var targetA = wantGrid ? 1 : 0;
            var curA = R.greenGridAlpha || 0;
            curA += (targetA - curA) * (1 - Math.exp(-8 * Math.min(dt || 0.016, 0.1)));
            if (curA < 0.005) curA = 0; else if (curA > 0.995) curA = 1;
            R.greenGridAlpha = curA;
            R.greenGrid.visible = curA > 0;
            if (curA > 0) {
                R.greenGridMat.uniforms.uTime.value = R.clock;
                R.greenGridMat.uniforms.uAlpha.value = curA;
            }
        }

        /* Speed, spent two ways: the camera eases back and the lens opens a
           little, both of which read as "this one is going somewhere".
           Not on a long hole, except under the driver's riding chase: there
           the camera stands still while the ball goes, and a lens opening
           and closing under a camera that is not moving is a zoom out and
           back in for no reason anyone can see (v1.245.0). */
        var speed = Math.hypot(world.ball.vx, world.ball.vy, world.ball.vz);
        var lens = C.SPEED_LENS === undefined ? 1 : C.SPEED_LENS;
        var longH = G3.longHole(world.hole);
        /* In the simulator bay the seat stays at the tee for the whole shot
           (stepBayBall says why): no chase, no short-game glide, no lens. It
           is anchored where the ball sat at address, not on the ball. */
        var baySeat = !!R.bay && R.cam.mode === 'follow' && !R.fly && !R.replay && !R.dive && !R.lap;
        if (R.bay && !world.moving && world.hole.tee &&
            Math.abs(world.ball.x - world.hole.tee.x) + Math.abs(world.ball.z - world.hole.tee.z) < 0.5) {
            R.bayAnchor = { x: world.ball.x, y: world.ball.y, z: world.ball.z, vx: 0, vy: 0, vz: 0 };
        }
        if (baySeat && !R.bayAnchor) baySeat = false;
        if (baySeat) lens = 0;
        R.baySeatOn = baySeat;
        /* …and under it only by its weight, so the lens closes as the chase
           hands back to the follow seat, not in a third of a second after it
           has gone (v1.249.0: 58.5° back to 52° on a drive's landing). */
        if (longH) lens *= R.chase && R.chase.rides ? R.chase.w : 0;
        var wantPull = Math.min(3.2, speed * 0.14) * lens;
        var ease = 1 - Math.pow(0.06, dt);
        R.cam.speedPull += (wantPull - R.cam.speedPull) * ease;
        /* The lens is three parts: the hole's (eased, so a long hole's own
           FOV comes in gently), the speed's (eased), and the tracking lens on
           top of the first, which is not eased again — it is read off the
           camera's smoothed distance from the ball, and a lag on it left the
           lens tight while the camera walked up, so the ball overshot to
           bigger than it was struck at. */
        var baseFov = longH && C.LONG_CAM.FOV ? C.LONG_CAM.FOV : 52;
        if (longH && world.hole.estate && world.hole.estate.course === 'sveg') baseFov = 41;
        if (R.cam.baseFov === undefined) { R.cam.baseFov = baseFov; R.cam.speedFov = 0; }
        R.cam.baseFov += (baseFov - R.cam.baseFov) * ease;
        R.cam.speedFov += (Math.min(7, speed * 0.4) * lens - R.cam.speedFov) * ease;
        if (!R.dirMove && (!R.chase || !R.chase.fly)) R.cam.flyFov = 0;
        var wantFov = trackFov(world, R.cam.baseFov) + R.cam.speedFov + (R.cam.flyFov || 0);
        if (Math.abs(R.camera.fov - wantFov) > 0.01) {
            R.camera.fov = wantFov;
            R.camera.updateProjectionMatrix();
        }
        R.cam.kick *= Math.pow(0.008, dt);
        if (R.cam.kick < 0.002) R.cam.kick = 0;

        // The tail only follows a ball that is actually going somewhere — and
        // not through a pipe, where it would be a line drawn straight across
        // the hole from the mouth to the sky. It starts again at the portal,
        // so the drop leaves a streak.
        var tailed = !world.warping || P.warpPhase(world.warping).phase === 'drop';
        stepTracer(dt, world);
        // Only while the ball is up: a ball rolling on the ground drew it as
        // a white line along the green behind every putt (the owner,
        // v1.302.0: "don't like this white line on the green"). Once it
        // touches down the streak runs out; a later hop starts a fresh one
        // rather than joining across the ground it rolled over.
        var flying = !world.grounded || (world.warping && tailed);
        if (world.moving && !flying) R.trailBreak = true;
        /* In the bay the streak and a bought trail's particles are the
           picture's, from the screen on, never the room's (stepBayBall). */
        var inBay = R.bay && !R.bay.userData.drop.on;
        if (inBay) tailed = false;
        if (world.moving && speed > 1.2 && tailed && flying) {
            if (R.trailBreak) { R.trailBreak = false; clearTrail(); }
            R.trailOn = true;
            // As wide as the ball is drawn (`lookFor`), and through its middle.
            R.trailW = R.look;
            pushTrail(world.ball.x, R.bayFly ? world.ball.y : R.ball.position.y, world.ball.z, speed);
        } else if (R.trailOn) {
            // The streak does not vanish when the ball stops: it runs out
            // behind it, the same fade it had while moving.
            if (R.trailN > 1) drawTrail(C.TRAIL_LOOK);
            if (R.trailN < 2 || R.clock - R.trailT[R.trailAt] > trailLife()) { R.trailOn = false; clearTrail(); }
        }
        /* A bought trail's particles pour off the ball on the ground as well
           as in the air (trails.js); the White Line has none. */
        if (R.trailFx) {
            if (world.moving && speed > 1.2 && tailed) {
                var tu = C.BALL_R * R.look;
                G3.trails.emit(R.trailFx, dt, world.ball.x, R.bayFly ? world.ball.y : R.ball.position.y, world.ball.z, tu,
                    flying ? null : (R.bayFly ? world.ball.y : R.ball.position.y) - tu);
            } else G3.trails.lift(R.trailFx);
            stepTrailFx(dt);
        }
        // On glass the ball leaves a wake behind it (stepWake).
        if (R.glow) DW.stepWake(world, speed);

        updateAim(world, aim);
        stepParticles(dt);
        stepCelebration(dt);
        // What the sand does back: spray and a furrow off a rolling ball.
        if (G3.sandfx) G3.sandfx.step(dt, world);
        // …and what the rest of the ground does: clippings, spray, frost (groundfx.js).
        if (G3.groundfx) G3.groundfx.step(dt, world);
        DW.stepRipples(dt);
        DW.stepBlackHoles(dt, world);
        DW.stepBelts();
        stepLava(world);
        if (G3.worlds) G3.worlds.step(dt, R.clock);
        watchLoop(world, dt);
        watchWarp(world, dt);
        var struck = !!(world.moving && !R.wasMoving);
        stepLaunch(dt, world, speed);
        R.bayLook = baySeat ? (R.bayLook || 0) + ((world.moving || world.sunk ? 1 : 0) - (R.bayLook || 0)) * (1 - Math.exp(-6 * (dt || 0))) : 0;
        /* …and the eye is held where it stood at the strike: the address
           seat itself moves as the drag is let go, which walked it three
           units towards the screen and back. */
        if (baySeat && struck) R.bayHold = R.smooth.pos.clone();
        else if (!baySeat || (!world.moving && !world.sunk && R.bayLook < 0.05)) R.bayHold = null;
        if (baySeat) {
            R.chase = null; R.shortCam = null; R.above = null;
            updateCamera(world.hole, R.bayAnchor, dt);
        } else {
            R.ballMoving = !!world.moving;
            if (R.dirMove && R.dirMove.world !== world) R.dirMove = null;
            if (!R.dirMove) {
                watchShort(world, dt, struck);
                watchChase(world, dt);
            }
            updateCamera(world.hole, world.ball, dt);
        }
        sightBall();
        motionBlur(dt, world, speed);
        if (R.fx && G3.postfx.lens) G3.postfx.lens(DW.lensList());

        // The live world behind the hole, from where the camera now is.
        stepPlace(dt, world);

        // The camera has moved; what the air is doing about it, and the two
        // markers that only exist while it is up there.
        // On long estate holes, gently re-center the tight shadow frustum on
        // texel-snapped steps when the ball moves far from the shadow center.
        if (R.hole && R.hole.estate && R.sun && R.sunOff && world && world.ball && !R.fold.on) {
            var sdx = world.ball.x - R.sun.target.position.x;
            var sdz = world.ball.z - R.sun.target.position.z;
            if (sdx * sdx + sdz * sdz > 22 * 22) {
                var tx = (2 * (R.sunSpan || 48)) / (R.sun.shadow.mapSize.width || 1024);
                var nx = Math.round(world.ball.x / tx) * tx;
                var nz = Math.round(world.ball.z / tx) * tx;
                R.sun.target.position.set(nx, 0, nz);
                R.sun.position.set(nx + R.sunOff.x, R.sunOff.y, nz + R.sunOff.z);
                R.sun.target.updateMatrixWorld(true);
                R.sun.updateMatrixWorld(true);
                R.lodCam = null;
            }
        }
        atmosphere(dt);
        DW.updateLOD(R.camera.position, false, false, world && world.ball);
        placeMarkers(world.hole, world.ball);

        // The weather runs off the camera, so it is stepped after the camera
        // has finished moving: the rain column, the motes and the mist banks
        // all follow it, and a frame's lag shows as a jitter at the edges.
        var wind = _wind;
        if (G3.weather) {
            G3.weather.update(dt, R.camera);
            wind = G3.weather.wind;
        }

        DW.swayTrees(dt, wind);
        DW.swayShells(wind);
        DW.bobDecor(dt, wind);
        DW.glowPosts(dt);
        DW.stepSprings(dt);
        DW.stepRollovers(dt);
        DW.stepMagnets(dt);
        if (G3.life) G3.life.update(dt, R.clock);

        // Advance water animation at a pace driven by the wind: still air
        // breathes lazily; a gale drives brisk chop. Accumulated incrementally
        // so gusts speed the waves smoothly without phase-jumping.
        var ws = Math.min(1.4, Math.max(0, wind.speed || 0));
        var wRate = 0.22 + ws * 0.92;
        R.waterClock = (R.waterClock || 0) + dt * wRate;
        var chop = 0.16 + ws * 0.85 + ws * ws * 0.55;
        var i;
        for (i = 0; i < R.waterMats.length; i++) {
            var u = R.waterMats[i].uniforms;
            u.time.value = R.waterClock;
            // The same fog the lit materials are under, lifted and all: the
            // sea going grey while the greens beside it stay clear is the one
            // seam the whole trick would show through.
            if (R.scene.fog) {
                u.fogNear.value = R.scene.fog.near;
                u.fogFar.value = R.scene.fog.far;
            }
            u.wind.value.set(wind.x, wind.z);
            // Still air -> glassy; moderate breeze -> ripples; high wind -> steep chop.
            u.chop.value = chop;
        }
        if (R.sky && G3.weather) R.sky.uniforms.drift.value.copy(G3.weather.cloudOffset);
        if (R.skyMesh && R.camera) {
            R.skyMesh.position.copy(R.camera.position);
            R.skyMesh.updateMatrixWorld(true);
        }
        flapFlag(dt, wind);

        /* The bag rides in front of the camera, so it is placed after the
           camera has finished moving and before anything is drawn — and it is
           put away for the intro, because a bag of clubs pinned to the corner
           of a shot flying thirty units over the course is the one thing in the
           picture that says the camera is not really up there. The demo's
           orbit is the same picture and the same tell, with the extra reason
           that there is nobody there to pick a club out of it. */
        // On a gravity hole the view turns with the face the ball is on, for
        // this draw only (foldCamera); the bag is placed in front of that view.
        if (R.fold.on) {
            /* Anything added to the scene after the hole was built (the
               flag, the cup's liner, the aim's pieces) is given the fold on
               the hole's first frames. patchFold skips what already has it. */
            if ((R.fold.late = (R.fold.late || 0) + 1) <= 3) patchFold(R.scene);
            foldCamera(world.ball, R.smooth.target, dt);
        }
        var front = null;
        if (G3.bag) {
            G3.bag.setVisible(!R.fly && !R.dive && !R.lap && !R.replay && R.cam.mode !== 'demo' && R.cam.mode !== 'flight');
            // With the post chain the course behind the open row is blurred
            // (postfx.js `backdrop`) and the bag lit on its own layer, so the
            // course keeps its light and its water; without it, the scrim.
            G3.bag.setBackdrop(!!R.fx);
            G3.bag.update(dt, R.camera, R.camera.aspect, G3.realHole(world.hole));
            // And the club in hand, behind the ball (bag.js `address`).
            var stage = !R.fold.on && !R.fly && !R.dive && !R.lap && !R.replay && R.cam.mode !== 'demo' && R.cam.mode !== 'flight';
            G3.bag.addressUpdate(dt, stage && !!(aim && aim.show && !world.moving && !world.sunk),
                G3.realHole(world.hole) ? addressAt() : world.ball, aim ? aim.yaw : 0, R.camera, R.look, stage,
                footGround(world.hole), world.hole);
            var open01 = G3.bag.state.open01;
            if (R.fx && open01 > 0.002) front = { k: open01, dim: BACK_DIM, layer: G3.bag.LAYER, lights: passLights };
            /* And the course's own light goes down as the clubs come out.
               Those three are the hole's weather — a dusk sky, a low sun — and
               they light the clubs as well as the course, so the same row read
               bright on one hole and murky on the next. Turned most of the way
               down, what is left on the clubs is the bag's studio and its
               spotlight, which are the same everywhere. The course is behind
               the scrim by then and going dark anyway; the sky and the water
               are unlit and keep their colour. */
            R.courseDim = (1 - (R.fx ? 0 : COURSE_DIM * open01)) * (R.live ? 0.9 : 1);
            passLights(null);
            hideWaterUnderBag(!R.fx && open01 > 0.5);
        }

        /* The simulator bay is only there while the camera is in it. Seen
           from outside — the chase climbing after a drive, the flyover — it
           is a box on a lawn; once the camera has gone through the screen
           the picture is the range, which is what a simulator shows. */
        if (R.bay) {
            var bb = R.bay.userData.box, cp = R.camera.position;
            R.bay.visible = cp.x > bb.x0 && cp.x < bb.x1 && cp.z > bb.z0 && cp.z < bb.z1 && cp.y < bb.y1;
        }

        /* The sun's shadow map is left as it is on alternate frames while
           nothing that plays is moving (shadowRests). Only for this draw:
           the switch goes back on behind it, so anything else that draws
           the scene (the turntable, the suites) still gets its shadows. */
        claimGL('golf', R.renderer);
        if (R.waterEnvDirty) {
            R.waterEnvDirty = false;
            bakeWaterEnv(R.hole, R.theme);
        }
        if (R.cullChunks && R.cullChunks.length && R.camera && !R.fold.on) updateCullChunks(R.camera);
        var rest = shadowRests(world);
        if (rest) R.renderer.shadowMap.autoUpdate = false;
        var drawn = R.fx && G3.postfx.render(R.scene, R.camera, R.live ? null : sunOnScreen(), dt, front, !!R.fold.on);
        if (!drawn) {
            R.renderer.setRenderTarget(null);
            R.renderer.render(R.scene, R.camera);
        }
        if (rest) R.renderer.shadowMap.autoUpdate = true;
        if (R.fold.on) unfoldCamera();
        // Pin any newly compiled cosmetic/switch program so switching back is instant.
        if (R.renderer.info.programs && R.renderer.info.programs.length !== keptProgLen) keepPrograms();
    }

    /* Whether this frame may go without drawing the shadow map again.

       The map is the whole hole drawn a second time from the sun — every
       rail, trunk and stone, a third of a frame's draw calls on a mini hole
       and on a parkland one alike — and the sun does not move. Most of a
       round is spent standing over a ball that is not moving either, and
       what still stirs then is slow: a flag, a crown in the wind, the club
       being turned with the aim. Their shadows are drawn every other frame,
       which at sixty frames is thirty times a second and not something an
       eye can find. The moment a ball is struck, or on any hole with a gate,
       a blade or a sail on it — things a shot is timed against — the map is
       drawn every frame as it always was, and so is the first frame of a
       hole, which has no map yet. */
    function shadowRests(world) {
        R.shadowTick = ((R.shadowTick || 0) + 1) & 1023;
        if (!R.sun || !R.sun.shadow || !R.sun.shadow.map) return false;
        if (!world || world.moving || world.warping || world.ride || R.replay || R.movers.length) return false;
        return (R.shadowTick & 1) === 1;
    }

    /* Without the post chain the open picker's backdrop is the bag's scrim,
       and the water — unlit and transparent — came through it as a bright
       blue line across the row. So on that path, while the bag is mostly
       open, the water is simply not drawn; behind a scrim that dark nothing
       is missed. (With the chain the course is blurred instead and keeps it.) Walked only when the answer changes, and the hole's
       build resets it (a new hole's water starts drawn). */
    function hideWaterUnderBag(hide) {
        if (!!R.waterHidden === hide) return;
        R.waterHidden = hide;
        R.scene.traverse(function (o) {
            var m = o.material;
            if (!m) return;
            var water = Array.isArray(m)
                ? m.some(function (x) { return R.waterMats.indexOf(x) >= 0; })
                : R.waterMats.indexOf(m) >= 0;
            if (water) o.visible = !hide;
        });
    }

    /* Where the sun lands on the screen, and how much of it is on there. The
       light shafts march towards this point, so a sun behind the camera has to
       report nothing at all — project() gives a mirrored answer for anything
       behind the near plane, and rays converging on a phantom is the one
       artefact of the whole chain that a player would notice. */
    var _sunPt = new THREE.Vector3();
    var _sun = { uv: new THREE.Vector2(0.5, 1.2), vis: 0 };
    function sunOnScreen() {
        _sunPt.copy(R.sunDir).multiplyScalar(140).add(R.camera.position).project(R.camera);
        if (_sunPt.z > 1) { _sun.vis = 0; return _sun; }
        _sun.uv.set(_sunPt.x * 0.5 + 0.5, _sunPt.y * 0.5 + 0.5);
        var out = Math.max(0, Math.max(Math.abs(_sun.uv.x - 0.5), Math.abs(_sun.uv.y - 0.5)) - 0.5);
        _sun.vis = Math.max(0, 1 - out * 2.2);
        return _sun;
    }

    /* The flag. It **points downwind**, it **ripples** harder the harder it
       blows, and on a still day it **hangs** — and since v1.258.0 all three
       come out of a cloth simulation (flag.js) rather than being drawn on:
       the air is the weather's wind in metres a second (weather.js reads
       `speed × 34` as km/h), less the pin's own movement, turned into the
       pole's frame. Low quality, and the last rung of Auto, keep the old
       drawn ripple (waveFlag), which costs nothing.

       Level of detail, by how tall the flag stands on the screen: close up
       it is drawn through the fine sheet; far off the simulation relaxes
       its constraints half as often, which nobody can see at a dozen pixels. */
    var WIND_MS = 34 / 3.6;
    var FLAG_NEAR_ON = 70, FLAG_NEAR_OFF = 55, FLAG_FAR = 32;   // css px of flag height
    var _flagAir = { x: 0, y: 0, z: 0 };
    var _flagAt = new THREE.Vector3();

    function clothOn() {
        var T = C.QUALITY_TIERS && C.QUALITY_TIERS[R.quality];
        if (T && R.quality !== 'auto') return T.cloth !== false;
        if (R.quality === 'auto' && R.autoStep !== undefined && C.QUALITY_AUTO) return autoRung().cloth !== false;
        return true;
    }

    // How many css pixels tall the flag stands on the screen.
    function flagPixels() {
        if (!R.camera || !R.renderer) return 0;
        R.flagSwivel.getWorldPosition(_flagAt);
        var d = Math.max(0.05, R.camera.position.distanceTo(_flagAt));
        var hPx = R.cssH || R.renderer.domElement.clientHeight || R.renderer.domElement.height || 600;
        var sc = (R.pin ? R.pin.scale.y : 1) * R.flagSwivel.scale.y;
        return FLAG_H * sc * hPx / (2 * d * Math.tan((R.camera.fov || 50) * Math.PI / 360));
    }

    function flapFlag(dt, wind) {
        if (!R.flagCloth || !R.flagSwivel) return;
        var t = R.clock;

        if (R.pinShake > 0) {
            R.pinShake = Math.max(0, R.pinShake - dt * 2.6);
            var q = R.pinShake * R.pinShake;
            R.pin.rotation.z = Math.sin(t * 34) * 0.07 * q;
            R.pin.rotation.x = -R.pinLean + Math.sin(t * 29 + 1.2) * 0.05 * q;
        }

        // The air through the flag, in the pole's frame: the wind, less the
        // pin's own movement over the hole (the celebration flies it).
        var p = R.pin.position, vx = 0, vy = 0, vz = 0;
        if (R.flagLast && dt > 0) {
            vx = (p.x - R.flagLast.x) / dt; vy = (p.y - R.flagLast.y) / dt; vz = (p.z - R.flagLast.z) / dt;
        } else if (!R.flagLast) R.flagLast = new THREE.Vector3();
        R.flagLast.copy(p);
        var wx = wind.x * WIND_MS - vx, wz = wind.z * WIND_MS - vz;
        var ca = Math.cos(R.pin.rotation.y), sa = Math.sin(R.pin.rotation.y);
        _flagAir.x = wx * ca - wz * sa;
        _flagAir.y = -vy;
        _flagAir.z = wx * sa + wz * ca;

        if (!R.flagSim || !clothOn()) { waveFlag(wind); return; }
        if (!R.pin.visible) return;
        var F = G3.flag, sim = R.flagSim;
        var fresh = R.flagMode !== 'sim';
        if (fresh) {
            // A fresh hole's flag starts out already flying.
            F.settle(sim, R.flagMode === null ? 1.5 : 0.4, _flagAir);
            R.flagMode = 'sim';
            R.flagDt = 0;
            R.flagSwivel.rotation.y = 0;
        }

        var px = flagPixels();
        var wasNear = !!R.flagNear;
        R.flagNear = R.flagFine && (R.flagNear ? px > FLAG_NEAR_OFF : px > FLAG_NEAR_ON);
        var far = px < FLAG_FAR;
        sim.iters = far ? 3 : 6;

        // Mid/far distance (under 32 CSS px): step the Verlet cloth and rebuild
        // vertex normals at ~30 Hz (alternate frames at 60 Hz) unless the pin is
        // shaking or the mesh LOD/mode just changed.
        var stepDt = dt;
        var forceUpload = fresh || R.flagNear !== wasNear;
        if (far && !forceUpload && R.pinShake <= 0) {
            R.flagDt = (R.flagDt || 0) + dt;
            if (R.flagDt < 1 / 30) return;
            stepDt = Math.min(R.flagDt, 0.05);
            R.flagDt = 0;
        } else if (R.flagDt) {
            stepDt = Math.min(dt + R.flagDt, 0.05);
            R.flagDt = 0;
        }

        var steps = F.step(sim, stepDt, _flagAir);
        if (!steps && !forceUpload) return;

        var mesh = R.flagNear ? R.flagFine : R.flagCloth;
        var g = mesh.geometry, at = g.attributes.position;
        if (R.flagNear) F.fill(sim, R.flagSmooth, at.array);
        else at.array.set(sim.pos);
        at.needsUpdate = true;
        g.computeVertexNormals();
        R.flagCloth.visible = !R.flagNear;
        if (R.flagFine) R.flagFine.visible = !!R.flagNear;
    }

    /* The drawn ripple, for Low: the swivel turns the whole sheet downwind
       and a sine travels along it, growing towards the fly, with the sheet
       sagging by as much as the wind fails to hold it up. */
    function waveFlag(wind) {
        var t = R.clock;
        var gust = Math.min(1, wind.speed / 0.95);
        R.flagMode = 'wave';
        if (R.flagFine) R.flagFine.visible = false;
        R.flagCloth.visible = true;
        R.flagNear = false;
        // Local +x along the air: three.js turns +x to (cos θ, 0, −sin θ).
        R.flagSwivel.rotation.y = Math.atan2(-_flagAir.z, _flagAir.x) + Math.sin(t * 1.0) * 0.10 * gust;

        var g = R.flagCloth.geometry.attributes.position;
        var rest = R.flagRest;
        var sag = (1 - gust) * 0.42;
        for (var i = 0; i < g.count; i++) {
            var lx = rest[i * 3];                 // 0 at the hoist, FLAG_W at the fly
            var f = lx / DW.FLAG_W;
            var ripple = Math.sin(t * (3.0 + gust * 4.2) - lx * 7.5) * (0.02 + gust * 0.13) * f;
            g.setX(i, lx);
            g.setZ(i, ripple);
            // A limp flag falls, and it falls further the further out it is.
            g.setY(i, rest[i * 3 + 1] - sag * f * f - Math.abs(ripple) * 0.35);
        }
        g.needsUpdate = true;
        R.flagCloth.geometry.computeVertexNormals();
    }

    /* ── effects the game asks for ──────────────────────────────────────── */

    /* Into the water: the crown, the column, the mist and the rings
       (groundfx.js), and a big entry flinches the camera. */
    function splashAt(x, y, z) {
        if (!G3.groundfx || !R.holeGroup) { burst(x, y, z, 0x9fd8ff, 26, 2.6); return; }
        var h = G3.groundfx.splash(x, y, z);
        if (h > 0.5) R.cam.kick = Math.max(R.cam.kick, (h - 0.5) * 0.45);
    }
    // Lava's: a spit of embers, higher and hotter than a splash, and smoke.
    function emberAt(x, y, z) {
        if (!G3.groundfx || !R.holeGroup) { burst(x, y, z, 0xff7a1a, 34, 3.4); return; }
        G3.groundfx.lava(x, y, z);
    }
    /* A landing on anything that is not sand or water: clippings and a
       shiver off grass, splinters off a plank, frost off ice (groundfx.js).
       Not on glass, which has its own answer (hitAt). */
    function groundAt(x, y, z, kind) {
        if (!G3.groundfx || !R.holeGroup || R.glow) return;
        var h = G3.groundfx.land(R.hole, x, y, z, kind);
        if (h > 0.6) R.cam.kick = Math.max(R.cam.kick, (h - 0.6) * 0.3);
    }
    // A ball into a rail hard enough to hear.
    function knockAt(x, y, z, speed) {
        if (G3.groundfx && R.holeGroup && !R.glow) G3.groundfx.knock(x, y, z, speed);
    }

    /* The grid world's effects (Challenge mode). A landing or a rail hit on
       glass sends a ripple out through the floor from where it happened, with
       a pinch of cyan sparks only when it is properly hard; a rolling ball
       leaves a wake of smaller ripples (frame) and drags a neon tail
       (pushTrail's tint). Nothing here touches the simulation — it is what
       the ground does *back*. It used to be a fistful of sparks and a flat
       ring of light on every bounce, which the owner found a bit much; a soft
       touch-down now makes no ring at all, only the wake. */
    function hitAt(x, y, z, speed) {
        if (!R.glow) return;
        if (speed > 1.5) DW.ripple(x, y, z, 0.2 + speed * 0.08);
        if (speed > 4) burst(x, y + 0.05 * fxScale(), z, 0x27f0ff, Math.min(8, Math.round(speed)), 0.8 + Math.min(1, speed * 0.1));
    }
    /* A landing in a bunker. sandfx.js reads how the ball came down — how
       fast, how flat, after how long in the air — and throws the crown, the
       dust and the crater to match; a big arrival also flinches the camera. */
    function sandAt(x, y, z) {
        if (!G3.sandfx || !R.holeGroup) { burst(x, y, z, 0xe8e4db, 14, 1.5); return; }
        var hard = G3.sandfx.land(R.hole, x, y, z);
        if (hard > 0.45) R.cam.kick = Math.max(R.cam.kick, (hard - 0.45) * 0.5);
    }
    /* The ball goes past the pin on its way in — nothing stops it, since the
       simulation has never heard of the pin — so the pin at least acknowledges
       it and rattles, which is what a real one does and what your ear is
       expecting when the cup sound plays. */
    // `quiet`: a pop only — the celebration is being kept for the ace replay (game.js celeOwed).
    function sinkAt(x, y, z, quiet) {
        // The equipped celebration, from the lip of the cup (the ball is at the bottom of it).
        var top = R.cupTop !== undefined && R.hole && Math.abs(R.hole.cup.x - x) < 1 && Math.abs(R.hole.cup.z - z) < 1
            ? R.cupTop : y;
        if (quiet || !celebrate(x, top, z)) burst(x, y + 0.1 * fxScale(), z, 0xffe98a, 26, 2.2);
        R.pinShake = 1;
    }

    /* Whatever the ball was sitting on, sprayed backwards off the strike. */
    function divot(x, y, z, yaw, frac, kind) {
        // Out of a bunker the club takes the sand with it (sandfx, blast).
        if (kind === 'sand' && G3.sandfx && R.hole) { G3.sandfx.blast(R.hole, x, y, z, yaw, frac); return; }
        // Off turf, a plank or ice, the ground's own (groundfx); a putt off a green throws nothing.
        if (G3.groundfx && R.hole && !R.glow) {
            if (kind === 'green') return;
            if (G3.groundfx.strike(R.hole, x, y, z, yaw, frac, kind)) return;
        }
        var colour = kind === 'sand' ? 0xe8e4db : (kind === 'wood' ? 0xc79a63 : 0x6fbf5a);
        var n = 5 + Math.round(frac * 13);
        burst(x - Math.sin(yaw) * 0.1 * fxScale(), y + 0.03 * fxScale(), z - Math.cos(yaw) * 0.1 * fxScale(),
            colour, n, 0.8 + frac * 2.2);
    }

    // The camera flinch. Decays in about a third of a second (see frame()).
    function punch(frac) { R.cam.kick = Math.max(R.cam.kick, 0.35 + frac * 0.65); }

    function setCam(patch) {
        for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) R.cam[k] = patch[k];
    }

    // Whose ball it is (game.js, pass and play): tint or cosmetic style on the shared ball mesh.
    function setBallColour(hex) {
        R.ballTintHex = hex === undefined || hex === null ? 0xffffff : hex;
        if (R.ball && R.ballMats) applyBallStyleTo(R.ball, R.ballMats, R.ballStyleId || 'tour-white', R.ballTintHex);
    }

    function setBallStyle(id) {
        R.ballStyleId = id || 'tour-white';
        if (R.ball && R.ballMats) applyBallStyleTo(R.ball, R.ballMats, R.ballStyleId, R.ballTintHex);
    }

    /* Interactive 3D preview renderer for the Pro Shop modal — uses the exact
       same geodesic shaders on one lightweight WebGL context so every ball
       can be spun and inspected up close before buying.

       The Clubs and Bags shelves use it too (one context for the whole shop:
       a phone allows only a handful). Their subjects are the real models —
       bag.js → showClub / showBag, the same heads and the same bag the game
       draws — lit by the same studio room, which this context filters for
       itself (a PMREM from one context cannot be sampled by another). */
    function createBallPreview(canvas) {
        if (!canvas || typeof THREE === 'undefined') return null;
        var gl;
        try {
            gl = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
        } catch (e) {
            return null;
        }
        if (THREE.sRGBEncoding !== undefined) gl.outputEncoding = THREE.sRGBEncoding;
        gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        var w = canvas.clientWidth || canvas.width || 220;
        var h = canvas.clientHeight || canvas.height || 220;
        gl.setSize(w, h, false);

        var sc = new THREE.Scene();
        var cam = new THREE.PerspectiveCamera(34, w / Math.max(1, h), 0.1, 20);
        cam.position.set(0, 0.13, 0.78);
        cam.lookAt(0, -0.02, 0);

        var sun = new THREE.DirectionalLight(0xfff4de, 1.15);
        sun.position.set(1.6, 2.2, 1.9);
        sc.add(sun);
        var fill = new THREE.DirectionalLight(0x7ab4df, 0.36);
        fill.position.set(-1.5, 0.6, -1.2);
        sc.add(fill);
        var amb = new THREE.HemisphereLight(0xc2dcf2, 0x2c3624, 0.55);
        sc.add(amb);

        // Subtle dark turf coaster tucked directly beneath the ball so Crystal Glass
        // refracts real green underneath without cutting across its silhouette.
        var turfGeo = new THREE.CircleGeometry(C.BALL_R * 1.12, 40);
        turfGeo.rotateX(-Math.PI / 2);
        var turfMat = new THREE.MeshPhongMaterial({ color: 0x16381c, shininess: 4, specular: 0x0b1a0d });
        var plinth = new THREE.Mesh(turfGeo, turfMat);
        plinth.position.y = -C.BALL_R - 0.012;
        sc.add(plinth);

        var bundle = makeBallBundle();
        var ballMesh = new THREE.Mesh(new THREE.SphereGeometry(C.BALL_R, 56, 40), bundle.phong);
        sc.add(ballMesh);

        var sunDir = sun.position.clone().normalize();
        var th = (G3.THEMES && G3.THEMES.seaside) || null;
        syncBallUniforms(bundle, 0, sunDir, th, null, 20, 100);
        applyBallStyleTo(ballMesh, bundle, R.ballStyleId || 'tour-white', 0xffffff);

        /* ── the gear stage: a club or a bag on a round of turf ── */
        var gear = new THREE.Group();
        gear.visible = false;
        sc.add(gear);
        var spin = new THREE.Group();
        gear.add(spin);
        var mat = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshStandardMaterial({
            color: 0x1d3a1f, roughness: 0.95, metalness: 0
        }));
        mat.geometry.rotateX(-Math.PI / 2);
        mat.visible = false;     // the stage's own dark gradient reads better than a disc of turf
        gear.add(mat);
        var env = null;
        function gearEnv() {
            if (env !== null) return env;
            env = false;
            if (G3.bag && G3.bag.studioEnv && THREE.PMREMGenerator) {
                try {
                    var gen = new THREE.PMREMGenerator(gl);
                    env = gen.fromEquirectangular(G3.bag.studioEnv()).texture;
                    gen.dispose();
                } catch (e) { env = false; }
            }
            return env;
        }
        var clubs = {}, bagShow = null, subject = 'ball', clubId = 'iron', finish = null, skin = null;
        var fit = { r: 0.1, y: 0.05, k: 2.6 };
        function showSubject(kind) {
            subject = kind;
            ballMesh.visible = plinth.visible = kind === 'ball';
            gear.visible = kind !== 'ball';
        }
        function clubFor(id) {
            if (!clubs[id] && G3.bag && G3.bag.showClub) clubs[id] = G3.bag.showClub(id, finish, gearEnv() || null);
            return clubs[id];
        }
        function mount(obj) {
            while (spin.children.length) spin.remove(spin.children[0]);
            if (obj) spin.add(obj);
            spin.updateMatrixWorld(true);
            var box = new THREE.Box3().setFromObject(spin), sph = new THREE.Sphere();
            box.getBoundingSphere(sph);
            return { box: box, sph: sph };
        }
        function frameClub() {
            var c = clubFor(clubId);
            if (!c) return false;
            c.paint(finish);
            mount(c.group);
            /* Framed on the head and its face (the owner: "focus on the club
               face … ignore the shaft"): the shaft runs on out of the top of
               the frame. The head is centred on the axis it turns about, so
               turning never takes it out of shot. */
            var hs = new THREE.Sphere();
            c.head.getBoundingSphere(hs);
            fit = { r: hs.radius, y: hs.center.y, k: 3.5, pitch: 0.28, drop: 0.12 };
            mat.scale.setScalar(Math.max(0.09, (c.head.max.x - c.head.min.x) * 1.1));
            mat.position.y = -0.0005;
            return true;
        }
        function frameBag() {
            if (!bagShow && G3.bag && G3.bag.showBag) bagShow = G3.bag.showBag(skin, gearEnv() || null);
            if (!bagShow) return false;
            bagShow.paint(skin);
            var b = mount(bagShow.group);
            fit = { r: b.sph.radius, y: b.sph.center.y, k: 3.6, pitch: 0.2, drop: 0 };
            mat.scale.setScalar(0.24);
            mat.position.y = -0.0005;
            return true;
        }
        // The camera on the subject, at `k` of its bounding radius, tipped down by `pitch`.
        function aimGear(aspect) {
            var d = fit.r * fit.k / Math.max(0.75, Math.min(1, aspect));
            // `drop` looks a little below the middle, so the club stands clear of the picker under it.
            var ly = fit.y - (fit.drop || 0) * fit.r;
            cam.position.set(0, ly + Math.sin(fit.pitch) * d, Math.cos(fit.pitch) * d);
            cam.near = Math.max(0.005, d - fit.r * 3);
            cam.far = d + fit.r * 4;
            cam.lookAt(0, ly, 0);
        }
        function aimBall() {
            cam.position.set(0, 0.13, 0.78);
            cam.near = 0.1; cam.far = 20;
            cam.lookAt(0, -0.02, 0);
        }

        var clock = 0, rotY = 0.4, rotX = 0.15, gearY = 0.9, gearX = 0;
        // The shop's flat duck picture borrows this context at its own size (`ducks`); the next tick takes it back.
        var duckStage = null, sized = false;
        var api = {
            setStyle: function (id) {
                showSubject('ball');
                aimBall();
                cam.updateProjectionMatrix();
                applyBallStyleTo(ballMesh, bundle, id, 0xffffff);
            },
            /* A club finish (balls.js → CLUB_FINISHES) on one club of the set. */
            setClub: function (f, id) {
                finish = f || null;
                // A new subject starts with its face to the camera, three-quarters on.
                if (subject !== 'club' || (id && id !== clubId)) gearY = -1.05;
                if (id) clubId = id;
                if (!frameClub()) return false;
                showSubject('club');
                aimGear(cam.aspect);
                cam.updateProjectionMatrix();
                return true;
            },
            /* A bag skin (balls.js → BAG_SKINS). */
            setBag: function (k) {
                skin = k || null;
                if (!frameBag()) return false;
                showSubject('bag');
                aimGear(cam.aspect);
                cam.updateProjectionMatrix();
                return true;
            },
            get subject() { return subject; },
            get clubId() { return clubId; },
            rotate: function (dx, dy) {
                if (subject !== 'ball') {
                    gearY += dx;
                    gearX = Math.max(-0.5, Math.min(0.6, gearX + dy * 0.6));
                    return;
                }
                rotY += dx;
                rotX = Math.max(-1.1, Math.min(1.1, rotX + dy));
            },
            resize: function () {
                var cw = canvas.clientWidth || canvas.width || 220;
                var ch = canvas.clientHeight || canvas.height || 220;
                if (cw > 0 && ch > 0) {
                    gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
                    gl.setSize(cw, ch, false);
                    cam.aspect = cw / ch;
                    if (subject !== 'ball') aimGear(cam.aspect);
                    cam.updateProjectionMatrix();
                }
            },
            tick: function (dt, dragging) {
                clock += dt;
                if (sized) { sized = false; api.resize(); }
                if (subject !== 'ball') {
                    if (!dragging) gearY += dt * (subject === 'club' ? 0.35 : 0.5);
                    spin.rotation.set(0, gearY, 0);
                    gear.rotation.x = gearX;
                    if (subject === 'club' && clubs[clubId]) clubs[clubId].tick(dt);
                    gl.render(sc, cam);
                    return;
                }
                if (!dragging) rotY += dt * 0.65;
                ballMesh.rotation.set(rotX, rotY, 0);
                bundle.uniforms.uGbTime.value = clock;
                bundle.uniforms.time.value = clock;
                gl.render(sc, cam);
            },
            /* A still of one item for the shop's grid, drawn by these same
               shaders on this same context so a thumbnail is the thing you
               get rather than a 2D painting of it. Copied into `out` (a 2D
               canvas) before the browser composites, so the live preview never
               shows it. The caller puts the live preview back afterwards
               (setStyle / setClub / setBag, resize, tick). */
            snapshot: function (id, out, rot) {
                var ctx = out && out.getContext('2d');
                if (!ctx) return false;
                var n = out.width, m = out.height;
                var club = G3.CLUB_FINISHES && G3.CLUB_FINISHES.filter(function (f) { return f.id === id; })[0];
                var bag = !club && G3.BAG_SKINS && G3.BAG_SKINS.filter(function (f) { return f.id === id; })[0];
                gl.setPixelRatio(1);
                gl.setSize(n, m, false);
                var asp = cam.aspect;
                if (club || bag) {
                    var was = { subject: subject, finish: finish, skin: skin, clubId: clubId };
                    if (club) { finish = club; clubId = 'iron'; if (!frameClub()) return false; showSubject('club'); }
                    else { skin = bag; if (!frameBag()) return false; showSubject('bag'); }
                    cam.aspect = n / m;
                    var k0 = fit.k;
                    fit.k *= club ? 0.92 : 0.95;
                    aimGear(cam.aspect);
                    cam.updateProjectionMatrix();
                    spin.rotation.set(0, club ? -1.05 : 0.35, 0);
                    gear.rotation.x = 0;
                    if (club && clubs.iron) clubs.iron.tick(0.4);
                    gl.render(sc, cam);
                    fit.k = k0;
                    ctx.clearRect(0, 0, n, m);
                    ctx.drawImage(canvas, 0, 0, n, m);
                    finish = was.finish; skin = was.skin; clubId = was.clubId;
                    showSubject(was.subject);
                    cam.aspect = asp;
                    return true;
                }
                var pos = cam.position.clone(), fov = cam.fov, sub = subject;
                showSubject('ball');
                // Fit the sphere to 84% of the frame: half-angle off its radius.
                var dist = 0.6;
                cam.position.set(0, 0, dist);
                cam.near = 0.1; cam.far = 20;
                cam.fov = 2 * Math.atan(C.BALL_R / 0.84 / Math.sqrt(dist * dist - C.BALL_R * C.BALL_R)) * 180 / Math.PI;
                cam.aspect = 1;
                cam.lookAt(0, 0, 0);
                cam.updateProjectionMatrix();
                plinth.visible = false;
                applyBallStyleTo(ballMesh, bundle, id, 0xffffff);
                // Turned so the sight line runs across the face, tipped a little toward the camera.
                // A ball whose marking sits elsewhere (the eight, the finger
                // holes) names its own `pose` in balls.js.
                var def = G3.ballById ? G3.ballById(id) : null;
                var pose = rot || (def && def.pose) || [0.28, -1.7];
                ballMesh.rotation.set(pose[0], pose[1], 0);
                bundle.uniforms.uGbTime.value = 1.7;
                bundle.uniforms.time.value = 1.7;
                gl.render(sc, cam);
                ctx.clearRect(0, 0, n, n);
                ctx.drawImage(canvas, 0, 0, n, n);
                plinth.visible = true;
                cam.position.copy(pos);
                cam.fov = fov;
                cam.aspect = asp;
                cam.lookAt(0, -0.02, 0);
                cam.updateProjectionMatrix();
                showSubject(sub);
                return true;
            },
            /* The Easter egg's ducks for the shop's flat celebration picture
               (game.js → drawCeleFrame): the same 3D ducks the course drops,
               drawn through `view` — the flat picture's own oblique mapping
               from effect units to its pixels — into `out` over whatever is
               already there. False when there is nothing to draw with. */
            ducks: function (fx, out, view) {
                var ctx = out && out.getContext('2d');
                if (!ctx || !duckFlock) return false;
                if (!duckStage) {
                    duckStage = { scene: new THREE.Scene(), flock: duckFlock(CELE_DUCKS), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1) };
                    var ds = duckStage.scene;
                    ds.add(duckStage.flock.shade);
                    ds.add(duckStage.flock.mesh);
                    var key = new THREE.DirectionalLight(0xfff4de, 1.05);
                    key.position.set(0.6, 1.4, 1.2);
                    ds.add(key);
                    ds.add(new THREE.HemisphereLight(0xdfeaf6, 0x3a4a2a, 0.75));
                }
                poseFlock(duckStage.flock, fx.parts);
                if (!duckStage.flock.mesh.count) return true;
                var W = out.width, H = out.height, k = view.k;
                /* The flat picture's own mapping, as a projection: x across and
                   z leaning right, y up and z coming down the frame — so the 3D
                   ducks land exactly where its flags and rings are drawn. */
                var P = duckStage.cam.projectionMatrix;
                P.set(2 * k / W, 0, 0.36 * k / W, 2 * view.cx / W - 1,
                      0, 2 * k / H, -0.56 * k / H, 1 - 2 * view.gy / H,
                      0, -0.02, -0.07, 0,
                      0, 0, 0, 1);
                duckStage.cam.projectionMatrixInverse.copy(P).invert();
                gl.setPixelRatio(1);
                gl.setSize(W, H, false);
                sized = true;
                gl.setClearColor(0x000000, 0);
                gl.render(duckStage.scene, duckStage.cam);
                ctx.drawImage(canvas, 0, 0, W, H);
                return true;
            },
            dispose: function () {
                ballMesh.geometry.dispose();
                plinth.geometry.dispose();
                turfMat.dispose();
                bundle.phong.dispose();
                if (bundle.glass !== bundle.phong) bundle.glass.dispose();
                if (bundle.voidMat !== bundle.phong) bundle.voidMat.dispose();
                Object.keys(clubs).forEach(function (k) { clubs[k].dispose(); });
                if (bagShow) bagShow.dispose();
                gl.dispose();
            }
        };
        return api;
    }

    /* Where the top of the flag is on the screen, in the canvas's CSS
       pixels, for game.js's pin tag (the owner, on the forge's maps:
       "couldn't see where the hole was … show where the flag is by some
       means"). `ahead` is false when it is behind the camera; then x, y are
       the direction to it, mirrored, so an arrow at the edge still points
       the right way round. Null before a hole is built. */
    var _pinPt = null;
    function pinScreen() {
        if (!R.pin || !R.camera || !R.renderer) return null;
        if (!_pinPt) _pinPt = new THREE.Vector3();
        var el = R.renderer.domElement, w = R.cssW || el.clientWidth, h = R.cssH || el.clientHeight;
        _pinPt.set(0, R.pin.userData.top, 0);
        R.pin.localToWorld(_pinPt);
        var dist = R.camera.position.distanceTo(_pinPt);
        _pinPt.project(R.camera);
        var ahead = _pinPt.z < 1;
        var nx = ahead ? _pinPt.x : -_pinPt.x, ny = ahead ? _pinPt.y : -_pinPt.y;
        return { x: (nx + 1) / 2 * w, y: (1 - ny) / 2 * h, w: w, h: h, ahead: ahead, dist: dist };
    }

    /* Any world point on the screen, in the canvas's CSS pixels, for
       game.js's shot tag over the ball. Same shape as pinScreen. */
    var _scrPt = null;
    function screenAt(x, y, z) {
        if (!R.camera || !R.renderer) return null;
        if (!_scrPt) _scrPt = new THREE.Vector3();
        var el = R.renderer.domElement, w = R.cssW || el.clientWidth, h = R.cssH || el.clientHeight;
        _scrPt.set(x, y, z).project(R.camera);
        return { x: (_scrPt.x + 1) / 2 * w, y: (1 - _scrPt.y) / 2 * h, w: w, h: h, ahead: _scrPt.z < 1 };
    }

    G3.render = {
        // The machines answering the ball (game.js handleEvents). `bumped` was
        // written on the inside object and never handed out, so the Parlour's
        // bumpers never flashed when struck, until v1.277.0.
        bumped: R.bumped,
        sprung: R.sprung,
        // Leaf-card bushes for life.js's shrubs (v1.358.0) and shared GPU sway
        // for life.js's wildflowers, fescue and heather.
        leafBushes: function (group, list) { return R.leafBushes(group, list); },
        addWorldSway: DW.addWorldSway,
        grassLift: DW.grassLift,
        // How tall a kind of grass stands on the hole being played (setGrass).
        discLift: DW.discLift,
        grassHeight: function (kind) { return DW.SHELL_HEIGHT[kind] || 0; },
        pinScreen: pinScreen,
        // Which way the lens looks over the ground, as an aim yaw.
        viewYaw: function () { var e = R.camera.matrixWorld.elements; return Math.atan2(-e[8], -e[10]); },
        screenAt: screenAt,
        camSettled: camSettled,
        cupTurnRate: cupTurnRate,
        turnLimits: turnLimits,
        setBallColour: setBallColour,
        setBallStyle: setBallStyle,
        createBallPreview: createBallPreview,
        init: init,
        claimGL: claimGL,
        resize: resize,
        buildHole: buildHole,
        warmPrograms: warmPrograms,
        // The gravity fold, for the suite: whether the hole is folded, and where a net point is drawn.
        get fold() { return R.fold; },
        foldPoint: foldPoint,
        frame: frame,
        hitAt: hitAt,
        splashAt: splashAt,
        swallowAt: DW.swallowAt,
        emberAt: emberAt,
        sandAt: sandAt,
        groundAt: groundAt,
        knockAt: knockAt,
        sinkAt: sinkAt,
        shakePin: function (k) { R.pinShake = Math.max(R.pinShake || 0, Math.min(1, k)); },
        celebrate: celebrate,
        setCelebration: setCelebration,
        setTrail: setTrail,
        stopCelebration: stopCelebration,
        celebrating: celebrating,
        divot: divot,
        punch: punch,
        setCam: setCam,
        startDive: startDive,
        dropTo: dropTo,
        // The next shot's whole path (game.js pathOf), for planCam.
        shotPath: function (p) { R.plan = p && p.n > 2 ? p : null; },
        // The camera director's shot (director.js): start one, settle it on the next address, and its heading as an aim.
        direct: direct,
        trackRest: trackRest,
        trackYaw: trackYaw,
        get tracking() { return !!R.dirMove; },
        markDrop: markDrop,
        lineCam: lineCam,
        setWindup: setWindup,
        startLap: startLap,
        stopLap: stopLap,
        diving: diving,
        startFlyover: startFlyover,
        skipFlyover: skipFlyover,
        wipe: wipe,
        flying: flying,
        startReplay: startReplay,
        cutReplay: cutReplay,
        stopReplay: stopReplay,
        replayDrop: replayDrop,
        replaying: replaying,
        cycleView: cycleView,
        viewLabel: viewLabel,
        enterFlight: enterFlight,
        exitFlight: exitFlight,
        setLock: setLock,
        fitPitch: fitPitch,
        setWaterQuality: setWaterQuality,
        setGreenGrid: setGreenGrid,
        get greenGrid() { return R.greenGridOn !== false; },
        setQuality: setQuality,
        get quality() { return R.quality; },
        setFpsCap: setFpsCap,
        get fpsCap() { return R.fpsCap || 0; },
        // Auto's rung, 0 = sharpest (CONFIG.QUALITY_AUTO); null under a named preset.
        get autoStep() { return R.quality === 'auto' && R.autoStep !== undefined ? R.autoStep : null; },
        setAutoStep: setAutoStep,
        govFeed: govFeed,
        govRelease: govRelease,
        setLive: setLive,
        get liveWanted() { return liveWanted(); },
        get live() { return !!R.live; },
        get prettyWater() { return R.prettyWater; },
        cam: R.cam,
        // The bag picks against these, and nothing else needs them.
        pickAt: function (nx, ny) {
            return G3.bag ? G3.bag.pick(nx, ny, R.camera, R.scene) : null;
        },
        state: R,
        updateLOD: DW.updateLOD,
        overFog: overFog,
        THEMES: G3.THEMES,
        // What the HUD needs to name the sky it is standing under.
        get weather() { return R.weather; },
        /* The live camera as a driver sees it (the flight camera's trace and
           its test): where the eye is, the lens, the bank, and the chase. */
        get camLook() {
            var c = R.camera, ch = R.chase;
            return c ? { x: c.position.x, y: c.position.y, z: c.position.z, fov: c.fov, roll: R.cam.roll || 0,
                chase: ch ? { fly: !!ch.fly, k: ch.fly ? ch.fly.k : null, w: ch.w, out: ch.out, near: ch.fly ? ch.fly.near : 0 } : null } : null;
        }
    };

})(window.G3);
