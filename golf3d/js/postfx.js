/* Everything that happens to the picture after the course has been drawn.

   The course goes into an offscreen buffer instead of straight to the canvas,
   and one full-screen pass turns that buffer into the image you see: bloom on
   whatever is brighter than the page, shafts of light out of the sun, a filmic
   shoulder so a white rail in full sun rolls off instead of clipping, the
   weather's colour grade, a vignette, and a little grain to stop the sky
   banding. It is the difference between "a 3D scene" and "a photograph of
   one", and none of it touches a single triangle.

   Three things are worth knowing about the arrangement.

   **The renderer's own tone mapping and output encoding are switched off**, and
   this file does both at the end of the composite instead. Otherwise the
   picture would be tone-mapped once on the way into the buffer and graded on a
   value that had already been squashed, and the sky — a raw ShaderMaterial,
   which three.js does not decorate with the tone-mapping chunk — would be the
   one thing in frame that had missed the treatment.

   **Bloom is two blurs, not one.** A single half-resolution blur gives a tight
   halo that reads as a mistake; a second at quarter resolution underneath it
   gives the broad glow that reads as light. Together they cost about a third of
   a frame at half res, which is the whole reason to blur small.

   **It measures itself.** A phone that cannot hold 30fps with the full chain
   loses the light shafts, then the bloom, and keeps the grade — which is the
   part doing most of the work anyway. Nothing to configure and nothing for the
   player to get wrong. */
(function (G3) {
    'use strict';

    /* One vertex shader for every pass. The quad's own coordinates are already
       clip space, so there is no matrix to apply and the camera it is drawn
       with is never consulted. */
    var QUAD_VS =
        'varying vec2 vUv;' +
        'void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

    /* Bright pass. A soft knee rather than a hard cut, so a surface drifting
       past the threshold fades into the glow instead of switching it on.
       Sanitise non-finite texels (e.g. FP16 specular overflow) before the
       blur passes so one bad pixel cannot spread into a black bloom square. */
    var BRIGHT_FS =
        'uniform sampler2D tDiffuse; uniform float threshold; uniform float knee;' +
        'varying vec2 vUv;' +
        'void main(){' +
        '  vec3 c = texture2D(tDiffuse, vUv).rgb;' +
        '  c = vec3(c.r >= 0.0 && c.r < 65000.0 ? c.r : 0.0,' +
        '           c.g >= 0.0 && c.g < 65000.0 ? c.g : 0.0,' +
        '           c.b >= 0.0 && c.b < 65000.0 ? c.b : 0.0);' +
        '  c = min(c, vec3(32.0));' +
        '  float l = max(c.r, max(c.g, c.b));' +
        '  float s = clamp((l - threshold) / max(knee, 1e-4), 0.0, 1.0);' +
        '  gl_FragColor = vec4(c * s * s, 1.0);' +
        '}';

    /* A five-tap gaussian that reaches nine pixels, by landing its taps between
       texels and letting the bilinear filter add the pairs for free. Run once
       across and once down. */
    var BLUR_FS =
        'uniform sampler2D tDiffuse; uniform vec2 dir;' +
        'varying vec2 vUv;' +
        'void main(){' +
        '  vec3 c = texture2D(tDiffuse, vUv).rgb * 0.2270270270;' +
        '  c += (texture2D(tDiffuse, vUv + dir * 1.3846153846).rgb +' +
        '        texture2D(tDiffuse, vUv - dir * 1.3846153846).rgb) * 0.3162162162;' +
        '  c += (texture2D(tDiffuse, vUv + dir * 3.2307692308).rgb +' +
        '        texture2D(tDiffuse, vUv - dir * 3.2307692308).rgb) * 0.0702702703;' +
        '  gl_FragColor = vec4(c, 1.0);' +
        '}';

    /* The club picker's backdrop: the course, blurred, darkened by `dim`, laid
       over the sharp one at `k` — so it fades in with the bag as it opens. */
    var BACK_FS =
        'uniform sampler2D tDiffuse; uniform float dim; uniform float k;' +
        'varying vec2 vUv;' +
        'void main(){ gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb * dim, k); }';

    /* Half-resolution screen-space ambient occlusion (High / Ultra and Auto's
       top rung only). Reads a solid-opaque half-res depth buffer so sky,
       water, grass shells and leaf cards never cast dark halos, reconstructs
       edge-safe view normals from minimum-delta neighbors, and evaluates an
       8-tap golden-angle hemisphere rotated per pixel with interleaved
       gradient noise. */
    var SSAO_FS = [
        'uniform sampler2D tDepth;',
        'uniform vec2 invSize, projScale;',
        'uniform float camNear, camFar, radius, bias, fadeDist;',
        'varying vec2 vUv;',
        'float linZ(float d){',
        '  float ndc = d * 2.0 - 1.0;',
        '  return (2.0 * camNear * camFar) / max(camFar + camNear - ndc * (camFar - camNear), 1e-4);',
        '}',
        'vec3 viewPos(vec2 uv, float z){',
        '  return vec3((uv * 2.0 - 1.0) * projScale * z, -z);',
        '}',
        'void main(){',
        '  float d0 = texture2D(tDepth, vUv).r;',
        '  if (d0 >= 0.9999) { gl_FragColor = vec4(1.0); return; }',
        '  float z0 = linZ(d0);',
        '  if (z0 >= fadeDist) { gl_FragColor = vec4(1.0); return; }',
        '  vec3 p0 = viewPos(vUv, z0);',
        '  vec2 uR = vUv + vec2(invSize.x, 0.0), uL = vUv - vec2(invSize.x, 0.0);',
        '  vec2 uU = vUv + vec2(0.0, invSize.y), uD = vUv - vec2(0.0, invSize.y);',
        '  float zR = linZ(texture2D(tDepth, uR).r), zL = linZ(texture2D(tDepth, uL).r);',
        '  float zU = linZ(texture2D(tDepth, uU).r), zD = linZ(texture2D(tDepth, uD).r);',
        '  vec3 dpx = abs(zR - z0) < abs(zL - z0) ? (viewPos(uR, zR) - p0) : (p0 - viewPos(uL, zL));',
        '  vec3 dpy = abs(zU - z0) < abs(zD - z0) ? (viewPos(uU, zU) - p0) : (p0 - viewPos(uD, zD));',
        '  vec3 cr = cross(dpx, dpy);',
        '  float cl = length(cr);',
        '  if (cl < 1e-6) { gl_FragColor = vec4(1.0); return; }',
        '  vec3 N = cr / cl;',
        '  float ign = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));',
        '  float ang0 = ign * 6.2831853;',
        '  float rad = clamp(radius * (0.45 + 0.022 * z0), 0.24, 1.35);',
        '  float srY = clamp(0.5 * rad / max(z0 * projScale.y, 1e-4), invSize.y * 2.0, 0.065);',
        '  vec2 sr = vec2(srY * (projScale.y / max(projScale.x, 1e-4)), srY);',
        '  float occ = 0.0;',
        '  for (int i = 0; i < 6; i++) {',
        '    float fi = (float(i) + 0.5) / 6.0;',
        '    float a = ang0 + float(i) * 2.3999632;',
        '    vec2 suv = vUv + vec2(cos(a), sin(a)) * (sr * sqrt(fi));',
        '    if (suv.x < 0.001 || suv.x > 0.999 || suv.y < 0.001 || suv.y > 0.999) continue;',
        '    float sd = texture2D(tDepth, suv).r;',
        '    if (sd >= 0.9999) continue;',
        '    float sz = linZ(sd);',
        '    vec3 v = viewPos(suv, sz) - p0;',
        '    float dl = sqrt(dot(v, v) + 1e-5);',
        '    float cA = (dot(v, N) - z0 * bias) / dl;',
        '    float rng = smoothstep(rad * 1.45, rad * 0.22, dl);',
        '    occ += max(cA - 0.14, 0.0) * rng;',
        '  }',
        '  float fade = 1.0 - smoothstep(fadeDist * 0.55, fadeDist, z0);',
        '  float ao = clamp(1.0 - (occ * (2.15 / 6.0)) * fade, 0.26, 1.0);',
        '  gl_FragColor = vec4(ao, ao, ao, 1.0);',
        '}'
    ].join('\n');

    /* Separable 5-tap depth-aware bilateral blur for SSAO: melts per-pixel
       noise into smooth crevice grounding while staying sharp across edges. */
    var SSAO_BLUR_FS = [
        'uniform sampler2D tAO, tDepth;',
        'uniform vec2 dir;',
        'uniform float camNear, camFar;',
        'varying vec2 vUv;',
        'float linZ(float d){',
        '  float ndc = d * 2.0 - 1.0;',
        '  return (2.0 * camNear * camFar) / max(camFar + camNear - ndc * (camFar - camNear), 1e-4);',
        '}',
        'void main(){',
        '  float d0 = texture2D(tDepth, vUv).r;',
        '  if (d0 >= 0.9999) { gl_FragColor = vec4(1.0); return; }',
        '  float z0 = linZ(d0);',
        '  float invEdge = 1.0 / max(z0 * 0.035, 0.06);',
        '  float sum = texture2D(tAO, vUv).r * 0.34;',
        '  float wSum = 0.34;',
        '  for (int i = 1; i <= 2; i++) {',
        '    float fi = i == 1 ? 1.0 : 2.25;',
        '    float gw = i == 1 ? 0.24 : 0.09;',
        '    vec2 off = dir * fi;',
        '    float dp = texture2D(tDepth, vUv + off).r;',
        '    if (dp < 0.9999) {',
        '      float wp = gw * exp(-abs(linZ(dp) - z0) * invEdge);',
        '      sum += texture2D(tAO, vUv + off).r * wp;',
        '      wSum += wp;',
        '    }',
        '    float dm = texture2D(tDepth, vUv - off).r;',
        '    if (dm < 0.9999) {',
        '      float wm = gw * exp(-abs(linZ(dm) - z0) * invEdge);',
        '      sum += texture2D(tAO, vUv - off).r * wm;',
        '      wSum += wm;',
        '    }',
        '  }',
        '  float ao = sum / max(wSum, 1e-4);',
        '  gl_FragColor = vec4(ao, ao, ao, 1.0);',
        '}'
    ].join('\n');

    /* The composite. Everything the eye is told about the weather happens in
       here, which is why the grade is a handful of uniforms rather than a
       handful of materials: a hole can go from noon to a rain squall without
       rebuilding anything. */
    var COMP_FS = [
        'uniform sampler2D tScene, tBloomA, tBloomB, tSSAO;',
        'uniform float bloom, rays, ssao, exposure, curve, toe, contrast, saturation, vignette, grain, aberration, time;',
        'uniform vec2 sunUv;',
        'uniform vec3 tint, lift;',
        'uniform vec4 lens[' + 4 + '];',
        'uniform float lensAspect;',
        'uniform float portalK, portalOpen, portalStyle, portalTime;',
        'uniform vec3 portalIn, portalOut;',
        'uniform float blur, blurMax;',
        'uniform mat4 blurVP;',
        'uniform mat3 blurRot;',
        'uniform vec3 blurEye, blurBall;',
        'uniform vec4 blurLens, blurKeep;',
        'varying vec2 vUv;',

        // Bounded mobile-safe hash (Dave Hoskins): stays well inside fp16
        // range on phone GPUs and never drifts across negative coordinates.
        'float portalHash(vec2 p){',
        '  p = mod(p, 128.0);',
        '  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));',
        '  p3 += dot(p3, p3.yzx + 33.33);',
        '  return fract((p3.x + p3.y) * p3.z);',
        '}',

        // Pure analytic C-infinity cloud/plasma field: rotated harmonic waves
        // with no lattice cells, so square grid artifacts are impossible.
        'float portalCloud(vec2 q, float t){',
        '  float s = 0.0;',
        '  s += sin(q.x * 1.13 + q.y * 0.77 + t * 0.90) * 0.34;',
        '  s += sin(-q.x * 0.89 + q.y * 1.41 - t * 1.17 + 1.3) * 0.28;',
        '  s += sin(q.x * 2.07 - q.y * 1.63 + t * 0.63 + 2.6) * 0.22;',
        '  s += sin(q.x * 1.37 + q.y * 2.51 - t * 1.41 + 4.1) * 0.16;',
        '  return clamp(0.5 + 0.5 * s, 0.0, 1.0);',
        '}',

        // Polar radial star/warp streak layer: integer sector count N keeps
        // the -pi/+pi atan seam exact, width is capped inside each sector so
        // no wedges clip, and head/tail vanish at cell ends so nothing pops.
        // Returns (streakIntensity, colorSeed, leadingTipHighlight).
        'vec3 portalStreaks(float pr, float pa, float t, float N, float speed, float streak, float seed, float widthScale){',
        '  float uAng = (pa + 3.14159265) * (N / 6.28318530);',
        '  float sId = mod(floor(uAng), N);',
        '  float sF = fract(uAng) - 0.5;',
        '  float h1 = portalHash(vec2(sId, seed));',
        '  float h2 = (portalHash(vec2(sId, seed + 17.0)) - 0.5) * 0.44;',
        '  float h3 = portalHash(vec2(sId, seed + 31.0));',
        '  float zc = log(pr + 0.03) * 1.35 - t * speed + h1 * 9.0;',
        '  float rId = floor(zc);',
        '  float rF = fract(zc);',
        '  float rh = portalHash(vec2(sId, mod(rId, 64.0) + seed + 53.0));',
        '  float keep = step(0.30, rh);',
        '  float arcW = 6.28318530 * pr / N;',
        '  float dPerp = abs(sF - h2) * arcW;',
        '  float wLine = max(min(widthScale * (0.0038 + 0.0075 * pr), arcW * 0.13), 1e-4);',
        '  float across = exp(-pow(dPerp / wLine, 2.0));',
        '  float head = smoothstep(1.0, 0.84, rF);',
        '  float tail = smoothstep(max(0.02, 0.84 - streak), 0.84, rF);',
        '  float tip = smoothstep(0.68, 0.86, rF) * head;',
        '  float centerFade = smoothstep(0.025, 0.14, pr);',
        '  float val = keep * across * head * tail * centerFade * (0.55 + 0.65 * rh);',
        '  return vec3(val, h3, keep * across * tip * centerFade);',
        '}',

        // Narkowicz's fit of the ACES curve: lifts the mid-tones a shade and,
        // more to the point, gives the top end somewhere to go.
        'vec3 aces(vec3 x){',
        '  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);',
        '}',

        'void main(){',
        /* Gravitational lensing, round each black hole on the screen
           (render.js `lensList`, v1.129.0) — the half of Cargo Lander's black
           hole a shader on the hole itself cannot do, because it is the
           picture *behind* the hole that bends. A pixel θ from the middle
           looks at what is θ − θE²/θ from it: the light from just behind the
           horizon is bent out into a ring round it, and the ground and sky
           round the edge are dragged in towards it. `z` is the horizon's
           radius in screen heights, `w` is θE² over that squared; the
           deflection is held flat inside the horizon (which is black anyway)
           and faded out by five horizons, so there is no edge to see. */
        '  vec2 uv = vUv;',
        '  for (int i = 0; i < 4; i++) {',
        '    vec4 L = lens[i];',
        '    if (L.w <= 0.0) continue;',
        '    vec2 d = (vUv - L.xy) * vec2(lensAspect, 1.0);',
        '    float r = length(d);',
        '    float reach = L.z * 5.0;',
        '    if (r >= reach || r < 1e-5) continue;',
        // …and never past the middle: a pixel that looked through to the far
        // side would show the hole's surroundings twice, mirrored.
        '    float defl = min(L.w * L.z * L.z / max(r, L.z), r * 0.8);',
        '    float fade = 1.0 - smoothstep(reach * 0.45, reach, r);',
        '    uv -= (d / r) * defl * fade / vec2(lensAspect, 1.0);',
        '  }',
        '  vec2 off = vUv - 0.5;',
        '  float pInside = 0.0;',
        '  vec3 pGlow = vec3(0.0);',
        '  vec3 pVoid = vec3(0.0);',
        '  if (portalK > 0.001) {',
        '    vec2 pp = off * vec2(lensAspect, 1.0) * 2.0;',
        '    float pr = max(length(pp), 1e-4);',
        '    float pa = atan(pp.y, pp.x);',
        '    float maxR = length(vec2(lensAspect, 1.0));',
        '    float lr = log(pr + 0.04);',
        '    vec2 pdir = pp / pr;',
        '    vec2 ptang = vec2(-pdir.y, pdir.x);',
        '    float pt = portalTime;',
        '    float pFade = smoothstep(0.0, 0.12, portalK);',
        '    if (portalStyle < 0.5) {',
        // Style 0: Black Hole Vortex — gravitational lensing, Doppler-beamed
        // photon ring, and a smooth analytic spiral void (constant angular
        // speed so it never winds into Moiré rings even on long holds).
        '      float edgeR = portalOpen < 0.5',
        '        ? mix(0.02, maxR * 1.18, portalK * portalK)',
        '        : (1.0 - portalK) * maxR * 1.20;',
        '      float ringBand = exp(-pow((pr - edgeR) / (0.09 + 0.08 * portalK), 2.0));',
        '      float pull = portalOpen < 0.5',
        '        ? (edgeR * edgeR) / max(pr * pr, edgeR * edgeR * 0.35)',
        '        : ringBand * 0.7;',
        '      uv -= (pdir * pull * 0.20 + ptang * ringBand * 0.16) * portalK / vec2(lensAspect, 1.0);',
        '      uv = clamp(uv, vec2(0.001), vec2(0.999));',
        '      pInside = portalOpen < 0.5',
        '        ? 1.0 - smoothstep(edgeR * 0.88, edgeR * 1.04, pr)',
        '        : smoothstep(edgeR * 0.90, edgeR * 1.06, pr);',
        '      float spA = pa + lr * 2.4 - pt * 1.15;',
        '      vec2 sc = vec2(cos(spA), sin(spA));',
        '      float n = portalCloud(sc * (1.25 + pr * 1.6), pt * 0.45) * 0.65 + portalCloud(sc * (2.6 + pr * 2.8) + 2.1, -pt * 0.6) * 0.35;',
        '      float arms = 0.5 + 0.5 * sin(3.0 * pa + lr * 6.0 - pt * 2.4);',
        '      float dr = pr - edgeR;',
        '      float photon = exp(-pow(dr / (0.022 + 0.030 * portalK), 2.0)) * (1.8 + 0.9 * portalK);',
        '      float discEnv = exp(-pow(max(dr, 0.0) / (0.22 + 0.18 * portalK), 2.0)) * smoothstep(-0.08, 0.02, dr);',
        '      float beam = 1.0 + 0.34 * cos(pa - pt * 0.7 - 0.7);',
        '      vec3 hotCol = mix(vec3(1.25, 0.78, 0.38), portalIn * 1.4 + vec3(0.35), 0.35);',
        '      vec3 coolCol = mix(vec3(0.45, 0.22, 0.95), portalOut * 1.2 + vec3(0.15, 0.08, 0.35), 0.55);',
        '      pGlow = (hotCol * photon + mix(coolCol, hotCol, n) * discEnv * (0.4 + 1.3 * n * arms)) * beam * pFade;',
        '      float arm1 = 0.5 + 0.5 * sin(2.0 * pa + lr * 5.2 - pt * 1.7);',
        '      float arm2 = 0.5 + 0.5 * sin(3.0 * pa + lr * 7.8 - pt * 2.3 + 1.1);',
        '      float neb = portalCloud(sc * (1.1 + pr * 1.35) + vec2(lr * 0.4, -lr * 0.3), pt * 0.35) * 0.55 + (arm1 * 0.6 + arm2 * 0.4) * 0.45;',
        '      float fc = fract(lr * 2.0 + pt * 0.75);',
        '      float feed = smoothstep(0.45, 0.78, fc) * (1.0 - smoothstep(0.78, 1.0, fc));',
        '      float stA = pt * 0.09;',
        '      mat2 stR = mat2(cos(stA), -sin(stA), sin(stA), cos(stA));',
        '      vec2 sq = (stR * pp) * 11.0;',
        '      vec2 sid = floor(sq), sf = fract(sq) - 0.5;',
        '      float sh = portalHash(sid);',
        '      vec2 soff = (vec2(portalHash(sid + 1.7), portalHash(sid + 2.9)) - 0.5) * 0.52;',
        '      float star = step(0.92, sh) * smoothstep(0.12, 0.015, length(sf - soff)) * (0.55 + 0.45 * sin(pt * 3.2 + sh * 40.0));',
        '      float coreDim = smoothstep(0.015, 0.10, pr);',
        '      pVoid = vec3(0.010, 0.008, 0.024) + mix(portalOut, portalIn, neb * 0.78) * (0.12 + 0.28 * neb * neb + 0.18 * feed * (1.0 - smoothstep(0.0, maxR, pr))) * (0.45 + 0.55 * coreDim) + vec3(0.92, 0.96, 1.0) * star * 0.90;',
        '    } else if (portalStyle < 1.5) {',
        // Style 1: Hyperspace Jump (Star Wars) — radial lightspeed stretch,
        // cobalt-and-ice swirling hyperspace cloud tunnel, and three layers
        // of blazing cyan-white starlight streaks rushing past the camera.
        '      float edgeR = portalOpen < 0.5',
        '        ? mix(0.02, maxR * 1.20, portalK * portalK)',
        '        : (1.0 - portalK) * maxR * 1.22;',
        '      float stretch = portalOpen < 0.5 ? portalK * portalK * 0.22 : portalK * 0.12;',
        '      uv -= pdir * pr * stretch / vec2(lensAspect, 1.0);',
        '      uv = clamp(uv, vec2(0.001), vec2(0.999));',
        '      pInside = portalOpen < 0.5',
        '        ? max(1.0 - smoothstep(edgeR * 0.86, edgeR * 1.04, pr), smoothstep(0.68, 0.96, portalK))',
        '        : smoothstep(edgeR * 0.88, edgeR * 1.06, pr);',
        '      float hz = lr * 2.3 - pt * 2.9;',
        '      float t1 = 0.5 + 0.5 * sin(5.0 * pa + hz * 1.6);',
        '      float t2 = 0.5 + 0.5 * sin(8.0 * pa - hz * 2.2 + 1.4);',
        '      float t3 = 0.5 + 0.5 * sin(13.0 * pa + hz * 2.9 - 0.8);',
        '      float cWave = portalCloud(vec2(cos(pa), sin(pa)) * 1.9 + vec2(hz * 0.55, -hz * 0.35), pt * 0.5);',
        '      float tun = (t1 * 0.30 + t2 * 0.26 + t3 * 0.18 + cWave * 0.42);',
        '      float wall = smoothstep(0.04, 0.32, pr);',
        '      vec3 hsBase = vec3(0.006, 0.020, 0.082);',
        '      vec3 hsMid = mix(vec3(0.05, 0.24, 0.78), portalOut * 0.45 + vec3(0.04, 0.20, 0.70), 0.22);',
        '      vec3 hsHot = vec3(0.45, 0.82, 1.22);',
        '      vec3 s1 = portalStreaks(pr, pa, pt, 42.0, 2.3, 0.66, 3.0, 1.15);',
        '      vec3 s2 = portalStreaks(pr, pa, pt, 68.0, 3.2, 0.74, 19.0, 0.85);',
        '      vec3 s3 = portalStreaks(pr, pa, pt, 96.0, 4.1, 0.58, 37.0, 0.65);',
        '      float streakSum = s1.x * 1.05 + s2.x * 0.85 + s3.x * 0.60;',
        '      float tipSum = s1.z + s2.z * 0.8 + s3.z * 0.5;',
        '      vec3 centerGlow = vec3(0.35, 0.70, 1.20) * exp(-pr * 4.5) * 0.55;',
        '      pVoid = hsBase + mix(hsMid, hsHot, smoothstep(0.36, 0.94, tun)) * (0.14 + 0.44 * tun * tun) * wall + centerGlow + vec3(0.65, 0.88, 1.28) * streakSum * 0.98 + vec3(1.25, 1.32, 1.45) * tipSum * 0.80;',
        '      float dr = pr - edgeR;',
        '      float flashRing = exp(-pow(dr / (0.042 + 0.036 * portalK), 2.0)) * (1.30 + 0.55 * portalK);',
        '      float jumpStreaks = streakSum * (1.0 - pInside) * smoothstep(0.08, 0.55, portalK);',
        '      pGlow = (vec3(0.58, 0.88, 1.35) * flashRing + vec3(0.85, 0.96, 1.30) * jumpStreaks * 1.25) * pFade;',
        '    } else if (portalStyle < 2.5) {',
        // Style 2: Warp Speed (Star Trek) — deep midnight starfield, prismatic
        // cyan/gold/violet warp streaks rushing out from the vanishing point,
        // and the signature cyan-white horizontal anamorphic warp flash.
        '      float edgeR = portalOpen < 0.5',
        '        ? mix(0.02, maxR * 1.20, portalK * portalK)',
        '        : (1.0 - portalK) * maxR * 1.22;',
        '      float stretch = portalOpen < 0.5 ? portalK * portalK * 0.16 : portalK * 0.10;',
        '      uv -= pdir * pr * stretch / vec2(lensAspect, 1.0);',
        '      uv = clamp(uv, vec2(0.001), vec2(0.999));',
        '      pInside = portalOpen < 0.5',
        '        ? max(1.0 - smoothstep(edgeR * 0.86, edgeR * 1.04, pr), smoothstep(0.68, 0.96, portalK))',
        '        : smoothstep(edgeR * 0.88, edgeR * 1.06, pr);',
        '      vec3 w1 = portalStreaks(pr, pa, pt, 36.0, 2.2, 0.68, 7.0, 1.25);',
        '      vec3 w2 = portalStreaks(pr, pa, pt, 58.0, 3.1, 0.74, 23.0, 0.90);',
        '      vec3 w3 = portalStreaks(pr, pa, pt, 84.0, 4.0, 0.56, 41.0, 0.65);',
        // Spectral nacelle palette: sapphire-cyan, warp gold, plasma violet.
        '      vec3 c1 = w1.y < 0.48 ? vec3(0.22, 0.84, 1.40) : (w1.y < 0.78 ? vec3(1.32, 0.84, 0.22) : vec3(0.98, 0.30, 1.22));',
        '      vec3 c2 = w2.y < 0.52 ? vec3(0.28, 0.90, 1.42) : (w2.y < 0.80 ? vec3(1.28, 0.76, 0.26) : vec3(0.88, 0.38, 1.28));',
        '      vec3 c3 = w3.y < 0.60 ? vec3(0.50, 0.92, 1.35) : vec3(1.22, 0.88, 0.46);',
        '      vec3 warpRibbons = c1 * w1.x * 1.20 + c2 * w2.x * 0.96 + c3 * w3.x * 0.68 + vec3(1.30, 1.38, 1.50) * (w1.z + w2.z * 0.8 + w3.z * 0.5) * 0.82;',
        '      float subNeb = portalCloud(pp * 1.35 + vec2(pt * 0.12, -pt * 0.08), pt * 0.25);',
        '      float ripple = 0.5 + 0.5 * sin(lr * 5.5 - pt * 4.2);',
        '      float flareX = exp(-abs(pp.y) * 28.0) * exp(-abs(pp.x) * 1.25);',
        '      float flareCore = exp(-pr * 7.0);',
        '      float pulse = 0.78 + 0.22 * sin(pt * 3.4);',
        '      pVoid = vec3(0.002, 0.004, 0.014) + mix(portalOut, portalIn, subNeb) * (0.014 + 0.028 * subNeb * subNeb) + vec3(0.08, 0.30, 0.68) * ripple * smoothstep(0.06, 0.85, pr) * (1.0 - smoothstep(0.45, maxR * 1.1, pr)) * 0.08 + warpRibbons + vec3(0.55, 0.88, 1.38) * (flareX * 0.52 + flareCore * 0.62) * pulse;',
        '      float dr = pr - edgeR;',
        '      float flashRing = exp(-pow(dr / (0.036 + 0.034 * portalK), 2.0)) * (1.45 + 0.5 * portalK);',
        '      float engageFlare = exp(-abs(pp.y) * 20.0) * exp(-abs(pp.x) * 0.85) * sin(clamp(portalK, 0.0, 1.0) * 3.14159265);',
        '      pGlow = (vec3(0.58, 0.90, 1.40) * flashRing + vec3(0.75, 0.94, 1.35) * engageFlare * 1.35 + warpRibbons * (1.0 - pInside) * smoothstep(0.10, 0.60, portalK) * 0.85) * pFade;',
        '    } else {',
        // Style 3: Wormhole Slipstream — swaying 3D perspective tunnel with
        // deep luminous teal/indigo ribs and rushing golden-cyan energy rings.
        '      float edgeR = portalOpen < 0.5',
        '        ? mix(0.02, maxR * 1.18, portalK * portalK)',
        '        : (1.0 - portalK) * maxR * 1.20;',
        '      float ringBand = exp(-pow((pr - edgeR) / (0.08 + 0.07 * portalK), 2.0));',
        '      uv -= (pdir * ringBand * 0.16 + ptang * ringBand * 0.10) * portalK / vec2(lensAspect, 1.0);',
        '      uv = clamp(uv, vec2(0.001), vec2(0.999));',
        '      pInside = portalOpen < 0.5',
        '        ? 1.0 - smoothstep(edgeR * 0.88, edgeR * 1.04, pr)',
        '        : smoothstep(edgeR * 0.90, edgeR * 1.06, pr);',
        '      vec2 wc = vec2(sin(pt * 0.92) * 0.14, cos(pt * 0.71) * 0.11) * smoothstep(0.0, 0.45, portalK);',
        '      vec2 wp = pp - wc;',
        '      float wr = max(length(wp), 1e-4);',
        '      float wa = atan(wp.y, wp.x);',
        '      float tz = 1.05 / (wr + 0.14) - pt * 2.8;',
        '      float ribs = 0.5 + 0.5 * sin(6.0 * wa + tz * 0.65);',
        '      float ribs2 = 0.5 + 0.5 * sin(12.0 * wa - tz * 1.05 + 1.2);',
        '      float rings = 0.5 + 0.5 * sin(tz * 4.4 + sin(3.0 * wa) * 0.45);',
        '      float flow = portalCloud(vec2(cos(wa), sin(wa)) * 1.6 + vec2(tz * 0.28, -tz * 0.21), pt * 0.35);',
        '      float wall = smoothstep(0.03, 0.24, wr);',
        '      float depthShade = smoothstep(0.02, 0.85, wr);',
        '      vec3 whDeep = mix(vec3(0.012, 0.055, 0.12), portalOut * 0.28 + vec3(0.01, 0.04, 0.10), 0.35);',
        '      vec3 whTeal = vec3(0.08, 0.72, 0.84);',
        '      vec3 whGold = mix(vec3(1.18, 0.72, 0.20), portalIn * 0.95 + vec3(0.25, 0.14, 0.04), 0.30);',
        '      float ringBandW = pow(rings, 3.2);',
        '      float ribGlow = pow(ribs, 2.0) * (0.45 + 0.55 * ribs2);',
        '      vec3 sp = portalStreaks(wr, wa, pt, 48.0, 2.6, 0.42, 61.0, 0.75);',
        '      vec3 farLight = mix(whTeal, whGold, 0.42) * exp(-wr * 5.2) * 0.85;',
        '      pVoid = whDeep + mix(whDeep, whTeal, flow * 0.6 + ribGlow * 0.65) * (0.08 + 0.26 * ribGlow) * wall * (0.35 + 0.65 * depthShade) + mix(whTeal, whGold, 0.68) * ringBandW * (0.28 + 0.55 * ribs) * wall + farLight + mix(whTeal, whGold, sp.y) * sp.x * 0.80;',
        '      float dr = pr - edgeR;',
        '      float rim = exp(-pow(dr / (0.028 + 0.030 * portalK), 2.0)) * (1.45 + 0.70 * portalK);',
        '      pGlow = mix(whTeal, whGold, 0.5 + 0.5 * sin(3.0 * pa - pt * 2.2)) * rim * pFade;',
        '    }',
        '  }',
        // A lens is not one lens: the corners split colour a little, and the
        // amount grows with the square of the distance out from the middle.
        // The constant puts a nominal aberration of 1.0 at about two pixels in
        // the corners of a 1080p frame, which is the most you can get away with
        // before it stops reading as a lens and starts reading as a fault.
        // Not on the club bag, which stands in the very corner where it is
        // worst (`blurKeep`, its box on the screen, from `keepSharp`): its face
        // and its name came out with coloured edges.
        '  vec2 kq = max(blurKeep.xy - vUv, vUv - blurKeep.zw);',
        '  float offBag = smoothstep(0.0, 0.05, length(max(kq, vec2(0.0)) * vec2(lensAspect, 1.0)));',
        '  vec2 ab = off * (aberration * 0.0055 * dot(off, off) * offBag);',
        '  vec3 c;',
        '  c.r = texture2D(tScene, uv + ab).r;',
        '  c.g = texture2D(tScene, uv).g;',
        '  c.b = texture2D(tScene, uv - ab).b;',

        /* Motion blur (render.js `motionBlur`): where this pixel's bit of the
           course was a frame ago, assuming it is on the level ground under
           the ball (`blurLens.z`) or, above the horizon, far off. The eye ray
           is built in view space — z of -1, so `t` is a distance along the
           view axis — turned into the world by `blurRot`, put down on that
           plane, and run back through last frame's view-projection. The
           difference is the smear, scaled to a 60fps shutter (`blurLens.w`),
           capped at `blurMax` screen heights, and let go of round the ball,
           which the camera is following and should stay sharp. Eight taps
           centred on the pixel, so the picture does not shift as it blurs. */
        '  if (blur > 0.0005 && portalK < 0.001) {',
        '    vec2 ndc = vUv * 2.0 - 1.0;',
        '    vec3 ray = blurRot * vec3(ndc.x * blurLens.x * blurLens.y, ndc.y * blurLens.x, -1.0);',
        '    float t = 400.0;',
        '    if (ray.y < -1e-4) t = clamp((blurLens.z - blurEye.y) / ray.y, 0.3, 400.0);',
        '    vec4 pc = blurVP * vec4(blurEye + ray * t, 1.0);',
        '    if (pc.w > 1e-3) {',
        '      vec2 mv = (vUv - (pc.xy / pc.w * 0.5 + 0.5)) * blurLens.w;',
        '      float ml = length(mv * vec2(lensAspect, 1.0));',
        '      if (ml > blurMax) mv *= blurMax / ml;',
        '      float keep = smoothstep(blurBall.z, blurBall.z * 2.5, length((vUv - blurBall.xy) * vec2(lensAspect, 1.0)));',
        // …and off the club bag, which rides with the camera.
        '      mv *= blur * keep * offBag;',
        '      if (dot(mv, mv) > 1e-9) {',
        '        vec3 acc = c;',
        '        for (int i = 0; i < 8; i++) {',
        '          acc += texture2D(tScene, uv + mv * ((float(i) + 0.5) / 8.0 - 0.5)).rgb;',
        '        }',
        '        c = acc / 9.0;',
        '      }',
        '    }',
        '  }',

        '  if (ssao > 0.001 && portalK < 0.001) {',
        '    float ao = texture2D(tSSAO, uv).r;',
        '    c *= mix(1.0, ao, ssao);',
        '  }',

        '  if (bloom > 0.0005) {',
        '    vec3 b = texture2D(tBloomA, vUv).rgb * 0.62 + texture2D(tBloomB, vUv).rgb * 0.38;',
        // Mostly not on the bag: its white band glowed over the black of the
        // name and the face and turned them grey.
        '    c += b * bloom * mix(0.15, 1.0, offBag);',
        '  }',

        /* Light shafts. Marching the *blurred* bright pass towards the sun is
           the cheap version of god rays, and at twelve taps of a half-size
           texture it is nearly free — the expensive part, isolating what is
           bright, has already been paid for by the bloom. */
        '  if (rays > 0.0005) {',
        '    vec2 step = (sunUv - vUv) * (0.5 / 12.0);',
        '    vec2 p = vUv;',
        '    float w = 1.0;',
        '    vec3 acc = vec3(0.0);',
        '    for (int i = 0; i < 12; i++) {',
        '      p += step;',
        '      acc += texture2D(tBloomA, p).rgb * w;',
        '      w *= 0.88;',
        '    }',
        '    c += acc * (rays / 12.0);',
        '  }',

        '  if (portalK > 0.001) {',
        '    c = mix(c, pVoid, pInside) + pGlow;',
        '  }',
        /* The depth of the picture: darker shade and richer colour below the
           pivot, sunlit ground and white rails left where they were. The
           palette is handed to the lights paler than it was picked
           (README → "Light"), so without this grass came out as mint. */
        '  c *= exposure;',
        '  if (curve != 1.0) {',
        // Shade is deepened, black is not deepened further: under 0.1 the curve is a straight line.
        '    float cl = max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.1);',
        '    vec3 deep = c * pow(max(c, vec3(0.1)) / 0.62, vec3(curve - 1.0));',
        // Half of it by brightness alone, so a red shirt and a green lawn do not turn to neon.
        '    c = mix(c * pow(cl / 0.62, curve - 1.0), deep, 0.45);',
        '  }',
        '  c = aces(c) * tint + lift;',

        '  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));',
        '  c = mix(vec3(l), c, saturation);',
        /* Contrast about the middle. `toe` 1 (daylight, render.js) bends it
           towards black instead of running straight through it: a straight
           line at 1.05 takes 0.025 off every channel, which in linear light
           is the whole of a shaded tree, and spruces came out as holes in
           the picture (the owner on Parkland 2: "bit too dark?"). */
        '  vec3 bent = min(c, 0.5);',
        '  bent = 0.5 * pow(max(bent, vec3(0.0)) * 2.0 + 1e-5, vec3(contrast)) + (c - min(c, 0.5)) * contrast;',
        '  c = mix((c - 0.5) * contrast + 0.5, bent, toe);',

        // Round rather than elliptical, and biased so that only the last
        // quarter of the way out is doing anything.
        '  float v = smoothstep(0.92, 0.30, length(off));',
        '  c *= mix(1.0, v, vignette);',

        // Grain, keyed off the clock so it crawls; a still frame of grain is
        // dirt on the lens rather than film.
        '  if (grain > 0.0001) {',
        '    float n = fract(sin(dot(vUv + fract(time), vec2(12.9898, 78.233))) * 43758.5453);',
        // Less of it in the dark, where the same step is many times as plain.
        '    c += (n - 0.5) * grain * clamp(l * 6.0 + 0.12, 0.0, 1.0);',
        '  }',

        // Linear to sRGB, which is the step renderer.outputEncoding used to do
        // for us before the picture started going through a buffer.
        '  c = max(c, vec3(0.0));',
        '  gl_FragColor = vec4(pow(c, vec3(0.4545454545)), 1.0);',
        '}'
    ].join('\n');

    /* The last pass on the full chain: edges smoothed in the finished picture
       (FXAA). The four samples a pixel are averaged while the light is still
       brighter than white, and leaf and reed edges are cut-outs, so against
       the sky and the water both still climbed in steps, on a monitor at one
       pixel to the point worst of all (the owner: "Need some Anti
       aliasing?"). Only where a pixel differs plainly from its neighbours;
       everything else is passed on as it was. */
    var EDGE_FS = [
        'uniform sampler2D tDiffuse; uniform vec2 px;',
        'varying vec2 vUv;',
        'float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }',
        'void main(){',
        '  vec3 m = texture2D(tDiffuse, vUv).rgb;',
        '  float M = lum(m);',
        '  float a = lum(texture2D(tDiffuse, vUv + px * vec2(-0.5, -0.5)).rgb);',
        '  float b = lum(texture2D(tDiffuse, vUv + px * vec2(0.5, -0.5)).rgb);',
        '  float c = lum(texture2D(tDiffuse, vUv + px * vec2(-0.5, 0.5)).rgb);',
        '  float d = lum(texture2D(tDiffuse, vUv + px * vec2(0.5, 0.5)).rgb);',
        '  float lo = min(M, min(min(a, b), min(c, d))), hi = max(M, max(max(a, b), max(c, d)));',
        '  gl_FragColor = vec4(m, 1.0);',
        '  if (hi - lo < max(0.045, hi * 0.11)) return;',
        '  vec2 dir = vec2((c + d) - (a + b), (a + c) - (b + d));',
        '  float cut = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((a + b + c + d) * 0.03, 0.008));',
        '  dir = clamp(dir * cut, -6.0, 6.0) * px;',
        '  vec3 near = 0.5 * (texture2D(tDiffuse, vUv - dir / 6.0).rgb + texture2D(tDiffuse, vUv + dir / 6.0).rgb);',
        '  vec3 wide = near * 0.5 + 0.25 * (texture2D(tDiffuse, vUv - dir * 0.5).rgb + texture2D(tDiffuse, vUv + dir * 0.5).rgb);',
        '  float w = lum(wide);',
        '  gl_FragColor.rgb = w < lo || w > hi ? near : wide;',
        '}'
    ].join('\n');

    var FX = {
        ok: false,
        renderer: null,
        w: 2, h: 2,
        tier: 2, want: 2,          // 2 full, 1 bloom only, 0 grade only
        forcedTier: null,          // null = auto, 0/1/2 = pinned by quality preset
        acc: 0, accN: 0,           // rolling frame-time average, for the tiers
        last: 0,                   // …measured on our own clock, see tierFor()
        settle: 2,                 // seconds of grace before judging anything
        blurWant: 0,               // motion blur asked for this frame; see motion()
        hasDepthTex: false,        // depth-texture support for half-res SSAO
        ssaoWant: 0,               // requested SSAO strength from quality tier / Auto rung
        ssaoActive: false,         // true on frames where SSAO ran
        _hidden: []                // scratch list for selective opaque depth pass
    };

    function target(w, h, multisample) {
        var opts = {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            format: THREE.RGBAFormat,
            type: FX.type,
            depthBuffer: !!multisample,
            /* Not for the stencil: for the depth. three.js r128 gives a
               target with depth and no stencil DEPTH_COMPONENT16, and at a
               near plane of 0.1 sixteen bits cannot tell two surfaces apart
               under about half a unit at sixty units out — so from the
               overview a pond in a hollow (courses.pond) came back as its
               bounding box, the water winning against ground a quarter of a
               unit above it. Asking for a stencil is what gets the 24-bit
               depth the canvas itself already had (DEPTH24_STENCIL8). */
            stencilBuffer: !!multisample
        };
        var rt = (multisample && FX.multisample)
            ? new THREE.WebGLMultisampleRenderTarget(w, h, opts)
            : new THREE.WebGLRenderTarget(w, h, opts);
        if (multisample && FX.multisample) rt.samples = 4;
        return rt;
    }

    function material(fs, uniforms) {
        return new THREE.ShaderMaterial({
            uniforms: uniforms,
            vertexShader: QUAD_VS,
            fragmentShader: fs,
            depthTest: false,
            depthWrite: false
        });
    }

    function init(renderer) {
        try {
            FX.renderer = renderer;
            var caps = renderer.capabilities;

            /* Half float when it is going for nothing, because it is what lets
               the sun be brighter than white and therefore lets the bright pass
               find it. On a context without it the buffer clamps at 1.0, the
               threshold below still catches the whitest part of the sky, and
               the bloom is merely gentler. */
            /* WebGL2 can always render into a half-float buffer. WebGL1 needs
               two separate extensions and having only the first is a trap:
               OES_texture_half_float says the format exists, and
               EXT_color_buffer_half_float is the one that says you may draw
               into it. Asking for only the former gets an incomplete
               framebuffer and a black screen on exactly the old hardware this
               is trying to be careful about. */
            FX.type = (caps.isWebGL2 ||
                (renderer.extensions.get('OES_texture_half_float') &&
                 renderer.extensions.get('EXT_color_buffer_half_float')))
                ? THREE.HalfFloatType : THREE.UnsignedByteType;
            /* Rendering into a buffer throws away the canvas's own MSAA, so on
               WebGL2 the scene buffer takes its own. Without it every rail edge
               would come back jagged — a strictly worse picture in exchange for
               a nicer one, which is not a trade. */
            FX.multisample = !!caps.isWebGL2 && !!THREE.WebGLMultisampleRenderTarget;
            FX.hasDepthTex = !!(caps.isWebGL2 || renderer.extensions.get('WEBGL_depth_texture')) && !!THREE.DepthTexture;

            FX.quadGeo = new THREE.PlaneGeometry(2, 2);
            FX.scene = new THREE.Scene();
            FX.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
            FX.quad = new THREE.Mesh(FX.quadGeo, null);
            FX.quad.frustumCulled = false;
            FX.scene.add(FX.quad);

            FX.uBright = {
                tDiffuse: { value: null },
                threshold: { value: 0.74 },
                knee: { value: 0.45 }
            };
            FX.uBlur = { tDiffuse: { value: null }, dir: { value: new THREE.Vector2() } };
            FX.uSSAO = {
                tDepth: { value: null },
                invSize: { value: new THREE.Vector2(1 / 256, 1 / 256) },
                projScale: { value: new THREE.Vector2(1, 1) },
                camNear: { value: 0.1 },
                camFar: { value: 400 },
                radius: { value: 0.75 },
                bias: { value: 0.0035 },
                fadeDist: { value: 78 }
            };
            FX.uSSAOBlur = {
                tAO: { value: null },
                tDepth: { value: null },
                dir: { value: new THREE.Vector2() },
                camNear: { value: 0.1 },
                camFar: { value: 400 }
            };
            FX.uComp = {
                tScene: { value: null }, tBloomA: { value: null }, tBloomB: { value: null }, tSSAO: { value: null },
                bloom: { value: 0.55 }, rays: { value: 0.0 }, ssao: { value: 0.0 },
                exposure: { value: 1.0 }, curve: { value: 1.0 }, toe: { value: 0.0 }, contrast: { value: 1.04 }, saturation: { value: 1.06 },
                vignette: { value: 0.34 }, grain: { value: 0.018 }, aberration: { value: 0.9 },
                time: { value: 0 },
                sunUv: { value: new THREE.Vector2(0.5, 0.9) },
                tint: { value: new THREE.Color(1, 1, 1) },
                lift: { value: new THREE.Color(0, 0, 0) },
                lens: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
                lensAspect: { value: 1 },
                portalK: { value: 0 },
                portalOpen: { value: 0 },
                portalStyle: { value: 0 },
                portalTime: { value: 0 },
                portalIn: { value: new THREE.Color(0xf0a868) },
                portalOut: { value: new THREE.Color(0x1b2a55) },
                blur: { value: 0 }, blurMax: { value: 0.045 },
                blurVP: { value: new THREE.Matrix4() },
                blurRot: { value: new THREE.Matrix3() },
                blurEye: { value: new THREE.Vector3() },
                blurBall: { value: new THREE.Vector3(-9, -9, 0.07) },
                blurLens: { value: new THREE.Vector4(0.5, 1, 0, 1) },
                blurKeep: { value: new THREE.Vector4(-9, -9, -9, -9) }
            };

            FX.mBright = material(BRIGHT_FS, FX.uBright);
            FX.mBlur = material(BLUR_FS, FX.uBlur);
            FX.mSSAO = material(SSAO_FS, FX.uSSAO);
            FX.mSSAOBlur = material(SSAO_BLUR_FS, FX.uSSAOBlur);
            FX.mDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking, side: THREE.FrontSide });
            FX.mDepth.colorWrite = false;
            FX.mComp = material(COMP_FS, FX.uComp);
            FX.uEdge = { tDiffuse: { value: null }, px: { value: new THREE.Vector2() } };
            FX.mEdge = material(EDGE_FS, FX.uEdge);
            FX.uBack = { tDiffuse: { value: null }, dim: { value: 0.5 }, k: { value: 0 } };
            FX.mBack = material(BACK_FS, FX.uBack);
            FX.mBack.transparent = true;

            resize(renderer.domElement.width || 2, renderer.domElement.height || 2);

            // We now own both of these, at the far end of the chain.
            renderer.toneMapping = THREE.NoToneMapping;
            if (THREE.LinearEncoding !== undefined) renderer.outputEncoding = THREE.LinearEncoding;

            FX.ok = true;
        } catch (e) {
            FX.ok = false;
        }
        return FX.ok;
    }

    function dispose(rt) { if (rt) rt.dispose(); }

    function resize(w, h) {
        if (!FX.renderer) return;
        w = Math.max(2, Math.floor(w));
        h = Math.max(2, Math.floor(h));
        if (w === FX.w && h === FX.h && FX.rt) return;
        FX.w = w; FX.h = h;

        dispose(FX.rt); dispose(FX.a1); dispose(FX.a2); dispose(FX.b1); dispose(FX.b2);
        if (FX.dRt && FX.dRt.depthTexture) FX.dRt.depthTexture.dispose();
        dispose(FX.dRt); dispose(FX.s1); dispose(FX.s2);
        dispose(FX.e1);
        FX.dRt = FX.s1 = FX.s2 = FX.e1 = null;
        FX.rt = target(w, h, true);
        var hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1);
        var qw = Math.max(2, w >> 2), qh = Math.max(2, h >> 2);
        FX.a1 = target(hw, hh);
        FX.a2 = target(hw, hh);
        FX.b1 = target(qw, qh);
        FX.b2 = target(qw, qh);
    }

    /* A tablet's chip draws in small tiles and copies each one out when the
       pass ends: here four samples a pixel of colour and of depth, more than
       a hundred megabytes a frame on an iPad, none of it read again once the
       samples are averaged. Saying so (invalidateFramebuffer) lets the chip
       skip the copying. */
    function drop(gl, what) {
        if (gl.invalidateFramebuffer) gl.invalidateFramebuffer(gl.DRAW_FRAMEBUFFER, [what]);
    }

    // `more`: another pass draws over this one, so its samples are kept.
    function renderToRT(scene, camera, more) {
        var rt = FX.rt, r = FX.renderer;
        // Bind while depthBuffer/stencilBuffer are still true so first-use
        // setupRenderTarget allocates the 24-bit MSAA DEPTH24_STENCIL8 buffer.
        // Then clear both flags around render() so r128's
        // updateMultisampleRenderTarget blits COLOR_BUFFER_BIT only: resolving
        // MSAA D24S8 falls back to a CPU staging copy in ANGLE D3D11
        // (Blit11::CopyDepthStencil) even though postfx never reads depth.
        r.setRenderTarget(rt);
        if (!rt.isWebGLMultisampleRenderTarget) {
            r.render(scene, camera);
            return;
        }
        var gl = r.getContext(), hadDepth = rt.depthBuffer, hadStencil = rt.stencilBuffer;
        rt.stencilBuffer = false;
        /* r128 asks for this flag at one moment in a frame, when everything
           is drawn and the samples are about to be averaged, which is when
           the depth has to be let go of; there is no other way in there. */
        Object.defineProperty(rt, 'depthBuffer', {
            configurable: true, enumerable: true,
            get: function () { drop(gl, gl.DEPTH_STENCIL_ATTACHMENT); return false; }
        });
        try {
            r.render(scene, camera);
            if (!more) drop(gl, gl.COLOR_ATTACHMENT0);
        } finally {
            Object.defineProperty(rt, 'depthBuffer', { configurable: true, enumerable: true, writable: true, value: hadDepth });
            rt.stencilBuffer = hadStencil;
        }
    }

    function draw(mat, to) {
        FX.quad.material = mat;
        if (to && to === FX.rt) {
            renderToRT(FX.scene, FX.camera, true);
            return;
        }
        FX.renderer.setRenderTarget(to || null);
        FX.renderer.render(FX.scene, FX.camera);
    }

    function blur(from, tmp, to, radius) {
        var w = to.width, h = to.height;
        FX.uBlur.tDiffuse.value = from.texture;
        FX.uBlur.dir.value.set(radius / w, 0);
        draw(FX.mBlur, tmp);
        FX.uBlur.tDiffuse.value = tmp.texture;
        FX.uBlur.dir.value.set(0, radius / h);
        draw(FX.mBlur, to);
    }

    /* The grade, as the weather sees it: a multiply, an add, and the handful of
       scalars that decide how much of the chain is switched on. Anything left
       out of the patch keeps the value it had. */
    function setGrade(g) {
        if (!FX.ok || !g) return;
        var u = FX.uComp, k;
        var scalars = ['bloom', 'rays', 'exposure', 'contrast', 'saturation',
            'vignette', 'grain', 'aberration'];
        for (k = 0; k < scalars.length; k++) {
            if (g[scalars[k]] !== undefined) u[scalars[k]].value = g[scalars[k]];
        }
        u.curve.value = g.curve || 1;
        u.toe.value = g.toe || 0;
        if (g.tint) u.tint.value.setRGB(g.tint[0], g.tint[1], g.tint[2]);
        if (g.lift) u.lift.value.setRGB(g.lift[0], g.lift[1], g.lift[2]);
        if (g.threshold !== undefined) FX.uBright.threshold.value = g.threshold;
        FX.want = g.chain === undefined ? FX.want : g.chain;
        if (FX.forcedTier !== null) FX.tier = Math.min(FX.want, FX.forcedTier);
        FX.base = {
            bloom: u.bloom.value, rays: u.rays.value,
            aberration: u.aberration.value, grain: u.grain.value
        };
    }

    function ensureSSAO() {
        if (FX.dRt && FX.s1 && FX.s2) return true;
        if (!FX.hasDepthTex || !FX.renderer) return false;
        var hw = Math.max(2, FX.w >> 1), hh = Math.max(2, FX.h >> 1);
        var dt = new THREE.DepthTexture(hw, hh);
        dt.format = THREE.DepthFormat;
        dt.type = FX.renderer.capabilities.isWebGL2 ? THREE.UnsignedIntType : THREE.UnsignedShortType;
        dt.minFilter = THREE.NearestFilter;
        dt.magFilter = THREE.NearestFilter;
        FX.dRt = new THREE.WebGLRenderTarget(hw, hh, {
            minFilter: THREE.NearestFilter,
            magFilter: THREE.NearestFilter,
            format: THREE.RGBAFormat,
            type: THREE.UnsignedByteType,
            depthBuffer: true,
            stencilBuffer: false,
            depthTexture: dt
        });
        var aoOpts = {
            minFilter: THREE.LinearFilter,
            magFilter: THREE.LinearFilter,
            format: THREE.RGBAFormat,
            type: THREE.UnsignedByteType,
            depthBuffer: false,
            stencilBuffer: false
        };
        FX.s1 = new THREE.WebGLRenderTarget(hw, hh, aoOpts);
        FX.s2 = new THREE.WebGLRenderTarget(hw, hh, aoOpts);
        return true;
    }

    function skipForDepth(o) {
        if (o.isPoints || o.isLine || o.isSprite) return true;
        if (o.userData && o.userData.noSSAO) return true;
        if (!o.isMesh) return false;
        var m = o.material;
        if (!m) return true;
        if (Array.isArray(m)) {
            for (var i = 0; i < m.length; i++) {
                var mi = m[i];
                if (!mi || mi.transparent || mi.depthWrite === false || mi.alphaTest > 0 || mi.isShaderMaterial || mi.wireframe) return true;
            }
            return false;
        }
        return !!(m.transparent || m.depthWrite === false || m.alphaTest > 0 || m.isShaderMaterial || m.wireframe);
    }

    function runSSAO(scene, camera) {
        if (!camera || !camera.isPerspectiveCamera || !ensureSSAO()) return false;
        var r = FX.renderer, hidden = FX._hidden;
        hidden.length = 0;
        scene.traverseVisible(function (o) {
            if (skipForDepth(o)) {
                o.visible = false;
                hidden.push(o);
            }
        });
        var prevOverride = scene.overrideMaterial;
        var prevBg = scene.background;
        var prevShadow = r.shadowMap.autoUpdate;
        var prevClear = r.autoClear;
        var prevMask = camera.layers.mask;
        try {
            scene.overrideMaterial = FX.mDepth;
            scene.background = null;
            r.shadowMap.autoUpdate = false;
            r.autoClear = true;
            camera.layers.set(0);
            r.setRenderTarget(FX.dRt);
            r.clear(false, true, false);
            r.render(scene, camera);
        } finally {
            scene.overrideMaterial = prevOverride;
            scene.background = prevBg;
            r.shadowMap.autoUpdate = prevShadow;
            r.autoClear = prevClear;
            camera.layers.mask = prevMask;
            for (var i = 0; i < hidden.length; i++) hidden[i].visible = true;
            hidden.length = 0;
        }

        var hw = FX.s1.width, hh = FX.s1.height;
        var tanH = Math.tan(THREE.MathUtils.degToRad((camera.fov || 50) * 0.5));
        var asp = camera.aspect || (hw / Math.max(1, hh));
        var dt = FX.dRt.depthTexture;
        FX.uSSAO.tDepth.value = dt;
        FX.uSSAO.invSize.value.set(1 / hw, 1 / hh);
        FX.uSSAO.projScale.value.set(tanH * asp, tanH);
        FX.uSSAO.camNear.value = camera.near || 0.1;
        FX.uSSAO.camFar.value = camera.far || 400;
        draw(FX.mSSAO, FX.s1);

        FX.uSSAOBlur.tDepth.value = dt;
        FX.uSSAOBlur.camNear.value = camera.near || 0.1;
        FX.uSSAOBlur.camFar.value = camera.far || 400;
        FX.uSSAOBlur.tAO.value = FX.s1.texture;
        FX.uSSAOBlur.dir.value.set(1 / hw, 0);
        draw(FX.mSSAOBlur, FX.s2);
        FX.uSSAOBlur.tAO.value = FX.s2.texture;
        FX.uSSAOBlur.dir.value.set(0, 1 / hh);
        draw(FX.mSSAOBlur, FX.s1);
        return true;
    }

    function setSSAO(strength) {
        FX.ssaoWant = Math.max(0, Math.min(1, +strength || 0));
    }

    function setQuality(q) {
        var T = G3.CONFIG && G3.CONFIG.QUALITY_TIERS && G3.CONFIG.QUALITY_TIERS[q];
        FX.forcedTier = T && T.fxTier !== undefined ? T.fxTier : null;
        FX.ssaoWant = T && T.ssao ? +T.ssao : 0;
        FX.acc = 0; FX.accN = 0; FX.settle = 1.5;
        if (FX.forcedTier !== null) FX.tier = Math.min(FX.want, FX.forcedTier);
        else FX.tier = FX.want;
    }

    /* Frame time decides how much of the chain the machine gets to keep.

       It reads its own clock rather than the dt it is handed. The game loop
       caps that at 50ms so that a dropped frame can never change a shot, which
       is exactly right for the simulation and exactly wrong here: a machine
       running at four frames a second would report 50ms frames, and the tier
       that is costing it the other 200 would never be turned down.

       Two seconds of grace first. The first frames of a hole include compiling
       every shader it uses, and demoting a phone over those would punish it
       for something it does once. */
    function tierFor() {
        if (FX.forcedTier !== null) {
            FX.tier = Math.min(FX.want, FX.forcedTier);
            return FX.tier;
        }
        var now = (window.performance && performance.now) ? performance.now() : Date.now();
        var raw = FX.last ? (now - FX.last) / 1000 : 0.016;
        FX.last = now;
        // A tab that was in the background or a one-frame shader compile is not a steady frame time.
        if (raw > 0.25) return FX.tier;
        var dt = Math.max(0.001, raw);

        if (FX.settle > 0) { FX.settle -= dt; return FX.tier; }
        FX.acc += dt; FX.accN++;
        // Seventy frames, or two seconds of them, whichever comes first. A
        // machine slow enough to matter is also slow enough that waiting for a
        // frame count would leave it struggling for half a minute before
        // anything happened about it.
        if (FX.accN < 70 && FX.acc < 2) return FX.tier;
        var mean = FX.acc / FX.accN;
        FX.acc = 0; FX.accN = 0;
        if (mean > 1 / 32 && FX.tier > 0) FX.tier--;
        else if (mean < 1 / 55 && FX.tier < FX.want) FX.tier++;
        return FX.tier;
    }

    /* `sun` is where the light shafts converge and how much of the sun is
       actually on the screen — see sunOnScreen() in render.js. Rays fade out
       with it rather than switching off, or a slow pan past the sun would pop.
       Passing nothing means no rays this frame.

       `front` is the club picker, when it is open: { k, dim, layer }. The
       course is drawn alone (layer 0), blurred at quarter size, laid back over
       itself darkened by `dim` at strength `k`, and then the bag's own layer is
       drawn sharp on top — lit by its own lights alone, since a light is only
       counted on a layer the camera is looking at. That is what makes the row
       read the same under every sky. */
    function render(scene, camera, sun, dt, front, noSSAO) {
        if (!FX.ok) return false;
        var u = FX.uComp;
        var tier = tierFor();
        var base = FX.base || { bloom: u.bloom.value, rays: u.rays.value, aberration: u.aberration.value, grain: u.grain.value };
        var vis = sun ? sun.vis : 0;

        if (sun) u.sunUv.value.copy(sun.uv);
        var stepDt = dt || 0.016;
        u.time.value = (u.time.value + stepDt) % 1000;
        if (u.portalK.value > 0.001) u.portalTime.value = (u.portalTime.value + stepDt) % 628.3185;
        u.lensAspect.value = FX.w / Math.max(1, FX.h);

        // Inside the portal while the next world builds: skip the 3D scene &
        // bloom passes and draw the live warp interior directly.
        if (u.portalK.value >= 0.999 && u.portalOpen.value < 0.5) {
            u.bloom.value = 0;
            u.rays.value = 0;
            u.ssao.value = 0;
            u.aberration.value = 0;
            u.grain.value = tier >= 1 ? base.grain : 0;
            FX.ssaoActive = false;
            draw(FX.mComp, null);
            return true;
        }

        if (front && front.k > 0.002) {
            backdrop(scene, camera, front);
        } else {
            FX.renderer.setRenderTarget(FX.rt);
            FX.renderer.clear();
            renderToRT(scene, camera);
        }

        var wantSSAO = (!noSSAO && FX.hasDepthTex && tier >= 2 && FX.ssaoWant > 0.001 &&
            !(front && front.k > 0.002) && u.portalK.value < 0.001) ? FX.ssaoWant : 0;
        FX.ssaoActive = wantSSAO > 0.001 && runSSAO(scene, camera);
        if (!FX.ssaoActive) wantSSAO = 0;

        var wantBloom = tier >= 1 ? base.bloom : 0;
        var wantRays = tier >= 2 ? base.rays * vis : 0;

        if (wantBloom > 0.0005 || wantRays > 0.0005) {
            FX.uBright.tDiffuse.value = FX.rt.texture;
            draw(FX.mBright, FX.a1);
            blur(FX.a1, FX.a2, FX.a1, 1.0);
            if (tier >= 2) {
                FX.uBlur.tDiffuse.value = FX.a1.texture;
                FX.uBlur.dir.value.set(1.0 / FX.b1.width, 0);
                draw(FX.mBlur, FX.b1);
                blur(FX.b1, FX.b2, FX.b1, 2.0);
            }
        }

        u.tScene.value = FX.rt.texture;
        u.tBloomA.value = FX.a1.texture;
        u.tBloomB.value = (tier >= 2 ? FX.b1 : FX.a1).texture;
        u.tSSAO.value = FX.ssaoActive ? FX.s1.texture : FX.a1.texture;
        u.bloom.value = wantBloom;
        u.rays.value = wantRays;
        u.ssao.value = wantSSAO;
        u.aberration.value = tier >= 2 ? base.aberration : 0;
        u.grain.value = tier >= 1 ? base.grain : 0;
        // Eight more reads of the full-size scene a pixel: not on the tier a
        // struggling phone has been put down to.
        u.blur.value = tier >= 1 ? FX.blurWant : 0;
        if (tier >= 2) {
            if (!FX.e1) {
                FX.e1 = new THREE.WebGLRenderTarget(FX.w, FX.h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
                    format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false });
            }
            draw(FX.mComp, FX.e1);
            FX.uEdge.tDiffuse.value = FX.e1.texture;
            FX.uEdge.px.value.set(1 / FX.w, 1 / FX.h);
            draw(FX.mEdge, null);
        } else draw(FX.mComp, null);
        return true;
    }

    /* Motion blur for this frame, from render.js `motionBlur`: { k, vp, rot,
       eye, tanH, aspect, ground, scale, max, ball: [u, v], sharp },
       or nothing for none. */
    function motion(m) {
        if (!FX.ok) return;
        var u = FX.uComp;
        if (!m || !(m.k > 0)) { FX.blurWant = 0; return; }
        FX.blurWant = m.k;
        u.blurVP.value.copy(m.vp);
        u.blurRot.value.copy(m.rot);
        u.blurEye.value.copy(m.eye);
        u.blurLens.value.set(m.tanH, m.aspect, m.ground, m.scale);
        u.blurMax.value = m.max;
        u.blurBall.value.set(m.ball[0], m.ball[1], m.sharp);
    }

    /* A box the lens leaves alone (no blur, no colour split, little bloom), as bag.js
       `screenBox` gives it (fractions from the top left), or nothing. */
    function keepSharp(box) {
        if (!FX.ok) return;
        var v = FX.uComp.blurKeep.value;
        if (box) v.set(box.left, 1 - box.bottom, box.right, 1 - box.top);
        else v.set(-9, -9, -9, -9);
    }

    function backdrop(scene, camera, front) {
        var r = FX.renderer, mask = camera.layers.mask, auto = r.autoClear;
        camera.layers.set(0);
        // Lit by the course's own lights alone (render.js `passLights`).
        if (front.lights) front.lights('course');
        r.setRenderTarget(FX.rt);
        r.clear();
        renderToRT(scene, camera, true);
        // Half size, then quarter, blurred wide at each: a soft gaussian of
        // the whole course for the price of six small passes.
        FX.uBlur.tDiffuse.value = FX.rt.texture;
        FX.uBlur.dir.value.set(1.5 / FX.a1.width, 0);
        draw(FX.mBlur, FX.a2);
        FX.uBlur.tDiffuse.value = FX.a2.texture;
        FX.uBlur.dir.value.set(0, 1.5 / FX.a1.height);
        draw(FX.mBlur, FX.a1);
        FX.uBlur.tDiffuse.value = FX.a1.texture;
        FX.uBlur.dir.value.set(1 / FX.b1.width, 0);
        draw(FX.mBlur, FX.b1);
        blur(FX.b1, FX.b2, FX.b1, 2.0);
        blur(FX.b1, FX.b2, FX.b1, 3.0);
        // Over the sharp course, without clearing it, then the bag on top
        // with the depth cleared, so nothing on the course can cut into it.
        r.autoClear = false;
        FX.uBack.tDiffuse.value = FX.b1.texture;
        FX.uBack.dim.value = front.dim;
        FX.uBack.k.value = Math.min(1, front.k);
        draw(FX.mBack, FX.rt);
        r.setRenderTarget(FX.rt);
        r.clearDepth();
        camera.layers.set(front.layer);
        /* …and the bag by the bag's alone. The sun is still counted in this
           pass (its strength is nought), so its shadow map would be drawn
           again here, of a layer nothing casts a shadow on: the one the
           course pass drew is left as it is. */
        var shadows = r.shadowMap.autoUpdate;
        if (front.lights) { front.lights('bag'); r.shadowMap.autoUpdate = false; }
        renderToRT(scene, camera);
        if (front.lights) { r.shadowMap.autoUpdate = shadows; front.lights(null); }
        camera.layers.mask = mask;
        r.autoClear = auto;
    }

    /* The black holes on the screen this frame (render.js `lensList`): up to
       four of { x, y, r, k } — a centre in uv, a horizon radius in screen
       heights, and a strength. Anything not handed in this frame is off. */
    function lens(list) {
        if (!FX.ok) return;
        var L = FX.uComp.lens.value, i, e;
        for (i = 0; i < L.length; i++) {
            e = list && list[i];
            if (e) L[i].set(e.x, e.y, e.r, e.k);
            else L[i].set(0, 0, 0, 0);
        }
        FX.uComp.lensAspect.value = FX.w / Math.max(1, FX.h);
    }

    /* Full-screen between-hole portal transition:
       { k, open, style, reset, inCol, outCol }.
       k = 0 is normal play; k = 1 is deep inside the warp/portal interior.
       style: 0 = Black Hole Vortex, 1 = Hyperspace (Star Wars),
              2 = Warp Speed (Star Trek), 3 = Wormhole Slipstream. */
    var PORTAL_STYLES = 4;
    function setPortal(p) {
        if (!FX.ok) return;
        var u = FX.uComp;
        if (!p) { u.portalK.value = 0; u.portalOpen.value = 0; u.portalTime.value = 0; return; }
        if (p.reset) u.portalTime.value = 0;
        if (p.style !== undefined) u.portalStyle.value = ((p.style % PORTAL_STYLES) + PORTAL_STYLES) % PORTAL_STYLES;
        if (p.k !== undefined) u.portalK.value = Math.max(0, Math.min(1, p.k));
        if (p.open !== undefined) u.portalOpen.value = p.open ? 1 : 0;
        if (p.inCol !== undefined) u.portalIn.value.setHex(p.inCol);
        if (p.outCol !== undefined) u.portalOut.value.setHex(p.outCol);
    }

    /* Compile all post-processing passes without drawing, so render.js can
       submit them in the same parallel warm-up batch as the hole's scene. */
    function compile(disposeFirst) {
        if (!FX.ok || !FX.renderer || !FX.renderer.compile || !FX.quad) return;
        var mats = [FX.mBright, FX.mBlur, FX.mSSAO, FX.mSSAOBlur, FX.mDepth, FX.mComp, FX.mEdge, FX.mBack];
        var prev = FX.quad.material;
        for (var i = 0; i < mats.length; i++) {
            if (!mats[i]) continue;
            if (disposeFirst) mats[i].dispose();
            FX.quad.material = mats[i];
            FX.renderer.compile(FX.scene, FX.camera);
        }
        FX.quad.material = prev;
        // Also warm the USE_INSTANCING depth variant so instanced meshes
        // appearing mid-hole (e.g. celebrations, LOD trees) never compile at runtime.
        if (FX.mDepth && THREE.InstancedMesh) {
            if (!FX.depthInst) {
                FX.depthInst = new THREE.InstancedMesh(FX.quadGeo, FX.mDepth, 1);
                FX.depthInst.frustumCulled = false;
                FX.depthInstScene = new THREE.Scene();
                FX.depthInstScene.add(FX.depthInst);
            }
            FX.renderer.compile(FX.depthInstScene, FX.camera);
        }
    }

    G3.postfx = {
        init: init,
        resize: resize,
        render: render,
        compile: compile,
        setGrade: setGrade,
        setQuality: setQuality,
        setSSAO: setSSAO,
        lens: lens,
        setPortal: setPortal,
        PORTAL_STYLES: PORTAL_STYLES,
        keepSharp: keepSharp,
        motion: motion,
        get ok() { return FX.ok; },
        get tier() { return FX.tier; },
        state: FX
    };

})(window.G3);
