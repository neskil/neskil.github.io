/* When the clouds are drawn (shaders.js → CLOUD_FS says how).

   A sky of clouds with depth costs as much as many whole frames, so it is
   drawn a strip at a time into a map, and the dome only looks the map up. A
   map is good for as long as the weather and the sun stay as they are, over
   any number of holes. The wind slides it along; when it has slid far enough
   for the clouds to look stretched, the next one is drawn behind it, from
   where they have got to, and faded in. */
(function (G3) {
    'use strict';

    var DW = G3.draw;
    var R = DW.R;
    var SH = G3.shaders;

    /* Thin strips: a phone's chip may need a second or two for a whole map.
       FIRST a frame under a new sky, one a frame while the old map still shows. */
    var STRIPS = 512, FIRST = 8;
    var PACE = 2.2;         // how fast the clouds go, against weather.js's cloudOffset
    var SLID = 0.6;         // in cloud heights: further than this and a new map is wanted
    var FADE = 7;           // seconds from one map to the next
    var C = { maps: [], front: 0, key: '', at: -1, next: -1, sides: null, mix: 0, k: 0, sun: new THREE.Vector3(), cam: null };

    function mapSize() {
        var r = R.renderer, max = r.capabilities.maxTextureSize || 2048;
        // A computer without a graphics chip, and Low, make do with a quarter.
        if (C.soft === undefined) {
            var gl = r.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info');
            C.soft = !!x && /swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(x.UNMASKED_RENDERER_WEBGL) || '');
        }
        var small = (C.soft && !DW.fullSky) || R.quality === 'low' || max < 4096;
        return small ? [2048, 256] : [4096, 512];
    }

    function setUp() {
        if (C.quad) return;
        C.uni = {
            sunDir: { value: C.sun }, cover: { value: 0 }, thick: { value: 0.4 }, cirrus: { value: 0 },
            drift: { value: new THREE.Vector2() }, part: { value: new THREE.Vector4() }
        };
        C.mat = new THREE.ShaderMaterial({
            uniforms: C.uni, fragmentShader: SH.CLOUD_FS, depthTest: false, depthWrite: false,
            vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
        });
        C.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), C.mat);
        C.quad.frustumCulled = false;
        C.scene = new THREE.Scene();
        C.scene.add(C.quad);
        C.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    }

    function map(i) {
        var size = mapSize(), m = C.maps[i];
        if (m && m.rt.width !== size[0]) { m.rt.dispose(); m = null; }
        if (!m) {
            m = C.maps[i] = {
                off: new THREE.Vector2(),
                rt: new THREE.WebGLRenderTarget(size[0], size[1], {
                    wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
                    depthBuffer: false, stencilBuffer: false
                })
            };
        }
        return m;
    }

    var _now = new THREE.Vector2();
    function windNow() {
        var o = G3.weather ? G3.weather.cloudOffset : null;
        return o ? _now.set(-o.x * PACE + C.seed, -o.y * PACE + C.seed * 0.37) : _now.set(C.seed, 0);
    }

    // A hole has been built under this sky. The same one as before is kept.
    function wantClouds(themeName, weather) {
        setUp();
        if ((G3.THEMES[themeName] || {}).noClouds) { C.key = ''; return; }
        var c = weather.cloud, name = themeName + weather.id, seed = 0, i;
        for (i = 0; i < name.length; i++) seed = (seed * 31 + name.charCodeAt(i)) % 97;
        var key = [seed, c, weather.rain || 0, R.sunDir.x.toFixed(2), R.sunDir.y.toFixed(2), R.sunDir.z.toFixed(2), mapSize()[0]].join('|');
        if (key === C.key) return;
        C.key = key;
        C.seed = seed * 1.31;
        C.sun.copy(R.sunDir);
        C.uni.cover.value = c;
        C.uni.thick.value = c > 0.7 ? 0.5 : 0.62 + 0.2 * c;
        C.uni.cirrus.value = 0.65 * Math.max(0, Math.min(1, (0.8 - c) / 0.35));
        C.fresh = true;
        C.k = 0;
        C.mix = 0;
        begin(C.front);
    }

    function begin(i) {
        C.next = i;
        C.at = 0;
        map(i).off.copy(windNow());
    }

    // `n` of them in one go: each go makes the chip fetch the map and put it back.
    function strip(n) {
        n = Math.min(n, STRIPS - C.at);
        var m = map(C.next), r = R.renderer, rt = m.rt, w = rt.width / STRIPS;
        var was = r.getRenderTarget(), auto = r.autoClear;
        C.uni.drift.value.copy(m.off);
        C.uni.part.value.set(C.at / STRIPS, 0, n / STRIPS, 1);
        rt.viewport.set(C.at * w, 0, n * w, rt.height);
        rt.scissor.copy(rt.viewport);
        rt.scissorTest = true;
        r.autoClear = false;
        r.setRenderTarget(rt);
        r.render(C.scene, C.cam);
        r.setRenderTarget(was);
        r.autoClear = auto;
        C.at += n;
        if (C.at < STRIPS) return;
        C.at = -1;
        if (C.fresh) C.fresh = false;
        else C.mix = 1e-4;
    }

    function stepClouds(dt, still) {
        if (!R.sky || !C.quad || !R.renderer || !C.key || R.place) return;
        var n = still ? STRIPS / 8 : C.fresh ? FIRST : 1, u = R.sky.uniforms, a, b, now;
        if (C.at >= 0) do strip(n); while (still && C.at >= 0);
        if (!C.fresh) C.k = still ? 1 : Math.min(1, C.k + dt / 0.6);
        if (C.mix > 0) {
            C.mix += dt / FADE;
            if (C.mix >= 1 || still) { C.front = C.next; C.mix = 0; }
        }
        a = map(C.front);
        b = C.mix > 0 ? map(1 - C.front) : a;
        now = windNow();
        u.cloudA.value = a.rt.texture;
        u.cloudB.value = b.rt.texture;
        u.byA.value.copy(now).sub(a.off);
        u.byB.value.copy(now).sub(b.off);
        u.cloudMix.value = C.mix;
        u.cloudK.value = C.k;
        if (C.at < 0 && !C.mix && u.byA.value.length() > SLID) begin(1 - C.front);
    }

    DW.wantClouds = wantClouds;
    DW.stepClouds = stepClouds;
    // Not there yet: whoever takes a picture of the sky waits.
    DW.cloudsBusy = function () { return !!(R.sky && C.key && C.fresh && !R.place); };
    // The maps went with the graphics memory (render.js → afterLoss).
    DW.forgetClouds = function () { if (C.key) { C.fresh = true; C.k = 0; C.mix = 0; begin(C.front); } };
    DW.warmClouds = function (disposeFirst) {
        setUp();
        if (disposeFirst) C.mat.dispose();
        R.renderer.compile(C.scene, C.cam);
    };
    DW.cloudState = C;
})(window.G3);
