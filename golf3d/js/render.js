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
    DW.celebrating = celebrating;
    DW.bayEye = bayEye;
    DW.bayLook = bayLook;
    DW.keptOff = keptOff;
    DW.burst = burst;
    DW.celeLenses = celeLenses;
    DW.sunShadowBounds = sunShadowBounds;
    DW.inSunBox = inSunBox;
    DW.updateCullChunks = updateCullChunks;
    DW.buildInstancedChunks = buildInstancedChunks;
    DW.fuse = fuse;
    DW.castInstanced = castInstanced;
    DW.registerCull = registerCull;
    DW.smallNormals = smallNormals;
    DW.updateInstCull = updateInstCull;
    DW.mergeStaticGroup = mergeStaticGroup;
    DW.mergePlacedGeos = mergePlacedGeos;
    DW.stand = stand;
    DW.foldMats = foldMats;
    DW.roundRailGeo = roundRailGeo;
    DW.addSails = addSails;
    DW.waterMaterial = waterMaterial;
    DW.autoRung = autoRung;
    DW.addressAt = addressAt;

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
        /* …and the map has no edge to see: over its outer tenth the shadow
           fades into plain light (over less of its depth), so on a real
           course, where the map travels with the ball (followSun), a shade
           grows in at the far side instead of appearing. */
        body.push('      vec2 g3In = min( shadowCoord.xy, 1.0 - shadowCoord.xy );',
            '      float g3Fade = smoothstep( 0.0, 0.1, min( g3In.x, g3In.y ) ) * smoothstep( 0.0, 0.03, min( shadowCoord.z, 1.0 - shadowCoord.z ) );',
            '      shadow = mix( 1.0, shadow, g3Fade );');
        THREE.ShaderChunk.shadowmap_pars_fragment = src.slice(0, a) + body.join('\n') + '\n    ' + src.slice(b);
        cloudShadeChunk();
        return true;
    }

    /* The shade of the clouds, drifting over the course with them: soft patches
       some tens of metres across that take part of the sun, and only the sun.
       It is spliced in where three.js asks whether a point is in shadow, so
       everything that takes a shadow takes this too, without a second light, a
       texture or a pass.

       `g3Cloud` is one plain object shared by every material: x, y how far
       the clouds have drifted, z how much of the sun they take (0 skips the
       sum), w one over their size. It has to be a plain object: three.js
       copies a Vector4 for each material and passes an unknown object on as
       it is. */
    var cloudU = { x: 0, y: 0, z: 0, w: 0.045 };
    function cloudShadeChunk() {
        var SC = THREE.ShaderChunk, L = THREE.ShaderLib;
        ['lambert', 'phong', 'standard', 'physical', 'toon', 'shadow'].forEach(function (k) {
            if (L[k]) L[k].uniforms.g3Cloud = { value: cloudU };
        });
        SC.shadowmap_pars_vertex = SC.shadowmap_pars_vertex.replace('#ifdef USE_SHADOWMAP',
            '#ifdef USE_SHADOWMAP\n\tvarying vec2 vG3Cloud;');
        // What stands high is shaded by the cloud its own ground is under.
        SC.shadowmap_vertex = SC.shadowmap_vertex.replace('#ifdef USE_SHADOWMAP',
            '#ifdef USE_SHADOWMAP\n\tvG3Cloud = worldPosition.xz;');
        var src = SC.shadowmap_pars_fragment, at = src.lastIndexOf('#endif');
        SC.shadowmap_pars_fragment = src.slice(0, at).replace('#ifdef USE_SHADOWMAP',
            '#ifdef USE_SHADOWMAP\n\tvarying vec2 vG3Cloud;\n\tuniform vec4 g3Cloud;') + [
            SH.LATTICE.replace('latticeNoise', 'g3CloudNoise'),
            'float g3CloudShade() {',
            '  if ( g3Cloud.z < 0.004 ) return 1.0;',
            '  vec2 q = vG3Cloud * g3Cloud.w + g3Cloud.xy;',
            '  q += 0.35 * sin( q.yx * 2.3 + vec2( 0.7, 2.1 ) );',
            '  float n = g3CloudNoise( q + 40.0 ) * 0.72 + g3CloudNoise( q * 2.7 + 71.3 ) * 0.28;',
            '  return 1.0 - g3Cloud.z * smoothstep( 0.46, 0.70, n );',
            '}'
        ].join('\n') + '\n' + src.slice(at);
        SC.shadowmask_pars_fragment = SC.shadowmask_pars_fragment.replace('return shadow;',
            '#ifdef USE_SHADOWMAP\n\tshadow *= g3CloudShade();\n\t#endif\n\treturn shadow;');
    }

    /* How much sun a day has, against how much sky. Out of doors the shade is
       lit by the sky alone, a fifth to a third of what the sun puts on the
       ground; at the numbers the themes were drawn with the two were nearly
       even, so nothing had a bright side and trees stood on the grass like
       cut paper. A clear day moves the light from the sky to the sun, an
       overcast one keeps it. Not after dark or indoors (`stars`, `cloudLum`):
       those have lights of their own. */
    DW.sunBalance = sunBalance;
    function sunBalance(theme, weather) {
        if (theme.stars || theme.cloudLum || R.placed) return { sun: 1, sky: 1, day: 0 };
        var d = Math.max(0, Math.min(1, (weather.sun - 0.2) / 0.85));
        // A low sun only grazes the ground, which then lives on the sky's light:
        // more of it, but on the real courses, whose evenings have their own (`lift`).
        if (weather.low) return { sun: 1 + 0.17 * d, sky: weather.lift ? 1 : 1.5, day: d * 0.4 };
        return { sun: 1 + 0.42 * d, sky: 1 - 0.18 * d, day: d };
    }
    function syncClouds(theme, weather) {
        var day = sunBalance(theme, weather).day, c = weather.cloud || 0;
        // A clear day has a few, a fair one the most, a closed sky none.
        cloudU.z = day * 0.62 * Math.max(0, Math.min(1, c * 2.6)) * (1 - Math.max(0, Math.min(1, (c - 0.6) / 0.3)));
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

    /* What is mostly behind something else is drawn after it. Three.js sorts
       solid things by program and material, which happened to draw the sky
       first, then the ground, then the grass from the roots up: every pixel
       of a fairway worked out the clouds, the pad and up to five layers of
       grass that the next one covered. Nearest first, the depth test throws
       those away before their shaders run, and the picture is the same one.
       A quarter off a frame of Sveg 1 (v1.451.0). A tablet's chip hides
       covered pixels by itself, but not behind a cut-out, which is what all
       the grass is. */
    var DRAW_LATE = DW.DRAW_LATE = { shells: 1, ground: 1.5, sky: 1.9 };

    function syncShellLayers() {
        var want = DW.shellCountFor(), i, sh;
        for (i = 0; i < R.shells.length; i++) {
            sh = R.shells[i];
            if (sh && sh.mesh && sh.layer !== undefined) {
                sh.mesh.visible = sh.layer < want && !keptOff(sh.mesh);
            }
        }
        if (R.bladeState) {
            DW.repackGrassBlades(R.bladeState.cx, R.bladeState.cz, DW.bladeBudgetFor());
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
        canvas.addEventListener('webglcontextrestored', afterLoss);
        R.renderer.setPixelRatio(R.dprSet = DW.dprFor());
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
        if (G3.groundfx) G3.groundfx.build(R.scene, R);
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
        R.renderer.setPixelRatio(R.dprSet = DW.dprFor());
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
        moon: 30, melon: 31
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
        } else if (modeName === 'melon') {
            bundle.phong.shininess = 46;
            bundle.phong.specular.setHex(0x6a7466);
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
        DW.buildFigure(R.scene);
        DW.buildRoots(R.scene);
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

    /* The lines behind a moving ball (trails.js says what they are; drawTrail
       lays them out): up to TRAIL_STRANDS of them, each a ribbon turned to face
       the camera at every sample, fading with *time* rather than sample count,
       so a trail is the same length on a phone at 30 fps as at 120 and a slow
       putt leaves a short one where a drive leaves a long one.

       Built once with the course and always in the scene — collapsed off the
       world when idle — so its program is compiled up front rather than on
       the first strike (shader-tests → "Nothing is compiled while a hole is
       played"). */
    var TRAIL_STRANDS = 5;                  // trails.js draws no trail with more
    function buildTrail() {
        var n = C.TRAIL, i, j;
        var g = new THREE.BufferGeometry();
        var idx = [];
        for (j = 0; j < TRAIL_STRANDS; j++) {
            for (i = 0; i < n - 1; i++) {
                var v = (j * n + i) * 2;
                idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
            }
        }
        g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * TRAIL_STRANDS * 6).fill(-9999), 3));
        g.setAttribute('paint', new THREE.Float32BufferAttribute(new Float32Array(n * TRAIL_STRANDS * 8), 4));
        g.setAttribute('edge', new THREE.Float32BufferAttribute(new Float32Array(n * TRAIL_STRANDS * 4), 2));
        g.setIndex(idx);
        g.setDrawRange(0, 6);   // one triangle pair, off the world: see clearTrail
        R.trail = new THREE.Mesh(g, overSky(new THREE.ShaderMaterial({
            uniforms: { uOcc: { value: 1 } },
            vertexShader: TRAIL_VS, fragmentShader: TRAIL_FS, side: THREE.DoubleSide
        })));
        R.trail.frustumCulled = false;
        R.trail.renderOrder = 2;
        // The samples, newest first once read round from trailAt: where, when
        // (R.clock), and how fast the ball was going there.
        R.trailPts = new Float32Array(n * 3);
        R.trailT = new Float64Array(n);
        R.trailV = new Float32Array(n);
        // How far along the shot (trails.js `pace`), and the ground under it if it was rolling.
        R.trailS = new Float32Array(n);
        R.trailF = new Float32Array(n);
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
        R.trailMatter = celeCloud(TRAIL_MATTER, false);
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
        if (!parts.length && !R.trailLight.geometry.drawRange.count && !R.trailMatter.geometry.drawRange.count) return;
        fillCloud(R.trailLight, parts, true, 1, TRAIL_LIGHT);
        fillCloud(R.trailMatter, parts, false, 1, TRAIL_MATTER);
    }

    var _tA = null, _tB = null, _tC = null, _tD = null, _tE = null;
    // `floor`: the ground under a rolling ball, or null in the air.
    function pushTrail(x, y, z, speed, floor) {
        var n = C.TRAIL, was = R.trailAt, prev = (was - 1 + n) % n, k = was * 3, way = 0;
        /* A quick screen draws twice as often as the ring is long enough for:
           the newest sample rides on the ball until it is TRAIL_LOOK.STEP old. */
        if (!(R.trailN > 1 && R.clock - R.trailT[prev] < C.TRAIL_LOOK.STEP)) {
            R.trailAt = (was + 1) % n;
            if (R.trailN < n) R.trailN++;
        } else { was = prev; k = was * 3; }
        var j = R.trailAt * 3;
        if (R.trailN > 1 && G3.trails) {
            var dx = x - R.trailPts[k], dy = y - R.trailPts[k + 1], dz = z - R.trailPts[k + 2];
            var far = Math.sqrt(dx * dx + dy * dy + dz * dz) / (C.BALL_R * R.trailW);
            if (far > 400) R.trailN = 1;        // put down somewhere else, not hit there
            else way = R.trailS[was] + G3.trails.pace(far, R.clock - R.trailT[was]);
        }
        R.trailPts[j] = x; R.trailPts[j + 1] = y; R.trailPts[j + 2] = z;
        R.trailT[R.trailAt] = R.clock;
        R.trailV[R.trailAt] = speed;
        R.trailS[R.trailAt] = way;
        R.trailF[R.trailAt] = floor === null || floor === undefined ? -1e9 : floor;
        drawTrail(C.TRAIL_LOOK);
    }

    /* The trail's lines, laid out from the samples for this frame's camera:
       trails.js says where each strand runs beside the ball's way, how wide
       it is and what colour (`strand`), and here it is turned to the camera.
       A line never gets thinner than PX pixels; it gets fainter instead, or it
       would break into dashes down the fairway. */
    function drawTrail(T) {
        if (!G3.trails) return;
        if (!_tA) { _tA = new THREE.Vector3(); _tB = new THREE.Vector3(); _tC = new THREE.Vector3(); _tD = new THREE.Vector3(); _tE = new THREE.Vector3(); }
        var n = C.TRAIL, pts = R.trailPts, cam = R.camera, geo = R.trail.geometry;
        var pos = geo.attributes.position.array, col = geo.attributes.paint.array, edge = geo.attributes.edge.array;
        var st = G3.trails.style(R.trailId), life = st.life, unit = C.BALL_R * R.trailW;
        // In the neon world the free White Line is magenta.
        var neon = R.glow && R.trailId === 'trail-classic';
        var look = cam.matrixWorld.elements, ey = cam.position;
        // World units a pixel covers, a unit from the eye.
        var perPx = 2 * Math.tan(cam.fov * Math.PI / 360) / (R.cssH || 800);
        var m = 0, k, j, s, sp, sn, f, o, c, w, a, q, h, x, y, z, up;
        while (m < R.trailN && R.clock - R.trailT[(R.trailAt - m + n) % n] < life) m++;
        if (m < 2 || !st.strands) { parkTrail(); return; }
        for (k = 0; k < m; k++) {
            s = (R.trailAt - k + n) % n;
            f = 1 - (R.clock - R.trailT[s]) / life;
            // Along the way: from the next-older sample to the next-newer.
            sp = k + 1 < R.trailN ? (s - 1 + n) % n : s;
            sn = k > 0 ? (s + 1) % n : s;
            _tA.set(pts[sn * 3] - pts[sp * 3], pts[sn * 3 + 1] - pts[sp * 3 + 1], pts[sn * 3 + 2] - pts[sp * 3 + 2]);
            if (_tA.lengthSq() < 1e-12) _tA.set(1, 0, 0); else _tA.normalize();
            // Beside it on the level, and up square to it.
            _tD.set(-_tA.z, 0, _tA.x);
            if (_tD.lengthSq() < 1e-6) _tD.set(1, 0, 0); else _tD.normalize();
            _tE.crossVectors(_tD, _tA);
            var depth = Math.max(0.05, -((pts[s * 3] - ey.x) * look[8] + (pts[s * 3 + 1] - ey.y) * look[9] + (pts[s * 3 + 2] - ey.z) * look[10]));
            var least = T.PX * 0.5 * perPx * depth;
            // A putt's is a fainter line than a drive's.
            var strength = Math.min(1, Math.max(T.SLOW, R.trailV[s] / T.FULL_SPEED));
            for (j = 0; j < st.strands; j++) {
                c = G3.trails.strand(R.trailId, j, f, R.clock, R.trailS[s], R.trailT[s]);
                x = pts[s * 3] + (_tD.x * c[5] + _tE.x * c[6]) * unit;
                y = pts[s * 3 + 1] + (_tD.y * c[5] + _tE.y * c[6]) * unit;
                z = pts[s * 3 + 2] + (_tD.z * c[5] + _tE.z * c[6]) * unit;
                w = c[3] * unit; a = c[4] * strength; h = c[7] * unit;
                if (y < R.trailF[s] + w) y = R.trailF[s] + w;      // a line that sags lies on the ground
                if (!h && w < least) { a *= Math.max(0.3, w / least); w = least; }
                o = (j * n + k) * 2;
                if (h) {
                    // A curtain, hung up from the line.
                    q = o * 3;
                    pos[q] = pos[q + 3] = x; pos[q + 1] = y; pos[q + 4] = y + h; pos[q + 2] = pos[q + 5] = z;
                    edge[o * 2] = 0; edge[o * 2 + 2] = 1; edge[o * 2 + 1] = edge[o * 2 + 3] = 1;
                } else {
                    _tB.set(ey.x - x, ey.y - y, ey.z - z);
                    _tC.crossVectors(_tA, _tB);
                    up = _tC.length();
                    if (up < 1e-6) _tC.set(0, 0, 0); else _tC.multiplyScalar(w / up);
                    q = o * 3;
                    pos[q] = x + _tC.x; pos[q + 1] = y + _tC.y; pos[q + 2] = z + _tC.z;
                    pos[q + 3] = x - _tC.x; pos[q + 4] = y - _tC.y; pos[q + 5] = z - _tC.z;
                    edge[o * 2] = 1; edge[o * 2 + 2] = -1; edge[o * 2 + 1] = edge[o * 2 + 3] = 0;
                }
                q = o * 4;
                if (neon) { col[q] = 1.2; col[q + 1] = 0.25; col[q + 2] = 1.1; }
                else { col[q] = c[0]; col[q + 1] = c[1]; col[q + 2] = c[2]; }
                col[q + 3] = a;
                col[q + 4] = col[q]; col[q + 5] = col[q + 1]; col[q + 6] = col[q + 2]; col[q + 7] = a;
            }
        }
        // What is left of each strand's room is folded up on its last point.
        for (j = 0; j < st.strands; j++) {
            q = ((j * n + m - 1) * 2) * 3;
            for (k = (j * n + m) * 6; k < (j * n + n) * 6; k += 3) {
                pos[k] = pos[q]; pos[k + 1] = pos[q + 1]; pos[k + 2] = pos[q + 2];
            }
        }
        q = ((R.trailAt - m + 1 + n) % n) * 3; k = R.trailAt * 3;
        R.trailLen = st.ground === false ? 0 : Math.hypot(pts[q] - pts[k], pts[q + 1] - pts[k + 1], pts[q + 2] - pts[k + 2]);
        R.trail.material.uniforms.uOcc.value = st.occ;
        geo.setDrawRange(0, ((st.strands - 1) * (n - 1) + m - 1) * 6);
        geo.attributes.position.needsUpdate = geo.attributes.paint.needsUpdate = geo.attributes.edge.needsUpdate = true;
    }

    /* Idle, it is still one triangle pair, parked far off the world — never
       an empty draw, which could leave its program uncompiled until the first
       strike of the round. */
    function clearTrail() {
        R.trailN = 0;
        parkTrail();
    }
    function parkTrail() {
        R.trailLen = 0;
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

       A ribbon turned to face the camera every frame and shaded as a thread:
       as wide as one in the world (WIDE), so it thins with distance (the
       owner, 2026-12-25: "a bit more subtle and like an actual 3d line"),
       but between PX_MIN and PX_MAX pixels, so a drive that has gone a long
       way is still a line and one beside the lens is not a plank.
       It stays drawn while the ball runs out
       and fades once it has stopped. Built with the hole's other furniture
       and drawn from the first frame (a degenerate pair when there is no
       shot), so its program is compiled with the hole, never mid-shot. */
    function buildTracer() {
        // Room for the round corners and the breaks as well as the points.
        var n = C.TRACER.MAX + TR_SPARE, i, a, idx = [];
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 6), 3));
        g.setAttribute('alpha', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 1));
        g.setAttribute('wide', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 1));
        g.setAttribute('lit', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 1));
        var side = new Float32Array(n * 2);
        for (i = 0; i < n; i++) { side[i * 2] = 1; side[i * 2 + 1] = -1; }
        g.setAttribute('side', new THREE.BufferAttribute(side, 1));
        for (i = 0; i < n - 1; i++) { a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        g.setIndex(idx);
        R.tracer = new THREE.Mesh(g, new THREE.ShaderMaterial({
            uniforms: { col: { value: new THREE.Color(C.TRACER.COLOR) }, fade: { value: 0 },
                uBall: { value: new THREE.Vector3() }, uR: { value: 0 }, uClear: { value: C.TRACER.CLEAR } },
            vertexShader: [
                'attribute float alpha; attribute float side; attribute float wide; attribute float lit; uniform vec3 uBall;',
                'varying float vA; varying float vS; varying float vW; varying float vL; varying vec3 vP;',
                'void main() { vP = position - uBall; vA = alpha; vS = side; vW = wide; vL = lit; vec4 v = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * v;',
                // Tested a little nearer than it is, or the blades of a fairway cut a line lying on it to pieces.
                '  if (v.z < -0.1) { v.xyz *= 1.0 - min(0.03 / -v.z, 0.3); vec4 n = projectionMatrix * v; gl_Position.z = n.z / n.w * gl_Position.w; } }'
            ].join('\n'),
            fragmentShader: [
                'uniform vec3 col, uBall; uniform float fade, uR, uClear; varying float vA; varying float vS; varying float vW; varying float vL; varying vec3 vP;',
                // It comes in over uClear radii from the ball, and nothing of it is drawn across the ball, from any side.
                'float clearOfBall() { if (uR <= 0.0) return 1.0; vec3 eye = cameraPosition - uBall, to = normalize(vP - eye);',
                '  return smoothstep(1.0, uClear, length(vP) / uR) * smoothstep(1.0, 1.25, length(eye - to * dot(eye, to)) / uR); }',
                // The edge pixel is a soft one: a line two pixels wide with hard edges is one here and three there.
                // Round: lit on the side towards the sun, in shade on the other.
                'void main() { float up = 0.55 * vL + 0.83 * sqrt(max(0.0, 1.0 - vS * vS));',
                '  gl_FragColor = vec4(col * mix(0.50, 1.0, clamp(up, 0.0, 1.0)), vA * fade * clearOfBall() * clamp((1.0 - abs(vS)) * vW, 0.0, 1.0)); }'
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

    /* A putt or a chip leaves its whole line, the roll too. A chip's follows
       the ball all the way; a putt's comes once the ball has stopped: the
       owner did not like a white line running after a putt (v1.302.0), and on
       2026-12-22 asked for one "afterward … thinner like that in long golf
       shots". Told at the strike, from where it was
       struck: the club in hand is another by the time it stops. */
    function shortLine(world) {
        var cup = world.hole.cup, o = world.origin;
        return R.aimClub === 'putter' || !!cup &&
            Math.hypot(o.x - cup.x, o.z - cup.z) * G3.distance.scale(world.hole) < C.TRACER.SHORT.FROM;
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
        var struck = world.moving && !R.tracerGo;
        R.tracerGo = world.moving;
        if (struck) R.tracerShort = !bay && shortLine(world);
        var short = R.tracerShort;
        if (short ? struck : world.moving && !R.tracerOn && !world.firstLand && !world.grounded &&
            (!pts.length || R.tracerHold > 0 || !R.wasMoving)) {
            pts.length = 0;
            R.tracerHold = 0;
            // A putt is on the ground from the strike, though it may hop at the cup.
            R.tracerPutt = short && R.aimClub === 'putter';
            if (bay) pts.push(b.x, b.y, b.z);
            else pts.push(world.origin.x, b.y, world.origin.z);
            R.tracerOn = true;
            R.tracerTouch = 0;      // how many touchdowns are in the line
            R.tracerIn = false;     // nor has the ball dropped
        }
        var head = null;
        if (R.tracerOn) {
            /* The ball's own path to where it stops, hops and all, and never
               touched up afterwards. The ball is drawn up to one step of the
               physics behind it, so a touchdown in the last step has not been
               reached yet and waits a frame; any other goes in before this
               frame's ball. Without them the foot of a bounce was cut off
               wherever the frames happened to fall. */
            var hits = world.touches || [], hit, done = !world.moving;
            while (!R.tracerIn && R.tracerTouch < hits.length && (done || hits[R.tracerTouch].t < world.time - C.SIM_DT * TR_LATE)) {
                hit = hits[R.tracerTouch++];
                addPoint(pts, hit.x, bay ? hit.y : rollY(world, hit, hit.y), hit.z);
            }
            // On the simulator's screen it is the flight and one bounce.
            if (bay && (R.tracerTouch > 1 || R.tracerTouch && world.grounded)) done = true;
            // The line of a ball that is in ends where it dropped, not where it rattled.
            else if (!R.tracerIn) {
                var down = !bay && (R.tracerPutt || R.tracerTouch || world.grounded), y = down ? rollY(world, b, world.ball.y) : b.y;
                // A hop is a hop, but a ball chattering along the turf is rolling.
                if (down) y += Math.max(0, b.y - y - C.BALL_R * R.look);
                last = pts.length - 3;
                var dx = b.x - pts[last], dy = y - pts[last + 1], dz = b.z - pts[last + 2], step = down ? T.ROLL : T.STEP;
                // Points far apart cut the corner of a ball off the pin or round the lip.
                var cup = world.hole.cup;
                if (down && cup && Math.hypot(b.x - cup.x, b.z - cup.z) < T.FINE * G3.holeR(world.hole)) step = Math.min(step, T.ROLL * 0.4);
                if (done || world.holed || dx * dx + dy * dy + dz * dz > step * step) addPoint(pts, b.x, y, b.z);
                if (world.holed) R.tracerIn = true;
                else if (!done) { head = R.tracerHead || (R.tracerHead = new THREE.Vector3()); head.set(b.x, y, b.z); }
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
            u.value = 1 - DW.smooth01((R.tracerHold - (short ? T.SHORT.HOLD : T.HOLD)) / T.FADE);
            if (u.value <= 0) { clearTracer(); return; }
        }
        // A putt's line is not seen till it has stopped.
        R.tracerRoll = !short || !R.tracerPutt ? 1 : world.moving ? 0 : DW.smooth01(R.tracerHold / T.SHORT.IN);
        // In the bay the ball is in the room and the line on the screen.
        var tu = R.tracer.material.uniforms;
        tu.uBall.value.copy(R.ball.position); tu.uR.value = bay ? 0 : C.BALL_R * (R.look || 1);
        drawTracer(head);
    }

    // Full, every other point of the older half goes: the line only gets coarser far back.
    function addPoint(pts, x, y, z) {
        if (pts.length >= (C.TRACER.MAX - 2) * 3) {
            var half = Math.floor(pts.length / 6), i, k = 3;
            for (i = 3; i < pts.length; i += i < half * 3 ? 6 : 3) { pts[k++] = pts[i]; pts[k++] = pts[i + 1]; pts[k++] = pts[i + 2]; }
            pts.length = k;
        }
        pts.push(x, y, z);
    }

    /* The height the ball is drawn at when it lies on the turf there; `y` is
       the physics ball's. The line rolls along this and is never moved again.
       From v1.505 a chip's hops were left out of it and its roll was flattened
       once the ball had stopped, which read as a second line in place of the
       first (the owner, 2026-12-25: "One line before rest then a new one
       afterwards"; and "tracking … can be improved during bounces"). */
    function rollY(world, at, y) {
        var hole = world.hole, up = C.BALL_R * R.look;
        var lie = P.surfaceUnder(hole, at.x, at.z, y + P.stepUp(hole));
        if (!lie) return at.y;
        // Over the hole it goes straight across at the rim.
        if (lie.pad.kind === 'cup') return (R.cupTop === undefined ? hole.cup.y : R.cupTop) + up;
        if (G3.realHole(hole)) up += turfLift(lie, at.x, at.z);
        return lie.y + up;
    }

    /* Drawn in the picture rather than in the world: each point is put
       through the camera, the ribbon is laid out across the line as it lies
       on the screen, and carried back out to the point's own depth. So its
       edges are clean however the path is foreshortened. Points
       nearer than MIN_PX to the last are left out (two almost on top of each
       other, as at a landing, have no direction, and pinched or twisted it),
       and a sharp corner is turned as a round one. */
    var TR_SPARE = 160, TR_MIN_PX = 3, TR_DEEP = 0.02, TR_LATE = 0.5;
    var _trP = new THREE.Vector3(), _trX = new THREE.Vector3(), _trY = new THREE.Vector3(), _trL = new THREE.Vector3(), _trS = [];
    function drawTracer(head) {
        var T = C.TRACER, pts = R.tracerPts, cam = R.camera, geo = R.tracer.geometry;
        var n = pts.length / 3 + (head ? 1 : 0), i, k, q, m = 0;
        if (n < 2) { geo.setDrawRange(0, 6); return; }
        cam.updateMatrixWorld();
        var pos = geo.attributes.position.array, al = geo.attributes.alpha.array, wd = geo.attributes.wide.array, room = al.length / 2;
        var perPx = 2 * Math.tan(cam.fov * Math.PI / 360) / Math.max(1, R.cssH || R.renderer.domElement.clientHeight || 600);
        _trX.setFromMatrixColumn(cam.matrixWorld, 0); _trY.setFromMatrixColumn(cam.matrixWorld, 1);
        /* On a real course the camera rides a few units behind a life-size
           ball, and 2.5–5 units of fade (14–28 m) hid the whole line from it
           (v1.423.0); there it fades inside REAL_NEAR. */
        var near = R.tracerShort ? T.SHORT.NEAR : G3.sizes(R.hole).tracerNear;
        var ballR = C.BALL_R * (R.look || 1), lit = geo.attributes.lit.array;
        // Where the light comes from across the picture, mostly from above.
        _trL.copy(R.sunDir || cam.up).transformDirection(cam.matrixWorldInverse);
        _trL.set(_trL.x, Math.abs(_trL.y) + 0.6, 0).normalize();
        for (i = 0; i < n; i++) {
            if (i >= pts.length / 3) _trP.copy(head); else _trP.set(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]);
            q = _trS[m] || (_trS[m] = {});
            q.x = _trP.x; q.y = _trP.y; q.z = _trP.z;
            var dist = _trP.distanceTo(cam.position), s = i / (n - 1);
            _trP.applyMatrix4(cam.matrixWorldInverse);
            q.d = -_trP.z;
            q.cut = q.d < TR_DEEP;                          // behind the eye
            q.sx = _trP.x / (q.d * perPx); q.sy = _trP.y / (q.d * perPx);
            /* It goes out near the lens: a flight that has passed over the
               eye, or a line from the ball the camera is standing over, is a
               beam across the picture rather than a line in it. A flight
               also comes up out of the turf at the strike; a short shot's
               line is as clear at one end as at the other. */
            q.a = T.ALPHA * (R.tracerShort ? 1 : Math.min(1, 0.35 + s * 2.2)) * DW.smooth01((dist - near) / near) * R.tracerRoll;
            /* A thread in the world, so it is thinner the further off it goes,
               down to what a screen can draw; from there it goes fainter. */
            var px = T.WIDE * ballR / (perPx * Math.max(q.d, TR_DEEP)), fit = Math.max(T.PX_MIN, Math.min(T.PX_MAX, px));
            q.w = fit + 0.5;
            // Behind a bought trail the line starts where the trail ends, not down the middle of it.
            if (R.trailLen) q.a *= DW.smooth01((Math.hypot(q.x - R.ball.position.x, q.y - R.ball.position.y, q.z - R.ball.position.z) / R.trailLen - 0.6) / 0.5);
            q.a *= Math.max(T.FAR, Math.min(1, Math.sqrt(px / fit)));
            if (m && !q.cut && !_trS[m - 1].cut && Math.hypot(q.sx - _trS[m - 1].sx, q.sy - _trS[m - 1].sy) < TR_MIN_PX) {
                if (i < n - 1 || m < 2) continue;
                // The last point always counts: it takes the place of the one it crowds.
                _trS[m] = _trS[m - 1]; _trS[m - 1] = q;
                continue;
            }
            m++;
        }
        k = 0;
        function pair(c, nx, ny, a) {
            if (k >= room) return;
            var w = Math.min(T.MAX_W, c.w * perPx * Math.max(c.d, 0)), j = k * 6;
            var ox = (_trX.x * nx + _trY.x * ny) * w, oy = (_trX.y * nx + _trY.y * ny) * w, oz = (_trX.z * nx + _trY.z * ny) * w;
            pos[j] = c.x + ox; pos[j + 1] = c.y + oy; pos[j + 2] = c.z + oz;
            pos[j + 3] = c.x - ox; pos[j + 4] = c.y - oy; pos[j + 5] = c.z - oz;
            al[k * 2] = al[k * 2 + 1] = a;
            wd[k * 2] = wd[k * 2 + 1] = c.w;
            lit[k * 2] = nx * _trL.x + ny * _trL.y; lit[k * 2 + 1] = -lit[k * 2];
            k++;
        }
        var was = null;                                     // the last stretch's direction on the screen
        for (i = 0; i < m; i++) {
            q = _trS[i];
            var to = i + 1 < m ? _trS[i + 1] : null, dir = null;
            if (q.cut) { was = null; continue; }
            if (to && !to.cut) {
                dir = Math.atan2(to.sy - q.sy, to.sx - q.sx);
            }
            if (was === null) {
                if (dir === null) continue;
                if (k) { pair(q, 0, 0, 0); }
                pair(q, -Math.sin(dir), Math.cos(dir), q.a);
            } else if (dir === null) {
                pair(q, -Math.sin(was), Math.cos(was), q.a);
                pair(q, 0, 0, 0);
            } else {
                var turn = Math.atan2(Math.sin(dir - was), Math.cos(dir - was));
                if (Math.abs(turn) < 0.5) {
                    pair(q, -Math.sin(was + turn / 2), Math.cos(was + turn / 2), q.a);
                } else {
                    var steps = Math.ceil(Math.abs(turn) / 0.4), st;
                    for (st = 0; st <= steps; st++) pair(q, -Math.sin(was + turn * st / steps), Math.cos(was + turn * st / steps), q.a);
                }
            }
            was = dir;
        }
        if (k < 2) { geo.setDrawRange(0, 6); for (i = 0; i < 12; i++) pos[i] = 0; al[0] = al[1] = al[2] = al[3] = 0; k = 2; }
        geo.attributes.position.needsUpdate = true;
        geo.attributes.alpha.needsUpdate = geo.attributes.wide.needsUpdate = geo.attributes.lit.needsUpdate = true;
        geo.setDrawRange(0, (k - 1) * 6);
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
       light mid-hole: two point clouds — light, and matter (paper, dust) —
       the models in PROPS, four flat rings and two beams. */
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
        _duckGeo = joinTinted(parts);
        return _duckGeo;
    }
    // Shapes with a colour each, as one geometry with the colours in it: [{ g, c }], used up.
    function joinTinted(parts) {
        var n = 0;
        parts.forEach(function (p) { n += p.g.attributes.position.count; });
        var pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), o = 0;
        parts.forEach(function (p) {
            var pa = p.g.attributes.position.array, na = p.g.attributes.normal.array;
            pos.set(pa, o * 3);
            nor.set(na, o * 3);
            for (var i = 0; i < p.g.attributes.position.count; i++) {
                // `up`: a second colour it runs to by the top of the shape.
                var t = p.up ? Math.max(0, Math.min(1, (pa[i * 3 + 1] - p.y0) / (p.y1 - p.y0))) : 0;
                col[(o + i) * 3] = p.c.r + (p.up ? (p.up.r - p.c.r) * t : 0);
                col[(o + i) * 3 + 1] = p.c.g + (p.up ? (p.up.g - p.c.g) * t : 0);
                col[(o + i) * 3 + 2] = p.c.b + (p.up ? (p.up.b - p.c.b) * t : 0);
            }
            o += p.g.attributes.position.count;
            p.g.dispose();
        });
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.computeBoundingSphere();
        return geo;
    }

    /* The other things a celebration is made of (celebrate.js `fx.props`),
       modelled: a saucer, a paper lantern and a gold cup. Drawn as the ducks
       are, instanced and in the ducks' own material, so they add no program;
       a hidden one costs nothing. Colours over 1 are lit from inside. */
    var PROPS = { saucer: 1, lantern: 13, trophy: 1 };
    var _propGeo = {};
    function propGeometry(kind) {
        if (_propGeo[kind]) return _propGeo[kind];
        var parts = [];
        function tone(hex, k) { var c = new THREE.Color(hex); return k ? c.multiplyScalar(k) : c; }
        function add(g, c, up, y0, y1) { parts.push({ g: g.index ? g.toNonIndexed() : g, c: c, up: up, y0: y0, y1: y1 }); }
        // Turned on a lathe: [radius, height] from the bottom up.
        function turned(pts, seg, c, up) {
            var g = new THREE.LatheGeometry(pts.map(function (q) { return new THREE.Vector2(Math.max(0.0001, q[0]), q[1]); }), seg);
            g.computeVertexNormals();
            add(g, c, up, pts[0][1], pts[pts.length - 1][1]);
        }
        if (kind === 'saucer') {
            turned([[0, -0.20], [0.22, -0.20], [0.26, -0.15], [0.52, -0.12], [0.80, -0.05], [0.96, -0.01], [1.0, 0.02]], 40, tone(0x8c98a6, 1.3), tone(0xb4c0cc, 1.3));
            turned([[1.0, 0.02], [0.94, 0.05], [0.70, 0.11], [0.46, 0.17], [0.40, 0.20]], 40, tone(0xd3dce6, 1.1), tone(0xf2f6fa, 1.2));
            turned([[0.41, 0.19], [0.42, 0.22], [0.38, 0.24]], 32, tone(0xb98d3c));
            turned([[0.37, 0.21], [0.35, 0.33], [0.27, 0.43], [0.15, 0.49], [0, 0.51]], 28, tone(0x58d8e8, 1.1), tone(0xc8fbff, 1.3));
            // The hatch the beam comes out of.
            turned([[0, -0.205], [0.17, -0.205]], 24, tone(0x9dffc0, 2.2));
        } else if (kind === 'lantern') {
            // Rice paper over a hoop, brightest low down by the flame.
            turned([[0.27, 0], [0.33, 0.12], [0.40, 0.36], [0.42, 0.58], [0.37, 0.76], [0.24, 0.88], [0, 0.93]], 14, tone(0xffd890, 1.9), tone(0xf0703a, 0.95));
            turned([[0.25, 0.02], [0.28, -0.03], [0.29, 0.02]], 14, tone(0x7a4a22));
            turned([[0, -0.02], [0.07, 0.03], [0.05, 0.12], [0, 0.18]], 8, tone(0xfff0b0, 3));
        } else {
            var G = tone(0xffc53a, 1.2), D = tone(0xd8961c, 1.1), L = tone(0xffe28a, 1.35);
            // Plinth, foot, stem and bowl, and the inside of the bowl.
            turned([[0, 0], [0.24, 0], [0.24, 0.13], [0.20, 0.15], [0, 0.15]], 28, tone(0x23180f), tone(0x4a3018));
            turned([[0.17, 0.15], [0.17, 0.17], [0.09, 0.21], [0.045, 0.28], [0.045, 0.34], [0.075, 0.37], [0.045, 0.40]], 24, D, L);
            turned([[0.04, 0.40], [0.13, 0.44], [0.22, 0.54], [0.26, 0.68], [0.275, 0.86], [0.30, 0.90], [0.30, 0.92]], 32, D, L);
            turned([[0.30, 0.92], [0.265, 0.90], [0.24, 0.68], [0.15, 0.54], [0, 0.50]].reverse(), 28, tone(0x7a4c0c), G);
            [0, Math.PI].forEach(function (a) {
                var h = new THREE.TorusGeometry(0.13, 0.022, 8, 20, Math.PI * 1.25);
                h.rotateZ(-Math.PI * 0.62);
                h.translate(0.29, 0.71, 0);
                h.rotateY(a);
                add(h, G, L, 0.55, 0.85);
            });
            // A star on the front and the back of it.
            [1, -1].forEach(function (k) {
                var sh = new THREE.Shape();
                for (var i = 0; i < 10; i++) {
                    var r = i % 2 ? 0.035 : 0.085, b = Math.PI / 2 + i * Math.PI / 5;
                    sh[i ? 'lineTo' : 'moveTo'](Math.cos(b) * r, Math.sin(b) * r);
                }
                var star = new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: false });
                star.translate(0, 0.70, 0.25);
                if (k < 0) star.rotateY(Math.PI);
                add(star, tone(0xfff4cc, 1.15));
            });
        }
        return (_propGeo[kind] = joinTinted(parts));
    }
    function propFlocks() {
        return Object.keys(PROPS).map(function (kind) {
            var m = new THREE.InstancedMesh(propGeometry(kind), duckMaterial(), PROPS[kind]);
            m.material.side = THREE.DoubleSide;
            m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            m.frustumCulled = false;
            m.count = 0;
            m.visible = false;
            return { kind: kind, mesh: m };
        });
    }
    function poseProps(flocks, props) {
        if (!_dm) { _dm = new THREE.Matrix4(); _dq = new THREE.Quaternion(); _dv = new THREE.Vector3(); _ds = new THREE.Vector3(); }
        flocks.forEach(function (F) {
            var n = 0;
            for (var i = 0; i < props.length; i++) {
                var p = props[i];
                if (p.kind !== F.kind || !(p.os > 0.002) || n >= PROPS[F.kind]) continue;
                _dq.set(p.oq[0], p.oq[1], p.oq[2], p.oq[3]);
                _dv.set(p.ox, p.oy, p.oz);
                _ds.set(p.os, p.os, p.os);
                F.mesh.setMatrixAt(n++, _dm.compose(_dv, _dq, _ds));
            }
            F.mesh.count = n;
            F.mesh.visible = n > 0;
            if (n) F.mesh.instanceMatrix.needsUpdate = true;
        });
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
    /* ── what a celebration and a trail are drawn with ─────────────────────

       Everything here is mixed over the course rather than added to it.
       Added light was right on a night hole and white dots on a pale sky,
       which is most of the game's skies; laid over, gold is gold anywhere.
       `uOcc` is how much of what is behind is covered: all of it for paper and
       paint, part of it for sparks, which still glow. Colours arrive as sRGB
       and are drawn in the target's own space. */
    function overSky(m) {
        m.transparent = true;
        m.depthWrite = false;
        m.blending = THREE.CustomBlending;
        m.blendSrc = THREE.OneFactor;
        m.blendDst = THREE.OneMinusSrcAlphaFactor;
        return m;
    }
    var PAINT_OUT = [
        '    gl_FragColor = vec4(c, 1.0);',
        '    #include <encodings_fragment>',
        '    gl_FragColor = vec4(gl_FragColor.rgb * a, a * uOcc);'
    ];
    var TRAIL_VS = [
        'attribute vec4 paint;',
        'attribute vec2 edge;',
        'varying vec4 vPaint;',
        'varying vec2 vEdge;',
        'void main() {',
        '    vPaint = vec4(pow(paint.rgb, vec3(2.2)), paint.a);',
        '    vEdge = edge;',
        '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
    ].join('\n');
    var TRAIL_FS = [
        'uniform float uOcc;',
        'varying vec4 vPaint;',
        'varying vec2 vEdge;',
        'void main() {',
        '    float v = vEdge.x, a = vPaint.a;',
        '    vec3 c = vPaint.rgb;',
        // A curtain is brightest at its hem; a line is round, with soft edges.
        '    if (vEdge.y > 0.5) a *= smoothstep(0.0, 0.06, v) * pow(1.0 - v, 1.7);',
        '    else {',
        '        a *= 1.0 - smoothstep(0.5, 1.0, abs(v));',
        '        c *= mix(0.72, 1.12, sqrt(max(0.0, 1.0 - v * v)));',
        '    }'
    ].concat(PAINT_OUT, ['}']).join('\n');

    /* The sprites: one shader for every particle, told what to draw by
       `look.x` (SPR; celebrate.js `kind` and trails.js `shape` are put into
       these numbers by fillCloud). `run` is how far a spark came while the
       shutter was open: it is drawn as a streak that long, thin at the tail,
       which is what a spark looks like and a round dot is not. */
    var SPR = { spark: 0, puff: 1, paper: 2, coin: 3, bubble: 4, drop: 5, pixel: 6, wire: 7, glow: 8, cloud: 9, glint: 10 };
    var SPRITE_VS = [
        'attribute float size;',
        'attribute float alpha;',
        'attribute vec3 tint;',
        'attribute vec3 run;',
        'attribute vec3 look;',               // what it is, how far it is turned, how square-on it is
        'uniform float uHalfH;',
        'uniform float uAspect;',
        'varying vec3 vTint;',
        'varying vec3 vLook;',
        'varying float vAlpha;',
        'varying vec4 vSeg;',                 // which way it streaks, half the streak, half its width
        'void main() {',
        '    vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '    vec4 p = projectionMatrix * mv;',
        // World-true size: the projection's own focal length, over the depth. Never under a pixel and a half.
        '    float w = size * projectionMatrix[1][1] * uHalfH / max(0.05, -mv.z);',
        '    vAlpha = alpha * clamp(w / 1.5, 0.0, 1.0);',
        '    w = clamp(w, 1.5, 460.0);',
        '    vec2 px = vec2(uAspect, 1.0) * uHalfH, d = vec2(0.0);',
        '    if (dot(run, run) > 0.0 && p.w > 0.05) {',
        '        vec4 q = projectionMatrix * modelViewMatrix * vec4(position - run, 1.0);',
        '        if (q.w > 0.05) d = (p.xy / p.w - q.xy / q.w) * px;',
        '    }',
        '    float l = length(d), len = min(l, 480.0 - w);',
        '    vec2 dir = l > 0.01 ? d / l : vec2(1.0, 0.0);',
        '    p.xy -= dir * len * 0.5 / px * p.w;',
        '    gl_Position = p;',
        '    gl_PointSize = w + len;',
        '    vSeg = vec4(dir, vec2(len, w) * 0.5 / (w + len));',
        '    vTint = pow(tint, vec3(2.2));',
        '    vLook = look;',
        '}'
    ].join('\n');
    var SPRITE_FS = [
        'uniform float uOcc;',
        'varying vec3 vTint;',
        'varying vec3 vLook;',
        'varying float vAlpha;',
        'varying vec4 vSeg;',
        'void main() {',
        '    vec2 q = (gl_PointCoord - 0.5) * vec2(1.0, -1.0), k;',
        '    float kind = vLook.x, a = vAlpha, d;',
        '    vec3 c = vTint;',
        '    if (kind < 0.5 || (kind > 6.5 && kind < 7.5)) {',
        // A spark, or a length of lightning (which does not thin towards its tail).
        '        float t = clamp(dot(q, vSeg.xy), -vSeg.z, vSeg.z), wire = step(1.0, kind);',
        '        float al = vSeg.z > 0.001 ? (t + vSeg.z) / (2.0 * vSeg.z) : 1.0;',
        '        al = mix(al, 1.0, wire);',
        '        d = length(q - vSeg.xy * t) / (vSeg.w * mix(0.35, 1.0, al));',
        '        if (d > 1.0) discard;',
        '        a *= (1.0 - smoothstep(0.35, 1.0, d)) * al;',
        '        c = mix(c * 1.1, vec3(1.4), (1.0 - smoothstep(0.0, 0.45, d)) * mix(0.22, 0.95, wire) * al * al);',
        '    } else {',
        '        float ct = cos(vLook.y), sn = sin(vLook.y);',
        '        k = mat2(ct, -sn, sn, ct) * q * 2.0;',
        '        d = length(q) * 2.0;',
        '        if (kind < 1.5) { a *= pow(max(0.0, 1.0 - d), 1.5); c *= 1.0 + 0.35 * q.y; }',
        '        else if (kind < 2.5) {',
        // Paper, tumbling: `look.z` is how square-on it is, minus for its back.
        '            float tip = max(0.12, abs(vLook.z));',
        '            vec2 r = abs(vec2(k.x, k.y / tip)) - vec2(0.72, 0.46);',
        '            float e = max(r.x, r.y * tip);',
        '            a *= 1.0 - smoothstep(-0.06, 0.03, e);',
        '            c *= vLook.z > 0.0 ? 0.62 + 0.46 * tip : 0.42 + 0.3 * tip;',
        '        } else if (kind < 3.5) {',
        // A coin: a rim, a face and the light sliding over it as it turns.
        '            float tip = max(0.16, abs(vLook.z));',
        '            vec2 r = vec2(k.x, k.y / tip);',
        '            d = length(r);',
        '            a *= 1.0 - smoothstep(0.9, 1.0, d);',
        '            float rim = smoothstep(0.66, 0.74, d);',
        '            float shine = pow(max(0.0, 1.0 - abs(r.x + r.y * 0.6 - vLook.z * 1.5) * 1.6), 2.0);',
        '            c = c * mix(0.80, 1.15, rim) * (0.55 + 0.55 * tip) + vec3(1.0, 0.9, 0.62) * shine * 0.9;',
        '        } else if (kind < 4.5) {',
        // A bubble: a thin wall that shades from its own colour to pink and gold, and two glints.
        '            float wall = smoothstep(0.60, 0.93, d) * (1.0 - smoothstep(0.95, 1.0, d));',
        '            float gl = 1.0 - smoothstep(0.07, 0.17, length(q * 2.0 - vec2(-0.38, 0.42)));',
        '            gl = max(gl, 0.5 * (1.0 - smoothstep(0.04, 0.10, length(q * 2.0 - vec2(0.42, -0.45)))));',
        '            c = mix(mix(c, vec3(0.95, 0.45, 0.85), 0.4 - 0.4 * sin(q.y * 5.0 + vLook.y)), vec3(1.0, 0.85, 0.45), 0.35 * max(0.0, q.x * 2.0));',
        '            c = mix(c, vec3(1.3), gl);',
        '            a *= max(0.10 * step(d, 0.95), max(wall * 0.9, gl));',
        '        } else if (kind < 5.5) {',
        // A drop, or a ball: round, darker below, one highlight.
        '            a *= 1.0 - smoothstep(0.88, 1.0, d);',
        '            c *= mix(1.0, 0.55, smoothstep(0.3, 1.0, d - q.y * 0.7));',
        '            c = mix(c, vec3(1.0), 0.75 * (1.0 - smoothstep(0.0, 0.3, length(q * 2.0 - vec2(-0.32, 0.34)))));',
        '        } else if (kind < 6.5) {',
        '            if (max(abs(q.x), abs(q.y)) > 0.44) discard;',
        '        } else if (kind > 9.5) {',
        // A glint: four fine points and nothing between them.
        '            vec2 s = sqrt(abs(q) * 2.0);',
        '            a *= 1.0 - smoothstep(0.55, 1.0, s.x + s.y);',
        '            c = mix(c, vec3(1.6), 1.0 - smoothstep(0.0, 0.7, s.x + s.y));',
        '        } else if (kind > 8.5) {',
        // A billow of cloud: a puff with an edge to it, lit from above.
        '            a *= 1.0 - smoothstep(0.55, 1.0, d);',
        '            c *= 0.72 + 0.75 * smoothstep(-0.35, 0.45, q.y);',
        '        } else {',
        // A flash: nothing but falloff.
        '            a *= pow(max(0.0, 1.0 - d), 2.2);',
        '            c *= 1.4;',
        '        }',
        '    }'
    ].concat(PAINT_OUT, ['}']).join('\n');

    function celeCloud(n, light) {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
        g.setAttribute('tint', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
        g.setAttribute('run', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
        g.setAttribute('look', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
        g.setAttribute('alpha', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
        g.setAttribute('size', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
        g.setDrawRange(0, 0);
        var m = overSky(new THREE.ShaderMaterial({
            uniforms: { uHalfH: { value: 400 }, uAspect: { value: 1 }, uOcc: { value: light ? 0.85 : 1 } },
            vertexShader: SPRITE_VS, fragmentShader: SPRITE_FS
        }));
        var pts = new THREE.Points(g, m);
        pts.frustumCulled = false;
        pts.renderOrder = light ? 6 : 5;
        // Sized to whatever it is being drawn into: the screen or the post chain's target.
        pts.onBeforeRender = function (renderer, scene, camera) {
            var rt = renderer.getRenderTarget(), pe = camera.projectionMatrix.elements;
            m.uniforms.uHalfH.value = 0.5 * (rt ? rt.height : renderer.getContext().drawingBufferHeight);
            m.uniforms.uAspect.value = pe[5] / pe[0];
        };
        return pts;
    }

    /* The particles of one kind (light or matter) copied into their cloud.
       `k` is the scale the cloud's group is drawn at. */
    function fillCloud(cloud, parts, light, k, max) {
        var g = cloud.geometry, at = g.attributes, n = 0, i, p, j, kind;
        var pos = at.position.array, tint = at.tint.array, run = at.run.array, look = at.look.array;
        for (i = 0; i < parts.length && n < max; i++) {
            p = parts[i];
            if (p.duck || p.add !== light || p.oa <= 0.002) continue;
            j = n * 3;
            pos[j] = p.ox; pos[j + 1] = p.oy; pos[j + 2] = p.oz;
            tint[j] = p.or; tint[j + 1] = p.og; tint[j + 2] = p.ob;
            run[j] = p.rx || 0; run[j + 1] = p.ry || 0; run[j + 2] = p.rz || 0;
            kind = p.kind;
            // A trail's own numbers (trails.js SHAPES): a bubble, a pixel, else a puff or a drop.
            if (typeof kind !== 'string') kind = light ? 'spark' : kind === 1 ? 'bubble' : kind === 3 ? 'pixel' : p.soft ? 'puff' : 'drop';
            look[j] = SPR[kind] || 0; look[j + 1] = p.turn || 0; look[j + 2] = p.tip === undefined ? 1 : p.tip;
            at.alpha.array[n] = Math.min(1, p.oa);
            at.size.array[n] = p.os * k;
            n++;
        }
        if (!n && !g.drawRange.count) return;
        g.setDrawRange(0, n);
        at.position.needsUpdate = at.tint.needsUpdate = at.run.needsUpdate = at.look.needsUpdate = true;
        at.alpha.needsUpdate = at.size.needsUpdate = true;
    }

    function celeCanvas(draw) {
        var c = document.createElement('canvas');
        c.width = c.height = 128;
        draw(G3.paper(c));
        return G3.paperTex(c);
    }

    function buildCelebration() {
        var grp = new THREE.Group();
        grp.visible = false;
        var light = celeCloud(CELE_LIGHT, true), matter = celeCloud(CELE_MATTER, false);
        /* The Easter egg's ducks, in 3D: one instanced mesh, built and warmed
           with the hole like everything else here, so the first duck costs no
           compile. Lit by the course's own lights, which it adds none to. */
        var ducks = duckFlock(CELE_DUCKS), props = propFlocks();
        grp.add(ducks.shade);
        grp.add(ducks.mesh);
        props.forEach(function (F) { grp.add(F.mesh); });
        grp.add(matter);
        grp.add(light);
        // A fine ring with a wake inside it.
        var ringTex = celeCanvas(function (x) {
            var gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
            gr.addColorStop(0, 'rgba(255,255,255,0)');
            gr.addColorStop(0.62, 'rgba(255,255,255,0)');
            gr.addColorStop(0.90, 'rgba(255,255,255,0.28)');
            gr.addColorStop(0.955, 'rgba(255,255,255,1)');
            gr.addColorStop(0.985, 'rgba(255,255,255,1)');
            gr.addColorStop(1, 'rgba(255,255,255,0)');
            x.fillStyle = gr;
            x.fillRect(0, 0, 128, 128);
        });
        var ringGeo = new THREE.PlaneGeometry(2, 2);
        ringGeo.rotateX(-Math.PI / 2);
        var rings = [];
        for (var i = 0; i < 4; i++) {
            var rm = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({
                map: ringTex, transparent: true, depthWrite: false,
                side: THREE.DoubleSide, fog: false
            }));
            rm.renderOrder = 4;
            rm.frustumCulled = false;
            grp.add(rm);
            rings.push(rm);
        }
        /* A beam: brightest at its foot, gone by its top, and soft across. One
           card, turned about its own foot to face the camera (stepCelebration):
           a tube of light showed its two hard edges. */
        var beamTex = celeCanvas(function (x) {
            var im = x.createImageData(128, 128), i, j;
            for (j = 0; j < 128; j++) {
                for (i = 0; i < 128; i++) {
                    var u = (i - 63.5) / 63.5, v = 1 - j / 127, e = Math.max(0, 1 - u * u);
                    im.data.set([255, 255, 255, 255 * Math.pow(e, 3) * Math.pow(1 - v, 1.4) * Math.min(1, v * 14)], (j * 128 + i) * 4);
                }
            }
            x.putImageData(im, 0, 0);
        });
        var beamGeo = new THREE.PlaneGeometry(2, 1);
        beamGeo.translate(0, 0.5, 0);
        var beams = [];
        for (i = 0; i < 2; i++) {
            var bm = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({
                map: beamTex, transparent: true, depthWrite: false,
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
        R.cele = { group: grp, light: light, matter: matter, ducks: ducks, props: props, rings: rings, beams: beams, hole: hole,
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
        poseProps(c.props, fx.props);
        fillCloud(c.light, fx.parts, true, c.scale, CELE_LIGHT);
        fillCloud(c.matter, fx.parts, false, c.scale, CELE_MATTER);
        c.rings.forEach(function (m, i) {
            var r = fx.rings[i];
            m.visible = !!(r && r.oa > 0.002);
            if (!m.visible) return;
            m.position.y = r.y;
            m.scale.set(r.or, 1, r.or);
            m.material.color.setRGB(r.c[0], r.c[1], r.c[2]).convertSRGBToLinear();
            m.material.opacity = r.oa;
        });
        c.beams.forEach(function (m, i) {
            var b = fx.beams[i];
            m.visible = !!(b && b.oa > 0.002);
            if (!m.visible) return;
            m.rotation.y = Math.atan2(R.camera.position.x - c.at.x, R.camera.position.z - c.at.z);
            m.scale.set(b.or * 2.2, Math.max(0.01, b.oh), 1);
            m.material.color.setRGB(b.c[0], b.c[1], b.c[2]).convertSRGBToLinear().multiplyScalar(1.3);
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
    function disposeGroup(g, keep) {
        // A bunker fringe may share a material with the retained lawn.
        var seen = new Set();
        if (keep) keep.traverse(function (o) {
            if (Array.isArray(o.material)) o.material.forEach(function (m) { seen.add(m); });
            else if (o.material) seen.add(o.material);
        });
        function drop(m) {
            if (!m || seen.has(m)) return;
            seen.add(m);
            m.dispose();
        }
        g.traverse(function (o) {
            if (o.geometry && !(o.geometry.userData && o.geometry.userData._cached)) o.geometry.dispose();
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
            maxDist: o.maxDist || 0,
            from: o.from || 0, to: o.to || 0      // drawn only where some of it is further off than `from`, nearer than `to`
        });
    }

    /* The sun's shadow map as the box it really is: a square seen from the
       sun, so its sides are measured along the light's own two axes (r level,
       u up its view). It used to be a square on the ground, which under a low
       sun is far too short: trees behind the camera whose shade the map could
       hold were left out of it, and the shade came and went as the camera
       turned. `s` has room to spare for the box moving before the next
       repack (updateLOD, within 4 units). */
    function sunShadowBounds() {
        var sun = R.sun;
        if (!sun || !sun.castShadow || !sun.shadow || !sun.shadow.camera || !sun.target || !R.sunOff) return null;
        var a = sunAxes(), t = sun.target.position;
        var l = R.sunOff.length() || 1, c = sun.shadow.camera;
        return { x: t.x, y: t.y, z: t.z, rx: a.rx, rz: a.rz, ux: a.ux, uy: a.uy, uz: a.uz,
            dx: R.sunOff.x / l, dy: R.sunOff.y / l, dz: R.sunOff.z / l,
            lo: l - c.far - 8, hi: l - c.near + 8, s: (c.right || 40) + 8 };
    }

    function inSunBox(sb, x, y, z, r) {
        var dx = x - sb.x, dy = y - sb.y, dz = z - sb.z, s = sb.s + r;
        // How far towards the sun: past either end of the map it casts nothing.
        var d = dx * sb.dx + dy * sb.dy + dz * sb.dz;
        if (d < sb.lo - r || d > sb.hi + r) return false;
        return Math.abs(dx * sb.rx + dz * sb.rz) < s && Math.abs(dx * sb.ux + dy * sb.uy + dz * sb.uz) < s;
    }

    // The shadow camera's right and up, as three.js's lookAt makes them.
    function sunAxes() {
        var o = R.sunOff, l = o.length() || 1, zx = o.x / l, zy = o.y / l, zz = o.z / l;
        var h = Math.hypot(zx, zz) || 1, rx = zz / h, rz = -zx / h;
        return { rx: rx, rz: rz, ux: zy * rz, uy: zz * rx - zx * rz, uz: -zy * rx };
    }

    /* On a real course the shadow map covers a stretch of the hole and goes
       with the ball. It used to be moved in jumps of 22 units, and with every
       jump the shade across half the picture appeared or went at once (the
       owner, on an iPad: "the shadows keep popping back and forth when the
       camera follows the ball"). Now it glides, always by whole texels of
       the map along the light's own axes, so a shadow standing still is drawn
       from the same texels every frame and does not crawl; and its edges fade
       (softShadowChunk). It sits ahead of the ball on the line to the cup,
       never the way the camera looks: it used to, so aiming a drive swung
       the map round the tee and the shade on the ground changed with every
       turn of the camera (the owner, v1.472.3). From overhead it sits on
       the middle of the hole. In the flyover it lies ahead of the camera,
       always as far: it used to go with the spot looked at, which jumps about
       as the camera tips, and the shade came and went with it. */
    function followSun(world, dt) {
        // Once the wipe is on its way in, the picture is the tee's again.
        var sun = R.sun, hole = R.hole, film = !!R.fly && !R.fly.arrive, was = R.sunFilm;
        var span = film ? filmSun(true) : filmSun(false);
        var e = R.camera.matrixWorld.elements;
        var fx = -e[8], fz = -e[10], cp = R.camera.position, wx, wz, k;
        if (film) {
            k = span * 0.6 / (Math.hypot(fx, fz) || 1);
            wx = cp.x + fx * k; wz = cp.z + fz * k;
        } else {
            wx = world.ball.x;
            wz = world.ball.z;
            if (hole.tee && hole.cup) {
                fx = hole.cup.x - wx; fz = hole.cup.z - wz;
                k = Math.min(0.5, span * 0.35 / (Math.hypot(fx, fz) || 1));
                wx += fx * k; wz += fz * k;
                k = R.lift || 0;
                wx += ((hole.tee.x + hole.cup.x) / 2 - wx) * k;
                wz += ((hole.tee.z + hole.cup.z) / 2 - wz) * k;
            }
        }
        var at = R.sunAt;
        // Both ends of the flyover are cuts, so the map cuts too: glided, the
        // shade slid across the tee while the wipe was uncovering it.
        if (!at || film !== was) at = R.sunAt = { x: wx, z: wz };
        R.sunFilm = film;
        k = 1 - Math.exp(-6 * (dt || 0));
        at.x += (wx - at.x) * k;
        at.z += (wz - at.z) * k;
        var a = sunAxes(), tx = 2 * span / (sun.shadow.mapSize.width || 1024);
        var r = at.x * a.rx + at.z * a.rz, u = at.x * a.ux + at.z * a.uz;
        r = Math.round(r / tx) * tx - r;
        u = Math.round(u / tx) * tx - u;
        sun.target.position.set(at.x + a.rx * r + a.ux * u, a.uy * u, at.z + a.rz * r + a.uz * u);
        sun.position.copy(sun.target.position).add(R.sunOff);
        sun.target.updateMatrixWorld(true);
        sun.updateMatrixWorld(true);
    }

    /* The flyover sees further down the hole than a shot does, so the map
       covers FILM.SPAN either side while it runs, and goes back after. The
       depth grows with it, and the bias, a share of the depth, shrinks. */
    function filmSun(on) {
        var span = R.sunSpan || 48, want = on ? Math.max(span, C.FLY.FILM.SPAN) : span;
        var c = R.sun.shadow.camera, more = want - c.right, was = c.far - c.near;
        if (Math.abs(more) > 1e-6) {
            c.left = c.bottom = -want;
            c.right = c.top = want;
            c.near -= more; c.far += more * 1.5;
            R.sun.shadow.bias *= was / (c.far - c.near);
            c.updateProjectionMatrix();
        }
        return want;
    }

    function updateCullChunks(cam) {
        var list = R.cullChunks;
        if (!list || !list.length || !cam) return;
        cam.updateMatrixWorld();
        _cullProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        _cullFrust.setFromProjectionMatrix(_cullProj);
        var cx = cam.position.x, cz = cam.position.z;
        var over = !!(R.fly && !R.fly.arrive) || (R.lift || 0) > 0.3;
        var sb = sunShadowBounds();
        var i, c, vis, dx, dz;
        for (i = 0; i < list.length; i++) {
            c = list[i];
            if (!c.mesh) continue;
            // What casts into the sun's shadow map stays drawn wherever the
            // camera is or looks: a caster dropped for being off the screen, or
            // far from the camera, takes its shade out of the picture with it.
            if (c.shadow && sb && inSunBox(sb, c.cx, c.cy, c.cz, c.r)) { c.mesh.visible = true; continue; }
            if (!over && c.maxDist > 0) {
                dx = c.cx - cx; dz = c.cz - cz;
                if (dx * dx + dz * dz > c.maxDist * c.maxDist) {
                    c.mesh.visible = false;
                    continue;
                }
            }
            _cullSph.center.set(c.cx, c.cy, c.cz);
            _cullSph.radius = c.r + 3.5;
            vis = _cullFrust.intersectsSphere(_cullSph);
            c.mesh.visible = vis;
            if (vis && (c.from || c.to)) {
                var d = Math.hypot(c.cx - cx, c.cy - cam.position.y, c.cz - cz);
                c.mesh.visible = c.to ? d - c.r < c.to : d + c.r > c.from;
            }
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
        if (R.bushFeet && /^(shrub-cards|fringe-bush)/.test(name || '')) for (i = 0; i < n; i++) {
            var be = entries[i].m.elements;
            R.bushFeet.push({ x: entries[i].x, z: entries[i].z, y: be[13], r: Math.hypot(be[0], be[1], be[2]) * 0.8, h: Math.hypot(be[4], be[5], be[6]) });
        }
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

    /* A mesh that is only in the sun's map (render-trees.js, castOnly): it
       holds what stands in the sun's box, whatever the camera sees. */
    function castInstanced(mesh, entries, o) {
        var n = entries.length, m16 = new Float32Array(n * 16);
        var xs = new Float32Array(n), ys = new Float32Array(n), zs = new Float32Array(n), i;
        for (i = 0; i < n; i++) {
            entries[i].m.toArray(m16, i * 16);
            xs[i] = entries[i].x; ys[i] = entries[i].y; zs[i] = entries[i].z;
        }
        mesh.instanceMatrix.array.set(m16);
        mesh.instanceMatrix.needsUpdate = true;
        mesh.count = n;
        mesh.name = 'cast-only';
        if (!R.instCull) R.instCull = [];
        R.instCull.push({
            mesh: mesh, n: n, m16: m16, c3: null, xs: xs, ys: ys, zs: zs,
            yOff: o.yOff, r: o.yRad + o.padR, shadow: true, maxDist: 0, castOnly: true
        });
    }

    function updateInstCull(cx, cz, over, hasFrust, sb) {
        var list = R.instCull;
        if (!list || !list.length) return;
        var fogLim = (R.fogFar || 180) + 18;
        var k, L, mesh, n, m16, c3, xs, ys, zs, outM, outC, out, i, r, yOff, sh, maxD, maxD2, dx, dz, inF, x, z;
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
            r = L.r; yOff = L.yOff; sh = L.shadow && !!sb;
            maxD = over ? 0 : (L.maxDist > 0 ? Math.min(L.maxDist, fogLim) : fogLim);
            maxD2 = maxD * maxD;
            out = 0;
            for (i = 0; i < n; i++) {
                x = xs[i]; z = zs[i];
                dx = x - cx; dz = z - cz;
                inF = !L.castOnly && !(maxD > 0 && dx * dx + dz * dz > maxD2);
                if (inF) {
                    _cullSph.center.set(x, ys[i] + yOff, z);
                    _cullSph.radius = r + 5;
                    inF = _cullFrust.intersectsSphere(_cullSph);
                }
                // Out of sight or too far off to draw, it still casts.
                if (!inF && !(sh && inSunBox(sb, x, ys[i] + yOff, z, r))) continue;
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

    // Two cards crossed, 0.42 wide and 0.21 high, each wound both ways, dark at the foot.
    function tuftGeo() {
        var pos = [], uv = [], col = [], nor = [], idx = [], k, i;
        for (k = 0; k < 2; k++) {
            var x = k ? 0 : 0.21, z = k ? 0.21 : 0, n = k * 4;
            pos.push(-x, 0, -z, x, 0, z, x, 0.21, z, -x, 0.21, -z);
            uv.push(0, 0, 1, 0, 1, 1, 0, 1);
            for (i = 0; i < 4; i++) { var v = i < 2 ? 0.6 : 1; col.push(v, v, v); nor.push(0, 1, 0); }
            idx.push(n, n + 1, n + 2, n, n + 2, n + 3, n, n + 2, n + 1, n, n + 3, n + 2);
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx);
        return g;
    }

    /* A rush on a made-up course is the lawn's green, a shade deeper, and one in
       seven has gone to straw. All of them were one mustard yellow, a row of fans
       beside any lawn (Whinstone 4). */
    function rushTint(r, dry) {
        var c = new THREE.Color((R.theme && R.theme.grass || ['#6f9a45'])[0]), v = (0.92 + 0.32 * r) / Math.max(c.g, 0.3);
        c.setRGB(c.r * v * 1.12, c.g * v, c.b * v * 1.25);
        return dry ? c.lerp(new THREE.Color(1.75, 1.5, 1.15), 0.6) : c;
    }

    /* The same tussocks round a real course's cut ponds, in the rough only:
       with a clean line all the way round, the water was a hole punched in
       the lawn. Thick in runs, thin between, none where stones or sleepers
       hold the bank (`edging`). */
    var POND_TUFTS = 6000;
    /* One of them. Most are low, one in six is big, each its own height for its
       width, darker than the lawn, and here and there last year's straw. */
    function shoreTuft(x, y, z, r, reedy, wet) {
        var h1 = DW.treeHash(x * 3.7, z * 2.3), h2 = DW.treeHash(z * 5.9, x * 1.3), dry = DW.treeHash(z, x) < 0.16 ? 1 : 0;
        var s = (0.5 + 0.55 * h1 + (h2 > 0.84 ? 0.4 : 0)) * (0.7 + 0.6 * reedy), v = 0.6 + 0.26 * DW.treeHash(x, z);
        DW._fe.set(0, r * 6.28, 0);
        DW._fm.makeRotationFromEuler(DW._fe); DW._fm.scale(DW._fs.set(s * (1.05 + 0.4 * h2), s * (0.85 + 0.5 * h1), s * (1.05 + 0.4 * h1)));
        DW._fm.setPosition(x, y - 0.012 - 0.035 * s, z);     // rooted: on a bank its lower side hung free
        R.bankTufts.push({ m: DW._fm.clone(), x: x, y: y, z: z, c: new THREE.Color(v * (dry ? 1.15 : 0.88), v * (dry ? 1.02 : 1), v * (dry ? 0.8 : 0.72)).multiplyScalar(1 - wet * 0.2) });
    }
    function dressPonds(hole) {
        var E = R.pondEdge, sc = hole.scenery || {}, wet = R.weather ? R.weather.wet || 0 : 0, n = 0;
        var held = [];
        (sc.edging || []).forEach(function (share, k) { if (share > 0.6 && sc.ponds && sc.ponds[k]) held = held.concat(sc.ponds[k]); });
        var often = Math.min(1, POND_TUFTS / (E.reduce(function (t, q) { return t + q.step; }, 0) / 0.12 + 1) * 2);
        E.forEach(function (q) {
            if (held.some(function (l) { return Math.abs(l[0] - q.x) < l[2] + 0.5 && Math.abs(l[1] - q.z) < l[2] + 0.5; })) return;
            var reedy = DW.surNoise(q.x * 0.16 + 5, q.z * 0.16 - 9), many = Math.ceil(q.step / 0.12);
            for (var t = 0; t < many && n < POND_TUFTS; t++) {
                var r1 = DW.treeHash(q.x * 5.1 + t, q.z * 3.3) * 0.8, r2 = DW.treeHash(q.z * 4.7 - t, q.x * 2.9), r3 = DW.treeHash(q.x * 1.9, q.z * 7.3 + t);
                if (r1 > (0.05 + Math.max(0, reedy - 0.4) * 3) * often) continue;
                // Along the line by up to a step, and up the bank by a little.
                var off = r3 * r3 * 0.6 - 0.04, slide = (r2 - 0.5) * q.step;
                var x = q.x - q.dx * off + (q.dx ? 0 : slide), z = q.z - q.dz * off + (q.dz ? 0 : slide), g = P.surfaceTop(hole, x, z);
                if (!g || g.pad.kind !== 'rough' || g.y > q.y + 0.3 || g.y < q.y - 0.12) continue;
                shoreTuft(x, Math.max(g.y, q.y), z, r2, reedy, wet);
                n++;
            }
        });
    }

    /* The waterline of a real course's lake or river, a point every third of
       a unit, and which way the water lies from each. Its water is level
       tiles over a baked bed (courses.js, `rivers`), so the line is where
       the ground comes up through them. One list for the whole club. */
    var lakeLines = new WeakMap();
    DW.lakeShore = function (hole) {
        var out = lakeLines.get(hole.water);
        if (out) return out;
        out = [];
        if (G3.realHole(hole)) hole.water.forEach(function (w) {
            if (!w.river) return;
            var N = Math.max(1, Math.ceil(w.w / 2)) * 6, M = Math.max(1, Math.ceil(w.d / 2)) * 6, hx = w.w / N, hz = w.d / M, seen = {};
            function at(i, j) {
                var n = j * (N + 1) + i, g;
                if (seen[n] === undefined) { g = P.surfaceTop(hole, w.x + i * hx, w.z + j * hz); seen[n] = g ? w.y - g.y : 1; }
                return seen[n];
            }
            function cross(i, j, di, dj) {
                var p = at(i, j), q = at(i + di, j + dj), t = p / (p - q), s = p > 0 ? -1 : 1;
                if (p > 0 !== q > 0) out.push({ x: w.x + (i + di * t) * hx, z: w.z + (j + dj * t) * hz, y: w.y, dx: di * s, dz: dj * s });
            }
            // Asking the ground is slow and most of a tile is open water: two
            // units at a time, then finer where the corners disagree.
            function look(i, j, n) {
                var a = at(i, j) > 0, m = n === 6 ? 3 : 1;
                if (a === at(i + n, j) > 0 && a === at(i, j + n) > 0 && a === at(i + n, j + n) > 0) return;
                if (n === 1) { cross(i, j, 1, 0); cross(i, j, 0, 1); return; }
                for (var v = 0; v < n; v += m) for (var u = 0; u < n; u += m) look(i + u, j + v, m);
            }
            for (var j = 0; j < M; j += 6) for (var i = 0; i < N; i += 6) look(i, j, 6);
        });
        lakeLines.set(hole.water, out);
        return out;
    };
    /* What the mower leaves along a lake: a strip a metre or two wide of pale
       long grass, all the way along the water (Åtvidaberg, on the aerial).
       With the lawn cut straight to the line the lake was a sheet of blue
       paper laid on it. The stones are scenery.js's. */
    var LAKE_TUFTS = 7000;
    function dressLake(hole) {
        var E = DW.lakeShore(hole), wet = R.weather ? R.weather.wet || 0 : 0, n = 0, many = Math.min(5, LAKE_TUFTS / (E.length || 1));
        E.forEach(function (q, at) {
            var lush = DW.surNoise(q.x * 0.21 - 7, q.z * 0.21 + 3);
            for (var t = 0; t < many; t++) {
                var r1 = DW.treeHash(q.x * 5.1 + t, q.z * 3.3), r2 = DW.treeHash(q.z * 4.7 - t, q.x * 2.9), r3 = DW.treeHash(q.x * 1.9, q.z * 7.3 + t);
                if (n >= LAKE_TUFTS || r1 > 0.45 + 0.8 * lush) continue;
                var off = 0.13 + r3 * (0.12 + 0.4 * lush), slide = (r2 - 0.5) * 0.4;
                var x = q.x - q.dx * off + (q.dx ? 0 : slide), z = q.z - q.dz * off + (q.dz ? 0 : slide), g = P.surfaceTop(hole, x, z);
                if (!g || g.pad.kind !== 'rough' || g.y > q.y + 0.4 || g.y < q.y + 0.004) continue;
                // Not on a spur of the bank, where half the card hangs over the water.
                if ([[0.17, 0], [-0.17, 0], [0, 0.17], [0, -0.17]].filter(function (o) { var b = P.surfaceTop(hole, x + o[0], z + o[1]); return !b || b.y < q.y; }).length > 1) continue;
                var big = (0.4 + 0.5 * DW.treeHash(x * 3.7, z * 2.3)) * (0.75 + 0.6 * lush), v = 0.78 + 0.3 * DW.treeHash(x, z), pale = DW.treeHash(z, x);
                DW._fe.set(0, r2 * 6.28, 0);
                DW._fm.makeRotationFromEuler(DW._fe); DW._fm.scale(DW._fs.set(big * 1.1, big * (0.75 + 0.45 * r1), big * 1.1));
                DW._fm.setPosition(x, Math.max(g.y, q.y) - 0.012 - 0.035 * big, z);
                R.bankTufts.push({ m: DW._fm.clone(), x: x, y: Math.max(g.y, q.y), z: z, c: new THREE.Color(v * (0.82 + 0.4 * pale), v * (0.96 + 0.2 * pale), v * (0.76 + 0.24 * pale)).multiplyScalar(1 - wet * 0.2) });
                n++;
            }
        });
    }

    // The tussocks along a stream's banks: crossed cards, no shadow of their own.
    function plantBanks(group) {
        if (R.bankTufts && R.bankTufts.length) {
            buildInstancedChunks(group, tuftGeo(), DW.standingGrass(G3.shoreCard()), R.bankTufts, 'bank-tufts', {
                castShadow: false, receiveShadow: true, yOff: 0.1, yRad: 0.3, padR: 0.5, maxDist: 70
            });
        }
        R.bankTufts = null;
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

    /* …and then the lot of them together. A real course's props are dozens of
       small things in a dozen flat colours (Sveg's houses, benches, tee signs),
       still a draw each and another for the shadow map. So every still, plain
       piece goes into one mesh a stretch of ground, its colour in its vertices.
       `from` is the first of `g`'s children that is decor. Whatever turns,
       wears a picture or has a shader of its own is left alone. */
    var DECOR_CELL = 160;
    var _stillMat = {};
    function mergeDecor(g, from) {
        var moving = new Set(), lots = {}, plain = THREE.Material.prototype.onBeforeCompile, i, key;
        [R.rotors, R.bgFlags, R.bobbers, R.swings, R.canopies, R.posts, R.movers].forEach(function (list) {
            (list || []).forEach(function (it) {
                for (var k in it) if (it[k] && it[k].isObject3D) moving.add(it[k]);
            });
        });
        g.updateMatrixWorld(true);
        var near = new Map();
        (R.cullChunks || []).forEach(function (c) { if (c.maxDist) near.set(c.mesh, c.maxDist); });
        function walk(o, x, z, far) {
            if (moving.has(o) || o.userData.moves || !o.visible) return;
            o.children.slice().forEach(function (c) { walk(c, x, z, far); });
            var m = o.material, geo = o.geometry;
            if (!o.isMesh || o.isInstancedMesh || o.children.length || !geo || !m || m.type !== 'MeshLambertMaterial') return;
            if (m.map || m.transparent || m.vertexColors || m.alphaTest || m.flatShading || o.customDepthMaterial || o.renderOrder ||
                m.onBeforeCompile !== plain || m.emissive.getHex()) return;
            if (!geo.attributes.position || !geo.attributes.normal || geo.attributes.color) return;
            key = [m.side, o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0, far, Math.floor(x / DECOR_CELL), Math.floor(z / DECOR_CELL)].join();
            (lots[key] || (lots[key] = { side: m.side, cs: o.castShadow, rs: o.receiveShadow, far: far, list: [] })).list.push(o);
        }
        for (i = from; i < g.children.length; i++) {
            var top = g.children[i], at = top.matrixWorld.elements;
            walk(top, at[12], at[14], near.get(top) || 0);
        }
        for (key in lots) {
            var lot = lots[key];
            if (lot.list.length < 2) continue;
            var pos = [], nor = [], col = [], idx = [];
            lot.list.forEach(function (o) {
                var geo = o.geometry, p = geo.attributes.position, n = geo.attributes.normal, c = o.material.color;
                var base = pos.length / 3, k, cnt = (geo.index || p).count, flip = o.matrixWorld.determinant() < 0;
                _sn.getNormalMatrix(o.matrixWorld);
                for (k = 0; k < p.count; k++) {
                    _sv.fromBufferAttribute(p, k).applyMatrix4(o.matrixWorld);
                    pos.push(_sv.x, _sv.y, _sv.z);
                    _sv.fromBufferAttribute(n, k).applyMatrix3(_sn).normalize();
                    nor.push(_sv.x, _sv.y, _sv.z);
                    col.push(c.r, c.g, c.b);
                }
                for (k = 0; k < cnt; k++) {
                    var j = flip ? k - k % 3 + 2 - k % 3 : k;
                    idx.push((geo.index ? geo.index.getX(j) : j) + base);
                }
                o.parent.remove(o);
            });
            var out = new THREE.BufferGeometry();
            out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
            out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
            out.setIndex(idx);
            out.computeBoundingSphere();
            var mesh = new THREE.Mesh(out, _stillMat[lot.side] ||
                (_stillMat[lot.side] = new THREE.MeshLambertMaterial({ vertexColors: true, side: lot.side })));
            mesh.name = 'still-props';
            mesh.castShadow = lot.cs;
            mesh.receiveShadow = lot.rs;
            g.add(mesh);
            var s = out.boundingSphere;
            // As far off as its own props went, from the near side of it.
            registerCull(mesh, s.center.x, s.center.y, s.center.z, s.radius, { shadow: lot.cs, maxDist: lot.far ? lot.far + s.radius : 0 });
        }
        // Groups with nothing left in them.
        for (i = g.children.length - 1; i >= from; i--) {
            var left = false, was = g.children[i];
            was.traverse(function (o) { if (o.isMesh || o.isLine || o.isPoints || o.isSprite || o.isLight || moving.has(o)) left = true; });
            if (left) continue;
            g.remove(was);
            R.cullChunks = R.cullChunks.filter(function (c) { return c.mesh !== was; });
        }
    }

    /* The pieces of one rigid thing (a loop's track, a turntable's marks, a
       raft's float) as one mesh a material. Only the group's own plain
       children: nothing may hold on to one to move or hide it later. The
       group itself can still move, and the vertices stay where they were. */
    function fuse(g) {
        var lots = {}, key;
        g.children.slice().forEach(function (o) {
            if (!o.isMesh || o.isInstancedMesh || o.children.length || !o.visible || Array.isArray(o.material)) return;
            var geo = o.geometry;
            if (o.material.vertexColors || (o.material.map && !geo.attributes.uv) || o.customDepthMaterial || !geo.attributes.normal || o.userData.moves) return;
            key = [o.material.uuid, o.renderOrder, o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0].join();
            (lots[key] || (lots[key] = [])).push(o);
        });
        for (key in lots) {
            var list = lots[key], pos = [], nor = [], uv = [], idx = [], pic = list[0].material.map;
            if (list.length < 2) continue;
            list.forEach(function (o) {
                var geo = o.geometry, p = geo.attributes.position, n = geo.attributes.normal, base = pos.length / 3, k;
                o.updateMatrix();
                var cnt = (geo.index || p).count, flip = o.matrix.determinant() < 0;
                _sn.getNormalMatrix(o.matrix);
                for (k = 0; k < p.count; k++) {
                    _sv.fromBufferAttribute(p, k).applyMatrix4(o.matrix);
                    pos.push(_sv.x, _sv.y, _sv.z);
                    _sv.fromBufferAttribute(n, k).applyMatrix3(_sn).normalize();
                    nor.push(_sv.x, _sv.y, _sv.z);
                    if (pic) uv.push(geo.attributes.uv.getX(k), geo.attributes.uv.getY(k));
                }
                for (k = 0; k < cnt; k++) {
                    var j = flip ? k - k % 3 + 2 - k % 3 : k;
                    idx.push((geo.index ? geo.index.getX(j) : j) + base);
                }
                g.remove(o);
            });
            var out = new THREE.BufferGeometry();
            out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
            if (pic) out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
            out.setIndex(idx);
            var m = new THREE.Mesh(out, list[0].material);
            m.name = 'fused';
            m.renderOrder = list[0].renderOrder;
            m.castShadow = list[0].castShadow;
            m.receiveShadow = list[0].receiveShadow;
            g.add(m);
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
            var cnt = pos.count, pa = pos.array;
            if (g.attributes.fwyRim) {
                if (!rim) rim = new Uint8Array(verts);
                rim.set(g.attributes.fwyRim.array, at);
            }
            var dx = p.x - sx, dy = p.y - sy, dz = p.z - sz, o3 = at * 3;
            for (k = 0; k < cnt; k++) {
                var k3 = k * 3;
                P3[o3 + k3] = pa[k3] + dx;
                P3[o3 + k3 + 1] = pa[k3 + 1] + dy;
                P3[o3 + k3 + 2] = pa[k3 + 2] + dz;
            }
            if (nor) N3.set(nor.array, o3);
            if (uv) U2.set(uv.array, at * 2);
            if (ix) {
                var iarr = ix.array, ic = ix.count;
                for (k = 0; k < ic; k++) I[ia++] = iarr[k] + at;
            } else {
                for (k = 0; k < cnt; k++) I[ia++] = at + k;
            }
            at += cnt;
            if (!p.keep) g.dispose();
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
            if (!geo.index.count) continue;      // all of it lies under something else
            var bare = bareFirst(geo, lot.parts);
            mesh = new THREE.Mesh(geo, lot.mat);
            mesh.receiveShadow = true;
            mesh.castShadow = !!lot.castShadow;
            mesh.frustumCulled = true;
            mesh.renderOrder = DRAW_LATE.ground;
            group.add(mesh);
            if (R.farTurf && !lot.castShadow) {
                farMember('ground|' + lot.mat.uuid, mesh, geo.boundingSphere.center.x, geo.boundingSphere.center.z, geo.boundingSphere.radius, 0, bare);
            }
            if (bare < geo.index.count) {
                var gs = geo.boundingSphere;
                R.grounds.push({ mesh: mesh, x: gs.center.x, z: gs.center.z, r: gs.radius, bare: bare });
            }
        }
    }

    /* Puts the triangles no grass covers first in the index and says how many
       indices they take, so ground under a lawn that is a solid mat from here
       (render-trees.js, solidFrom) is left out by drawing only those. */
    var COVERED = 0.1;
    function bareFirst(geo, parts) {
        var I = geo.index.array, out = new I.constructor(I.length), n = 0, end = I.length, i, k, at = 0, ia = 0;
        for (i = 0; i < parts.length; i++) {
            var p = parts[i], own = p.geo, ic = own.index ? own.index.count : own.attributes.position.count;
            var gr = p.lawn ? own.userData.growth : null, all = gr === true;
            for (k = ia; k < ia + ic; k += 3) {
                if (all || (gr && gr[I[k] - at] >= COVERED && gr[I[k + 1] - at] >= COVERED && gr[I[k + 2] - at] >= COVERED)) {
                    out[--end] = I[k + 2]; out[--end] = I[k + 1]; out[--end] = I[k];
                } else { out[n++] = I[k]; out[n++] = I[k + 1]; out[n++] = I[k + 2]; }
            }
            ia += ic; at += own.attributes.position.count;
        }
        I.set(out);
        return n;
    }

    // The far lawn (render-grass.js, farCells) after the near one in the same
    // index, for a draw range to pick. How long it is, or 0 for none.
    function addFar(geo, parts) {
        if (!parts.some(function (p) { return p.far; })) return 0;
        var I = geo.index.array, n = 0, at = 0, ia = 0, k, own;
        parts.forEach(function (p) { n += p.far ? p.far.length : p.geo.index ? p.geo.index.count : p.geo.attributes.position.count; });
        var all = new I.constructor(I.length + n), to = I.length;
        all.set(I);
        parts.forEach(function (p) {
            own = p.geo.index ? p.geo.index.count : p.geo.attributes.position.count;
            if (p.far) for (k = 0; k < p.far.length; k++) all[to++] = p.far[k] + at;
            else for (k = 0; k < own; k++) all[to++] = I[ia + k];
            ia += own; at += p.geo.attributes.position.count;
        });
        geo.setIndex(new THREE.BufferAttribute(all, 1));
        geo.setDrawRange(0, I.length);
        return n;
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
            var full = geo.index.count, farN = addFar(geo, lot.parts);
            mesh = new THREE.Mesh(geo, lot.mat);
            mesh.position.set(sx, 0, sz);
            mesh.receiveShadow = true;
            mesh.renderOrder = DRAW_LATE.shells - lot.layer * 0.01;
            mesh.visible = lot.layer < DW.shellCountFor();
            mesh.frustumCulled = true;
            mesh.matrixAutoUpdate = false;
            mesh.updateMatrix();
            group.add(mesh);
            if (R.farTurf) farMember('grass|' + lot.mat.uuid + '|' + lot.layer, mesh, sx, sz, maxR, farN ? full : 0, farN || full, lot.layer);
            R.shells.push({
                mesh: mesh, x: sx, z: sz, r: maxR, layer: lot.layer, batched: true, full: full, far: farN,
                k: lot.k, phase: (sx * 0.7 + sz * 1.3) % 6.283 + lot.f * 1.4
            });
        }
    }

    /* ── turf far off is one mesh a block ──────────────────────────────

       The cells above are small so that near the ball only what is in the
       picture is drawn, at the detail it needs. Most of them are far away,
       though, on a hole with its neighbours round it: 250 of the 590 draws on
       Landeryd's thirteenth, each a few hundred triangles. Past `solidFrom` a
       cell draws one known piece of itself (the top layer of its far lawn, or
       the ground no grass covers), so those pieces are copied into one mesh
       for each block of FAR_BLOCK, and stepFarTurf swaps the two. The cells
       are put away by their layers: `visible` is the rung's and the live
       world's (syncShellLayers, keptOff). */
    var FAR_BLOCK = 96, FAR_STILL = 48;      // FAR_STILL: from here on no blade sways (swayShells)
    function farMember(kind, mesh, x, z, r, start, count, layer) {
        var key = kind + '|' + Math.floor(x / FAR_BLOCK) + ',' + Math.floor(z / FAR_BLOCK);
        var b = R.farTurf[key] || (R.farTurf[key] = { layer: layer, parts: [], mesh: null, on: false });
        b.parts.push({ mesh: mesh, x: x, z: z, r: r, start: start, count: count });
    }

    // The blocks, once every cell is in: a middle and a reach each. One cell alone needs none.
    function farBlocks(group) {
        var all = R.farTurf, out = [], key;
        R.farTurf = null;
        for (key in all || {}) {
            var b = all[key], x = 0, z = 0, r = 0, n = 0;
            b.parts.forEach(function (p) { x += p.x; z += p.z; n += p.count; });
            if (b.parts.length < 2 || !n) continue;
            x /= b.parts.length; z /= b.parts.length;
            b.parts.forEach(function (p) { r = Math.max(r, Math.hypot(p.x - x, p.z - z) + p.r); });
            b.x = x; b.z = z; b.r = r; b.group = group;
            out.push(b);
        }
        R.farBlocks = out;
        // The top layer of the rung the hole opens on, behind the loading screen.
        var top = DW.shellCountFor() - 1;
        out.forEach(function (b) { if (b.layer === undefined || b.layer === top) farMesh(b); });
    }

    function farMesh(b) {
        var first = b.parts[0].mesh, names = Object.keys(first.geometry.attributes), verts = 0, count = 0, at = 0, ia = 0;
        names = names.filter(function (k) { return b.parts.every(function (p) { return p.mesh.geometry.attributes[k]; }); });
        // Only the points those triangles use.
        var maps = b.parts.map(function (p) {
            var I = p.mesh.geometry.index.array, m = new Int32Array(p.mesh.geometry.attributes.position.count).fill(-1), n = 0, k;
            for (k = p.start; k < p.start + p.count; k++) if (m[I[k]] < 0) m[I[k]] = n++;
            verts += n; count += p.count;
            return m;
        });
        var geo = new THREE.BufferGeometry(), index = verts > 65535 ? new Uint32Array(count) : new Uint16Array(count);
        names.forEach(function (k) {
            var a = first.geometry.attributes[k];
            geo.setAttribute(k, new THREE.BufferAttribute(new a.array.constructor(verts * a.itemSize), a.itemSize, a.normalized));
        });
        b.parts.forEach(function (p, i) {
            var g = p.mesh.geometry, I = g.index.array, m = maps[i], n = 0, v, k, s, size, from, to;
            for (v = 0; v < m.length; v++) if (m[v] >= 0) n++;
            names.forEach(function (name) {
                size = g.attributes[name].itemSize; from = g.attributes[name].array; to = geo.attributes[name].array;
                for (v = 0; v < m.length; v++) if (m[v] >= 0) for (s = 0; s < size; s++) to[(at + m[v]) * size + s] = from[v * size + s];
                // A cell of grass stands on its own middle; the block's points are the world's.
                if (name === 'position' && b.layer !== undefined) for (v = at; v < at + n; v++) { to[v * 3] += p.x; to[v * 3 + 2] += p.z; }
            });
            for (k = p.start; k < p.start + p.count; k++) index[ia++] = m[I[k]] + at;
            at += n;
        });
        geo.setIndex(new THREE.BufferAttribute(index, 1));
        geo.computeBoundingSphere();
        var mesh = b.mesh = new THREE.Mesh(geo, first.material);
        mesh.name = 'far-turf';
        mesh.receiveShadow = true;
        mesh.renderOrder = first.renderOrder;
        mesh.matrixAutoUpdate = false;
        mesh.layers.mask = 0;
        b.group.add(mesh);
    }

    /* Which blocks are drawn whole, from here. `solid` is solidFrom's: nearer
       than that a cell draws more than its far piece. After a change of rung
       the new top layer's meshes are made one a call. */
    DW.stepFarTurf = function (cx, cz, solid, top, shot, pad) {
        var made = false;
        (R.farBlocks || []).forEach(function (b) {
            var d = Math.hypot(b.x - cx, b.z - cz) - b.r;
            var onPath = !!(shot && DW.shotNear(shot, b.x, b.z, (pad || 0) + b.r));
            var on = (b.layer === undefined || b.layer === top) && d > solid && d > FAR_STILL && !onPath;
            if (on && !b.mesh) {
                if (made) on = false;
                else { farMesh(b); made = true; }
            }
            if (b.mesh && DW.keptOff(b.parts[0].mesh)) on = false;
            if (on !== b.on) {
                b.on = on;
                b.mesh.layers.mask = on ? 1 : 0;
                b.parts.forEach(function (p) { p.mesh.userData.far = on; p.mesh.layers.mask = on ? 0 : 1; });
            }
            // One set at a time: a rung's top layer is some 10 MB of a big hole.
            if (b.mesh && b.layer !== undefined && b.layer !== top) {
                b.group.remove(b.mesh);
                b.mesh.geometry.dispose();
                b.mesh = null;
            }
        });
    };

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
    function smallNormals(a) {
        var n = a.length / 3, out = new Int8Array(n * 4);
        for (var i = 0; i < n; i++) for (var k = 0; k < 3; k++) out[i * 4 + k] = Math.round(a[i * 3 + k] * 127);
        return out;
    }
    function smallUv(a) {
        var out = new Uint16Array(a.length), i;
        for (i = 0; i < a.length; i++) {
            if (!(a[i] >= 0 && a[i] <= 1)) return new THREE.BufferAttribute(a, 2);   // a bark that repeats
            out[i] = Math.round(a[i] * 65535);
        }
        return new THREE.BufferAttribute(out, 2, true);
    }
    function standAll(group) {
        var lots = R.standing, key, lot, i, k, part, pos, nor, uv, ix, at, ia, mesh, geo;
        R.standing = null;
        /* Crowns in five shades of green were five draws a stretch of wood.
           They are one, with the shade in the vertices (DW.crownMat). */
        for (key in lots || {}) {
            var plain = lots[key], kind = plain.mat.userData.crown;
            if (kind === undefined) continue;
            var all = lots['crown|' + kind] || (lots['crown|' + kind] = { mat: DW.crownMat(kind), crown: true, parts: [], verts: 0, idx: 0 });
            for (i = 0; i < plain.parts.length; i++) {
                plain.parts[i].tint = plain.mat.color;
                all.parts.push(plain.parts[i]);
            }
            all.verts += plain.verts;
            all.idx += plain.idx;
            delete lots[key];
        }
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
                            var tn = part.tint;
                            C3[(at + k) * 3] = (col ? col.getX(k) : 1) * (tn ? tn.r : 1);
                            C3[(at + k) * 3 + 1] = (col ? col.getY(k) : 1) * (tn ? tn.g : 1);
                            C3[(at + k) * 3 + 2] = (col ? col.getZ(k) : 1) * (tn ? tn.b : 1);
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
                // The largest meshes of a real course: a byte an axis for which
                // way it faces, and two bytes for a place in the leaf atlas.
                geo.setAttribute('normal', new THREE.BufferAttribute(smallNormals(N3), 4, true));
                geo.setAttribute('uv', smallUv(U2));
                if (C3) {
                    geo.setAttribute('color', new THREE.BufferAttribute(C3, 3));
                    geo.setAttribute('aLeaf', new THREE.BufferAttribute(L1, 1));
                }
                if (SW3) geo.setAttribute('aSway', new THREE.BufferAttribute(SW3, 3));
                geo.setIndex(new THREE.BufferAttribute(I, 1));
                geo.computeBoundingSphere();
                mesh = new THREE.Mesh(geo, lot.mat);
                mesh.receiveShadow = true;
                mesh.castShadow = !(R.castTrees && (lot.crown || lot.mat === R.surf.trunkBark));
                mesh.frustumCulled = true;
                if (lot.mat.alphaTest && lot.mat.map) mesh.customDepthMaterial = DW.leafDepth();
                // How many things this mesh is, for the inspector and the tests.
                mesh.userData.standing = sub.parts.length;
                group.add(mesh);
            }
        }
    }

    function skyDome(theme, weather) {
        // How much of an evening's gold and rose is in the sky (SKY_FS). Its top keeps its blue.
        var dusk = weather.id === 'golden' && sunBalance(theme, weather).day ? 0.85 : 0;
        var over = dusk ? Object.assign({}, weather, { tintAmt: weather.tintAmt * (weather.lift ? 0.35 : 0.12) }) : weather;
        var mat = new THREE.ShaderMaterial({
            side: THREE.BackSide, depthWrite: false, fog: false,
            uniforms: {
                top: { value: DW.deepSky(DW.skyTint(theme.sky[0], over, true), theme, weather, 0.55) },
                // (A drawn course's evening tint is strong: all over, it made the sky one flat salmon.)
                bottom: { value: DW.deepSky(DW.skyTint(theme.sky[1], weather.lift ? weather : over, true), theme, weather, 0.9) },
                /* Not converted, unlike everything else in here. This is the
                   colour the horizon has to *match*, and what it is matching
                   is three.js's own fog on the lit materials — which reads the
                   hex as a linear value, the way this game's whole palette
                   does. Convert it and the sky ends a visibly different colour
                   from the ground it is supposed to be meeting, which is a
                   seam right across the middle of the picture. */
                fogColour: { value: DW.airTint(theme, weather) },
                sunColour: { value: DW.lin(theme.sun) },
                // Cloud colours are written for daylight. On the course that
                // is played after dark the same cloud is lit by a fraction as
                // much, and a white one over a night sky reads as a hole in it.
                cloudTop: { value: DW.lin(weather.cloudTop).multiplyScalar(theme.cloudLum || 1) },
                cloudBase: { value: DW.lin(weather.cloudBase).multiplyScalar(theme.cloudLum || 1) },
                sunDir: { value: new THREE.Vector3(0, 1, 0) },
                sunI: { value: weather.sun },
                sharp: { value: weather.sunSharp },
                // Thick air, tall haze. Clamped so a clear sky still gets a
                // few degrees of it rather than a hard edge at the water line.
                hazeTop: { value: Math.max(0.10, Math.min(0.34, 0.40 - 0.17 * weather.fog)) },
                // Only after dark, and a solid overcast puts them out.
                starI: { value: (theme.stars || 0) * (1 - weather.cloud * 0.85) },
                cloudA: { value: null }, cloudB: { value: null },
                byA: { value: new THREE.Vector2() }, byB: { value: new THREE.Vector2() },
                dusk: { value: dusk },
                vivid: { value: dusk && !weather.lift ? 1 : 0 },
                cloudK: { value: 0 }, cloudMix: { value: 0 }
            },
            vertexShader: SH.SKY_VS,
            fragmentShader: SH.SKY_FS
        });
        var mesh = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 20), mat);
        mesh.renderOrder = DRAW_LATE.sky;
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
                    // `n`: the side as it is lit, where the curve goes on past this piece.
                    var ns = f.n || f.s;
                    nrm.push(ns[0] * p[2], p[3], ns[1] * p[2]);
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
        if ((kind !== 'rail' && kind !== 'mirror') || wall.tower || !(wall.h > 0.2)) return false;
        if (wall.move || wall.spin || wall.swing || wall.orbit || wall.bend) return false;
        var along = wall.w >= wall.d, len = along ? wall.w : wall.d, t = along ? wall.d : wall.w;
        return t <= 0.7 && len >= t * 1.1;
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
    var SMOOTH_TURN = 0.8;      // the cosine of the sharpest turn that is drawn as a curve
    function railJoins(walls) {
        var info = [], i, j, a;
        for (i = 0; i < walls.length; i++) {
            var w = walls[i];
            // A sloped one's top is not where its box ends: it meets nothing level but its own ramp's end.
            if (!roundRailOK(w) || w.slope) { info.push(null); continue; }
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
                        /* A shallow corner is a curve laid as chords (a traced
                           outline's kerb): lit on the shared side both pieces
                           have there, or it reads as chopped. */
                        var tw = e[0] * -ej[0] + e[1] * -ej[1];
                        if (tw > SMOOTH_TURN && walls[j].kind === walls[i].kind) {
                            var sg = J.S[0] * I.S[0] + J.S[1] * I.S[1] < 0 ? -1 : 1;
                            var ax = I.S[0] + sg * J.S[0], az = I.S[1] + sg * J.S[1], sl2 = Math.hypot(ax, az);
                            cand.n = [(ax * I.S[0] + az * I.S[1]) / sl2, (ax * I.T[0] + az * I.T[1]) / sl2];
                        }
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
        function side(e) { return e.n && [S[0] * e.n[0] + T[0] * e.n[1], S[1] * e.n[0] + T[1] * e.n[1]]; }
        var fr = [{ o: [-T[0] * h0, 0, -T[1] * h0], s: S, t: T, k: -e0.k, n: side(e0) }];
        // The straight of a long rail is lit straight: the curve's shading keeps to its end.
        if (len > 1.6 && e0.n) fr.push({ o: [T[0] * (0.6 - len / 2), 0, T[1] * (0.6 - len / 2)], s: S, t: T });
        if (len > 1.6 && e1.n) fr.push({ o: [T[0] * (len / 2 - 0.6), 0, T[1] * (len / 2 - 0.6)], s: S, t: T });
        fr.push({ o: [T[0] * h1, 0, T[1] * h1], s: S, t: T, k: e1.k, n: side(e1) });
        return sweepRail(prof, fr);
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
        // Beside a spiral ramp (courses.spiralKerbs) the whole rail climbs with it.
        if (b.climb) (function (pa) {
            for (var q = 0; q < pa.count; q++) pa.setY(q, pa.getY(q) + P.padHeight(b.climb, b.cx + pa.getX(q), b.cz + pa.getZ(q)));
        })(geo.attributes.position);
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
            var ex = b.cx + Math.cos(e[1]) * b.R, ez = b.cz + Math.sin(e[1]) * b.R, eh = b.h, ey = b.climb ? P.padHeight(b.climb, ex, ez) : 0;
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
            cap.position.set(ex, b.base + ey + eh / 2, ez);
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
        var from = group.children.length;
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
            // Out to the sails' tips, and back to behind the tower.
            var z0 = hz - 0.2, z1 = mz + 0.95;
            DW.addScreen(group, from, { cx: sl.hx, cz: (z0 + z1) / 2, hw: L * 0.75, hd: (z1 - z0) / 2, base: 0.4, top: sl.hy + L });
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

    // Trees and grass: 'auto' follows the graphics level, 'rich' and 'plain' do not.
    function setNature(n) {
        R.nature = n === 'rich' || n === 'plain' ? n : 'auto';
        DW.pickNature();
        DW.syncTurf(R.holeGroup);
        return R.nature;
    }

    /* The browser took the graphics memory (a phone does, from a tab left in
       the background) and has given it back. three.js uploads its geometry
       and textures again by itself, but the canvases the textures were
       painted on may be blank by then (config.js → `paperTex`). What was *drawn* into a
       texture once is gone, and is drawn again here: the bag's studio room
       and the pond's surroundings. The shadow map and the post chain draw
       themselves every frame. Runs after three.js's own handler. */
    function afterLoss() {
        glOwner = 'golf';
        keptProgLen = 0;
        // Coats still compiling went with the old context: put them on as they are.
        if (latePending) { latePending = null; wearLate(); }
        G3.mendPaper();
        TX.forget();
        try { if (G3.bag && G3.bag.relight) G3.bag.relight(R.renderer); } catch (e) { console.warn('relight', e); }
        for (var i = 0; i < R.waterMats.length; i++) R.waterMats[i].uniforms.envMix.value = 0;
        R.waterCapture = { at: null, face: 0, mix: 0 };
        R.waterEnvDirty = true;
        DW.forgetClouds();
        // A live world is built again behind the stand-in, and comes up when it is ready.
        if (G3.backdrop && G3.backdrop.shared) {
            G3.backdrop.reboot();
            if (R.place) setPlace(R.hole);
        }
        govReset(3);
    }

    /* One reusable environment cubemap for water reflections. Baked once per
       hole (bakeWaterEnv) so every pond, burn and sea reflects the real sky
       dome, clouds, trees, banks and clubhouse at zero per-frame render cost. */
    function waterEnvTarget() {
        if (!R.waterEnvRT && THREE.WebGLCubeRenderTarget) {
            R.waterEnvRT = new THREE.WebGLCubeRenderTarget(256, {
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
        var shore = !!(opts && opts.shore), flow = !!(opts && opts.flow), crisp = !!(opts && opts.crisp), calm = !!(opts && opts.calm);
        var wKey = alpha + '|' + (shore ? 1 : 0) + '|' + (flow ? 1 : 0) + (crisp ? 'c' : '') + (calm ? 'm' : '') + '|' + (R.prettyWater ? 1 : 0) + (opts && opts.skyOnly ? '|sky' : '') + (opts && opts.paddy ? '|paddy' : '') + (opts && opts.hot ? '|hot' : '') + (opts && opts.syrup ? '|syrup' : '') + (opts && opts.brook ? '|brook' : '') + (opts && opts.shoal ? '|shoal' : '');
        if (R.waterMatCache && R.waterMatCache[wKey]) return R.waterMatCache[wKey];
        var deep = DW.lin(theme.water);
        // A hand of water over mud: silver and olive, not the blue of a pond.
        if (opts && opts.paddy) deep.lerp(DW.lin(0x8c9a78), 0.8);
        // A hot spring is milky turquoise, whatever the ponds round it are.
        if (opts && opts.hot) deep.lerp(DW.lin(0x74c6bd), 0.85);
        var shallow = deep.clone().lerp(DW.lin(0xffffff), 0.18);
        var defs = R.prettyWater ? { PRETTY: '' } : {};
        // Long-game water (shoreSheet, addCreek) carries per-vertex shore
        // data; mini golf water never does and compiles without it.
        if (shore) defs.SHORE = '';
        if (flow) defs.FLOW = '';
        if (crisp) defs.CRISP = '';
        if (calm) defs.CALM = '';
        if (opts && opts.syrup) defs.SYRUP = '';
        if (opts && opts.brook) defs.BROOK = '';
        if (opts && opts.shoal) defs.SHOAL = '';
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
                pace: { value: 1 },
                gloss: { value: 1 },
                chop: { value: 1 },
                rain: { value: 0 },
                fogNear: { value: 24 },
                fogFar: { value: 95 },
                alpha: { value: alpha },
                wind: { value: new THREE.Vector2(0.4, 0.9) },
                envMap: { value: envRT ? envRT.texture : null },
                envMix: { value: 0 },
                envAt: { value: R.waterEnvAt || (R.waterEnvAt = new THREE.Vector4(0, 0, 0, 45)) },
                shoalMap: { value: null }, shoalAt: { value: new THREE.Vector4() },
                cupHole: R.cupHole,
                ripN: R.ripN, ripA: R.ripA, ripB: R.ripB
            },
            vertexShader: SH.WATER_VS,
            fragmentShader: SH.WATER_FS,
            transparent: alpha < 1
        });
        // A lake to the horizon reflects the sky alone: the baked surroundings
        // are one spot's, and drew that spot's trees kilometres long on it.
        mat.userData.skyOnly = !!(opts && opts.skyOnly);
        R.waterMats.push(mat);
        if (R.waterMatCache) R.waterMatCache[wKey] = mat;
        return mat;
    }

    // On a shared estate let the tee draw first. Then render one face per
    // game frame. Water sees only the sky until the last face has mipmaps.
    // A new build replaces the job, even if the picker paused it mid-cube.
    function stepWaterEnv(dt, still) {
        if (!R.waterEnvDirty) return;
        // The clouds are in the reflection, so they come first.
        if (!still && R.waterCapture && DW.cloudsBusy()) return;
        var job = still ? null : R.waterCapture;
        // A portal's screen-space backdrop cannot be seen by a cube camera.
        if (!R.renderer || !R.waterMats.length || !R.holeGroup || R.place || !waterEnvTarget()) {
            R.waterEnvDirty = false;
            R.waterCapture = null;
            return;
        }
        if (job && !job.at) {
            job.at = reflectionPoint(R.hole, R.theme);
            return;
        }
        var at = job ? job.at : reflectionPoint(R.hole, R.theme);
        if (!job || job.face < 6) {
            // A face is a second drawing of the course on top of the frame's
            // own, so they are kept apart: never two frames running.
            if (job && (job.rest = (job.rest || 0) - dt) > 1e-6) return;
            if (job) job.rest = 0.05;
            bakeWaterEnv(at, job ? job.face : null);
            if (job && ++job.face < 6) return;
            // Retained materials all hold this same vector.
            R.waterEnvAt.set(at.x, at.y, at.z, 45);
        }
        // Ease from sky to pond to avoid a flash on still water.
        var mix = job ? Math.min(1, job.mix + dt / 0.12) : 1;
        for (var i = 0; i < R.waterMats.length; i++) {
            var mat = R.waterMats[i];
            if (!mat.userData.skyOnly) mat.uniforms.envMix.value = mix;
        }
        if (mix < 1) job.mix = mix;
        else {
            R.waterEnvDirty = false;
            R.waterCapture = null;
        }
    }

    function reflectionPoint(hole, theme) {
        var seaOnly = !!(theme && theme.surround === 'water');
        var px = 0, py = (theme && theme.surroundY !== undefined ? theme.surroundY : -0.9) + 2.5, pz = 0;
        var teeX = hole && hole.tee ? hole.tee.x : 0;
        var teeZ = hole && hole.tee ? hole.tee.z : 0;
        var best = null, bestD2 = Infinity, i;
        // The water nearest the line of play is the one that is looked at.
        var cupX = hole && hole.cup ? hole.cup.x : teeX, cupZ = hole && hole.cup ? hole.cup.z : teeZ;
        function offLine(x, z) {
            var lx = cupX - teeX, lz = cupZ - teeZ, k = Math.max(0, Math.min(1, ((x - teeX) * lx + (z - teeZ) * lz) / (lx * lx + lz * lz || 1)));
            return Math.pow(teeX + lx * k - x, 2) + Math.pow(teeZ + lz * k - z, 2);
        }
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
            var d2 = offLine(wx, wz);
            if (d2 < bestD2) { bestD2 = d2; best = { x: wx, y: w.y + 0.45, z: wz }; }
        }
        if (best) {
            px = best.x; py = best.y; pz = best.z;
        } else if (hole && hole.tee && hole.cup) {
            px = (hole.tee.x + hole.cup.x) * 0.5;
            pz = (hole.tee.z + hole.cup.z) * 0.5;
        }

        return { x: px, y: py, z: pz, seaOnly: seaOnly };
    }

    function bakeWaterEnv(at, face) {
        var rt = R.waterEnvRT, cube = R.waterCubeCam, i;
        // Hide water meshes (avoid self-reflection feedback) and transient HUD
        // elements during the capture. On open-sea courses,
        // capture only the outer environment (sky, clouds, distant islands and
        // coast) so a close-up lighthouse or rail does not stretch across the
        // whole ocean.
        var hidden = [];
        function hide(o) {
            if (o && o.visible) { o.visible = false; hidden.push(o); }
        }
        if (at.seaOnly && R.outer) {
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
        // An island green has the pin beside the camera: a smear across the pond.
        hide(R.pin);
        // Close-up tee blades and putting grid lines are invisible in pond mirrors.
        hide(R.grassBlades);
        hide(R.greenGrid);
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
        if (face === null && hadInstCull) updateInstCull(0, 0, true, false, null);
        // Turf shells are stacked alpha-tested grass layers; the solid grass
        // pad underneath is the same green, so skipping them cuts bake fill
        // rate sharply on phones and SwiftShader with no visible difference.
        for (i = 0; i < (R.shells || []).length; i++) hide(R.shells[i].mesh);
        for (i = 0; i < (R.farBlocks || []).length; i++) if (R.farBlocks[i].layer !== undefined && R.farBlocks[i].mesh) hide(R.farBlocks[i].mesh);

        var skyMesh = R.skyMesh, prevSkyPos = null;
        if (skyMesh) {
            prevSkyPos = skyMesh.position.clone();
            skyMesh.position.copy(at);
            skyMesh.updateMatrixWorld(true);
        }

        var prevShadowAuto = R.renderer.shadowMap.autoUpdate;
        var prevRT = R.renderer.getRenderTarget();
        var prevXR = R.renderer.xr.enabled, mipmaps = rt.texture.generateMipmaps;
        rt.texture.encoding = R.renderer.outputEncoding;
        var peekR = DW.PEEK_U.r.value, peekEye = peekR.z;
        peekR.z = 0;     // the cone is the player's eye, not the pond's
        DW.LEAF_U.cut.value = 0.5;
        R.renderer.shadowMap.autoUpdate = false;
        try {
            cube.position.copy(at);
            cube.updateMatrixWorld(true);
            if (face === null) {
                cube.update(R.renderer, R.scene);
            } else {
                // Same face order and mipmap policy as three r128 CubeCamera.update.
                var cam = cube.children[face];
                R.renderer.xr.enabled = false;
                rt.texture.generateMipmaps = mipmaps && face === 5;
                DW.reflectionTrees(cam);
                R.renderer.setRenderTarget(rt, face);
                R.renderer.render(R.scene, cam);
            }
        } finally {
            rt.texture.generateMipmaps = mipmaps;
            R.renderer.xr.enabled = prevXR;
            peekR.z = peekEye;
            DW.LEAF_U.cut.value = 0.1;
            R.renderer.setRenderTarget(prevRT);
            R.renderer.shadowMap.autoUpdate = prevShadowAuto;
            if (skyMesh && prevSkyPos) {
                skyMesh.position.copy(prevSkyPos);
                skyMesh.updateMatrixWorld(true);
            }
            for (i = 0; i < hidden.length; i++) hidden[i].visible = true;
            for (i = 0; i < shownCull.length; i++) shownCull[i].visible = false;
            if ((face !== null || hadInstCull) && R.camera) {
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
        if (w.mud) addWetEdge(group, w);
        // A hair over the level, so it does not fight the world's ground at the shore.
        mesh.position.y = 0.01;
        group.add(mesh);
    }

    /* The wet edge of a pond the rain has filled: the ground from a little
       under the waterline to MUD over it, darkened, most at the water and
       fading out up the bank. Laid on the grid itself, so the pond ends in
       mud the shape of the land and not in a line cut across it (the owner,
       of The Rain Pond: "natural look instead of overlay"). */
    var MUD = 0.3;
    function addWetEdge(group, w) {
        var G = w.grid, pos = [], col = [], idx = [], i, k, n = 3;   // n: each cell cut n × n, so the fade is smooth
        var W = (G.nx - 1) * n + 1, D = (G.nz - 1) * n + 1;
        for (k = 0; k < D; k++) for (i = 0; i < W; i++) {
            var ci = Math.min(G.nx - 2, Math.floor(i / n)), ck = Math.min(G.nz - 2, Math.floor(k / n)), u = i / n - ci, v = k / n - ck, q = ck * G.nx + ci;
            var h = (G.h[q] * (1 - u) + G.h[q + 1] * u) * (1 - v) + (G.h[q + G.nx] * (1 - u) + G.h[q + G.nx + 1] * u) * v;
            var x = G.x0 + i / n * G.d, z = G.z0 + k / n * G.d, up = h - w.y;
            // The edge wanders, or it is a contour line.
            up += 0.05 * Math.sin(x * 1.7 + z * 0.6) + 0.04 * Math.sin(z * 2.3 - x * 0.9);
            var a = up > MUD || x < w.x - 1 || x > w.x + w.w + 1 || z < w.z - 1 || z > w.z + w.d + 1 ? 0 : Math.min(1, 1 - Math.max(0, up) / MUD);
            pos.push(x, h + 0.03, z); col.push(0.05, 0.035, 0.02, 0.62 * a * a);
        }
        // Only the points the wet cells use go to the mesh, not the whole grid.
        var at = [], P3 = [], C4 = [];
        function use(p) {
            if (at[p] === undefined) {
                at[p] = P3.length / 3;
                P3.push(pos[p * 3], pos[p * 3 + 1], pos[p * 3 + 2]);
                C4.push(col[p * 4], col[p * 4 + 1], col[p * 4 + 2], col[p * 4 + 3]);
            }
            return at[p];
        }
        for (k = 0; k < D - 1; k++) for (i = 0; i < W - 1; i++) {
            q = k * W + i;
            if (col[q * 4 + 3] + col[(q + 1) * 4 + 3] + col[(q + W) * 4 + 3] + col[(q + W + 1) * 4 + 3] < 0.01) continue;
            [q, q + W, q + 1, q + 1, q + W, q + W + 1].forEach(function (p) { idx.push(use(p)); });
        }
        if (!idx.length) return;
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(C4, 4));
        geo.setIndex(idx);
        group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false })));
    }

    /* The world's own water on a tour hole (`hole.wetGrid`, physics →
       wetCell), for when the world is not on screen. Live, the world draws
       its stream and this is put away with the ghosts; without it nothing
       drew the water at all, so the Glowwood's stand-in was a dry gully with
       a teal fairway beside it that read as the stream (the owner: "this map
       is broken"). Drawn where the ball drowns: a sheet draped over the bed
       of the wet cells, its shore about half way to the next dry grid point,
       which is where wetCell's box ends. */
    /* The things a ball is turned by on a table (`hole.things`, physics →
       collideThings), as plain shapes: only seen where the live world that
       has the real ones is not on screen. */
    function addThings(group, hole) {
        hole.things.forEach(function (t) {
            var y0 = Math.max(0, t.y0), h = t.y1 - y0, geo, m;
            if (t.w === t.c && t.d === t.c) geo = new THREE.CylinderGeometry(t.c, t.c, h, 40);
            else {
                var s = new THREE.Shape(), a = t.w, b = t.d, c = t.c;
                s.moveTo(a, b - c); s.absarc(a - c, b - c, c, 0, Math.PI / 2);
                s.absarc(c - a, b - c, c, Math.PI / 2, Math.PI);
                s.absarc(c - a, c - b, c, Math.PI, Math.PI * 1.5);
                s.absarc(a - c, c - b, c, Math.PI * 1.5, Math.PI * 2);
                geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 10 });
                geo.rotateX(Math.PI / 2); geo.translate(0, h / 2, 0);
            }
            m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: t.look, roughness: 0.6 }));
            m.position.set(t.x, y0 + h / 2, t.z);
            m.rotation.y = -t.a;
            m.castShadow = m.receiveShadow = true;
            group.add(m);
        });
    }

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
        if (c.whale) {
            var wh = DW.addWhale(group, c.whale);
            R.crusts.push({ crust: c, mesh: wh.body, step: wh.step });
            return;
        }
        if (c.slab) { addSlab(group, c); return; }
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

    /* A slab of basalt that comes up out of the lava and goes down again
       (`crusts[i].slab`, Cooling Lake): the crust's own pad cut thick, dark
       stone with a red-hot foot. The physics has it all there or not at
       all, so the picture is up at the moment it sets: it climbs for
       SLAB_RISE seconds before that, and trembles and heats while the melt
       is coming. */
    var SLAB_RISE = 0.5, SLAB_SINK = 0.6, SLAB_DEEP = 0.75;
    function addSlab(group, c) {
        var p = c.pad, r = 0.42, w = c.w / 2 - 0.05, d = c.d / 2 - 0.05, sh = new THREE.Shape();
        sh.moveTo(-w + r, -d); sh.lineTo(w - r, -d); sh.lineTo(w, -d + r); sh.lineTo(w, d - r);
        sh.lineTo(w - r, d); sh.lineTo(-w + r, d); sh.lineTo(-w, d - r); sh.lineTo(-w, -d + r);
        var geo = new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 });
        geo.rotateX(Math.PI / 2);
        var top = new THREE.MeshPhongMaterial({ color: 0x352d2f, specular: 0x4a3d36, shininess: 18, emissive: 0xff4a10, emissiveIntensity: 0, flatShading: true });
        var side = new THREE.MeshPhongMaterial({ color: 0x2c2426, emissive: 0xc2320a, emissiveIntensity: 0.55, flatShading: true });
        var mesh = new THREE.Mesh(geo, [top, side]);
        mesh.position.set(c.x + c.w / 2, p.y - 0.045, c.z + c.d / 2);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.userData.moves = true;
        group.add(mesh);
        var y0 = mesh.position.y;
        R.crusts.push({ crust: c, mesh: mesh, step: function (f, cr, clock) {
            var u = f.age, down = 0;
            if (!f.set) down = Math.max(0, Math.min(1, (u - cr.open) / SLAB_SINK, (cr.period - u) / SLAB_RISE));
            down = down * down * (3 - 2 * down);
            var shake = f.set ? f.warn * 0.012 * Math.sin(clock * 46) : 0;
            mesh.position.y = y0 - down * SLAB_DEEP + shake;
            mesh.visible = down < 0.995;
            top.emissiveIntensity = f.set ? f.warn * f.warn * 0.5 : 0.5;
        } });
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
            if (c.step) { c.step(f, c.crust, R.clock); continue; }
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
       rectangle's own edge counts as shore where water meets its kerb.
       Tiles of an open river have no such kerb. A whitewater burn also
       gets its distance down and across the line and the direction
       downstream, which is what makes it run. */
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
            // The waterline itself, and which way the water lies from it
            // (scenery.shoreStones).
            var list = R.shoreline || (w.cut && !w.line && !w.river && !w.ghost ? R.pondEdge : null);
            if (list) {
                var ax = w.x + (a % nx) * hx, az = w.z + Math.floor(a / nx) * hz, along = b === a + 1;
                list.push({ x: ax + (along ? va : 0), z: az + (along ? 0 : va), y: w.y,
                    dx: along ? (da > 0 ? -1 : 1) : 0, dz: along ? 0 : (da > 0 ? -1 : 1), laid: !!w.paddy, step: len });
            }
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
        // Only whitewater reads distance and direction along the burn.
        // At life size its foam met in the middle and turned creeks white,
        // so real courses use the quiet pond shader.
        var line = !G3.realHole(hole) && w.line && w.line.length > 1 ? w.line : null, cum = [0];
        if (line) for (c = 1; c < line.length; c++) {
            cum.push(cum[c - 1] + Math.hypot(line[c][0] - line[c - 1][0], line[c][1] - line[c - 1][1]));
        }
        var pos = new Float32Array(N * 3), sh = new Float32Array(N * 4), fl = line ? new Float32Array(N * 2) : null;
        for (k = 0; k < nz; k++) for (i = 0; i < nx; i++) {
            c = k * nx + i;
            var x = w.x + i * hx, z = w.z + k * hz;
            var edge = Math.min(i * hx, (nx - 1 - i) * hx, k * hz, (nz - 1 - k) * hz);
            // A river tile, or one piece of a creek, ends in open water. Only the terrain crossing
            // makes a bank there, or the shader paints dark seams across it.
            var m = dep[c] > 0 ? (w.river || (w.reach && G3.realHole(hole)) ? mag[c] : Math.min(mag[c], edge)) : -mag[c];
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

    // A made-up long hole on a course of its own: not Home Turf, whose bake
    // says which ponds are cut, and not a tour world.
    function drawnLong(hole) { return G3.sizes(hole).kind === 'long' && !R.place; }

    /* Which waters each pad runs down into, so its blades stop at the
       waterline (render-grass.js, `banks`) as Home Turf's do. Rough stands
       0.2 tall, and through solid water to the line its tips were saw teeth. */
    function wetBanks(hole) {
        hole.pads.forEach(function (p) {
            if (p.banks) return;
            var by = hole.water.filter(function (w) {
                return w.dip && w.x < p.x + p.w && w.x + w.w > p.x && w.z < p.z + p.d && w.z + w.d > p.z;
            });
            if (by.length) p.banks = by;
        });
    }

    function addWater(group, w, theme, hole) {
        // The sea under a whale is played flush with the quay and lies below it.
        if (w.tide && w.y !== w.low) { var sea = Object.assign({}, w); sea.y = w.low; w = sea; }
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
        var shored = !!(hole && hole.open && theme.surround !== 'water');
        var sheet = shored ? shoreSheet(w, hole, depthOpen) : null;
        // Ground over all of it: a river's tile under its own bank. It was
        // drawn as a whole box down there, six draws of nothing.
        if (shored && !sheet) return;
        if (sheet) {
            var sMat = waterMaterial(theme, { alpha: 0.86, shore: true, flow: !!sheet.attributes.flow,
                crisp: w.cut || w.river || G3.realHole(hole) || drawnLong(hole), calm: G3.realHole(hole) || !!w.paddy, paddy: !!w.paddy, hot: !!w.hot, syrup: !!w.syrup });
            if (R.waterSheetBatch && !w.ghost) {
                var wsKey = sMat.id + '|' + Math.floor(bx / 48) + ',' + Math.floor(bz / 48);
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
        if (sheet && w.reach) {
            // One piece of a creek that runs on into the next (`reach`): its
            // own sides would stand as dark bars across the water, and the
            // carved ground is the bed.
        } else if (sheet) {
            // Top face is drawn by shoreSheet; emit a single-material open-top
            // box (1 draw call instead of 5 multi-material box groups), batched
            // spatially on large estates.
            // A river's tiles stand side by side: their walls would be drawn
            // across it, seen through the water as a grid of dark lines.
            var murkGeo = w.river ? null : openTopBoxGeo(w.w, depth, w.d);
            if (!murkGeo) { /* the ground is its bed */ }
            else if (R.waterBatch && !w.ghost) {
                var mkKey = 'murk';      // a few triangles each: one draw for the hole
                var mkLot = R.waterBatch[mkKey] || (R.waterBatch[mkKey] = { mat: murk, receiveShadow: false, parts: [] });
                mkLot.parts.push({ geo: murkGeo, x: bx, y: w.y - depth / 2, z: bz });
            } else {
                var mesh = new THREE.Mesh(murkGeo, murk);
                mesh.position.set(bx, w.y - depth / 2, bz);
                group.add(mesh);
            }
        } else {
            // The sea round islands knows where they are (shoalMap).
            var shoal = hole ? DW.shoalMap(hole) : null, top = waterMaterial(theme, { alpha: shoal ? 1 : 0.86, shoal: !!shoal });
            if (shoal) {
                top.uniforms.shoalMap.value = shoal.map; top.uniforms.shoalAt.value.copy(shoal.at);
                top.addEventListener('dispose', function () { shoal.map.dispose(); });
            }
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
            var bdKey = 'bed';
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
        // On the long courses a clump is many thin stems, not a few tall spikes.
        var slim = drawnLong(hole);
        if (n < 2) return;
        var wet = R.weather ? (R.weather.wet || 0) : 0;
        var mud = new THREE.Color(spec.mud || 0x6a5a40).multiplyScalar((scanned ? 0.5 : 0.85) * (1 - wet * 0.25));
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
            var run = [], lip = [];
            /* On a scanned course the bank wobbles and the creek comes in short
               pieces: the wash follows the bank's even run and fades at both
               ends, or it was a row of pale wedges. */
            for (k = 0; scanned && k < n; k++) {
                var a0 = line[Math.max(0, k - 1)], a1 = line[Math.min(n - 1, k + 1)], al0 = Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) || 1;
                lip.push(shoreAt(line[k][0], line[k][1], -(a1[1] - a0[1]) / al0 * side, (a1[0] - a0[0]) / al0 * side));
            }
            for (k = 0; k < n; k++) {
                var p0 = line[Math.max(0, k - 1)], p1 = line[Math.min(n - 1, k + 1)];
                var tx = p1[0] - p0[0], tz = p1[1] - p0[1], tl = Math.hypot(tx, tz) || 1;
                var nx = -tz / tl * side, nz = tx / tl * side, px = line[k][0], pz = line[k][1];
                var d0 = scanned ? lip[k] : shoreAt(px, pz, nx, nz);
                if (d0 === null) { run.push(null); continue; }
                var reach = Math.max(0, Math.min(1, (DW.surNoise(px * 0.11 + side * 13, pz * 0.11 - side * 7) - 0.25) * 1.6));
                var gravel = DW.surNoise(px * 0.07 - 21, pz * 0.07 + side * 5) > 0.58 && reach > 0.3;
                // The mud is a beach some metres wide on the long game; at
                // life size that was a pale road along the creek.
                var bw = scanned ? 0.22 : slim ? 0.55 : 1;
                var outs = [d0 - 0.25 * bw, d0 + (0.1 + reach * 0.5) * bw, d0 + (0.25 + reach * 1.2) * bw];
                var al = [0.25 + 0.6 * reach, 0.1 + 0.6 * reach, 0];
                if (scanned) {
                    var by = [lip[k - 1], lip[k + 1]].filter(function (v) { return v !== null && v !== undefined; });
                    var even = by.reduce(function (s, v) { return s + v; }, d0) / (by.length + 1), ends = Math.min(1, Math.min(k, n - 1 - k) / 2);
                    for (j = 0; j < 3; j++) { outs[j] += even - d0; al[j] *= 0.5 * ends * (by.length > 1 ? 1 : 0); }
                }
                var c = gravel && !scanned ? grit : mud, base = pos.length / 3;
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
                var belts = hole.scenery && hole.scenery.belts;
                if (scanned && R.bankTufts && !belts) {
                    /* Real courses: tussocks close together down the bank, thick
                       where it is reedy and thinning out to bare turf between. */
                    var q1 = line[Math.min(n - 1, k + 1)], sx = q1[0] - px, sz = q1[1] - pz, along = Math.min(12, Math.ceil(Math.hypot(sx, sz) / 0.2));
                    for (var t = 0; t < along; t++) {
                        var r1 = DW.treeHash(px * 5.1 + t, pz * 3.3 + side), r2 = DW.treeHash(pz * 4.7 - t, px * 2.9 - side);
                        if (r1 > (reedy - 0.4) * 3.2) continue;
                        var tf = (t + r2) / along, tr = d0 + 0.5 * r2 * r2 - 0.04, ux = px + sx * tf + nx * tr, uz = pz + sz * tf + nz * tr, us = top(ux, uz);
                        if (!us || us.pad.kind !== 'rough' || us.y > w.y + 0.3) continue;
                        shoreTuft(ux, Math.max(us.y, w.y), uz, r2, reedy, wet);
                    }
                } else if (slim && !scanned && R.bankTufts && !belts) {
                    // A made-up long course: tussocks of rush at the waterline where the bank is reedy.
                    if (reedy < 0.45 || h1 > 0.85) continue;
                    for (var bt = 0; bt < 2; bt++) {
                        var b1 = DW.treeHash(px * 5.1 + bt, pz * 3.3 + side), b2 = DW.treeHash(pz * 4.7 - bt, px * 2.9 - side);
                        var vx = px + nx * (d0 + 0.3 * b1) + nz * (b2 - 0.5) * 0.7, vz = pz + nz * (d0 + 0.3 * b1) - nx * (b2 - 0.5) * 0.7, vs = top(vx, vz);
                        if (!vs || vs.pad.kind !== 'rough') continue;
                        var b3 = DW.treeHash(vx * 2.9, vz * 4.3), bs2 = (1.5 + 1.5 * b2 * b2 + 0.5 * b3) * (0.7 + 0.5 * reedy);
                        DW._fe.set(0, b1 * 6.28, 0);
                        DW._fm.makeRotationFromEuler(DW._fe); DW._fm.scale(DW._fs.set(bs2 * 1.25, bs2 * (0.95 + 0.6 * b3), bs2 * 1.25));
                        DW._fm.setPosition(vx, Math.max(vs.y, w.y) - 0.03 - 0.045 * bs2, vz);
                        R.bankTufts.push({ m: DW._fm.clone(), x: vx, y: vs.y, z: vz, c: rushTint(b1, b3 < 0.14).multiplyScalar(1 - wet * 0.2) });
                    }
                } else if (reedy > 0.5 && h1 < 0.8 && !belts) {
                    var nb = (5 + Math.floor(h1 * 7)) * (slim ? 2 : 1), rcx = px + nx * (d0 + 0.05), rcz = pz + nz * (d0 + 0.05);
                    for (var q = 0; q < nb; q++) {
                        var ra = q * 2.4 + h1 * 6, rq = 0.08 + 0.3 * DW.treeHash(q + rcx, rcz - q);
                        var bx = rcx + Math.cos(ra) * rq, bz = rcz + Math.sin(ra) * rq, bs = top(bx, bz);
                        if (!bs) continue;
                        var hgt = (0.45 + 0.75 * DW.treeHash(bx * 3.1, bz * 2.7)) * (0.7 + 0.5 * reedy);
                        DW._fe.set((DW.treeHash(bx, q) - 0.5) * 0.5, ra, (DW.treeHash(q, bz) - 0.5) * 0.5);
                        if (scanned && bs.y > w.y + 0.085) continue;
                        var width = scanned ? 0.23 : slim ? 0.42 : 1;
                        DW._fm.makeRotationFromEuler(DW._fe); DW._fm.scale(DW._fs.set(width, hgt * (scanned ? 0.25 : slim ? 0.6 : 1), width));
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

    /* Young rice in a flooded paddy (`w.paddy`, the line it was laid along):
       tufts in rows that follow the terrace, standing in the water and nowhere
       else, so a ball among them is already wet. One instanced draw for all
       the paddies of a hole. The stones round the edge are the shoreline's
       own (scenery.shoreStones, `laid`). */
    var RICE = { row: 0.5, step: 0.28, tall: 0.4, shy: 0.4 };
    function plantPaddies(group, hole) {
        var at = [];
        hole.water.forEach(function (w) {
            if (!w.paddy || w.ghost) return;
            var half = (w.lineR || 2) * 1.3, i, v, s, a, b, len, nx, nz, x, z, su, h;
            // Run on past both ends of the line, as the water does.
            var line = w.paddy.slice(), p0 = line[0], p1 = line[1], q0 = line[line.length - 1], q1 = line[line.length - 2];
            line.unshift([p0[0] * 4 - p1[0] * 3, p0[1] * 4 - p1[1] * 3]);
            line.push([q0[0] * 4 - q1[0] * 3, q0[1] * 4 - q1[1] * 3]);
            for (v = -half; v <= half; v += RICE.row) {
                var carry = 0;
                for (i = 0; i + 1 < line.length; i++) {
                    a = line[i]; b = line[i + 1];
                    len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
                    nx = -(b[1] - a[1]) / len; nz = (b[0] - a[0]) / len;
                    for (s = carry; s < len; s += RICE.step) {
                        h = DW.treeHash(at.length * 0.71 + v, s + i);
                        x = a[0] + (b[0] - a[0]) * s / len + nx * v + (h - 0.5) * 0.07;
                        z = a[1] + (b[1] - a[1]) * s / len + nz * v;
                        su = P.surfaceTop(hole, x, z);
                        // Deep enough to be off the stones, and a gap here and there.
                        if (!su || w.y - su.y < RICE.shy * 0.5 || h < 0.06) continue;
                        at.push([x, w.y, z, h]);
                    }
                    carry = s - len;
                }
            }
        });
        /* And on the treads between the walls of a stepped bank (courses
           `brow`), two rows to a tread along its curve. Shorter, on dry ground
           and only rough to a ball. */
        hole.pads.forEach(function (pad) {
            var steps = (pad.bumps || []).filter(function (m) { return m.brow; });
            function edge(m, x) { var w = m.brow; return w[6] + w[0] * Math.sin(w[1] * x + w[2]) + w[3] * Math.sin(w[4] * x + w[5]); }
            for (var i = 0; i + 1 < steps.length; i++) for (var j = 1; j < 3; j++) {
                for (var x = pad.x + 0.2; x < pad.x + pad.w; x += RICE.step) {
                    var z0 = edge(steps[i], x) + 0.1, z1 = edge(steps[i + 1], x) - 0.45, h = DW.treeHash(at.length * 0.71 + j, x);
                    if (z1 - z0 < 0.25 || h < 0.06) continue;
                    var z = z0 + (z1 - z0) * j / 3 + (h - 0.5) * 0.08;
                    at.push([x, P.padHeight(pad, x, z), z, h * 0.8, 0.6]);
                }
            }
        });
        if (!at.length) return;
        // A tuft is five blades leaning out from one foot, a triangle each.
        var pos = [], nrm = [], k, q, c, sn;
        for (k = 0; k < 5; k++) {
            q = k / 5 * Math.PI * 2; c = Math.cos(q); sn = Math.sin(q);
            pos.push(-sn * 0.022, 0, c * 0.022, sn * 0.022, 0, -c * 0.022, c * 0.14, 0.8 + 0.2 * (k % 2), sn * 0.14);
            nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
        var m = new THREE.InstancedMesh(geo, DW.addSway(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 0.05, 0.02), at.length);
        var tint = new THREE.Color(), pale = new THREE.Color(0xa9c94e);
        for (k = 0; k < at.length; k++) {
            q = at[k];
            DW._fe.set(0, q[3] * 40, 0);
            DW._fm.makeRotationFromEuler(DW._fe);
            DW._fm.scale(DW._fs.set(1, RICE.tall * (0.75 + 0.5 * q[3]) * (q[4] || 1), 1));
            DW._fm.setPosition(q[0], q[1] - 0.03, q[2]);
            m.setMatrixAt(k, DW._fm);
            m.setColorAt(k, tint.set(0x4f8f2c).lerp(pale, q[3] * 0.5));
        }
        m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
        // The culler reads a unit ball at the origin off the tuft itself.
        m.frustumCulled = false;
        m.receiveShadow = true;
        m.name = 'paddy-rice';
        group.add(m);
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
        var gap = hole.estate ? 13 : 9, r, i, k, stood = [];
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
                    stood.push([x, top.y + 0.35, z]);
                }
            }
        }
        if (!stood.length) return;
        // One draw for the lot. They are twenty-four triangles each and stand all
        // round the hole, so none is culled: three.js would test only the first.
        var stakes = new THREE.InstancedMesh(geo, mat, stood.length), at = new THREE.Matrix4();
        stood.forEach(function (p, n) { stakes.setMatrixAt(n, at.makeTranslation(p[0], p[1], p[2])); });
        stakes.name = 'stakes';
        stakes.castShadow = true;
        stakes.frustumCulled = false;
        group.add(stakes);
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
        var glade = pts;        // the woods stay clear of the whole line: trees in the rest of it cost a tenth more shadow
        if (!G3.realHole(hole)) pts = levelRun(pts);
        if (pts.length < 14 && !G3.realHole(hole)) return;
        /* The longest stretch of the line that lies on nearly level ground. The
           march knows nothing of crags, and the stream climbed them as a sheet
           of glass (Hakone 4). One steep step is let pass. */
        function levelRun(line) {
            var best = [0, 0], from = 0, bad = 0, k;
            for (k = 1; k < line.length - 1; k++) {
                var p = line[k - 1], q = line[k + 1], dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1;
                var ox = -dz / l * W, oz = dx / l * W, y = hAt(line[k][0], line[k][1]);
                var steep = Math.abs(hAt(q[0], q[1]) - hAt(p[0], p[1])) / l > 0.4 ||
                    Math.max(Math.abs(hAt(line[k][0] + ox, line[k][1] + oz) - y), Math.abs(hAt(line[k][0] - ox, line[k][1] - oz) - y)) > W * 0.4;
                bad = steep ? bad + 1 : 0;
                if (bad > 1) from = k + 1;
                else if (!bad && k - from > best[1] - best[0]) best = [from, k];
            }
            return line.slice(best[0], best[1] + 1);
        }
        var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, i;
        for (i = 0; i < glade.length; i++) {
            minX = Math.min(minX, glade[i][0]); maxX = Math.max(maxX, glade[i][0]);
            minZ = Math.min(minZ, glade[i][1]); maxZ = Math.max(maxZ, glade[i][1]);
        }
        R.creekAt = function (qx, qz, m) {
            var lim = BANK + (m || 0);
            if (qx < minX - lim || qx > maxX + lim || qz < minZ - lim || qz > maxZ + lim) return false;
            for (var k = 0; k < glade.length - 1; k++) {
                var ax = glade[k][0], az = glade[k][1], dx = glade[k + 1][0] - ax, dz = glade[k + 1][1] - az;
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
        // A made-up course's stream is dark enough to need no bed, and paints its own mud (shaders.js, BROOK).
        var brook = !G3.realHole(hole);
        if (!brook) group.add(bed);
        var water = new THREE.Mesh(waterRibbon(brook ? W + 0.45 : W), waterMaterial(theme, { alpha: 0.86, shore: true, flow: true, brook: brook }));
        water.name = 'creek-water';
        group.add(water);
        if (!brook) group.add(shore());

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
        var made = !G3.realHole(hole), rock = made ? DW.fieldStone() : new THREE.DodecahedronGeometry(1, 0), rushes = [];
        if (!made) rock.scale(1, 0.55, 0.8);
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
                    // Not a real course's: tufts of rush, as along the streams in play. The cones stood like stakes.
                    for (q = 0; made && q < 3; q++) {
                        var t1 = DW.treeHash(rcx * 5.1 + q, rcz * 3.3), t2 = DW.treeHash(rcz * 4.7 - q, rcx * 2.9), ts = (1.5 + 1.5 * t2 * t2) * (0.7 + 0.5 * reedy);
                        px = rcx + (t1 - 0.5) * 1.1; pz = rcz + (t2 - 0.5) * 1.1;
                        DW._fm.makeRotationY(t1 * 6.28); DW._fm.scale(DW._fs.set(ts * 1.25, ts * (0.95 + 0.6 * t1), ts * 1.25));
                        DW._fm.setPosition(px, hAt(px, pz) - 0.03 - 0.045 * ts, pz);
                        rushes.push({ m: DW._fm.clone(), x: px, y: hAt(px, pz), z: pz, c: rushTint(t1, t2 < 0.14).multiplyScalar(0.94 - wet * 0.2) });
                    }
                    if (made) continue;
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
        if (rushes.length) buildInstancedChunks(group, tuftGeo(), DW.standingGrass(G3.shoreCard()), rushes, 'creek-rushes', {
            castShadow: false, receiveShadow: true, yOff: 0.3, yRad: 0.8, padR: 1, maxDist: 110
        });
        var reedGreen = spec.reeds ? new THREE.Color(spec.reeds).lerp(new THREE.Color(0x4f7a32), 0.6) : null;
        [[rock, stones, spec.stone || 0x8a857c, 'creek-stones'], [reed, reeds, spec.reeds, 'creek-reeds']].forEach(function (L) {
            if (!L[1].length) return;
            var isReed = L[3] === 'creek-reeds';
            var mat = new THREE.MeshLambertMaterial({ color: isReed ? 0xffffff : L[2], vertexColors: !isReed && made });
            if (isReed) DW.addSway(mat, 0.075, 0.05, 0.85);
            else if (made) DW.cragify(mat);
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
                DW.ridgeBand(DW.RIDGE_BANDS[b], ridge, theme, weather, cx, cz, hole.scenery && hole.scenery.lake), mat);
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
        var real = G3.realHole(hole);
        pin.position.set(cup.x, floor.position.y + (real ? 0 : 0.01), cup.z);
        pin.userData.seat = pin.position.y;
        pin.rotation.y = away;             // a real flagstick stands vertical
        // Real courses (Home Turf) are drawn at life size (LONG_M m/unit);
        // other long-game holes keep the original unscaled flagstick and cloth.
        if (real) pin.scale.setScalar(1 / C.LONG_M);
        group.add(pin);
        R.pin = pin;
        R.pinLean = 0;

        // The pole starts down inside the cup. Measure height from the lip.
        var H = real ? C.REAL_PIN_M + C.REAL_M.DEPTH : C.PIN.TOP;
        pin.userData.top = H;
        var pole = new THREE.Mesh(
            new THREE.CylinderGeometry(real ? C.REAL_M.POLE : 0.021, real ? C.REAL_M.POLE : 0.030, H, 10),
            new THREE.MeshPhongMaterial({ color: 0xf4f6f4, shininess: 40, specular: 0x556066 })
        );
        pole.position.y = H / 2;
        pole.castShadow = true;
        pin.add(pole);
        R.flagPole = pole;

        // Home Turf's ferrule is down in the socket. Only the painted
        // shaft crosses the lip, with no change in contact radius.
        var footH = real ? C.REAL_PIN.FOOT_H : 0.07;
        var foot = new THREE.Mesh(
            new THREE.CylinderGeometry(real ? C.REAL_PIN.FOOT_R : 0.055, real ? C.REAL_PIN.FOOT_R : 0.075, footH, 12),
            new THREE.MeshLambertMaterial({ color: 0x23262a })
        );
        foot.position.y = footH / 2;
        pin.add(foot);

        var bandR = real ? C.REAL_M.POLE + 0.0001 : 0.033;
        var band = new THREE.Mesh(
            new THREE.CylinderGeometry(bandR, bandR, 0.16, 10),
            new THREE.MeshLambertMaterial({ color: 0x23262a })
        );
        band.position.y = real ? footH + 0.08 : CD + 0.10;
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
        R.findOn = false; R.findK = 1; R.findT = R.findAmp = 0;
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
        var tex = G3.paperTex(canvas);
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
        var design = F ? F.bought(R.flagId) || F.designFor(hole, themeName) : null;
        R.flagOf = { hole: hole, theme: themeName };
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

    /* The flag from the Pro Shop, or the course's own. The cloth keeps its
       mesh and its material and is only printed again, so nothing compiles. */
    function setFlag(id) {
        if ((R.flagId || null) === (id || null)) return;
        R.flagId = id || null;
        if (!R.flagCloth || !R.flagCloth.material.map || !G3.flag) return;
        R.flagDesign = G3.flag.bought(R.flagId) || G3.flag.designFor(R.flagOf.hole, R.flagOf.theme);
        R.flagCloth.material.map = flagTexture(R.flagDesign);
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

    // The tallest thing that shades a real course, and how far back to look for it.
    var SUN_TALL = 9, SUN_REACH = 90;

    /* How high the sun stands. An evening pulls it down, but a theme with a
       low sun to begin with (Dunmore) had it at four degrees, which lights
       whatever stands up and leaves the ground itself black. */
    function sunUp(pos, lift, reach) {
        return Math.max(2.5, pos[1] * lift, 0.21 * reach * Math.hypot(pos[0], pos[2]));
    }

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
        var bal = sunBalance(theme, weather), graze = 1;
        /* In the evening flat ground faces the top of the sky, which is still
           blue, and not the orange along the horizon: in that light Dunmore's
           lawns were brown. And the lower a course's own sun, the less of it
           lies on the ground, so the sky gives more. */
        if (weather.low && !weather.lift && bal.day) {
            skyLight.lerp(new THREE.Color(0xb4cdc4), 0.55);
            graze = Math.max(1, Math.min(1.4, 0.66 * Math.hypot(theme.sunPos[0], theme.sunPos[2]) / theme.sunPos[1]));
        } else if (bal.day && !G3.realHole(hole)) {
            // By day too, by a little: Dunmore under its low sun was dark green to black.
            graze = 1 + 0.6 * bal.day * Math.max(0, Math.min(0.5, 0.66 * Math.hypot(theme.sunPos[0], theme.sunPos[2]) / theme.sunPos[1] - 1));
        }
        syncClouds(theme, weather);
        var amb = new THREE.HemisphereLight(skyLight, new THREE.Color(0x3c4436).lerp(new THREE.Color(0x8a8a66), bal.day), theme.ambientI * weather.amb * bal.sky * graze);
        group.add(amb);

        var sunColour = new THREE.Color(weather.warm || theme.sun);
        var pos = theme.sunPos;
        // A low sun is a long shadow: pull the height down and push the reach
        // out, keeping the bearing the hole was designed around.
        var lift = weather.low ? weather.lift || 0.30 : 1;
        var reach = weather.low ? 1.9 : 1;
        var sun = new THREE.DirectionalLight(sunColour, 0.95 * weather.sun * bal.sun);
        cloudU.w = G3.longHole && G3.longHole(hole) ? 0.045 : 0.12;
        sun.position.set(cx + pos[0] * reach, sunUp(pos, lift, reach), cz + pos[2] * reach);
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
        var dist = Math.hypot(pos[0] * reach, sunUp(pos, lift, reach), pos[2] * reach);
        sun.shadow.camera.near = Math.max(0.5, dist - span * 1.5 - 8);
        sun.shadow.camera.far = dist + span * 1.5 + 8;
        sun.shadow.mapSize.set(shadowFor().size, shadowFor().size);
        sun.shadow.bias = -0.0009;
        /* On a real course what shades the tee can stand far behind it: under
           a low sun a tree's shade is nine times its height. The map used to
           start 31 units from its middle, so whole trees were cut out of it,
           and came and went as it moved. It now starts behind the last tree
           that can reach it (SUN_TALL high). The bias is a share of the depth,
           so it shrinks as the depth grows and stays the same on the ground. */
        if (hole.estate) {
            var cam = sun.shadow.camera, was = cam.far - cam.near;
            var up = sunUp(pos, lift, reach) / Math.hypot(pos[0] * reach, pos[2] * reach);
            cam.near = Math.min(cam.near, dist - span - Math.min(SUN_REACH, SUN_TALL / up));
            sun.shadow.bias *= was / (cam.far - cam.near);
        }
        sun.shadow.normalBias = 0.035;
        // In texels of a 2048 map: a clear sun's edge is a few centimetres of
        // penumbra, an overcast one's a soft smudge (syncShadow scales it).
        R.sunSoft = 1.6 + weather.cloud * 6;
        // A real course's map covers four times the ground, so a texel there is
        // four times as wide: the same count of them smeared a bush's shade away.
        if (hole.estate) R.sunSoft = 1.1 + weather.cloud * 3;
        group.add(sun);
        group.add(sun.target);
        R.sun = sun;
        syncShadow();
        // The sand's spray is drawn unlit, so it is told what light the sand is in.
        if (G3.sandfx) G3.sandfx.light(amb, sun, weather.wet || 0);
        if (G3.groundfx) G3.groundfx.light(amb, sun, weather.wet || 0);
        R.sunDir.set(pos[0] * reach, sunUp(pos, lift, reach), pos[2] * reach).normalize();
        R.sunOff = new THREE.Vector3(pos[0] * reach, sunUp(pos, lift, reach), pos[2] * reach);
        R.sunSpan = span;
        R.sunAt = null;
        DW.LEAF_U.sunDir.value.copy(R.sunDir);
        DW.LEAF_U.fineK.value = DW.rich() ? 1 : 0;
        DW.LEAF_U.calm.value = G3.realHole(hole) ? 1 : 0;
        DW.LEAF_U.leaves.value = DW.rich() ? DW.soilMap().value : null;
        DW.LEAF_U.fine.value = DW.rich() ? DW.needleMap() : null;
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
        var c = G3.paper(cv);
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
        var t = G3.paperTex(cv);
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
        var rtex = G3.paperTex(rc);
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
        var parts = Rd.text.split('|'), c = Rd.canvas, g = G3.paper(c);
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
        F.side = F.on ? f.side : undefined;
        F.view = F.on && f.view || hole && hole.view || null;
        F.steady = null;
        F.dist0 = undefined;
        F.deck = !!(F.on && f.deck);
        F.look = F.on && f.look || 0;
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

    /* The field itself (`faces.field`, the owner: "show that it's gravity
       field"): on every face past the first band, motes of the machine's
       light falling straight on to that face's floor, whichever way it is
       turned, with a ring where each one lands. Down is where they fall. */
    var FIELD_TOP = 1.5, FIELD_PACE = 0.42, _fieldM = new THREE.Matrix4();
    function addField(group, hole, col) {
        var f = hole.faces, z0 = f.hinges[0].z + 0.9, z1 = -Infinity, list = [];
        hole.pads.forEach(function (p) { z1 = Math.max(z1, p.z + p.d); });
        var mote = new THREE.SphereGeometry(0.045, 6, 5), ring = new THREE.RingGeometry(0.1, 0.14, 18);
        var moteMat = DW.markMat(col, 0.55), ringMat = DW.markMat(col, 0.5);
        mote.scale(1, 3.2, 1);
        ring.rotateX(-Math.PI / 2);
        for (var z = z0, k = 0; z < z1 - 0.5; z += 1.25, k++) for (var x = f.x0 + 1.5 + (k % 2) * 0.9; x < f.x1 - 1.2; x += 1.8) {
            var surf = P.surfaceUnder(hole, x, z, 50);
            if (!surf || Math.hypot(x - hole.cup.x, z - hole.cup.z) < 1) continue;
            list.push({ x: x, y: surf.y, z: z, ph: (list.length * 0.61) % 1 });
        }
        if (!list.length) return;
        function many(geo, mat) {
            var m = new THREE.InstancedMesh(geo, mat, list.length);
            m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            m.frustumCulled = false;
            group.add(m);
            return m;
        }
        R.field = { list: list, motes: many(mote, moteMat), rings: many(ring, ringMat) };
        stepField();
    }
    function stepField() {
        var F = R.field, a = 0, b = 0;
        if (!F) return;
        F.list.forEach(function (m) {
            var u = (R.clock * FIELD_PACE + m.ph) % 1, v = u / 0.7, land = (u - 0.7) / 0.3, s = 0.4 + 1.3 * land;
            if (u < 0.7) F.motes.setMatrixAt(a++, _fieldM.makeTranslation(m.x, m.y + 0.1 + FIELD_TOP * (1 - v * v), m.z));
            else if (land < 0.9) F.rings.setMatrixAt(b++, _fieldM.makeScale(s, s, s).setPosition(m.x, m.y + 0.03, m.z));
        });
        F.motes.count = a;
        F.rings.count = b;
        F.motes.instanceMatrix.needsUpdate = F.rings.instanceMatrix.needsUpdate = true;
    }

    /* The body of a little planet (`faces.rock`): the net's own outline a
       deck's depth in, filled across the width and closed at both sides
       with broken rock. It stands under FOLD_FLOOR, so it is not folded. */
    function addPlanet(group, hole, theme) {
        var F = R.fold, f = hole.faces, z0 = Infinity, z1 = -Infinity, ring = [], i, k, z, l;
        hole.pads.forEach(function (p) { z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z + p.d); });
        for (i = 0; i <= 22; i++) {
            z = z0 + 0.3 + (z1 - z0 - 0.6) * i / 22;
            l = foldLine(foldSegAt(z), z);
            ring.push([l[0] + 0.96 * Math.sin(l[2]), l[1] - 0.96 * Math.cos(l[2])]);
        }
        // Closed the short way, bulging a little: the side nobody putts on.
        var a = ring[ring.length - 1], b = ring[0], n = ring.length, my = 0, mz = 0;
        for (i = 1; i < 8; i++) {
            var u = i / 8, s = Math.sin(u * Math.PI) * 1.6;
            var dz = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dz, dy) || 1;
            ring.push([a[0] + dz * u - dy / len * s, a[1] + dy * u + dz / len * s]);
        }
        ring.forEach(function (q) { mz += q[0]; my += q[1]; });
        mz /= ring.length; my /= ring.length;
        var w = (f.x0 + f.x1) / 2, half = (f.x1 - f.x0) / 2 - 1, across = [[-1.5, 0.3], [-1.15, 0.72], [-0.98, 0.97], [0, 1], [0.98, 0.97], [1.15, 0.72], [1.5, 0.3]];
        var pos = [], idx = [], m = ring.length;
        across.forEach(function (c, r) {
            ring.forEach(function (q, j) {
                var h = Math.sin(j * 12.9898 + r * 78.233) * 43758.5453, rnd = h - Math.floor(h);
                var g = c[1] * (1 - (r === 3 ? 0 : 0.09) * rnd);
                pos.push(w + c[0] * half + (Math.abs(c[0]) > 1 ? (rnd - 0.5) * 0.7 : 0), my + (q[1] - my) * g, mz + (q[0] - mz) * g);
            });
        });
        for (k = 0; k < across.length - 1; k++) for (i = 0; i < m; i++) {
            var p0 = k * m + i, p1 = k * m + (i + 1) % m;
            idx.push(p0, p0 + m, p1, p1, p0 + m, p1 + m);
        }
        [0, across.length - 1].forEach(function (r) {
            var c = pos.length / 3;
            pos.push(w + across[r][0] * half * 1.06, my, mz);
            for (i = 0; i < m; i++) idx.push(c, r * m + i, r * m + (i + 1) % m);
        });
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setIndex(idx);
        geo = geo.toNonIndexed();
        geo.computeVertexNormals();
        var mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: new THREE.Color(theme.side || '#4b332c').lerp(new THREE.Color(0x8a6a5c), 0.35), flatShading: true, side: THREE.DoubleSide }));
        mesh.receiveShadow = true;
        mesh.userData.g3Sliced = true;
        group.add(mesh);
    }

    /* The gravity bands: a strip of chevrons across each hinge, pointing on
       up the net, drawn flat on the net and folded with it — so a band bends
       round the corner it marks. "Cross the band and down changes." */
    function addHinges(group, hole, theme) {
        var f = hole.faces, col = theme.machine || 0xffd34d;
        var mat = DW.markMat(col, 0.9), i, k;
        var geo = new THREE.ShapeGeometry(DW.chevronShape(0.32, 0.28, 0.13));
        var marks = new THREE.Group();
        geo.rotateX(-Math.PI / 2);
        if (f.field) addField(group, hole, col);
        if (f.rock) addPlanet(group, hole, theme);
        for (i = 0; i < f.hinges.length; i++) {
            var hz = f.hinges[i].z, n = Math.max(2, Math.floor((f.x1 - f.x0) / 0.9));
            for (k = 0; k < n; k++) {
                var x = f.x0 + (k + 0.5) * (f.x1 - f.x0) / n;
                // Only where there is ground on both sides: past the end of a
                // step there is nothing to cross on to.
                var surf = P.surfaceUnder(hole, x, hz - 0.05, 50);
                if (!surf || !P.surfaceUnder(hole, x, hz + 0.05, 50)) continue;
                [-0.32, 0.32].forEach(function (dz) {
                    var m = new THREE.Mesh(geo, mat);
                    m.position.set(x, surf.y + 0.03, hz + dz);
                    m.renderOrder = 2;
                    marks.add(m);
                });
            }
        }
        fuse(marks);
        group.add(marks);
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
    var FOLD_OUT = 3.6, FOLD_NEAR = [1, 0.7, 0.5, 0.35, 0.22, 0.1];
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
    /* The calm camera (`faces.view`, v1.546.0; the owner on Every Way Up:
       "Camera is nauseous. Have to smooth it down. And the zoom in also
       werid"). Up is always up, so the room never rolls; nothing cuts and
       nothing comes in close. The hole says where to stand for each stretch
       of the net, `view: [{ z, el, az, d }]`: degrees over the horizon,
       degrees round from behind the tee (towards +x), and how far off; `up`
       lifts what is looked at over the ball, to have the pin in the picture. The
       seat is eased between those by where the ball is, and the eye and what
       it looks at each trail that on a critically damped spring, so any move
       starts and ends slowly. It is only right for a hole whose every face
       can be seen from one sweep of such seats, and those are the holes to
       build: a ball that goes where no steady camera can see it is a hole to
       redraw, not a camera to clever up. */
    var VIEW_EYE = 5, VIEW_LOOK = 8, VIEW_REST = 3, VIEW_AHEAD = 3.2, VIEW_LEAN = 0.32;
    function viewAt(V, z) {
        var i = 0, a, b, u;
        while (i < V.length - 1 && z >= V[i + 1].z) i++;
        a = V[i]; b = V[Math.min(i + 1, V.length - 1)];
        u = b === a ? 0 : Math.max(0, Math.min(1, (z - a.z) / (b.z - a.z)));
        u = u * u * (3 - 2 * u);
        return { el: a.el + (b.el - a.el) * u, az: (a.az || 0) + ((b.az || 0) - (a.az || 0)) * u, d: a.d + (b.d - a.d) * u,
            up: (a.up || 0) + ((b.up || 0) - (a.up || 0)) * u };
    }
    function viewSpring(cur, vel, want, w, dt) {
        var e = Math.exp(-w * dt);
        ['x', 'y', 'z'].forEach(function (k) {
            var x0 = cur[k] - want[k], j = (vel[k] + w * x0) * dt;
            cur[k] = want[k] + (x0 + j) * e;
            vel[k] = (vel[k] - w * j) * e;
        });
    }
    function viewCamera(ball, target, dt) {
        var F = R.fold, p = R.camera.position, S = F.steady, c = viewAt(F.view, ball.z);
        F.saved = { p: p.clone(), q: R.camera.quaternion.clone(), up: R.camera.up.clone() };
        var zEnd = Math.min(ball.z + VIEW_AHEAD, F.z1 - 1.2);
        foldThrough(foldSegAt(ball.z), ball.x, Math.max(ball.y, 0.05), ball.z, _fP);
        if (F.on) {
            foldThrough(foldSegAt(zEnd), ball.x, 0, Math.max(zEnd, ball.z), _fB);
            _fB.lerp(_fP, 1 - VIEW_LEAN);
        } else {
            _fB.copy(_fP);
            // `mid`: the middle of a hole that winds about, kept in the picture with the ball.
            var mid = F.view[0].mid;
            if (mid) _fB.lerp(_fC.set(mid.x, mid.y, mid.z), 0.4);
        }
        _fB.y += c.up;
        // Turning the aim swings the seat with it on the level, and not where the ball is on a wall.
        var yaw = Math.atan2(target.x - p.x, target.z - p.z);
        if (F.on) yaw = Math.max(-0.8, Math.min(0.8, yaw)) * Math.cos(foldAngleAt(ball.z));
        // Rolling, the seat keeps the side it had at the strike. On an unfolded hole (The Helix) it then comes round behind the next shot, the short way.
        if (R.ballMoving) yaw = S ? S.yaw : 0;
        else if (S) yaw = S.yaw + Math.atan2(Math.sin(yaw - S.yaw), Math.cos(yaw - S.yaw));
        if (F.dist0 === undefined) { F.dist0 = R.cam.dist; F.pitch0 = R.cam.pitch; }
        var az = c.az * Math.PI / 180 + (R.cam.view || 0) + yaw;
        var el = Math.max(-1.2, Math.min(1.35, c.el * Math.PI / 180 + (R.cam.pitch - F.pitch0)));
        var d = c.d * Math.max(0.5, Math.min(2, R.cam.dist / F.dist0));
        // A phone held upright sees less to the sides than a wide screen: stand back for it.
        if (R.camera.aspect < 0.7) d *= 1.15;
        _fA.set(_fB.x - Math.sin(az) * Math.cos(el) * d, _fB.y + Math.sin(el) * d, _fB.z - Math.cos(az) * Math.cos(el) * d);
        // A ball put back on the tee is a jump and not a roll: a cut, as anywhere else.
        if (!S || S.at.distanceTo(_fP) > 6) {
            S = F.steady = { eye: _fA.clone(), look: _fB.clone(), ve: new THREE.Vector3(), vl: new THREE.Vector3(), at: new THREE.Vector3(), yaw: yaw };
        } else {
            S.yaw += (yaw - S.yaw) * (1 - Math.exp(-dt * (F.on ? 8 : 2.5)));
            viewSpring(S.eye, S.ve, _fA, R.ballMoving ? VIEW_EYE : VIEW_REST, dt);
            viewSpring(S.look, S.vl, _fB, VIEW_LOOK, dt);
        }
        S.at.copy(_fP);
        R.camera.position.copy(S.eye);
        R.camera.up.set(0, 1, 0);
        R.camera.lookAt(S.look);
        R.camera.updateMatrixWorld();
    }
    function foldCamera(ball, target, dt) {
        if (R.fold.view && !R.fly && R.cam.mode === 'follow') { viewCamera(ball, target, dt); return; }
        R.fold.steady = null;
        var F = R.fold, ballZ = ball.z, want = foldAngleAt(ballZ);
        if (!F.cam) F.cam = { th: want, w: 0, near: 1 };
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
        /* A putt across a wall or a ceiling puts the seat behind the ball out
           past the side of the net, where the deck is edge-on and its rail
           hides the ball (the owner on Upside Down: "Fun if you fix the
           camera"). `faces.side` keeps it within that much of the net. */
        var seatX = p.x;
        if (F.side !== undefined && ballZ >= a0) seatX = Math.max(F.x0 - F.side, Math.min(F.x1 + F.side, seatX));
        /* …and `faces.deck` keeps it over the deck the ball is on. Giant
           Steps' top steps are half as wide as the lawn, and from beside them
           the ball was behind their kerb (v1.544.0). */
        if (F.deck && ballZ >= a0) {
            var under = P.surfaceUnder(R.hole, ball.x, ballZ, ball.y + 1);
            if (under) seatX = Math.max(under.pad.x + 0.3, Math.min(under.pad.x + under.pad.w - 0.3, seatX));
        }
        foldThrough(foldSegAt(p.z), seatX, Math.max(camY, FOLD_FLOOR), p.z, _fA);
        foldThrough(foldSegAt(target.z), target.x, Math.max(Math.min(target.y, foldCamCap(target.z, Infinity)), FOLD_FLOOR), target.z, _fB);
        // From the floor the view is tipped up by `faces.look`, so a pin on the ceiling is in it.
        if (F.look && ballZ < a0) _fB.y += F.look;
        // The carried camera, and which of the two can see the ball.
        var side = 0, want1 = 1;
        function carry(k) {
            var l = foldLine(foldSegAt(ballZ), ballZ), t = l[2], dz = (p.z - ballZ) * k, up = Math.max(roomY, FOLD_SEAT);
            // Outdoors a seat come in close stands further out from the face instead: at 1.8 the ball filled a third of a phone's width.
            if (F.deck && k < 1) up = Math.max(up, FOLD_OUT);
            _fC.set(ball.x + (seatX - ball.x) * k, l[1] + up * Math.cos(t) + dz * Math.sin(t), l[0] - up * Math.sin(t) + dz * Math.cos(t));
        }
        if (F.arcs.length && F.solid.length) {
            foldThrough(foldSegAt(ballZ), ball.x, Math.max(ball.y, 0.05), ballZ, _fP);
            if (foldBlocked(_fA, _fP, ballZ)) {
                /* Its whole length back it may be through the next face, or
                   under the floor, just as well: then it comes in on the ball
                   until it is not (FOLD_NEAR), rather than leaving the view
                   on the back of a wall (Over the Hump and Giant Steps lost
                   the ball coming down the far side, v1.543.0). */
                for (var kn = 0; kn < FOLD_NEAR.length && !side; kn++) {
                    if (F.cam.w > 0.5 && FOLD_NEAR[kn] > F.cam.near) continue;   // never back out while it is on
                    carry(FOLD_NEAR[kn]);
                    if (_fC.y > 0.05 && !foldBlocked(_fC, _fP, ballZ)) { side = 1; want1 = FOLD_NEAR[kn]; }
                }
                // Coming in is a cut: any seat between is in the slab.
                if (side) { F.cam.near = want1; if (want1 < 1) F.cam.w = 1; }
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
            // The carried seat as it is now, not as it was.
            carry(F.cam.near);
            // A carried seat under the floor is inside the slab: grey screen. Cut back instead.
            if (_fC.y < 0.05) { F.cam.w = 0; F.cam.hold = 0; }
            else {
                _fA.lerp(_fC, F.cam.w);
                /* The closer the seat has come in, the more it looks at the
                   ball: the usual point ahead is on the next face, and from
                   right behind the ball that is a view with no ball in it. */
                _fB.lerp(_fP, F.cam.w * (1 - F.cam.near));
            }
        }
        _fU.set(0, Math.cos(F.cam.th), -Math.sin(F.cam.th));
        R.camera.position.copy(_fA);
        R.camera.up.copy(_fU);
        R.camera.lookAt(_fB);
        R.camera.updateMatrixWorld();
        /* Whatever the seat, a rolling ball stays in the picture: the point
           looked at is on the net, and round a bend that can be a long way
           off the line to the ball. As little of the way to the ball as
           brings it back inside FOLD_FRAME, found by halving. */
        if (R.ballMoving) {
            foldThrough(foldSegAt(ballZ), ball.x, Math.max(ball.y, 0.05), ballZ, _fP);
            if (!foldFramed(_fP)) {
                var lo = 0, hi = 1, mid;
                _fC.copy(_fB);
                for (var h = 0; h < 6; h++) {
                    mid = (lo + hi) / 2;
                    R.camera.lookAt(_fB.copy(_fC).lerp(_fP, mid));
                    R.camera.updateMatrixWorld();
                    if (foldFramed(_fP)) hi = mid; else lo = mid;
                }
                R.camera.lookAt(_fB.copy(_fC).lerp(_fP, hi));
                R.camera.updateMatrixWorld();
            }
        }
    }
    var FOLD_FRAME = 0.7;
    function foldFramed(P) {
        _fN.copy(P).applyMatrix4(R.camera.matrixWorldInverse);
        if (_fN.z > -0.05) return false;
        _fN.applyMatrix4(R.camera.projectionMatrix);
        return Math.abs(_fN.x) < FOLD_FRAME && Math.abs(_fN.y) < FOLD_FRAME;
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
        // An estate shows the read on neighbouring greens too. Give each
        // one its own flag as the lattice origin, so changing which flag
        // is live only moves the cup mask. Check the actual coordinates in
        // case a pin moves or two holes share a green.
        var origins = null, mesh;
        if (estateGround) {
            var pins = (hole.decor || []).filter(function (d) { return d.kind === 'pin'; });
            pins.unshift(hole.cup);
            origins = greens.map(function (pad) {
                var pin = pins.find(function (q) { return P.padContains(pad, q.x, q.z); });
                return pin ? { x: pin.x, z: pin.z } : { x: pad.x + pad.w / 2, z: pad.z + pad.d / 2 };
            });
            mesh = estateGround.grid;
            if (mesh && !origins.every(function (q, j) {
                var old = estateGround.origins[j];
                return old.x === q.x && old.z === q.z;
            })) {
                estateGround.group.remove(mesh);
                mesh.geometry.dispose();
                mesh.material.dispose();
                mesh = estateGround.grid = null;
            }
        }
        if (!mesh) {
            mesh = makeGreenGrid(hole, greens, origins);
            if (!mesh) return;
            if (estateGround) {
                estateGround.grid = mesh;
                estateGround.origins = origins;
                estateGround.group.add(mesh);
            } else g.add(mesh);
        }
        var uniforms = mesh.material.uniforms;
        uniforms.uCup.value.set(hole.cup.x, hole.cup.z, R.cupR || G3.holeR(hole));
        uniforms.uAlpha.value = 0;
        mesh.visible = false;
        R.greenGrid = mesh;
        R.greenGridMat = mesh.material;
        R.greenGridAlpha = 0;
    }

    function makeGreenGrid(hole, greens, origins) {
        var pos = [], slp = [], edg = [], flow = [], origin = [], idx = [], vCount = 0, maxSlope = 0, i, p;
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
                var pin = origins ? origins[i] : hole.cup;
                dx = dz = 1 / (C.LONG_M * GREEN_SUB);
                kx = Math.floor((p.x - pin.x) / dx);
                kz = Math.floor((p.z - pin.z) / dz);
                ox = pin.x + kx * dx;
                oz = pin.z + kz * dz;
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
                        if (real) origin.push(pin.x, pin.z);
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
        if (real) {
            geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
            geo.setAttribute('aOrigin', new THREE.Float32BufferAttribute(origin, 2));
        }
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
                uCup: { value: new THREE.Vector3() },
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
        return mesh;
    }

    function setGreenGrid(on) {
        R.greenGridOn = !!on;
        if (!R.greenGridOn) {
            R.greenGridAlpha = 0;
            if (R.greenGrid) R.greenGrid.visible = false;
        }
    }

    // A scanned estate shares one immutable set of pads across its holes.
    // On its round inlaid greens the shader opens the cup (DW.openCup).
    // A punched slab or a square terrain patch would have the old cup
    // baked into its vertices, so leave those on the ordinary build path.
    var estateGround = null;
    function shareableGround(hole) {
        if (!G3.realHole(hole) || !hole.open || R.fold.on || !hole.cup) return false;
        var covered = false;
        for (var i = 0; i < hole.pads.length; i++) {
            var p = hole.pads[i];
            if (!p.field || p.ghost || (p.inlay && !p.r)) return false;
            if (p.inlay && p.kind === 'green' && P.padContains(p, hole.cup.x, hole.cup.z)) covered = true;
        }
        return covered;
    }

    function clearEstateCache() {
        if (!R.estateCache) return;
        R.estateCache.map.forEach(function (ent) {
            if (ent.geo) ent.geo.dispose();
            if (ent.wild) ent.wild.dispose();
            if (ent.rockGeo) ent.rockGeo.dispose();
            if (ent.skirtGeo) ent.skirtGeo.dispose();
            if (ent.grassOn && ent.grassOn !== ent.geo) ent.grassOn.dispose();
        });
        R.estateCache = null;
    }

    function prepareEstateCache(hole, themeName, sculpted) {
        var estateKey = hole.estate && !sculpted && !R.fold.on ? hole.pads : null;
        var estateFence = R.country ? R.country.fence : null;
        var estateReal = G3.realHole(hole);
        var estateTraced = !!(R.surf && R.surf.traced);
        if (estateKey && R.estateCache &&
            R.estateCache.pads === estateKey &&
            R.estateCache.themeName === themeName &&
            R.estateCache.fence === estateFence &&
            R.estateCache.real === estateReal &&
            R.estateCache.traced === estateTraced) {
            return;
        }
        clearEstateCache();
        if (estateKey) {
            R.estateCache = {
                pads: estateKey,
                themeName: themeName,
                fence: estateFence,
                real: estateReal,
                traced: estateTraced,
                map: new Map()
            };
        }
    }

    function buildGround(g, hole, theme, sculpted) {
        var i, n0;
        // Spatially batch static terrain pads, skirts, and grass shells into
        // frustum-culled cells on all multi-pad long courses (Sveg, Tyresö,
        // Lyngvik, and the 6-hole long courses) for a major draw-call drop.
        var batchLong = !!(hole.open && !sculpted && !R.fold.on && hole.pads.length > 18);
        // Real estates stitch adjacent ground tiles along shared edges.
        R.miniGround = !hole.long && !G3.realHole(hole);
        R.estateEdges = G3.realHole(hole) ? DW.estateEdges(hole.pads) : null;
        R.sandIn = hole.open && !R.estateEdges ? DW.sandIn(hole.pads) : null;
        R.mownAt = hole.open && !R.estateEdges ? DW.mownSteps(hole.pads) : null;
        // A see-saw is built level, and stepRafts leans it.
        (hole.rafts || []).forEach(function (p) { if (p.leaf) p.sz = 0; else if (p.saw) { p.sz = 0; p.y = p.saw.y; } else if (p.raft && p.raft.sink) { p.sz = p.raft.dy = 0; p.y = p.raft.y; } });
        R.padBatch = batchLong ? {} : null;
        R.shellBatch = batchLong ? {} : null;
        R.farTurf = batchLong && !R.place ? {} : null;
        for (i = 0; i < hole.pads.length; i++) {
            if (hole.pads[i].taiko) continue;       // the drum is all of its own mesh (render-taiko.js)
            n0 = g.children.length;
            DW.addPad(hole.pads[i].raft || hole.pads[i].ferry || hole.pads[i].saw || hole.pads[i].leaf ? DW.raftGroup(g, hole.pads[i]) : g, hole.pads[i], theme, hole.cup, hole.pads);
            if (hole.pads[i].ghost) while (n0 < g.children.length) R.ghosts.push(liveHidden(g.children[n0++]));
            else if (sculpted && hole.pads[i].inlay) {
                while (n0 < g.children.length) R.veils.push(liveHidden(g.children[n0++]));
            }
        }
        R.estateEdges = R.mownAt = R.sandIn = null;
        if (batchLong) {
            flushPadBatch(g);
            DW.flushStrip(g);
            flushShellBatch(g);
            farBlocks(g);
        }
        DW.addFins(g, hole);
    }

    // The estate's ponds, beds and reeds share the lawn's lifetime. The
    // reflection is still baked from the new tee, and scenery owns lakes.
    function buildHoleWater(g, hole, theme, sculpted) {
        var saved = estateGround && estateGround.water;
        if (saved) {
            // The bag may have hidden the water before the hole changed.
            saved.group.children.forEach(function (mesh) { mesh.visible = true; });
            saved.materials.forEach(function (mat) {
                mat.uniforms.envMix.value = 0;
                mat.uniforms.time.value = 0;
                R.waterMats.push(mat);
            });
            // updateLOD repacks these from the full reed list at the new tee.
            R.instCull.push.apply(R.instCull, saved.instances);
            return;
        }
        var share = estateGround && hole.water.length && hole.water.every(function (w) {
            return w.dip && !w.ghost && !w.grid && !w.lava;
        });
        R.shoreline = drawnLong(hole) && G3.sizes(hole).shoreStone ? [] : null;
        var firstMat = R.waterMats.length, firstInst = R.instCull.length;
        if (share) {
            g = new THREE.Group();
            estateGround.group.add(g);
            // A pond's bounding box can include a green. Sample the intact
            // terrain so this hole's cup floor never enters the shared mesh.
            hole = Object.assign({}, hole, { cup: null });
        }
        var i, n0, batchWater = !!(hole.open && !sculpted && !R.fold.on && (hole.water.length > 3 || hole.water.some(function (w) { return w.paddy; })));
        R.waterBatch = batchWater ? {} : null;
        R.waterSheetBatch = batchWater ? {} : null;
        R.burnShores = batchWater ? {} : null;
        R.burnReeds = batchWater ? [] : null;
        R.bankTufts = batchWater || (hole.open && !sculpted && !R.fold.on && drawnLong(hole) && !G3.realHole(hole)) ? [] : null;
        R.pondEdge = batchWater && G3.realHole(hole) && !(hole.scenery && hole.scenery.belts) ? [] : null;
        for (i = 0; i < hole.water.length; i++) {
            if (hole.water[i].lake) continue;       // scenery.js lays it, in one sheet
            n0 = g.children.length;
            addWater(g, hole.water[i], theme, hole);
            if (hole.water[i].line && !hole.water[i].ghost) dressBurn(g, hole.water[i], hole, theme);
            if (hole.water[i].ghost) while (n0 < g.children.length) R.ghosts.push(liveHidden(g.children[n0++]));
        }
        if (R.pondEdge) dressPonds(hole);
        if (R.pondEdge && !theme.beach) dressLake(hole);
        R.pondEdge = null;
        if (batchWater) flushWaterBatch(g);
        plantBanks(g);
        plantPaddies(g, hole);
        if (G3.scenery) G3.scenery.terraceWalls(g, hole);
        if (R.shoreline && G3.scenery) G3.scenery.shoreStones(g, R.shoreline, hole, theme);
        R.shoreline = null;
        if (share) estateGround.water = {
            group: g, materials: R.waterMats.slice(firstMat), instances: R.instCull.slice(firstInst)
        };
    }

    // Static estate trees, rocks and rails share the lawn's lifetime. Their
    // LOD pools repack on the first frame from the new tee, and quality changes
    // drop the estate so low/high tree shapes never mix.
    function buildHoleWalls(g, hole, theme) {
        var saved = estateGround && estateGround.walls;
        if (saved) {
            saved.group.children.forEach(function (o) { o.visible = true; });
            R.pineLOD = saved.pineLOD;
            R.birchLOD = saved.birchLOD;
            R.lodCam = null;
            if (saved.canopies.length) R.canopies.push.apply(R.canopies, saved.canopies);
            if (saved.cullChunks.length) R.cullChunks.push.apply(R.cullChunks, saved.cullChunks);
            if (saved.instCull.length) R.instCull.push.apply(R.instCull, saved.instCull);
            return;
        }
        var share = estateGround && hole.walls.length && hole.walls.every(function (w) {
            return !w.bend && !w.move && !w.spin && !w.swing && !w.sails && !w.orbit && !w.tower && !P.isPost(w);
        });
        var firstCanopy = R.canopies.length, firstCull = R.cullChunks.length, firstInst = R.instCull.length;
        if (share) {
            g = new THREE.Group();
            estateGround.group.add(g);
        }
        var bends = [], i;
        // Rails, trunks and rocks that stand still are gathered as they are
        // built and left as one mesh a material (stand, standAll).
        R.standing = {};
        // Every crown of a made-up long hole goes in with the thickets' (addTree).
        R.crownsTogether = drawnLong(hole) && !R.fold.on;
        // …and casts from a light model of its own, as its stem does (castTrees).
        R.castTrees = R.crownsTogether || G3.realHole(hole) ? {} : null;
        // Its stones too, worn round (scenery.outcrops).
        R.outcrops = (drawnLong(hole) || G3.realHole(hole)) && G3.scenery ? [] : null;
        R.pinePool = [];
        R.stems = [];            // the trunks drawn as plain columns, for their feet (render-roots.js)
        R.trunkFeet = [];
        R.bushFeet = [];         // where the bushes stand, for their shade (render-figure.js)
        R.pineLOD = null;
        R.birchPool = [];
        R.birchLOD = null;
        R.lodCam = null;
        var jl = railJoins(hole.walls), jMap = null;
        for (i = 0; i < jl.length; i++) {
            if (jl[i]) {
                if (!jMap) jMap = new Map();
                jMap.set(hole.walls[i], jl[i]);
            }
        }
        R.joins = jMap ? { get: function (w) { return jMap.get(w) || null; } } : null;
        for (i = 0; i < hole.walls.length; i++) {
            if (!hole.walls[i].bend) { DW.addWall(g, hole.walls[i]); continue; }
            if (bends.indexOf(hole.walls[i].bend) < 0) {
                bends.push(hole.walls[i].bend);
                addBend(g, hole.walls[i].bend);
            }
        }
        R.joins = null;
        DW.addRemix(g, hole);
        DW.leafBed(theme);
        if (R.outcrops && R.outcrops.length) G3.scenery.outcrops(g, R.outcrops, theme, G3.realHole(hole));
        standAll(g);
        DW.castTrees(g);
        DW.innerWoods(hole, g);
        DW.buildPineLOD(g);
        DW.buildBirchLOD(g);
        if (share) estateGround.walls = {
            group: g,
            pineLOD: R.pineLOD,
            birchLOD: R.birchLOD,
            canopies: R.canopies.slice(firstCanopy),
            cullChunks: R.cullChunks.slice(firstCull),
            instCull: R.instCull.slice(firstInst)
        };
    }

    function buildHole(hole, themeName, weatherKind, deferWarm) {
        setFold(hole);          // first: addPad reads it for the depth of a slab
        stopCelebration();
        // The cup this hole's greens are cut for (G3.holeR: a long hole's is smaller).
        R.cupR = G3.holeR(hole);
        R.cupD = G3.cupDepth(hole);
        DW.openCup(hole);
        var theme = G3.themeFor(themeName);
        if (hole.rift) theme = Object.assign({}, theme, {
            grass: ['#208481', '#18696e'], side: '#1d203c', rail: 0x654222,
            glassGrid: { colour: '#db91ff', every: 0.65 },
            ambient: 0x958cd8, sun: 0xffdfa0, sunPos: [-5, 8, 11]
        });
        // A folded hole that hangs in the air (`faces.over`): the country is that far below it.
        if (hole.faces && hole.faces.over) theme = Object.assign({}, theme, { surroundY: -hole.faces.over });
        DW.syncCanopy(theme, hole);
        DW.syncFairwayEdge(hole);
        DW.syncForest(theme, hole);
        R.roughTheme = theme;
        DW.setGrass(hole);
        if (drawnLong(hole)) wetBanks(hole);
        var W = G3.weather;
        if (typeof weatherKind === 'string' && W && W.KINDS && W.KINDS[weatherKind]) weatherKind = W.KINDS[weatherKind];
        var weather = weatherKind || (W ? W.now : null) || { cloud: 0.4, fog: 1.3, sun: 1, amb: 1, sunSharp: 1, cloudTop: '#ffffff', cloudBase: '#b9c6d4', grade: {} };
        // Move the ground out before disposing the old hole. At most one
        // estate stays live. A change of club, palette, quality or weather drops it
        // along with the old hole. Walls affect the open grass edges.
        DW.pickNature();
        var sculpted = hole.pads.some(function (p) { return p.ghost; });
        var share = shareableGround(hole);
        var old = R.hole;
        var reuse = share && estateGround && old && old.pads === hole.pads && old.water === hole.water &&
            old.fence === hole.fence && old.stakes === hole.stakes &&
            R.theme === theme && R.weather === weather &&
            estateGround.lowQ === (R.quality === 'low') &&
            old.walls.length === hole.walls.length &&
            old.walls.every(function (w, i) { return w === hole.walls[i]; });
        if (reuse) R.holeGroup.remove(estateGround.group);
        else estateGround = null;
        R.theme = theme;
        R.weather = weather;
        R.placed = !!(hole.place && liveWanted());   // in a live world, which has a light of its own
        R.loopCam = null;
        R.field = null;
        R.dive = null;
        R.diveBH = null;
        R.lap = null;
        if (R.holeGroup) disposeGroup(R.holeGroup, reuse && estateGround.group);
        R.movers = [];
        (R.screens || []).forEach(function (s) { s.mats.forEach(function (m) { m.dispose(); }); });
        R.boards = !!hole.boards;  // tall side boards are screens too (render-props.js → addWall)
        R.screens = [];         // towers drawn see-through when they hide the ball (render-camera.js)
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
        R.grounds = [];
        R.farBlocks = [];
        R.grassBlades = null;
        R.bladeState = null;
        R.restSpot = null;
        R.shotMoving = false;
        R.bladeZone.value.set(0, 0, 0, 0);
        R.cullChunks = [];
        R.instCull = [];
        R.bunkerLod = [];
        R.canopies = [];
        R.bobbers = [];
        R.rotors = [];
        R.bgFlags = [];
        R.swings = [];
        R.steam = null;         // the train on a viaduct (render-bells.js)
        R.brickAt = R.remixOf = null;
        R.herds = []; R.jets = [];           // animals on the move (render-remix.js)
        R.belts = [];
        R.turntables = [];
        R.rafts = [];
        R.surfs = [];
        R.mole = null;
        R.wheel = null;
        R.geyser = null;
        R.taiko = null;
        R.flume = null;
        R.henge = null;
        R.avalanche = null;
        R.monster = null;
        R.mill = null;
        R.breaker = null;
        R.balloon = null;
        R.ryu = null;
        R.treb = null;
        R.whirl = null;
        R.giant = null;
        R.frog = null;
        R.geese = null;
        R.delver = null;
        R.dala = null;
        R.dragon = null;
        R.saucer = null;
        R.cannon = null;
        R.striker = null;
        R.bridge = null;
        R.fans = [];
        R.loose = null;
        R.broom = null;
        R.river = null;
        R.hours = null;
        R.bricks = null;
        R.horde = null;
        R.twins = null;
        R.posts = [];
        R.seaPlane = null;
        R.ruins = hole.bells ? [] : null;
        R.bells = { on: !!hole.bells, list: [], gates: [], wet: [], lake: null, built: 0, busy: false };
        R.springs = [];
        R.rollovers = [];
        R.magnets = [];
        R.lamps = [];
        R.greenGrid = null;
        R.greenGridMat = null;

        // The retained meshes still wear this palette. A new theme or
        // weather changes the materials and always takes the full build.
        if (!reuse) DW.buildSurfaces(theme);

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
        DW.landFog(hole, weather);
        R.scene.fog = new THREE.Fog(DW.airTint(theme, weather), R.fogNear, R.fogFar);
        /* Everything that is the place rather than the hole — sky, ground
           out to the horizon, ridges, a world's set piece — goes in a group of
           its own, so that a hole played inside a live world (backdrop.mjs)
           can put all of it away at once and take it back if the world goes. */
        var og = new THREE.Group();
        g.add(og);
        R.outer = og;
        og.add(skyDome(theme, weather));
        lights(g, hole, theme, weather);
        // A real course with its real land round it (render-horizon.js) has no
        // bank to a flat floor, and no range or ridges of its own.
        var skirt = hole.horizon ? null : DW.skirtPlan(hole, theme);
        R.meadow = DW.isMeadow(hole, theme);
        DW.addSurround(og, hole, theme, skirt);
        DW.addSkirt(og, hole, theme, skirt);
        if (hole.horizon) {
            R.rangeAt = null;
            DW.addLand(og, hole, theme, weather, og.children.filter(function (m) { return m.userData.surround; })[0]);
        } else {
            addRidges(og, hole, theme, weather);
            DW.addRange(og, hole, theme, skirt);
        }
        addCreek(og, hole, theme, skirt);

        var i;
        // The country past the stakes is drawn as country (splitCountry).
        R.country = hole.open && hole.fence && hole.stakes !== false ? hole : null;
        DW.layMeadow(hole);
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
        var n0;
        if (reuse) {
            clearEstateCache();
            g.add(estateGround.group);
            // Only these layers belong to the ground. Bunker fringes and
            // other per-hole layers will be appended again below.
            R.shells = estateGround.shells.slice();
            R.grounds = estateGround.grounds;
            R.farBlocks = estateGround.far;
            R.shells.forEach(function (sh) {
                sh.mesh.position.x = sh.x;
                sh.mesh.position.z = sh.z;
                sh.mesh.updateMatrix();
            });
            syncShellLayers();
        } else if (share) {
            clearEstateCache();
            var lawn = new THREE.Group();
            g.add(lawn);
            buildGround(lawn, hole, theme, sculpted);
            estateGround = { group: lawn, shells: R.shells.slice(), grounds: R.grounds, far: R.farBlocks, lowQ: R.quality === 'low' };
        } else {
            prepareEstateCache(hole, themeName, sculpted);
            buildGround(g, hole, theme, sculpted);
        }
        DW.addBunkerShade(g, hole, theme);
        DW.addGrassBlades(g, hole, theme);
        addGreenGrid(g, hole);
        R.country = null;
        // What grows where the hole ends (addFringe), with the rest of the place.
        R.fringe = 0;
        DW.addFringe(og, hole, theme);
        R.woods = 0;
        DW.addWoods(og, hole, theme, skirt);
        if (DW.addGroundMist) DW.addGroundMist(g, hole, theme);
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
            if (hole.pads[i].spring && !hole.pads[i].key) DW.addSpring(g, hole.pads[i], theme);
            if (hole.pads[i].taiko) DW.addTaiko(g, hole.pads[i], hole);
            if (hole.pads[i].turn) DW.addTurntable(g, hole.pads[i], theme, hole.cup);
            if (hole.pads[i].raft) (hole.pads[i].raft.sink ? DW.addHoist : hole.pads[i].raft.tilt ? DW.addMaze : DW.addRaft)(g, hole.pads[i], hole);
            if (hole.pads[i].ferry) DW.addFerry(g, hole.pads[i]);
            if (hole.pads[i].saw) DW.addSeesaw(g, hole.pads[i]);
            if (hole.pads[i].leaf) DW.addDrawbridge(g, hole.pads[i]);
            if (hole.pads[i].wind) DW.addFan(g, hole.pads[i]);
            if (hole.pads[i].surf) DW.addSurf(g, hole, hole.pads[i]);
            if (hole.pads[i].boost) DW.addRollover(g, hole.pads[i], theme);
            if (hole.pads[i].moon) DW.addMoonLine(g, hole.pads[i]);
        }
        if (hole.wheel) DW.addWheel(g, hole);
        if (hole.dragon) DW.addDragon(g, hole);
        if (hole.saucer) DW.addSaucer(g, hole);
        if (hole.cannon) DW.addCannon(g, hole);
        if (hole.skate) DW.addSkate(g, hole);
        if (hole.striker) DW.addStriker(g, hole);
        if (hole.avalanche) DW.addAvalanche(g, hole, hole.avalanche);
        if (hole.monster) DW.addMonster(g, hole.monster);
        if (hole.mill) DW.addMill(g, hole.mill);
        if (hole.breaker) DW.addBreaker(g, hole.breaker);
        if (hole.balloon) DW.addBalloon(g, hole.balloon);
        if (hole.ryu) DW.addRyu(g, hole.ryu);
        if (hole.treb) DW.addTreb(g, hole.treb);
        if (hole.whirl) DW.addWhirl(g, hole.whirl);
        if (hole.giant) DW.addGiant(g, hole.giant);
        if (hole.frog) DW.addFrog(g, hole.frog);
        if (hole.goose) DW.addGeese(g, hole.goose);
        if (hole.delver) DW.addDelver(g, hole);
        if (hole.dala) DW.addDala(g, hole);
        if (hole.redBridge) DW.addRedBridge(g, hole.redBridge);
        if (hole.geyser && hole.geyser.hot) DW.addHotGeyser(g, hole);
        else if (hole.geyser) DW.addGeyser(g, hole, theme, lavaMaterial);
        if (hole.hoops) DW.addHoops(g, hole);
        if (R.fans && R.fans.length) DW.addHatches(g, hole);
        if (hole.coaster) DW.addCoaster(g, hole, theme);
        if (hole.mole) DW.addBurrow(g, hole);
        else for (i = 0; i < (hole.warps || []).length; i++) DW.addMouth(g, hole, hole.warps[i], theme);
        for (i = 0; i < (hole.loops || []).length; i++) DW.addLoop(g, hole, hole.loops[i], theme);
        buildHoleWalls(g, hole, theme);
        if (hole.bells) DW.addGates(g, hole);
        DW.addRailShade(g, hole);
        DW.addMoverShade(hole);
        DW.addWear(g, hole);
        n0 = g.children.length;
        buildHoleWater(g, hole, theme, sculpted);
        if (hole.bells) {
            // The lake and the sea it runs out into go down together (stepBells).
            R.bells.built = hole.water.length ? hole.water[0].y : 0;
            g.children.slice(n0).concat(R.seaPlane ? [R.seaPlane] : []).forEach(function (m) { R.bells.wet.push({ m: m, y: m.position.y }); });
        }
        if (sculpted && hole.wetGrid) {
            n0 = g.children.length;
            addWetOnGrid(g, hole, theme);
            while (n0 < g.children.length) R.ghosts.push(liveHidden(g.children[n0++]));
        }
        if (hole.things) {
            n0 = g.children.length;
            addThings(g, hole);
            while (n0 < g.children.length) R.ghosts.push(liveHidden(g.children[n0++]));
        }
        for (i = 0; i < (hole.crusts || []).length; i++) addCrust(g, hole.crusts[i], hole, theme);
        if (hole.loose) DW.addLoose(g, hole.loose);
        if (hole.sheet) DW.addHouse(g, hole);
        if (hole.river) DW.addRiver(g, hole.river);
        if (hole.pads.some(function (p) { return p.split; })) DW.addTwins(g);
        if (hole.horde) DW.addHorde(g, hole);
        else if (hole.bricks) DW.addBricks(g, hole);
        // A cup cut in a raft goes up and down with it.
        var afloat = (hole.rafts || []).filter(function (p) { return p.raft && p.raft.cup; })[0];
        // …and one that goes round a clock has a group to go round in.
        var hour = hole.hours ? new THREE.Group() : null;
        if (hour) { g.add(hour); DW.addHours(g, hole, hour); }
        addCup(hour || (afloat ? DW.raftGroup(g, afloat) : g), hole, themeName);
        // No ring on the tee any more: it sat round the ball at every
        // address and said where the ball was while the ball said so itself
        // (the owner, v1.74.0).
        addStakes(g, hole, theme);
        var decor0 = g.children.length;
        for (i = 0; i < (hole.decor || []).length; i++) {
            n0 = g.children.length;
            var decItem = hole.decor[i];
            DW.addDecor(g, decItem, theme, hole);
            if (hole.estate && decItem && typeof decItem.x === 'number' && typeof decItem.z === 'number') {
                var tinyProp = decItem.kind === 'svegpost' || decItem.kind === 'bale' ||
                    decItem.kind === 'bellpost' || decItem.kind === 'sleeper';
                var decR = decItem.kind === 'turbine' ? (decItem.h || 8) + (decItem.w || 4) :
                    decItem.kind === 'pylon' ? 6 : decItem.kind === 'farmhouse' ? 10 :
                    decItem.kind === 'footbridge' ? 6 : decItem.kind === 'hedge' ? (decItem.w || 6) :
                    decItem.line ? decItem.w / 2 + 1.5 : 3.5;
                var decY = decItem.y !== undefined ? decItem.y : 1;
                var decX = decItem.x, decZ = decItem.z;
                if (decItem.kind === 'pylon' && decItem.to) {
                    // The wires go with the pole they start at, so the pair is
                    // culled as the whole span or they vanish behind the camera.
                    decX = (decItem.x + decItem.to.x) / 2; decZ = (decItem.z + decItem.to.z) / 2;
                    decR = Math.hypot(decItem.to.x - decItem.x, decItem.to.z - decItem.z) / 2 + 6;
                }
                for (var di = n0; di < g.children.length; di++) {
                    registerCull(g.children[di], decX, decY + 1.5, decZ, decR, {
                        shadow: true, maxDist: tinyProp ? 95 : 0
                    });
                }
            }
        }
        if (hole.estate && !R.fold.on) mergeDecor(g, decor0);
        DW.addDecorContactShade(g, hole);
        // The long game's dressing, and what lives on it (life.js).
        var lifeGroup = null;
        if (G3.life) {
            lifeGroup = new THREE.Group();
            g.add(lifeGroup);
            G3.life.build(lifeGroup, hole, themeName, theme.surround === 'water', R.groundAt, R.groundMat);
            if (G3.snakes) G3.snakes.build(lifeGroup, hole);
        }
        // What a real course has round it (scenery.js).
        if (G3.scenery) {
            var sceneryGroup = new THREE.Group();
            g.add(sceneryGroup);
            G3.scenery.build(sceneryGroup, hole, theme);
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
        if (R.fx) {
            var day = sunBalance(theme, weather).day, real = G3.realHole(hole);
            G3.postfx.setGrade(Object.assign({ curve: 1 + (real ? 0.14 : 0.19) * day,
                toe: theme.grade && theme.grade.contrast ? 0 : 0.8 }, weather.grade,
                { saturation: weather.grade.saturation * (1 - (real ? 0 : 0.14) * day) }, theme.grade));
        }

        // A gust can change the chop, but turning every wave around the
        // world origin sweeps a distant pond metres sideways in a second.
        // Set the prevailing bearing once, including on reused estate water
        // and the shared grass/tree gust wave vector (DW.GUST).
        var breeze = G3.windOf(hole);
        var bearing = W ? W.state.dirBase : 0;
        var gwx = breeze ? breeze.x : Math.sin(bearing);
        var gwz = breeze ? breeze.z : Math.cos(bearing);
        var gwl = Math.hypot(gwx, gwz) || 1;
        DW.GUST.value.set(gwx / gwl, gwz / gwl, DW.GUST.value.z, DW.GUST.value.w);
        for (i = 0; i < R.waterMats.length; i++) {
            var u = R.waterMats[i].uniforms;
            if (breeze) u.wind.value.set(breeze.x, breeze.z);
            else u.wind.value.set(Math.sin(bearing), Math.cos(bearing));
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
            u.fogColour.value.copy(DW.airTint(theme, weather));
        }
        if (R.sky) {
            R.sky.uniforms.sunDir.value.copy(R.sunDir);
            DW.wantClouds(themeName, weather);
        }
        if (R.ballMats) syncBallUniforms(R.ballMats, R.clock || 0, R.sunDir, theme, weather, R.fogNear, R.fogFar);

        setPlace(hole);
        R.scene.add(g);
        R.holeGroup = g;
        DW.syncTurf(g);       // a kept lawn may be of another level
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
        DW.makeGhost();
        DW.makeRing();
        DW.makePacer();
        if (!deferWarm) warmPrograms();
        R.waterCapture = reuse ? { at: null, face: 0, mix: 0 } : null;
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
            if (R.movers[i].rod) dyn.add(R.movers[i].rod);
            if (R.movers[i].rotor) dyn.add(R.movers[i].rotor);
        }
        ((R.bells && R.bells.list) || []).concat((R.bells && R.bells.gates) || []).forEach(function (b) { dyn.add(b.g); });
        ((R.bells && R.bells.wet) || []).forEach(function (w) { dyn.add(w.m); });
        var chain = R.bells && R.bells.chain;
        if (chain) chain.rows.concat(chain.looks, chain.throwers, chain.keys).forEach(function (q) { dyn.add(q.g); });
        // Unbatched shells stay live; batched estate shell chunks stay frozen
        // and swayShells updates matrices only for the nearby chunks that sway.
        for (i = 0; i < (R.shells || []).length; i++) if (R.shells[i].mesh && !R.shells[i].batched) dyn.add(R.shells[i].mesh);
        for (i = 0; i < (R.canopies || []).length; i++) if (R.canopies[i].g) dyn.add(R.canopies[i].g);
        for (i = 0; i < (R.bobbers || []).length; i++) if (R.bobbers[i].g) dyn.add(R.bobbers[i].g);
        for (i = 0; i < (R.rotors || []).length; i++) if (R.rotors[i].g) dyn.add(R.rotors[i].g);
        for (i = 0; i < (R.bgFlags || []).length; i++) if (R.bgFlags[i].m) dyn.add(R.bgFlags[i].m);
        for (i = 0; i < (R.swings || []).length; i++) if (R.swings[i].g) dyn.add(R.swings[i].g);
        if (R.steam) { dyn.add(R.steam.g); dyn.add(R.steam.smoke); }
        for (i = 0; i < (R.turntables || []).length; i++) if (R.turntables[i].pivot) dyn.add(R.turntables[i].pivot);
        for (i = 0; i < (R.springs || []).length; i++) {
            if (R.springs[i].g) dyn.add(R.springs[i].g);
            if (R.springs[i].wave) dyn.add(R.springs[i].wave);
        }
        for (i = 0; i < (R.rollovers || []).length; i++) if (R.rollovers[i].g) dyn.add(R.rollovers[i].g);
        for (i = 0; i < (R.mouths || []).length; i++) if (R.mouths[i].portal) dyn.add(R.mouths[i].portal);
        function walk(node) {
            if (!node || dyn.has(node) || node.userData.moves) return;   // moves: scenery.js's railcar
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
            if (warmFx) { G3.postfx.compile(false); DW.warmClouds(false); }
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
            if (warmFx) { G3.postfx.compile(true); DW.warmClouds(true); fxWarmed = true; }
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
        wearLate();
    }

    function wearLate() {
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
            /* …and ground well under the hole keeps its true distance, so
               it covers the foot of a slab that stands in it. Pushed behind
               like the rest, the seabed and the whirlpool never covered
               anything of the hole, and a hole nothing touches looks as if
               it slides over its world when the camera moves (the owner, of
               Slack Water: "not grounded in the world … moves when you
               change the camera"; of The Maelstrom: "like parallax"). Under
               the lowest pad by more than a cup and any hollow in it, or
               the ground would show inside the cup. */
            var low = Infinity, dip = 0;
            (hole.pads || []).forEach(function (p) {
                if (p.inlay) return;
                low = Math.min(low, (p.y || 0) + Math.min(0, (p.sx || 0) * (p.w || 0)) + Math.min(0, (p.sz || 0) * (p.d || 0)));
                (p.bumps || []).forEach(function (b) { dip = Math.max(dip, -(b.a || 0)); });
            });
            R.placeLowY = ghostHole || place.drift || !isFinite(low) ? -1e9 : low - dip - G3.cupDepth(hole) - 0.1;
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
            place.grid = null; place.clear = []; place.dry = hole.dry || null;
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
                    if (p.ghost || !p.inlay || p.w === undefined || p.grown) return;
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
                    rects.push([p.x - e, p.z - e, p.x + p.w + e, p.z + p.d + e, [1, hole.turf ? 1 : 0, 0], p.w / 2 + e]);
                });
                (hole.clearings || []).forEach(function (c) { place.clear.push([c[0], c[1], c[2], c[3], 'cap', c[4]]); });
                place.grid = gp.field[0].grid;
                if (rects.length) R.placeDecals = { grid: place.grid, rects: rects.slice(0, 6), dirty: true };
            }
        }
        R.live = false;
        fitRatio();
        R.eventFired = false;
        if (G3.backdrop && G3.backdrop.rewind) G3.backdrop.rewind();
        if (R.plate) R.plate.visible = false;
        if (G3.backdrop) G3.backdrop.want(place ? place.world : null);
        else if (place && G3.loadBackdrop) G3.loadBackdrop();
    }
    // A late download must follow the current hole, even after a course change.
    window.addEventListener('g3-backdrop', function () {
        if (G3.backdrop && G3.backdrop.setQuality) G3.backdrop.setQuality(R.quality);
        if (R.quality === 'auto') syncLiveScale();
        if (R.place && G3.backdrop) G3.backdrop.want(R.place.world);
    });

    /* Auto: a ladder the frame rate climbs and descends (CONFIG.QUALITY_AUTO).

       Each rung is a world resolution, a cap on this canvas's pixel ratio,
       the world's bloom and the grass shells. Frame time is read in windows
       of about three quarters of a second (the slowest tenth trimmed, so a
       one-off hitch is not a verdict): under ~44 fps (~53 on a touch screen) steps down a rung, a
       steady ~57 fps for two windows steps back up. The first version of
       this (v1.169) could only fall from a resolution higher than before to
       a floor of 0.58, judged 90 frames at a time after three and a half
       seconds' wait, and napped five minutes after any drop that did not
       help — so on a phone it mostly sat at its sharpest and slowest. Now:

       - a drop that did not speed the frame up by 7% is undone (the
         bottleneck is not pixels; sharper is free) and drops wait 20 s,
         doubling to three minutes each time it happens again: a tablet held
         to 30 fps by its battery saver was dropped and put back every 20 s
         for as long as it was played;
       - a rise waits for the ball to stop, so nothing sharpens mid-shot;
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
        dropBack: 20000,    // how long a drop that did not help holds drops off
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

    // A live world has pixels of its own, so a computer's share of its ratio comes and goes with one.
    function fitRatio() {
        // Against what the game last set, not what the renderer has: a picture in the making has a size of its own.
        if (R.ready && Math.abs(R.dprSet - DW.dprFor()) > 0.001) resize();
    }

    /* A drop is judged by whether it helped, so it has to change something. Off
       a live world that is the pixels, and on many screens two or three rungs
       share the same ones: go on to the first that has fewer. */
    function dropTo(n, live) {
        var was = R.autoStep, now = DW.dprFor(), top = autoSteps().length - 1, to = Math.min(n, top), i;
        if (live) return to;
        for (i = to; i <= top; i++) {
            R.autoStep = i;
            if (DW.dprFor() < now * 0.95) { to = i; break; }
        }
        R.autoStep = was;
        return to;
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
        /* Not the shadow map: a rung's own size and softness wait for the
           next hole (lights), because changing them in the middle of one
           redraws the edge of every shadow on the screen at once. */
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
        gov.dropBack = 20000;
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

    /* A touch screen is let down sooner. It shows a new picture sixty times a
       second or skips one, so between 44 and 57 fps it stutters, and Auto took
       that for good enough and stayed there (the owner: "performance on iPad
       needs to be better"). */
    var GOV_DOWN_TOUCH_MS = 19;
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
        var downMs = cap ? Math.max(GOV_DOWN_MS, budget * 1.35) : R.liveCoarse ? GOV_DOWN_TOUCH_MS : GOV_DOWN_MS;
        var upMs = cap ? Math.max(GOV_UP_MS, budget * 1.06) : GOV_UP_MS;
        var panicMs = cap ? Math.max(GOV_PANIC_MS, budget * 2.2) : GOV_PANIC_MS;

        // Did the last drop help? If not, pixels are not what is slow: undo it.
        if (gov.lastDrop) {
            var prev = gov.lastDrop;
            gov.lastDrop = null;
            if (ms >= prev.ms * 0.93) {
                setAutoStep(prev.from);
                gov.dropHold = now + gov.dropBack;
                gov.dropBack = Math.min(180000, gov.dropBack * 2);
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
                setAutoStep(dropTo(from + (ms > panicMs ? 2 : 1), live));
                gov.lastDrop = { from: from, ms: ms };
                gov.badWins = 0;
            } else if (live && ms > 83 && R.autoStep >= top) {
                gov.badWins++;
            }
        } else {
            gov.badWins = 0;
            if (ms < upMs && R.autoStep > 0 && now >= gov.riseHold && (at !== undefined || !R.ballMoving)) {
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
    function govRelease() { R.govTest = false; govReset(1); gov.dropHold = gov.riseHold = 0; gov.riseBack = 30000; gov.dropBack = 20000; }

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
            u.lowY.value = R.placeLowY !== undefined ? R.placeLowY : -1e9;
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
                u.gExp.value = gc.exposure.value; u.gSat.value = gc.saturation.value; u.gCon.value = gc.contrast.value; u.gToe.value = gc.toe.value;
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
        fitRatio();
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
                soft: { value: new THREE.Vector4() }, softY: { value: -1e9 }, lowY: { value: -1e9 }, pushNear: { value: 0 },
                decalOn: { value: 0 },
                decal: { value: [0, 1, 2, 3, 4, 5].map(function () { return new THREE.Vector4(); }) },
                decalTint: { value: [0, 1, 2, 3, 4, 5].map(function () { return new THREE.Vector4(); }) },
                gridTex: { value: null }, gridBox: { value: new THREE.Vector4(0, 0, 1, 0) }, gridN: { value: new THREE.Vector2(1, 1) },
                gOn: { value: 0 }, gExp: { value: 1 }, gSat: { value: 1 }, gCon: { value: 1 }, gToe: { value: 0 },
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
                'uniform float wNear, wFar, scale, pA, pB, softY, lowY, pushNear;',
                'uniform mat4 camWorld; uniform vec4 keep[8]; uniform vec4 soft;',
                'uniform float gOn, gExp, gSat, gCon, gToe; uniform vec3 gTint, gLift;',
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
                '    float pa = 0.0, pg = 0.0, pt = 0.0, stripe = 0.0;',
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
                '                        pa = max(pa, a); pg = max(pg, a * t.r); pt = max(pt, a * t.g);',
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
                '        if (at.x > soft.x && at.x < soft.z && at.z > soft.y && at.z < soft.w) { if (at.y < softY) ours = true; if (at.y > lowY) z += 0.7; }',
                // Ground the hole stands on, not beside: at its own distance (setPlace, `placeLowY`).
                '        if (at.y < lowY) ours = false;',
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
                // Real turf in a world with none (hole.turf): never lost in a shadow, and green for sure.
                '        float tk = pt / pa;',
                '        lt = mix(lt, clamp(lt, 0.42, 0.62), tk);',
                '        lt *= 1.0 + mix(0.07, 0.0, gk) * (stripe - 0.5);',
                '        vec3 s = max(mix(vec3(l), g, 1.1), 0.0) * (lt / l);',
                '        s = mix(s, vec3(0.45, 0.68, 0.36) * (lt / 0.6), mix(mix(0.2, 0.28, gk), 0.8, tk));',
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
                '        vec3 bent = 0.5 * pow(min(c, 0.5) * 2.0 + 1e-5, vec3(1.0 / gCon)) + (c - min(c, 0.5)) / gCon;',
                '        c = mix((c - 0.5) / gCon + 0.5, bent, gToe);',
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
            if (m.pod) { m.pod(t); continue; }      // whales and rockets (render-remix.js)
            if (m.dial) {
                // A ring turns by the angle physics.wallBox turns its chords by.
                m.mesh.rotation.y = t * m.wall.orbit.w + (m.wall.orbit.phase || 0);
                continue;
            }
            B = P.wallBox(m.wall, t, _box);
            m.mesh.position.set(B.cx, B.base + m.h / 2, B.cz);
            m.mesh.rotation.y = B.yaw;
            // A pendulum's rod reaches from its pivot to the bob (addPendulum).
            if (m.rod) {
                var rx = B.cx - m.rod.position.x, ry = m.rod.position.y - m.mesh.position.y;
                m.rod.rotation.z = m.mesh.rotation.z = Math.atan2(rx, ry);
                m.rod.scale.y = Math.hypot(rx, ry);
            }
            // An asteroid's small stones go round it (addAsteroid); not drawn while the camera is in it.
            if (m.moons) m.mesh.visible = R.camera.position.distanceTo(m.mesh.position) > m.wall.w * 1.15;
            if (m.moons) for (var mk = 0; mk < m.moons.length; mk++) m.moons[mk].arm.rotation.y = m.moons[mk].at + t * m.moons[mk].rate;
            // A gear rolls along its rack by how far it has slid (addGear).
            if (m.roll) m.roll.rotation.x = (m.wall.move.axis === 'z' ? B.cz - m.z0 : B.cx - m.x0) / m.r;
            // A duck turns round for the way back, and is round again before it sets off.
            if (m.duck) {
                var dm = m.wall.move, dv = Math.cos(t * dm.speed + (dm.phase || 0));
                m.duck.rotation.y = Math.PI / 2 * Math.max(-1, Math.min(1, dv * 3)) * (dm.speed < 0 ? -1 : 1);
                m.duck.position.y = 0.02 * Math.sin(t * 4);
            }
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

    // The axis and the wind below (and the camera's two lerp targets and
    // seat, in render-camera.js) are the things this file would otherwise allocate on every single frame. They
    // are scratch: written before they are read, never held on to.
    var _axis = new THREE.Vector3();
    var _wind = { x: 0.4, z: 0.9, speed: 0.5 };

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
        var s = R.look = DW.lookFor(R.hole);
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
        R.ball.position.set(pos.x, pos.y + ballLift(pos, s), pos.z);
        teePeg(pos);
        nestBall(pos);
        trackBall(pos, d >= 1);
    }
    // How far over where it is a ball is drawn, at `s` its drawn size.
    function ballLift(pos, s) {
        // The grass overlays sit above the collision surface to stop z-fighting.
        // On Home Turf that gap is a whole ball radius. Carry the *drawn* ball
        // and the club up to the turf or deck and ease off as it leaves the lie.
        if (!G3.realHole(R.hole)) return 0;
        var up = C.BALL_R * s - G3.ballR(R.hole);
        var lie = P.surfaceTop(R.hole, pos.x, pos.z);
        if (lie && lie.pad.kind === 'cup') {
            // The surface lookup changes to the floor at the lip. The
            // whole cup is drawn up by the green's lift (addCup), so the
            // ball keeps it all the way down.
            var above = pos.y - G3.ballR(R.hole) - R.hole.cup.y;
            up += (R.cupTop - R.hole.cup.y) * Math.max(0, 1 - Math.max(0, above) / 0.12);
        } else if (lie) {
            var gap = Math.abs(pos.y - G3.ballR(R.hole) - lie.y);
            if (gap < 0.12) up += turfLift(lie, pos.x, pos.z) * (1 - gap / 0.12);
        }
        return up;
    }
    DW.ballLift = ballLift;

    /* How far the turf is drawn over the ground the ball rolls on, on a real
       course. A green or a mat stands a set height over it. On fairway and
       rough what closes the ground is the lowest layer of grass (shaders.js,
       REAL_FLOOR): most of a ball's radius up in the rough, on a mesh whose
       cells cut across the hollows by up to another radius or more. The ball
       was drawn on the ground under that, sliced off flat by it (the owner,
       2026-12-25: "why is the ball half way plugged in the ground?"). So the
       height is read off that layer's own triangles. In the rough the ball
       still sits down a little. */
    var SIT = 0.15;             // of a radius
    function turfLift(lie, x, z) {
        var pad = lie.pad, set = pad.mat ? 0.047 : pad.inlay ? DW.discLift(pad) : 0;
        if (pad.mat || (pad.kind !== 'rough' && pad.kind !== 'fairway')) return set;
        var y = floorAt(x, z, lie.y), r = C.BALL_R * R.look;
        if (y === null) return set;
        return Math.max(set - r, Math.min(set + 3 * r, y - lie.y - (pad.kind === 'rough' ? SIT * r : 0)));
    }

    /* The highest of the lowest grass layers at a point, or null: the
       triangles within FLOOR_REACH of the last place asked about are kept, so
       a rolling ball walks the big meshes a few times a second at most. */
    var FLOOR_REACH = 1.2, _floor = { hole: null, shells: null, x: 0, z: 0, tri: [] };
    function floorAt(x, z, near) {
        var F = _floor, T = F.tri, i, top = null;
        if (F.hole !== R.hole || F.shells !== R.shells || F.count !== R.shells.length ||
            Math.abs(x - F.x) > FLOOR_REACH * 0.8 || Math.abs(z - F.z) > FLOOR_REACH * 0.8) gatherFloor(x, z);
        for (i = 0; i < T.length; i += 9) {
            var ax = T[i], az = T[i + 2], bx = T[i + 3] - ax, bz = T[i + 5] - az, cx = T[i + 6] - ax, cz = T[i + 8] - az;
            var d = bx * cz - cx * bz, px = x - ax, pz = z - az;
            if (Math.abs(d) < 1e-12) continue;
            var u = (px * cz - cx * pz) / d, v = (bx * pz - px * bz) / d;
            if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
            var y = T[i + 1] + u * (T[i + 4] - T[i + 1]) + v * (T[i + 7] - T[i + 1]);
            if (Math.abs(y - near) < 0.12 && (top === null || y > top)) top = y;
        }
        return top;
    }
    function gatherFloor(x, z) {
        var F = _floor, T = F.tri, W = FLOOR_REACH, s, i, k;
        F.hole = R.hole; F.shells = R.shells; F.count = R.shells.length; F.x = x; F.z = z;
        T.length = 0;
        for (s = 0; s < R.shells.length; s++) {
            var m = R.shells[s].mesh, g = m && m.geometry;
            if (!g || R.shells[s].layer || !R.shells[s].k) continue;     // no sway: a fin or a mat
            if (!g.boundingBox) g.computeBoundingBox();
            m.updateMatrixWorld();
            var e = m.matrixWorld.elements, ox = e[12], oy = e[13], oz = e[14], B = g.boundingBox;
            if (x + W < B.min.x + ox || x - W > B.max.x + ox || z + W < B.min.z + oz || z - W > B.max.z + oz) continue;
            var p = g.attributes.position.array, idx = g.index && g.index.array, n = idx ? idx.length : p.length / 3;
            for (i = 0; i < n; i += 3) {
                var a = (idx ? idx[i] : i) * 3, b = (idx ? idx[i + 1] : i + 1) * 3, c = (idx ? idx[i + 2] : i + 2) * 3;
                if (Math.min(p[a], p[b], p[c]) + ox > x + W || Math.max(p[a], p[b], p[c]) + ox < x - W ||
                    Math.min(p[a + 2], p[b + 2], p[c + 2]) + oz > z + W || Math.max(p[a + 2], p[b + 2], p[c + 2]) + oz < z - W) continue;
                for (k = 0; k < 3; k++) {
                    var v = k === 0 ? a : k === 1 ? b : c;
                    T.push(p[v] + ox, p[v + 1] + oy, p[v + 2] + oz);
                }
            }
        }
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
        mergeStaticGroup(g);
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

    /* The trees in front of the camera, faint on a real course while the next
       shot is set up (render-trees.js → peek): in a cone from the eye to the
       ball, PEEK.EYE wide at the eye and PEEK.BALL at the ball, no longer than
       PEEK.LONG. While the ball is away they are solid (the owner: "when you
       tee up for your next shot, not before") and the ball shows as a ring
       behind them (render-camera.js → stepRing); only what is within PEEK.LENS
       of the eye is left out (PEEK.CLEAR once they are faint), or one leaf
       fills the picture. They come back
       slowly after the strike (PEEK.OUT), as the camera leaves them. */
    var PEEK = { EYE: 1.3, BALL: 0.62, LONG: 4, UP: 0.15, LENS: 0.4, CLEAR: 0.8, FAINT: 0.3, IN: 6, OUT: 2.2 };
    var _peek = new THREE.Vector3();
    function peekTrees(dt, teed) {
        var U = DW.PEEK_U, cam = R.camera, d, on = !!R.hole && G3.realHole(R.hole) && !!cam && !!R.ball;
        teed = on && teed && R.cam.mode === 'follow';
        var k = R.peek = (R.peek || 0) + ((teed ? 1 : 0) - (R.peek || 0)) * (1 - Math.exp(-dt * (teed ? PEEK.IN : PEEK.OUT)));
        if (teed && k > 0.98) k = R.peek = 1;
        if (!on) { U.r.value.set(0, 0, 0, 1); return; }
        U.r.value.set(PEEK.BALL, PEEK.EYE, PEEK.LENS + (PEEK.CLEAR - PEEK.LENS) * k, 1 - (1 - PEEK.FAINT) * k);
        cam.updateMatrixWorld();
        _peek.copy(R.ball.position);
        // Stop at a vertical plane through the ball. Camera depth alone
        // lets a downward view fade the upper trunk beyond the ball.
        _peek.sub(cam.position);
        _peek.y = 0;
        var reach = _peek.length();
        _peek.transformDirection(cam.matrixWorldInverse);
        U.stop.value.set(_peek.x, _peek.y, _peek.z, reach);
        _peek.copy(R.ball.position);
        _peek.y += PEEK.UP;
        _peek.applyMatrix4(cam.matrixWorldInverse);
        d = _peek.length();
        if (d > PEEK.LONG) _peek.multiplyScalar(PEEK.LONG / d);
        U.ball.value.copy(_peek);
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
        // Mini golf's only: on a long hole it was chevrons across the ball
        // (the owner, 2026-12-29: "the small arrows is not needed here").
        R.arrow.visible = !R.pathLine.visible && !G3.longHole(world.hole);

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
            var fOver = R.cam.flight.y - DW.flyGround(R.hole, R.cam.flight.x, R.cam.flight.z, 0);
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

    function frame(dt, world, aim, still) {
        if (!R.ready || !R.holeGroup) return;
        R.clock += dt;
        R.frameNo = (R.frameNo || 0) + 1;     // worldFloor asks the world one new cell a frame
        if (aim && aim.club) R.aimClub = aim.club;
        DW.stepRafts(world);
        if (R.surfs.length) DW.stepSurf(world);
        if (R.loose) DW.stepLoose(world, dt);
        if (R.broom) DW.stepBroom(world, dt);
        if (R.river) DW.stepRiver(world, dt);
        if (R.hours) DW.stepHours(world, dt);
        if (R.bricks) DW.stepBricks(world, dt);
        if (R.horde) DW.stepHorde(world, dt);
        if (R.twins) DW.stepTwins(world, dt);
        if (R.mole) DW.stepMole(world, dt);
        if (R.wheel) DW.stepWheel(world);
        if (R.taiko) DW.stepTaiko(world);
        if (R.flume) DW.stepFlume(world);
        if (R.henge) DW.stepHenge(world);
        if (R.avalanche) DW.stepAvalanche(world);
        if (R.monster) DW.stepMonster(world, dt);
        if (R.mill) DW.stepMill(world);
        if (R.breaker) DW.stepBreaker(world);
        if (R.balloon) DW.stepBalloon(world);
        if (R.ryu) DW.stepRyu(world, dt);
        if (R.treb) DW.stepTreb(world);
        if (R.whirl) DW.stepWhirl(world);
        if (R.giant) DW.stepGiant(world);
        if (R.frog) DW.stepFrog(world);
        if (R.geese) DW.stepGeese(world);
        if (R.delver) DW.stepDelver(world);
        if (R.dala) DW.stepDala(world);
        if (R.geyser) DW[R.geyser.hot ? 'stepHotGeyser' : 'stepGeyser'](world);
        if (R.dragon) DW.stepDragon(world);
        if (R.saucer) DW.stepSaucer(world);
        if (R.cannon) DW.stepCannon(world);
        if (R.striker) DW.stepStriker(world);
        if (R.fans && R.fans.length) DW.stepFans(world);

        R.worldT = world.time;
        if (world.hole.taps) P.poseBats(world);
        // (Not for a putt on the ship's own deck, which is a short one, far from the dock.)
        R.standOn = !!world.hole.stand && world.moving && !P.done(world) && (R.standOn || !world.hole.cannon || world.ball.z < world.hole.cannon.ship.z);
        syncMovers(world.time);
        if (R.bells && R.bells.on) DW.stepBells(dt, world);
        // Follow the same lift as the collision shape and the replay. After
        // a miss slide back into the socket. The dive directs its own pin.
        if (R.pin && !R.dive && G3.realHole(world.hole)) {
            var seat = R.pin.userData.seat, rise = C.REAL_PIN.LIFT / C.LONG_M;
            R.pin.position.y = world.moving || world.sunk || world.holed ?
                seat + rise * (world.pinLift || 0) : Math.max(seat, R.pin.position.y - dt * rise * 3);
        }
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
        var wantFov = DW.trackFov(world, R.cam.baseFov) + R.cam.speedFov + (R.cam.flyFov || 0);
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
        // The White Line only while the ball is up: a ball rolling on the
        // ground drew it as a white line along the green behind every putt
        // (the owner, v1.302.0: "don't like this white line on the green").
        // Once it touches down it runs out; a later hop starts a fresh one
        // rather than joining across the ground it rolled over. A bought
        // trail follows the ball along the ground as well (trails.js `ground`).
        var flying = !world.grounded || (world.warping && tailed);
        var lined = flying || (!world.warping && G3.trails && G3.trails.style(R.trailId).ground !== false);
        if (world.moving && !lined) R.trailBreak = true;
        /* In the bay the streak and a bought trail's particles are the
           picture's, from the screen on, never the room's (stepBayBall). */
        var inBay = R.bay && !R.bay.userData.drop.on;
        if (inBay) tailed = false;
        if (world.moving && speed > 1.2 && tailed && lined) {
            if (R.trailBreak) { R.trailBreak = false; clearTrail(); }
            R.trailOn = true;
            // As wide as the ball is drawn (`lookFor`), and through its middle.
            R.trailW = R.look;
            var ty = R.bayFly ? world.ball.y : R.ball.position.y;
            pushTrail(world.ball.x, ty, world.ball.z, speed, flying ? null : ty - C.BALL_R * R.look);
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
        stepField();
        stepLava(world);
        if (G3.worlds) G3.worlds.step(dt, R.clock);
        DW.watchLoop(world, dt);
        DW.watchWarp(world, dt);
        var struck = !!(world.moving && !R.wasMoving);
        DW.stepLaunch(dt, world, speed);
        R.bayLook = baySeat ? (R.bayLook || 0) + ((world.moving || world.sunk ? 1 : 0) - (R.bayLook || 0)) * (1 - Math.exp(-6 * (dt || 0))) : 0;
        /* …and the eye is held where it stood at the strike: the address
           seat itself moves as the drag is let go, which walked it three
           units towards the screen and back. */
        if (baySeat && struck) R.bayHold = R.smooth.pos.clone();
        else if (!baySeat || (!world.moving && !world.sunk && R.bayLook < 0.05)) R.bayHold = null;
        if (baySeat) {
            R.chase = null; R.shortCam = null; R.above = null;
            DW.updateCamera(world.hole, R.bayAnchor, dt);
        } else {
            R.ballMoving = !!world.moving;
            if (R.dirMove && R.dirMove.world !== world) R.dirMove = null;
            if (!R.dirMove) {
                DW.watchShort(world, dt, struck);
                DW.watchChase(world, dt);
            }
            DW.updateCamera(world.hole, world.ball, dt);
            if (R.bells && R.bells.on) DW.bellSeat(dt, world);
        }
        DW.nearPlane(world.hole);
        sightBall();
        peekTrees(dt, !!(aim && aim.show && !world.moving && !world.sunk) && !R.fly && !R.dive && !R.lap && !R.replay && !DW.holding());
        DW.stepRing(dt, !!world.sunk);
        DW.motionBlur(dt, world, speed);
        if (R.fx && G3.postfx.lens) G3.postfx.lens(DW.lensList());

        // The live world behind the hole, from where the camera now is.
        stepPlace(dt, world);

        // The camera has moved; what the air is doing about it, and the two
        // markers that only exist while it is up there.
        // On the estates the shadow map goes with the ball (followSun).
        if (R.hole && R.hole.estate && R.sun && R.sunOff && world && world.ball && !R.fold.on) {
            R.camera.updateMatrixWorld();
            followSun(world, dt);
        }
        atmosphere(dt);
        R.shotMoving = !!(world && world.moving);
        if (DW.stepGroundMist) DW.stepGroundMist(dt, world && world.ball);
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
        if (G3.snakes) G3.snakes.update(dt, R.clock, world, R.camera);
        if (G3.scenery) G3.scenery.update(R.clock);

        // Advance water animation at a pace driven by the wind: still air
        // breathes lazily; a gale drives brisk chop. Accumulated incrementally
        // so gusts speed the waves smoothly without phase-jumping.
        var ws = Math.min(1.4, Math.max(0, wind.speed || 0));
        // Wind hurries it only a little, and each scale has its own pace
        // (config.js → SIZES `water`).
        var pace = G3.sizes(R.hole).water, pondPace = G3.sizes(R.hole).pond;
        var wRate = (0.3 + ws * 0.6) * pace;
        R.waterClock = (R.waterClock || 0) + dt * wRate;
        var chop = 0.16 + ws * 0.85 + ws * ws * 0.55;
        var i;
        for (i = 0; i < R.waterMats.length; i++) {
            var u = R.waterMats[i].uniforms;
            var own = 'SHORE' in R.waterMats[i].defines ? pondPace : pace;
            u.time.value = R.waterClock * own / pace;
            u.pace.value = own;
            // The same fog the lit materials are under, lifted and all: the
            // sea going grey while the greens beside it stay clear is the one
            // seam the whole trick would show through.
            if (R.scene.fog) {
                u.fogNear.value = R.scene.fog.near;
                u.fogFar.value = R.scene.fog.far;
            }
            // Still air -> glassy; moderate breeze -> ripples; high wind -> steep chop.
            u.chop.value = chop;
        }
        if (G3.weather) { cloudU.x = G3.weather.cloudOffset.x * 0.6; cloudU.y = G3.weather.cloudOffset.y * 0.6; }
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
            if (!DW.onDrawn()) foldCamera(world.ball, R.smooth.target, dt);
        } else if (R.fold.view && !R.fly && R.cam.mode === 'follow' && !DW.onDrawn()) viewCamera(world.ball, R.smooth.target, dt);
        var front = null;
        if (G3.bag) {
            G3.bag.setVisible(!R.fly && !R.dive && !R.lap && !R.replay && R.cam.mode !== 'demo' && R.cam.mode !== 'flight');
            // With the post chain the course behind the open row is blurred
            // (postfx.js `backdrop`) and the bag lit on its own layer, so the
            // course keeps its light and its water; without it, the scrim.
            G3.bag.setBackdrop(!!R.fx);
            G3.bag.caddie.watch(world.moving ? world.ball : null);
            G3.bag.update(dt, R.camera, R.camera.aspect, G3.realHole(world.hole));
            // And the club in hand, behind the ball (bag.js `address`).
            var stage = !R.fold.on && !R.fly && !R.dive && !R.lap && !R.replay && R.cam.mode !== 'demo' && R.cam.mode !== 'flight';
            // They step up to it once the camera does, not in front of the ball just down.
            G3.bag.addressUpdate(dt, stage && !!(aim && aim.show && !world.moving && !world.sunk) && !DW.holding(),
                G3.realHole(world.hole) ? addressAt() : world.ball, aim ? aim.yaw : 0, R.camera, R.look, stage,
                DW.footGround(world.hole), world.hole, R.fly || R.dive || R.replay ? null : R.lap, airNow(wind));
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
        DW.updateGrassBlades(dt, world, aim, wind);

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
        DW.stepClouds(dt, still);
        stepWaterEnv(dt, still);
        if (R.cullChunks && R.cullChunks.length && R.camera && !R.fold.on) updateCullChunks(R.camera);
        var rest = shadowRests(world);
        DW.stepFigure(dt, world, rest);
        if (rest) R.renderer.shadowMap.autoUpdate = false;
        var drawn = R.fx && G3.postfx.render(R.scene, R.camera, R.live ? null : sunOnScreen(), dt, front, !!R.fold.on);
        if (!drawn) {
            R.renderer.setRenderTarget(null);
            R.renderer.render(R.scene, R.camera);
        }
        if (rest) R.renderer.shadowMap.autoUpdate = true;
        if (R.fold.on || R.fold.view) unfoldCamera();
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
        if (!world || world.moving || world.warping || world.ride || R.wheel || R.geyser && !R.geyser.hot || R.dragon || R.saucer || R.cannon || R.striker || R.horde || R.fans && R.fans.length || R.replay || R.movers.length || (R.bells && R.bells.busy)) return false;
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

    /* The flag made plain for a player who has stopped (game.js → finding
       the flag). The cloth grows until it is FIND_PX tall on the screen, up
       to FIND_MAX times its size, on a pole that grows less, and the pole
       rocks for FIND_SHAKE seconds of every FIND_EVERY. The parts are scaled
       rather than the pin, whose weighted foot would come out of the cup. */
    var FIND_PX = 26, FIND_MAX = 6, FIND_POLE = 0.35, FIND_SHAKE = 1.5, FIND_EVERY = 3;
    function findFlag(on, shake) {
        R.findOn = !!on;
        R.findShake = !!shake;
        if (on) R.findT = 0;
    }
    function tickFind(dt) {
        if (!R.findOn && R.findK === 1 && !R.findAmp) return;
        var want = R.findOn ? Math.max(1, Math.min(FIND_MAX, FIND_PX * R.findK / Math.max(0.1, flagPixels()))) : 1;
        R.findK += (want - R.findK) * (1 - Math.exp(-dt * 6));
        if (!R.findOn && R.findK < 1.01) R.findK = 1;
        var pole = 1 + (R.findK - 1) * FIND_POLE, H = R.flagPole.geometry.parameters.height;
        R.flagPole.scale.setScalar(pole);
        R.flagPole.position.y = H / 2 * pole;
        R.flagSwivel.position.y = H * pole - 0.10;
        R.flagSwivel.scale.setScalar((G3.realHole(R.hole) ? C.REAL_M.FLAG : 1) * R.findK);
        R.pin.userData.top = H * pole;
        if (R.pinShake > 0) { R.findAmp = 0; return; }
        // A press mid-shake lets the pole come to rest rather than stop leaning.
        R.findAmp = R.findOn && R.findShake ? 1 : Math.max(0, R.findAmp - dt * 5);
        R.findT += dt;
        var u = R.findT % FIND_EVERY / FIND_SHAKE;
        var q = u < 1 ? Math.sin(u * Math.PI) * R.findAmp : 0;
        R.pin.rotation.z = Math.sin(R.findT * 17) * 0.13 * q;
        R.pin.rotation.x = -R.pinLean + Math.sin(R.findT * 13 + 1.2) * 0.05 * q;
    }

    // The wind in metres a second, for the golfer's clothes.
    var _airNow = { x: 0, z: 0 };
    function airNow(wind) { _airNow.x = wind.x * WIND_MS; _airNow.z = wind.z * WIND_MS; return _airNow; }
    function flapFlag(dt, wind) {
        if (!R.flagCloth || !R.flagSwivel) return;
        var t = R.clock;
        tickFind(dt);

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
    function splashAt(x, y, z, size) {
        if (!G3.groundfx || !R.holeGroup) { burst(x, y, z, 0x9fd8ff, 26, 2.6); return; }
        // A live world draws its own water, which knows nothing of our waves.
        var h = G3.groundfx.splash(x, y, z, R.waterMats.length > 0 && !R.place ? R.hole : null, size);
        if (size) return;           // a ball skipping off it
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
        var turfMat = new THREE.MeshPhongMaterial({ color: 0x050d06, shininess: 4, specular: 0x020402 });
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
        canvas.addEventListener('webglcontextrestored', function () {
            if (env) G3.bag.refilter(gl, env);
        });
        var clubs = {}, bagShow = null, subject = 'ball', clubId = 'iron', finish = null, skin = null, person = null, outfit = null, pal = null, palId = null;
        var fit = { r: 0.1, y: 0.05, k: 2.6 };
        function showSubject(kind) {
            subject = kind;
            ballMesh.visible = plinth.visible = kind === 'ball';
            gear.visible = kind !== 'ball';
        }
        function clubFor(id) {
            // Built for the other hand: the golfer has changed since (bag.js `setHand`).
            if (clubs[id] && clubs[id].hand !== G3.bag.handed()) { clubs[id].dispose(); clubs[id] = null; }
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
            if (c.showing() && spin.children[0] === c.group) return true;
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
        function framePerson() {
            if (!person && G3.bag && G3.bag.showGolfer) person = G3.bag.showGolfer(outfit);
            if (!person) return false;
            person.wear(outfit);
            person.tick(0);
            mount(person.group);
            // By eye, hats and all: a skinned mesh's box is the pose it was modelled in.
            fit = { r: 1.03, y: 1.01, k: 3.5, pitch: 0.05, drop: 0, tall: true };
            return true;
        }
        // A caddie companion; with nobody (null), the bag by itself.
        function framePal() {
            if (!palId) return frameBag();
            if (pal && pal.id !== palId) { pal.dispose(); pal = null; }
            if (!pal && G3.bag && G3.bag.showCaddie) pal = G3.bag.showCaddie(palId);
            if (!pal) return false;
            mount(pal.group);
            // Room over its head to jump in.
            fit = { r: 0.19, y: 0.175, k: 3.9, pitch: 0.10, drop: 0 };
            return true;
        }
        // The camera on the subject, at `k` of its bounding radius, tipped down by `pitch`.
        function aimGear(aspect) {
            var d = fit.r * fit.k / (fit.tall ? 1 : Math.max(0.75, Math.min(1, aspect))) / (free ? free.zoom : 1);
            // `drop` looks a little below the middle, so the club stands clear of the picker under it.
            var ly = fit.y - (fit.drop || 0) * fit.r;
            cam.position.set(0, ly + Math.sin(fit.pitch) * d, Math.cos(fit.pitch) * d);
            cam.near = free ? 0.004 : Math.max(0.005, d - fit.r * 3);
            cam.far = d + fit.r * 4 + (free ? 2 : 0);
            cam.lookAt(0, ly, 0);
        }
        function aimBall() {
            // Room round it for the arrows on a tall stage; the wide one has it already.
            cam.position.set(0, 0.13, 0.78).multiplyScalar(cam.aspect < 1.2 ? 1.18 / Math.max(0.6, Math.min(1, cam.aspect)) : 1);
            if (free) cam.position.multiplyScalar(1 / free.zoom);
            cam.near = 0.1; cam.far = 20;
            cam.lookAt(0, free ? 0 : -0.02, 0);
        }

        /* Inspecting (game.js → openShopInspect): the thing is in the
           player's hands. `q` turns it about its own middle whichever way it
           is dragged, `vx`/`vy` is the spin a flick leaves it with, and `zoom`
           is how much nearer than the shelf's picture it is held. */
        var free = null, _fq = new THREE.Quaternion(), _fx = new THREE.Vector3(1, 0, 0), _fy = new THREE.Vector3(0, 1, 0);
        var _fc = new THREE.Vector3();
        function turnFree(ax, ay) {
            free.q.premultiply(_fq.setFromAxisAngle(_fy, ax)).premultiply(_fq.setFromAxisAngle(_fx, ay)).normalize();
        }
        function reaim() {
            if (subject === 'ball') aimBall(); else aimGear(cam.aspect);
            cam.updateProjectionMatrix();
        }
        function tickFree(dt, dragging) {
            if (!dragging) {
                turnFree(free.vx * dt, free.vy * dt);
                var slow = Math.exp(-1.6 * dt);
                free.vx *= slow; free.vy *= slow;
                // Left alone it turns by itself, slowly.
                if (Math.abs(free.vx) < 0.3 && Math.abs(free.vy) < 0.3) turnFree(dt * 0.3, 0);
            }
            if (subject === 'ball') { ballMesh.quaternion.copy(free.q); return; }
            _fc.set(0, fit.y, 0);
            gear.quaternion.copy(free.q);
            gear.position.copy(_fc).sub(_fc.clone().applyQuaternion(free.q));
            spin.rotation.set(0, gearY, 0);
            var c = subject === 'club' && clubs[clubId];
            if (!c) return;
            c.crop(!c.showing());
            if (!c.showing()) return;
            // Played level: the show ends on the shelf's own pose.
            gear.quaternion.identity(); gear.position.set(0, 0, 0);
            gear.updateMatrixWorld(true);
            var at = _fc.set(0, fit.y - (fit.drop || 0) * fit.r, 0), D = cam.position.distanceTo(at);
            var glint = c.tickShow(dt, cam, at, Math.tan(cam.fov * Math.PI / 360) * D, D);
            sun.intensity = 1.15 * (1 + 0.8 * Math.min(1, glint));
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
                if (subject !== 'club' || (id && id !== clubId)) gearY = -1.05 * G3.bag.handed();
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
            /* An outfit (balls.js → OUTFITS), on the golfer. */
            setOutfit: function (f) {
                outfit = f || null;
                if (subject !== 'golfer') { gearY = 0.35; gearX = 0; }
                if (!framePerson()) return false;
                showSubject('golfer');
                aimGear(cam.aspect);
                cam.updateProjectionMatrix();
                return true;
            },
            /* A caddie companion (balls.js → CADDIES), or null for nobody. */
            setCaddie: function (animal) {
                if (subject !== 'caddie' || palId !== (animal || null)) { gearY = 0; gearX = 0; }
                palId = animal || null;
                if (!framePal()) return false;
                showSubject('caddie');
                aimGear(cam.aspect);
                cam.updateProjectionMatrix();
                return true;
            },
            poke: function () { if (subject === 'caddie' && palId && pal) pal.poke(); },
            /* Pick it up, or put it back (`on` false). */
            inspect: function (on) {
                var c = clubs[clubId];
                if (c && c.showing()) c.stopShow();
                if (c && !on) c.crop(false);
                sun.intensity = 1.15;
                free = on ? { q: new THREE.Quaternion(), vx: 0, vy: 0, zoom: 1 } : null;
                if (on && subject === 'ball') free.q.setFromEuler(new THREE.Euler(rotX, rotY, 0));
                gear.position.set(0, 0, 0);
                gear.rotation.set(gearX, 0, 0);
                reaim();
            },
            // The club's own show (bag.js → ROUTINES), from the top. False for anything but a club.
            play: function (onBeat) {
                var c = subject === 'club' && clubs[clubId];
                if (!free || !c) return false;
                free.q.identity(); free.vx = free.vy = 0; free.zoom = 1;
                gearY = -1.05 * G3.bag.handed();
                reaim();
                c.startShow(onBeat);
                return true;
            },
            playing: function () { return !!(free && subject === 'club' && clubs[clubId] && clubs[clubId].showing()); },
            // Dragged by (dx, dy) radians over `dt` seconds; taking hold of it ends the show.
            turn: function (dx, dy, dt) {
                if (!free) return;
                if (api.playing()) { clubs[clubId].stopShow(); sun.intensity = 1.15; }
                turnFree(dx, dy);
                if (dt > 0) {
                    free.vx += (dx / dt - free.vx) * 0.4;
                    free.vy += (dy / dt - free.vy) * 0.4;
                }
            },
            hold: function () { if (free) free.vx = free.vy = 0; },
            zoom: function (k) {
                if (!free || api.playing()) return;
                free.zoom = Math.max(0.45, Math.min(2.4, free.zoom * k));
                reaim();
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
                    else aimBall();
                    cam.updateProjectionMatrix();
                }
            },
            tick: function (dt, dragging) {
                clock += dt;
                if (sized) { sized = false; api.resize(); }
                if (subject !== 'ball') {
                    // An animal faces you, and sways to show its sides.
                    var faces = subject === 'caddie' && palId;
                    if (free) tickFree(dt, dragging);
                    else {
                        if (!dragging) gearY += dt * (subject === 'club' ? 0.35 * G3.bag.handed() : 0.5);
                        spin.rotation.set(0, faces ? 0.55 * Math.sin(gearY * 1.1) : gearY, 0);
                        gear.rotation.set(gearX, 0, 0);
                    }
                    if (subject === 'club' && clubs[clubId]) clubs[clubId].tick(dt);
                    if (subject === 'golfer') person.tick(dt);
                    if (faces && pal) pal.tick(dt);
                    gl.render(sc, cam);
                    return;
                }
                if (free) tickFree(dt, dragging);
                else {
                    if (!dragging) rotY += dt * 0.65;
                    ballMesh.rotation.set(rotX, rotY, 0);
                }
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
            /* Somebody head to foot, for choosing between the two of them
               (game.js → drawGolferPick). The live preview is put back as in
               `snapshot`. */
            portrait: function (f, body, out) {
                var ctx = out && out.getContext('2d');
                if (!ctx) return false;
                var was = { subject: subject, outfit: outfit, asp: cam.aspect, x: gear.rotation.x };
                outfit = f || null;
                if (!framePerson()) { outfit = was.outfit; return false; }
                person.wear(outfit, body);
                person.tick(0.016);
                showSubject('golfer');
                fit.k *= 0.95;
                fit.drop = 0.03;
                gl.setPixelRatio(1);
                gl.setSize(out.width, out.height, false);
                cam.aspect = out.width / out.height;
                aimGear(cam.aspect);
                cam.updateProjectionMatrix();
                // Far enough round to see what is behind the head as well as the face.
                spin.rotation.set(0, 0.72, 0);
                gear.rotation.x = 0;
                gl.render(sc, cam);
                ctx.clearRect(0, 0, out.width, out.height);
                ctx.drawImage(canvas, 0, 0, out.width, out.height);
                outfit = was.outfit;
                person.wear(outfit);
                showSubject(was.subject);
                gear.rotation.x = was.x;
                cam.aspect = was.asp;
                sized = true;
                return true;
            },
            snapshot: function (id, out, rot) {
                var ctx = out && out.getContext('2d');
                if (!ctx) return false;
                var n = out.width, m = out.height;
                var club = G3.CLUB_FINISHES && G3.CLUB_FINISHES.filter(function (f) { return f.id === id; })[0];
                var bag = !club && G3.BAG_SKINS && G3.BAG_SKINS.filter(function (f) { return f.id === id; })[0];
                var worn = !club && !bag && G3.OUTFITS && G3.OUTFITS.filter(function (f) { return f.id === id; })[0];
                gl.setPixelRatio(1);
                gl.setSize(n, m, false);
                var asp = cam.aspect;
                if (club || bag || worn) {
                    var was = { subject: subject, outfit: outfit, finish: finish, skin: skin, clubId: clubId };
                    if (club) { finish = club; clubId = 'iron'; if (!frameClub()) return false; showSubject('club'); }
                    else if (worn) { outfit = worn; if (!framePerson()) return false; showSubject('golfer'); person.tick(0.016); }
                    else { skin = bag; if (!frameBag()) return false; showSubject('bag'); }
                    cam.aspect = n / m;
                    var k0 = fit.k;
                    fit.k *= club ? 0.92 : 0.95;
                    // A card is too small for a whole person: hat to knees.
                    if (worn) { fit.y = 1.36; fit.r = 0.76; }
                    aimGear(cam.aspect);
                    cam.updateProjectionMatrix();
                    spin.rotation.set(0, club ? -1.05 : worn ? 0.45 : 0.35, 0);
                    gear.rotation.x = 0;
                    if (club && clubs.iron) clubs.iron.tick(0.4);
                    gl.render(sc, cam);
                    fit.k = k0;
                    ctx.clearRect(0, 0, n, m);
                    ctx.drawImage(canvas, 0, 0, n, m);
                    finish = was.finish; skin = was.skin; outfit = was.outfit; clubId = was.clubId;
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
                    duckStage = { scene: new THREE.Scene(), flock: duckFlock(CELE_DUCKS), props: propFlocks(), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1) };
                    var ds = duckStage.scene;
                    ds.add(duckStage.flock.shade);
                    ds.add(duckStage.flock.mesh);
                    duckStage.props.forEach(function (F) { ds.add(F.mesh); });
                    var key = new THREE.DirectionalLight(0xfff4de, 1.05);
                    key.position.set(0.6, 1.4, 1.2);
                    ds.add(key);
                    ds.add(new THREE.HemisphereLight(0xdfeaf6, 0x3a4a2a, 0.75));
                }
                poseFlock(duckStage.flock, fx.parts);
                poseProps(duckStage.props, fx.props);
                if (!duckStage.flock.mesh.count && !fx.props.length) return true;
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

    /* The hole as it is drawn, `dx`, `dz` off its middle: the foot of the pin,
       which stands on the mown grass, a hand's breadth over physics's cup. */
    function pinFoot(dx, dz) {
        if (!R.pin) return null;
        var p = R.pin.position;
        return screenAt(p.x + (dx || 0), G3.realHole(R.hole) ? R.cupTop : p.y, p.z + (dz || 0));
    }

    G3.render = {
        // The machines answering the ball (game.js handleEvents). `bumped` was
        // written on the inside object and never handed out, so the Parlour's
        // bumpers never flashed when struck, until v1.277.0.
        bumped: R.bumped,
        sprung: R.sprung,
        // Leaf-card bushes for life.js's shrubs (v1.358.0) and shared GPU sway
        // for life.js's wildflowers, fescue and heather.
        leafBushes: function (group, list, opts) { return R.leafBushes(group, list, opts && opts.made ? opts : null); },
        addWorldSway: DW.addWorldSway,
        // For scenery.js: a lake to the horizon, and turbines past the ground.
        waterMaterial: waterMaterial,
        lakeSheet: function (hole, lake) { return DW.lakeSheet(hole, lake); },
        addTurbine: DW.addTurbine,
        standingGrass: function (map, far) { return DW.standingGrass(map, far); },
        grassLift: DW.grassLift,
        turfLift: turfLift,
        // How tall a kind of grass stands on the hole being played (setGrass).
        discLift: DW.discLift,
        grassHeight: function (kind) { return DW.SHELL_HEIGHT[kind] || 0; },
        pinScreen: pinScreen,
        pinFoot: pinFoot,
        findFlag: findFlag,
        // Which way the lens looks over the ground, as an aim yaw.
        viewYaw: function () { var e = R.camera.matrixWorld.elements; return Math.atan2(-e[8], -e[10]); },
        screenAt: screenAt,
        camSettled: DW.camSettled,
        cupTurnRate: DW.cupTurnRate,
        turnLimits: DW.turnLimits,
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
        setFlag: setFlag,
        stopCelebration: stopCelebration,
        celebrating: celebrating,
        divot: divot,
        mud: function (x, y, z, yaw, frac, kind) { if (G3.groundfx && R.hole && !R.glow) G3.groundfx.mud(R.hole, x, y, z, yaw, frac, kind); },
        punch: punch,
        setCam: setCam,
        startDive: DW.startDive,
        dropTo: DW.dropTo,
        // The next shot's whole path (game.js pathOf), for planCam.
        shotPath: function (p) { R.plan = p && p.n > 2 ? p : null; },
        // Where the shot in play lands & stops, `{ hole, x, z, landX?, landZ?, end?, roll? }`, for early grass & LODs.
        restAt: function (q) { R.restSpot = q; R.shotMoving = !!q; },
        // The camera director's shot (director.js): start one, settle it on the next address, and its heading as an aim.
        direct: DW.direct,
        trackRest: DW.trackRest,
        trackYaw: DW.trackYaw,
        get tracking() { return !!R.dirMove; },
        // A close call at the cup, live: how slow it is shown just now.
        closePace: DW.closePace,
        markDrop: DW.markDrop,
        lineCam: DW.lineCam,
        setWindup: DW.setWindup,
        startLap: DW.startLap,
        stopLap: DW.stopLap,
        diving: DW.diving,
        startFlyover: DW.startFlyover,
        skipFlyover: DW.skipFlyover,
        wipe: DW.wipe,
        flying: DW.flying,
        startReplay: DW.startReplay,
        cutReplay: DW.cutReplay,
        stopReplay: DW.stopReplay,
        replayDrop: DW.replayDrop,
        replaying: DW.replaying,
        cycleView: DW.cycleView,
        setSeat: DW.setSeat,
        setMapRect: DW.setMapRect,
        mapMove: DW.mapMove,
        mapReset: DW.mapReset,
        mapZoomed: DW.mapZoomed,
        groundAt: DW.groundAt,
        viewLabel: DW.viewLabel,
        enterFlight: DW.enterFlight,
        exitFlight: DW.exitFlight,
        setLock: DW.setLock,
        fitPitch: DW.fitPitch,
        setWaterQuality: setWaterQuality,
        setNature: setNature,
        get nature() { return R.nature || 'auto'; },
        get richNature() { return DW.rich(); },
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
        nearPlane: function (hole) { DW.nearPlane(hole); },        // turntable.html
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
