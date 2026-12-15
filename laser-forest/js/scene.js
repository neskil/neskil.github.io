/* Laser Forest — the scene: Svegs GK at Byvallen from Lantmäteriet's 2022
 * forest laser scan, and any other tile of that scan, anywhere in Sweden.
 *
 * Two layers in one frame (metres, three x = east, y = up, z = south):
 *
 *  - The model, shown to everyone: data/byvallen.bin, baked from the scan by
 *    tools/bake-byvallen.mjs. A 2 m bare-earth mesh coloured by how strongly
 *    the ground returned the laser (mown fairways and greens read bright,
 *    forest floor dark), and the 14 000 trees found in the canopy, drawn as
 *    cones (pines) or crowns (leafy birches return more light). No raw points
 *    are published; the licence and the reasons are in data/README.md.
 *  - The scan itself, for whoever has it: a COPC tile opened from disk, or
 *    any tile picked on the Data panel's map and streamed from Lantmäteriet
 *    with a Geotorget system-account login (kept in memory for the visit). The
 *    octree loads coarse to fine inside a point budget, decoded by a pool of
 *    laz-perf workers (js/laser-worker.js); nearer nodes go first.
 *
 * Everything vertical sits in one group scaled by the height exaggeration,
 * so mesh, trees and points stretch together. Points are drawn into a render
 * target and composited with eye-dome lighting (a depth-only shading that
 * gives a point cloud its form without normals); the shell then draws the
 * composite quad, which is this scene's `scene`.
 *
 * Pure logic lives in js/copc.js, js/laser.js, js/byvallen.js and
 * js/places.js, all asserted by tests.html.
 */
(function () {
    'use strict';

    var THREE = window.THREE;
    var C = window.VizCopc, L = window.VizLaser, B = window.VizByvallen, P = window.LaserPlaces;
    var App = window.LaserApp;
    if (!THREE || !C || !L || !B || !P || !App) return;

    var MODEL_URL = 'data/byvallen.bin';
    var WORKER_URL = 'js/laser-worker.js';
    // Byvallen's tile, as the catalogue lists it: the default pick.
    var HOME_TILE = {
        id: '22e014-68750_4700_25',
        url: 'https://dl1.lantmateriet.se/hojd/data/pointcloud/sls/22e014/y22e014-68750_4700_25.copc.laz',
        size: 175438976, date: '2022-07-30', bbox: null
    };
    var GEOTORGET = 'https://geotorget.lantmateriet.se/';
    var VERSION = (function () {
        var s = document.currentScript && document.currentScript.src;
        var m = s && /[?&]v=([^&#]+)/.exec(s);
        return m ? m[1] : '';
    })();
    var V = VERSION ? '?v=' + VERSION : '';

    var MODES = ['natural', 'height', 'trees', 'strength', 'flight'];
    var BUDGETS = { low: 1500000, mid: 4000000, high: 9000000 };
    // Point size in metres at each budget, so a sparser cloud still closes up.
    var POINT_M = { low: 2.2, mid: 1.5, high: 1.1 };
    var MAX_STRIPS = 24;
    var GRID_CELL = 4;          // metres, the streamed scan's ground grid
    var BIRCH = 0.6;            // crown laser strength above which a tree is leafy
    var NEAR = 2, FAR = 14000;

    var PHONE = (function () {
        var touch = (navigator.maxTouchPoints || 0) > 0;
        var small = Math.min(screen.width || 9999, screen.height || 9999) < 820;
        return touch && small;
    })();

    /* ---------- shared GLSL ---------- */

    var RAMPS = [
        'vec3 ramp5(float t, vec3 a, vec3 b, vec3 c, vec3 d, vec3 e) {',
        '  t = clamp(t, 0.0, 1.0) * 4.0;',
        '  if (t < 1.0) return mix(a, b, t);',
        '  if (t < 2.0) return mix(b, c, t - 1.0);',
        '  if (t < 3.0) return mix(c, d, t - 2.0);',
        '  return mix(d, e, t - 3.0);',
        '}',
        // Ground by laser strength: forest floor, moss, rough, fairway, sand.
        'vec3 groundRamp(float s) {',
        '  return ramp5(s, vec3(0.13, 0.16, 0.11), vec3(0.24, 0.29, 0.15), vec3(0.42, 0.50, 0.22),',
        '               vec3(0.62, 0.74, 0.33), vec3(0.90, 0.86, 0.66));',
        '}',
        // Elevation, low to high.
        'vec3 heightRamp(float t) {',
        '  return ramp5(t, vec3(0.10, 0.22, 0.36), vec3(0.16, 0.48, 0.44), vec3(0.55, 0.72, 0.33),',
        '               vec3(0.88, 0.74, 0.42), vec3(0.97, 0.94, 0.88));',
        '}',
        // Tree height, 0 to 25 m.
        'vec3 canopyRamp(float t) {',
        '  return ramp5(t, vec3(0.17, 0.48, 0.71), vec3(0.67, 0.85, 0.91), vec3(1.0, 1.0, 0.75),',
        '               vec3(0.99, 0.68, 0.38), vec3(0.84, 0.10, 0.11));',
        '}',
        'vec3 hsv(float h, float s, float v) {',
        '  vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);',
        '  return v * mix(vec3(1.0), k, s);',
        '}'
    ].join('\n');

    var TERRAIN_VS = [
        'attribute float aStr;',
        'varying float vStr, vH;',
        'varying vec3 vN;',
        'void main() {',
        '  vStr = aStr; vH = position.y;',
        '  vN = normalize(normalMatrix * normal);',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
    ].join('\n');

    var TERRAIN_FS = [
        'uniform float uMode, uZLo, uZHi;',
        'uniform vec3 uSun;',
        'varying float vStr, vH;',
        'varying vec3 vN;',
        RAMPS,
        'void main() {',
        '  vec3 col;',
        '  float s = vStr;',
        '  if (s < 0.0) col = vec3(0.13, 0.32, 0.50);',
        '  else if (uMode < 0.5 || uMode > 3.5) col = groundRamp(s);',
        '  else if (uMode < 1.5) {',
        '    col = heightRamp((vH - uZLo) / max(1.0, uZHi - uZLo));',
        // Two-metre contours: a thin dark line where the height crosses one.
        '    float c = abs(fract(vH / 2.0 + 0.5) - 0.5) / max(fwidth(vH / 2.0), 1e-4);',
        '    col *= mix(0.72, 1.0, smoothstep(0.0, 1.2, c));',
        '  }',
        '  else if (uMode < 2.5) col = mix(vec3(0.15, 0.17, 0.20), vec3(0.30, 0.33, 0.37), s);',
        '  else col = vec3(mix(0.06, 0.98, pow(s, 0.85))) * vec3(1.0, 0.97, 0.9);',
        '  float lit = max(dot(normalize(vN), uSun), 0.0);',
        '  gl_FragColor = vec4(col * (0.34 + 0.8 * lit), 1.0);',
        '}'
    ].join('\n');

    var SKIRT_FS = [
        'varying vec3 vN;',
        'uniform vec3 uSun;',
        'void main() {',
        '  float lit = max(dot(normalize(vN), uSun), 0.0);',
        '  gl_FragColor = vec4(vec3(0.075, 0.095, 0.13) * (0.6 + 0.6 * lit), 1.0);',
        '}'
    ].join('\n');

    var SKIRT_VS = [
        'varying vec3 vN;',
        'void main() {',
        '  vN = normalize(normalMatrix * normal);',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
    ].join('\n');

    // Instanced trees. iPos: x, ground y, z. iSize: crown radius, height, strength.
    var TREE_VS = [
        'attribute vec3 iPos;',
        'attribute vec3 iSize;',
        'uniform float uCut, uKind;',
        'varying vec3 vN;',
        'varying float vTop, vH, vStr;',
        'void main() {',
        '  float r = iSize.x, h = iSize.y;',
        '  float keep = 1.0 - smoothstep(uCut - 1.5, uCut, h);',
        '  vec3 p, sc;',
        '  if (uKind < 0.5) { sc = vec3(r, 0.78 * h, r); p = vec3(0.0, 0.22 * h, 0.0) + position * sc; }',
        '  else { sc = vec3(r, 0.38 * h, r); p = vec3(0.0, 0.62 * h, 0.0) + position * sc; }',
        '  p = p * keep + iPos;',
        '  vN = normalize(normalMatrix * normalize(normal / sc));',
        '  vTop = iPos.y + h; vH = h; vStr = iSize.z;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
        '}'
    ].join('\n');

    var TREE_FS = [
        'uniform float uMode, uKind, uZLo, uZHi;',
        'uniform vec3 uSun;',
        'varying vec3 vN;',
        'varying float vTop, vH, vStr;',
        RAMPS,
        'void main() {',
        '  vec3 col;',
        '  if (uMode < 0.5 || uMode > 3.5) {',
        '    col = uKind < 0.5 ? mix(vec3(0.09, 0.24, 0.14), vec3(0.17, 0.38, 0.20), vStr)',
        '                      : mix(vec3(0.33, 0.52, 0.22), vec3(0.56, 0.72, 0.32), vStr);',
        '  } else if (uMode < 1.5) col = heightRamp((vTop - vH - uZLo) / max(1.0, uZHi - uZLo)) * 0.62;',
        '  else if (uMode < 2.5) col = canopyRamp(vH / 25.0);',
        '  else col = vec3(mix(0.08, 0.95, vStr));',
        '  float lit = max(dot(normalize(vN), uSun), 0.0);',
        '  gl_FragColor = vec4(col * (0.42 + 0.75 * lit), 1.0);',
        '}'
    ].join('\n');

    // Laser points. position is the decoded frame (x east, y north, z up);
    // the swap to three's axes happens here, so no array is rewritten.
    var POINT_VS = [
        'attribute float aCls, aInt, aT, aPlay;',
        'uniform sampler2D uGround;',
        'uniform vec4 uGrid;',
        'uniform vec2 uGZ;',
        'uniform float uPx, uSize, uMode, uCut, uIntLo, uIntHi, uZLo, uZHi, uReplay, uClock, uGlowSpan;',
        'uniform float uStrips[24];',
        'varying vec3 vCol;',
        RAMPS,
        'float gTexel(vec2 c) {',
        '  vec4 t = texture2D(uGround, (c + 0.5) / uGrid.w);',
        '  return uGZ.x + (t.r * 65280.0 + t.g * 255.0) / 65535.0 * uGZ.y;',
        '}',
        'float groundAt(vec2 q) {',
        '  float m = uGrid.w - 1.0;',
        '  vec2 c = clamp((q - uGrid.xy) / uGrid.z * uGrid.w - 0.5, vec2(0.0), vec2(m));',
        '  vec2 i = floor(c), f = c - i;',
        '  vec2 j = min(i + 1.0, vec2(m));',
        '  return mix(mix(gTexel(i), gTexel(vec2(j.x, i.y)), f.x), mix(gTexel(vec2(i.x, j.y)), gTexel(j), f.x), f.y);',
        '}',
        'void main() {',
        '  float cls = aCls;',
        '  bool noise = abs(cls - 7.0) < 0.5 || abs(cls - 18.0) < 0.5;',
        '  float hag = position.z - groundAt(position.xy);',
        '  bool veg = (abs(cls - 1.0) < 0.5 || (cls > 2.5 && cls < 5.5)) && hag > 0.3;',
        '  vec4 mv = modelViewMatrix * vec4(position.x, position.z, -position.y, 1.0);',
        '  float glow = 0.0;',
        '  bool hide = noise || (veg && hag > uCut);',
        '  if (uReplay > 0.5) {',
        '    float age = uClock - aPlay;',
        '    if (age < 0.0) hide = true; else glow = 1.0 - smoothstep(0.0, uGlowSpan, age);',
        '  }',
        '  float edge = veg && uCut < 900.0 ? 1.0 - smoothstep(0.0, 0.7, uCut - hag) : 0.0;',
        '  if (hide) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); gl_PointSize = 0.0; vCol = vec3(0.0); return; }',
        '  gl_Position = projectionMatrix * mv;',
        '  float s = clamp((aInt - uIntLo) / max(1.0, uIntHi - uIntLo), 0.0, 1.0);',
        '  vec3 col;',
        '  if (uMode < 0.5) {',
        '    if (abs(cls - 2.0) < 0.5) col = groundRamp(s) * 1.25 + 0.03;',
        '    else if (abs(cls - 9.0) < 0.5) col = vec3(0.14, 0.34, 0.54) * (0.7 + 0.6 * s);',
        '    else if (abs(cls - 6.0) < 0.5) col = vec3(0.74, 0.62, 0.52);',
        '    else if (veg) col = mix(vec3(0.44, 0.64, 0.26), vec3(0.09, 0.28, 0.14), clamp(hag / 22.0, 0.0, 1.0)) * (0.72 + 0.55 * s);',
        '    else col = groundRamp(s) * 1.1;',
        '  } else if (uMode < 1.5) col = heightRamp((position.z - (veg ? hag : 0.0) - uZLo) / max(1.0, uZHi - uZLo)) * (veg ? 0.62 : 1.0);',
        '  else if (uMode < 2.5) col = veg ? canopyRamp(hag / 25.0) : vec3(0.16, 0.18, 0.21) + 0.12 * s;',
        '  else if (uMode < 3.5) col = vec3(mix(0.06, 1.0, pow(s, 0.8))) * vec3(1.0, 0.96, 0.88);',
        '  else {',
        '    float k = 0.0;',
        '    for (int i = 0; i < 24; i++) k += step(uStrips[i], aT);',
        '    col = hsv(fract(0.07 + k * 0.618034), 0.62, 0.95) * (0.75 + 0.35 * s);',
        '  }',
        '  col = mix(col, vec3(0.80, 1.0, 0.55), edge * 0.6);',
        '  vCol = mix(col, vec3(0.78, 0.96, 1.0), glow * 0.85);',
        '  gl_PointSize = clamp(uSize * uPx / -mv.z, 2.0, 10.0) * (1.0 + glow * 0.9);',
        '}'
    ].join('\n');

    var POINT_FS = [
        'varying vec3 vCol;',
        'void main() { gl_FragColor = vec4(vCol, 1.0); }'
    ].join('\n');

    // Eye-dome lighting: darken a pixel by how much nearer it is than its
    // neighbours, in log depth. Background neighbours count as very far,
    // which draws the silhouette.
    var EDL_VS = [
        'varying vec2 vUv;',
        'void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
    ].join('\n');

    var EDL_FS = [
        // Samplers in a fragment shader default to lowp, and three r128 only
        // raises float and int. Desktop GPUs ignore that; phones return the
        // depth at half precision, which bands it (near 1 an fp16 step is
        // hundreds of metres out here) and the shading draws a dark line
        // across the ground at every band.
        '#ifdef GL_FRAGMENT_PRECISION_HIGH',
        'precision highp sampler2D;',
        '#endif',
        'uniform sampler2D tColor, tDepth;',
        'uniform vec2 uRes;',
        'uniform float uNear, uFar, uEdl, uRadius;',
        'uniform vec3 uSkyTop, uSkyLow;',
        'varying vec2 vUv;',
        'float dist(float d) { float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }',
        'void main() {',
        '  vec3 sky = mix(uSkyLow, uSkyTop, smoothstep(0.1, 1.0, vUv.y));',
        '  float d = texture2D(tDepth, vUv).r;',
        '  if (d >= 1.0) { gl_FragColor = vec4(sky, 1.0); return; }',
        '  vec3 col = texture2D(tColor, vUv).rgb;',
        '  float dc = dist(d), ld = log2(dc), sum = 0.0;',
        '  for (int i = 0; i < 8; i++) {',
        '    float a = float(i) * 0.7853982;',
        '    float nd = texture2D(tDepth, vUv + vec2(cos(a), sin(a)) * uRadius / uRes).r;',
        '    sum += max(0.0, ld - (nd >= 1.0 ? 0.0 : log2(dist(nd))));',
        '  }',
        '  float shade = uEdl > 0.0 ? exp(-sum / 8.0 * 300.0 * uEdl) : 1.0;',
        '  col = mix(col * shade, sky, smoothstep(3000.0, 11000.0, dc) * 0.7);',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
    ].join('\n');

    /* ---------- state ---------- */

    var ctxRef, scene, camera, orbit, world, quadScene, quadCam, edlMat, rt;
    var modelGroup, holesGroup, labelGroup, pointsGroup;
    var frame = null;           // { e, n, z }: SWEREF east, north and the height that is y = 0
    var model = null, modelState = 'loading', modelError = '';
    var life = 0;               // bumped on init and dispose: drops a model fetch from a past visit
    var gen = 0;                // bumped on dispose and on every new source, to drop stale work
    var dom = {};               // the data box's elements
    var lastUp = 0, upX = 0, upY = 0, downX = 0, downY = 0;
    var goal = null;            // where the orbit target is easing to
    var homeView = null;
    var replay = null, playing = false, clockT = 0, playSpeed = 1, holdEnd = 0;
    var stripAnim = null;
    var readoutTimer = 0;
    var placeMap = null;        // the Data panel's map
    var chosen = HOME_TILE;     // the tile Stream would fetch
    var pickSeq = 0;
    var auth = null;            // Basic header, in memory for this visit only
    var homeLL = null;          // Svegs GK in degrees
    var labelScale = 0.045;     // of the view height; smaller on a narrow portrait screen

    var settings = {
        show: 'model', colour: 'natural', strip: 0, exag: 2, holes: true, edl: true,
        detail: PHONE ? 'low' : 'mid', size: 1
    };

    // Uniforms shared by reference between materials.
    var U = {
        uMode: { value: 0 },
        uCut: { value: 1e4 },
        uSun: { value: new THREE.Vector3(0, 1, 0) },
        uZLo: { value: 0 },
        uZHi: { value: 30 }
    };
    var sunWorld = new THREE.Vector3(-0.45, 0.72, 0.52).normalize();

    // Streamed scan.
    var scan = null;            // { src, file, nodes, byId, state, used, pending, grid, gridTex, gridBytes, ... }
    var pointMat = null;
    var workers = [], workerQueue = [], workerReady = 0, workerFailed = '';
    var jobs = {}, jobSeq = 0;

    /* ---------- helpers ---------- */

    function fmtM(n) {
        if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + ' M';
        if (n >= 1e4) return Math.round(n / 1e3) + ' k';
        return String(n);
    }

    function setStatus(text, bad) {
        if (!dom.status) return;
        dom.status.textContent = text;
        dom.status.className = 'laser-status' + (bad ? ' bad' : '');
    }

    function setBar(frac) {
        if (dom.bar) dom.bar.style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%';
    }

    /* Local frame: x east, y up (before exaggeration), z south. */
    function toLocal(N, E, h) {
        return new THREE.Vector3(E - frame.e, h, -(N - frame.n));
    }

    /* Ground height (metres above frame.z) at a local x and north offset,
     * from the model where it covers, else the scan's ground grid. */
    function groundLocal(x, north) {
        if (model && frame) {
            var mx = x + frame.e - model.meta.east, my = north + frame.n - model.meta.north;
            if (mx >= 0 && my >= 0 && mx <= model.meta.size && my <= model.meta.size) {
                return B.groundAt(model, mx, my) + model.meta.zBase - frame.z;
            }
        }
        if (scan && scan.grid) return scan.grid.heightAt(x, north);
        return 0;
    }

    function disposeObject(root) {
        root.traverse(function (o) {
            if (o.geometry) o.geometry.dispose();
            var mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
            mats.forEach(function (m) {
                if (m.map) m.map.dispose();
                if (m !== pointMat) m.dispose();
            });
        });
    }

    /* ---------- model ---------- */

    function loadModel() {
        var my = life;
        modelState = 'loading';
        fetch(MODEL_URL + V).then(function (res) {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.arrayBuffer();
        }).then(function (buf) {
            if (my !== life) return;
            model = B.parse(buf);
            modelState = 'ready';
            if (!frame) {
                var m = model.meta;
                frame = { e: m.east + m.size / 2, n: m.north + m.size / 2, z: m.zBase };
            }
            homeLL = P.toWgs(model.meta.north + model.meta.size / 2, model.meta.east + model.meta.size / 2);
            buildModel();
            buildHoles();
            if (!scan) {
                var mm = model.meta;
                setBounds(mm.east - frame.e - 100, mm.east + mm.size - frame.e + 100, mm.north - frame.n - 100, mm.north + mm.size - frame.n + 100);
                frameView(model.meta.size * 0.62, true);
            }
            if (placeMap) {
                placeMap.setHome(homeLL[0], homeLL[1], 'Svegs GK');
                if (chosen === HOME_TILE) { placeMap.setView(homeLL[0], homeLL[1], 11); placeMap.setMarker(homeLL[0], homeLL[1]); placeMap.setFootprint(tileBbox(HOME_TILE)); }
            }
            applyShow();
            refreshStatus();
            showSummary();
        }).catch(function (err) {
            if (my !== life) return;
            modelState = 'failed';
            modelError = location.protocol === 'file:'
                ? 'The model needs the page served over http(s), not opened as a file.'
                : 'Could not load the Byvallen model (' + (err && err.message || err) + ').';
            refreshStatus();
        });
    }

    function buildModel() {
        var m = model.meta, n = model.n, nn = n * n, c = m.cell;
        var dz = m.zBase - frame.z;
        var x0 = m.east - frame.e, y0 = m.north - frame.n;
        var pos = new Float32Array(nn * 3), str = new Float32Array(nn);
        var lo = Infinity, hi = -Infinity;
        for (var j = 0; j < n; j++) {
            for (var i = 0; i < n; i++) {
                var k = j * n + i, h = model.height[k] + dz;
                pos[k * 3] = x0 + (i + 0.5) * c;
                pos[k * 3 + 1] = h;
                pos[k * 3 + 2] = -(y0 + (j + 0.5) * c);
                str[k] = model.water[k] ? -1 : model.strength[k];
                if (h < lo) lo = h;
                if (h > hi) hi = h;
            }
        }
        var idx = new Uint32Array((n - 1) * (n - 1) * 6), q = 0;
        for (var y = 0; y < n - 1; y++) {
            for (var x = 0; x < n - 1; x++) {
                var a = y * n + x, b = a + 1, d = a + n, e = d + 1;
                // z runs south, so wind a→d→b to face up.
                idx[q++] = a; idx[q++] = b; idx[q++] = d;
                idx[q++] = b; idx[q++] = e; idx[q++] = d;
            }
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('aStr', new THREE.BufferAttribute(str, 1));
        geo.setIndex(new THREE.BufferAttribute(idx, 1));
        geo.computeVertexNormals();
        var mat = new THREE.ShaderMaterial({
            vertexShader: TERRAIN_VS, fragmentShader: TERRAIN_FS,
            uniforms: { uMode: U.uMode, uSun: U.uSun, uZLo: U.uZLo, uZHi: U.uZHi },
            extensions: { derivatives: true }
        });
        var terrain = new THREE.Mesh(geo, mat);
        terrain.frustumCulled = false;
        modelGroup.add(terrain);
        U.uZLo.value = lo;
        U.uZHi.value = hi;
        modelGroup.userData.range = [lo, hi];

        // A dark plinth under the edges, so the square reads as a model.
        var base = lo - 14, edge = [];
        var w = (n - 1);
        for (var s = 0; s <= w; s++) edge.push([s, 0]);
        for (s = 1; s <= w; s++) edge.push([w, s]);
        for (s = w - 1; s >= 0; s--) edge.push([s, w]);
        for (s = w - 1; s >= 1; s--) edge.push([0, s]);
        edge.push([0, 0]);
        var sp = new Float32Array(edge.length * 6), si = [];
        edge.forEach(function (ij, t) {
            var k2 = ij[1] * n + ij[0];
            sp[t * 6] = pos[k2 * 3]; sp[t * 6 + 1] = pos[k2 * 3 + 1]; sp[t * 6 + 2] = pos[k2 * 3 + 2];
            sp[t * 6 + 3] = pos[k2 * 3]; sp[t * 6 + 4] = base; sp[t * 6 + 5] = pos[k2 * 3 + 2];
            if (t > 0) { var p0 = (t - 1) * 2, p1 = t * 2; si.push(p0, p0 + 1, p1, p1, p0 + 1, p1 + 1); }
        });
        var sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
        sg.setIndex(si);
        sg.computeVertexNormals();
        var skirt = new THREE.Mesh(sg, new THREE.ShaderMaterial({
            vertexShader: SKIRT_VS, fragmentShader: SKIRT_FS, uniforms: { uSun: U.uSun }, side: THREE.DoubleSide
        }));
        skirt.frustumCulled = false;
        modelGroup.add(skirt);

        buildTrees();
    }

    function buildTrees() {
        var t = model.trees, m = model.meta;
        var dz = m.zBase - frame.z, x0 = m.east - frame.e, y0 = m.north - frame.n;
        var kinds = [[], []];
        for (var i = 0; i < t.count; i++) kinds[t.strength[i] > BIRCH ? 1 : 0].push(i);
        var bases = [
            new THREE.ConeGeometry(1, 1, 7, 1, false).translate(0, 0.5, 0),
            new THREE.IcosahedronGeometry(1, 1)
        ];
        kinds.forEach(function (list, kind) {
            var g = new THREE.InstancedBufferGeometry();
            var base = bases[kind];
            g.index = base.index;
            g.setAttribute('position', base.getAttribute('position'));
            g.setAttribute('normal', base.getAttribute('normal'));
            var ip = new Float32Array(list.length * 3), is = new Float32Array(list.length * 3);
            list.forEach(function (j, q) {
                var x = t.x[j], y = t.y[j];
                ip[q * 3] = x0 + x;
                ip[q * 3 + 1] = B.groundAt(model, x, y) + dz - 0.3;
                ip[q * 3 + 2] = -(y0 + y);
                is[q * 3] = Math.max(0.7, t.crown[j]);
                is[q * 3 + 1] = t.h[j];
                is[q * 3 + 2] = t.strength[j];
            });
            g.setAttribute('iPos', new THREE.InstancedBufferAttribute(ip, 3));
            g.setAttribute('iSize', new THREE.InstancedBufferAttribute(is, 3));
            g.instanceCount = list.length;
            var mat = new THREE.ShaderMaterial({
                vertexShader: TREE_VS, fragmentShader: TREE_FS,
                uniforms: {
                    uMode: U.uMode, uSun: U.uSun, uZLo: U.uZLo, uZHi: U.uZHi, uCut: U.uCut,
                    uKind: { value: kind }
                }
            });
            var mesh = new THREE.Mesh(g, mat);
            mesh.frustumCulled = false;
            modelGroup.add(mesh);
        });
        modelGroup.userData.trees = [kinds[0].length, kinds[1].length];
    }

    /* ---------- golf holes ---------- */

    function numberSprite(n) {
        var cv = document.createElement('canvas');
        cv.width = cv.height = 64;
        var g = cv.getContext('2d');
        if (!g) return null;
        g.fillStyle = 'rgba(7, 11, 22, 0.82)';
        g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#fbbf24'; g.lineWidth = 4; g.stroke();
        g.fillStyle = '#ffffff';
        g.font = '600 34px Outfit, system-ui, sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(n), 32, 34);
        var tex = new THREE.CanvasTexture(cv);
        var spr = new THREE.Sprite(new THREE.SpriteMaterial({
            map: tex, sizeAttenuation: false, transparent: true, alphaTest: 0.5,
            // Always on top, but writing depth: the depth shading treats a
            // pixel with no depth as sky. (WebGL skips depth writes when the
            // depth test is off, hence ALWAYS rather than no test.)
            depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true
        }));
        spr.scale.set(labelScale, labelScale, 1);
        spr.renderOrder = 10;
        return spr;
    }

    function buildHoles() {
        while (holesGroup.children.length) {
            var ch = holesGroup.children.pop();
            disposeObject(ch);
        }
        while (labelGroup.children.length) {
            var lb = labelGroup.children.pop();
            disposeObject(lb);
        }
        if (!frame) return;
        var ribbonMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, side: THREE.DoubleSide });
        var teeMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
        var greenMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
        var poleMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
        var flagMat = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide });
        B.HOLES.forEach(function (h) {
            var t = toLocal(h.tee[0], h.tee[1], 0), g = toLocal(h.green[0], h.green[1], 0);
            var len = Math.hypot(g.x - t.x, g.z - t.z), steps = Math.max(2, Math.ceil(len / 4));
            var nx = -(g.z - t.z) / len, nz = (g.x - t.x) / len, half = 1.8;
            var pos = [], idx = [];
            for (var s = 0; s <= steps; s++) {
                var f = s / steps, x = t.x + (g.x - t.x) * f, z = t.z + (g.z - t.z) * f;
                var y = groundLocal(x, -z) + 0.45;
                pos.push(x + nx * half, y, z + nz * half, x - nx * half, y, z - nz * half);
                if (s) { var a = (s - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
            }
            var rg = new THREE.BufferGeometry();
            rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            rg.setIndex(idx);
            var ribbon = new THREE.Mesh(rg, ribbonMat);
            ribbon.frustumCulled = false;
            holesGroup.add(ribbon);

            var ty = groundLocal(t.x, -t.z), gy = groundLocal(g.x, -g.z);
            var tee = new THREE.Mesh(new THREE.BoxGeometry(5, 1.2, 5), teeMat);
            tee.position.set(t.x, ty + 0.5, t.z);
            holesGroup.add(tee);
            var green = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 0.5, 28), greenMat);
            green.position.set(g.x, gy + 0.3, g.z);
            holesGroup.add(green);
            var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 11, 6), poleMat);
            pole.position.set(g.x, gy + 5.8, g.z);
            holesGroup.add(pole);
            var fg = new THREE.BufferGeometry();
            fg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -3.2, 0, 5.5, -1.6, 0], 3));
            var flag = new THREE.Mesh(fg, flagMat);
            flag.position.set(g.x, gy + 11, g.z);
            holesGroup.add(flag);

            var label = numberSprite(h.n);
            if (label) {
                label.userData.at = [g.x, gy + 20, g.z];
                labelGroup.add(label);
            }
        });
        placeLabels();
    }

    function placeLabels() {
        labelGroup.children.forEach(function (s) {
            var a = s.userData.at;
            s.position.set(a[0], a[1] * settings.exag, a[2]);
        });
        labelGroup.visible = settings.holes && holesGroup.visible;
    }

    /* ---------- the streamed scan ---------- */

    function startWorkers() {
        if (workers.length || workerFailed) return;
        var n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
        try {
            for (var i = 0; i < n; i++) {
                var w = new Worker(WORKER_URL + V);
                w.busy = false;
                w.ready = false;
                w.onmessage = onWorkerMessage;
                w.onerror = function (e) {
                    workerFailed = 'The laser decoder failed to start (' + (e.message || 'worker error') + ').';
                    setStatus(workerFailed, true);
                };
                workers.push(w);
            }
        } catch (err) {
            workerFailed = location.protocol === 'file:'
                ? 'Reading the scan needs the page served over http(s), not opened as a file.'
                : 'This browser would not start the laser decoder (' + (err && err.message || err) + ').';
            setStatus(workerFailed, true);
        }
    }

    function onWorkerMessage(e) {
        var w = e.target, m = e.data;
        if (m.ready !== undefined) {
            if (m.ready) { w.ready = true; workerReady++; }
            else { workerFailed = 'The laser decoder did not load: ' + m.error; setStatus(workerFailed, true); }
            dispatch();
            return;
        }
        w.busy = false;
        var job = jobs[m.job];
        delete jobs[m.job];
        dispatch();
        if (!job) return;
        if (m.error) job.reject(new Error(m.error));
        else job.resolve(m.data);
    }

    function dispatch() {
        for (var i = 0; i < workers.length && workerQueue.length; i++) {
            var w = workers[i];
            if (!w.ready || w.busy) continue;
            var job = workerQueue.shift();
            w.busy = true;
            w.postMessage(job.msg, [job.msg.chunk]);
        }
    }

    function decode(file, node, chunk) {
        return new Promise(function (resolve, reject) {
            var id = ++jobSeq;
            jobs[id] = { resolve: resolve, reject: reject };
            workerQueue.push({
                msg: {
                    job: id, header: file.header, chunk: chunk, count: node.pointCount,
                    origin: [frame.e, frame.n, frame.z], gpsBase: file.info.gpsMin
                }
            });
            dispatch();
        });
    }

    function loadSource(src, label) {
        stopReplay();
        clearScan();
        startWorkers();
        if (workerFailed) return;
        var my = ++gen;
        setStatus('Opening ' + label + '…');
        setBar(0);
        C.open(src).then(function (file) {
            if (my !== gen) return;
            var h = file.header;
            var cx = (h.min[0] + h.max[0]) / 2, cy = (h.min[1] + h.max[1]) / 2;
            // The tile shares the model's frame (and its golf holes) when it
            // covers the middle of the Byvallen square.
            var mE = model ? model.meta.east + model.meta.size / 2 : NaN;
            var mN = model ? model.meta.north + model.meta.size / 2 : NaN;
            var overModel = !!model && h.min[0] <= mE && h.max[0] >= mE && h.min[1] <= mN && h.max[1] >= mN;
            if (overModel) {
                // Back on the model's frame if an earlier tile moved it.
                var mf = modelFrame();
                if (!frame || frame.e !== mf.e || frame.n !== mf.n) { frame = mf; rebuildModel(); }
            } else {
                frame = { e: cx, n: cy, z: Math.floor(h.min[2]) };
                orbit.bounds = null;
                clearGroup(modelGroup);
                buildHoles();
            }
            var x0 = h.min[0] - frame.e, y0 = h.min[1] - frame.n;
            var size = Math.max(h.max[0] - h.min[0], h.max[1] - h.min[1]) + GRID_CELL;
            var grid = new L.GroundGrid(x0, y0, size, GRID_CELL);
            var bytes = new Uint8Array(grid.n * grid.n * 4);
            var tex = new THREE.DataTexture(bytes, grid.n, grid.n, THREE.RGBAFormat);
            tex.magFilter = tex.minFilter = THREE.NearestFilter;
            tex.generateMipmaps = false;
            tex.needsUpdate = true;
            var gz = [h.min[2] - 1 - frame.z, h.max[2] - h.min[2] + 2];
            scan = {
                src: src, label: label, file: file, gen: my, overModel: overModel,
                nodes: file.nodes, byId: {}, state: { loaded: {}, pending: {} },
                used: 0, pendingPts: 0, inflight: 0, objects: {}, gpsById: {},
                grid: grid, gridTex: tex, gridBytes: bytes, gz: gz, gridDirty: false, gridAt: 0,
                prio: {}, prioFrame: -1, frameNo: 0, errors: 0, intensitySet: false,
                done: false
            };
            file.nodes.forEach(function (n) { scan.byId[n.id] = n; });
            pointMat.uniforms.uGround.value = tex;
            pointMat.uniforms.uGrid.value.set(x0, y0, grid.size, grid.n);
            pointMat.uniforms.uGZ.value.set(gz[0], gz[1]);
            if (!model || !overModel) {
                U.uZLo.value = h.min[2] - frame.z;
                U.uZHi.value = h.max[2] - frame.z;
            }
            settings.show = 'points';
            App.setControl('show', 'points');
            applyShow();
            setBounds(h.min[0] - frame.e, h.max[0] - frame.e, h.min[1] - frame.n, h.max[1] - frame.n);
            if (!overModel) frameView(Math.max(h.max[0] - h.min[0], h.max[1] - h.min[1]) * 0.75, true);
            else orbit.tRadius = Math.max(orbit.tRadius, Math.min(orbit.maxRadius, App.fitDistance(camera, 900)));
            setStatus(label + ': ' + fmtM(h.pointCount) + ' points in ' + file.nodes.length + ' blocks. Loading the nearest first…');
        }).catch(function (err) {
            if (my !== gen) return;
            failScan(err);
        });
    }

    function failScan(err) {
        if (err && err.status === 401) auth = null;
        var msg = err && err.status === 401
            ? 'Lantmäteriet refused the login. Use the username and password of your Geotorget system account (made after ordering Laserdata Nedladdning, skog).'
            : 'Could not read the scan: ' + (err && err.message || err);
        setStatus(msg, true);
        setBar(0);
        clearScan();
    }

    function modelFrame() {
        var m = model.meta;
        return { e: m.east + m.size / 2, n: m.north + m.size / 2, z: m.zBase };
    }

    function rebuildModel() {
        clearGroup(modelGroup);
        buildModel();
        buildHoles();
        var m = model.meta;
        setBounds(m.east - frame.e - 100, m.east + m.size - frame.e + 100, m.north - frame.n - 100, m.north + m.size - frame.n + 100);
    }

    /* Keep the orbit's target over the data: x east, n north, relative to the frame. */
    function setBounds(x0, x1, n0, n1) {
        if (!orbit) return;
        var b = orbit.bounds || {};
        if (!scan || !orbit.bounds) b = { minX: x0, maxX: x1, minZ: -n1, maxZ: -n0 };
        else b = { minX: Math.min(b.minX, x0), maxX: Math.max(b.maxX, x1), minZ: Math.min(b.minZ, -n1), maxZ: Math.max(b.maxZ, -n0) };
        orbit.bounds = b;
    }

    /* Back to the published model of the course, dropping any streamed scan. */
    function showSveg() {
        stopReplay();
        clearScan();
        gen++;
        if (!model) { refreshStatus(); return; }
        orbit.bounds = null;
        frame = modelFrame();
        rebuildModel();
        settings.show = 'model';
        App.setControl('show', 'model');
        applyShow();
        frameView(model.meta.size * 0.62, false);
        chosen = HOME_TILE;
        if (placeMap && homeLL) {
            placeMap.setView(homeLL[0], homeLL[1], 11);
            placeMap.setMarker(homeLL[0], homeLL[1]);
            placeMap.setFootprint(tileBbox(HOME_TILE));
        }
        showTile();
        setBar(1);
        refreshStatus();
        showSummary();
    }

    function clearGroup(g) {
        while (g.children.length) disposeObject(g.children.pop());
    }

    function clearScan() {
        if (!scan) return;
        Object.keys(scan.objects).forEach(function (id) {
            var o = scan.objects[id];
            pointsGroup.remove(o);
            o.geometry.dispose();
        });
        if (scan.gridTex) scan.gridTex.dispose();
        scan = null;
        workerQueue.length = 0;
    }

    /* Priority of a node: how big it would look from here. The two top
     * levels always come first, so the whole tile is there within a second. */
    var tmpV = new THREE.Vector3(), tmpS = new THREE.Sphere(), frustum = new THREE.Frustum(), projM = new THREE.Matrix4();

    function nodePriority(n) {
        var p = scan.prio[n.id];
        if (p !== undefined && scan.prioFrame === scan.frameNo) return p;
        var b = n.bounds;
        if (n.key[0] <= 1) p = 1e9 - n.key[0];
        else {
            var cz = (Math.max(b.min[2], scan.file.header.min[2]) + Math.min(b.max[2], scan.file.header.max[2])) / 2;
            tmpV.set((b.min[0] + b.max[0]) / 2 - frame.e, (cz - frame.z) * settings.exag, -((b.min[1] + b.max[1]) / 2 - frame.n));
            var r = b.side * 0.75;
            var d = Math.max(camera.position.distanceTo(tmpV) - r, b.side * 0.3);
            p = b.side / d;
            tmpS.set(tmpV, r);
            if (!frustum.intersectsSphere(tmpS)) p *= 0.04;
        }
        scan.prio[n.id] = p;
        return p;
    }

    function pump() {
        if (!scan || !scan.file || workerFailed) return;
        scan.frameNo++;
        if (scan.frameNo % 15 === 1) {
            scan.prio = {};
            scan.prioFrame = scan.frameNo;
            camera.updateMatrixWorld();
            projM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
            frustum.setFromProjectionMatrix(projM);
        } else scan.prioFrame = scan.frameNo - (scan.frameNo - 1) % 15;
        var budget = BUDGETS[settings.detail];
        var maxIn = Math.max(2, workers.length * 2);
        while (scan.inflight < maxIn) {
            var next = L.pickNext(scan.nodes, scan.state, budget, scan.used + scan.pendingPts, nodePriority);
            if (!next) {
                // Budget full: swap a far leaf for a much wanted node.
                var want = L.pickNext(scan.nodes, scan.state, Infinity, 0, nodePriority);
                if (want && scan.inflight === 0) {
                    var drop = L.pickEvictions(scan.nodes, scan.state,
                        scan.used + want.pointCount - budget, nodePriority(want) / 3, nodePriority);
                    if (drop.length) { drop.forEach(evict); continue; }
                }
                break;
            }
            fetchNode(next);
        }
        if (scan.gridDirty && performance.now() - scan.gridAt > 450) {
            scan.grid.fill();
            scan.grid.encode(scan.gridBytes, scan.gz[0], scan.gz[1]);
            scan.gridTex.needsUpdate = true;
            scan.gridDirty = false;
            scan.gridAt = performance.now();
        }
    }

    function fetchNode(node) {
        var s = scan, my = s.gen;
        s.state.pending[node.id] = true;
        s.inflight++;
        s.pendingPts += node.pointCount;
        s.src.read(node.offset, node.byteSize).then(function (chunk) {
            if (my !== gen || s !== scan) return null;
            return decode(s.file, node, chunk);
        }).then(function (data) {
            if (!data || my !== gen || s !== scan) return;
            delete s.state.pending[node.id];
            s.inflight--;
            s.pendingPts -= node.pointCount;
            addNode(node, data);
        }).catch(function (err) {
            if (my !== gen || s !== scan) return;
            delete s.state.pending[node.id];
            s.inflight--;
            s.pendingPts -= node.pointCount;
            s.errors++;
            if (err && err.status === 401) { failScan(err); return; }
            if (s.errors > 6) failScan(err);
        });
    }

    function addNode(node, d) {
        var s = scan;
        if (!s.intensitySet) {
            // Laser strength is device-specific: scale by the first block's spread.
            var vals = Array.prototype.slice.call(d.intensity).sort(function (a, b) { return a - b; });
            pointMat.uniforms.uIntLo.value = vals[Math.floor(vals.length * 0.03)] || 0;
            pointMat.uniforms.uIntHi.value = vals[Math.floor(vals.length * 0.97)] || 1;
            s.intensitySet = true;
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(d.position, 3));
        g.setAttribute('aCls', new THREE.BufferAttribute(d.classification, 1));
        g.setAttribute('aInt', new THREE.BufferAttribute(d.intensity, 1));
        g.setAttribute('aT', new THREE.BufferAttribute(d.gps, 1));
        g.setAttribute('aPlay', new THREE.BufferAttribute(replay ? playTimes(d.gps) : d.gps, 1));
        var pts = new THREE.Points(g, pointMat);
        pts.frustumCulled = false;
        pointsGroup.add(pts);
        s.objects[node.id] = pts;
        s.gpsById[node.id] = d.gps;
        s.state.loaded[node.id] = true;
        s.used += d.count;
        if (!s.strips || node.key[0] === 0) setStrips([d.gps]);
        if (s.grid.add(d.position, d.classification, d.count)) s.gridDirty = true;
        var total = s.file.header.pointCount, cap = Math.min(total, BUDGETS[settings.detail]);
        setBar(s.used / cap);
        setStatus(s.label + ': ' + fmtM(s.used) + ' of ' + fmtM(total) + ' points shown' +
            (s.used + 1000 < total ? ' (Detail sets the budget)' : '') + '.');
        showSummary();
    }

    function evict(id) {
        var o = scan.objects[id];
        if (!o) return;
        pointsGroup.remove(o);
        o.geometry.dispose();
        delete scan.objects[id];
        delete scan.gpsById[id];
        delete scan.state.loaded[id];
        scan.used -= scan.byId[id].pointCount;
    }

    /* ---------- flight replay ---------- */

    function noStrips() {
        var a = [];
        for (var i = 0; i < MAX_STRIPS; i++) a.push(1e9);
        return a;
    }

    /* Where each pass of the plane starts, for the Flight lines colours. The
     * root block samples the whole tile, so it already holds every pass. */
    function setStrips(lists) {
        var r = L.buildReplay(lists), a = noStrips();
        r.strips.slice(1, MAX_STRIPS + 1).forEach(function (st, i) { a[i] = st.gps; });
        pointMat.uniforms.uStrips.value = a;
        scan.strips = r.strips.length;
        return r;
    }

    function playTimes(gps) {
        var out = new Float32Array(gps.length);
        for (var i = 0; i < gps.length; i++) out[i] = replay.time(gps[i]);
        return out;
    }

    function startReplay() {
        if (!scan || !scan.used) {
            setStatus('Replay needs the scan itself: open the file or stream it first.', true);
            return;
        }
        var lists = Object.keys(scan.gpsById).map(function (id) { return scan.gpsById[id]; });
        replay = setStrips(lists);
        Object.keys(scan.objects).forEach(function (id) {
            var g = scan.objects[id].geometry;
            g.setAttribute('aPlay', new THREE.BufferAttribute(playTimes(scan.gpsById[id]), 1));
        });
        clockT = 0;
        playSpeed = replay.total / (settings.detail === 'low' ? 36 : 48);
        // Freshly scanned points flash for most of a real second.
        pointMat.uniforms.uGlowSpan.value = playSpeed * 0.8;
        playing = true;
        holdEnd = 0;
        pointMat.uniforms.uReplay.value = 1;
        pointMat.uniforms.uClock.value = 0;
        if (settings.show !== 'points') { settings.show = 'points'; App.setControl('show', 'points'); applyShow(); }
    }

    function stopReplay() {
        playing = false;
        if (pointMat) pointMat.uniforms.uReplay.value = 0;
    }

    function replayReadout() {
        var gps = scan.file.info.gpsMin + replay.gpsAt(clockT);
        var when = C.gpsToDate(gps);
        var local;
        try {
            local = when.toLocaleString('sv-SE', { timeZone: 'Europe/Stockholm', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
        } catch (e) { local = when.toISOString().replace('T', ' ').slice(0, 19) + ' UTC'; }
        ctxRef.readout.show('Replaying the flight', [
            ['Time (Sweden)', local],
            ['Flight line', (replay.stripAt(clockT) + 1) + ' of ' + replay.strips.length],
            ['Played', Math.round(clockT / replay.total * 100) + '%']
        ]);
    }

    /* ---------- view ---------- */

    function frameView(radius, snap) {
        var mid = model && settings.show !== 'points' && modelGroup.userData.range
            ? (modelGroup.userData.range[0] + modelGroup.userData.range[1]) / 2 : (U.uZLo.value + U.uZHi.value) / 2;
        var target = new THREE.Vector3(0, mid * settings.exag, 0);
        homeView = { target: target.clone(), radius: radius * 1.9 };
        orbit.tRadius = Math.min(orbit.maxRadius, Math.max(App.fitDistance(camera, radius), radius * 1.6));
        goal = target;
        if (snap) {
            orbit.target.copy(target);
            orbit.radius = orbit.tRadius;
        }
    }

    function applyShow() {
        var pts = settings.show === 'points' && !!scan;
        pointsGroup.visible = pts;
        modelGroup.visible = !pts;
        var onModelFrame = !!model && (!scan || modelGroup.children.length > 0);
        holesGroup.visible = settings.holes && onModelFrame;
        labelGroup.visible = holesGroup.visible;
        App.refreshLegend();
    }

    function setExag(v) {
        var old = settings.exag;
        settings.exag = v;
        world.scale.y = v;
        orbit.target.y *= v / old;
        if (goal) goal.y *= v / old;
        placeLabels();
    }

    function applyCut() {
        var s = settings.strip;
        U.uCut.value = s <= 0.001 ? 1e4 : 32 * Math.pow(1 - s, 1.15) - 0.6;
        if (pointMat) pointMat.uniforms.uCut.value = U.uCut.value;
    }

    function pick(px, py) {
        // March the eye ray down onto the ground (model or scan grid).
        var ndc = new THREE.Vector3(px / window.innerWidth * 2 - 1, -(py / window.innerHeight) * 2 + 1, 0.5);
        ndc.unproject(camera);
        var dir = ndc.sub(camera.position).normalize();
        var p = camera.position.clone(), step = 6, prev = null;
        for (var i = 0; i < 2000; i++) {
            var hy = groundLocal(p.x, -p.z) * settings.exag;
            if (p.y <= hy) {
                if (prev) p.lerp(prev, 0.5);
                p.y = groundLocal(p.x, -p.z) * settings.exag;
                return p;
            }
            prev = p.clone();
            p.addScaledVector(dir, step);
            step = Math.min(40, step * 1.01);
            if (p.distanceTo(camera.position) > FAR) break;
        }
        return null;
    }

    function showSummary() {
        if (playing || !ctxRef) return;
        if (readoutTimer) return;
        readoutTimer = window.setTimeout(function () {
            readoutTimer = 0;
            if (playing || !ctxRef) return;
            var rows = [];
            if (scan && settings.show === 'points') {
                rows.push(['Points shown', fmtM(scan.used)]);
                rows.push(['In the tile', fmtM(scan.file.header.pointCount)]);
                if (scan.strips) rows.push(['Passes of the plane', String(scan.strips)]);
                rows.push(['Scanned', C.gpsToDate(scan.file.info.gpsMin).toISOString().slice(0, 10)]);
                ctxRef.readout.show(scan.label, rows);
            } else if (model) {
                var m = model.meta, r = modelGroup.userData.range || [0, 0];
                rows.push(['Trees found', model.trees.count.toLocaleString('en-US')]);
                rows.push(['Relief', Math.round(r[1] - r[0]) + ' m']);
                rows.push(['Scanned', m.scanned[0].slice(8, 10) + '–' + m.scanned[1].slice(8, 10) + ' Aug ' + m.scanned[0].slice(0, 4)]);
                ctxRef.readout.show('Svegs GK, Byvallen', rows);
            }
        }, 250);
    }

    /* ---------- the data box ---------- */

    function refreshStatus() {
        if (scan) return;
        if (modelState === 'ready') {
            setStatus('Showing the Svegs GK model: ground and ' + model.trees.count.toLocaleString('en-US') +
                ' trees, from the laser scan. Pick a place below and stream its scan to see every point.');
            setBar(1);
        } else if (modelState === 'failed') setStatus(modelError, true);
        else setStatus('Loading the Byvallen model…');
    }

    /* A tile's footprint in degrees: from the catalogue, or from its SWEREF
     * name (north_east in hectometres, 2.5 km square). */
    function tileBbox(t) {
        if (t.bbox) return t.bbox;
        var m = /-(\d+)_(\d+)_25$/.exec(t.id || '');
        if (!m) return null;
        var n0 = +m[1] * 100, e0 = +m[2] * 100;
        var sw = P.toWgs(n0, e0), ne = P.toWgs(n0 + 2500, e0 + 2500);
        return [sw[1], sw[0], ne[1], ne[0]];
    }

    function showTile(text, bad) {
        if (!dom.tile) return;
        if (text === undefined) {
            text = chosen
                ? 'Tile ' + chosen.id + (chosen.date ? ' \u00b7 scanned ' + chosen.date : '') +
                  (chosen.size ? ' \u00b7 ' + Math.round(chosen.size / 1048576) + ' MB' : '') +
                  (chosen === HOME_TILE ? ' \u00b7 Svegs GK' : '')
                : '';
        }
        dom.tile.textContent = text;
        dom.tile.className = 'laser-tile' + (bad ? ' bad' : '');
        dom.stream.disabled = !chosen;
    }

    function pickPlace(lat, lon) {
        var my = ++pickSeq;
        if (placeMap) placeMap.setMarker(lat, lon);
        showTile('Looking for the tile here\u2026');
        P.findTiles(lat, lon).then(function (list) {
            if (my !== pickSeq) return;
            if (!list.length) {
                chosen = null;
                if (placeMap) placeMap.setFootprint(null);
                showTile('No forest scan covers this spot. Lantm\u00e4teriet has scanned most of Sweden, but not every town or open water.', true);
                return;
            }
            chosen = list[0];
            if (/68750_4700_25$/.test(chosen.id)) chosen = HOME_TILE;
            if (placeMap) placeMap.setFootprint(tileBbox(chosen));
            showTile();
            if (list.length > 1) dom.tile.textContent += ' (newest of ' + list.length + ' scans)';
        }, function (err) {
            if (my !== pickSeq) return;
            showTile('Could not reach Lantm\u00e4teriet\u2019s tile catalogue: ' + (err && err.message || err) + '.', true);
        });
    }

    function streamChosen() {
        if (!chosen) { setStatus('Pick a place on the map first.', true); return; }
        var u = dom.user.value.trim(), pw = dom.pass.value;
        if (u && pw) {
            auth = C.basicAuth(u, pw);
            dom.pass.value = '';
        }
        if (!auth) { setStatus('Fill in the username and password of your Geotorget system account first.', true); return; }
        loadSource(C.urlSource(chosen.url, auth), chosen.id);
    }

    function renderDataBox(box) {
        box.innerHTML =
            '<div class="laser-data">' +
            '<div class="laser-status" data-r="status"></div>' +
            '<div class="laser-bar"><span data-r="bar"></span></div>' +
            '<div class="laser-map" data-r="map"></div>' +
            '<div class="laser-tile" data-r="tile"></div>' +
            '<div class="laser-row">' +
            '<button type="button" class="ctl-action" data-r="locate">My location</button>' +
            '<button type="button" class="ctl-action" data-r="home">Svegs GK</button>' +
            '</div>' +
            '<div class="laser-note">Tap the map to find the scan of any place in Sweden. Streaming it needs a Geotorget ' +
            '<b>system account</b> with free access to Laserdata Nedladdning, skog. The login goes only to ' +
            'Lantm\u00e4teriet and is forgotten when you close the page.</div>' +
            '<form data-r="form" autocomplete="on"><div class="laser-pair">' +
            '<input type="text" placeholder="Username" aria-label="Geotorget system account username" autocomplete="username" data-r="user" spellcheck="false" autocapitalize="off">' +
            '<input type="password" placeholder="Password" aria-label="Password" autocomplete="current-password" data-r="pass">' +
            '</div></form>' +
            '<button type="button" class="ctl-action primary" data-r="stream">Stream this tile</button>' +
            '<button type="button" class="ctl-action" data-r="open">Open a laser file (.copc.laz)</button>' +
            '<input type="file" accept=".laz,.copc.laz" data-r="file">' +
            '<div class="laser-note">' + B.ATTRIBUTION + '. Tiles found in Lantm\u00e4teriet\u2019s open catalogue. ' +
            '<a href="' + GEOTORGET + '" target="_blank" rel="noopener">Geotorget</a> is where the account is made. ' +
            'A file dropped on the page opens too.</div>' +
            '</div>';
        dom = {};
        Array.prototype.forEach.call(box.querySelectorAll('[data-r]'), function (el) { dom[el.getAttribute('data-r')] = el; });
        dom.open.addEventListener('click', function () { dom.file.click(); });
        dom.file.addEventListener('change', function () {
            if (dom.file.files && dom.file.files[0]) openFile(dom.file.files[0]);
            dom.file.value = '';
        });
        dom.stream.addEventListener('click', streamChosen);
        dom.form.addEventListener('submit', function (e) { e.preventDefault(); streamChosen(); });
        dom.pass.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); streamChosen(); } });
        dom.home.addEventListener('click', showSveg);
        dom.locate.addEventListener('click', function () {
            if (!navigator.geolocation) { showTile('This browser cannot tell where you are.', true); return; }
            showTile('Asking the browser where you are\u2026');
            navigator.geolocation.getCurrentPosition(function (pos) {
                var la = pos.coords.latitude, lo = pos.coords.longitude;
                if (placeMap) placeMap.setView(la, lo, 12);
                pickPlace(la, lo);
            }, function (err) {
                showTile('No location: ' + (err && err.message || 'permission refused') + '.', true);
            }, { timeout: 15000, maximumAge: 600000 });
        });
        placeMap = new P.TileMap(dom.map, { lat: 62.02, lon: 14.46, zoom: 11, minZoom: 4, maxZoom: 16, onPick: pickPlace });
        window.addEventListener('laser-data-shown', onDataShown);
        if (homeLL) {
            placeMap.setHome(homeLL[0], homeLL[1], 'Svegs GK');
            placeMap.setMarker(homeLL[0], homeLL[1]);
        }
        placeMap.setFootprint(tileBbox(HOME_TILE));
        showTile();
        if (scan) setStatus(scan.label + ': ' + fmtM(scan.used) + ' points shown.');
        else refreshStatus();

        var at = /[?&]at=(-?[\d.]+),(-?[\d.]+)/.exec(location.search);
        if (at) {
            placeMap.setView(+at[1], +at[2], 12);
            pickPlace(+at[1], +at[2]);
        }
    }

    function onDataShown() {
        if (placeMap) placeMap.render();
    }

    function openFile(file) {
        if (!/\.laz$/i.test(file.name)) {
            setStatus(file.name + ' is not a .laz file. Open a COPC tile (.copc.laz).', true);
            return;
        }
        loadSource(C.fileSource(file), file.name.replace(/\.copc\.laz$|\.laz$/i, ''));
    }

    /* ---------- the scene module ---------- */

    App.register({
        id: 'laser',
        label: 'Laser Forest',
        title: 'Laser Forest',
        blurb: 'Sweden’s forests as Lantmäteriet’s aircraft saw them. It opens on Svegs GK at Byvallen, ' +
               'scanned in August 2022: the bare ground under the trees, coloured by how strongly it returned the laser ' +
               '(mown fairways shine), and every tree the canopy gave away. Strip the forest away, or pick any place ' +
               'in Sweden under Data, stream its scan (millions of laser returns) and replay the flight that made it. ' +
               B.ATTRIBUTION + '.',
        hint: 'Drag to turn · right-drag or two fingers to move · scroll or pinch to zoom · double-click to look at a spot · Data to pick a place',
        accent: '#84cc16',
        renderData: renderDataBox,
        legend: function () {
            var mode = settings.colour;
            if (mode === 'height') return [{ swatch: 'chip', color: '#1a3a5c', label: 'Low' }, { swatch: 'chip', color: '#8cb854', label: 'Middle' }, { swatch: 'chip', color: '#f7f0e0', label: 'High · 2 m contours' }];
            if (mode === 'trees') return [{ swatch: 'chip', color: '#2c7bb6', label: 'Low trees' }, { swatch: 'chip', color: '#ffffbf', label: '12 m' }, { swatch: 'chip', color: '#d7191c', label: '25 m and up' }];
            if (mode === 'strength') return [{ swatch: 'chip', color: '#1e1e1e', label: 'Weak return' }, { swatch: 'chip', color: '#f5efe0', label: 'Strong return' }];
            if (mode === 'flight' && settings.show === 'points') return [{ swatch: 'chip', color: '#f25f8a', label: 'Each colour' }, { swatch: 'chip', color: '#5fd0f2', label: 'one pass of the plane' }];
            return [
                { swatch: 'chip', color: '#9dbd54', label: 'Mown grass' },
                { swatch: 'chip', color: '#3d4a26', label: 'Forest floor' },
                { swatch: 'chip', color: '#2b5e34', label: 'Pines' },
                { swatch: 'chip', color: '#7fa847', label: 'Leafy trees' },
                { swatch: 'chip', color: '#23578a', label: 'Water' }
            ];
        },

        controls: function () {
            return [
                {
                    id: 'show', type: 'choice', label: 'Show', value: settings.show,
                    options: [['model', 'Model'], ['points', 'Laser points']],
                    apply: function (v) {
                        if (v === 'points' && !scan) {
                            setStatus('There are no points yet: stream a tile or open a file under Data.', true);
                            App.setControl('show', 'model');
                            App.openPanel('data');
                            return;
                        }
                        if (v === 'model' && scan && !scan.overModel) {
                            setStatus('The model covers Svegs GK only. \u201cSvegs GK\u201d under Data goes back to it.', true);
                            App.setControl('show', 'points');
                            return;
                        }
                        settings.show = v;
                        applyShow();
                        showSummary();
                    }
                },
                {
                    id: 'colour', type: 'choice', label: 'Colour', value: settings.colour,
                    options: [['natural', 'Natural'], ['height', 'Height'], ['trees', 'Tree height'], ['strength', 'Laser strength'], ['flight', 'Flight lines']],
                    apply: function (v) {
                        settings.colour = v;
                        U.uMode.value = MODES.indexOf(v);
                        if (pointMat) pointMat.uniforms.uMode.value = U.uMode.value;
                        App.refreshLegend();
                    }
                },
                {
                    id: 'strip', type: 'slider', label: 'Strip the forest', min: 0, max: 1, step: 0.01, value: settings.strip,
                    format: function (v) { return v <= 0.001 ? 'all trees' : v >= 0.999 ? 'bare ground' : 'above ' + Math.max(0, Math.round(32 * Math.pow(1 - v, 1.15))) + ' m'; },
                    apply: function (v) { stripAnim = null; settings.strip = v; applyCut(); }
                },
                {
                    id: 'bare', type: 'action', label: 'Clear-fell, then regrow',
                    apply: function () { stripAnim = { t: 0, from: settings.strip }; }
                },
                {
                    id: 'exag', type: 'slider', label: 'Height ×', min: 1, max: 5, step: 0.25, value: settings.exag,
                    format: function (v) { return v.toFixed(2).replace(/\.?0+$/, '') + '×'; },
                    apply: setExag
                },
                {
                    id: 'holes', type: 'toggle', label: 'Golf holes', value: settings.holes,
                    apply: function (v) { settings.holes = v; applyShow(); }
                },
                {
                    id: 'edl', type: 'toggle', label: 'Depth shading', value: settings.edl,
                    apply: function (v) { settings.edl = v; }
                },
                {
                    id: 'replay', type: 'action', label: 'Replay the flight (scan only)',
                    apply: startReplay
                },
                {
                    id: 'detail', type: 'choice', label: 'Detail (scan)', value: settings.detail,
                    options: [['low', '1.5 M'], ['mid', '4 M'], ['high', '9 M points']],
                    apply: function (v) {
                        settings.detail = v;
                        pointMat.uniforms.uSize.value = POINT_M[v] * settings.size;
                        // A smaller budget drops the least wanted blocks at once.
                        if (scan && scan.used > BUDGETS[v]) {
                            L.pickEvictions(scan.nodes, scan.state, scan.used - BUDGETS[v], Infinity, nodePriority).forEach(evict);
                        }
                    }
                },
                {
                    id: 'size', type: 'slider', label: 'Point size', min: 0.4, max: 3, step: 0.1, value: settings.size,
                    format: function (v) { return v.toFixed(1) + '\u00d7'; },
                    apply: function (v) { settings.size = v; if (pointMat) pointMat.uniforms.uSize.value = POINT_M[settings.detail] * v; }
                }
            ];
        },

        init: function (ctx) {
            ctxRef = ctx;
            life++;
            gen++;
            scene = new THREE.Scene();
            camera = new THREE.PerspectiveCamera(42, ctx.width / ctx.height, NEAR, FAR);
            world = new THREE.Group();
            world.scale.y = settings.exag;
            scene.add(world);
            modelGroup = new THREE.Group();
            holesGroup = new THREE.Group();
            pointsGroup = new THREE.Group();
            labelGroup = new THREE.Group();
            world.add(modelGroup, holesGroup, pointsGroup);
            scene.add(labelGroup);
            pointsGroup.visible = false;

            pointMat = new THREE.ShaderMaterial({
                vertexShader: POINT_VS, fragmentShader: POINT_FS,
                uniforms: {
                    uGround: { value: null }, uGrid: { value: new THREE.Vector4(0, 0, 1, 1) },
                    uGZ: { value: new THREE.Vector2(0, 1) },
                    uPx: { value: 600 }, uSize: { value: POINT_M[settings.detail] * settings.size },
                    uMode: { value: MODES.indexOf(settings.colour) }, uCut: { value: 1e4 },
                    uIntLo: { value: 0 }, uIntHi: { value: 4000 },
                    uZLo: U.uZLo, uZHi: U.uZHi,
                    uReplay: { value: 0 }, uClock: { value: 0 }, uGlowSpan: { value: 1 },
                    uStrips: { value: noStrips() }
                }
            });
            U.uMode.value = MODES.indexOf(settings.colour);
            applyCut();

            quadScene = new THREE.Scene();
            quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
            edlMat = new THREE.ShaderMaterial({
                vertexShader: EDL_VS, fragmentShader: EDL_FS,
                uniforms: {
                    tColor: { value: null }, tDepth: { value: null },
                    uRes: { value: new THREE.Vector2(ctx.width, ctx.height) },
                    uNear: { value: NEAR }, uFar: { value: FAR },
                    uEdl: { value: 0.45 }, uRadius: { value: 1.4 },
                    uSkyTop: { value: new THREE.Color(0x0b1424) },
                    uSkyLow: { value: new THREE.Color(0x1d2b3f) }
                },
                depthTest: false, depthWrite: false
            });
            quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), edlMat));

            orbit = App.makeOrbit(camera, ctx.canvas, {
                theta: 0.55, phi: 0.98, radius: 1400,
                minRadius: 40, maxRadius: 6000, minPhi: 0.08, maxPhi: 1.5,
                spin: ctx.reducedMotion ? 0 : 0.018
            });
            orbit.target.set(0, 20, 0);

            frame = null;
            model = null;
            modelState = 'loading';
            loadModel();

            var q = /[?&]copc=([^&#]+)/.exec(location.search);
            if (q) {
                var url = decodeURIComponent(q[1]);
                loadSource(C.urlSource(url), url.split('/').pop().replace(/\.copc\.laz$|\.laz$/i, ''));
            }
            return { scene: quadScene, camera: quadCam };
        },

        resize: function (w, h) {
            if (!camera) return;
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            labelScale = 0.045 * Math.min(1, Math.max(0.55, w / h / 1.2));
            labelGroup.children.forEach(function (s) { s.scale.set(labelScale, labelScale, 1); });
            var dpr = ctxRef.renderer && ctxRef.renderer.getPixelRatio ? ctxRef.renderer.getPixelRatio() : 1;
            var bw = Math.max(1, Math.floor(w * dpr)), bh = Math.max(1, Math.floor(h * dpr));
            if (rt) rt.dispose();
            rt = new THREE.WebGLRenderTarget(bw, bh, {
                minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
                format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false
            });
            rt.depthTexture = new THREE.DepthTexture(bw, bh);
            rt.depthTexture.type = THREE.UnsignedIntType;
            edlMat.uniforms.tColor.value = rt.texture;
            edlMat.uniforms.tDepth.value = rt.depthTexture;
            edlMat.uniforms.uRes.value.set(bw, bh);
            edlMat.uniforms.uRadius.value = 1.4 * Math.min(2, dpr);
            pointMat.uniforms.uPx.value = bh / (2 * Math.tan(camera.fov * Math.PI / 360));
        },

        update: function (dt, t) {
            if (!camera) return;
            if (goal) {
                orbit.target.lerp(goal, Math.min(1, dt * 4));
                if (orbit.target.distanceTo(goal) < 0.5) goal = null;
            }
            orbit.update(dt);

            if (stripAnim) {
                // Down to bare ground over 3 s, a beat, then back up over 4 s.
                stripAnim.t += dt;
                var a = stripAnim.t, v;
                if (a < 3) v = stripAnim.from + (1 - stripAnim.from) * (a / 3);
                else if (a < 4.2) v = 1;
                else if (a < 8.2) v = 1 - (a - 4.2) / 4;
                else { v = 0; stripAnim = null; }
                settings.strip = Math.max(0, Math.min(1, v));
                App.setControl('strip', settings.strip);
                applyCut();
            }

            if (playing && replay) {
                clockT += dt * playSpeed;
                pointMat.uniforms.uClock.value = clockT;
                if (clockT >= replay.total) {
                    holdEnd += dt;
                    if (holdEnd > 1.5) { stopReplay(); showSummary(); }
                } else replayReadout();
            }

            pump();

            U.uSun.value.copy(sunWorld).transformDirection(camera.matrixWorldInverse);
            edlMat.uniforms.uEdl.value = settings.edl ? 0.45 : 0;

            var r = ctxRef.renderer;
            if (!r || !r.setRenderTarget || !rt) return;    // headless test renderer
            r.setRenderTarget(rt);
            r.setClearColor(0x000000, 1);
            r.clear(true, true, false);
            r.render(scene, camera);
            r.setRenderTarget(null);
        },

        onPointerDown: function (p) { downX = p.px; downY = p.py; },

        onPointerUp: function (p) {
            if (Math.hypot(p.px - downX, p.py - downY) > 6) { lastUp = 0; return; }
            var now = performance.now();
            if (now - lastUp < 380 && Math.hypot(p.px - upX, p.py - upY) < 24) {
                var hit = pick(p.px, p.py);
                if (hit) {
                    goal = hit;
                    orbit.tRadius = Math.max(orbit.minRadius, Math.min(orbit.tRadius, 420));
                    orbit.hold = 4;
                }
                lastUp = 0;
                return;
            }
            lastUp = now; upX = p.px; upY = p.py;
        },

        onFiles: function (files) {
            for (var i = 0; i < files.length; i++) {
                if (/\.laz$/i.test(files[i].name)) { openFile(files[i]); return; }
            }
            setStatus('Drop a COPC laser tile (.copc.laz).', true);
        },

        dispose: function () {
            life++;
            gen++;
            stopReplay();
            clearScan();
            workers.forEach(function (w) { w.terminate(); });
            workers = []; workerQueue.length = 0; jobs = {}; workerReady = 0; workerFailed = '';
            if (readoutTimer) { window.clearTimeout(readoutTimer); readoutTimer = 0; }
            if (orbit) orbit.dispose();
            if (scene) disposeObject(scene);
            if (pointMat) pointMat.dispose();
            if (rt) rt.dispose();
            ctxRef.readout.hide();
            scene = camera = orbit = world = rt = pointMat = null;
            modelGroup = holesGroup = labelGroup = pointsGroup = null;
            model = null; frame = null; replay = null; stripAnim = null; goal = null;
            if (placeMap) { placeMap.destroy(); placeMap = null; }
            window.removeEventListener('laser-data-shown', onDataShown);
            dom = {};
        }
    });
})();
