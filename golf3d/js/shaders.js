/* The GLSL the game writes itself, as source.

   Everything else in this game is lit by three.js. The sky and the water are
   not: they are raw ShaderMaterials, which is why this is the only file that
   has to convert its own colours (see `lin()` in render.js) and the only one
   where a change means reading GLSL rather than setting a property.

   The turf at the bottom is a third thing again — not a shader but four
   fragments of one, spliced into three.js's own Lambert. It is here because
   what it is made of is GLSL, and this is the file you open when that is the
   answer.

   They live here, apart from the geometry, for the same reason the themes do:
   editing a cloud is a different job from placing a mesh, and neither should
   require scrolling through the other. render.js builds the materials that
   use them. */
(function (G3) {
    'use strict';

    /* ── the sky ────────────────────────────────────────────────────────

       The sky was a two-stop gradient, which is fine until you look up. It is
       now the one genuinely expensive shader in the game, and it earns it: the
       whole of the weather that you can see without looking down is in here.

       Clouds have depth (v1.592.0). A layer of them is marched through and lit
       by the sun, which is far too dear to do every frame, so it is done once,
       a strip at a time, into a picture of the whole sky (CLOUD_FS here,
       render-sky.js for when). What the dome does per frame is look that
       picture up, colour it for the weather and lay the sun's halo on it,
       which is less work than the flat noise it used to draw. */

    /* Drawn after everything solid and at the far end of the depth, so the
       clouds are only worked out where there is sky to see (render.js,
       DRAW_LATE). */
    var SKY_VS =
        'varying vec3 vDir;' +
        'void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);' +
        ' gl_Position.z = gl_Position.w * 0.999999; }';

    /* Value noise for anything drawn big: the turf's patches, the ground
       beyond the course, the clouds.

       Two neighbouring cells share an edge, and the noise only runs smoothly
       across it if both work out the same number for the corners they share.
       The usual one-line hash (`fract(p * 127.31)`, a dot, another `fract`)
       blows a rounding error in the seventh digit up into the first, and a
       phone's compiler is free to fold the `i + 1` of one cell differently
       from the `i` of the next. On the owner's phone it did: Sveg 2's lichen
       stopped dead on a straight line at x = 66.67, a cell edge of the widest
       patches, where this box drew it soft (v1.437.1). So every number here
       is a whole one, well under 2^24, which a float holds exactly however
       the sums are ordered. The half added before the divide keeps the floor
       off the boundary. It repeats every 151 cells. The four corners are one
       vec4, so it costs about what four of the old hashes did. */
    var LATTICE = [
        'float latticeNoise(vec2 p){',
        '  vec2 i = floor(p), f = p - i;',
        '  f = f * f * (3.0 - 2.0 * f);',
        '  i -= 151.0 * floor((i + 0.5) / 151.0);',
        '  vec2 x = vec2(i.x, i.x + 1.0);',
        '  x *= 18.0 * x + 70.0;',
        '  x -= 151.0 * floor((x + 0.5) / 151.0);',
        '  vec4 h = x.xyxy + vec4(i.y, i.y, i.y + 1.0, i.y + 1.0);',
        '  h *= 11.0 * h + 2.0;',
        '  h -= 151.0 * floor((h + 0.5) / 151.0);',
        '  vec2 e = mix(h.xz, h.yw, f.x);',
        '  return mix(e.x, e.y, f.y) / 150.0;',
        '}'
    ].join('\n');

    var SKY_FS = [
        'uniform vec3 top, bottom, fogColour, sunColour, cloudTop, cloudBase, sunDir;',
        'uniform float sunI, sharp, hazeTop, starI, cloudK, cloudMix, dusk, vivid;',
        'uniform vec2 byA, byB;',
        'uniform sampler2D cloudA, cloudB;',
        'varying vec3 vDir;',

        'float hash21(vec2 p){',
        '  p = fract(p * vec2(123.34, 456.21));',
        '  p += dot(p, p + 45.32);',
        '  return fract(p.x * p.y);',
        '}',
        LATTICE,
        'float vnoise(vec2 p){ return latticeNoise(p); }',
        /* The baked sky moves with the wind by asking what the sheet had
           over there: up to the cloud's own height, along by the drift, and
           back to a direction. `m`: sunlight, skylight, thin high cloud and
           how much of the sky it hides, all but the third already weighted
           by the last. */
        'vec4 cloudsAt(sampler2D map, vec3 d, float far, vec2 by){',
        '  vec3 p = normalize(vec3(d.x * far + by.x, max(d.y, 1e-3) * far, d.z * far + by.y));',
        '  return texture2D(map, vec2(fract(atan(p.z, p.x) / 6.2831853), sqrt(p.y)));',
        '}',

        /* Stars, for the course that is played after dark. A hash grid on the
           sphere's own angles: one cell in twenty holds a star, and each one
           twinkles on a period of its own. It costs two hashes and it is the
           difference between a night sky and a dark ceiling. */
        'float stars(vec3 d){',
        '  vec2 uv = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * 46.0;',
        '  vec2 gi = floor(uv), gf = fract(uv) - 0.5;',
        '  float r = hash21(gi);',
        '  if (r < 0.95) return 0.0;',
        '  float mag = hash21(gi + 3.7);',
        '  return smoothstep(0.34, 0.02, length(gf)) * (0.25 + 0.75 * mag);',
        '}',


        'void main(){',
        '  vec3 d = normalize(vDir);',
        '  float h = d.y;',
        '  vec3 sky = mix(bottom, top, smoothstep(-0.08, 0.46 - 0.20 * vivid, h));',
        '  vec3 air0 = fogColour;',
        /* An evening is not one colour. Gold lies along the horizon under the
           sun, rose opposite it, and overhead it is still blue. On a drawn
           course (`vivid`) the blue comes lower and the belt is stronger:
           looking along a fairway you see only the lowest twenty degrees. */
        '  if (dusk > 0.001) {',
        '    float to = 0.5 + 0.5 * dot(normalize(d.xz + vec2(1e-4)), normalize(sunDir.xz + vec2(1e-4)));',
        '    vec3 belt = mix(vec3(0.62, 0.38, 0.42), vec3(0.95, 0.50, 0.20), smoothstep(0.1, 0.9, to));',
        '    belt = mix(belt, mix(vec3(0.74, 0.32, 0.34), vec3(1.0, 0.47, 0.14), smoothstep(0.1, 0.9, to)), vivid);',
        '    sky = mix(sky * (1.0 - 0.16 * vivid), belt, dusk * exp(-max(h, 0.0) * (5.5 + 3.0 * vivid)));',
        '    air0 = mix(fogColour, belt, dusk * 0.8);',
        '  }',
        '  if (starI > 0.001) sky += vec3(0.85, 0.90, 1.0) * stars(d) * starI * smoothstep(0.0, 0.28, h);',

        '  float sd = max(dot(d, sunDir), 0.0);',
        // A disc a couple of degrees across — bigger than the real one, which
        // is what every photograph of a sun looks like anyway — plus two
        // widths of halo so the air round it reads as air.
        '  float disc = smoothstep(0.9986, 0.9997, sd) * 3.2;',
        '  float glow = pow(sd, 22.0) * 0.42 + pow(sd, 4.0) * 0.11;',
        '  sky += sunColour * (disc * sharp + glow * (0.3 + 0.7 * sharp)) * sunI;',

        '  if (h > 0.0 && cloudK > 0.001) {',
        /* Where the ray meets the sheet of cloud, which bends down with the
           earth as a real one does (CLOUD_FS → reach). */
        '    float far = sqrt(h * h * 13924.0 + 237.0) - h * 118.0;',
        '    vec4 m = cloudsAt(cloudA, d, far, byA);',
        '    if (cloudMix > 0.001) m = mix(m, cloudsAt(cloudB, d, far, byB), cloudMix);',
        // The map is coarser than the screen: a little fray on the edges hides it.
        '    float fray = 1.0 + (vnoise((d.xz * far + byA) * 46.0) - 0.5) * (1.0 - m.a) * 1.1 * smoothstep(7.0, 2.0, far);',
        '    m.xyw = min(m.xyw * fray, vec3(1.0));',
        '    float air = smoothstep(0.015, hazeTop * 0.40 + 0.06, h) * cloudK;',
        '    sky = mix(sky, cloudTop, m.b * 0.55 * air);',
        // The sun comes through where it is thin: a silver edge in front of it.
        '    vec3 sunlit = cloudTop + cloudTop * sunColour * (pow(sd, 8.0) * 0.9 + pow(sd, 3.0) * 0.25) * (1.0 - 0.6 * m.a) * sunI;',
        '    vec3 cc = cloudBase * (0.95 * m.g) + sunlit * m.r;',
        // Far off, the air in front takes them towards the sky's own colour.
        '    cc = mix(mix(bottom, air0, dusk) * m.a, cc, clamp(h * 7.0 + 0.15, 0.0, 1.0));',
        '    sky = mix(sky, sky * (1.0 - m.a) + cc, air);',
        '  }',

        /* Meet the fog at the horizon, so the ground plane and the sky end in
           the same colour and the join is a haze rather than a seam — kept
           tight to the horizon so tee-level cameras still see blue sky and
           clouds directly above the treeline. */
        '  float haze = smoothstep(hazeTop * 0.65, -0.03, h);',
        '  sky = mix(sky, air0, haze);',
        // Haze towards the sun is lit by it, most of all in the evening.
        '  sky += sunColour * (haze * sharp * sunI * (1.0 - smoothstep(0.25, 0.75, sunDir.y)) * (pow(sd, 5.0) * 0.20 + pow(sd, 40.0) * 0.25));',

        '  gl_FragColor = vec4(sky, 1.0);',
        '}'
    ].join('\n');

    /* ── the clouds, once ───────────────────────────────────────────────

       One layer of cloud a unit up and `thick` deep, over an earth of RE of
       those units, marched 56 steps with five more towards the sun wherever
       there is cloud. The map holds the upper half of the sky: round it
       across, and the square root of the height up it, so the band over the
       treeline that a golfer looks at gets most of the rows. It keeps light
       and not colour (r: sun, g: sky, b: thin high cloud, a: cover), so the
       weather can tint it and one map does for any time a hole is drawn.
       Noise in whole numbers only, for the reason given at LATTICE. */
    var CLOUD_FS = [
        'uniform vec3 sunDir; uniform float cover, thick, cirrus; uniform vec2 drift;',
        'uniform vec4 part; varying vec2 vUv;',
        'const float RE = 118.0;',
        'float lat3(vec3 p){',
        '  vec3 i = floor(p), f = p - i; f = f*f*f*(f*(f*6.0-15.0)+10.0);',
        '  i -= 151.0*floor((i+0.5)/151.0);',
        '  vec2 x = vec2(i.x, i.x+1.0); x *= 18.0*x+70.0; x -= 151.0*floor((x+0.5)/151.0);',
        '  vec4 h = x.xyxy + vec4(i.y,i.y,i.y+1.0,i.y+1.0); h *= 11.0*h+2.0; h -= 151.0*floor((h+0.5)/151.0);',
        '  vec4 a = h + i.z, b = a + 1.0;',
        '  a *= 34.0*a+1.0; a -= 151.0*floor((a+0.5)/151.0);',
        '  b *= 34.0*b+1.0; b -= 151.0*floor((b+0.5)/151.0);',
        '  vec4 c = mix(a,b,f.z); vec2 e = mix(c.xz,c.yw,f.x); return mix(e.x,e.y,f.y)/150.0;',
        '}',
        LATTICE,
        'float billow(float n){ return abs(2.0*n-1.0); }',
        'float reach(float h, float y){ return sqrt(h*h*RE*RE + 2.0*RE*y + y*y) - h*RE; }',
        // where it is cloud at all: 0 at the edge, up to 1 in the middle of a big one
        'const mat2 M1 = mat2(0.80,0.60,-0.60,0.80); const mat2 M2 = mat2(0.28,0.96,-0.96,0.28); const mat2 M3 = mat2(-0.60,0.80,-0.80,-0.60);',
        'float bed(vec2 q){',
        '  q *= 0.72;',
        '  vec2 k = q + (vec2(latticeNoise(M2*q*1.9), latticeNoise(M1*q*1.9+17.0))-0.5)*0.35;',
        '  float n = latticeNoise(M1*k*1.75)*0.42 + latticeNoise(M2*k*3.7+7.3)*0.27 + latticeNoise(M3*q*0.55+31.7)*0.36 + latticeNoise(M1*k*7.9+3.0)*0.12;',
        '  n = (n-0.585)*1.55+0.5;',
        '  return n - (0.84 - cover*0.60 - 0.22*smoothstep(0.55,0.95,cover));',
        '}',
        'float dens(vec3 p, float lod){',
        '  float y = (p.y-1.0)/thick;',
        '  if (y<0.0||y>1.0) return 0.0;',
        '  float d = bed(p.xz);',
        '  if (d <= 0.0) return 0.0;',
        '  float deck = smoothstep(0.6,0.95,cover);',
        // A closed deck has a rolling underside, or it is one flat grey.
        '  float roll = deck*(latticeNoise(M2*p.xz*1.3+5.0)*0.45+latticeNoise(M1*p.xz*3.1)*0.3);',
        '  if (y < roll) return 0.0;',
        '  float q = min(d*2.3, 1.0) - y*0.75 - y*y*0.25 + 0.06;',
        '  if (q <= -0.05) return 0.0;',
        '  vec3 s = vec3(M1*p.xz, p.y*1.1), u = vec3(M2*p.xz, p.y*1.1+4.0), w = vec3(M3*p.xz, p.y*1.1+9.0);',
        '  float e = (1.0-billow(lat3(s.xzy*5.2)))*0.46;',
        '  if (lod>0.2) e += (1.0-billow(lat3(u.xzy*11.3)))*0.31*min(1.0,lod*3.0-0.6);',
        '  if (lod>0.4) e += (1.0-billow(lat3(w.xzy*24.0)))*0.23*min(1.0,lod*3.0-1.2);',
        '  q -= e*mix(0.45,0.75,y)*(1.0-0.45*deck);',
        '  return clamp(q*6.0,0.0,1.0)*smoothstep(0.0,0.10,y-roll);',
        '}',
        'void main(){',
        '  vec2 uv = part.xy + vUv*part.zw;',
        '  float az = uv.x*6.2831853, h = uv.y*uv.y, c = sqrt(max(0.0,1.0-h*h));',
        '  vec3 d = vec3(cos(az)*c, h, sin(az)*c);',
        '  float t0 = reach(h,1.0), t1 = reach(h,1.0+thick);',
        '  t1 = min(t1, t0+4.0);',
        '  float lod = clamp(6.0/(t0+0.6),0.0,1.0);',
        '  float T = 1.0, sun = 0.0, amb = 0.0;',
        '  const int N = 56;',
        '  float dt = (t1-t0)/float(N);',
        '  float j = fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(0.06711056,0.00583715))));',
        '  float t = t0 + dt*(0.3+0.4*j);',
        '  float ext = 15.0;',
        '  for(int i=0;i<N;i++){',
        '    float yy = 1.0 + (t-t0)/(t1-t0)*thick*min(1.0,(t1-t0)/max(1e-3,reach(h,1.0+thick)-t0));',
        '    vec3 p = vec3(d.x*t+drift.x, yy, d.z*t+drift.y);',
        '    float a = dens(p,lod);',
        '    if (a>0.003){',
        '      float od = 0.0, s = 0.035;',
        '      vec3 q = p;',
        '      for(int k=0;k<5;k++){ q += sunDir*s; od += dens(q,lod*0.6)*s; s *= 1.7; }',
        '      od *= ext;',
        '      float y01 = (yy-1.0)/thick;',
        '      float e = 0.62*exp(-od)+0.26*exp(-od*0.32)+0.12*exp(-od*0.09);',
        '      float g = mix(0.50+0.50*y01, 0.35+1.4*y01, smoothstep(0.6,0.95,cover));',
        '      float step = exp(-a*dt*ext);',
        '      sun += T*(1.0-step)*e; amb += T*(1.0-step)*g;',
        '      T *= step;',
        '      if (T<0.015){T=0.0;break;}',
        '    }',
        '    t += dt;',
        '  }',
        // high thin cloud, over the rest
        '  vec2 cq = d.xz*reach(h,2.6)*0.36+drift*0.4+13.0;',
        /* Combed one way by the wind up there: long fibres with a slow bend, in
           patches that thin out at both ends. Pushed about by a noise as strong
           as they are wide they folded over, and the sky was marbled paper. */
        '  vec2 w = vec2(latticeNoise(cq*0.45),latticeNoise(cq*0.45+5.2))-0.5;',
        '  vec2 r = vec2(cq.x*0.86+cq.y*0.5, cq.y*0.86-cq.x*0.5)+w*vec2(0.6,0.75);',
        '  r.y += (latticeNoise(r*vec2(1.6,2.2)+11.0)-0.5)*0.10;',
        '  float fib = latticeNoise(r*vec2(0.55,3.4)+3.0)*0.40+latticeNoise(r*vec2(1.1,9.0)+8.0)*0.27+latticeNoise(r*vec2(2.1,23.0)+2.0)*0.20*lod+latticeNoise(r*vec2(4.3,51.0)+6.0)*0.13*lod+0.165*(1.0-lod);',
        '  float ma = latticeNoise(r*vec2(0.62,1.05)+40.0)*0.66+latticeNoise(M3*cq*1.5+20.0)*0.34;',
        '  float body = smoothstep(0.46,0.80,ma);',
        '  float ci = body*smoothstep(0.35,0.74,fib+(body-0.5)*0.25)*0.85*cirrus;',
        '  gl_FragColor = vec4(sun, amb, ci, 1.0-T);',
        '}'
    ].join('\n');

    /* ── water ──────────────────────────────────────────────────────────

       The sea used to be a blue box with a scrolling ripple texture painted on
       it, and from a low camera it read as lino. It is now a shader, and the
       thing that makes it read as water is not the waves — it is the Fresnel
       term: water is nearly a mirror at a grazing angle and nearly transparent
       looking straight down, so the horizon takes the colour of the sky and
       the near edge keeps the colour of the water. Every other trick here is
       secondary to that one.

       The surface itself is four directional waves summed and differentiated
       by hand. Because the derivative is analytic there is no normal map to
       tile, nothing to align to the shore, and the whole thing costs about a
       dozen instructions; because they travel on the wind vector, the sea gets
       rougher when the flag does.

       Rain lands on it. Drops come off a hash grid, but a grid is exactly what
       you must not be able to see: one ring per cell, centred, lands them on a
       lattice and the squall reads as tiled wallpaper. So each cell jitters
       its drop off centre, gates on a hash so most cells are empty, and runs
       on its own phase and speed — then the whole thing is done twice more, at
       scales and bearings that do not divide into each other. What is left is
       rings arriving scattered and out of step, which is what rain does.

       ── two seas, one source ──

       Everything above is the *plain* sea, and it is what a phone gets. Behind
       `#ifdef PRETTY` there is a second one, compiled from the same string by
       flipping a define (render.setWaterQuality), which adds the four things
       that cost real fill rate:

         · **a reflected sky, not a colour.** The plain sea mixes towards one
           flat blue. The pretty one reflects the actual view ray off the
           actual wave normal and evaluates a small stand-in for the sky dome
           at it — gradient, sun, horizon haze — so the sun draws a *streak*
           down the water that breaks up on the chop, which is the single most
           recognisable thing a sea does and the one you cannot fake with a
           constant.
         · **crests.** The trains now accumulate height as well as slope, which
           costs one sin each and buys the top of a wave: foam where it peaks,
           and light coming *through* it towards a camera on the far side.
         · **glitter.** A fine noise-gradient on the normal, faded out with
           distance, so the specular breaks into moving sparks instead of a
           smooth sheen.
         · **an honest alpha.** A pond's surface goes opaque at a grazing angle
           and clear looking down, rather than sitting at one hardcoded 0.86.

       ── the part that is not optional ──

       Both seas are level-of-detailed now. A wave train whose wavelength is
       smaller than the pixel it lands in is not detail, it is noise: it
       crawls, it aliases, and on a sea seen edge-on — where one pixel can span
       tens of metres — the top trains used to turn the middle distance into
       television static. `train()` therefore weighs each wave against the
       world-space size of the pixel it is being drawn into and fades it out
       before it reaches that size. The footprint is divided by the view ray's
       own steepness, because that is where the stretching comes from: looking
       down at water, a pixel is small; looking along it, a pixel is a field.

       That fade is also why the horizon comes out mirror-flat and calm-looking
       rather than boiling: with every train faded, what is left is a plane
       reflecting the sky, which is exactly what distant water is. */

    var WATER_VS = [
        'varying vec3 vWorld;',
        /* Long-game water only (render.js → shoreSheet, addCreek): what the
           sheet knows about the ground it is lying in, baked per vertex.
           `shore` is x: metres to the waterline (negative on the dry side),
           y: how deep the water is there, z/w: distance down and across a
           burn's line; `flow` is the burn's direction downstream. */
        '#ifdef SHORE',
        'attribute vec4 shore;',
        'varying vec4 vShore;',
        '#endif',
        '#ifdef FLOW',
        'attribute vec2 flow;',
        'varying vec2 vFlow;',
        '#endif',
        'void main(){',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorld = wp.xyz;',
        '#ifdef SHORE',
        '  vShore = shore;',
        '#endif',
        '#ifdef FLOW',
        '  vFlow = flow;',
        '#endif',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
    ].join('\n');

    var WATER_FS = [
        'uniform vec3 deep, shallow, skyColour, skyTop, sunColour, fogColour, sunDir;',
        'uniform float time, pace, gloss, rain, fogNear, fogFar, alpha, chop, envMix;',
        'uniform vec2 wind;',
        'uniform samplerCube envMap;',
        // Where the cubemap was baked, and how far off the woods round it stand.
        'uniform vec4 envAt;',
        // The cup's mouth (render.js → openCup): a sea or a pond under a
        // raised green reaches into the shaft of a cup cut deeper than the
        // deck it stands on, and showed as a puddle at the bottom of the hole.
        'uniform vec4 cupHole;',
        /* The waves of the last few splashes (groundfx.js → "the waves").
           ripA: x, z, peak wave number k0, reach²; ripB: slope now, how far
           the short waves have died, water level, how far off it counts. */
        'uniform int ripN;',
        'uniform vec4 ripA[8], ripB[8];',
        'varying vec3 vWorld;',
        '#ifdef SHORE',
        'varying vec4 vShore;',
        '#endif',
        '#ifdef FLOW',
        'varying vec2 vFlow;',
        '#endif',
        // How near a shore each place is (render-ground.js, shoalMap).
        '#ifdef SHOAL',
        'uniform sampler2D shoalMap; uniform vec4 shoalAt;',
        '#endif',

        /* One travelling wave. The slope is what the normal is built from; the
           height is what tells the pretty path where the crests are, and it is
           accumulated alongside because the sin is already paid for by the cos.

           `fp` is the world-space width of the pixel this fragment covers, and
           `k` is the verdict on whether this train survives it: a wave whose
           whole wavelength fits inside one pixel is deleted rather than
           sampled, because sampling it is how you get static. `hsum` follows
           the same weighting so that the height stays normalisable — a crest
           test against a fixed number would drift as the far trains fade. */
        'void train(inout vec2 g, inout float hgt, inout float hsum,',
        '           vec2 dir, float freq, float amp, float speed, vec2 p, float t, float fp){',
        '  float k = clamp(6.2831 / (freq * fp * 8.0), 0.0, 1.0);',
        '  float ph = dot(p, dir) * freq + t * speed;',
        '  g    += dir * (cos(ph) * amp * freq * k);',
        '  hgt  += sin(ph) * amp * k;',
        '  hsum += amp * k;',
        '}',

        /* Two randoms per cell, without a sin in sight: sin-based hashes lose
           their nerve out where the sea's coordinates get big, and the sea is
           the one surface that goes all the way to the horizon. */
        'vec2 hash22(vec2 c){',
        '  vec3 q = fract(c.xyx * vec3(0.1031, 0.1030, 0.0973));',
        '  q += dot(q, q.yzx + 33.33);',
        '  return fract((q.xx + q.yz) * q.zy);',
        '}',

        '#if defined( PRETTY ) || defined( BROOK )',
        'float vnoise2(vec2 p){',
        '  vec2 i = floor(p), f = fract(p);',
        '  f = f * f * (3.0 - 2.0 * f);',
        '  float a = hash22(i).x, b = hash22(i + vec2(1.0, 0.0)).x;',
        '  float c = hash22(i + vec2(0.0, 1.0)).x, d = hash22(i + vec2(1.0, 1.0)).x;',
        '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
        '}',
        '#endif',

        '#ifdef PRETTY',
        /* Value noise + analytic derivative (xy = slope, z = height 0..1).
           Non-periodic across the whole sea, so multi-octave water normals
           never form a repeating waffle grid from overhead or zebra stripes
           from a low beach view. */
        'vec3 vnoise2D(vec2 p){',
        '  vec2 i = floor(p), f = fract(p);',
        '  vec2 u = f * f * (3.0 - 2.0 * f);',
        '  vec2 du = 6.0 * f * (1.0 - f);',
        '  float a = hash22(i).x, b = hash22(i + vec2(1.0, 0.0)).x;',
        '  float c = hash22(i + vec2(0.0, 1.0)).x, d = hash22(i + vec2(1.0, 1.0)).x;',
        '  float h = mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
        '  vec2 dg = du * vec2((b - a) + (a - b - c + d) * u.y,',
        '                      (c - a) + (a - b - c + d) * u.x);',
        '  return vec3(dg, h);',
        '}',

        /* Fallback stand-in for the sky dome when no scene cubemap is active
           (e.g. live World Tour portals). Kept strictly in linear space — it
           never mixes into unconverted sRGB `fogColour`, which previously
           washed grazing pond reflections out to bright milky white. */
        'vec3 skyAt(vec3 r){',
        '  vec3 c = mix(skyColour * 0.85, skyTop, smoothstep(0.0, 0.48, max(r.y, 0.0)));',
        '  float sd = max(dot(r, sunDir), 0.0);',
        '  c += sunColour * (pow(sd, 26.0) * 0.50 + pow(sd, 5.0) * 0.09) * gloss;',
        '  return c;',
        '}',
        '#endif',

        /* One layer of drops: a ring per cell of a grid at `scale`, but pushed
           off the cell centre, most of them switched off, and each on its own
           phase. Only the slope is returned — same currency as wave(). */
        'vec2 drops(vec2 p, float scale, float t, float speed){',
        '  vec2 sp = p * scale;',
        '  vec2 cell = floor(sp);',
        '  vec2 h = hash22(cell);',
        '  vec2 j = hash22(cell + 17.31);',
        '  float on = step(h.y, 0.45);',
        '  vec2 d = fract(sp) - (vec2(0.5) + (j - 0.5) * 0.72);',
        '  float r = length(d) + 1e-4;',
        '  float ph = fract(t * speed * (0.7 + j.y * 0.6) + h.x);',
        '  float ring = sin((r - ph * 0.5) * 40.0) * exp(-r * 7.5) * (1.0 - ph);',
        '  return (d / r) * ring * on;',
        '}',

        'void main(){',
        '  if (cupHole.w > 0.0 && vWorld.y > cupHole.y - cupHole.w * 1.08 && vWorld.y < cupHole.y + 0.6 &&',
        '      length(vWorld.xz - cupHole.xz) < cupHole.w * 0.99) discard;',
        '  vec2 p = vWorld.xz;',
        '  float t = time;',
        '  vec2 w = normalize(wind + vec2(1e-3));',
        '  vec2 wp = vec2(-w.y, w.x);',

        '  vec3 toCam = cameraPosition - vWorld;',
        '  float dist = length(toCam);',
        '  vec3 v = toCam / max(dist, 1e-4);',
        /* How wide, in metres, the pixel under this fragment is. Distance is
           half of it; the other half is that a ray skimming along the surface
           covers far more water per pixel than one looking down at it, which
           is why the far half of a sea seen from a low camera is the part that
           boils. Dividing by the ray's steepness is that whole correction. */
        '  float fp = dist * 0.0022 / max(abs(v.y), 0.05);',

        /* Five directional trains over organically domain-warped coordinates,
           plus multi-octave non-repeating noise swells in PRETTY. Warping `p`
           curves every wave front so it never locks into a diagonal waffle
           from overhead or ruler-straight zebra stripes from the beach. */
        '  float cAmp = chop;',
        '#ifdef SHORE',
        '#ifndef FLOW',
        // Sheltered inland ponds lie like a mirror in light air and roughen up
        // once strong wind builds across the banks.
        '#ifdef CALM',
        // Short ripples on a sheltered pond. Scale the pixel footprint with
        // the coordinates so distant ripples still fade before they alias.
        '  cAmp *= mix(0.12, 0.24, smoothstep(0.45, 1.7, chop));',
        '  cAmp *= mix(0.35, 1.0, smoothstep(0.0, 0.55, vShore.x));',
        '  p *= 2.8;',
        '  fp *= 2.8;',
        '#else',
        '  cAmp *= mix(0.20, 0.90, smoothstep(0.45, 1.7, chop));',
        '#endif',
        '#endif',
        '#endif',
        // Large-scale organic warp so wave crests meander instead of tiling.
        '  vec2 pw = p + vec2(',
        '    sin(p.y * 0.17 + p.x * 0.09 + t * 0.18) * 1.35 + sin(p.y * 0.07 - p.x * 0.13 - t * 0.11) * 1.85,',
        '    cos(p.x * 0.15 - p.y * 0.08 + t * 0.14) * 1.35 + cos(p.x * 0.06 + p.y * 0.11 + t * 0.09) * 1.85',
        '  );',
        // Calm wind-slicks vs rippled patches ("cat's paws") break up vast open water.
        '  float patchK = 1.0;',
        '#ifdef PRETTY',
        '  patchK = 0.58 + 0.72 * vnoise2(p * 0.042 + w * t * 0.035);',
        '#endif',
        '  float aWave = cAmp * patchK;',
        '  vec2 g = vec2(0.0);',
        '  float hgt = 0.0, hsum = 1e-4;',
        '  train(g, hgt, hsum, w, 1.27, 0.014 * aWave, 0.95, pw, t, fp);',
        '  train(g, hgt, hsum, normalize(w + wp * 0.75), 2.11, 0.010 * aWave, 1.32, pw, t, fp);',
        '  train(g, hgt, hsum, normalize(w - wp * 1.35), 3.67, 0.009 * aWave, 1.82, pw, t, fp);',
        '  train(g, hgt, hsum, normalize(-w + wp * 0.45), 6.31, 0.0072 * aWave, 2.35, pw, t, fp);',
        '  train(g, hgt, hsum, normalize(w * 0.35 - wp), 9.87, 0.0046 * aWave, 3.15, pw, t, fp);',
        '#ifdef PRETTY',
        /* Three fine trains for close-up detail, plus three non-repeating
           analytic noise octaves (broad swell, mid ripples, fine chop) on
           mutually rotated frames so water stays 100% organic from both
           high Overview and low shore angles. */
        '  train(g, hgt, hsum, normalize(-w - wp * 0.62), 14.30, 0.0024 * aWave, 3.95, pw, t, fp);',
        '  train(g, hgt, hsum, normalize(w * 1.4 + wp * 0.28), 21.70, 0.0014 * aWave, 4.95, pw, t, fp);',
        '  train(g, hgt, hsum, normalize(wp * 0.9 - w * 0.2), 33.10, 0.0008 * aWave, 6.10, pw, t, fp);',
        '  {',
        '#ifdef CALM',
        // Uneven, wind-brushed streaks break up the treeline. Stretch the
        // crests across the breeze and let the smaller ones travel slower.
        '    vec2 q = vec2(dot(p, w), dot(p, wp));',
        '    vec2 swell = vnoise2D(q * vec2(0.42, 0.24) - vec2(t * 0.26, 0.0)).xy;',
        '    vec2 fine = vnoise2D(q * vec2(1.65, 0.51) + swell * 0.38 - vec2(t * 0.62, 0.0)).xy;',
        '    vec2 slope = swell * (0.052 / (1.0 + fp * 1.3)) + fine * (0.15 / (1.0 + fp * 4.5));',
        '    g += (w * slope.x + wp * slope.y * 0.4) * aWave;',
        '#else',
        '    mat2 r1 = mat2(0.80, -0.60, 0.60, 0.80);',
        '    mat2 r1t = mat2(0.80, 0.60, -0.60, 0.80);',
        '    mat2 r2 = mat2(-0.37, 0.93, -0.93, -0.37);',
        '    mat2 r2t = mat2(-0.37, -0.93, 0.93, -0.37);',
        '    float n1k = clamp(1.0 / (0.28 * fp * 4.5 + 0.6), 0.0, 1.0);',
        '    float n2k = clamp(1.0 / (0.72 * fp * 5.0 + 0.5), 0.0, 1.0);',
        '    float n3k = clamp(1.0 / (1.85 * fp * 6.0 + 0.4), 0.0, 1.0);',
        '    vec3 d1 = vnoise2D(p * 0.26 + w * t * 0.22);',
        '    vec3 d2 = vnoise2D(r1 * p * 0.68 + d1.xy * 0.45 - w * t * 0.34 + vec2(7.3, 2.9));',
        '    vec3 d3 = vnoise2D(r2 * p * 1.75 + (w * 0.6 + wp * 0.8) * t * 0.52 + vec2(19.1, 11.4));',
        '    vec2 ng = d1.xy * (0.056 * n1k)',
        '            + (r1t * d2.xy) * (0.074 * n2k)',
        '            + (r2t * d3.xy) * (0.060 * n3k);',
        '    g += ng * aWave;',
        '    float nh = ((d1.z - 0.5) * 0.036 * n1k + (d2.z - 0.5) * 0.026 * n2k + (d3.z - 0.5) * 0.015 * n3k) * aWave;',
        '    hgt += nh;',
        '    hsum += (0.036 * n1k + 0.026 * n2k + 0.015 * n3k) * max(aWave, 0.05);',
        '#endif',
        '  }',
        '#endif',
        '#ifdef CALM',
        // Rain, glints and the bank are measured in course units.
        '  p = vWorld.xz;',
        '  fp /= 2.8;',
        '#endif',

        /* A burn runs (long game only, FLOW). Two ripple trains whose crests
           lie across the channel and travel down it, measured along the
           burn's own line (vShore.z) rather than along a fixed bearing, so
           they follow it round its bends. A little lateral skew keeps the
           crests from being ruled straight across. Same LOD as the sea's
           trains: phones get this too, it is two cosines. */
        '#ifdef FLOW',
        '  {',
        '    vec2 fd = vFlow, fn = vec2(-fd.y, fd.x);',
        '    float k1 = clamp(6.2831 / (3.3 * fp * 8.0), 0.0, 1.0);',
        '    float k2 = clamp(6.2831 / (5.9 * fp * 8.0), 0.0, 1.0);',
        '    float k3 = clamp(6.2831 / (9.6 * fp * 8.0), 0.0, 1.0);',
        '    float q1 = vShore.z * 3.3 + vShore.w * 0.9 - t * 3.8;',
        '    float q2 = vShore.z * 5.9 - vShore.w * 1.7 - t * 5.4;',
        '    float q3 = vShore.z * 9.6 + vShore.w * 2.4 - t * 7.2;',
        '    g += (fd * 3.3 + fn * 0.9) * cos(q1) * 0.018 * k1;',
        '    g += (fd * 5.9 - fn * 1.7) * cos(q2) * 0.010 * k2;',
        '    g += (fd * 9.6 + fn * 2.4) * cos(q3) * 0.005 * k3;',
        '    hgt += (sin(q1) * 0.018 * k1 + sin(q2) * 0.010 * k2 + sin(q3) * 0.005 * k3);',
        '    hsum += 0.018 * k1 + 0.010 * k2 + 0.005 * k3;',
        '  }',
        '#endif',

        /* A ball went in. Deep water sorts a splash by wavelength: at a
           distance r after a time t the wave there has the number
           k = g t² / 4r², the long ones ahead and the short ones behind. So
           the whole train comes from one sine per splash, and since it only
           tilts the surface, reflections, sun and depth all bend with it.
           Skipped outright when nothing has gone in. */
        '  vec2 rg = vec2(0.0);',
        '  for (int i = 0; i < 8; i++) {',
        '    if (i >= ripN) break;',
        '    vec4 ra = ripA[i], rb = ripB[i];',
        '    vec2 rd = p - ra.xy;',
        '    float r2 = max(dot(rd, rd), 1e-6), kx = ra.w / r2;',
        '    if (kx > 0.04 && kx < 7.0 && abs(vWorld.y - rb.z) < rb.w) {',
        '      float k = ra.z * kx, rr = sqrt(r2), env = kx * exp(1.0 - kx) * smoothstep(0.04, 0.4, kx);',
        '      rg += rd / rr * (sin(k * rr) * rb.x * env * exp(-rb.y * kx * kx) * clamp(6.2831 / (k * fp * 5.0) - 0.4, 0.0, 1.0));',
        '    }',
        '  }',
        '  g += rg;',

        /* Three layers, each on a grid the others are not aligned to: the
           second is turned by about 37 degrees, the third by about 68 the
           other way, so no two lattices ever agree on where a row is. */
        '  if (rain > 0.001) {',
        // Rain falls at its own pace, however slowly the waves roll.
        '    float rt = t / pace;',
        '    mat2 rotA = mat2(0.80, -0.60, 0.60, 0.80);',
        '    mat2 rotB = mat2(0.37, 0.93, -0.93, 0.37);',
        '    g += drops(p, 2.30, rt, 0.75) * 0.42 * rain;',
        '    g += drops(rotA * p + vec2(11.3, 4.7), 1.55, rt + 3.1, 0.55) * 0.46 * rain;',
        '    g += drops(rotB * p - vec2(6.1, 19.4), 3.40, rt + 7.7, 0.95) * 0.30 * rain;',
        '  }',

        '#ifdef PRETTY',
        /* Glitter. Not a wave — a fine, incoherent wobble in the normal, which
           is what turns the specular from a smooth sheen into a field of
           moving sparks. It is a gradient rather than a value (two differences
           of the same noise) because what the specular reads is the tilt, and
           it is faded out with the footprint for the usual reason: unresolved
           glitter is white noise, and white noise on a bright highlight is the
           worst place in the frame to have any. */
        '  float mk = clamp(1.0 - fp * 9.0, 0.0, 1.0);',
        '  if (mk > 0.001) {',
        '    vec2 q = p * 6.0 + w * t * 0.45;',
        '    float c0 = vnoise2(q);',
        '    g += vec2(c0 - vnoise2(q + vec2(0.11, 0.0)),',
        '              c0 - vnoise2(q + vec2(0.0, 0.11))) * 0.85 * mk * aWave;',
        '  }',
        '#endif',

        '  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));',
        '  float ndv = max(dot(n, v), 0.0);',

        // Schlick Fresnel with water's 0.02 at normal incidence.
        '  float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);',
        '  vec3 body = mix(deep * 0.78, shallow * 0.96, clamp(ndv * 1.15, 0.0, 1.0));',
        '#ifdef PRETTY',
        // Subtle large-scale colour variation across open water (cloud/depth dapple).
        '  body *= mix(0.93, 1.06, patchK * 0.75);',
        '#endif',
        '#ifdef SHORE',
        '  {',
        // Beer-Lambert depth absorption: deep centres darken cleanly while the
        // shallow rim stays clear and lets the submerged bank read through.
        '    float dep0 = max(vShore.y, 0.0);',
        '    float depthT = 1.0 - exp(-dep0 * 1.75);',
        '    body = mix(shallow * 0.82, deep * 0.52, depthT);',
        '  }',
        '#endif',

        /* A warm lagoon: white sand a hand under the surface by the beach, then
           turquoise, then the deep. All of it under the ripples and the sky's
           reflection, with the light they focus on the sand moving over it. */
        '#ifdef SHOAL',
        '  float sho = texture2D(shoalMap, (p + g * 0.8 - shoalAt.xy) * shoalAt.zw).r;',
        '#ifdef PRETTY',
        '  sho *= 0.80 + 0.40 * vnoise2(p * 0.22 + 3.0);',
        '#endif',
        '  sho = clamp(sho, 0.0, 1.0);',
        '  vec3 lagoon = mix(vec3(0.012, 0.27, 0.36), vec3(0.06, 0.53, 0.52), smoothstep(0.2, 0.75, sho));',
        '  lagoon = mix(lagoon, vec3(0.42, 0.78, 0.68), smoothstep(0.72, 1.0, sho));',
        '  float lagK = smoothstep(0.02, 0.45, sho);',
        '#ifdef PRETTY',
        '  float cauN = clamp(1.0 - fp * 2.2, 0.0, 1.0) * lagK;',
        '  if (cauN > 0.01) {',
        '    vec2 cq = p * 1.5 + g * 2.0;',
        '    float c1 = 1.0 - abs(vnoise2(cq + vec2(t * 0.31, t * 0.12)) * 2.0 - 1.0);',
        '    float c2 = 1.0 - abs(vnoise2(cq * 1.37 - vec2(t * 0.17, -t * 0.27) + 5.3) * 2.0 - 1.0);',
        '    lagoon *= 1.0 + 0.7 * pow(c1 * c2, 4.0) * cauN * gloss;',
        '  }',
        '#endif',
        '  body = mix(body, lagoon * (0.55 + 0.45 * clamp(gloss, 0.0, 1.0)), lagK);',
        '#endif',

        /* What the surface is reflecting: the hole's own baked environment
           cubemap (real sky dome + clouds + surrounding trees, banks, hills
           and clubhouse — zero per-frame render cost), with a linear sky
           fallback when no cubemap is active. Soft-compressing high-luminance
           horizon reflections keeps bright sky haze from washing a pond out
           to milk while preserving full contrast on reflected trees, hills,
           clubhouse and clouds. */
        '  vec3 r = reflect(-v, n);',
        '  vec3 rs = normalize(vec3(r.x, max(r.y, 0.01), r.z));',
        '#ifdef PRETTY',
        '  vec3 refl = skyAt(rs);',
        '#else',
        '  vec3 refl = mix(skyColour * 0.85, skyTop, smoothstep(0.0, 0.50, max(rs.y, 0.0)));',
        '#endif',
        '  if (envMix > 0.001) {',
        '    vec3 er = rs;',
        '#ifdef SHORE',
        /* The cube was taken over one pond, so a plain lookup hangs the same
           trees at the same bearing wherever the ray leaves the water. The ray
           is followed out to a ring at the woods' distance instead, and looked
           up from the middle: the far bank then lies upside down under itself. */
        '    vec3 eo = vWorld - envAt.xyz;',
        '    float ec = dot(eo, eo) - envAt.w * envAt.w;',
        '    if (ec < 0.0) { float eb = dot(eo, rs); er = eo + rs * (sqrt(eb * eb - ec) - eb); }',
        '#endif',
        '#ifdef CALM',
        // A little out of focus, or single texels glint as the ripples pass.
        '    vec3 envC = textureCube(envMap, er, 0.8).rgb;',
        '#elif defined( SHOAL )',
        // A sea is never still enough for a picture: sharp, the hills came back as dark cut-out patches.
        '    vec3 envC = mix(textureCube(envMap, er, 4.0).rgb, refl, 0.6);',
        '#else',
        '    vec3 envC = textureCube(envMap, er).rgb;',
        '#endif',
        '    envC = envC / (vec3(1.0) + envC * 0.55);',
        '    refl = mix(refl, envC, envMix);',
        '  }',
        '#ifdef SHORE',
        '  refl *= mix(vec3(0.76, 0.84, 0.92), vec3(1.0), smoothstep(0.0, 0.35, rs.y));',
        '#ifdef FLOW',
        '  vec3 col = mix(body, refl, clamp(fres * 0.82, 0.0, 0.72));',
        '#else',
        // More of a mirror than Schlick allows from a golfer's height: the
        // owner asked for it, and still water in a photo shows its far bank.
        '  float mirror = 0.05 + 0.95 * pow(1.0 - ndv, 3.0);',
        '  vec3 col = mix(body, refl, clamp(mirror, 0.0, 0.90));',
        '#endif',
        '#else',
        '  refl *= mix(vec3(0.86, 0.91, 0.96), vec3(1.0), smoothstep(0.0, 0.30, rs.y));',
        '  vec3 col = mix(body, refl, clamp(fres * 0.92, 0.0, 0.88));',
        '#endif',

        '#if defined(PRETTY) && !defined(CALM)',
        /* Light through the top of a wave. A crest is a few centimetres of
           water with the sun behind it, and it glows: that glow is why a sea
           lit from the far side reads as water and not as tinfoil. `hn` is the
           height normalised by the trains that actually survived the LOD, so
           the test means "near the top of whatever wave is left here"; `back`
           is the camera looking into the sun through the wave, with the sun
           pushed slightly below the horizon so the effect survives a high sun.
           It is worth noting this is the one term that goes *up* as the water
           gets rougher, which is also true of the real thing. */
        '  float hn = hgt / hsum;',
        '  float back = pow(max(dot(v, -normalize(vec3(sunDir.x, -sunDir.y * 0.35, sunDir.z))), 0.0), 3.0);',
        '  col += mix(shallow, sunColour, 0.4) * smoothstep(0.10, 0.95, hn) * back * 0.48 * gloss;',
        '#endif',

        // Under an even sky a tilt alone hardly shows, so the splash waves get a
        // little more of water's own light side and dark side.
        '  col *= 1.0 + clamp(dot(rg, v.xz) * 0.8, -0.35, 0.5);',

        // Sun glint. Two exponents: a broad sheen and the hard sparkle on the
        // crests, which is the part that makes it move.
        '  vec3 hv = normalize(sunDir + v);',
        '  float spec = max(dot(n, hv), 0.0);',
        '  col += sunColour * pow(spec, 64.0) * 0.28 * gloss;',
        '  col += sunColour * pow(spec, 360.0) * 1.25 * gloss;',
        '#if defined(PRETTY) && !defined(SHORE)',
        /* The sun's road over a sea. The waves too small to draw are still
           there, each a small mirror at a tilt of its own, so the sun comes
           back from everywhere a wave could be leaning the right way: a wide
           path of sparks towards it, longest when it is low. `lean` is how
           far a wave would have to tilt here. The sparks are cut from noise
           that is stretched as the view stretches it, so they stay sparks. */
        '  vec3 hs = normalize(sunDir + v);',
        '  float lean = dot(hs.xz, hs.xz) / max(hs.y * hs.y, 1e-3);',
        '  float road = exp(-lean / (0.006 + 0.022 * min(chop, 1.4)));',
        '  if (road > 0.004) {',
        '    float cs = max(fp * 2.2, 0.10);',
        '    float lv = floor(log2(cs)), kf = fract(log2(cs));',
        '    vec2 sp1 = (p + g * 0.6) / exp2(lv), sp2 = sp1 * 0.5;',
        '    float gl = mix(vnoise2(sp1 + w * t * 1.7) * vnoise2(sp1 * 1.31 - wp * t * 1.3 + 7.0),',
        '                   vnoise2(sp2 + w * t * 1.7) * vnoise2(sp2 * 1.31 - wp * t * 1.3 + 7.0), kf);',
        '    col += sunColour * (road * (0.10 + 5.0 * smoothstep(0.34, 0.72, gl)) * (0.25 + 0.75 * fres) * gloss * 0.6);',
        '  }',
        '#endif',

        '  float foam = 0.0;',
        '#if defined(PRETTY) && !defined(CALM)',
        /* Foam, on the crests and only once there is a wind worth the name —
           a millpond does not break. The height test alone gives smooth bands
           along the wave, which is a contour line and not foam, so it is cut
           with two octaves of drifting noise; what is left is patches that
           appear on the peaks, tear, and are gone by the trough. It fades with
           the footprint as well: sub-pixel foam is just a haze that lightens
           the whole sea and steals the horizon. */
        '  float fw = smoothstep(0.55, 0.98, hn) * smoothstep(0.6, 1.5, chop);',
        '  float fn = vnoise2(p * 2.6 - w * t * 0.5) * 0.6 + vnoise2(p * 7.0 + w * t * 0.9) * 0.4;',
        '  foam = clamp(fw * smoothstep(0.35, 0.75, fn), 0.0, 1.0) * clamp(1.0 - fp * 2.0, 0.0, 1.0);',
        '  col = mix(col, vec3(0.92, 0.96, 0.98), foam * 0.85);',
        '#endif',

        /* ── where the water meets the bank (long game only, SHORE) ──

           The sheet is told, per vertex, how far it is to the waterline and
           how deep it is (render.js → shoreSheet). Calm inland ponds get a
           clean, translucent shallow edge where the submerged bed shows
           through with sun caustics (no heavy white surf ring unless the wind
           is up); flowing burns (FLOW) keep whitewater lace and flecks
           drifting downstream. */
        '  float shoreA = 1.0, footA = 1.0;',
        '#ifdef SHORE',
        '  {',
        '    float sd = vShore.x, dep = max(vShore.y, 0.0);',
        '    float shal = 1.0 - smoothstep(0.04, 0.85, dep);',
        '#ifdef CRISP',
        '    shal *= 0.3;',
        '#endif',
        '    float seen = 1.0 - clamp(fres, 0.0, 0.88);',
        // Subtle warm-olive tint over a near bed plus wet-bank darkening right
        // at the waterline so pond/stream edges read as genuinely wet ground.
        '    col = mix(col, mix(shallow, vec3(0.18, 0.24, 0.14), 0.35), shal * 0.28 * seen);',
        '    float wetRim = 1.0 - smoothstep(0.0, 0.28, sd);',
        '    col *= 1.0 - wetRim * 0.18 * seen;',
        '    float near = clamp(1.0 - fp * 3.0, 0.0, 1.0);',
        '    float fringe = 1.0 - smoothstep(0.0, 0.24, sd);',
        '#ifdef FLOW',
        '    float sf = fringe * 0.50;',
        '#else',
        '#ifdef CALM',
        '    float windLap = 0.0;',
        '#else',
        '    float windLap = smoothstep(0.65, 1.45, chop);',
        '#endif',
        '    float sf = fringe * 0.16 * windLap;',
        '#endif',
        '#ifdef PRETTY',
        '    float lap = 0.5 + 0.5 * sin(t * 1.15 + vnoise2(p * 0.45) * 6.283);',
        '    float lace = vnoise2(p * 4.2 + vec2(t * 0.17, -t * 0.11)) * 0.6 + vnoise2(p * 10.5 - t * 0.23) * 0.4;',
        '    float band = 1.0 - smoothstep(0.0, 0.14 + 0.28 * lap, sd);',
        '    float ring = 1.0 - smoothstep(0.0, 0.06, abs(sd - (0.36 + 0.32 * lap)));',
        '#ifdef FLOW',
        '    sf = max(fringe * 0.32, band * smoothstep(0.34, 0.64, lace + band * 0.28));',
        '    sf = max(sf, ring * smoothstep(0.5, 0.75, lace) * 0.50 * (1.0 - lap * 0.6));',
        '#else',
        '    sf = max(sf, band * smoothstep(0.45, 0.78, lace + band * 0.20) * 0.35 * windLap);',
        '    sf = max(sf, ring * smoothstep(0.55, 0.80, lace) * 0.22 * windLap * (1.0 - lap * 0.6));',
        '#endif',
        /* Caustics: the light a rippled surface focuses on the bed, as two
           ridged noises drifting against each other. Only where it is
           shallow enough to see the bed, only through the water rather than
           off it, and only in sun. */
        '#ifndef CALM',
        '    if (shal * near > 0.01) {',
        '      vec2 cq = p * 1.9 + g * 2.0;',
        '      float r1 = 1.0 - abs(vnoise2(cq + vec2(t * 0.31, t * 0.12)) * 2.0 - 1.0);',
        '      float r2 = 1.0 - abs(vnoise2(cq * 1.37 - vec2(t * 0.17, -t * 0.27) + 5.3) * 2.0 - 1.0);',
        '      float cau = pow(r1 * r2, 5.0);',
        '      col += sunColour * cau * shal * seen * near * gloss * 0.55;',
        '    }',
        '#endif',
        '#ifdef FLOW',
        '    {',
        // Flecks carried downstream: long along the line, thin across it.
        '      float fl = vnoise2(vec2(vShore.z * 0.9 - t * 0.85, vShore.w * 3.4));',
        '      float fl2 = vnoise2(vec2(vShore.z * 2.3 - t * 1.3, vShore.w * 7.0) + 9.1);',
        '#ifdef CRISP',
        // On dark water the full flecks read as white blobs.
        '      sf = max(sf, smoothstep(0.76, 0.94, fl * 0.65 + fl2 * 0.35) * 0.16);',
        '#else',
        '      sf = max(sf, smoothstep(0.72, 0.9, fl * 0.65 + fl2 * 0.35) * 0.38);',
        '#endif',
        '    }',
        '#endif',
        '#endif',
        '    sf *= near * (1.0 - smoothstep(0.0, 0.05, -sd));',
        // A quiet stream in the country has a wet, clear edge and a fleck or two: its surf was a white kerb.
        '#ifdef BROOK',
        '    sf *= 0.16;',
        '#endif',
        '    col = mix(col, vec3(0.90, 0.94, 0.95), sf * 0.72);',
        '    foam = max(foam, sf);',
        // Clear towards the bank so the submerged earth/grass shows through
        // cleanly instead of stopping at a hard opaque line.
        '#ifdef CRISP',
        // A pond with a cut bank (raw.cutBanks): dark water, whose reflection
        // gives way over the last metre to the mud and roots it stands on. The
        // line wanders, or the mirror ends as if cut with a knife.
        '    float lineD = sd;',
        '#ifdef PRETTY',
        '    lineD += (vnoise2(p * 5.0) - 0.5) * 0.12 + (vnoise2(p * 17.0) - 0.5) * 0.05;',
        '#endif',
        '    float foot = 1.0 - smoothstep(0.0, 0.26, lineD);',
        '    col *= 0.78;',
        '    col = mix(col, vec3(0.030, 0.034, 0.018) + col * 0.22, foot * 0.85);',
        '    shoreA = 1.12;',
        '    footA = smoothstep(-0.02, 0.13, lineD);',
        '#else',
        '    shoreA = mix(0.20, 1.0, smoothstep(0.0, 0.55, dep));',
        '#ifdef BROOK',
        // The sheet is wider than its water: the outside of it is wet mud, and the line between wanders.
        '    float bank = sd - 0.42 - (vnoise2(p * 1.1) - 0.5) * 0.55 - (vnoise2(p * 5.0) - 0.5) * 0.2 - (vnoise2(p * 19.0) - 0.5) * 0.06;',
        '    float inW = smoothstep(-0.02, 0.05, bank);',
        '    col *= mix(0.42, 1.0, smoothstep(0.0, 0.55, bank));',
        '    col = mix(vec3(0.062, 0.052, 0.032) * (0.7 + 0.8 * vnoise2(p * 9.0)), col, inW);',
        '    shoreA = 1.13;',
        '    footA = mix(0.78 * smoothstep(0.0, 0.3, sd + (vnoise2(p * 7.0) - 0.5) * 0.24), 1.0, inW);',
        '#endif',
        '#endif',
        '  }',
        '#endif',

        '#if defined(SYRUP) && defined(SHORE) && !defined(FLOW)',
        /* Melted chocolate (`water.syrup`, Off the Cake): thick, so nothing of
           the bed or the foam shows, and only a little of the sky. Two slow
           folds of it, milk in dark, go round each other. */
        '  float fold = vnoise2(p * 0.28 + vec2(vnoise2(p * 0.17 + t * 0.03), vnoise2(p * 0.17 + 9.0 - t * 0.03)) * 4.0);',
        '  col = mix(deep, shallow, 0.75 * smoothstep(0.42, 0.5, fold) * (1.0 - smoothstep(0.56, 0.64, fold)));',
        '  col = mix(col, refl, mirror * 0.32) + sunColour * (pow(spec, 40.0) * 0.16 + pow(spec, 360.0) * 0.6) * gloss;',
        '  shoreA = 2.0; footA = smoothstep(-0.02, 0.03, vShore.x);',
        '#endif',

        '  col = mix(col, fogColour, smoothstep(fogNear, fogFar, dist));',

        /* How much of the bed shows through. The flat number the cheap path
           uses is a compromise between the two ends of the same pond: looking
           straight down you should see the floor, and along the surface you
           should see none of it, because the light reaching your eye from that
           direction bounced off the top. Fresnel already knows that ratio, so
           the pretty path spends it — and foam, being air, is opaque. A sea
           (alpha 1) is unaffected either way; the term is scaled by what is
           left to give. */
        '  float a = alpha * shoreA;',
        '#ifdef PRETTY',
        '  a = clamp(a + (1.0 - a) * (fres * 0.78 + foam), 0.0, 1.0);',
        '#endif',
        '#ifdef SHORE',
        '  a = max(a, foam * 0.85);',
        '#endif',
        '  gl_FragColor = vec4(col, a * footA);',
        '}'
    ].join('\n');

    /* ── lava ───────────────────────────────────────────────────────────

       The water's sibling (physics → "lava, and the crust"), and unlit for
       the same reason the sea is: it makes its own light. Two layers in
       world space, both crawling down `flow`: molten rock, folded fbm from
       deep red through orange to a yellow-white where it is hottest, and
       plates of black crust over it, the cells of a Voronoi pattern with
       the seams between them left molten.

       `set` is how much of the surface is crust. A pool runs about half
       (islands of crust drifting on the melt); a crust (hole.crusts) is
       drawn by the same shader on a sheet laid over its pool with `set` at
       one, so the whole of it is plates, and `warn` is the warning before
       it goes: the seams widen and brighten and the plates themselves
       take the heat. `alpha` lets it fade in when it sets again.

       It writes linear colour straight out, as WATER_FS does, and fogs
       itself off the same three uniforms. */
    var LAVA_FS = [
        'uniform vec3 fogColour;',
        'uniform float time, set, warn, fogNear, fogFar, alpha;',
        'uniform vec2 flow;',
        'varying vec3 vWorld;',
        'float lhash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'vec2 lhash2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }',
        'float lnoise(vec2 p){',
        '  vec2 i = floor(p), f = fract(p);',
        '  f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(lhash(i), lhash(i + vec2(1.0, 0.0)), f.x),',
        '             mix(lhash(i + vec2(0.0, 1.0)), lhash(i + vec2(1.0, 1.0)), f.x), f.y);',
        '}',
        'float lfbm(vec2 p){',
        '  float s = 0.0, a = 0.5;',
        '  for (int i = 0; i < 4; i++) { s += a * lnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }',
        '  return s;',
        '}',
        // Distance to the nearest seam between Voronoi cells, and the cell's id.
        'vec2 seam(vec2 p){',
        '  vec2 i = floor(p), f = fract(p), id = vec2(0.0);',
        '  float d1 = 8.0, d2 = 8.0;',
        '  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {',
        '    vec2 g = vec2(float(x), float(y));',
        '    vec2 o = lhash2(i + g);',
        '    vec2 r = g + o - f;',
        '    float d = dot(r, r);',
        '    if (d < d1) { d2 = d1; d1 = d; id = i + g; } else if (d < d2) { d2 = d; }',
        '  }',
        '  return vec2(sqrt(d2) - sqrt(d1), lhash(id));',
        '}',
        'void main(){',
        '  vec2 p = vWorld.xz;',
        '  vec2 q = p - flow * time;',
        '  float w = lfbm(q * 0.8 + vec2(time * 0.05, -time * 0.04));',
        '  float m = lfbm(q * 2.1 - w * 1.8 + vec2(0.0, time * 0.11));',
        '  vec3 deepC = vec3(0.42, 0.03, 0.01), hotC = vec3(1.0, 0.30, 0.03), whiteC = vec3(1.0, 0.78, 0.36);',
        '  vec3 molten = mix(deepC, hotC, smoothstep(0.30, 0.62, m));',
        '  molten = mix(molten, whiteC, smoothstep(0.60, 0.82, m) * 0.85);',
        // Plates: where the slow noise is under `set`, cut into cells.
        '  vec2 sv = seam(q * 1.25 + w * 0.5);',
        '  float cover = set >= 0.999 ? 1.0 : smoothstep(set + 0.06, set - 0.06, lfbm(q * 0.45 + vec2(3.1, 7.7)));',
        '  float gap = 0.035 + warn * 0.15;',
        '  float plate = smoothstep(gap, gap + 0.05, sv.x) * cover;',
        '  float grain = lnoise(p * 9.0) * 0.5 + lnoise(p * 23.0) * 0.5;',
        '  vec3 basalt = vec3(0.045, 0.038, 0.036) * (0.7 + 0.6 * sv.y) * (0.75 + 0.5 * grain);',
        // A plate is hotter towards its edges, and all of it as the melt nears.
        '  float rim = 1.0 - smoothstep(gap, gap + 0.22, sv.x);',
        '  basalt = mix(basalt, deepC * 1.2, clamp(rim * 0.55 + warn * (0.55 + 0.45 * sin(time * 9.0 + sv.y * 6.0)), 0.0, 1.0) * 0.9);',
        '  vec3 seamC = mix(molten * 0.55, molten * 1.25, 0.35 + 0.65 * warn);',
        '  vec3 col = mix(cover > 0.0 ? mix(molten, seamC, cover) : molten, basalt, plate);',
        '  float dist = length(vWorld - cameraPosition);',
        '  col = mix(col, fogColour, smoothstep(fogNear, fogFar, dist) * 0.85);',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
    ].join('\n');

    /* ── the turf ───────────────────────────────────────────────────────

       Not a shader — four fragments of one, spliced into three.js's own
       Lambert with `onBeforeCompile` (see `render.buildSurfaces`). The grass
       wants three things that a texture cannot give it, all of which need to
       know where in the *world* a fragment is rather than where in the tile:

         · **patches.** Turf grows thick in some places and thin in others, at
           a scale far larger than any tile — and a modulation at that scale is
           also the thing that stops a repeating sheet reading as a repeating
           sheet. Two octaves of value noise scale the height field before the
           alphaTest, so a thin patch simply fails to reach the upper shells.
         · **the mower.** The comb is baked into the sheet, but a comb on flat
           planes changes only the silhouette, and most of what you actually
           see in a striped green is the *light* coming back differently off
           blades leaning towards you and away. That is a few percent of
           brightness, alternating every `MOW`, and it is worth more than the
           comb it is drawn on top of.
         · **colour that is not one colour.** The same noise, quietly, so no
           two square metres of a course are the same green.

       It is spliced at `<alphatest_fragment>` because that is the last moment
       before the cut-out is decided and the first at which the map has been
       sampled — modify the height field after the discard and you are shading
       texels that were about to be thrown away.

       One uniform: `mowK`, which is π over the mower's width. It is the only
       number in here that has to agree with anything else (textures.MOW), and
       passing it beats writing 3.59 in two files. */

    /* The relief splice (render.js → RELIEF): the normal, taken to world
       space, has its tilt multiplied by `reliefK` and is handed back, so
       the light sees steeper ground than the ball does. In world space
       because a mesh may be built lying in any plane; at 1 it is exactly
       the normal three.js computed. */
    var RELIEF_VS_HEAD = 'uniform float reliefK;\n';
    var RELIEF_VS_BODY = [
        '#include <defaultnormal_vertex>',
        '\tif ( reliefK != 1.0 ) {',
        '\t\tvec3 rlfW = normalize( ( vec4( transformedNormal, 0.0 ) * viewMatrix ).xyz );',
        '\t\trlfW = normalize( vec3( rlfW.x * reliefK, rlfW.y, rlfW.z * reliefK ) );',
        '\t\ttransformedNormal = normalize( ( viewMatrix * vec4( rlfW, 0.0 ) ).xyz );',
        '\t}'
    ].join('\n');

    var RIM_VS = '#ifdef FWY_RIM\nattribute float fwyRim;\nvarying float vRim;\n#endif\n';
    var RIM_FS = '#ifdef FWY_RIM\nvarying float vRim;\n#endif\n';
    var RIM_SET = '#ifdef FWY_RIM\nvRim = fwyRim;\n#endif';
    var TURF_VS_HEAD = RIM_VS + 'varying vec3 vTurf;\nuniform sampler2D canopyMap;\nuniform vec4 canopyBox;\nuniform vec4 forestA;\nuniform float shellH;\nuniform float shellF;\nuniform float uSwayT;\nuniform vec3 uSwayW;\nuniform vec4 uGust;\nuniform float shellSway;\n';
    var FOREST_SINK = { k: 0.86, from: 0.10, to: 0.50 };
    // …and the same over the leaves under a made-up course's trees (LONG_WOOD).
    var BED_SINK = { k: 0.78, from: 0.40, to: 0.75 };
    var TURF_VS_BODY = [
        '#include <begin_vertex>',
        RIM_SET,
        '\tvTurf = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
        /* Travelling wind waves in the vertex shader: tips lean along the surface
           tangent plane by the cube of their layer height, phased on the hole's
           prevailing gust bearing so waves roll smoothly across every fairway and
           hillside without sliding rigid chunks into slopes or wobbling world-space
           masks (`vTurf` stays anchored at the root). */
        '\tif (shellSway > 0.0 && shellF > 0.05) {',
        '\t\tfloat swF3 = shellF * shellF * shellF;',
        '\t\tfloat swS = dot(vTurf.xz, uGust.xy), swC = dot(vTurf.xz, vec2(-uGust.y, uGust.x));',
        '\t\tfloat swWave = 0.54 + 0.46 * sin(swS * 0.46 - uGust.z + 1.4 * sin(swC * 0.21 + swS * 0.05));',
        '\t\tfloat swRip = sin(uSwayT * 1.45 - swS * 0.72 + swC * 0.31) * 0.22;',
        '\t\tvec2 swXZ = (uSwayW.xy * (swWave + swRip) + vec2(-uSwayW.y, uSwayW.x) * (swRip * 0.45)) * (shellSway * swF3);',
        '\t\tvec3 swT = vec3(swXZ.x, 0.0, swXZ.y);',
        '\t\tswT -= normal * dot(swT, normal);',
        '\t\ttransformed += swT;',
        '\t}',
        /* A made-up long course's short grass comes down to its floor where the
           ground turns edge on: past the front of a tee the eye looked in
           between the layers, and the mist behind stood there in white lines
           (Hakone 6). The taller rough uses EDGE_ON below. Lowering its
           vertices with the camera visibly bent whole triangles, especially
           where the leaves under trees had already lowered them. */
        '#if defined(LONG_FLOOR) && !defined(LONG_WOOD)',
        '\tif (shellF > 0.0) {',
        '\t\tvec3 toEye = -(viewMatrix[3].xyz * mat3(viewMatrix)) - vTurf; float eyeD = max(length(toEye), 1e-3);',
        '\t\tfloat down = 0.94 * shellH * shellF * (1.0 - smoothstep(0.09, 0.28, dot(normalize(mat3(modelMatrix) * normal), toEye / eyeD))) * (1.0 - smoothstep(7.0, 11.0, eyeD));',
        '\t\ttransformed.y -= down; vTurf.y -= down;',
        '\t}',
        '#endif',
        '#ifdef LONG_WOOD',
        '\tif (canopyBox.z > 0.0 && shellF > 0.0) {',
        '\t\tfloat bedS = shellH * shellF * ' + BED_SINK.k.toFixed(2) + ' * smoothstep(' + BED_SINK.from.toFixed(2) + ', ' + BED_SINK.to.toFixed(2) + ', texture2D(canopyMap, clamp((vTurf.xz - canopyBox.xy) * canopyBox.zw, 0.0, 1.0)).r);',
        '\t\ttransformed.y -= bedS; vTurf.y -= bedS;',
        '\t}',
        '#endif',
        // No grass stands on a forest floor: the lawn comes down to the ground there (render-forest.js, turfUp).
        '\tif (forestA.w > 0.5 && shellF > 0.0) {',
        '\t\tfloat sunk = shellH * shellF * ' + FOREST_SINK.k.toFixed(2) + ' * smoothstep(' + FOREST_SINK.from.toFixed(2) + ', ' + FOREST_SINK.to.toFixed(2) + ', texture2D(canopyMap, clamp((vTurf.xz - canopyBox.xy) * canopyBox.zw, 0.0, 1.0)).r);',
        '\t\ttransformed.y -= sunk; vTurf.y -= sunk;',
        '\t}'
    ].join('\n');

    /* Where the cut-out stops being worth having, in world units of ground
       per pixel. A blade in the sheets textures.js draws is about a
       hundredth of a unit across at the rough's tiling and half that at the
       green's, so the mip has begun averaging the gaps away by LOD_NEAR and
       has nothing left of them by LOD_FAR, four times further out. Both are
       resolutions rather than distances, which is the point: the same hole
       keeps its blades further down the fairway on a screen with the pixels
       to draw them and gives them up sooner on a phone, without either being
       told which it is. */
    var TURF_LOD = { near: 0.014, far: 0.046, tone: 0.002, toneMin: 0.6 };

    /* The cup's mouth, kept open (render.js → openCup, cupHoleShader).
       `cupHole` is the cup's centre and radius (w 0: no cup). Anything drawn
       inside the radius and within a band round the lip — the ground it is
       cut into and every shell of grass above it — is thrown away, so the
       hole shows whichever way the pad under it was built. The band runs
       from the floor of the shaft (a cup is about 1.05 of its radius deep,
       mini or long — G3.cupDepth) to a little over the tallest grass, which
       is what keeps a deck well under the green, or a bridge over it,
       whole. The grass gets a hair more than the cup, so no blade hangs over
       the rim (shellShape cuts at the same 1.08). */
    var CUP_TEST = function (pos) {
        return [
            '  if (cupHole.w > 0.0 && ' + pos + '.y > cupHole.y - cupHole.w * 1.08 && ' + pos + '.y < cupHole.y + 0.6 &&',
            '      length(' + pos + '.xz - cupHole.xz) < cupHole.w * CUP_GROW) discard;'
        ].join('\n');
    };
    var CUP_VS_HEAD = RIM_VS + 'varying vec3 vCupW;\n';
    var CUP_VS_BODY = [
        '#include <begin_vertex>',
        RIM_SET,
        '\tvCupW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;'
    ].join('\n');
    var RIM_TINT = [
        '#include <color_fragment>',
        '  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.78, 0.84, 0.90), smoothstep(0.0, 0.5, vRim));'
    ].join('\n');
    /* Nothing grows over a Home Turf bunker: G of the fairway-edge texture
       is the sand's distance field, under 0.5 inside the sand (render.js →
       syncFairwayEdge). A ground triangle across a bunker's rim is not cut on
       an estate (cutUnder keeps it), and a dug pit's floor curves away under
       its flat face: its rough stood up through the sand as tufts, and the
       slab itself showed green through the floor. So the grass layers and
       the rough and fairway slabs (SAND_CUT) drop whatever is over the sand,
       which is drawn whole under them. */
    var SAND_TEST = function (pos) {
        return [
            '#ifdef SAND_CUT',
            '  vec4 scFm = vec4(0.0, 1.0, 0.0, 1.0);',
            '  if (fwyBox.z > 0.0) {',
            '    vec2 sq = (' + pos + '.xz - fwyBox.xy) * fwyBox.zw;',
            '    if (sq.x > 0.0 && sq.x < 1.0 && sq.y > 0.0 && sq.y < 1.0) scFm = texture2D(fwyMap, sq);',
            '    if (scFm.g < 0.5) discard;',
            '  }',
            '#endif'
        ].join('\n');
    };
    /* A real course's paths, roads and fields (js/scenery.js), painted off the
       same sample. B is the path's distance field, over 0.5 on it, and 0.3 is
       a field; A is what it is made of, asphalt (0) to gravel (0.5). The ramp
       up to a path's edge crosses the field's value, which leaves a dry verge
       beside it, as there is. */
    var PATH_GLSL = function (pos) {
        return [
            '  float scPath = smoothstep(0.44, 0.56, scFm.b);',
            '  float scDry = smoothstep(0.04, 0.28, scFm.b) * 0.3;     // a field is pasture, only a shade drier than the rough (Vreta 5 was mustard)',
            // Long grass (scenery.js, `hay`) is straw, whatever the turf is.
            '  float scHay = smoothstep(0.18, 0.34, scFm.b) * (1.0 - scPath) * smoothstep(0.6, 0.7, scFm.a) * (1.0 - smoothstep(0.8, 0.9, scFm.a));',
            // The wet foot of a pond's bank (scenery.js, `margin`): dark, and no dry verge.
            '  float scWet = smoothstep(0.51, 0.54, scFm.a) * (1.0 - smoothstep(0.56, 0.59, scFm.a));',
            '  scDry *= 1.0 - scWet;',
            // Never on more colour than `margin` lays: a path's edge on beach sand passes through the same mark.
            '  scWet *= smoothstep(0.02, 0.30, scFm.b) * (1.0 - smoothstep(0.36, 0.40, scFm.b));',
            // …or, marked a little higher, a meadow: green in the straw, in patches.
            '  float scGr = smoothstep(0.76, 0.78, scFm.a) * (0.72 + 0.28 * sin(' + pos + '.x * 0.61 + 1.7 * sin(' + pos + '.z * 0.37)) * sin(' + pos + '.z * 0.53 + 1.3 * sin(' + pos + '.x * 0.29)));',
            // …and marked a little lower, gone to gold.
            '  float scGold = smoothstep(0.70, 0.71, scFm.a) * (1.0 - smoothstep(0.72, 0.735, scFm.a));',
            '  vec3 scStraw = mix(mix(vec3(0.50, 0.42, 0.235), vec3(0.41, 0.33, 0.18), scGold), vec3(0.29, 0.335, 0.13), scGr);',
            /* Grain: smooth noise in clumps, and over it stones a few
               centimetres across, gone before they are finer than a pixel. It
               was one grey to a square of 21 cm, which made every gravel path
               a floor of tiles. */
            '#ifndef SC_NOISE',
            '#define SC_HASH(p) fract(sin(dot(mod(p, 251.0), vec2(12.9898, 78.233))) * 4375.8545)',
            '#define SC_NOISE(p, i, f) mix(mix(SC_HASH(i), SC_HASH(i + vec2(1.0, 0.0)), f.x), mix(SC_HASH(i + vec2(0.0, 1.0)), SC_HASH(i + vec2(1.0, 1.0)), f.x), f.y)',
            '#endif',
            '  vec2 scC = ' + pos + '.xz * 5.0, scCi = floor(scC), scCf = scC - scCi; scCf *= scCf * (3.0 - 2.0 * scCf);',
            '  float scN = SC_NOISE(scC, scCi, scCf);',
            /* Between the stalks one sees last year's grass lying every way and
               the green coming up through it, not a smooth floor. Close to only:
               from afar the paint is the stalks. */
            '  float scLit = scHay * (1.0 - smoothstep(4.0, 14.0, 1.0 / gl_FragCoord.w));',
            '  if (scLit > 0.0) {',
            '    vec2 scH1 = ' + pos + '.xz * vec2(34.0, 150.0) + 3.0 * scN, scH2 = ' + pos + '.xz * mat2(0.5, 0.86, -0.86, 0.5) * vec2(165.0, 31.0) - 3.0 * scN;',
            '    vec2 scI1 = floor(scH1), scI2 = floor(scH2), scF1 = scH1 - scI1, scF2 = scH2 - scI2;',
            '    float scMt = max(SC_NOISE(scH1, scI1, scF1), SC_NOISE(scH2, scI2, scF2));',
            '    vec3 scBed = mix(vec3(0.085, 0.10, 0.038), mix(vec3(0.30, 0.27, 0.14), vec3(0.18, 0.225, 0.08), max(scGr, 0.7 * scN)), smoothstep(0.32, 0.92, scMt));',
            '    scStraw = mix(scStraw, scBed, 0.85 * scLit);',
            '  }',
            // The verge is not cut with a knife: grass and gravel run into each other.
            '  scPath = smoothstep(0.44, 0.56, scFm.b + (scN - 0.5) * 0.15);',
            // The depth off the fragment: r128 never gives a Lambert material its `cameraPosition`, and by it everything was far off.
            '  float scPx = 0.0014 / gl_FragCoord.w, scGv = clamp(scFm.a * 2.0, 0.0, 1.0);',
            '  vec3 scCol = mix(vec3(0.245, 0.238, 0.222), vec3(0.47, 0.405, 0.315), scGv) * (0.92 + 0.16 * scN);',
            '  if (scPath > 0.0 && scPx < 0.012) {',
            '    vec2 scS = ' + pos + '.xz * mat2(0.8, 0.6, -0.6, 0.8) * 150.0, scSi = floor(scS), scSf = scS - scSi; scSf *= scSf * (3.0 - 2.0 * scSf);',
            '    float scSt = SC_NOISE(scS, scSi, scSf);',
            '    scCol *= 1.0 + (scSt - 0.5) * mix(0.3, 0.6, scGv) * (1.0 - smoothstep(0.0, 0.011, scPx));',
            '  }',
            /* Wear. The distance field says how far in from the edge a place is:
               grass and dirt washed in along the verge, two packed pale wheel
               tracks, and looser, darker gravel between them. No grass down the
               middle: the field is too coarse there, and it came out in blocks.
               Asphalt is patched, and pale where it is worn. */
            '  if (scPath > 0.0 && scFm.a < 0.56) {',
            '    vec2 scL = ' + pos + '.xz * 0.9, scLi = floor(scL), scLf = scL - scLi; scLf *= scLf * (3.0 - 2.0 * scLf);',
            '    float scLn = SC_NOISE(scL, scLi, scLf), scMix = 0.5 * (scLn + scN);',
            '    scCol *= 0.88 + 0.24 * scLn;',
            '    scCol = mix(scCol, vec3(0.20, 0.175, 0.10), (1.0 - smoothstep(0.50, 0.66, scFm.b + (scMix - 0.5) * 0.12)) * 0.62);',
            '    scCol *= 1.0 + 0.24 * smoothstep(0.62, 0.70, scFm.b) * (1.0 - smoothstep(0.78, 0.86, scFm.b));',
            '    scCol *= 1.0 - 0.10 * smoothstep(0.72, 0.90, scFm.b) * (0.5 + scLn) * smoothstep(0.35, 0.5, scGv);',
            '  }',
            /* Bare rock, ground smooth by the ice: weathered granite, dark in its
               hollows, with grain close to, a few cracks where something grows,
               grey lichen, and moss and thin soil in from the edge (scFm.b is
               how far in). Quiet on purpose: pale and even it was a puddle. */
            '  float scRk = smoothstep(0.12, 0.2, scFm.a) * (1.0 - smoothstep(0.3, 0.4, scFm.a));',
            '  if (scRk > 0.0) {',
            '    vec2 scR = ' + pos + '.xz, scA = scR * 1.1 + 0.25 * scN, scAi = floor(scA), scAf = scA - scAi; scAf *= scAf * (3.0 - 2.0 * scAf);',
            '    vec2 scE = scR * mat2(0.8, 0.6, -0.6, 0.8) * 13.0, scEi = floor(scE), scEf = scE - scEi; scEf *= scEf * (3.0 - 2.0 * scEf);',
            '    vec2 scT = scE + vec2(0.45, 0.30), scTi = floor(scT), scTf = scT - scTi; scTf *= scTf * (3.0 - 2.0 * scTf);',
            '    float scBig = SC_NOISE(scA, scAi, scAf), scMid = SC_NOISE(scE, scEi, scEf), scRel = scMid - SC_NOISE(scT, scTi, scTf);',
            '    vec3 scG = mix(vec3(0.185, 0.182, 0.172), vec3(0.315, 0.306, 0.285), 0.55 * scBig + 0.45 * scN) * (1.0 + 0.55 * scRel);',
            '    if (scPx < 0.012) {',
            '      vec2 scP = scR * 120.0, scPi = floor(scP), scPf = scP - scPi; scPf *= scPf * (3.0 - 2.0 * scPf);',
            '      scG *= 1.0 + 0.45 * (SC_NOISE(scP, scPi, scPf) - 0.5) * (1.0 - smoothstep(0.002, 0.012, scPx));',
            '    }',
            '    scG = mix(scG, vec3(0.335, 0.345, 0.285), 0.4 * smoothstep(0.62, 0.74, 0.65 * scMid + 0.5 * scN));',
            '    float scCr = 1.0 - smoothstep(0.006, 0.05, abs(scBig + 0.10 * scMid - 0.52));',
            '    float scMs = max(0.75 * scCr, 1.0 - smoothstep(0.50, 0.76, scFm.b + 0.34 * (scMid - 0.5) + 0.42 * (scBig - 0.5)));',
            '    scG = mix(scG, mix(vec3(0.088, 0.098, 0.036), vec3(0.120, 0.165, 0.048), scMid) * (0.75 + 0.5 * scN), 0.88 * scMs);',
            '    scCol = mix(scCol, scG, scRk);',
            '    scDry *= 1.0 - scRk;',
            '  }',
            // Ground cover by the sea (scenery.js, COVER): beach sand, heather, reeds.
            // Heather and reeds stand in the turf, so they colour it and the grass stays.
            '  float scSd = smoothstep(0.62, 0.67, scFm.a) * (1.0 - smoothstep(0.74, 0.77, scFm.a));',
            '  float scHt = smoothstep(0.77, 0.79, scFm.a) * (1.0 - smoothstep(0.83, 0.86, scFm.a));',
            '  float scRd = smoothstep(0.86, 0.88, scFm.a) * (1.0 - smoothstep(0.93, 0.97, scFm.a));',
            '  scDry *= 1.0 - min(1.0, scSd + scHt + scRd);',
            '  if (scSd + scHt + scRd > 0.0) {',
            '    vec2 scQ = ' + pos + '.xz;',
            '    float scU = 0.5 + 0.5 * sin(scQ.x * 0.83 + 1.9 * sin(scQ.y * 0.47)) * sin(scQ.y * 0.71 + 1.6 * sin(scQ.x * 0.39));',
            '    float scM = 0.88 + 0.24 * scN;',
            '    scCol = mix(scCol, mix(vec3(0.60, 0.54, 0.43), vec3(0.70, 0.65, 0.54), scU) * (0.95 + 0.1 * scN), scSd);',
            // Bushes of a metre or two, olive to dusty brown, and dry grass showing between them.
            '    if (scHt > 0.0) {',
            '      vec2 scB = scQ * 2.6 + 0.6 * vec2(sin(scQ.y * 3.1), sin(scQ.x * 2.7)), scBi = floor(scB), scBf = scB - scBi; scBf *= scBf * (3.0 - 2.0 * scBf);',
            '      float scBn = 0.7 * SC_NOISE(scB, scBi, scBf) + 0.3 * scN;',
            '      vec3 scHc = mix(mix(vec3(0.13, 0.115, 0.06), vec3(0.185, 0.125, 0.10), scU), vec3(0.17, 0.165, 0.075), smoothstep(0.35, 0.6, scBn));',
            '      scHc = mix(scHc, vec3(0.33, 0.29, 0.15), 0.75 * smoothstep(0.6, 0.78, scBn));',
            '      scCol = mix(scCol, scHc * scM, scHt);',
            '    }',
            '    scCol = mix(scCol, mix(vec3(0.115, 0.115, 0.055), vec3(0.185, 0.17, 0.085), scU) * scM, scRd);',
            '  }'
        ].join('\n');
    };
    // On the ground itself, where the grass has been taken off it.
    var PATH_GROUND = [
        '#ifdef SAND_CUT',
        '  if (scFm.b > 0.02) {',
        PATH_GLSL('vCupW'),
        '    diffuseColor.rgb = mix(mix(diffuseColor.rgb * mix(vec3(1.0), vec3(1.5, 1.22, 0.72), scDry), scStraw * (0.86 + 0.28 * scN), scHay), scCol, scPath);',
        '    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.44, 0.46, 0.50) + vec3(0.006, 0.006, 0.004), scWet * (0.75 + 0.25 * scN));',
        '  }',
        '#endif',
        '#include <alphatest_fragment>'
    ].join('\n');
    /* In the grass: none on a path near the eye, so its ground shows. Far off
       the layers have closed into a mat that would hide a three metre path in
       23 cm of rough from any low seat, so there the mat takes its colour. */
    var PATH_TURF = [
        '#ifdef SAND_CUT',
        '  if (scFm.b > 0.02) {',
        PATH_GLSL('vTurf'),
        '    if (scPath > 0.5 && solid < 0.4 && scHt + scRd < 0.5) discard;',
        '    diffuseColor.rgb = mix(mix(diffuseColor.rgb * mix(vec3(1.0), vec3(1.5, 1.22, 0.72), scDry), scStraw * (0.86 + 0.28 * scN), scHay), scCol, scPath);',
        // The turf's own blades and tufts (soilMap) over the litter, or it is a smooth floor between the tussocks.
        '#ifdef TURF_RICH',
        '    diffuseColor.rgb *= 1.0 + scHay * (soA.r * 1.4 + soB.r * 0.8 + soB.g * 0.5);',
        '#endif',
        '    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.44, 0.46, 0.50) + vec3(0.006, 0.006, 0.004), scWet * (0.75 + 0.25 * scN));',
        '  }',
        '#endif'
    ].join('\n');
    var CUP_FS_HEAD = 'varying vec3 vCupW;\nuniform vec4 cupHole;\n#define CUP_GROW 1.08   // not 0.99: a pale ring of bare ground showed between the cut and the liner\n' +
        '#ifdef SAND_CUT\nuniform sampler2D fwyMap;\nuniform vec4 fwyBox;\n#endif\n';
    var CUP_FS_BODY = CUP_TEST('vCupW') + '\n' + SAND_TEST('vCupW');

    // How long a rolled line stays in the grass (render.js → trackBall).
    var TRACK_LIFE = 4.5;

    // The two ends of a real course's rough (REAL_ROUGH).
    var ROUGH_ENDS = 'const vec3 ROUGH_LUSH = vec3(0.85, 0.93, 0.85);\nconst vec3 ROUGH_DRY = vec3(1.15, 1.06, 0.95);\n' +
        // …and of its fairways, which dry out in the same drifts.
        'const vec3 FWY_LUSH = vec3(0.93, 0.96, 0.95);\nconst vec3 FWY_DRY = vec3(1.05, 0.99, 0.96);';

    // What a pine course's forest floor averages to (render-forest.js's sheets), for the turf past the carpet.
    var FOREST_ENDS = 'const vec3 FLOOR_NEEDLES = vec3(0.35, 0.26, 0.17);\nconst vec3 FLOOR_BERRY = vec3(0.27, 0.35, 0.12);\n' +
        'const vec3 FLOOR_STRAW = vec3(0.50, 0.43, 0.24);\nuniform vec4 forestA;\nuniform vec4 forestB;';

    /* Gusts running over the long grass of a made-up long course: bright crests
       in patches, going the way the wind blows. The turf and the blades round
       the ball both take it, so a wave crosses from one to the other. `g` is
       DW.GUST: the way, how far the waves have come, how strong. */
    var GUST = [
        'uniform vec4 uGust;',
        'float turfGust(vec2 p) {',
        '  float s = dot(p, uGust.xy), c = dot(p, vec2(-uGust.y, uGust.x));',
        '  float w = max(0.0, sin(s * 0.46 - uGust.z + 1.4 * sin(c * 0.21 + s * 0.05) + 0.7 * sin(c * 0.53 + 1.3)));',
        '  return w * w * w * (0.35 + 0.65 * (0.5 + 0.5 * sin(s * 0.09 - uGust.z * 0.23 + 1.6 * sin(c * 0.07)))) * uGust.w;',
        '}'
    ].join('\n') + '\n';

    var TURF_FS_HEAD = [
        GUST,
        ROUGH_ENDS,
        FOREST_ENDS,
        RIM_FS,
        'varying vec3 vTurf;',
        'uniform vec4 cupHole;',
        '#define CUP_GROW 1.08   // not 0.99: a pale ring of bare ground showed between the cut and the liner',
        'uniform float mowK;',
        'uniform vec3 shellFar;',
        'uniform vec4 turfNest;',
        'uniform vec4 turfSight;',
        'uniform vec4 turfBladeZone;',
        'uniform float turfBladeShow;',
        'uniform vec4 turfTrack[16];',
        'uniform vec4 turfTrackBox;',
        'uniform vec2 turfTrackW;',
        'uniform float shellH;',
        'uniform float shellF;',
        'uniform float turfBiome;',
        'uniform sampler2D canopyMap;',
        '#ifdef TURF_RICH',
        'uniform sampler2D soilMap;',
        '#endif',
        'uniform vec4 canopyBox;',
        'uniform sampler2D fwyMap;',
        'uniform vec4 fwyBox;',
        'uniform vec3 fwyTint;',
        'const float LOD_NEAR = ' + TURF_LOD.near.toFixed(4) + ';',
        'const float LOD_FAR = ' + TURF_LOD.far.toFixed(4) + ';',
        'const float LOD_TONE = ' + TURF_LOD.tone.toFixed(4) + ';',
        'const float TONE_MIN = ' + TURF_LOD.toneMin.toFixed(3) + ';',
        'const float EDGE_ON = 0.10;',
        LATTICE,
        'float turfNoise(vec2 p){ return latticeNoise(p); }',
        ''
    ].join('\n');

    var TURF_FS_BODY = [
        /* Measure screen-space derivatives in uniform control flow, before
           any conditional `discard` (cup, ball nest, track). Calling fwidth()
           after a non-uniform discard is undefined in GLSL ES / SPIR-V and
           can miscompile on mobile Vulkan/ANGLE drivers (e.g. Adreno 830).

           `fwidth` of the world position is how much ground one pixel covers,
           which is the number the cut-out is actually competing with: once a
           pixel is wider than a blade, the mip it samples has averaged the
           gaps into the blades, the test throws away whichever texels came out
           short of it, and what is left is not grass at a distance — it is a
           stipple, and one that crawls as the camera turns. On ground falling
           away from the eye, where a pixel covers metres rather than
           centimetres, it combs into wedges instead: the sawtooth that made a
           parkland hillside look shredded from the demo's seat.

           So past that point the shell stops being a cut-out and becomes what
           it is standing in for: a solid mat of its own colour, which is the
           average the mip was trying to give us all along. The tips fill in
           first because the top shells are the ones testing hardest — a
           distant lie flattens rather than thinning, which is what grass does
           to the eye anyway. It is the projected tiling that aliases, so the
           rate is measured in x and z only; the y a slope adds is stretch the
           top-down UVs never see. */
        '  float px = max(fwidth(vTurf.x), fwidth(vTurf.z));',
        '  float turf = turfNoise(vTurf.xz * 0.30) * 0.62 + turfNoise(vTurf.xz * 1.4) * 0.38;',
        // Thick and thin. Below one, blades lose height and the top shells
        // drop them; above, the mat stands up and the stack fills in.
        '  diffuseColor.a *= 0.84 + 0.30 * turf;',
        // Fade the mower bands across the same contour as the grass colour.
        '  float fwy = 0.0;',
        '#ifdef FWY_EDGE',
        '  vec2 fq = (vTurf.xz - fwyBox.xy) * fwyBox.zw;',
        '  fwy = texture2D(fwyMap, fq).r;',
        '#elif defined(FWY_RIM)',
        '  fwy = 1.0 - vRim;',
        '#endif',
        '#ifdef TEE_GRASS',
        // No mower's pattern: soft patches of wear, a little drier and
        // browner, are all that varies on a teeing ground (render-grass.js).
        '  float mow = 0.5;',
        '  float worn = smoothstep(0.50, 0.82, turfNoise(vTurf.xz * 0.9 + 7.7) * 0.6 + turfNoise(vTurf.xz * 3.1) * 0.4);',
        '  diffuseColor.rgb *= mix(vec3(1.0), vec3(1.03, 1.0, 0.95), worn);',
        '#else',
        '  float mow = smoothstep(-0.45, 0.45, sin(vTurf.z * mowK));',
        '#endif',
        // A real fairway's stripes are a hint in the light with soft seams. At
        // the game's own strength they were hard even bars that looked painted
        // on from the next hole (the owner, 2026-12-23: "looks off").
        '#ifdef REAL_FLOOR',
        '  mow = mix(0.18, 0.82, smoothstep(-0.8, 0.8, sin(vTurf.z * mowK)));',
        '#endif',
        '#if defined(FWY_EDGE) || defined(FWY_RIM)',
        // Wobble the boundary most at half coverage, never in the interior.
        '  float wobble = 4.0 * fwy * (1.0 - fwy);',
        '  fwy = smoothstep(0.04, 0.96, fwy + (turf - 0.5) * 0.32 * wobble);',
        '  mow = mix(0.5, mow, fwy);',
        '#endif',
        // The blades in a stripe stand a shade differently as well as catching
        // the light differently, which is what keeps the band from reading as
        // paint when the camera comes down to the ground.
        '  diffuseColor.a *= mix(0.96, 1.04, mow);',
        '  diffuseColor.rgb *= mix(0.90, 1.10, mow) * (0.96 + 0.08 * turf);',
        // Organic boreal biome mottling (Svegs GK, turfBiome > 0): subtle dry-crest
        // warm-olive vs lush meadow variation on fairways (1.0), and a real meadow-to-
        // tallhed pine-heath floor transition on rough (2.0) with pine-needle brown
        // duff, bilberry olive, and pale silvery reindeer lichen (renlav) carpets.
        '  if (turfBiome > 0.5) {',
        '    float bMacro = turfNoise(vTurf.xz * 0.075);',
        '    float bPatch = turfNoise(vTurf.xz * 0.21 + vec2(17.3, 9.1));',
        '    float bFine  = turfNoise(vTurf.xz * 0.72 - vec2(4.2, 13.7));',
        '    vec3 dryTint = mix(vec3(0.92, 1.00, 0.92), vec3(1.10, 1.03, 0.85), smoothstep(0.25, 0.78, bMacro * 0.65 + bPatch * 0.35));',
        '    dryTint *= 0.95 + 0.10 * bFine;',
        // Tyresö's valley (biomes 1.25 and 3) is greener than the heath: the
        // same patches at under half the strength.
        '    float lush = turfBiome > 2.5 || (turfBiome > 1.1 && turfBiome < 1.5) ? 0.4 : 1.0;',
        '    dryTint = mix(vec3(1.0), dryTint, lush);',
        '    if (turfBiome < 1.5) {',
        '      diffuseColor.rgb *= dryTint;',
        '    } else {',
        '      float pineZ = canopyBox.z > 0.0',
        '        ? texture2D(canopyMap, clamp((vTurf.xz - canopyBox.xy) * canopyBox.zw, 0.0, 1.0)).r',
        '        : clamp(smoothstep(5.0, 14.0, vTurf.z) + smoothstep(54.0, 62.0, vTurf.x), 0.0, 1.0);',
        '      vec3 meadow = diffuseColor.rgb * mix(vec3(1.0), mix(vec3(0.94, 1.02, 0.88), vec3(1.08, 1.02, 0.85), bMacro * 0.6 + bPatch * 0.4), lush);',
        '      float duff = smoothstep(0.46, 0.80, bMacro * 0.62 + bFine * 0.38);',
        '      vec3 pineFloor = diffuseColor.rgb * mix(vec3(0.84, 0.88, 0.72), vec3(0.82, 0.64, 0.46), duff) * (0.86 + 0.24 * bFine);',
        // A forest floor is painted further down, over all this.
        '      if (forestA.w > 0.5) pineZ = 0.0;',
        '      diffuseColor.rgb = mix(mix(meadow, pineFloor, pineZ), diffuseColor.rgb * dryTint, fwy);',
        '    }',
        '  }',
        // Real-course rough varies in clumps across tile boundaries. The
        // taller tufts darken, and finer dry patches thin out near the ball.
        '#ifdef REAL_FLOOR',
        '  float rDry = smoothstep(0.34, 0.74, turfNoise(vTurf.xz * 0.12 + vec2(31.7, 5.3)) * 0.55 + turfNoise(vTurf.xz * 0.47 + vec2(3.9, 23.1)) * 0.45);',
        '  diffuseColor.rgb *= mix(vec3(1.0), mix(FWY_LUSH, FWY_DRY, rDry) * (0.95 + 0.10 * turf), fwy);',
        '#endif',
        /* Tufts painted on the ground lie flat, and from a tee two metres up a
           round one is a streak ten times as wide as it is high: the rough
           ahead looked smeared (the owner on Mariestad 1: "a little bit
           off"). They pale as the eye comes down to them; the blades and the
           drifts carry the grass there. */
        // The grass is Lambert, where three.js r128 leaves cameraPosition at nought: the eye off the view matrix.
        '  vec3 along = -(viewMatrix[3].xyz * mat3(viewMatrix)) - vTurf;',
        '  float slant = along.y / max(length(along), 1e-3);',
        '  float lies = mix(0.5, 0.72, smoothstep(0.08, 0.42, slant));',
        '#ifdef TURF_RICH',
        // Turf is blades and tufts, not a colour: the same grass at three sizes,
        // a hand's breadth, a tussock and a drift (render-grass.js, soilMap).
        // TURF_RICH is how much of it shows: a mown lawn has short, fine blades.
        // The smaller copies of the picture fade each out where it is too fine.
        '  vec3 soA = texture2D(soilMap, vTurf.xz * mix(6.5, 2.9, step(0.9, TURF_RICH))).rgb - 0.5;',
        '  vec3 soB = texture2D(soilMap, mat2(0.80, 0.60, -0.60, 0.80) * vTurf.xz * 0.71).rgb - 0.5;',
        '  vec3 soC = texture2D(soilMap, mat2(0.28, 0.96, -0.96, 0.28) * vTurf.xz * 0.19).rgb - 0.5;',
        '#ifdef LONG_FLOOR',
        // Tussocks are light and shade here: the leaves of the picture laid this large were pale scales, like lichen.
        '  float soT = (turfNoise(vTurf.xz * 2.3 + soB.rg * 0.5) - 0.5) * (1.0 - smoothstep(0.12, 0.45, px));',
        '  float soG = soA.r * 1.15 + soB.r * 0.45 + soT * 0.62 + (turf - 0.5) * 0.22;',
        '#else',
        '  float soG = soA.r * 1.05 + soB.r * 0.35 + soB.g * 0.5 + soC.g * 0.6;',
        '#endif',
        '  diffuseColor.rgb *= 1.0 + soG * lies * min(TURF_RICH, mix(1.0, 0.34, fwy));',
        '#endif',
        /* Under the trees of a made-up long course: fallen leaves and cushions
           of moss, and the grass down to a tuft here and there (render-grass.js,
           leafBed). Broken up at its edge, so it runs out leaf by leaf into the
           rough. The leaves lie on the lowest shell, as in REAL_ROUGH. */
        '#ifdef LONG_WOOD',
        '  if (canopyBox.z > 0.0) {',
        '    float bed = texture2D(canopyMap, clamp((vTurf.xz - canopyBox.xy) * canopyBox.zw, 0.0, 1.0)).r;',
        '    if (bed > 0.02) {',
        '      float bedA = turfNoise(vTurf.xz * 1.1 + 3.1) - 0.5, bedB = turfNoise(vTurf.xz * 3.9 + 8.3) - 0.5;',
        '      float edge = bed + bedA * 0.45 + bedB * 0.30 * (1.0 - smoothstep(0.08, 0.30, px)), leafK = 0.0;',
        '#ifdef TURF_RICH',
        '      edge += soA.g * 0.30; leafK = soA.g * 1.3 + soB.r * 0.25 + soA.b * 0.35;',
        '#endif',
        '      float under = smoothstep(0.40, 0.62, edge) * smoothstep(0.02, 0.12, bed);',
        '      float moss = smoothstep(-0.03, 0.18, bedB * 0.7 - bedA * 0.6 + leafK * 0.12);',
        '      vec3 lie = mix(forestA.rgb * (1.0 + leafK), vec3(0.195, 0.270, 0.085) * (1.0 + leafK * 0.35), moss * 0.8);',
        '      float up = step(0.05, shellF) * (1.0 - smoothstep(0.02, 0.06, px));',
        '      diffuseColor.rgb = mix(diffuseColor.rgb, lie, under * (0.88 - 0.55 * up));',
        '      float stand = smoothstep(0.56, 0.72, turfNoise(vTurf.xz * 4.3 + 11.0) * 0.6 + turfNoise(vTurf.xz * 15.0) * 0.4);',
        '      diffuseColor.a *= 1.0 - step(0.05, shellF) * under * (1.0 - 0.85 * stand);',
        '    }',
        '  }',
        '#endif',
        '#ifdef REAL_ROUGH',
        // From above and across the hole it is lush in the hollows and dry on
        // the rises, in drifts of 10 to 50 m with darker tussocks a couple of
        // metres across standing in them. The tussocks go once a pixel is
        // wider than one. The blades round the ball take the same drifts
        // (BLADE_VS_COLOR).
        '  float wild = 1.0 - fwy;',
        // How bare the ground is there: leaves and soil lie on the lowest shell,
        // and the ones above it keep only a tuft here and there. Painted on
        // every shell they were a stack of copies, smeared into stripes.
        '  float bare = 0.0, above = step(0.05, shellF), nearG = 1.0 - smoothstep(0.02, 0.06, px);',
        '  if (wild > 0.0) {',
        '    float rTuft = smoothstep(0.40, 0.90, turfNoise(vTurf.xz * 2.7 + turf * 2.0 + vec2(8.8, 1.9)) * 0.75 + turf * 0.25) * (1.0 - smoothstep(0.12, 0.45, px)) * lies;',
        '    diffuseColor.rgb *= mix(vec3(1.0), mix(ROUGH_LUSH, ROUGH_DRY, rDry) * (1.0 - 0.13 * rTuft), wild);',
        // Travelling sunlit wind waves across open real-course rough (phase-locked to rough-tufts and 3D blades).
        '    diffuseColor.rgb *= 1.0 + vec3(0.13, 0.12, 0.07) * turfGust(vTurf.xz * 0.65) * wild * (0.35 + 0.65 * shellF);',
        // The forest floor as render-forest.js lays it: berry shrub and two
        // growths of the course's own on needles, with straw along the edge.
        '#ifdef TURF_RICH',
        '    vec3 leafC = mix(vec3(0.165, 0.115, 0.063), vec3(0.340, 0.262, 0.150), clamp(0.5 + soA.b * 1.3 + soB.r * 0.3, 0.0, 1.0));',
        '    leafC *= (1.0 + soA.g * 1.6 + soB.r * 0.35) * (0.45 + 0.55 * dot(diffuseColor.rgb, vec3(0.33)) / 0.25);',
        '#endif',
        '    if (forestA.w > 0.5) {',
        '      vec4 grows = texture2D(canopyMap, clamp((vTurf.xz - canopyBox.xy) * canopyBox.zw, 0.0, 1.0));',
        // The map's cells are metres wide: what grows where had one clean,
        // round edge. Broken up here into tongues, islands and single tufts.
        '      float wA = turfNoise(vTurf.xz * 1.15 + vec2(2.7, 9.1)) - 0.5, wB = turfNoise(vTurf.xz * 3.7 + vec2(6.1, 1.3)) - 0.5, wC = turfNoise(vTurf.xz * 11.0) - 0.5;',
        '      float wF = wA * 0.85 + wB * 0.65 * (1.0 - smoothstep(0.08, 0.30, px)) + wC * 0.45 * (1.0 - smoothstep(0.03, 0.10, px));',
        '      grows.gba = smoothstep(0.12, 0.92, grows.gba + wF * vec3(1.25, -1.0, 1.1));',
        '      grows.r += wF * 0.30 * step(0.02, grows.r);',
        '      vec3 fFloor = mix(mix(mix(FLOOR_NEEDLES, forestB.rgb, grows.a), FLOOR_BERRY, grows.g), forestA.rgb, grows.b);',
        // Moss and single tufts stand in the needles, and needles lie in the green.
        '      float moss = smoothstep(0.02, 0.24, wB * 0.9 + wC * 0.6 * (1.0 - smoothstep(0.03, 0.10, px)) - wA * 0.5) * (1.0 - smoothstep(0.10, 0.40, px));',
        '      float brown = (1.0 - grows.g) * (1.0 - grows.b) * (1.0 - grows.a);',
        '      fFloor = mix(fFloor, mix(FLOOR_NEEDLES, FLOOR_BERRY, 0.75) * 0.92, moss * brown * 0.75);',
        '      fFloor = mix(fFloor, FLOOR_NEEDLES, (1.0 - brown) * 0.38 * smoothstep(0.05, 0.40, wA * 0.7 - wB));',
        // The straw comes and goes: unbroken, it drew a tan line round every wood seen from afar.
        '      float strawK = (1.0 - smoothstep(0.30, 0.72, grows.r)) * mix(0.15, 0.85, smoothstep(0.48, 0.78, turfNoise(vTurf.xz * 0.31 + vec2(17.3, 2.6))));',
        '      fFloor = mix(fFloor, FLOOR_STRAW, strawK);',
        '      fFloor *= (0.80 + 0.40 * turfNoise(vTurf.xz * 0.72 - vec2(4.2, 13.7))) * (0.45 + 0.55 * dot(diffuseColor.rgb, vec3(0.33)) / 0.25);',
        '#ifdef TURF_RICH',
        '      float lit = smoothstep(0.42, 0.62, 0.46 + (turf - 0.5) * 0.35 + soA.g * 0.55 + (turfNoise(vTurf.xz * 0.9 + 3.1) - 0.5) * 1.2 + (0.5 - grows.g) * 0.5);',
        '      fFloor = mix(fFloor * (1.0 + soG * 0.6), leafC, lit * (0.8 - 0.6 * moss * brown));',
        '      bare = (0.45 + 0.55 * lit) * smoothstep(0.10, 0.34, grows.r) * wild;',
        '#endif',
        '      diffuseColor.rgb = mix(diffuseColor.rgb, fFloor, smoothstep(0.10, 0.34, grows.r) * wild);',
        '    }',
        // Under a wood (render-grass.js → woodGrid) it is bilberry, moss and
        // needles: darker, and browner in drifts.
        '    if (forestA.w < 0.5 && turfBiome < 0.5 && canopyBox.z > 0.0) {',
        '      float duffK = smoothstep(0.35, 0.75, texture2D(canopyMap, clamp((vTurf.xz - canopyBox.xy) * canopyBox.zw, 0.0, 1.0)).r) * wild;',
        '      diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.60, 0.66, 0.52), vec3(0.72, 0.62, 0.50), rDry), duffK);',
        '#ifdef TURF_RICH',
        '      float fall = smoothstep(0.40, 0.60, 0.46 + (turf - 0.5) * 0.35 + soA.g * 0.55 + (turfNoise(vTurf.xz * 0.9 + 3.1) - 0.5) * 1.2);',
        '      bare = duffK * (0.25 + 0.75 * fall);',
        '      diffuseColor.rgb = mix(diffuseColor.rgb, leafC, duffK * (0.15 + 0.7 * fall) * (1.0 - 0.6 * above * nearG));',
        '#endif',
        '    }',
        '  }',
        '  float nearGrass = (1.0 - smoothstep(0.009, 0.042, px)) * lies;',
        '  if (bare > 0.0) {',
        '    float stand = smoothstep(0.56, 0.72, turfNoise(vTurf.xz * 4.3 + 11.0) * 0.6 + turfNoise(vTurf.xz * 15.0) * 0.4);',
        '    diffuseColor.a *= 1.0 - above * bare * (1.0 - 0.85 * stand);',
        '  }',
        // Skip both detail noise samples where their contribution is zero.
        '  if (nearGrass > 0.0) {',
        '    vec2 lawn = vTurf.xz + vec2(3.43, 9.21);',
        '    float clump = turfNoise(lawn * 2.65 + turf * 1.6);',
        '    float tuft = turfNoise(lawn * 11.7 + clump);',
        '    float fresh = smoothstep(0.47, 0.81, clump * 0.58 + tuft * 0.42);',
        '    float straw = smoothstep(0.62, 0.79, 0.60 * (1.0 - clump) + 0.4 * tuft);',
        '    diffuseColor.a *= 1.0 + (0.38 * fresh - 0.16 * straw) * nearGrass;',
        '    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.75, 0.81, 0.74), nearGrass * fresh * (1.0 - fwy));',
        '    diffuseColor.rgb *= mix(vec3(1.0), vec3(1.06, 1.01, 0.92), nearGrass * straw);',
        '  }',
        '#endif',
        '#ifdef FWY_EDGE',
        // …and the first cut itself: the fairway's colour, blades thinned
        // towards the fairway's height, so the mown edge melts out.
        '  diffuseColor.rgb *= mix(vec3(1.0), fwyTint, fwy);',
        '  diffuseColor.a *= 1.0 - 0.42 * fwy;',
        '#elif defined(FWY_RIM)',
        '  diffuseColor.rgb *= mix(fwyTint, vec3(1.0), fwy);',
        '  diffuseColor.a *= mix(0.58, 1.0, fwy);',
        '#endif',
        // Inside the Home Turf 3D grass blade patch (render-grass.js → grassBlades),
        // close the lowest shell (shellF == 0) into a solid shaded root-thatch
        // floor (preventing pale bare ground from peeking between blades) while
        // smoothly suppressing upper floating shell slices until the outer rim.
        // Keep deep mossy root shadows right in the dense foreground around the
        // ball (bzClose) while matching mid/outer floor luminance to shellFar so
        // sparser distant tufts melt invisibly into the shell stack.
        // The lowest shell is that closed floor on every Home Turf fairway and
        // rough (REAL_FLOOR), patch or no patch, so nothing shows where the
        // patch ends or when it fades (turfBladeShow, updateGrassBlades).
        '  float bzFloor = 0.0, bzKeep = 1.0;',
        // A real course's green is one closed mat, whatever the distance.
        '#ifdef CLOSE_CUT',
        '  diffuseColor.a = 1.0;',
        // The nap alone is finer than a phone's pixel from a putter's height,
        // and averaged out to flat paint (the owner, 2026-12-23: "the green
        // has no texture now?"). The same sheet again, turned and 1.8 and 6
        // times the size: a 2 cm grain for the ball's surroundings and a soft
        // mottle for the far half of the green. Their mipmaps fade them, so
        // neither can shimmer.
        '  float napA = dot(texture2D(map, mat2(0.80, 0.60, -0.60, 0.80) * vTurf.xz * 3.7).rgb, CUT_LUMA) - 1.0;',
        '  float napB = dot(texture2D(map, mat2(0.28, 0.96, -0.96, 0.28) * vTurf.xz * 1.15).rgb, CUT_LUMA) - 1.0;',
        '  diffuseColor.rgb *= 1.0 + napA * 1.5 + napB * 0.75;',
        // A tap-in is seen from a hand's breadth off, where the sheet itself is
        // out of focus: single blades again at a third of its size, lying every
        // way, with shade between them. Finer than a pixel from standing height,
        // where they fade (the owner, Tyresö 6).
        '  float near = 1.0 - smoothstep(0.0005, 0.0018, px);',
        '  if (near > 0.0) {',
        '    vec2 bp = vTurf.xz + 0.004 * vec2(turfNoise(vTurf.xz * 60.0), turfNoise(vTurf.zx * 60.0 + 5.0));',
        '    float bA = dot(texture2D(map, mat2(0.96, 0.28, -0.28, 0.96) * bp * 26.0).rgb, CUT_LUMA) - 1.0;',
        '    float bB = dot(texture2D(map, mat2(0.36, -0.93, 0.93, 0.36) * bp * 41.0).rgb, CUT_LUMA) - 1.0;',
        '    diffuseColor.rgb *= 1.0 + near * (bA * 2.4 + bB * 2.0);',
        '  }',
        // Drifts of drier and lusher turf, one to three metres across.
        // Stronger from standing height and above, where the grain is gone and
        // the green was one colour (the owner, 2026-12-23).
        '  float back = smoothstep(0.0022, 0.0080, px);',
        '  float sward = turfNoise(vTurf.xz * 2.1 + 7.7) * 0.6 + turfNoise(vTurf.xz * 6.3 + 1.9) * 0.4;',
        '  diffuseColor.rgb *= mix(vec3(0.955, 0.975, 0.95), vec3(1.045, 1.025, 1.02), mix(0.5, smoothstep(0.25, 0.75, sward), 1.0 + 0.8 * back));',
        '#ifndef TEE_GRASS',
        // The green mower's passes, half a metre wide, barely there.
        '  float pass = sin(dot(vTurf.xz, vec2(0.819, 0.574)) * 31.4);',
        '  diffuseColor.rgb *= 1.0 + (0.036 + 0.018 * back) * (smoothstep(-0.5, 0.5, pass) - 0.5) * (1.0 - smoothstep(0.03, 0.08, px));',
        '#endif',
        '#endif',
        '#if defined( REAL_FLOOR ) || defined( LONG_FLOOR )',
        '  if (shellF < 0.05) diffuseColor.a = 1.0;',
        '#endif',
        '  if (turfBladeZone.w > 0.0 && shellH > 0.005) {',
        '    float bzd = length(vTurf.xz - turfBladeZone.xy);',
        '    bzKeep = mix(1.0, smoothstep(turfBladeZone.z, turfBladeZone.w, bzd), turfBladeShow);',
        '    if (shellF < 0.05) {',
        '      bzFloor = 1.0 - bzKeep;',
        '      diffuseColor.a = mix(1.0, diffuseColor.a, bzKeep);',
        '      float fwyFloor = max(clamp(fwy, 0.0, 1.0), 1.0 - smoothstep(0.045, 0.10, shellH / max(turfBladeZone.z, 0.1)));',
        '      float bzClose = 1.0 - smoothstep(turfBladeZone.z * 0.08, turfBladeZone.z * 0.42, bzd);',
        '      float floorK = mix(mix(0.99, 0.84, bzClose), mix(0.97, 0.94, bzClose), fwyFloor);',
        '      diffuseColor.rgb *= mix(shellFar * floorK, vec3(1.0), bzKeep);',
        '      bzKeep = 1.0;',
        '    }',
        '  }',
        // At a grazing angle even a nearby pixel can span a lot of ground.
        // Never close a layer back over the blades that have replaced it.
        '  diffuseColor.a *= bzKeep;',
        '  float aFw = fwidth(diffuseColor.a);',
        '  float solid = smoothstep(LOD_NEAR, LOD_FAR, px) * bzKeep;',
        '  diffuseColor.a = mix(diffuseColor.a, 1.0, solid);',
        /* Closed, the layers are sheets, and over a rise the eye looks in
           between them: against the pale sand behind, the grass was a stack of
           thin stripes (Vreta 9). So the stack comes down to its floor, tips
           first, as the ground turns edge on; they are all one colour there. */
        '#if defined(REAL_FLOOR) || defined(LONG_WOOD)',
        '  float edgeOn = abs(dot(normalize(cross(dFdx(vTurf), dFdy(vTurf))), normalize(along)));',
        // Only near: from 14 units on some lawns have no floor (updateLOD), and the pale soil showed.
        '  if (shellF > 0.05 && solid > 0.0 && edgeOn < EDGE_ON * (0.4 + 0.6 * shellF) * (1.0 - smoothstep(7.0, 11.0, length(along)))) discard;',
        '#endif',
        // Closing the gaps is only half of it: what covers the ground out
        // there is the top shell, and the top shell is the lit tip of a stand
        // of grass rather than the whole of one. `shellFar` is what takes
        // whichever layer survives to the colour the stack had — see
        // render.js's shells().
        // It takes over before the gaps close: the tall layers fail the
        // cut-out first, so from LOD_TONE on it is the dark roots that show,
        // which drew a dark band round the player just short of the far turf
        // (Home Turf's long flat views, where the band is a ring on the grass).
        // The blade patch's floor has had its own already (bzFloor).
        '  float tone = solid;',
        '#ifdef CLOSE_CUT',
        '  tone = 1.0;',
        '#endif',
        '#ifdef REAL_FLOOR',
        '  tone = max(solid, mix(TONE_MIN, 1.0, smoothstep(LOD_TONE, LOD_NEAR, px)));',
        '#else',
        /* Seen along the ground the stack is its layers side by side, each a
           flat strip in its own shade with a pale line along the top (the
           owner on Parkland 2, over the front of the tee: "some layering
           here?"). One colour for all of them there, and it is grass. */
        '  tone = max(tone, 1.0 - 0.4 * smoothstep(0.20, 0.42, slant));',
        '#endif',
        '  diffuseColor.rgb *= mix(vec3(1.0), shellFar, tone * (1.0 - bzFloor));',
        // Subtle grazing-angle velvet sheen on grass tips so low tee/graze views read as dimensional nap.
        '  float gSheen = pow(1.0 - clamp(slant, 0.0, 1.0), 3.0) * (0.25 + 0.75 * shellF);',
        '  diffuseColor.rgb *= 1.0 + vec3(0.055, 0.065, 0.030) * gSheen;',
        CUP_TEST('vTurf'),
        /* The nest the ball sits in (render.js → nestBall). The long game's
           ball is under half the mini golf one (CONFIG.LONG_BALL) and the
           rough stands a fifth of a unit, so a ball at rest in it — and the
           club head laid behind it at address — were under the blades, the
           shaft ending in the grass (the owner, v1.254.1: "some clipping
           now"). Inside `w` of the ball the blades are cut down to a share
           of `w` over the ball's underside (y), shortest at the ball and back
           to full height at the edge, so there is no ring. Measured from the
           ball's underside, so a ball in the air cuts nothing under it; w 0
           (mini golf, and no ball) cuts nothing at all. Before the cut-out,
           and outside its #ifdef: it is a discard of its own. */
        // Real fairways stand two ball radii high. Leave the roots in
        // place and part only the tips above the drawn ball's underside.
        '  if (bzFloor < 0.5 && turfNest.w > 0.0 && shellH > turfNest.w * 0.22 &&',
        '      all(lessThan(abs(vTurf.xz - turfNest.xz), vec2(turfNest.w)))) {',
        '    vec2 nOff = vTurf.xz - turfNest.xz;',
        '    float nAng = atan(nOff.y, nOff.x);',
        '    float nd = length(nOff) / (turfNest.w * (0.94 + 0.06 * sin(nAng * 5.0) * cos(nAng * 3.0)));',
        '    if (nd < 1.0 && vTurf.y > turfNest.y + turfNest.w * mix(0.14, 0.85, smoothstep(0.25, 1.0, nd))) discard;',
        '  }',
        /* The sight line (render.js → sightBall), Home Turf only: the blades
           standing in the line from the eye to the ball are see-through, so
           it is the ground, not the grass, that sets how low the seat may go
           (the owner, 2026-12-16, on a ball in Sveg's rough: "It should make
           geometry see thru instead of limiting. And make the actual ground
           the limit"). A strip `w` wide either side of that line, eye to
           ball, takes every blade above the line from the eye to the ball's
           middle (the nest's y plus a fifth of its w: one ball radius) — so
           nothing between them is cut but what hid it. And only grass over
           one and a half balls tall (shellH against the nest's w), which on
           Home Turf is the rough: Home Turf's fairway stands two ball radii
           tall and its drawn layers sit a hair over the ground the ball
           rests on, so a cut there bared a pale strip behind every tee shot. */
        '  if (bzFloor < 0.5 && turfSight.w > 0.0 && turfNest.w > 0.0 && shellH > turfNest.w * 0.6) {',
        '    vec2 sab = turfSight.xz - turfNest.xz;',
        '    float st = clamp(dot(vTurf.xz - turfNest.xz, sab) / max(dot(sab, sab), 1e-4), 0.0, 1.0);',
        '    float sd = length(vTurf.xz - turfNest.xz - sab * st);',
        '    if (sd < turfSight.w && vTurf.y > mix(turfNest.y + turfNest.w * 0.2, turfSight.y, st)) discard;',
        '  }',
        // No blade over a Home Turf bunker (SAND_TEST).
        SAND_TEST('vTurf'),
        PATH_TURF,
        /* The ball's track (render.js → trackBall): the blades along the
           line it rolled are pressed down — to a third of their height under
           its middle, back to full at the edge of a band a little wider than
           the ball — and stand back up over TRACK_LIFE seconds. What is left
           standing is lit a shade lighter, which is what laid grass does with
           the light. Walked only inside the line's box, and an entry with w
           below zero is a break in the line, not a place. */
        '  float laid = 0.0;',
        '  if (turfTrackW.x > 0.0 && vTurf.x > turfTrackBox.x && vTurf.x < turfTrackBox.z &&',
        '      vTurf.z > turfTrackBox.y && vTurf.z < turfTrackBox.w) {',
        '    float gy = 0.0;',
        '    for (int ti = 0; ti < 15; ti++) {',
        '      vec4 ta = turfTrack[ti], tb = turfTrack[ti + 1];',
        '      if (ta.w < 0.0 || tb.w < 0.0) continue;',
        '      vec2 ab = tb.xz - ta.xz;',
        '      float th = clamp(dot(vTurf.xz - ta.xz, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);',
        '      float td = length(vTurf.xz - ta.xz - ab * th) / turfTrackW.x;',
        '      float tage = turfTrackW.y - mix(ta.w, tb.w, th);',
        // The oldest few entries fade in, so the tail tapers off rather
        // than stopping square where the list runs out.
        '      float tp = smoothstep(0.0, 4.0, float(ti) + th) * (1.0 - smoothstep(0.45, 1.0, td)) * (1.0 - smoothstep(' + (TRACK_LIFE * 0.35).toFixed(3) + ', ' + TRACK_LIFE.toFixed(3) + ', tage));',
        '      if (tp > laid) { laid = tp; gy = mix(ta.y, tb.y, th); }',
        '    }',
        '    if (bzFloor < 0.5 && laid > 0.0 && vTurf.y - gy > shellH * mix(1.0, 0.34, laid)) discard;',
        '  }',
        '  diffuseColor.rgb *= 1.0 + 0.22 * laid;',
        /* The cut-out. With alpha to coverage (render.js, TURF_A2C) the
           height is turned into a ramp one pixel wide centred on the
           threshold — the coverage the blade's edge really has in this
           pixel — rather than a step; whatever is wholly short of it is
           still discarded, so the empty parts of a sheet cost no depth. */
        '#ifdef ALPHATEST',
        '#ifdef TURF_A2C',
        '  float cover = mix(clamp((diffuseColor.a - ALPHATEST) / max(aFw, 0.02) + 0.5, 0.0, 1.0), 1.0, solid);',
        '  if ( cover <= 0.0 ) discard;',
        '  diffuseColor.a = cover;',
        '#else',
        '  if ( diffuseColor.a < ALPHATEST ) discard;',
        '#endif',
        '#endif',
        // Heather or fescue in the rough in play, in the drifts the plants stand in (render-trees.js, wildAt).
        '#ifdef TURF_WILD',
        '  float wd = sin(vTurf.x * 0.31 + 1.9 * sin(vTurf.z * 0.17 + 2.0)) + sin(vTurf.z * 0.27 + 1.7 * sin(vTurf.x * 0.21 + 0.5));',
        '  float wn = turfNoise(vTurf.xz * 2.1 + 5.0) - 0.5;',
        '  float wk = smoothstep(0.35, 1.05, wd + wn * 1.3 + (turf - 0.5) * 0.9);',
        '  diffuseColor.rgb = mix(diffuseColor.rgb, TURF_WILD * (dot(diffuseColor.rgb, vec3(0.30, 0.59, 0.11)) * 3.0 + 0.10) * (0.85 + 0.5 * wn), wk * 0.6);',
        '#endif',
        // The made-up long courses (GRASS.long.patches) drift between lush and
        // dry in broad patches. The strength is in the uniform, so that no
        // layer needs a program of its own. Bent sines rather than another
        // noise, and after the cut-out, so only standing blades pay for it.
        // Lush is darker and cooler; dry gives its colour up towards a
        // yellow green. (Straw proper was brown beside a mown lawn.)
        '  if (turfBiome > 0.05 && turfBiome < 0.5) {',
        '    float drift = sin(vTurf.x * 0.23 + 1.7 * sin(vTurf.z * 0.13 + 1.0)) + sin(vTurf.z * 0.19 + 1.5 * sin(vTurf.x * 0.11 + 4.0));',
        '    float dry = smoothstep(0.28, 0.74, (drift * 0.25 + 0.5) * 0.72 + turf * 0.28);',
        '    vec3 straw = dot(diffuseColor.rgb, vec3(0.30, 0.59, 0.11)) * vec3(0.98, 1.09, 0.60);',
        '    diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * vec3(0.88, 0.88, 0.92), straw, dry * 0.6), turfBiome * 2.0);',
        '    diffuseColor.rgb *= 0.97 + vec3(0.30, 0.27, 0.16) * turfGust(vTurf.xz);',
        '  }'
    ].join('\n');

    /* ── the hills on the horizon ───────────────────────────────────────

       Two lines of GLSL, and they are two lines on purpose.

       The ranges are real geometry (render.js → the hills on the horizon), a
       long way out and lit by nothing: at two hundred units every one of them
       is the same distance from the same sun, so what a light would compute
       per frame is exactly what the build already knows per vertex. Their
       colour — the rock, the snow on the tops, the haze eating the feet, the
       side that faces the sun — is baked into a vertex attribute when the hole
       is built, and this shader's whole job is to not interfere with it.

       Which is why it is a `ShaderMaterial` rather than a Basic one with
       `vertexColors`. The horizon has to *match the sky*, and the sky is a raw
       shader that writes its colours out untouched — no fog, no tone map, no
       encode. A built-in material would take all three on the way to the frame
       buffer and a hill painted the fog's own colour would come out a
       different one from the fog behind it, which is a seam along the exact
       line this whole feature exists to hide. Same treatment, same colour, no
       seam. */

    var RIDGE_VS = [
        'attribute vec3 tint;',
        'varying vec3 vTint;',
        'void main(){',
        '  vTint = tint;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}'
    ].join('\n');

    var RIDGE_FS = [
        'varying vec3 vTint;',
        'void main(){ gl_FragColor = vec4(vTint, 1.0); }'
    ].join('\n');

    /* ── the surround ───────────────────────────────────────────────────

       The ground beyond the course is one enormous mesh with one small
       texture on it, and that is a bargain everywhere except in the one place
       it shows: a tile a few metres across, laid out flat and lit evenly, is
       a grid, and once the eye has found the grid it cannot stop finding it.
       The old plane repeated its 256² rock a hundred and fifty times and read
       as wallpaper from the tee.

       The fix is not a bigger texture — it is a second signal that does not
       share the first one's period. Three octaves of world-space value noise,
       at scales that do not divide into the tiling or into each other, vary
       how bright the ground is and drift it between a warm tint and a cool
       one. The texture keeps supplying the grain; the noise supplies
       everything above the grain, and where a tile edge used to line up with
       its neighbour it now lands in the middle of a patch that does not care
       where the tile is.

       World space, not UV space, is the point: the patches stay put as the
       camera moves and they are the same size on every course, whatever that
       course's surround is tiled at.

       Spliced at `<map_fragment>`, the first moment the texture has been read
       and the last before the light gets hold of the result. */

    /* The mountains behind a drawn long course (render-land.js → addRange):
       what lies where, by height, by how steep the ground is, and by noise. */
    /* Broken rock out of a small picture (textures.js, cragTexture: which way
       the stone faces in red and green, how high it stands in blue), laid on
       from three sides. Folded noise in its place drew marble and walnut.
       Gives the height, and how much more or less sun the stone gets. */
    var CRAG_GLSL = [
        'uniform sampler2D uCrag;',
        'vec2 cragOf(sampler2D pic, vec3 p, vec3 n, vec3 sun) {',
        '  vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;',
        '  vec3 a = texture2D(pic, p.zy).rgb, b = texture2D(pic, p.xz + 0.37).rgb, c = texture2D(pic, p.xy + 0.71).rgb;',
        '  vec3 t = w.x * vec3(0.0, a.yx - 0.5) + w.y * vec3(b.x - 0.5, 0.0, b.y - 0.5) + w.z * vec3(c.xy - 0.5, 0.0);',
        '  t = t.xyz - n * dot(t, n);',
        '  return vec2(dot(w, vec3(a.z, b.z, c.z)), dot(t, sun) * 2.0);',
        '}',
        'vec2 cragRock(vec3 p, vec3 n, vec3 sun) { return cragOf(uCrag, p, n, sun); }'
    ].join('\n');
    // Broad hewn planes, for the made-up courses' stones (render-bushes.js, cragify).
    var HEW_GLSL = [
        'vec3 hewHash(vec3 c) { c = fract(c * vec3(0.1031, 0.1030, 0.0973)); c += dot(c, c.yxz + 33.33); return fract((c.xxy + c.yxx) * c.zyx); }',
        // The lean of the plane this place is on (xyz), running into the next one over a finger's breadth, and how far on the edge it is.
        'vec4 hew(vec3 p) {',
        '  p += 0.07 * sin(p.yzx * 5.0 + 1.3 * p.zxy);',
        '  vec3 o = floor(p - 0.5), sum = vec3(0.0); float all = 1e-6, top = 0.0;',
        '  for (int k = 0; k < 8; k++) {',
        '    float fk = float(k);',
        '    vec3 c = o + vec3(mod(fk, 2.0), mod(floor(fk * 0.5), 2.0), floor(fk * 0.25)), h = hewHash(c + 7.0);',
        '    vec3 v = c + 0.2 + 0.6 * h - p; float w = exp(-75.0 * dot(v, v)) + 1e-9;',
        '    sum += (fract(h * 7.31) - 0.5) * w; all += w; top = max(top, w);',
        '  }',
        '  return vec4(sum / all, 1.0 - top / all);',
        '}'
    ].join('\n');
    var RANGE_VS_HEAD = 'attribute float steep;\nvarying vec4 vRange;\n#ifdef RG_BEDS\nvarying vec3 vRgN;\n#endif\n';
    var RANGE_VS_BODY = [
        '#include <begin_vertex>',
        '\tvRange = vec4( ( modelMatrix * vec4( transformed, 1.0 ) ).xyz, steep );',
        '#ifdef RG_BEDS',
        '\tvRgN = normal;',
        '#endif'
    ].join('\n');
    var RANGE_FS_HEAD = [
        'varying vec4 vRange;',
        '#ifdef RG_BEDS',
        'varying vec3 vRgN;',
        '#endif',
        'uniform vec3 rgRock, rgSnow, rgWood, rgSand;',
        'uniform vec4 rgBands[6];',
        'uniform vec4 rgLine;',
        'uniform float rgDay, rgCarve, rgClear;',
        'uniform vec3 rgSun;',
        LATTICE,
        // Gullies and spurs too small for the mesh, as a height.
        'float rgFold(vec2 p){ return 1.0 - abs(2.0 * latticeNoise(p) - 1.0); }',
        'float rgRelief(vec2 p){ return rgFold(p * 0.11) * 3.2 + rgFold(p * 0.27 + 3.7) * 1.5 + rgFold(p * 0.71 - 8.2) * 0.55; }',
        '#if defined( RG_CRAG ) || defined( RG_CROWNS )',
        CRAG_GLSL,
        'uniform sampler2D uCrowns;',
        '#endif',
        // On a crag the snow stops at the edge of a plane, or its rim is airbrushed.
        '#ifdef RG_CRAG',
        '#define SNOW_LIES 0.455',
        '#else',
        '#define SNOW_LIES 0.4',
        '#endif',
        '#ifdef RG_FIELDS',
        'float rgHash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.85); }',
        '#endif',
        ''
    ].join('\n');
    var RANGE_FS_BODY = [
        '{',
        '  vec2 rp = vRange.xz + vRange.y * vec2(0.34, -0.22);',
        '  float broad = latticeNoise(rp * 0.07) - 0.5;',
        '  float mid = latticeNoise(rp * 0.31 + 9.1) - 0.5;',
        '  float fine = latticeNoise(rp * 1.3 - 4.7) - 0.5;',
        '  float peak = abs(rgLine.w), y = vRange.y;',
        '  float wob = broad * 0.16 + mid * 0.09 + fine * 0.03;',
        '  vec3 hill;',
        '#if defined( RG_CRAG ) || defined( RG_CROWNS )',
        '  vec3 rn = normalize(cross(dFdx(vRange.xyz), dFdy(vRange.xyz))); if (rn.y < 0.0) rn = -rn;',
        // A canyon's far wall is one worn face: by its triangles it was folded paper.
        '#ifdef RG_BEDS',
        '  rn = normalize(vRgN);',
        '#endif',
        '  float sunlit = 0.0;',
        '#endif',
        '#ifdef RG_CRAG',
        /* Broad hewn planes, taller than wide, with a few smaller ones broken out
           of them (textures.planes). The finer picture of rock laid small made
           a whole range look like crumpled foil. */
        '  vec3 cp = vRange.xyz * vec3(0.0165, 0.0095, 0.0165) + vec3(broad, mid * 0.6, -broad) * 0.05;',
        '  vec2 big = cragRock(cp, rn, rgSun), small = cragRock(cp.zyx * 2.7 + 0.3, rn.zyx, rgSun.zyx);',
        '  float high = big.x * 0.72 + small.x * 0.28, lit3 = big.y * 0.95 + small.y * 0.32;',
        '#endif',
        '  if (rgLine.w < 0.0) {',
        // Bedded rock: level, a little warped, and a shade darker on the risers.
        '    float at = y + peak * wob * 0.22;',
        '    hill = rgBands[0].rgb;',
        '    for (int i = 1; i < 6; i++) hill = mix(hill, rgBands[i].rgb, smoothstep(-0.12, 0.12, at - rgBands[i].w));',
        '    hill *= mix(0.88, 1.05, smoothstep(0.6, 0.9, vRange.w)) * (1.0 + mid * 0.16 + fine * 0.12);',
        '#ifdef RG_BEDS',
        // Layers of uneven depth, dying out along the wall, each lit on its lip and dark under the next.
        '    float lay = at * 0.62 + 1.7 * latticeNoise(vec2(at * 0.33, 4.0)) + 0.5 * latticeNoise(vRange.xz * 0.06), bedN = floor(lay), ledge = lay - bedN;',
        '    float runs = smoothstep(0.34, 0.60, latticeNoise(vRange.xz * 0.075 + bedN * 13.7)), face = 1.0 - smoothstep(0.80, 0.96, rn.y);',
        '    hill *= 1.0 + face * runs * (0.12 * smoothstep(0.45, 0.95, ledge) - 0.26 * (1.0 - smoothstep(0.0, 0.30, ledge)));',
        '    hill *= 0.84 + 0.30 * high; lit3 *= 0.75;',
        '#endif',
        '  } else {',
        '    float flat_ = vRange.w + mid * 0.14 + fine * 0.1;',
        '    hill = rgRock * (0.98 + broad * 0.3 + mid * 0.22 + fine * 0.14);',
        '#ifdef RG_CRAG',
        // Dark in the clefts; and the snow lies in the lee of the ribs, on faces not quite steep enough to shed it.
        '    hill *= 0.70 + 0.52 * high;',
        '    flat_ += (0.5 - high) * 0.75;',
        '#else',
        // Steep rock is cracked down the fall of it, in light and dark ribs.
        '    float along = vRange.x * 0.8 + vRange.z * 0.6, across = vRange.z * 0.8 - vRange.x * 0.6;',
        '    float ribs = latticeNoise(vec2(along * 0.55 + mid, y * 0.09)) + latticeNoise(vec2(across * 0.55 - mid, y * 0.09 + 5.0));',
        '    ribs += 0.5 * (latticeNoise(vec2(along * 1.7, y * 0.22 + 3.0)) + latticeNoise(vec2(across * 1.7, y * 0.22)));',
        '    float crag = 1.0 - smoothstep(0.35, 0.62, vRange.w);',
        '    hill *= mix(1.0, 0.55 + 0.3 * ribs, crag);',
        '#endif',
        // A farmed hill: fields in crooked rows, a colour to each, with a dark hedge or a wall between.
        '#ifdef RG_FIELDS',
        '    vec2 fp = vRange.xz + (vec2(latticeNoise(vRange.xz * 0.028), latticeNoise(vRange.zx * 0.031 + 7.0)) - 0.5) * 22.0;',
        '    fp = vec2(fp.x * 0.86 + fp.y * 0.51, fp.y * 0.86 - fp.x * 0.51);',
        '    float row = floor(fp.y / 7.5), wide = 9.0 + 10.0 * rgHash(vec2(row, 3.0)), along0 = fp.x / wide + rgHash(vec2(row, 1.0));',
        '    vec2 cell = vec2(floor(along0), row), ed = vec2(fract(along0), fract(fp.y / 7.5));',
        '    ed = min(ed, 1.0 - ed) * vec2(wide, 7.5);',
        '    float kind = rgHash(cell), edge = min(ed.x, ed.y), px = fwidth(vRange.x) + fwidth(vRange.z);',
        '    vec3 sward = kind < 0.34 ? vec3(0.36, 0.50, 0.18) : kind < 0.56 ? vec3(0.23, 0.38, 0.15) : kind < 0.72 ? vec3(0.56, 0.55, 0.27) : kind < 0.82 ? vec3(0.62, 0.54, 0.30) : kind < 0.88 ? vec3(0.42, 0.34, 0.23) : vec3(0.33, 0.47, 0.22);',
        '    float open_ = smoothstep(0.30, 0.52, (y - rgLine.y) / peak + wob * 1.5);',
        '    vec3 farm = sward * (0.92 + mid * 0.22 + fine * 0.16);',
        '    float hedge = 1.0 - smoothstep(0.38, 0.62 + min(px, 0.9), edge + fine * 0.3);',
        '    farm = mix(farm, rgWood * (0.5 + 0.6 * (fine + 0.5)), hedge * (0.65 + 0.35 * smoothstep(-0.25, 0.1, mid)));',
        '    hill = mix(farm, hill, open_);',
        '#endif',
        // A fell: heather in patches over the grass, and grey rock through it where it is steep.
        '#ifdef RG_MOOR',
        '    float ling = smoothstep(-0.05, 0.12, mid * 1.2 + broad * 0.4 + fine * 0.8);',
        '    vec3 sedge = mix(vec3(0.34, 0.38, 0.20), vec3(0.47, 0.42, 0.25), clamp(broad + fine + 0.5, 0.0, 1.0));',
        '    hill = mix(sedge, mix(rgRock * vec3(0.80, 0.56, 0.72), vec3(0.30, 0.23, 0.17), clamp(fine * 1.6 + 0.35 - mid, 0.0, 0.8)), ling * 0.92) * (0.84 + 0.5 * (fine + 0.5) * 0.7);',
        '    vec2 ro = cragRock(vRange.xyz * 0.034 + vec3(broad, mid, -broad) * 0.05, rn, rgSun);',
        '    float bare = smoothstep(0.02, 0.13, (0.86 - vRange.w) * 1.5 + broad * 0.5 + (ro.x - 0.5) * 0.35 + 0.3 * (y - rgLine.y) / peak - 0.15);',
        '    hill = mix(hill, vec3(0.36, 0.35, 0.37) * (0.55 + 0.85 * ro.x), bare);',
        '    sunlit = ro.y * bare;',
        '#endif',
        // The woods thin out towards their top instead of stopping.
        '    float wood = (1.0 - smoothstep(-0.05, 0.05, (y - rgLine.y) / peak + wob)) * smoothstep(0.5, 0.64, flat_);',
        '#ifdef RG_JUNGLE',
        // Forest up to the treeline, crown by crown, and bare rock only where it is too steep for a tree.
        '    wood = smoothstep(0.30, 0.42, vRange.w + mid * 0.2 + fine * 0.1) * (1.0 - smoothstep(-0.05, 0.05, (y - rgLine.y) / peak + wob));',
        '    vec2 tops = cragOf(uCrowns, vRange.xyz * 0.085 + vec3(mid, fine, -mid) * 0.05, rn, rgSun);',
        '    vec3 leafy = rgWood * mix(vec3(0.78, 0.92, 1.0), vec3(1.55, 1.32, 0.8), clamp(0.5 + broad * 1.1 + mid * 0.7, 0.0, 1.0));',
        '    hill = mix(hill, leafy * (0.34 + 1.0 * tops.x), wood);',
        '    lit3 = mix(lit3, tops.y * 1.1, wood);',
        '#elif defined( RG_CROWNS )',
        '    #ifdef RG_FIELDS',
        '    wood = max(wood * smoothstep(-0.02, 0.16, broad + mid * 0.5), (1.0 - open_) * smoothstep(0.86, 0.87, kind) * smoothstep(0.1, 0.5, edge));',
        '    #endif',
        '    vec2 tops = cragOf(uCrowns, vRange.xyz * 0.085 + vec3(mid, fine, -mid) * 0.05, rn, rgSun);',
        '    hill = mix(hill, rgWood * mix(vec3(0.82, 0.92, 0.95), vec3(1.5, 1.3, 0.85), clamp(0.5 + broad * 1.1 + mid * 0.7, 0.0, 1.0)) * (0.40 + 1.0 * tops.x), wood);',
        '    sunlit = mix(sunlit, tops.y, wood);',
        '#else',
        '    hill = mix(hill, rgWood * (1.0 + mid * 0.34 + fine * 0.3), wood);',
        '#endif',
        '    float snow = smoothstep(-0.012, 0.03, (y - rgLine.x) / peak + wob) * smoothstep(SNOW_LIES, 0.5, flat_ + 0.3 * (y - rgLine.x) / peak);',
        '    hill = mix(hill, rgSnow * (0.98 + fine * 0.05), snow);',
        '    hill = mix(hill, rgSand * (1.0 + fine * 0.08), 1.0 - smoothstep(-0.15, 0.15, y - rgLine.z - broad * 1.2 - mid * 0.6));',
        '  }',
        // The slope of that height along the light: the side towards the sun is bright, the other in shade.
        '#ifdef RG_CRAG',
        '  hill *= 1.0 + rgCarve * clamp(lit3, -0.55, 0.45) * (0.4 + 0.6 * (1.0 - smoothstep(0.75, 0.97, vRange.w)));',
        '#else',
        '  vec2 sunward = rgSun.xz / max(length(rgSun.xz), 0.2);',
        // Hardly any height in it, so on a steep face the gullies run down the fall.
        '  vec2 gp = vRange.xz + vRange.y * vec2(0.24, -0.20) + vec2(broad, -broad) * 3.0 + vec2(-mid, mid) * 1.8;',
        '  float carved = (rgRelief(gp) - rgRelief(gp + sunward * 0.9)) * (0.35 + 0.65 * (1.0 - smoothstep(0.75, 0.97, vRange.w)));',
        '  hill *= 1.0 + rgCarve * clamp(carved * 0.62, -0.42, 0.34);',
        '  #ifdef RG_CROWNS',
        '  hill *= 1.0 + 0.9 * clamp(sunlit, -0.5, 0.45);',
        '  #endif',
        '#endif',
        '  diffuseColor.rgb *= hill;',
        '}'
    ].join('\n');

    // By day a far hill goes blue before it goes pale, as the ridges behind it do.
    var RANGE_FS_FOG = [
        '#ifdef USE_FOG',
        '	float rgAir = smoothstep(fogNear, fogFar, fogDepth) * rgClear;',
        '	vec3 rgBlue = mix(vec3(1.0), vec3(0.60, 0.76, 0.93), rgDay * smoothstep(max(rgLine.z, -20.0), max(rgLine.z, -20.0) + 6.0, vRange.y));',
        '	gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * rgBlue, rgAir * (1.0 - 0.25 * rgDay));',
        '#endif'
    ].join('\n');

    var SUR_VS_HEAD = 'varying vec3 vSur;\n';
    var SUR_VS_BODY = [
        '#include <begin_vertex>',
        '\tvSur = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;'
    ].join('\n');

    var SUR_FS_HEAD = [
        'varying vec3 vSur;',
        LATTICE,
        'float surNoise(vec2 p){ return latticeNoise(p); }',
        '#ifdef MEADOW',
        'uniform sampler2D uPast, uMeadTile; uniform vec4 uPastBox; uniform vec3 uMeadRough;',
        '#endif',
        ''
    ].join('\n');

    var SUR_FS_BODY = [
        '#include <map_fragment>',
        // Roughly fifty metres, twelve, and three: the widest is the one that
        // breaks the tiling, the middle is what makes the ground look like
        // country, and the finest is there so the near field is not a smooth
        // wash under the player's feet.
        '	float sBig = surNoise(vSur.xz * 0.021);',
        '	float sMid = surNoise(vSur.xz * 0.085);',
        '	float sFine = surNoise(vSur.xz * 0.34);',
        '	float sN = sBig * 0.52 + sMid * 0.31 + sFine * 0.17;',
        '	diffuseColor.rgb *= 0.74 + 0.54 * sN;',
        // Ground is never one colour: dry patches run warm and the hollows
        // between them run cool. Two percent either way is enough — any more
        // and a rock course starts looking like it is under a disco light.
        '	diffuseColor.rgb *= mix(vec3(1.05, 1.01, 0.93), vec3(0.93, 0.97, 1.04),',
        '		smoothstep(0.30, 0.76, sBig * 0.7 + sMid * 0.3));',
        /* A made-up long course's country is meadow (render-land.js): the
           country's colour without its rock, the rough's by the line, and
           grass over both, in two sizes so it does not tile. */
        '#ifdef MEADOW',
        '	vec4 mdA = texture2D(uMeadTile, vSur.xz * 1.05);',
        '	vec4 mdB = texture2D(uMeadTile, mat2(0.80, 0.60, -0.60, 0.80) * vSur.xz * 0.29);',
        '	float mdPast = texture2D(uPast, (vSur.xz - uPastBox.xy) * uPastBox.zw).r * 16.0 - 2.0;',
        '	float mdK = smoothstep(0.0, 9.0, mdPast + (mdB.r - 0.5) * 5.0 + (sFine - 0.5) * 6.0);',
        '	vec3 mdFar = texture2D(map, vUv, 8.0).rgb * (0.70 + 0.42 * sN);',
        '	vec3 mdNear = uMeadRough * (0.96 + 0.22 * sFine);',
        // …and its lush and dry (turfBiome), from the same sines.
        '	float mdD = sin(vSur.x * 0.23 + 1.7 * sin(vSur.z * 0.13 + 1.0)) + sin(vSur.z * 0.19 + 1.5 * sin(vSur.x * 0.11 + 4.0));',
        '	mdD = smoothstep(0.28, 0.74, (mdD * 0.25 + 0.5) * 0.72 + mdB.r * 0.28);',
        '	mdNear = mix(mdNear, mix(mdNear * vec3(0.88, 0.88, 0.92), dot(mdNear, vec3(0.30, 0.59, 0.11)) * vec3(0.98, 1.09, 0.60), mdD * 0.6), 0.8);',
        '	diffuseColor.rgb = mix(mdNear, mix(mdFar, mdNear, 0.2), mdK);',
        '#ifdef TURF_WILD',        // the wild patches run on over the line, as in the turf
        '	float mdW = smoothstep(0.35, 1.05, sin(vSur.x * 0.31 + 1.9 * sin(vSur.z * 0.17 + 2.0)) + sin(vSur.z * 0.27 + 1.7 * sin(vSur.x * 0.21 + 0.5)) + (sFine - 0.5) * 0.9);',
        '	diffuseColor.rgb = mix(diffuseColor.rgb, TURF_WILD * (dot(diffuseColor.rgb, vec3(0.30, 0.59, 0.11)) * 3.0 + 0.10), mdW * 0.6 * (1.0 - 0.6 * mdK));',
        '#endif',
        '	diffuseColor.rgb *= 0.48 + 0.62 * mdA.r + 0.46 * mdB.r;',
        '	diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.35, 1.16, 0.80), smoothstep(0.4, 0.8, mdA.b) * smoothstep(0.35, 0.7, sMid) * 0.3);',
        '#endif'
    ].join('\n');

    /* The real land past a real course (render-horizon.js): the surround's own
       noise, crowns on what is wooded, and air by how far off a thing really
       is, since it is drawn much nearer. `vLand` is wood, water, air. Far
       hills go blue before they go pale. */
    var LAND_FS_BODY = [
        '	float lBig = surNoise(vSur.xz * 0.05);',
        '	float lMid = surNoise(vSur.xz * 0.23 + vSur.y * 0.4);',
        '	float lFine = surNoise(vec2(vSur.x + vSur.z, vSur.y * 1.6 + vSur.x - vSur.z) * 0.9);',
        '	float lLeaf = surNoise(vec2(vSur.x - vSur.z, vSur.y * 1.6 + vSur.x + vSur.z) * 2.1);',
        '	diffuseColor.rgb *= mix(0.80 + 0.26 * lBig + 0.16 * lMid, 0.30 + 0.30 * lBig + 0.50 * lFine + 0.62 * lLeaf, vLand.x);',
        '	diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.46, 0.58), vLand.y * 0.6);'
    ].join('\n');
    var LAND_FS_NEAR = [
        '',
        '	vec3 lnA = texture2D(soilMap, vSur.xz * 5.3).rgb - 0.5;',
        '	vec3 lnB = texture2D(soilMap, mat2(0.80, 0.60, -0.60, 0.80) * vSur.xz * 1.9).rgb - 0.5;',
        '	vec3 lnC = texture2D(soilMap, mat2(0.28, 0.96, -0.96, 0.28) * vSur.xz * 0.19).rgb - 0.5;',
        '	float lnK = 1.0 - vLand.y;',
        '	diffuseColor.rgb *= 1.0 + lnK * (lnA.r * 0.8 + lnB.r * 0.45 + lnC.r * 0.2);',
        '	diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.45, 1.18, 1.05), lnK * (1.0 - vLand.x) * 0.7 * smoothstep(-0.05, 0.35, lnC.r + lnB.r * 0.6));'
    ].join('\n');
    var LAND_FS_FOG = [
        '#ifdef USE_FOG',
        '	float lAir = max(vLand.z, smoothstep(fogNear, fogFar, fogDepth));',
        '	gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * mix(vec3(0.74, 0.86, 0.98), vec3(1.0), smoothstep(0.35, 0.95, lAir)), lAir);',
        '#endif'
    ].join('\n');

    /* ── the black hole ─────────────────────────────────────────────────

       One shader for the three things in the game that eat a ball (v1.129.0):
       the mouth of a pipe, the hole that opens in the sky over its exit to
       let the ball back out, and a gravity well. The look is the one the
       owner liked in Cargo Lander's (cargo-lander/render/shaders.js, the
       gravity-well quad and the lensing in its post pass), carried over into
       a world with a camera that walks round it:

         · **an event horizon** — black, and opaque, so whatever is behind it
           is simply gone, ball included. Its edge is a thin photon ring, the
           one sharp line in the picture, so the size of the thing reads at
           any distance.
         · **an accretion disc** — value noise sampled round a circle, so it
           has no seam where the angle wraps, in a frame that turns faster the
           nearer the middle it is (the inside of a disc out-orbits the
           outside) and is wound by the log of the radius, so the streaks come
           out as spiral arms rather than spokes. White-hot at the horizon,
           `hot` through the bright band at `ring`, `cool` at the rim.
         · **rings feeding in** — Cargo Lander's "shrinking circles": a
           fract() of log radius plus time, so a ring keeps its spacing in
           proportion as it closes, brighter the nearer it gets.
         · **the pull** — the disc darkens what it is laid over, deepest at
           the middle (`shade`), which on the ground reads as the floor
           falling away into it. The bending of what is *behind* it is not in
           here at all: a shader cannot see behind itself. That is postfx.js
           (`lens`), which has the finished picture to bend.

       Written premultiplied — the colour is light added, the alpha is how
       much of the scene behind is put out — so one draw both darkens and
       glows, and the material is blended ONE, ONE_MINUS_SRC_ALPHA.

       `vP` is the quad's own coordinate, −1..1, so 1 is the edge of the
       effect whatever `size` (the world radius) is. `FACING` turns the quad
       to the camera — the sky portal and the glow round a well's core —
       and without it the quad lies wherever its mesh puts it, which for the
       mouth and the well's disc is flat on the ground. `open` grows the
       whole thing from a point, which is how the sky portal opens. */
    var BLACKHOLE_VS = [
        'uniform float size;',
        'varying vec2 vP;',
        'void main(){',
        '  vP = position.xy;',
        '#ifdef FACING',
        // Set back along the view ray by most of its own radius, scaled up to
        // match, so it looks exactly the same size and stands *behind* what is
        // at its middle: a ball leaving the portal comes out in front of it
        // rather than through the black.
        '  vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
        '  float dv = length(mv.xyz), kv = (dv + size * 0.6) / max(dv, 0.001);',
        '  mv.xyz *= kv;',
        '  mv.xy += position.xy * size * kv;',
        '  gl_Position = projectionMatrix * mv;',
        '#else',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position.xy * size, 0.0, 1.0);',
        '#endif',
        '}'
    ].join('\n');

    var BLACKHOLE_FS = [
        'uniform float time, open, hor, ring, feed, shade, gulp, spin, beam, rim;',
        'uniform vec3 hot, cool;',
        'varying vec2 vP;',

        'float bhHash(vec2 p){',
        '  p = fract(p * vec2(123.34, 456.21));',
        '  p += dot(p, p + 45.32);',
        '  return fract(p.x * p.y);',
        '}',
        'float bhNoise(vec2 p){',
        '  vec2 i = floor(p), f = fract(p);',
        '  vec2 u = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(bhHash(i), bhHash(i + vec2(1.0, 0.0)), u.x),',
        '             mix(bhHash(i + vec2(0.0, 1.0)), bhHash(i + vec2(1.0, 1.0)), u.x), u.y);',
        '}',

        'void main(){',
        '  float o = max(open, 0.001);',
        '  vec2 p = vP / o;',
        '  float r = length(p);',
        '  if (r >= 1.0) discard;',
        '  float a = atan(p.y, p.x);',
        '  float lr = log(r + 0.0001);',
        // Constant angular speed + fixed radial twist, so long sessions never
        // over-wind the spiral into Moiré rings; a gulp spins the lot up.
        '  float w = spin * time * (0.85 + gulp * 1.6);',
        '  float ang = a + w + spin * (lr * 2.0 + 0.75 / (r * 3.0 + 0.3));',
        '  vec2 c = vec2(cos(ang), sin(ang));',
        '  float n = bhNoise(c * (2.5 + r * 5.0) + 7.3) * 0.62 + bhNoise(c * (6.0 + r * 12.0) - 3.1) * 0.38;',
        '  float arms = 0.5 + 0.5 * sin(3.0 * a + spin * (lr * 6.0 - time * 2.2));',
        // The disc: nothing inside the horizon, the bright band at `ring`, a
        // long fall-off to the rim.
        '  float inner = smoothstep(hor * 0.98, ring, r);',
        '  float outer = 1.0 - smoothstep(ring, 1.0, r);',
        '  float disc = inner * outer * outer;',
        '  float glow = disc * (0.18 + 1.25 * n * n * (0.45 + 0.55 * arms));',
        // Rings feeding in: as the clock runs a constant phase means a
        // smaller radius, so they close on the middle.
        '  float fc = fract(lr * 2.4 + time * 0.85);',
        '  float fr = smoothstep(0.6, 0.8, fc) * (1.0 - smoothstep(0.8, 1.0, fc));',
        // With `rim` they hold their light out to the edge rather than
        // fading with the disc, because on a well the edge is the news.
        '  glow += fr * feed * mix(pow(1.0 - r, 1.4), 0.4, rim) * smoothstep(hor, hor * 1.6, r);',
        // The photon ring, the one hard edge.
        '  float ph = (r - hor * 1.05) / (0.02 + 0.01 * gulp);',
        '  glow += exp(-ph * ph) * (1.3 + gulp * 1.5);',
        // One side of a disc that is coming at you is brighter than the side
        // going away; on the ground it turns with the disc.
        '  glow *= 1.0 + beam * cos(a - w * 0.25 - 0.7);',
        '  glow *= 1.0 + gulp * 0.9;',
        '  float heat = 1.0 - smoothstep(hor, 1.0, r);',
        '  vec3 col = mix(cool, hot, smoothstep(0.15, 0.75, heat));',
        '  col = mix(col, vec3(1.25, 1.12, 1.0), smoothstep(0.82, 1.0, heat) * 0.7);',
        '  float hole = 1.0 - smoothstep(hor * 0.9, hor, r);',
        '  float edge = 1.0 - smoothstep(0.78, 1.0, r);',
        '  float fade = smoothstep(0.0, 0.3, open);',
        '  vec3 rgb = col * glow * (1.0 - hole) * edge * fade;',
        // A well's reach (render.js `wellReach`): a faint line where the
        // pull falls to a tenth of g, outside the fade so it holds its own.
        '  float rl = (r - 0.93) / 0.03;',
        '  rgb += cool * rim * exp(-rl * rl) * (0.75 + 0.25 * sin(a * 6.0 - time * spin)) * fade;',
        '  float alpha = max(hole, shade * pow(1.0 - r, 1.3) * edge) * fade;',
        '  gl_FragColor = vec4(rgb, clamp(alpha, 0.0, 1.0));',
        '}'
    ].join('\n');

    /* ── golf ball cosmetics & geodesic dimples ──────────────────────────────

       Every dimpled ball uses analytic 492-point icosahedral geodesic math in
       object space (`vGbObj`) instead of an equirectangular UV bump map, so
       there is zero pole pinching and razor-sharp rim shading up close.

       Base Tour, real-life inspired prints, camo and animated surface FX ride on
       MeshPhongMaterial via `onBeforeCompile` so they inherit course lighting,
       shadows and fog automatically. Translucent Crystal Glass and Singularity
       use dedicated ShaderMaterials so they can ray-trace an inner core,
       Fresnel sky reflections and gravitational accretion rings. */

    var GB_HASH_FN = [
        'float gbHash(vec3 p) {',
        '  p = fract(p * vec3(127.1, 311.7, 74.7));',
        '  p += dot(p, p.yzx + 19.19);',
        '  return fract((p.x + p.y) * p.z);',
        '}'
    ].join('\n');
    var GB_NOISE_FN = [
        'float gbNoise(vec3 p) {',
        '  vec3 i = floor(p); vec3 f = fract(p);',
        '  f = f * f * (3.0 - 2.0 * f);',
        '  return mix(',
        '    mix(mix(gbHash(i), gbHash(i + vec3(1.0, 0.0, 0.0)), f.x),',
        '        mix(gbHash(i + vec3(0.0, 1.0, 0.0)), gbHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),',
        '    mix(mix(gbHash(i + vec3(0.0, 0.0, 1.0)), gbHash(i + vec3(1.0, 0.0, 1.0)), f.x),',
        '        mix(gbHash(i + vec3(0.0, 1.0, 1.0)), gbHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),',
        '    f.z);',
        '}'
    ].join('\n');
    var GB_FBM_FN = [
        'float gbFbm(vec3 p) {',
        '  float v = 0.55 * gbNoise(p);',
        '  v += 0.30 * gbNoise(p * 2.07 + 3.1);',
        '  v += 0.15 * gbNoise(p * 4.31 + 7.4);',
        '  return v;',
        '}'
    ].join('\n');
    var GB_DIMPLE_ONLY_FN = [
        /* One dimple, worked out where it is drawn. The 492 dimple centres are
           a frequency-7 geodesic grid on the icosahedron; folding into the
           positive octant (the icosahedron is symmetric in all three planes)
           leaves four candidate faces, then the grid triangle under the point
           gives three candidate centres, and the nearest of those is the
           dimple. Every face is wound the same way: the central one used to be
           wound backwards, its barycentric sum came out negative, and eight of
           the twenty faces were drawn smooth.

           A dimple is a shallow spherical dish: slope grows with distance
           from its centre and stops at a crisp rim. Its radius is just under
           half the distance to its nearest neighbour, read off how far its
           flat grid point stood from the centre (only eight distances occur),
           so they pack nearly edge to edge in the mix of sizes a real cover
           has. `fwidth` says how much ball one pixel covers: the rim softens
           to it, and once a pixel covers more than about half a dimple the
           relief fades to its average shade instead of shimmering — and a
           ball that small skips the search entirely. */
        'void gbDimple(vec3 p, out vec3 gradObj, out float depth) {',
        '  float fw = length(fwidth(p));',
        '  gradObj = vec3(0.0);',
        '  depth = 0.28;',
        '  if (fw > 0.05) return;',
        '  vec3 s = vec3(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0, p.z < 0.0 ? -1.0 : 1.0);',
        '  vec3 q = abs(p);',
        '  float d0 = dot(q, vec3(0.57735027));',
        '  float d1 = dot(q, vec3(0.93417236, 0.35682209, 0.0));',
        '  float d2 = dot(q, vec3(0.0, 0.93417236, 0.35682209));',
        '  float d3 = dot(q, vec3(0.35682209, 0.0, 0.93417236));',
        '  vec3 V0 = vec3(0.0, 0.52573111, 0.85065081);',
        '  vec3 V1 = vec3(0.52573111, 0.85065081, 0.0);',
        '  vec3 V2 = vec3(0.85065081, 0.0, 0.52573111);',
        '  vec3 A = V0; vec3 B = V2; vec3 C = V1;',
        '  if (d1 >= d0 && d1 >= d2 && d1 >= d3) {',
        '    A = V1; B = V2; C = vec3(0.85065081, 0.0, -0.52573111);',
        '  } else if (d2 >= d0 && d2 >= d1 && d2 >= d3) {',
        '    A = V0; B = V1; C = vec3(-0.52573111, 0.85065081, 0.0);',
        '  } else if (d3 >= d0 && d3 >= d1 && d3 >= d2) {',
        '    A = V2; B = V0; C = vec3(0.0, -0.52573111, 0.85065081);',
        '  }',
        '  vec3 bc = vec3(dot(q, cross(B, C)), dot(q, cross(C, A)), dot(q, cross(A, B)));',
        '  bc *= 7.0 / max(bc.x + bc.y + bc.z, 1e-5);',
        '  vec3 fl = floor(bc);',
        '  float rem = 7.0 - (fl.x + fl.y + fl.z);',
        '  float up = step(1.5, rem);',
        '  vec3 o1 = mix(vec3(1.0, 0.0, 0.0), vec3(0.0, 1.0, 1.0), up);',
        '  vec3 o2 = mix(vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 1.0), up);',
        '  vec3 o3 = mix(vec3(0.0, 0.0, 1.0), vec3(1.0, 1.0, 0.0), up);',
        '  if (rem < 0.5) o1 = vec3(0.0);',
        '  if (rem > 2.5) o1 = vec3(1.0);',
        '  mat3 M = mat3(A, B, C);',
        '  vec3 g1 = M * (fl + o1); vec3 g2 = M * (fl + o2); vec3 g3 = M * (fl + o3);',
        '  float L1 = length(g1); float L2 = length(g2); float L3 = length(g3);',
        '  float l1 = dot(q, g1) / L1; float l2 = dot(q, g2) / L2; float l3 = dot(q, g3) / L3;',
        '  vec3 g = g1; float L = L1; float lb = l1;',
        '  if (l2 > lb) { g = g2; L = L2; lb = l2; }',
        '  if (l3 > lb) { g = g3; L = L3; lb = l3; }',
        '  L /= 7.0;',
        '  float nn = L < 0.806 ? 0.1816 : L < 0.820 ? 0.1735 : L < 0.840 ? 0.1648 : L < 0.860 ? 0.1707 : L < 0.873 ? 0.1520 : L < 0.905 ? 0.1566 : 0.1377;',
        '  float rad = nn * 0.485;',
        '  vec3 dCenter = s * (g / (L * 7.0));',
        '  vec3 off = p - dCenter;',
        '  float r = length(off) / rad;',
        '  float px = fw / rad;',
        '  float edge = 1.0 - smoothstep(1.0 - max(0.07, px * 1.2), 1.0, r);',
        '  float fade = 1.0 - smoothstep(0.30, 0.65, px);',
        '  vec3 tanOut = off - dCenter * dot(off, dCenter);',
        '  gradObj = tanOut / rad * (0.62 * edge * fade);',
        '  depth = mix(0.28, (1.0 - r * r) * edge, fade);',
        '}'
    ].join('\n');
    var GB_DIMPLE_FN = [GB_HASH_FN, GB_NOISE_FN, GB_FBM_FN, GB_DIMPLE_ONLY_FN].join('\n');

    var BALL_VS_HEAD = [
        'varying vec3 vGbObj;',
        'varying vec3 vGbX;',
        'varying vec3 vGbY;',
        'varying vec3 vGbZ;',
        ''
    ].join('\n');

    var BALL_VS_BODY = [
        '#include <begin_vertex>',
        '  vGbObj = normalize(position);',
        '  vGbX = normalize(normalMatrix * vec3(1.0, 0.0, 0.0));',
        '  vGbY = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));',
        '  vGbZ = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));'
    ].join('\n');

    var GB_FS_DECLS = [
        'uniform float uGbTime;',
        'uniform int uGbMode;',
        'uniform vec3 uGbTint;',
        'uniform vec3 uGbSunDir;',
        'uniform vec3 uGbSkyTop;',
        'varying vec3 vGbObj;',
        'varying vec3 vGbX;',
        'varying vec3 vGbY;',
        'varying vec3 vGbZ;'
    ].join('\n');
    var GB_SPECTRUM_FN = [
        'vec3 gbSpectrum(float t) {',
        '  return 0.52 + 0.48 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));',
        '}'
    ].join('\n');
    var GB_ICODOTS_FN = [
        'float gbIcoDots(vec3 p, float scale, float sharp) {',
        '  vec3 a = abs(p);',
        '  float d = 0.0;',
        '  vec3 i0 = vec3(0.0, 0.525731, 0.850651);',
        '  vec3 i1 = vec3(0.525731, 0.850651, 0.0);',
        '  vec3 i2 = vec3(0.850651, 0.0, 0.525731);',
        '  d = max(d, dot(a, i0)); d = max(d, dot(a, i1)); d = max(d, dot(a, i2));',
        '  return smoothstep(scale - sharp, scale + sharp, d);',
        '}'
    ].join('\n');
    var GB_PENTAGON_FN = [
        'float gbPentagonMask(vec3 p, float rad) {',
        // Symmetric 12-vertex dodecahedron/icosahedron vertices -> flat pentagon faces via abs + plane symmetry!
        '  vec3 q = abs(p);',
        '  vec3 v0 = vec3(0.0, 0.525731, 0.850651);',
        '  vec3 v1 = vec3(0.525731, 0.850651, 0.0);',
        '  vec3 v2 = vec3(0.850651, 0.0, 0.525731);',
        '  float d0 = dot(q, v0); float d1 = dot(q, v1); float d2 = dot(q, v2);',
        '  vec3 ax = v0; vec3 uA = vec3(1.0, 0.0, 0.0); vec3 uB = vec3(0.0, 0.850651, -0.525731);',
        '  if (d1 >= d0 && d1 >= d2) { ax = v1; uA = vec3(0.0, 0.0, 1.0); uB = vec3(0.850651, -0.525731, 0.0); }',
        '  else if (d2 >= d0 && d2 >= d1) { ax = v2; uA = vec3(0.0, 1.0, 0.0); uB = vec3(-0.525731, 0.0, 0.850651); }',
        '  vec2 loc = vec2(dot(q, uA), dot(q, uB));',
        '  float ang = atan(loc.y, loc.x);',
        '  float sec = mod(ang + 0.6283185, 1.256637) - 0.6283185;',
        '  float poly = length(loc) * cos(sec) / 0.809017;',
        '  return 1.0 - smoothstep(rad - 0.015, rad + 0.015, poly);',
        '}'
    ].join('\n');
    var GB_BUCKY_FN = [
        // The football's truncated icosahedron: which face a direction lands
        // on is the face plane its ray meets first (dot / plane distance), the
        // pentagons' planes a little further out than the hexagons'. Folded
        // to the positive octant, each base centre is tried with each sign
        // flipped too, so faces across a fold plane still meet at a seam.
        'void gbBk(vec3 q, vec3 n, float inv, float pent, inout float b1, inout float b2, inout float bp) {',
        '  float s = dot(q, n) * inv;',
        '  if (s > b1) { b2 = b1; b1 = s; bp = pent; } else if (s > b2) { b2 = s; }',
        '}',
        'void gbBk4(vec3 q, vec3 n, float inv, float pent, inout float b1, inout float b2, inout float bp) {',
        '  gbBk(q, n, inv, pent, b1, b2, bp);',
        '  if (n.x > 0.0) gbBk(q, n * vec3(-1.0, 1.0, 1.0), inv, pent, b1, b2, bp);',
        '  if (n.y > 0.0) gbBk(q, n * vec3(1.0, -1.0, 1.0), inv, pent, b1, b2, bp);',
        '  if (n.z > 0.0) gbBk(q, n * vec3(1.0, 1.0, -1.0), inv, pent, b1, b2, bp);',
        '}',
        'vec2 gbBucky(vec3 p) {', // x: gap to the nearest seam, y: 1 on a pentagon
        '  vec3 q = abs(p);',
        '  float b1 = -1.0, b2 = -1.0, bp = 0.0;',
        '  float ip = 1.0 / 2.32744, ih = 1.0 / 2.26728;',
        '  gbBk4(q, vec3(0.0, 0.525731, 0.850651), ip, 1.0, b1, b2, bp);',
        '  gbBk4(q, vec3(0.525731, 0.850651, 0.0), ip, 1.0, b1, b2, bp);',
        '  gbBk4(q, vec3(0.850651, 0.0, 0.525731), ip, 1.0, b1, b2, bp);',
        '  gbBk4(q, vec3(0.57735), ih, 0.0, b1, b2, bp);',
        '  gbBk4(q, vec3(0.356822, 0.0, 0.934172), ih, 0.0, b1, b2, bp);',
        '  gbBk4(q, vec3(0.934172, 0.356822, 0.0), ih, 0.0, b1, b2, bp);',
        '  gbBk4(q, vec3(0.0, 0.934172, 0.356822), ih, 0.0, b1, b2, bp);',
        '  return vec2(b1 - b2, bp);',
        '}'
    ].join('\n');

    var BALL_FS_HEAD = [
        GB_FS_DECLS, GB_DIMPLE_FN, GB_SPECTRUM_FN, GB_ICODOTS_FN, GB_PENTAGON_FN, GB_BUCKY_FN, ''
    ].join('\n');

    var BALL_FS_COLOR = [
        '#include <color_fragment>',
        '  vec3 gbGradObj; float gbDepth;',
        '  vec3 gbP = normalize(vGbObj);',
        '  gbDimple(gbP, gbGradObj, gbDepth);',
        '  vec3 gbBase = vec3(0.95, 0.94, 0.90);',
        '  vec3 gbEmit = vec3(0.0);',
        '  float gbAO = 1.0 - gbDepth * 0.14;',
        '  float gbSeam = 1.0 - smoothstep(0.0, 0.022, abs(gbP.y));',
        '  vec3 gbV = normalize(vViewPosition);',
        '  vec3 gbVObj = normalize(vec3(dot(gbV, vGbX), dot(gbV, vGbY), dot(gbV, vGbZ)));',
        '  float gbRim = pow(1.0 - max(dot(gbP, gbVObj), 0.0), 3.0);',
        '  if (uGbMode == 0) {', // tour-white
        '    gbBase = vec3(0.96, 0.95, 0.91);',
        '    gbBase = mix(gbBase, vec3(0.86, 0.85, 0.81), gbSeam * 0.35);',
        // Clean tour sight stripe & brass crown mark
        '    float line = (1.0 - smoothstep(0.018, 0.026, abs(gbP.y))) * smoothstep(0.45, 0.52, gbP.x);',
        '    float dotMark = 1.0 - smoothstep(0.08, 0.10, length(gbP - vec3(0.0, 0.0, 1.0)));',
        '    float dotInner = 1.0 - smoothstep(0.045, 0.06, length(gbP - vec3(0.0, 0.0, 1.0)));',
        '    gbBase = mix(gbBase, vec3(0.72, 0.22, 0.17), line * 0.9);',
        '    gbBase = mix(gbBase, vec3(0.79, 0.64, 0.32), dotMark * (1.0 - dotInner * 0.7));',
        '  } else if (uGbMode == 1) {', // optic-yellow
        '    gbBase = vec3(0.89, 0.95, 0.16);',
        '    float s1 = (1.0 - smoothstep(0.02, 0.028, abs(gbP.y))) * smoothstep(0.42, 0.48, abs(gbP.x));',
        '    gbBase = mix(gbBase, vec3(0.11, 0.16, 0.28), s1 * 0.85);',
        '  } else if (uGbMode == 2) {', // coral-matte
        '    float grain = 0.96 + 0.08 * gbNoise(gbP * 28.0);',
        '    gbBase = vec3(0.82, 0.18, 0.20) * grain;',
        '    float bar = (1.0 - smoothstep(0.02, 0.028, abs(gbP.y))) * smoothstep(0.44, 0.50, gbP.x);',
        '    gbBase = mix(gbBase, vec3(0.95, 0.94, 0.90), bar * 0.92);',
        '    gbAO = 1.0 - gbDepth * 0.18;',
        '  } else if (uGbMode == 3) {', // triple-track
        '    gbBase = vec3(0.96, 0.95, 0.91);',
        '    float center = 1.0 - smoothstep(0.024, 0.032, abs(gbP.y));',
        '    float sideA = 1.0 - smoothstep(0.013, 0.020, abs(gbP.y - 0.085));',
        '    float sideB = 1.0 - smoothstep(0.013, 0.020, abs(gbP.y + 0.085));',
        '    float mask = smoothstep(-0.3, 0.1, gbP.z + abs(gbP.x));',
        '    gbBase = mix(gbBase, vec3(0.78, 0.15, 0.20), center * 0.95 * mask);',
        '    gbBase = mix(gbBase, vec3(0.13, 0.34, 0.72), max(sideA, sideB) * 0.95 * mask);',
        '  } else if (uGbMode == 4) {', // tour-divide
        '    float halfSplit = smoothstep(-0.014, 0.014, gbP.y);',
        '    gbBase = mix(vec3(0.78, 0.16, 0.21), vec3(0.92, 0.71, 0.22), halfSplit);',
        '    float eq = 1.0 - smoothstep(0.0, 0.018, abs(gbP.y));',
        '    gbBase = mix(gbBase, vec3(0.18, 0.14, 0.12), eq * 0.45);',
        '  } else if (uGbMode == 5) {', // pix-tour
        '    gbBase = vec3(0.95, 0.94, 0.90);',
        '    float triOuter = gbIcoDots(gbP, 0.958, 0.005);',
        '    float triInner = gbIcoDots(gbP, 0.979, 0.004);',
        '    gbBase = mix(gbBase, vec3(0.12, 0.19, 0.35), triOuter * 0.95);',
        '    gbBase = mix(gbBase, vec3(0.92, 0.38, 0.12), triInner * 0.95);',
        '  } else if (uGbMode == 6) {', // truvis-club
        '    gbBase = vec3(0.96, 0.95, 0.91);',
        '    float pent = gbPentagonMask(gbP, 0.27);',
        '    float trim = gbPentagonMask(gbP, 0.295) - pent;',
        '    gbBase = mix(gbBase, vec3(0.78, 0.63, 0.30), max(0.0, trim) * 0.85);',
        '    gbBase = mix(gbBase, vec3(0.13, 0.27, 0.50), pent * 0.96);',
        '  } else if (uGbMode == 7) {', // splatter-drip
        '    gbBase = vec3(0.95, 0.93, 0.88);',
        '    float n1 = gbFbm(gbP * 4.2 + vec3(1.2, 0.5, 2.3));',
        '    float n2 = gbFbm(gbP * 5.0 + vec3(8.1, 3.7, 0.9));',
        '    float n3 = gbFbm(gbP * 6.4 + vec3(4.3, 9.2, 5.1));',
        '    gbBase = mix(gbBase, vec3(0.12, 0.65, 0.59), smoothstep(0.61, 0.65, n1));',
        '    gbBase = mix(gbBase, vec3(0.88, 0.33, 0.27), smoothstep(0.62, 0.66, n2));',
        '    gbBase = mix(gbBase, vec3(0.85, 0.64, 0.23), smoothstep(0.64, 0.68, n3));',
        '    gbBase = mix(gbBase, vec3(0.14, 0.22, 0.42), smoothstep(0.71, 0.74, n1 + 0.12 * n2));',
        '  } else if (uGbMode == 8) {', // woodland-camo
        '    vec3 warp = vec3(gbFbm(gbP * 2.4), gbFbm(gbP * 2.4 + 5.2), gbFbm(gbP * 2.4 + 11.4));',
        '    float f1 = gbFbm(gbP * 2.8 + warp * 1.4);',
        '    float f2 = gbFbm(gbP * 3.4 - warp * 1.1 + 4.7);',
        '    gbBase = vec3(0.28, 0.37, 0.20);',
        '    gbBase = mix(gbBase, vec3(0.48, 0.55, 0.31), smoothstep(0.46, 0.50, f1));',
        '    gbBase = mix(gbBase, vec3(0.56, 0.47, 0.32), smoothstep(0.54, 0.58, f2));',
        '    gbBase = mix(gbBase, vec3(0.14, 0.16, 0.11), smoothstep(0.64, 0.68, f1 * 0.6 + f2 * 0.5));',
        '    gbAO = 1.0 - gbDepth * 0.20;',
        '  } else if (uGbMode == 9) {', // carbon-gold
        '    vec3 w = gbP * 28.0;',
        '    float weaveA = 0.5 + 0.5 * sin(w.x + w.z) * cos(w.y * 1.3);',
        '    float weaveB = 0.5 + 0.5 * sin(w.x - w.z) * cos(w.y * 1.3 + 1.57);',
        '    gbBase = mix(vec3(0.12, 0.13, 0.16), vec3(0.26, 0.28, 0.32), mix(weaveA, weaveB, step(0.5, fract(gbP.y * 9.0))));',
        '    float ring = 1.0 - smoothstep(0.04, 0.055, abs(gbP.y));',
        '    gbBase = mix(gbBase, vec3(0.84, 0.68, 0.34), ring);',
        '  } else if (uGbMode == 10) {', // rainbow-tie
        '    vec3 sp = gbP * 2.5;',
        '    float sw = gbFbm(sp + vec3(uGbTime * 0.22, -uGbTime * 0.17, uGbTime * 0.14));',
        '    float sw2 = gbFbm(sp * 1.7 + sw * 2.2 - uGbTime * 0.18);',
        '    gbBase = gbSpectrum(sw * 1.4 + sw2 * 0.9 + uGbTime * 0.06);',
        '    gbEmit = gbBase * 0.10;',
        '  } else if (uGbMode == 11) {', // holo-prism
        '    vec3 dN = normalize(gbP - gbGradObj * 1.6);',
        '    float viewAng = dot(dN, gbVObj);',
        '    float sunAng = dot(dN, normalize(uGbSunDir));',
        '    float film = viewAng * 1.45 + sunAng * 0.65 + gbDepth * 0.55 + uGbTime * 0.18;',
        '    vec3 iri = gbSpectrum(film);',
        '    float flake = smoothstep(0.84, 0.96, gbHash(floor(gbP * 44.0)));',
        '    vec3 flakeCol = gbSpectrum(gbHash(floor(gbP * 44.0) + 2.7) + viewAng * 2.0);',
        '    gbBase = mix(vec3(0.75, 0.80, 0.88), iri, 0.78);',
        '    gbBase = mix(gbBase, flakeCol * 1.2, flake * 0.65);',
        '    gbEmit = iri * (0.14 + 0.28 * gbRim) + flakeCol * flake * 0.25;',
        '  } else if (uGbMode == 12) {', // magma-core
        '    float warp = gbFbm(gbP * 3.1 + uGbTime * 0.12);',
        '    float ridge = 1.0 - abs(gbNoise(gbP * 4.8 + warp * 2.0) * 2.0 - 1.0);',
        '    float crack = pow(clamp(ridge, 0.0, 1.0), 4.0);',
        '    float pulse = 0.82 + 0.28 * sin(uGbTime * 2.6 + warp * 5.0);',
        '    gbBase = mix(vec3(0.11, 0.09, 0.09), vec3(0.24, 0.10, 0.07), clamp(crack * 1.4, 0.0, 1.0));',
        '    vec3 lava = mix(vec3(1.0, 0.28, 0.03), vec3(1.25, 0.88, 0.30), smoothstep(0.35, 0.85, crack));',
        '    gbEmit = lava * crack * pulse * 1.35;',
        '  } else if (uGbMode == 13) {', // cyber-wire
        '    float lat = abs(fract(asin(clamp(gbP.y, -0.999, 0.999)) / 3.14159 * 10.0) - 0.5);',
        '    float lon = abs(fract(atan(gbP.z, gbP.x) / 6.28318 * 14.0) - 0.5);',
        '    float grid = 1.0 - smoothstep(0.03, 0.09, min(lat, lon));',
        '    float wave = exp(-pow((gbP.y - sin(uGbTime * 1.7) * 0.75) * 4.5, 2.0));',
        '    vec3 neon = mix(vec3(0.10, 0.92, 1.0), vec3(1.0, 0.24, 0.75), wave);',
        '    gbBase = vec3(0.08, 0.06, 0.16);',
        '    gbEmit = neon * (grid * (0.75 + 0.65 * wave) + 0.18 * gbRim);',
        '  } else if (uGbMode == 14) {', // featherie: no dimples, stitched leather
        '    gbGradObj = vec3(0.0);',
        '    gbAO = 1.0;',
        // A tennis-ball seam: the saddle where y = 0.55 (x^2 - z^2).
        '    float seamF = gbP.y - 0.55 * (gbP.x * gbP.x - gbP.z * gbP.z);',
        '    float seamD = abs(seamF);',
        '    float grain = gbFbm(gbP * 9.0);',
        '    float patina = gbFbm(gbP * 2.3 + 4.0);',
        '    gbBase = mix(vec3(0.40, 0.25, 0.13), vec3(0.58, 0.39, 0.21), patina) * (0.82 + 0.30 * grain);',
        '    float hollow = 1.0 - smoothstep(0.02, 0.09, seamD);',
        '    gbBase *= 1.0 - hollow * 0.35;',
        '    float along = atan(gbP.z, gbP.x) * 13.0 + gbP.y * 9.0;',
        '    float stitch = (1.0 - smoothstep(0.012, 0.022, seamD)) * smoothstep(0.15, 0.35, abs(fract(along) - 0.5));',
        '    gbBase = mix(gbBase, vec3(0.93, 0.87, 0.74), stitch);',
        '    vec3 seamG = vec3(-1.1 * gbP.x, 1.0, 1.1 * gbP.z);',
        '    seamG -= gbP * dot(seamG, gbP);',
        '    gbGradObj = seamG / (length(seamG) + 1e-4) * sign(seamF) * hollow * 0.22;',
        '  } else if (uGbMode == 15) {', // aurora: curtains over a starfield
        '    float az = atan(gbP.z, gbP.x);',
        '    float t = uGbTime;',
        '    float wob = 0.22 * sin(az * 3.0 + t * 0.45) + 0.09 * sin(az * 7.0 - t * 0.8) + 0.12 * (gbFbm(gbP * 2.2 + t * 0.07) - 0.5);',
        '    float h = gbP.y - wob;',
        '    float band = exp(-h * h * 22.0);',
        '    float rays = 0.55 + 0.45 * sin(az * 38.0 + gbFbm(gbP * 5.0) * 6.0 + t * 0.9);',
        '    float upper = smoothstep(-0.05, 0.35, h);',
        '    vec3 auroraC = mix(vec3(0.20, 0.95, 0.58), vec3(0.62, 0.38, 1.0), upper);',
        '    float band2 = exp(-pow((gbP.y + 0.42 - wob * 0.6) * 6.0, 2.0)) * 0.45;',
        '    float glow = band * rays + band2 * (0.6 + 0.4 * rays);',
        '    float star = smoothstep(0.93, 0.99, gbHash(floor(gbP * 60.0))) * (0.6 + 0.4 * sin(t * 3.0 + gbHash(floor(gbP * 60.0) + 1.3) * 30.0));',
        '    gbBase = mix(vec3(0.03, 0.05, 0.13), vec3(0.06, 0.10, 0.22), smoothstep(-0.6, 0.6, gbP.y));',
        '    gbEmit = auroraC * glow * 0.95 + vec3(0.85, 0.9, 1.0) * star * (1.0 - glow) * 0.8;',
        // ── The novelty shelf: other sports' balls, all smooth (no dimples). ──
        '  } else if (uGbMode == 16) {', // tennis: optic felt, white rubber seam
        '    gbAO = 1.0;',
        '    float tf = gbP.y - 0.9 * (gbP.x * gbP.x - gbP.z * gbP.z);',
        '    float fuzz = gbFbm(gbP * 46.0);',
        '    gbBase = vec3(0.80, 0.90, 0.20) * (0.80 + 0.34 * fuzz);',
        '    float tseam = 1.0 - smoothstep(0.022, 0.034, abs(tf));',
        '    gbBase = mix(gbBase, vec3(0.95, 0.95, 0.90), tseam);',
        '    float fz = gbNoise(gbP * 90.0);',
        '    gbGradObj = (vec3(gbNoise(gbP * 90.0 + vec3(0.2, 0.0, 0.0)), gbNoise(gbP * 90.0 + vec3(0.0, 0.2, 0.0)), gbNoise(gbP * 90.0 + vec3(0.0, 0.0, 0.2))) - fz) * 0.18 * (1.0 - tseam);',
        '  } else if (uGbMode == 17) {', // beach ball: six gores, white caps
        '    gbGradObj = vec3(0.0); gbAO = 1.0;',
        '    float g6 = (atan(gbP.z, gbP.x) + 3.14159) / 6.28318 * 6.0;',
        '    float gi = floor(g6);',
        '    vec3 gc = vec3(0.90, 0.16, 0.15);',
        '    if (gi == 1.0) gc = vec3(0.98, 0.98, 0.95);',
        '    else if (gi == 2.0) gc = vec3(0.13, 0.42, 0.85);',
        '    else if (gi == 3.0) gc = vec3(0.98, 0.80, 0.12);',
        '    else if (gi == 4.0) gc = vec3(0.98, 0.98, 0.95);',
        '    else if (gi >= 5.0) gc = vec3(0.14, 0.66, 0.38);',
        '    float gseam = 1.0 - smoothstep(0.0, 0.03 / max(0.15, length(gbP.xz)), min(fract(g6), 1.0 - fract(g6)));',
        '    gbBase = mix(gc, gc * 0.75, gseam * 0.6);',
        '    float cap = smoothstep(0.90, 0.905, abs(gbP.y));',
        '    gbBase = mix(gbBase, vec3(0.97, 0.97, 0.94), cap);',
        '  } else if (uGbMode == 18) {', // basketball: pebbled orange, black ribs
        '    float pb = gbNoise(gbP * 70.0);',
        '    gbGradObj = (vec3(gbNoise(gbP * 70.0 + vec3(0.25, 0.0, 0.0)), gbNoise(gbP * 70.0 + vec3(0.0, 0.25, 0.0)), gbNoise(gbP * 70.0 + vec3(0.0, 0.0, 0.25))) - pb) * 0.35;',
        '    gbAO = 0.9 + 0.1 * pb;',
        '    gbBase = vec3(0.86, 0.36, 0.10) * (0.92 + 0.12 * gbFbm(gbP * 6.0));',
        '    float rib = min(min(abs(gbP.x), abs(gbP.y)), abs(abs(gbP.z) - 0.66));',
        '    float rl = 1.0 - smoothstep(0.012, 0.02, rib);',
        '    gbBase = mix(gbBase, vec3(0.05, 0.04, 0.04), rl);',
        '    gbGradObj *= 1.0 - rl;',
        '  } else if (uGbMode == 19) {', // baseball: hide and red double stitching
        '    gbAO = 1.0;',
        '    float bf = gbP.y - 0.9 * (gbP.x * gbP.x - gbP.z * gbP.z);',
        '    gbBase = vec3(0.95, 0.93, 0.87) * (0.94 + 0.08 * gbFbm(gbP * 14.0));',
        '    vec3 bg = vec3(-1.8 * gbP.x, 1.0, 1.8 * gbP.z); bg -= gbP * dot(bg, gbP);',
        '    float bfd = bf / max(0.3, length(bg));',
        '    float groove = 1.0 - smoothstep(0.004, 0.012, abs(bfd));',
        '    gbBase *= 1.0 - groove * 0.25;',
        '    float along = atan(gbP.z, gbP.x) * 18.0 + gbP.y * 6.0;',
        '    float vee = abs(fract(along) - 0.5) * 0.06;',
        '    float rowD = abs(abs(bfd) - 0.03 - vee);',
        '    float st = (1.0 - smoothstep(0.006, 0.011, rowD)) * step(abs(bfd), 0.075);',
        '    gbBase = mix(gbBase, vec3(0.78, 0.10, 0.12), st);',
        '    gbGradObj = vec3(0.0);',
        '  } else if (uGbMode == 20) {', // eight ball: lacquered black, the 8 in its circle
        '    gbGradObj = vec3(0.0); gbAO = 1.0;',
        '    gbBase = vec3(0.025, 0.025, 0.03);',
        '    vec2 ev = gbP.xy;',
        '    float disc = (1.0 - smoothstep(0.37, 0.38, length(ev))) * step(0.0, gbP.z);',
        '    gbBase = mix(gbBase, vec3(0.96, 0.95, 0.91), disc);',
        '    float r1 = abs(length(ev - vec2(0.0, 0.095)) - 0.068);',
        '    float r2 = abs(length(ev - vec2(0.0, -0.082)) - 0.085);',
        '    float eight = (1.0 - smoothstep(0.018, 0.026, min(r1, r2))) * disc;',
        '    gbBase = mix(gbBase, vec3(0.03, 0.03, 0.035), eight);',
        '  } else if (uGbMode == 21) {', // football: black pentagons, white hexagons, stitched seams
        '    gbAO = 1.0;',
        '    vec2 bk = gbBucky(gbP);',
        '    gbBase = mix(vec3(0.96, 0.96, 0.93), vec3(0.06, 0.06, 0.07), bk.y);',
        '    float seamB = 1.0 - smoothstep(0.0012, 0.0035, bk.x);',
        '    float puff = smoothstep(0.0, 0.03, bk.x);',
        '    gbBase *= (0.78 + 0.22 * puff) * (1.0 - seamB * 0.55);',
        '    gbGradObj = vec3(0.0);',
        '  } else if (uGbMode == 22) {', // bowling ball: polished swirl, three finger holes
        '    gbAO = 1.0;',
        '    vec3 bw = vec3(gbFbm(gbP * 1.8), gbFbm(gbP * 1.8 + 4.1), gbFbm(gbP * 1.8 + 8.3));',
        '    float sw1 = gbFbm(gbP * 2.2 + bw * 2.6);',
        '    gbBase = mix(vec3(0.07, 0.04, 0.20), vec3(0.32, 0.10, 0.52), smoothstep(0.35, 0.65, sw1));',
        '    gbBase = mix(gbBase, vec3(0.85, 0.25, 0.60), smoothstep(0.66, 0.72, sw1) * 0.8);',
        '    gbGradObj = vec3(0.0);',
        '    vec3 hA = normalize(vec3(-0.15, 0.19, 1.0));',
        '    vec3 hB = normalize(vec3(0.15, 0.19, 1.0));',
        '    vec3 hC = normalize(vec3(0.0, -0.26, 1.0));',
        '    float dA = length(gbP - hA), dB = length(gbP - hB), dC = length(gbP - hC);',
        '    float hole = max(max(1.0 - smoothstep(0.072, 0.078, dA), 1.0 - smoothstep(0.072, 0.078, dB)), 1.0 - smoothstep(0.086, 0.092, dC));',
        '    float lip = max(max(1.0 - smoothstep(0.0, 0.01, abs(dA - 0.078)), 1.0 - smoothstep(0.0, 0.01, abs(dB - 0.078))), 1.0 - smoothstep(0.0, 0.01, abs(dC - 0.092)));',
        '    gbBase = mix(gbBase, vec3(0.01), hole);',
        '    gbBase *= 1.0 - lip * 0.4;',
        '  } else if (uGbMode == 23) {', // disco ball: flat mirror tiles that catch the light
        '    gbAO = 1.0;',
        '    float lat = asin(clamp(gbP.y, -0.999, 0.999));',
        '    float rows = 18.0;',
        '    float ri = floor((lat / 3.14159 + 0.5) * rows);',
        '    float latC = ((ri + 0.5) / rows - 0.5) * 3.14159;',
        '    float nl = max(4.0, floor(rows * 2.0 * cos(latC)));',
        '    float lon = atan(gbP.z, gbP.x) + ri * 0.37;',
        '    float li = floor((lon / 6.28318 + 0.5) * nl);',
        '    float lonC = ((li + 0.5) / nl - 0.5) * 6.28318 - ri * 0.37;',
        '    vec3 tc = vec3(cos(latC) * cos(lonC), sin(latC), cos(latC) * sin(lonC));',
        '    float fu = abs(fract((lat / 3.14159 + 0.5) * rows) - 0.5);',
        '    float fv = abs(fract((lon / 6.28318 + 0.5) * nl) - 0.5);',
        '    float grout = 1.0 - smoothstep(0.38, 0.46, max(fu, fv));',
        '    gbGradObj = (gbP - tc) / 0.9 * grout;',
        '    vec3 rf = reflect(-gbVObj, tc);',
        '    float th = gbHash(vec3(ri, li, 3.7));',
        '    vec3 env = mix(vec3(0.10, 0.10, 0.12), uGbSkyTop * 1.2 + 0.25, smoothstep(-0.3, 0.8, rf.y));',
        '    gbBase = mix(vec3(0.08), mix(vec3(0.55, 0.56, 0.60), env, 0.6) * (0.75 + 0.5 * th), grout);',
        '    float tw = pow(max(0.0, sin(uGbTime * (1.5 + th * 3.0) + th * 40.0)), 24.0);',
        '    gbEmit = vec3(1.0, 0.97, 0.92) * tw * grout * 0.9 + env * grout * 0.12;',
        '  } else if (uGbMode == 24) {', // plasma globe: lightning from a core to the glass
        // A lamp is glass, so its arcs are seen through it: each one runs
        // from the middle of the ball as the eye sees it (`pv`, this pixel
        // flattened on to the plane facing the eye) out to where it touches
        // the shell, which drifts round, and wriggles as it goes.
        '    gbGradObj *= 0.25; gbAO = 1.0;',
        '    vec3 pv = gbP - gbVObj * dot(gbP, gbVObj);',
        '    float arcs = 0.0, spots = 0.0;',
        '    for (int i = 0; i < 5; i++) {',
        '      float fi = float(i);',
        '      float a = uGbTime * (0.31 + 0.07 * fi) + fi * 1.2566;',
        '      float e = sin(uGbTime * 0.23 + fi * 2.3) * 0.8;',
        '      vec3 c = normalize(vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e)));',
        '      vec3 cv = c - gbVObj * dot(c, gbVObj);',
        '      float L = max(length(cv), 0.02);',
        '      float s = clamp(dot(pv, cv) / (L * L), 0.0, 1.0);',
        '      vec3 nrm = normalize(cross(gbVObj, cv) + 1e-4);',
        '      float wig = (gbNoise(vec3(s * 7.0, fi * 7.1, uGbTime * 2.6)) - 0.5) * 0.22 * s;',
        '      wig += (gbNoise(vec3(s * 19.0, fi * 3.3, uGbTime * 5.0)) - 0.5) * 0.06 * s;',
        '      float d = length(pv - cv * s - nrm * wig);',
        '      float w = 0.012 + 0.02 * s;',
        '      float flick = 0.75 + 0.25 * sin(uGbTime * 23.0 + fi * 4.0);',
        '      arcs += exp(-d * d / (w * w)) * (0.35 + 0.65 * s) * flick;',
        '      spots += exp(-pow(length(gbP - c) * 7.5, 2.0));',
        '    }',
        '    float core = exp(-dot(pv, pv) * 18.0) * (0.85 + 0.15 * sin(uGbTime * 9.0));',
        '    float haze = exp(-dot(pv, pv) * 4.0);',
        '    gbBase = vec3(0.035, 0.02, 0.08) + vec3(0.10, 0.05, 0.24) * gbRim;',
        '    vec3 hot = vec3(1.0, 0.62, 1.0), cool = vec3(0.50, 0.32, 1.0);',
        '    gbEmit = mix(cool, hot, clamp(arcs, 0.0, 1.0)) * min(arcs, 1.6) * 1.15',
        '      + vec3(1.0, 0.82, 1.0) * spots * 1.2 + vec3(1.0, 0.78, 1.0) * core * 1.5',
        '      + vec3(0.30, 0.12, 0.60) * haze * 0.35 + vec3(0.30, 0.15, 0.65) * gbRim * 0.45;',
        // ── The tiers' new balls (v1.329.0). ──
        '  } else if (uGbMode == 25) {', // volleyball: three strips on each face of a cube, eighteen panels
        '    gbAO = 1.0; gbGradObj = vec3(0.0);',
        '    vec3 va = abs(gbP);',
        '    float vm = max(va.x, max(va.y, va.z));',
        '    float vn = min(va.x, min(va.y, va.z));',
        '    vec3 vq = gbP / vm;',
        '    vec3 vW = vec3(0.96, 0.95, 0.91), vB = vec3(0.13, 0.36, 0.80), vY = vec3(0.96, 0.76, 0.16);',
        '    float vu; vec3 vc0 = vW; vec3 vc1 = vB;',
        // Each face's strips run across its neighbours', as a volleyball's do.
        '    if (va.x >= vm) { vu = vq.y; vc0 = vY; vc1 = vB; }',
        '    else if (va.y >= vm) { vu = vq.z; vc0 = vW; vc1 = vY; }',
        '    else { vu = vq.x; vc0 = vB; vc1 = vW; }',
        '    float vmid = 1.0 - smoothstep(0.330, 0.337, abs(vu));',
        '    gbBase = mix(vc0, vc1, vmid) * (0.94 + 0.08 * gbFbm(gbP * 12.0));',
        '    float v2 = va.x + va.y + va.z - vm - vn;',
        '    float vs = min(abs(abs(vu) - 0.3333) * vm, vm - v2);',
        '    float vgr = 1.0 - smoothstep(0.003, 0.012, vs);',
        '    gbBase *= 1.0 - vgr * 0.5;',
        '  } else if (uGbMode == 26) {', // cricket ball: polished red leather, a stitched seam round the middle
        '    gbAO = 1.0;',
        '    float cl = gbFbm(gbP * 7.0);',
        '    gbBase = mix(vec3(0.40, 0.04, 0.05), vec3(0.62, 0.08, 0.09), cl);',
        '    float scuff = smoothstep(0.55, 0.75, gbFbm(gbP * 3.0 + 7.0)) * smoothstep(0.1, 0.6, gbP.x);',
        '    gbBase = mix(gbBase, vec3(0.55, 0.25, 0.21), scuff * 0.55);',
        '    float cy = abs(gbP.y);',
        '    float caz = atan(gbP.z, gbP.x);',
        '    float ridge = 1.0 - smoothstep(0.008, 0.013, cy);',
        '    gbBase = mix(gbBase, vec3(0.28, 0.03, 0.04), ridge);',
        '    float rows = 0.0;',
        '    for (int i = 0; i < 3; i++) {',
        '      float ry = 0.022 + 0.012 * float(i);',
        '      float rd = 1.0 - smoothstep(0.0025, 0.0045, abs(cy - ry));',
        '      float dash = smoothstep(0.10, 0.28, abs(fract(caz * 60.0 + float(i) * 0.5) - 0.5));',
        '      rows = max(rows, rd * dash);',
        '    }',
        '    gbBase = mix(gbBase, vec3(0.95, 0.91, 0.81), rows);',
        // The quarter seam: a fine line of stitching across each half.
        '    float qs = (1.0 - smoothstep(0.003, 0.006, abs(gbP.x))) * smoothstep(0.08, 0.1, cy);',
        '    float qd = smoothstep(0.15, 0.3, abs(fract(gbP.y * 90.0) - 0.5));',
        '    gbBase = mix(gbBase, vec3(0.80, 0.70, 0.62), qs * qd * 0.6);',
        // The seam stands proud: the normal leans away from it either side.
        '    gbGradObj = vec3(0.0, -sign(gbP.y) * 0.35, 0.0) * (1.0 - smoothstep(0.0, 0.06, cy)) * smoothstep(0.0, 0.012, cy);',
        '  } else if (uGbMode == 27) {', // circuit board: gold traces on solder mask, pulses racing along them
        '    gbAO = 1.0 - gbDepth * 0.08;',
        '    gbGradObj *= 0.3;',
        '    vec3 ka = abs(gbP);',
        '    float km = max(ka.x, max(ka.y, ka.z));',
        '    vec3 kq = gbP / km;',
        '    vec2 kuv; float kf;',
        '    if (ka.x >= km) { kuv = kq.yz; kf = gbP.x > 0.0 ? 0.0 : 1.0; }',
        '    else if (ka.y >= km) { kuv = kq.xz; kf = gbP.y > 0.0 ? 2.0 : 3.0; }',
        '    else { kuv = kq.xy; kf = gbP.z > 0.0 ? 4.0 : 5.0; }',
        // Eight cells a face; a cell edge carries a track or not, decided once
        // for the edge so both cells it divides agree.
        '    vec2 kg = (kuv + 1.0) * 4.0;',
        '    vec2 ki = floor(kg), kfr = fract(kg) - 0.5;',
        '    float eR = step(0.45, gbHash(vec3(ki, kf * 7.0 + 1.0)));',
        '    float eL = step(0.45, gbHash(vec3(ki - vec2(1.0, 0.0), kf * 7.0 + 1.0)));',
        '    float eU = step(0.45, gbHash(vec3(ki, kf * 7.0 + 2.0)));',
        '    float eD = step(0.45, gbHash(vec3(ki - vec2(0.0, 1.0), kf * 7.0 + 2.0)));',
        '    eR *= step(ki.x, 6.5); eL *= step(0.5, ki.x); eU *= step(ki.y, 6.5); eD *= step(0.5, ki.y);',
        '    float kw = 0.09;',
        '    float kx = 1.0 - smoothstep(kw, kw + 0.05, abs(kfr.y)), ky = 1.0 - smoothstep(kw, kw + 0.05, abs(kfr.x));',
        '    float kh = max(eR * step(0.0, kfr.x), eL * step(kfr.x, 0.0)) * kx;',
        '    float kv = max(eU * step(0.0, kfr.y), eD * step(kfr.y, 0.0)) * ky;',
        '    float kn = eR + eL + eU + eD;',
        '    float kr = length(kfr);',
        '    float pad = step(0.5, kn) * (1.0 - step(1.5, kn)) * (1.0 - smoothstep(0.2, 0.25, kr));',
        '    float node = step(1.5, kn) * (1.0 - smoothstep(kw + 0.02, kw + 0.07, kr));',
        '    float trace = max(max(kh, kv), max(pad, node));',
        '    float via = pad * (1.0 - smoothstep(0.07, 0.1, kr));',
        '    gbBase = mix(vec3(0.03, 0.20, 0.12), vec3(0.05, 0.29, 0.17), gbFbm(gbP * 9.0));',
        '    gbBase = mix(gbBase, vec3(0.86, 0.66, 0.28), trace);',
        '    gbBase = mix(gbBase, vec3(0.02, 0.03, 0.02), via);',
        // The chip on top, with its pins.
        '    float ktop = kf == 2.0 ? 1.0 : 0.0;',
        '    float cm = max(abs(kuv.x), abs(kuv.y));',
        '    float chip = ktop * (1.0 - smoothstep(0.40, 0.41, cm));',
        '    float along = abs(kuv.x) > abs(kuv.y) ? kuv.y : kuv.x;',
        '    float pins = ktop * smoothstep(0.40, 0.41, cm) * (1.0 - smoothstep(0.5, 0.51, cm)) * step(0.5, fract(along * 10.0));',
        '    gbBase = mix(gbBase, vec3(0.80, 0.80, 0.76), pins);',
        '    gbBase = mix(gbBase, vec3(0.07, 0.07, 0.08), chip);',
        '    float ph = fract((ki.x + kfr.x) * 0.125 - uGbTime * 0.35 + gbHash(vec3(ki.y, kf, 3.0)));',
        '    float pvv = fract((ki.y + kfr.y) * 0.125 - uGbTime * 0.35 + gbHash(vec3(ki.x, kf, 5.0)));',
        '    float pulse = (kh * smoothstep(0.82, 0.97, ph) + kv * smoothstep(0.82, 0.97, pvv)) * (1.0 - max(chip, pins));',
        '    float core = ktop * (1.0 - smoothstep(0.08, 0.22, cm)) * (0.6 + 0.4 * sin(uGbTime * 3.0));',
        '    gbEmit = vec3(0.35, 1.0, 0.65) * pulse * 1.2 + vec3(0.3, 1.0, 0.6) * core * 0.8 + vec3(0.9, 0.7, 0.3) * trace * gbRim * 0.15;',
        '  } else if (uGbMode == 28) {', // lava lamp: soft wax blobs rising and sinking through violet liquid
        // Like the plasma globe it is glass, so the wax is seen through it:
        // each blob is measured on the plane facing the eye.
        '    gbGradObj *= 0.2; gbAO = 1.0;',
        '    vec3 lpv = gbP - gbVObj * dot(gbP, gbVObj);',
        '    float lf = 0.0;',
        '    for (int i = 0; i < 6; i++) {',
        '      float fi = float(i);',
        '      float la = fi * 1.047 + uGbTime * 0.05;',
        '      float ly = sin(uGbTime * (0.21 + 0.05 * fi) + fi * 2.1) * 0.62;',
        '      vec3 lc = vec3(cos(la) * 0.32, ly, sin(la) * 0.32);',
        '      vec3 lcv = lc - gbVObj * dot(lc, gbVObj);',
        '      float lr = 0.17 + 0.06 * sin(uGbTime * 0.4 + fi * 1.7);',
        '      vec3 ld = lpv - lcv;',
        '      lf += lr * lr / (dot(ld, ld) + 0.002);',
        '    }',
        '    float wax = smoothstep(0.9, 1.15, lf);',
        '    float hot = smoothstep(1.6, 3.5, lf);',
        '    vec3 liquid = mix(vec3(0.16, 0.03, 0.30), vec3(0.34, 0.08, 0.48), smoothstep(-0.8, 0.6, -gbP.y));',
        '    vec3 waxC = mix(vec3(1.0, 0.38, 0.08), vec3(1.0, 0.78, 0.30), hot);',
        '    gbBase = mix(liquid, waxC * 0.8, wax);',
        '    float glowLow = 1.0 - smoothstep(-0.9, 0.2, gbP.y);',
        '    gbEmit = waxC * wax * (0.45 + 0.35 * hot) + vec3(0.40, 0.10, 0.55) * (1.0 - wax) * (0.12 + 0.25 * glowLow) + vec3(0.5, 0.2, 0.7) * gbRim * 0.2;',
        '  } else if (uGbMode == 29) {', // quicksilver: a liquid mirror with ripples running across it
        // A mirror must not roll with the ball, so the reflection is worked
        // out in view space against the world's up and the real sun.
        '    gbAO = 1.0;',
        '    vec3 qg = vec3(0.0);',
        '    for (int i = 0; i < 3; i++) {',
        '      float fi = float(i);',
        '      vec3 qc = normalize(vec3(sin(uGbTime * 0.13 + fi * 2.1), cos(uGbTime * 0.11 + fi * 1.3), sin(uGbTime * 0.17 + fi * 4.0)));',
        '      vec3 qd = gbP - qc;',
        '      float qr = length(qd);',
        '      float qw = cos(qr * 26.0 - uGbTime * 4.0 - fi * 2.0) * exp(-qr * 2.2) * 0.05;',
        '      vec3 qt = qd - gbP * dot(qd, gbP);',
        '      qg += qt / (length(qt) + 1e-4) * qw;',
        '    }',
        '    gbGradObj = qg;',
        '    vec3 qn = normalize(gbP - qg * 1.4);',
        '    vec3 qnV = normalize(vGbX * qn.x + vGbY * qn.y + vGbZ * qn.z);',
        '    vec3 qR = reflect(-normalize(vViewPosition), qnV);',
        '    vec3 qUp = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);',
        '    vec3 qSun = normalize((viewMatrix * vec4(uGbSunDir, 0.0)).xyz);',
        '    float qy = dot(qR, qUp);',
        '    vec3 qHor = mix(uGbSkyTop, vec3(1.0), 0.55);',
        '    vec3 qEnv = qy > 0.0 ? mix(qHor, uGbSkyTop, smoothstep(0.0, 0.7, qy))',
        '      : mix(qHor * 0.55, vec3(0.10, 0.12, 0.10), smoothstep(0.0, 0.35, -qy));',
        '    qEnv += vec3(1.0, 0.96, 0.88) * pow(max(dot(qR, qSun), 0.0), 300.0) * 4.0;',
        '    gbBase = vec3(0.07, 0.075, 0.08);',
        '    gbEmit = qEnv * 0.85;',
        '  } else if (uGbMode == 30) {', // battle-station moon: plated armour, a trench round it, a dish that charges and fires
        '    gbAO = 1.0;',
        '    gbGradObj = vec3(0.0);',
        '    float mLat = asin(clamp(gbP.y, -1.0, 1.0));',
        '    float mLon = atan(gbP.z, gbP.x);',
        // Plates: rows of latitude, each cut into as many plates as its girth holds.
        '    float mRowF = mLat * 15.0;',
        '    float mRow = floor(mRowF), mRf = fract(mRowF);',
        '    float mN = max(6.0, floor(cos((mRow + 0.5) / 15.0) * 46.0));',
        '    float mCx = mLon / 6.28318 * mN;',
        '    float mCol = floor(mCx), mCf = fract(mCx);',
        '    float mH = gbHash(vec3(mRow, mCol, 3.0));',
        '    float mSeam = max(1.0 - smoothstep(0.0, 0.07, min(mRf, 1.0 - mRf)), 1.0 - smoothstep(0.0, 0.06, min(mCf, 1.0 - mCf)));',
        '    vec3 mBase = vec3(0.50, 0.52, 0.55) * (0.74 + 0.36 * mH);',
        // Some plates are cut finer still: greebles, vents, hatches.
        '    vec2 mSub = fract(vec2(mCf, mRf) * 3.0);',
        '    float mSubSeam = step(0.55, mH) * (1.0 - smoothstep(0.0, 0.1, min(min(mSub.x, 1.0 - mSub.x), min(mSub.y, 1.0 - mSub.y))));',
        '    float mDark = step(0.86, gbHash(vec3(mRow, mCol, 11.0)));',
        '    mBase *= (1.0 - 0.2 * mSubSeam) * (1.0 - 0.5 * mSeam) * (1.0 - 0.35 * mDark);',
        '    mBase *= 0.9 + 0.14 * gbFbm(gbP * 8.0);',
        // Lit windows, a few to a plate, more on the dark ones.
        '    vec2 mWq = vec2(mCx, mRowF) * 5.0;',
        '    vec2 mWf = fract(mWq) - 0.5;',
        '    float mWin = step(mix(0.95, 0.75, mDark), gbHash(vec3(floor(mWq), 9.0))) * step(max(abs(mWf.x), abs(mWf.y)), 0.22) * (1.0 - mSeam);',
        // The trench round the middle: a dark groove, its walls caught in the light, lights running along its floor.
        '    float mT = abs(gbP.y);',
        '    float mTr = 1.0 - smoothstep(0.03, 0.036, mT);',
        '    float mWall = smoothstep(0.012, 0.03, mT) * mTr;',
        '    float mLipT = smoothstep(0.034, 0.037, mT) * (1.0 - smoothstep(0.037, 0.05, mT));',
        '    mBase = mix(mBase, mix(vec3(0.07, 0.075, 0.08), vec3(0.30, 0.31, 0.34), mWall), mTr);',
        '    mBase *= 1.0 + 0.35 * mLipT;',
        '    gbGradObj += vec3(0.0, sign(gbP.y), 0.0) * mWall * 0.35;',
        '    float mRun = step(0.82, fract(mLon * 14.0 - uGbTime * 1.6)) * (1.0 - smoothstep(0.004, 0.012, mT));',
        // The dish, in the north: a bowl with rings and ribs that charges to a point and fires.
        '    vec3 mDc = normalize(vec3(0.42, 0.52, 0.74));',
        '    float mDd = acos(clamp(dot(gbP, mDc), -1.0, 1.0));',
        '    float mR0 = 0.40;',
        '    float mIn = 1.0 - smoothstep(mR0 - 0.012, mR0, mDd);',
        '    float mLip = smoothstep(mR0 - 0.035, mR0, mDd) * (1.0 - smoothstep(mR0, mR0 + 0.045, mDd));',
        '    vec3 mTan = gbP - mDc * dot(gbP, mDc);',
        '    float mTl = length(mTan);',
        '    vec3 mOut = mTan / (mTl + 1e-4);',
        '    vec3 mE1 = normalize(cross(mDc, vec3(0.0, 1.0, 0.0)));',
        '    vec3 mE2 = cross(mDc, mE1);',
        '    float mAng = atan(dot(mTan, mE2), dot(mTan, mE1));',
        '    float mA8 = (fract(mAng / 0.785398 + 0.5) - 0.5) * 0.785398;',
        '    float mRib = (1.0 - smoothstep(0.006, 0.013, mTl * abs(sin(mA8)))) * smoothstep(0.05, 0.1, mDd) * mIn;',
        '    float mRing = smoothstep(0.0, 0.06, abs(fract(mDd / mR0 * 5.0) - 0.5) - 0.42) * mIn;',
        '    vec3 mBowl = mix(vec3(0.28, 0.30, 0.33), vec3(0.46, 0.48, 0.52), smoothstep(0.0, mR0, mDd));',
        '    mBowl *= 1.0 - 0.3 * mRing;',
        '    mBowl = mix(mBowl, vec3(0.62, 0.64, 0.68), mRib);',
        '    mBase = mix(mBase, mBowl, mIn);',
        '    mBase = mix(mBase, vec3(0.70, 0.72, 0.75), mLip * 0.8);',
        // A bowl's wall leans in towards the middle.
        '    gbGradObj += mOut * (mDd / mR0) * 0.75 * mIn - mOut * mLip * 0.4;',
        '    float mCh = fract(uGbTime * 0.14);',
        '    float mCharge = smoothstep(0.0, 0.82, mCh) * (1.0 - smoothstep(0.92, 0.96, mCh));',
        '    float mFire = smoothstep(0.82, 0.86, mCh) * (1.0 - smoothstep(0.88, 0.95, mCh));',
        '    float mFlow = smoothstep(0.65, 1.0, fract(mDd / mR0 * 2.5 + uGbTime * 1.3));',
        '    float mCore = 1.0 - smoothstep(0.0, 0.05 + 0.05 * mCharge + 0.06 * mFire, mDd);',
        '    vec3 mBeam = vec3(0.35, 0.85, 1.0);',
        '    gbBase = mBase;',
        '    gbEmit = mBeam * (mRib * mFlow * mCharge * 0.9 + mCore * (0.25 + 1.6 * mCharge + 3.0 * mFire) + mIn * mFire * 0.35)',
        '      + vec3(1.0, 0.82, 0.5) * mWin * 0.55 * (1.0 - mIn) * (1.0 - mTr)',
        '      + vec3(1.0, 0.7, 0.35) * mRun * mTr * 0.9;',
        '  } else if (uGbMode == 31) {', // watermelon: striped rind, a wedge cut out of it, pips in the red
        '    gbAO = 1.0; gbGradObj = vec3(0.0);',
        '    float wLon = atan(gbP.x, gbP.z);',
        '    float wJag = (gbFbm(vec3(gbP.x * 3.0, gbP.y * 7.0, gbP.z * 3.0)) - 0.5) * 0.9 + (gbNoise(gbP * 16.0) - 0.5) * 0.25;',
        '    float wS = abs(fract(wLon / 6.28318 * 9.0 + wJag * 0.55) - 0.5) * 2.0;',
        '    vec3 wRind = mix(vec3(0.05, 0.22, 0.07), vec3(0.42, 0.66, 0.24), smoothstep(0.42, 0.62, wS));',
        '    wRind *= 0.88 + 0.2 * gbNoise(gbP * 22.0);',
        '    wRind = mix(wRind, vec3(0.62, 0.62, 0.34), 1.0 - smoothstep(0.05, 0.09, length(gbP - vec3(0.0, 1.0, 0.0))));',
        // The cut: how far inside the edge of a round slice, flesh first, then pale, then the skin.
        '    float wIn = 0.92 - acos(clamp(dot(gbP, normalize(vec3(0.0, 0.05, 1.0))), -1.0, 1.0));',
        '    vec3 wFlesh = vec3(0.90, 0.13, 0.17) * (0.86 + 0.22 * gbNoise(gbP * 34.0));',
        '    wFlesh = mix(vec3(0.97, 0.36, 0.34), wFlesh, smoothstep(0.12, 0.34, wIn));',
        '    vec3 wCut = mix(vec3(0.80, 0.90, 0.62), wFlesh, smoothstep(0.075, 0.12, wIn));',
        // Pips in two rings, each pointing at the middle.
        '    float wR = 0.92 - wIn, wA = atan(gbP.y - 0.05, gbP.x);',
        '    float wRing = wR < 0.44 ? 0.31 : 0.58;',
        '    float wN = wR < 0.44 ? 7.0 : 12.0;',
        '    float wAf = (fract(wA / 6.28318 * wN + (wR < 0.44 ? 0.0 : 0.5)) - 0.5) / wN * 6.28318 * wRing;',
        '    float wPip = 1.0 - smoothstep(0.8, 1.1, length(vec2(wAf / 0.034, (wR - wRing) / 0.062)));',
        '    wCut = mix(wCut, vec3(0.05, 0.035, 0.03), wPip);',
        '    gbEmit = vec3(1.0) * (1.0 - smoothstep(0.1, 0.35, length(vec2((wAf + 0.012) / 0.034, (wR - wRing - 0.02) / 0.062)))) * wPip * 0.25;',
        '    gbBase = mix(wRind, wCut, smoothstep(0.0, 0.02, wIn));',
        '  }',
        '  gbBase *= uGbTint * gbAO;',
        '  gbBase = mix(gbBase, uGbSkyTop * 0.45 + 0.55 * gbBase, gbRim * 0.25);',
        '  diffuseColor.rgb = gbBase;'
    ].join('\n');

    var BALL_FS_NORMAL = [
        '#include <normal_fragment_maps>',
        '  vec3 gbViewGrad = vGbX * gbGradObj.x + vGbY * gbGradObj.y + vGbZ * gbGradObj.z;',
        '  normal = normalize(normal - gbViewGrad * 0.90);'
    ].join('\n');

    var BALL_FS_EMISSIVE = [
        '#include <emissivemap_fragment>',
        '  totalEmissiveRadiance += gbEmit;'
    ].join('\n');

    /* Per-mode specialization of the ball shader.
       Compiling all 31 modes in one `if / else if` chain makes Windows ANGLE/FXC
       spend 10–14 s optimizing and register-allocating 30 unreachable branches on
       a cold visit (especially Firefox, which has no KHR_parallel_shader_compile).
       Splitting BALL_FS_COLOR by `uGbMode == N` and including only the helpers that
       mode actually calls cuts the active ball program down to ~30–100 ms while
       keeping BALL_FS_COLOR the single source of truth for every ball design. */
    var _ballSplit = (function () {
        var re = /^  (?:\} else )?if \(uGbMode == (\d+)\) \{$/gm;
        var hits = [], m;
        while ((m = re.exec(BALL_FS_COLOR)) !== null) {
            hits.push({ mode: +m[1], start: m.index, bodyStart: m.index + m[0].length });
        }
        var pre = hits.length ? BALL_FS_COLOR.slice(0, hits[0].start) : '';
        var tailIdx = BALL_FS_COLOR.lastIndexOf('\n  }\n');
        var post = tailIdx >= 0 ? BALL_FS_COLOR.slice(tailIdx + 5) : '';
        var modes = {};
        for (var i = 0; i < hits.length; i++) {
            var end = i + 1 < hits.length ? hits[i + 1].start : (tailIdx >= 0 ? tailIdx : BALL_FS_COLOR.length);
            modes[hits[i].mode] = BALL_FS_COLOR.slice(hits[i].bodyStart, end);
        }
        return { pre: pre, post: post, modes: modes };
    })();

    var _ballCache = {};
    function ballShader(mode) {
        var k = _ballSplit.modes[mode] !== undefined ? mode : 0;
        if (_ballCache[k]) return _ballCache[k];
        var body = _ballSplit.modes[k];
        if (body === undefined) return { head: BALL_FS_HEAD, color: BALL_FS_COLOR };
        var head = [GB_FS_DECLS];
        if (/\bgb(Hash|Noise|Fbm)\b/.test(body)) head.push(GB_HASH_FN);
        if (/\bgb(Noise|Fbm)\b/.test(body)) head.push(GB_NOISE_FN);
        if (/\bgbFbm\b/.test(body)) head.push(GB_FBM_FN);
        head.push(GB_DIMPLE_ONLY_FN);
        if (/\bgbSpectrum\b/.test(body)) head.push(GB_SPECTRUM_FN);
        if (/\bgbIcoDots\b/.test(body)) head.push(GB_ICODOTS_FN);
        if (/\bgbPentagonMask\b/.test(body)) head.push(GB_PENTAGON_FN);
        if (/\bgbBucky\b/.test(body)) head.push(GB_BUCKY_FN);
        head.push('');
        _ballCache[k] = {
            head: head.join('\n'),
            color: _ballSplit.pre + '  {\n' + body + '\n  }\n' + _ballSplit.post
        };
        return _ballCache[k];
    }

    /* Crystal Glass Ball Shader — translucent optical glass with Fresnel sky/sun
       reflections, geodesic dimples, chromatic rim and an internally refracted
       faceted emerald crystal prism core. */
    var BALL_GLASS_VS = [
        'varying vec3 vObj;',
        'varying vec3 vWorldNormal;',
        'varying vec3 vWorldPos;',
        'varying vec3 vWorldX;',
        'varying vec3 vWorldY;',
        'varying vec3 vWorldZ;',
        'void main() {',
        '  vObj = normalize(position);',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorldPos = wp.xyz;',
        '  vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);',
        '  vWorldX = normalize((modelMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);',
        '  vWorldY = normalize((modelMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);',
        '  vWorldZ = normalize((modelMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
    ].join('\n');

    var BALL_GLASS_FS = [
        'uniform float time;',
        'uniform vec3 sunDir;',
        'uniform vec3 sunColour;',
        'uniform vec3 skyTop;',
        'uniform vec3 skyColour;',
        'uniform vec3 fogColour;',
        'uniform float fogNear;',
        'uniform float fogFar;',
        'uniform vec3 tint;',
        'varying vec3 vObj;',
        'varying vec3 vWorldNormal;',
        'varying vec3 vWorldPos;',
        'varying vec3 vWorldX;',
        'varying vec3 vWorldY;',
        'varying vec3 vWorldZ;',
        GB_DIMPLE_FN,
        'void main() {',
        '  vec3 p = normalize(vObj);',
        '  vec3 gradObj; float depth;',
        '  gbDimple(p, gradObj, depth);',
        '  vec3 N = normalize(vWorldNormal);',
        '  vec3 wg = vWorldX * gradObj.x + vWorldY * gradObj.y + vWorldZ * gradObj.z;',
        '  vec3 N_dimp = normalize(N - wg * 0.90);',
        '  vec3 V = normalize(cameraPosition - vWorldPos);',
        '  float NdotV = max(dot(N_dimp, V), 0.0);',
        '  float fresnel = 0.05 + 0.95 * pow(1.0 - NdotV, 3.6);',
        // Reflected sky & sun
        '  vec3 R = reflect(-V, N_dimp);',
        '  vec3 skyRef = mix(skyColour, skyTop, clamp(R.y * 0.65 + 0.35, 0.0, 1.0));',
        '  float sunSpec = pow(max(dot(R, normalize(sunDir)), 0.0), 140.0);',
        '  float dimpleGlint = pow(max(dot(R, normalize(sunDir)), 0.0), 36.0) * (1.0 - depth * 0.5);',
        // Inner refracted crystal core (faceted emerald octahedron + bubbles)
        '  vec3 T = refract(-V, N_dimp, 1.0 / 1.52);',
        '  float angleT = time * 0.9;',
        '  mat2 rot = mat2(cos(angleT), -sin(angleT), sin(angleT), cos(angleT));',
        // Ray closest point to sphere center inside glass
        '  vec3 ro = N_dimp * 0.98;',
        '  float bProj = dot(-ro, T);',
        '  vec3 closest = ro + T * max(bProj, 0.0);',
        '  vec3 q = vec3(rot * closest.xz, closest.y);',
        '  float octDist = (abs(q.x) + abs(q.y) + abs(q.z)) * 0.577;',
        '  float coreMask = 1.0 - smoothstep(0.24, 0.44, octDist);',
        '  float facets = 0.55 + 0.45 * abs(sin(dot(q, vec3(6.0, 8.0, 5.0))));',
        '  vec3 coreCol = mix(vec3(0.08, 0.52, 0.55), vec3(0.32, 0.96, 0.80), facets) * coreMask;',
        // Tiny suspended micro-bubbles + caustic arc
        '  float bubble = smoothstep(0.88, 0.97, gbNoise(closest * 7.5 + vec3(0.0, time * 0.3, 0.0)));',
        // Chromatic dispersion rim tint
        '  vec3 prism = 0.5 + 0.5 * cos(6.28318 * (NdotV * 0.9 + vec3(0.0, 0.33, 0.67)));',
        '  vec3 bodyCol = mix(vec3(0.45, 0.78, 0.86), skyRef, fresnel);',
        '  vec3 col = bodyCol * 0.58 + coreCol * 0.95 + prism * pow(1.0 - NdotV, 2.2) * 0.42;',
        '  col += sunColour * (sunSpec * 2.2 + dimpleGlint * 0.45) + vec3(0.9, 1.0, 1.0) * bubble * 0.65;',
        '  col *= tint;',
        '  float d = distance(cameraPosition, vWorldPos);',
        '  float fg = smoothstep(fogNear, fogFar, d);',
        '  col = mix(col, fogColour, fg * 0.7);',
        '  float alpha = clamp(0.38 + fresnel * 0.54 + coreMask * 0.30 + sunSpec * 0.6, 0.38, 0.98);',
        '  gl_FragColor = vec4(col, alpha);',
        '  #include <encodings_fragment>',
        '}'
    ].join('\n');

    /* Singularity Golf Ball Shader — event horizon with swirling gravitational
       accretion disc & lensed starlight mapped over the sphere. */
    var BALL_VOID_VS = [
        'varying vec3 vObj;',
        'varying vec3 vWorldNormal;',
        'varying vec3 vWorldPos;',
        'void main() {',
        '  vObj = normalize(position);',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorldPos = wp.xyz;',
        '  vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
    ].join('\n');

    var BALL_VOID_FS = [
        'uniform float time;',
        'uniform vec3 fogColour;',
        'uniform float fogNear;',
        'uniform float fogFar;',
        'uniform vec3 tint;',
        'varying vec3 vObj;',
        'varying vec3 vWorldNormal;',
        'varying vec3 vWorldPos;',
        GB_DIMPLE_FN,
        'void main() {',
        '  vec3 p = normalize(vObj);',
        '  vec3 gradObj; float depth;',
        '  gbDimple(p, gradObj, depth);',
        '  vec3 N = normalize(vWorldNormal);',
        '  vec3 V = normalize(cameraPosition - vWorldPos);',
        '  float NdotV = max(dot(N, V), 0.0);',
        '  float rRim = 1.0 - NdotV;',
        // Black hole core inside rRim < 0.56, bright photon ring around rRim ~ 0.68
        '  float horizon = smoothstep(0.46, 0.58, rRim);',
        '  float photon = exp(-pow((rRim - 0.68) / 0.09, 2.0));',
        // Swirling accretion bands in rotated 3D coordinates around the sphere
        '  float a = atan(p.z, p.x) + time * 1.4 + p.y * 2.5;',
        '  float swirl = gbNoise(vec3(cos(a) * 2.2, p.y * 5.0, sin(a) * 2.2) - time * 0.4);',
        '  float eq = exp(-pow(p.y * 3.8, 2.0));',
        '  float stars = pow(gbNoise(p * 18.0 + swirl), 7.0) * horizon;',
        '  vec3 hot = vec3(1.18, 0.76, 0.28);',
        '  vec3 cool = vec3(0.58, 0.30, 1.02);',
        '  vec3 ringCol = mix(cool, hot, 0.45 + 0.55 * swirl);',
        '  vec3 col = vec3(0.015, 0.012, 0.024);',
        '  col += ringCol * (photon * 1.35 + eq * (0.45 + 0.75 * swirl) * horizon);',
        '  col += vec3(0.92, 0.90, 1.0) * stars * 1.6;',
        '  col *= 1.0 - depth * 0.18;',
        '  col *= tint;',
        '  float d = distance(cameraPosition, vWorldPos);',
        '  col = mix(col, fogColour, smoothstep(fogNear, fogFar, d) * 0.6);',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <encodings_fragment>',
        '}'
    ].join('\n');

    /* Subtle green-reading slope grid: draped over green surfaces in render.js
       (addGreenGrid). Draws resolution-independent anti-aliased hairlines with
       gentle downhill flow pulses and faint elevation contours, tinted from
       chalk to clubhouse brass to warm coral-amber with slope steepness. All
       fwidth() derivatives are computed up front in uniform control flow. */
    var GREEN_GRID_VS = [
        'attribute vec2 aSlope;',
        'attribute float aEdge;',
        'varying vec3 vWorldPos;',
        'varying vec2 vSlope;',
        'varying float vEdge;',
        '#ifdef REAL_GREEN',
        'attribute vec2 aFlow;',
        'attribute vec2 aOrigin;',
        'varying vec2 vFlow;',
        'varying vec2 vOrigin;',
        '#endif',
        'void main() {',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '#ifdef REAL_GREEN',
        '  vFlow = aFlow;',
        '  vOrigin = aOrigin;',
        '#endif',
        '  vWorldPos = wp.xyz;',
        '  vSlope = aSlope;',
        '  vEdge = aEdge;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
    ].join('\n');

    var GREEN_GRID_FS = [
        'uniform float uTime;',
        'uniform float uStep;',
        'uniform vec3 uCup;',
        'uniform float uMaxDist;',
        'uniform float uAlpha;',
        'varying vec3 vWorldPos;',
        'varying vec2 vSlope;',
        'varying float vEdge;',
        'void main() {',
        '  vec2 gCoord = vWorldPos.xz / uStep;',
        '  vec2 gDeriv = max(fwidth(gCoord), vec2(1e-4));',
        '  vec2 gDist = abs(fract(gCoord - 0.5) - 0.5) / gDeriv;',
        '  float cCoord = vWorldPos.y / 0.14;',
        '  float cDeriv = max(fwidth(cCoord), 1e-4);',
        '  float cDist = abs(fract(cCoord - 0.5) - 0.5) / cDeriv;',
        '  float lineX = (1.0 - smoothstep(0.32, 1.02, gDist.x)) * (1.0 - smoothstep(0.16, 0.38, gDeriv.x));',
        '  float lineZ = (1.0 - smoothstep(0.32, 1.02, gDist.y)) * (1.0 - smoothstep(0.16, 0.38, gDeriv.y));',
        '  float grid = max(lineX, lineZ);',
        '  float magX = abs(vSlope.x);',
        '  float magZ = abs(vSlope.y);',
        '  float slopeMag = length(vSlope);',
        '  float showX = smoothstep(0.009, 0.032, magX);',
        '  float showZ = smoothstep(0.009, 0.032, magZ);',
        '  float spX = clamp(magX * 13.0, 0.22, 2.2);',
        '  float spZ = clamp(magZ * 13.0, 0.22, 2.2);',
        '  float dirX = vSlope.x >= 0.0 ? 1.0 : -1.0;',
        '  float dirZ = vSlope.y >= 0.0 ? 1.0 : -1.0;',
        '  float phX = fract(gCoord.x + uTime * spX * dirX);',
        '  float phZ = fract(gCoord.y + uTime * spZ * dirZ);',
        '  float tailX = dirX > 0.0 ? phX : (1.0 - phX);',
        '  float tailZ = dirZ > 0.0 ? phZ : (1.0 - phZ);',
        '  float beadX = smoothstep(0.0, 0.14, tailX) * (1.0 - smoothstep(0.14, 0.52, tailX)) * showX * lineZ;',
        '  float beadZ = smoothstep(0.0, 0.14, tailZ) * (1.0 - smoothstep(0.14, 0.52, tailZ)) * showZ * lineX;',
        '  float bead = max(beadX, beadZ);',
        '  float contour = (1.0 - smoothstep(0.30, 1.00, cDist)) * (1.0 - smoothstep(0.18, 0.42, cDeriv)) * smoothstep(0.015, 0.045, slopeMag);',
        '  vec3 colFlat = vec3(0.90, 0.92, 0.86);',
        '  vec3 colMod = vec3(0.88, 0.74, 0.38);',
        '  vec3 colSteep = vec3(0.90, 0.48, 0.34);',
        '  vec3 slopeCol = mix(colFlat, colMod, smoothstep(0.015, 0.055, slopeMag));',
        '  slopeCol = mix(slopeCol, colSteep, smoothstep(0.055, 0.115, slopeMag));',
        '  float cupMask = smoothstep(uCup.z * 1.2, uCup.z * 1.9, length(vWorldPos.xz - uCup.xy));',
        '  float edgeMask = smoothstep(0.12, 0.95, vEdge);',
        '  float camDist = distance(cameraPosition, vWorldPos);',
        '  float distMask = 1.0 - smoothstep(uMaxDist * 0.48, uMaxDist, camDist);',
        '  float slopeMask = smoothstep(0.009, 0.028, slopeMag);',
        '  float baseA = grid * mix(0.06, 0.11, smoothstep(0.015, 0.075, slopeMag)) * slopeMask;',
        '  float contA = contour * 0.08;',
        '  float beadA = bead * 0.20;',
        '  float alpha = min(0.28, baseA + contA + beadA) * cupMask * edgeMask * distMask * uAlpha;',
        '  if (alpha < 0.004) discard;',
        '  vec3 col = mix(colFlat, slopeCol, clamp(bead * 0.92 + contour * 0.55 + smoothstep(0.02, 0.09, slopeMag) * 0.45, 0.0, 1.0));',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
    ].join('\n');

    /* The long game's green read (render.js addGreenGrid picks it for a long
       hole): no grid, only a sparse staggered lattice of small,
       faint streaks — one every three grid steps — each a thin line with a
       long fading trail and a small narrow head (the owner: "thin arrows
       with a long trail. Not the big /\"), pointing the way the ball falls
       (-aSlope) and gliding that way through its own cell, fading in and
       out (alternate rows half a beat apart), tinted white to a soft orange
       as it steepens (the owner), the way golf sims mark a break. Each arrow moves
       inside its cell rather than the lattice sliding, which on a curving
       green would shear further every second.

       Home Turf (REAL_GREEN) draws no arrows: small dots with a short faint
       tail glide downhill along a faint metre grid, which is drawn across flat
       areas too (the owner: the arrows "jerk alot", "dots that move along the
       grid instead for a more subtle view"). Each line shows its own share of
       the fall, so dots fade out on lines that run level. Steeper ground is
       faster, clearer and warmer, near-level ground barely there (the owner:
       "even more subtle", with speed, transparency and colour saying where).
       A dot is about half a ball across the turf ("still too big" at a ball's width). Their speed follows
       the slope without the shear above because aFlow is the travel time along
       the line, summed on the CPU (render.js), and the shader only subtracts
       the clock from it. Speed times uTime would tear the dots apart. */
    var GREEN_ARROW_FS = [
        'uniform float uTime;',
        'uniform float uStep;',
        'uniform vec3 uCup;',
        'uniform float uMaxDist;',
        'uniform float uAlpha;',
        'varying vec3 vWorldPos;',
        'varying vec2 vSlope;',
        'varying float vEdge;',
        'float ggSeg(vec2 p, vec2 a, vec2 b) {',
        '  vec2 pa = p - a, ba = b - a;',
        '  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);',
        '  return length(pa - ba * h);',
        '}',
        'float ggChev(vec2 q, float tip, float len, float wid) {',
        '  vec2 t = vec2(tip, 0.0);',
        '  return min(ggSeg(q, t, vec2(tip - len, wid)), ggSeg(q, t, vec2(tip - len, -wid)));',
        '}',
        '#ifdef REAL_GREEN',
        'uniform vec4 uDots;',
        'varying vec2 vFlow;',
        'varying vec2 vOrigin;',
        // One dot: metres ahead of it along the line, metres off the line, and its radius each way.
        'float ggDot(float ahead, float off, float ra, float ro) {',
        '  float head = 1.0 - smoothstep(0.6, 1.1, length(vec2(ahead / ra, off / ro)));',
        '  float tail = step(ahead, 0.0) * max(0.0, 1.0 + ahead / 0.20) * (1.0 - smoothstep(0.2, 0.8, off / ro));',
        '  return max(head, 0.30 * tail);',
        '}',
        '#endif',
        'void main() {',
        '  float slopeMag = length(vSlope);',
        '#ifndef REAL_GREEN',
        '  vec2 gCoord = vWorldPos.xz / uStep;',
        '  vec2 dn = -vSlope / max(slopeMag, 1e-4);',
        '#endif',
        '#ifdef REAL_GREEN',
        '  vec2 aCoord = (vWorldPos.xz - vOrigin) / uStep;',
        '  vec2 aDeriv = max(fwidth(aCoord), vec2(1e-4));',
        '  vec2 lineId = floor(aCoord + 0.5);',
        '  vec2 off = abs(aCoord - lineId);',
        '  vec2 lines = (1.0 - smoothstep(vec2(0.0), vec2(1.1), off / aDeriv))',
        '             * (1.0 - smoothstep(vec2(0.06), vec2(0.18), aDeriv));',
        '  float steep = smoothstep(0.005, 0.060, slopeMag);',
        '  float grid = mix(0.06, 0.085, steep) * max(lines.x, lines.y);',
        '  vec2 fall = abs(vSlope);',
        '  vec2 gap = min(uDots.x + fall * uDots.y, vec2(uDots.z)) * uDots.w;',
        '  vec2 ahead = (fract(vFlow + lineId.yx * 0.618034 - uTime / uDots.w) - 0.5) * gap;',
        '  vec2 rad = max(vec2(0.012), 0.8 * aDeriv);',
        '  vec2 dots = vec2(ggDot(ahead.x, off.y, rad.x, rad.y), ggDot(ahead.y, off.x, rad.y, rad.x));',
        '  dots *= smoothstep(vec2(0.003), vec2(0.010), fall);',
        '  float dotA = max(dots.x, dots.y) * (1.0 - smoothstep(0.08, 0.20, max(aDeriv.x, aDeriv.y)));',
        '  float arrowA = max(grid, dotA * mix(0.32, 0.60, steep));',
        '#else',
        '  vec2 aCoord = gCoord / 3.0;',
        '  vec2 aDeriv = max(fwidth(aCoord), vec2(1e-4));',
        '  float apx = max(aDeriv.x, aDeriv.y);',
        '  float row = step(0.5, fract(floor(aCoord.y) * 0.5));',
        '  vec2 cell = fract(aCoord + vec2(0.5 * row, 0.0)) - 0.5;',
        '  float phase = fract(uTime * 0.32 + row * 0.5);',
        '  vec2 q = vec2(dot(cell, dn), dot(cell, vec2(-dn.y, dn.x)));',
        '  float head = mix(0.18, 0.46, phase);',
        '  float tail = head - 0.72;',
        '  float hw = max(0.008, apx * 0.5);',
        '  float dT = ggSeg(q, vec2(tail, 0.0), vec2(head, 0.0));',
        '  float along = clamp((q.x - tail) / (head - tail), 0.0, 1.0);',
        '  float trail = (1.0 - smoothstep(hw - apx * 0.6, hw + apx * 0.6, dT)) * (0.15 + 0.85 * along);',
        '  float dH = ggChev(q, head + 0.008, 0.036, 0.018);',
        '  float tipA = 1.0 - smoothstep(hw - apx * 0.6, hw + apx * 0.6, dH);',
        '  float a1 = max(trail, tipA);',
        '  float show = smoothstep(0.012, 0.032, slopeMag);',
        '  float farFade = 1.0 - smoothstep(0.04, 0.08, apx);',
        '  float arrow = a1 * show * farFade * sin(phase * 3.14159);',
        '  float arrowA = min(0.32, arrow * mix(0.16, 0.30, smoothstep(0.03, 0.10, slopeMag)));',
        '#endif',
        '  float cupMask = smoothstep(uCup.z * 1.2, uCup.z * 1.9, length(vWorldPos.xz - uCup.xy));',
        '  float edgeMask = smoothstep(0.12, 0.95, vEdge);',
        '  float camDist = distance(cameraPosition, vWorldPos);',
        '  float distMask = 1.0 - smoothstep(uMaxDist * 0.48, uMaxDist, camDist);',
        '  float alpha = arrowA * cupMask * edgeMask * distMask * uAlpha;',
        '  if (alpha < 0.004) discard;',
        '#ifdef REAL_GREEN',
        '  vec3 col = mix(vec3(0.90, 0.95, 0.88), vec3(1.0, 0.70, 0.40), smoothstep(0.012, 0.075, slopeMag));',
        '#else',
        '  vec3 col = mix(vec3(0.96, 0.97, 0.94), vec3(1.0, 0.62, 0.30), smoothstep(0.03, 0.11, slopeMag));',
        '#endif',
        '  gl_FragColor = vec4(col, alpha);',
        '}'
    ].join('\n');

    /* ── Home Turf 3D curved grass blades (render-grass.js → addGrassBlades) ──

       Single opaque InstancedBufferGeometry draw call (zero alphaTest, zero
       discard = full hardware Early-Z on mobile and desktop). Each instance
       draws a tuft of four curved blades spliced into MeshLambertMaterial so
       blades receive real-time shadows from the ball, club, trees and terrain,
       follow the hole's lights and fog, and never recompile when lights dim
       or quality tiers change.

       Per-vertex base geometry (20 verts, 12 tris = 4 blades per tuft):
         position = (side [-1..+1], t [0..1], taper [1..0])
         aBlade   = (offsetX, offsetZ, heightMul, angleOffset)
       Per-instance attributes:
         aRoot = (worldX, worldY, worldZ, height)
         aSpec = (yaw, lean, width, seed)
         aKind = (fwy, pineZ, straw, clumpShade) */

    var BLADE_VS_HEAD = [
        GUST,
        'attribute vec4 aBlade;',
        'attribute vec4 aRoot;',
        'attribute vec4 aSpec;',
        'attribute vec4 aKind;',
        'uniform float uBladeS;',
        'uniform float uBladeTime;',
        'uniform vec3 uBladeWind;',
        'uniform vec4 uBladeBall;',
        'uniform vec4 uBladeClub;',
        'uniform vec4 uBladeZone;',
        'uniform float uBladeShow;',
        ROUGH_ENDS,
        'uniform vec3 uBladeColRough;',
        'uniform vec3 uBladeColFwy;',
        'uniform vec3 uBladeSunDir;',
        'uniform vec3 uBladeSunCol;',
        'uniform float uBladeWet;',
        'uniform float uBladeBiome;',
        'uniform vec4 forestA;',
        'uniform float uBladeMowK;',
        'uniform vec4 uBladeTrack[16];',
        'uniform vec4 uBladeTrackBox;',
        'uniform vec2 uBladeTrackW;',
        'varying vec3 vBladeCol;',
        LATTICE,
        'float bNoise(vec2 p){ return latticeNoise(p); }',
        ''
    ].join('\n');

    var BLADE_VS_NORMAL = [
        // Three.js r128 does not upload `cameraPosition` for plain MeshLambertMaterial
        // (only Shader/Phong/Standard/Toon/envMap), leaving it at (0,0,0). Recover the
        // exact world-space camera position from the orthonormal viewMatrix instead.
        'vec3 bCamPos = -vec3(',
        '  dot(viewMatrix[0].xyz, viewMatrix[3].xyz),',
        '  dot(viewMatrix[1].xyz, viewMatrix[3].xyz),',
        '  dot(viewMatrix[2].xyz, viewMatrix[3].xyz)',
        ');',
        'float g3BladeT = position.y;',
        'float bSide = position.x;',
        'float bTaper = position.z;',
        'float bYaw0 = aSpec.x;',
        'float bLean0 = aSpec.y;',
        'float bWidth = aSpec.z;',
        'float bSeed = aSpec.w;',
        'float bFwy = aKind.x;',
        'float bPine = aKind.y;',
        'float bStraw = aKind.z;',
        'float bClump = aKind.w;',
        // Rotate each blade's root offset within the 4-blade tuft by the tuft yaw.
        'float bCs = cos(bYaw0), bSn = sin(bYaw0);',
        'float bSpread = mix(1.0, 1.35, bFwy) * clamp(bWidth * 1550.0 / uBladeS, 0.85, 3.0) * uBladeS;',
        'vec2 bLocalOff = vec2(aBlade.x * bCs - aBlade.y * bSn, aBlade.x * bSn + aBlade.y * bCs) * bSpread;',
        'vec3 bRoot = aRoot.xyz + vec3(bLocalOff.x, 0.0, bLocalOff.y);',
        'float bH = aRoot.w * aBlade.z;',
        'float bYaw = bYaw0 + aBlade.w * (1.0 - bFwy * 0.72);',
        'float bLean = bLean0 * (0.76 + 0.48 * fract(bSeed * 7.13 + aBlade.w));',
        'float bSubSeed = fract(bSeed + aBlade.w * 0.15915);',
        // Smoothly taper blades to zero height across the outer blend rim.
        'float bRimD = length(bRoot.xz - uBladeZone.xy);',
        'float bRimFade = uBladeZone.w > 0.0 ? (1.0 - smoothstep(uBladeZone.z, uBladeZone.w, bRimD)) : 0.0;',
        'bH *= bRimFade * uBladeShow;',
        'vec2 bDir = vec2(sin(bYaw), cos(bYaw));',
        // Graceful upright ryegrass/fescue arch: stiff vertical stalk curving near the tip.
        'float bT2 = g3BladeT * g3BladeT;',
        'float bBend = bLean * (0.18 * g3BladeT + 0.82 * bT2);',
        'vec2 bArch = bDir * (bH * bBend);',
        'float bY = bH * (g3BladeT - 0.24 * bLean * bLean * bT2 * g3BladeT);',
        // Travelling gust waves (phase-locked to turfGust & rough-tufts) + organic cross-wind tip flutter.
        'float bWSpd = uBladeWind.z;',
        'vec2 bGustPos = uBladeS > 1.5 ? bRoot.xz : bRoot.xz * 0.65;',
        'float bWave = turfGust(bGustPos);',
        'float bWPh = uBladeTime * 1.45 - dot(bRoot.xz, uGust.xy) * (uBladeS > 1.5 ? 0.55 : 1.15);',
        'float bFlut = sin(bWPh * 2.25 + bSubSeed * 6.283 + dot(bRoot.xz, vec2(1.9, -1.4)));',
        'float bGust = 0.38 + 0.32 * sin(bWPh) + 0.85 * bWave + 0.18 * bFlut;',
        'vec2 bPerp = vec2(-uBladeWind.y, uBladeWind.x);',
        'vec2 bWindOff = (uBladeWind.xy * bGust + bPerp * (bFlut * 0.22 * (0.35 + 0.65 * bWSpd))) * ((0.045 + 0.16 * bWSpd) * bH * bT2);',
        'bY = max(0.0, bY - length(bWindOff) * 0.26 * g3BladeT);',
        // Physical parting around the ball: crushed directly underfoot, gracefully
        // bent outward so slender blades cradle the white dimpled sphere cleanly.
        'float bLaid = 0.0;',
        'if (uBladeBall.w > 0.0 && abs(uBladeBall.y - bRoot.y) < bH + uBladeBall.w * 3.5) {',
        '  vec2 bOff = bRoot.xz - uBladeBall.xz;',
        '  float bD = length(bOff);',
        '  float bR = uBladeBall.w;',
        '  float bPushR = bR * 2.15;',
        '  if (bD < bPushR) {',
        '    float bP = 1.0 - smoothstep(bR * 0.40, bPushR, bD);',
        '    vec2 bPDir = bD > 1e-4 ? bOff / bD : bDir;',
        '    bArch += bPDir * (bP * bR * 1.05 * g3BladeT);',
        '    float bUnder = 1.0 - smoothstep(bR * 0.35, bR * 1.15, bD);',
        '    bY *= mix(1.0, 0.14, bP * bUnder);',
        '  }',
        // Gentle parting right in the narrow eye-to-ball sightline so the upper
        // ball stays readable at address while tall rough still frames its base.
        '  vec2 bEyeV = bCamPos.xz - uBladeBall.xz;',
        '  float bEyeL = length(bEyeV);',
        '  if (bEyeL > bR * 2.5) {',
        '    vec2 bEyeU = bEyeV / bEyeL;',
        '    float bAlong = dot(bOff, bEyeU);',
        '    float bReach = min(bEyeL * 0.36, bR * 10.0);',
        '    if (bAlong > bR * 0.4 && bAlong < bReach) {',
        '      vec2 bPerpV = bOff - bEyeU * bAlong;',
        '      float bPerpD = length(bPerpV);',
        '      float bStripW = bR * 1.65;',
        '      if (bPerpD < bStripW) {',
        '        float bSW = (1.0 - smoothstep(bR * 0.45, bStripW, bPerpD)) * (1.0 - smoothstep(bReach * 0.25, bReach, bAlong));',
        '        vec2 bSideDir = bPerpD > 1e-4 ? bPerpV / bPerpD : vec2(-bEyeU.y, bEyeU.x);',
        '        bArch += bSideDir * (bSW * bR * 0.72 * g3BladeT);',
        '        bY *= mix(1.0, 0.62, bSW * (1.0 - bFwy));',
        '      }',
        '    }',
        '  }',
        '}',
        // Physical parting under & around the addressed clubhead (zero crown clipping).
        'if (uBladeClub.w > 0.0 && abs(uBladeClub.y - bRoot.y) < bH + uBladeClub.w * 2.5) {',
        '  vec2 cOff = bRoot.xz - uBladeClub.xz;',
        '  float cD = length(cOff);',
        '  float cR = uBladeClub.w;',
        '  if (cD < cR * 1.45) {',
        '    float cP = 1.0 - smoothstep(cR * 0.28, cR * 1.45, cD);',
        '    vec2 cDir = cD > 1e-4 ? cOff / cD : bDir;',
        '    bArch += cDir * (cP * cR * 0.62 * g3BladeT);',
        '    bY *= mix(1.0, 0.14, cP * (1.0 - smoothstep(cR * 0.38, cR * 1.18, cD)));',
        '  }',
        '}',
        // Pressed blades along the ball's recent rolled track.
        'if (uBladeTrackW.x > 0.0 && bRoot.x > uBladeTrackBox.x && bRoot.x < uBladeTrackBox.z &&',
        '    bRoot.z > uBladeTrackBox.y && bRoot.z < uBladeTrackBox.w) {',
        '  for (int ti = 0; ti < 15; ti++) {',
        '    vec4 ta = uBladeTrack[ti], tb = uBladeTrack[ti + 1];',
        '    if (ta.w < 0.0 || tb.w < 0.0) continue;',
        '    vec2 ab = tb.xz - ta.xz;',
        '    float th = clamp(dot(bRoot.xz - ta.xz, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);',
        '    float td = length(bRoot.xz - ta.xz - ab * th) / uBladeTrackW.x;',
        '    float tage = uBladeTrackW.y - mix(ta.w, tb.w, th);',
        '    float tp = smoothstep(0.0, 4.0, float(ti) + th) * (1.0 - smoothstep(0.45, 1.0, td)) * (1.0 - smoothstep(' + (TRACK_LIFE * 0.35).toFixed(3) + ', ' + TRACK_LIFE.toFixed(3) + ', tage));',
        '    if (tp > bLaid) bLaid = tp;',
        '  }',
        '  bY *= mix(1.0, 0.32, bLaid);',
        '}',
        // Slender needle width with distance anti-aliasing floor (~1.1 px)
        // and partial edge-on billboarding so blades never vanish to 0 px edge-on.
        'vec2 bToCam = bCamPos.xz - bRoot.xz;',
        'float bCamD = length(bCamPos - bRoot);',
        'vec2 bCamDir = bToCam / max(length(bToCam), 1e-4);',
        'vec2 bCamRight = vec2(-bCamDir.y, bCamDir.x);',
        'vec2 bRight = vec2(bDir.y, -bDir.x);',
        'float bEdgeOn = 1.0 - abs(dot(bDir, bCamDir));',
        'vec2 bAimRight = dot(bRight, bCamRight) >= 0.0 ? bCamRight : -bCamRight;',
        'bRight = normalize(mix(bRight, bAimRight, bEdgeOn * 0.65));',
        'float bMinW = bCamD * 0.00110;',
        'float bHalfW = 0.5 * max(bWidth, bMinW) * bTaper * step(0.0004 * uBladeS, bH);',
        'vec3 g3BladePos = bRoot + vec3(bArch.x + bWindOff.x + bRight.x * bSide * bHalfW, bY, bArch.y + bWindOff.y + bRight.y * bSide * bHalfW);',
        // How far a blade is towards plain turf. From a standing player's eye a
        // blade is under a pixel wide, so its own light and shade is only
        // noise there, and the dense middle of the patch drew as a dark
        // speckled disc under the ball.
        'float bSoft = clamp(max(smoothstep(0.26 * uBladeS, 1.35 * uBladeS, bCamD), smoothstep(0.22, 0.92, bRimD / max(uBladeZone.w, 1e-4))), 0.0, 1.0);',
        'float bSoftF = uBladeS > 1.5 ? max(bSoft, bFwy * 0.92) : bSoft;',
        // Curved rounded cross-section normal for crisp per-blade spine catchlights.
        'vec3 g3BladeWorldN = normalize(vec3(',
        '  -bDir.x * (0.24 + 0.48 * bLean * g3BladeT) + bRight.x * bSide * 0.52,',
        '  0.90 - 0.32 * bLean * g3BladeT,',
        '  -bDir.y * (0.24 + 0.48 * bLean * g3BladeT) + bRight.y * bSide * 0.52',
        '));',
        'g3BladeWorldN = normalize(mix(g3BladeWorldN, vec3(0.0, 1.0, 0.0), clamp(bSoftF * (uBladeS > 1.5 ? 0.98 : 0.88), 0.0, 1.0)));',
        'vec3 objectNormal = g3BladeWorldN;',
        // Colour matched to the underlying turf stack, biome & mower stripes,
        // with deep dark mossy roots and lush sunlit olive-emerald tips.
        'float bPatch = bNoise(bRoot.xz * 0.30) * 0.62 + bNoise(bRoot.xz * 1.4) * 0.38;',
        'float bMowS = uBladeS > 1.5 ? smoothstep(-0.45, 0.45, sin(bRoot.z * uBladeMowK)) : mix(0.18, 0.82, smoothstep(-0.8, 0.8, sin(bRoot.z * uBladeMowK)));',
        'float bMow = mix(0.5, bMowS, bFwy);',
        'vec3 bCol = mix(uBladeColRough, uBladeColFwy, bFwy);',
        'bCol *= mix(0.90, 1.10, bMow) * (0.95 + 0.10 * bPatch);',
        'float bWild = smoothstep(0.34, 0.74, bNoise(bRoot.xz * 0.12 + vec2(31.7, 5.3)) * 0.55 + bNoise(bRoot.xz * 0.47 + vec2(3.9, 23.1)) * 0.45);',
        'vec3 bFwyWild = uBladeS > 1.5 ? vec3(1.0) : mix(FWY_LUSH, FWY_DRY, bWild);',
        'bCol *= mix(mix(ROUGH_LUSH, ROUGH_DRY, bWild), bFwyWild, bFwy);',
        'if (uBladeBiome > 0.5) {',
        '  float bMac = bNoise(bRoot.xz * 0.075);',
        '  float bMid = bNoise(bRoot.xz * 0.21 + vec2(17.3, 9.1));',
        '  float bFin = bNoise(bRoot.xz * 0.72 - vec2(4.2, 13.7));',
        '  float bLush = uBladeBiome > 2.5 ? 0.4 : 1.0;',
        '  vec3 bDry = mix(vec3(0.92, 1.00, 0.92), vec3(1.10, 1.03, 0.85), smoothstep(0.25, 0.78, bMac * 0.65 + bMid * 0.35)) * (0.95 + 0.10 * bFin);',
        '  bDry = mix(vec3(1.0), bDry, bLush);',
        '  vec3 bMead = bCol * mix(vec3(1.0), mix(vec3(0.94, 1.02, 0.88), vec3(1.08, 1.02, 0.85), bMac * 0.6 + bMid * 0.4), bLush);',
        '  float bDuff = smoothstep(0.46, 0.80, bMac * 0.62 + bFin * 0.38);',
        '  vec3 bPineC = bCol * mix(vec3(0.84, 0.88, 0.72), vec3(0.82, 0.64, 0.46), bDuff) * (0.86 + 0.24 * bFin);',
        '  bCol = mix(mix(bMead, bPineC, bPine), bCol * bDry, bFwy);',
        '}',
        // A forest floor is needles and straw where the ball has parted it (render-forest.js).
        'if (forestA.w > 0.5) bCol = mix(bCol, vec3(0.40, 0.33, 0.19), bPine * (1.0 - bFwy));',
        // Natural per-blade emerald/olive variation + occasional fine dry straw stalk.
        'vec3 bHue = mix(vec3(0.76, 0.98, 0.78), vec3(1.16, 1.08, 0.74), bSubSeed);',
        'bCol *= mix(bHue, vec3(1.0), bSoftF * 0.75);',
        'float bDryStem = smoothstep(0.90, 0.98, fract(bStraw + aBlade.w * 0.23)) * (1.0 - bFwy * 0.85);',
        'bCol = mix(bCol, bCol * vec3(1.26, 1.08, 0.66), bDryStem * 0.68 * (1.0 - bSoftF * 0.72));',
        // Deep root shadow AO up close on rough (preserving 4-inch thatch depth),
        // calmer on manicured fairways so sub-pixel blades blend into velvet nap
        // instead of scattering dark pepper dots around the tee.
        'float bRootAO = mix(mix(0.30, 0.86, bFwy) * mix(0.84 + 0.28 * bClump, 0.94 + 0.12 * bClump, bFwy), mix(0.90, 0.98, bFwy), bSoftF);',
        'float bTipMul = mix(mix(1.24, 1.08, bFwy), mix(1.06, 1.04, bFwy), bSoftF);',
        'float bCurve = sqrt(max(g3BladeT, 0.0)) * 0.34 + g3BladeT * 0.66;',
        'float bGrad = mix(bRootAO, bTipMul, bCurve);',
        'bCol *= bGrad * (1.0 + 0.20 * bLaid);',
        // Subtle sunlit chartreuse tip warmth (suppressed in rain & at the outer rim).
        'vec3 bWarmTip = vec3(0.70, 0.86, 0.32) * (1.0 - uBladeWet * 0.24);',
        'bCol = mix(bCol, max(bCol, bWarmTip * 0.82), bT2 * 0.14 * (1.0 - uBladeWet) * (1.0 - bFwy * 0.55) * (1.0 - bSoftF * 0.65));',
        'bCol *= mix(vec3(1.0), uBladeS > 1.5 ? (0.97 + vec3(0.30, 0.27, 0.16) * bWave) : (1.0 + vec3(0.13, 0.12, 0.07) * bWave * (0.35 + 0.65 * g3BladeT)), 1.0 - bFwy);',
        'vBladeCol = bCol;'
    ].join('\n');

    var BLADE_VS_BODY = 'vec3 transformed = g3BladePos;';

    var BLADE_VS_LIGHTS = [
        '#include <lights_lambert_vertex>',
        '#ifdef DOUBLE_SIDED',
        '  vIndirectBack = vIndirectFront;',
        '  vLightBack = mix(max(vLightBack, vLightFront * 0.82), vLightFront, bSoftF);',
        '#endif',
        'vec3 bView = normalize(bCamPos - g3BladePos + vec3(0.0, 1e-5, 0.0));',
        'float bBack0 = clamp(dot(bView, -uBladeSunDir), 0.0, 1.0);',
        'float bBack = bBack0 * bBack0 * bBack0;',
        'vec3 bHalf = normalize(uBladeSunDir + bView);',
        'float bSpec = pow(max(dot(g3BladeWorldN, bHalf), 1e-4), mix(26.0, 44.0, uBladeWet)) * mix(0.18, 0.36, uBladeWet) * g3BladeT;',
        'vec3 bTrans = uBladeSunCol * vec3(0.50, 0.82, 0.20) * ((0.03 + 0.44 * bBack) * g3BladeT * g3BladeT * (1.0 - uBladeWet * 0.45));',
        'vec3 bGlint = uBladeSunCol * bSpec + bTrans;',
        'vLightFront += bGlint;',
        '#ifdef DOUBLE_SIDED',
        '  vLightBack += bGlint;',
        '#endif'
    ].join('\n');

    var BLADE_FS_HEAD = 'varying vec3 vBladeCol;\n';

    var BLADE_FS_COLOR = [
        '#include <color_fragment>',
        '  diffuseColor.rgb *= vBladeCol;'
    ].join('\n');

    G3.shaders = {
        GUST: GUST,
        BLACKHOLE_VS: BLACKHOLE_VS,
        BLACKHOLE_FS: BLACKHOLE_FS,
        TURF_LOD: TURF_LOD,
        LATTICE: LATTICE,
        ROUGH_ENDS: ROUGH_ENDS,
        SKY_VS: SKY_VS,
        SKY_FS: SKY_FS,
        CLOUD_FS: CLOUD_FS,
        WATER_VS: WATER_VS,
        WATER_FS: WATER_FS,
        LAVA_FS: LAVA_FS,
        TURF_VS_HEAD: TURF_VS_HEAD,
        TURF_VS_BODY: TURF_VS_BODY, FOREST_SINK: FOREST_SINK, BED_SINK: BED_SINK,
        RELIEF_VS_HEAD: RELIEF_VS_HEAD,
        RELIEF_VS_BODY: RELIEF_VS_BODY,
        TURF_FS_HEAD: TURF_FS_HEAD,
        TURF_FS_BODY: TURF_FS_BODY,
        BLADE_VS_HEAD: BLADE_VS_HEAD,
        BLADE_VS_NORMAL: BLADE_VS_NORMAL,
        BLADE_VS_BODY: BLADE_VS_BODY,
        BLADE_VS_LIGHTS: BLADE_VS_LIGHTS,
        BLADE_FS_HEAD: BLADE_FS_HEAD,
        BLADE_FS_COLOR: BLADE_FS_COLOR,
        TRACK_LIFE: TRACK_LIFE,
        CUP_VS_HEAD: CUP_VS_HEAD,
        CUP_VS_BODY: CUP_VS_BODY,
        CUP_FS_HEAD: RIM_FS + CUP_FS_HEAD,
        RIM_TINT: RIM_TINT,
        PATH_GROUND: PATH_GROUND, CUP_FS_BODY: CUP_FS_BODY,
        cupTest: CUP_TEST,
        RANGE_VS_HEAD: RANGE_VS_HEAD,
        RANGE_VS_BODY: RANGE_VS_BODY,
        CRAG_GLSL: CRAG_GLSL,
        HEW_GLSL: HEW_GLSL,
        RANGE_FS_HEAD: RANGE_FS_HEAD,
        RANGE_FS_BODY: RANGE_FS_BODY,
        RANGE_FS_FOG: RANGE_FS_FOG,
        SUR_VS_HEAD: SUR_VS_HEAD,
        SUR_VS_BODY: SUR_VS_BODY,
        SUR_FS_HEAD: SUR_FS_HEAD, LAND_FS_NEAR: LAND_FS_NEAR,
        SUR_FS_BODY: SUR_FS_BODY,
        LAND_FS_BODY: LAND_FS_BODY,
        LAND_FS_FOG: LAND_FS_FOG,
        RIDGE_VS: RIDGE_VS,
        RIDGE_FS: RIDGE_FS,
        BALL_VS_HEAD: BALL_VS_HEAD,
        BALL_VS_BODY: BALL_VS_BODY,
        BALL_FS_HEAD: BALL_FS_HEAD,
        BALL_FS_COLOR: BALL_FS_COLOR,
        BALL_FS_NORMAL: BALL_FS_NORMAL,
        BALL_FS_EMISSIVE: BALL_FS_EMISSIVE,
        ballShader: ballShader,
        BALL_GLASS_VS: BALL_GLASS_VS,
        BALL_GLASS_FS: BALL_GLASS_FS,
        BALL_VOID_VS: BALL_VOID_VS,
        BALL_VOID_FS: BALL_VOID_FS,
        GREEN_GRID_VS: GREEN_GRID_VS,
        GREEN_GRID_FS: GREEN_GRID_FS,
        GREEN_ARROW_FS: GREEN_ARROW_FS
    };

})(window.G3);
