/* Every texture in the game, drawn into a canvas at load. No image files to
   ship, no requests to fail, and the palette moves with the theme.

   This file exists so that "what a surface is made of" is one place and
   "where the surfaces go" is another. It also owns the one rule that keeps
   the texture count down:

   **A surface texture is shared, and the tiling lives in the geometry.**

   Each pad used to get its own clone of the grass with `repeat` set to that
   pad's size, which is one GPU texture per pad — a 512² green uploaded a
   dozen times over for a hole with a dozen pads, and a fresh dozen on every
   hole load. Instead the pad's own UVs are written when it is built (see
   `render.worldUv`), so one texture serves every pad of a kind at every size.
   `SCALE` is the world size one tile covers and is the number both halves
   have to agree on, which is why it lives here beside the textures rather
   than beside the geometry.

   Those UVs are anchored to the **world**, not to the pad. A pad-anchored
   tiling restarts its pattern at every seam, which on a fairway means the mow
   bands stop and start again at each join; anchored to the world they run
   unbroken across a whole hole, and two pads of the same size stop being
   copies of each other.

   The one thing that still needs `repeat` is the green's bump map, which
   tiles finer than its colour map. That ratio is a constant rather than a
   pad size, so a single shared texture carries it. */
(function (G3) {
    'use strict';

    /* How many world units one tile of each surface covers. Change one of
       these and the pads retile; nothing else has to be told. */
    /* Fairway and green are the same turf drawn twice: the same mottling, the
       same blades, the same tiling arithmetic — and one difference, which is
       that the fairway is the one with the mower's stripes on it.

       That is where they part company, and it is the right place for them to.
       A green is cut every morning in one direction by a walking mower and
       reads as a single tone; the two-tone banding everybody recognises is a
       fairway cut, laid down by a machine going up one pass and back down the
       next. Drawing the bands into both — which is what tiling one canvas at
       two sizes did — gave the greens a fairway's coat, and the wider the mow
       the more it looked like it. So there are two canvases now, and the
       renderer darkens the fairway and grows it longer on top of that
       (buildSurfaces, SHELL_HEIGHT). */
    var SCALE = { green: 3.5, fairway: 6, sand: 2, wood: 2, rough: 2, ice: 5, glass: 4 };
    var GRASS_BUMP_SCALE = 0.8;      // the blades are finer than the mow bands

    /* The width of one pass of the mower, in world units, and the one number
       the things that draw a stripe have to agree on: the pale-and-dark
       banding drawn into the fairway's colour map, the direction the blades
       are combed in the shell sheet below, and the stripe the renderer's turf
       shader brightens. Get them out of step and a fairway has two sets of
       stripes on it.

       MOW is the walking mower's width, which is the comb in the shell sheet
       and the scale nothing else on a hole is cut at; MOW_WIDE is the gang
       mower that does the fairways, and it is the number the bands and the
       shader's stripe are drawn at out there. */
    var MOW = 0.875;
    var MOW_WIDE = MOW * 1.7;

    // A shell tile is one there-and-back of the mower, so the sheet can carry
    // the comb — one pass leaning away, the next leaning back.
    var SHELL_SCALE = { green: MOW * 2, fairway: MOW * 3.4, rough: 1.6 };

    var maxAniso = 1;
    var shared = {};                  // the per-theme surface set, disposed together
    var rocks = {};                   // by tint, kept for the life of the page
    var extras = {};                  // dimple, dot, the blade sheets — built once

    function canvasTex(size, draw) {
        var cv = document.createElement('canvas');
        cv.width = cv.height = size;
        draw(G3.paper(cv), size);
        var t = G3.paperTex(cv);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        return t;
    }

    /* Grass is three things stacked: a mow pattern, a mat of blades, and dirt.
       The bands are what make a fairway read as a surface rather than a flat
       colour when the camera is low, the blades give it something for the light
       to catch at close range, and the mottling stops the tiling from showing
       as a grid on the big pads.

       `mow` is the width of one pass in world units, and `scale` how many world
       units this tile covers — the two of them are the band in texels. A green
       asks for no mow at all and gets the sheet without the bands: mottled,
       bladed and one tone, which is what a green is. It is filled halfway
       between the theme's two grass colours rather than with the darker of
       them, so the surface keeps the tone the banded one averaged out to and
       only the cut lines go. */
    function grassTexture(theme, scale, mow) {
        return canvasTex(512, function (g, s) {
            var i, n, x, y, a;
            g.fillStyle = mow ? theme.grass[0]
                : new THREE.Color(theme.grass[0])
                    .lerp(new THREE.Color(theme.grass[1]), 0.5).getStyle();
            g.fillRect(0, 0, s, s);

            /* Mow bands, with a soft seam so the roller looks like a roller —
               one pass of the mower wide, which is what the turf shader
               brightens at the same width out on the same ground. */
            var band = mow ? Math.round(s * mow / scale) : 0;
            for (i = 0; band && i < s; i += band * 2) {
                var grd = g.createLinearGradient(0, i, 0, i + band);
                grd.addColorStop(0, theme.grass[1]);
                grd.addColorStop(1, theme.grass[0]);
                g.fillStyle = grd;
                g.fillRect(0, i, s, band);
            }

            // Broad mottling: light and shade at a scale bigger than a blade.
            for (n = 0; n < 90; n++) {
                g.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '255,255,255,' : '0,0,0,') +
                    (0.015 + Math.random() * 0.03) + ')';
                g.beginPath();
                g.arc(Math.random() * s, Math.random() * s, 20 + Math.random() * 70, 0, 6.283);
                g.fill();
            }

            // Blades: short strokes leaning a few degrees off vertical, batched
            // by tone/alpha bucket so 5,200 blades cost 6 path strokes instead
            // of 5,200 state changes.
            var buckets = [
                'rgba(255,255,255,0.03)', 'rgba(255,255,255,0.05)', 'rgba(255,255,255,0.07)',
                'rgba(0,0,0,0.03)', 'rgba(0,0,0,0.05)', 'rgba(0,0,0,0.07)'
            ];
            var per = Math.ceil(5200 / buckets.length), b;
            g.lineWidth = 1;
            for (b = 0; b < buckets.length; b++) {
                g.strokeStyle = buckets[b];
                g.beginPath();
                for (n = 0; n < per; n++) {
                    x = Math.random() * s; y = Math.random() * s;
                    a = (Math.random() - 0.5) * 0.5;
                    g.moveTo(x, y);
                    g.lineTo(x + Math.sin(a) * 6, y - Math.cos(a) * 6);
                }
                g.stroke();
            }
        });
    }

    /* A height field for the same blades, so the light rakes across the green
       instead of lying on it flat. Cheap: one greyscale canvas, no normal maths
       — three.js turns a bump map into normals for us. Drawn as seamless
       wrapped blade strokes rather than blocky rectangles so raking light
       reads as organic nap. */
    function grassBump() {
        return canvasTex(256, function (g, s) {
            var n, x, y, a, len, dx, dy, ox, oy;
            g.fillStyle = '#808080';
            g.fillRect(0, 0, s, s);
            g.lineCap = 'round';
            var buckets = [
                ['rgba(255,255,255,0.22)', 1.1], ['rgba(255,255,255,0.34)', 1.5],
                ['rgba(0,0,0,0.20)', 1.1], ['rgba(0,0,0,0.32)', 1.5]
            ];
            for (var b = 0; b < buckets.length; b++) {
                g.strokeStyle = buckets[b][0];
                g.lineWidth = buckets[b][1];
                g.beginPath();
                for (n = 0; n < 1350; n++) {
                    x = Math.random() * s; y = Math.random() * s;
                    a = (Math.random() - 0.5) * 1.15;
                    len = 4 + Math.random() * 5.5;
                    dx = Math.sin(a) * len; dy = -Math.cos(a) * len;
                    for (ox = -s; ox <= s; ox += s) {
                        for (oy = -s; oy <= s; oy += s) {
                            if (x + ox < -10 || x + ox > s + 10 || y + oy < -10 || y + oy > s + 10) continue;
                            g.moveTo(x + ox, y + oy);
                            g.lineTo(x + ox + dx, y + oy + dy);
                        }
                    }
                }
                g.stroke();
            }
        });
    }

    /* ── the shells ─────────────────────────────────────────────────────

       Shell texturing, which is the one thing in this file that is not a
       picture painted flat. The green is drawn again half a dozen times at
       rising heights and each copy keeps only the blades tall enough to reach
       it, so what the camera looks through is a field of tapering blades with
       air between them — six two-triangle planes and one texture, and it is
       how fur has been drawn in real time for twenty years.

       **The alpha channel is a height field, and that is the whole technique.**
       Layer *n* of *N* keeps a texel only where alpha ≥ n/N (three.js's
       `alphaTest`). Everything below is about what to write into it.

       A blade is *not* a vertical stroke of constant alpha. That was the first
       attempt and it is why the first version read as speckle: a stroke with
       one alpha value is either wholly in a layer or wholly out of it, so
       every shell was the same mat with a different number of dots in it and
       nothing ever tapered. What a blade actually occupies is a *smear*: at
       height y it stands at its root plus its lean times y, narrowing as it
       goes. So the texel at the root end belongs to the bottom of the blade
       and the texel at the far end to its tip — which is to say **alpha has to
       climb along the blade, from nothing at the root to the blade's full
       height at the tip, while the blade narrows.** Do that and a low shell
       keeps the whole smear, a high one keeps only the tip, and the mat
       tapers and leans at the same time, for free.

       Which is one tapered triangle under a gradient per blade, ten thousand
       of them. Ten thousand `createLinearGradient` calls is a quarter of a
       second, so the blade is drawn *once* into a small sprite and stamped —
       rotated, scaled and with `globalAlpha` set to its height, which scales
       the whole ramp and so sets the blade's height in one number.

       Under the blades is the **thatch**: two-by-four texel strands written
       straight into an ImageData, dense enough to hide the ground and low
       enough in the height field that only the bottom shell or two keep any of
       it. Ten thousand blades cover about a quarter of the sheet; the thatch
       covers most of the rest, and a lawn you can see the soil through is a
       lawn in August.

       And the **comb**: the top half of the sheet leans one way and the bottom
       half the other, because a tile is `MOW * 2` across and a mower goes up
       one stripe and back down the next. It is the lie of the blades that
       makes a fairway's bands look mown rather than painted, and it is the
       reason the sheet is anchored to the world rather than to the pad (see
       `render.worldUv`) — so the bands run unbroken across every pad of a hole
       instead of restarting at each seam. On a green, where nothing else is
       striped, what survives of it is a little life in the nap and no band at
       all: the sheet is the same, and the colour map and the shader that would
       have banded it are not (grassTexture, render.buildSurfaces).

       None of this depends on the theme — the blades are a pale neutral green
       and the course's own colour arrives as the material's — so the sheets
       are built once at start-up and never rebuilt. */

    // Light, and spread from yellow-green to a cooler blue-green. The material
    // multiplies the theme's own colour through these, so they are a variation
    // rather than a palette.
    var BLADE_TINTS = [
        '214,224,178', '196,214,164', '228,228,186', '178,204,158',
        '206,208,192', '188,198,152', '224,232,200', '170,192,150'
    ];

    /* One blade, as a sprite: a triangle wide at the root and narrow at the
       tip, under a gradient that runs from transparent at the root to solid at
       the tip. Stamping this *is* writing a height ramp along the blade. */
    function bladeSprite(rgb) {
        var cv = document.createElement('canvas');
        cv.width = 16; cv.height = 48;
        var g = G3.paper(cv);
        var grd = g.createLinearGradient(0, 48, 0, 0);
        grd.addColorStop(0, 'rgba(' + rgb + ',0)');
        grd.addColorStop(0.4, 'rgba(' + rgb + ',0.34)');
        grd.addColorStop(1, 'rgba(' + rgb + ',1)');
        g.fillStyle = grd;
        g.beginPath();
        g.moveTo(0.5, 48);
        g.lineTo(15.5, 48);
        g.lineTo(9.4, 0);
        g.lineTo(6.6, 0);
        g.closePath();
        g.fill();
        return cv;
    }

    var blades = null;
    function bladeSprites() {
        if (!blades) {
            blades = [];
            for (var i = 0; i < BLADE_TINTS.length; i++) blades.push(bladeSprite(BLADE_TINTS[i]));
        }
        return blades;
    }

    /* The mat under the blades. Strands two texels wide and four tall, most of
       them present, none of them tall — so this is what the bottom shell is
       made of and what every shell above it throws away. Written as raw pixels
       rather than drawn: a million texels through putImageData is forty
       milliseconds, and forty thousand more little fills is not. */
    function thatch(g, s, cover, top) {
        var sw = s >> 1, sh = s >> 2;
        var seed = new Float32Array(sw * sh), i;
        for (i = 0; i < seed.length; i++) seed[i] = Math.random();

        var img = g.createImageData(s, s);
        var d = img.data;
        var x, y, v, a, tint;
        for (y = 0; y < s; y++) {
            for (x = 0; x < s; x++) {
                v = seed[(y >> 2) * sw + (x >> 1)];
                i = (y * s + x) * 4;
                tint = 186 + ((v * 71) | 0);
                d[i] = tint;
                d[i + 1] = tint + 12;
                d[i + 2] = tint - 26;
                /* Below the cover fraction there is no strand — but not alpha
                   zero either. A canvas keeps its colours multiplied by their
                   own alpha, so a fully transparent texel has no colour left
                   to remember and the filtering between a blade and the gap
                   beside it would fade towards black. A hair of alpha, well
                   under the lowest cutoff, gives every texel a colour without
                   letting any of it survive the alphaTest. */
                a = v < cover ? 0.012 : 0.05 + (v - cover) / (1 - cover) * top;
                d[i + 3] = (a * 255) | 0;
            }
        }
        g.putImageData(img, 0, 0);
    }

    /* `cells` blades across the sheet, `per` in each jittered cell. `comb`
       splits the sheet into the mower's two directions; without it the blades
       lie every way at once, which is what long grass does. */
    function shellTexture(size, opts) {
        return canvasTex(size, function (g, s) {
            var sp = bladeSprites();
            var px = s / 1024;                 // the sizes below are for 1024²
            var step = s / opts.cells;
            var gx, gy, k, x, y, h, len, wide, ang;

            if (opts.dense) {
                // Continuous dark roots keep the bright soil out of the gaps.
                // Only the tapered strokes reach the higher layers.
                g.fillStyle = 'rgba(164,181,127,0.19)';
                g.fillRect(0, 0, s, s);
            } else thatch(g, s, opts.cover, opts.thatch);

            for (gy = 0; gy < opts.cells; gy++) {
                for (gx = 0; gx < opts.cells; gx++) {
                    for (k = 0; k < opts.per; k++) {
                        x = (gx + Math.random()) * step;
                        y = (gy + Math.random()) * step;
                        // Biased short: a handful of blades standing well above
                        // the rest is what gives the mat a silhouette.
                        h = Math.pow(Math.random(), opts.bias);
                        len = (opts.len + h * opts.grow) * px;
                        wide = len * opts.wide;
                        // The comb. Half the sheet lies up the green and half
                        // lies back down it, and the spread on top of that is
                        // what stops a stripe looking brushed.
                        ang = (opts.comb && y > s / 2 ? Math.PI : 0) +
                            (Math.random() - 0.5) * opts.spread;
                        if (!opts.comb && Math.random() < 0.5) ang += Math.PI;
                        g.globalAlpha = h;
                        g.setTransform(Math.cos(ang), Math.sin(ang),
                            -Math.sin(ang), Math.cos(ang), x, y);
                        g.drawImage(sp[(Math.random() * sp.length) | 0],
                            -wide / 2, -len, wide, len);
                    }
                }
            }
            g.setTransform(1, 0, 0, 1, 0, 0);
            g.globalAlpha = 1;
        });
    }

    /* Sand, fine silica bunker sand.

       Clean pale ivory-quartz sand with wind-drifted ripples, groomed rake
       troughs and dense micro-grain — high enough in value to read as bright
       white-cream golf bunker sand while keeping headroom below white so
       concave bowl shading, lip contact shadow, and raked relief still read
       clearly from both the tee and up close. Soft wrapped tonal patches break
       up tiling on big bunkers. */
    function sandTexture(raked) {
        return canvasTex(512, function (g, s) {
            var n, i, x, y, dx, dy, r, px, py, grd;
            g.fillStyle = '#c4bfb5';
            g.fillRect(0, 0, s, s);
            // Soft broad tonal patches (wrapped seamlessly) so big basins never
            // read as flat paper or a repeating grid.
            for (n = 0; n < 24; n++) {
                px = Math.random() * s; py = Math.random() * s;
                r = 46 + Math.random() * 88;
                var light = n % 2 === 0;
                for (dx = -s; dx <= s; dx += s) {
                    for (dy = -s; dy <= s; dy += s) {
                        if (px + dx + r < 0 || px + dx - r > s || py + dy + r < 0 || py + dy - r > s) continue;
                        grd = g.createRadialGradient(px + dx, py + dy, 0, px + dx, py + dy, r);
                        grd.addColorStop(0, light ? 'rgba(255,253,246,0.12)' : 'rgba(130,120,104,0.13)');
                        grd.addColorStop(1, light ? 'rgba(255,253,246,0)' : 'rgba(130,120,104,0)');
                        g.fillStyle = grd;
                        g.beginPath();
                        g.arc(px + dx, py + dy, r, 0, Math.PI * 2);
                        g.fill();
                    }
                }
            }
            // Broad wind-drifted sand undulations so bunkers keep readable
            // sculpted texture from the tee even after fine grooves mip away.
            for (i = 0; i < 6; i++) {
                y = (i + 0.5) * s / 6;
                g.beginPath();
                for (x = 0; x <= s; x += 8) {
                    var sw = Math.sin(x / s * Math.PI * 2 + i * 1.1) * 9.0 +
                             Math.sin(x / s * Math.PI * 4 - i * 0.7) * 3.5;
                    if (x === 0) g.moveTo(x, y + sw); else g.lineTo(x, y + sw);
                }
                g.strokeStyle = 'rgba(128,118,100,0.085)';
                g.lineWidth = 18;
                g.stroke();
                g.strokeStyle = 'rgba(255,253,246,0.085)';
                g.lineWidth = 12;
                g.translate(0, 12);
                g.stroke();
                g.setTransform(1, 0, 0, 1, 0, 0);
            }
            // Groomed rake ripples: crisp warm trough + sunlit crest, wrapped cleanly.
            for (i = 0; i < 16; i++) {
                y = (i + 0.5) * s / 16;
                g.beginPath();
                for (x = 0; x <= s; x += 6) {
                    var wob = Math.sin(x / s * Math.PI * 2 + i * 0.9) * 4.4 +
                              Math.sin(x / s * Math.PI * 4 + i * 2.1) * 1.8;
                    if (x === 0) g.moveTo(x, y + wob); else g.lineTo(x, y + wob);
                }
                g.strokeStyle = 'rgba(122,112,96,0.145)';
                g.lineWidth = 4.0;
                g.stroke();
                g.strokeStyle = 'rgba(255,253,246,0.165)';
                g.lineWidth = 3.0;
                g.translate(0, 4.0);
                g.stroke();
                g.setTransform(1, 0, 0, 1, 0, 0);
            }
            // Coarse sand gone over by hand (Tyresö, `rakedSand` in a theme):
            // sweeps of a rake's teeth lying across each other.
            for (n = 0; raked && n < 9; n++) {
                px = Math.random() * s; py = Math.random() * s;
                var turn = Math.random() * 6.283, bow = 120 + Math.random() * 180, sweep = 0.35 + Math.random() * 0.4;
                for (dx = -s; dx <= s; dx += s) for (dy = -s; dy <= s; dy += s) for (i = 0; i < 9; i++) {
                    for (var lit = 0; lit < 2; lit++) {
                        g.beginPath();
                        g.arc(px + dx - Math.cos(turn) * bow + lit * 4, py + dy - Math.sin(turn) * bow + lit * 4, bow + i * 13, turn - sweep, turn + sweep);
                        g.strokeStyle = lit ? 'rgba(255,250,242,0.22)' : 'rgba(96,82,70,0.24)';
                        g.lineWidth = 4.4;
                        g.stroke();
                    }
                }
            }
            // Fine quartz mineral grain written directly to ImageData (orders of
            // magnitude faster than thousands of fillRect calls on theme switches).
            var img = g.getImageData(0, 0, s, s), d = img.data, k, j, u;
            for (k = 0; k < d.length; k += 4) {
                u = Math.random();
                if (u < 0.25) {
                    j = 12 + (Math.random() * 16 | 0);
                    d[k] = Math.min(255, d[k] + j);
                    d[k + 1] = Math.min(255, d[k + 1] + j);
                    d[k + 2] = Math.min(255, d[k + 2] + j - 1);
                } else if (u < 0.50) {
                    j = 10 + (Math.random() * 15 | 0);
                    d[k] = Math.max(0, d[k] - j);
                    d[k + 1] = Math.max(0, d[k + 1] - j);
                    d[k + 2] = Math.max(0, d[k + 2] - j - 2);
                } else if (u < 0.58) {
                    d[k] = Math.max(0, d[k] - 6);
                    d[k + 1] = Math.max(0, d[k + 1] - 9);
                    d[k + 2] = Math.max(0, d[k + 2] - 14);
                }
            }
            g.putImageData(img, 0, 0);
        });
    }

    /* Matching fine sand height field: broad wind-drifts, groomed rake troughs
       and crisp fine mineral grain so sunlight catches the curved basin with
       sculpted sand relief at every viewing distance. */
    function sandBump() {
        return canvasTex(512, function (g, s) {
            var i, x, y;
            g.fillStyle = '#808080';
            g.fillRect(0, 0, s, s);
            for (i = 0; i < 6; i++) {
                y = (i + 0.5) * s / 6;
                g.beginPath();
                for (x = 0; x <= s; x += 8) {
                    var sw = Math.sin(x / s * Math.PI * 2 + i * 1.1) * 9.0 +
                             Math.sin(x / s * Math.PI * 4 - i * 0.7) * 3.5;
                    if (x === 0) g.moveTo(x, y + sw); else g.lineTo(x, y + sw);
                }
                g.strokeStyle = '#6e6e6e';
                g.lineWidth = 18;
                g.stroke();
                g.strokeStyle = '#929292';
                g.lineWidth = 12;
                g.translate(0, 12);
                g.stroke();
                g.setTransform(1, 0, 0, 1, 0, 0);
            }
            for (i = 0; i < 16; i++) {
                y = (i + 0.5) * s / 16;
                g.beginPath();
                for (x = 0; x <= s; x += 6) {
                    var wob = Math.sin(x / s * Math.PI * 2 + i * 0.9) * 4.4 +
                              Math.sin(x / s * Math.PI * 4 + i * 2.1) * 1.8;
                    if (x === 0) g.moveTo(x, y + wob); else g.lineTo(x, y + wob);
                }
                g.strokeStyle = '#5e5e5e';
                g.lineWidth = 4.4;
                g.stroke();
                g.strokeStyle = '#a4a4a4';
                g.lineWidth = 3.6;
                g.translate(0, 4.4);
                g.stroke();
                g.setTransform(1, 0, 0, 1, 0, 0);
            }
            var img = g.getImageData(0, 0, s, s), d = img.data, k, v;
            for (k = 0; k < d.length; k += 4) {
                v = Math.max(0, Math.min(255, d[k] + ((Math.random() - 0.5) * 36 | 0)));
                d[k] = d[k + 1] = d[k + 2] = v;
            }
            g.putImageData(img, 0, 0);
        });
    }

    function woodTexture() {
        return canvasTex(256, function (g, s) {
            var planks = 8, ph = s / planks, i, n, x, y, jx;
            g.fillStyle = '#a97c4c';
            g.fillRect(0, 0, s, s);
            for (i = 0; i < planks; i++) {
                y = i * ph;
                // Subtle per-plank warm/cool timber tone variation.
                var tint = ((i * 37) % 5 - 2) * 0.04;
                g.fillStyle = tint >= 0 ? 'rgba(255,224,176,' + tint.toFixed(3) + ')'
                    : 'rgba(54,30,10,' + (-tint * 1.2).toFixed(3) + ')';
                g.fillRect(0, y, s, ph);
                // Flowing wood grain fibres along each plank (wrapped horizontally).
                for (n = 0; n < 18; n++) {
                    var gy = y + 3 + (n / 18) * (ph - 6);
                    var amp = 1.2 + Math.random() * 2.2, phase = Math.random() * 6.283;
                    g.strokeStyle = n % 3 === 0 ? 'rgba(255,226,184,0.09)'
                        : 'rgba(66,36,14,' + (0.07 + Math.random() * 0.09).toFixed(3) + ')';
                    g.lineWidth = 0.8 + Math.random() * 1.2;
                    g.beginPath();
                    for (x = 0; x <= s; x += 8) {
                        var wy = gy + Math.sin(x / s * 6.2832 + phase) * amp;
                        if (x === 0) g.moveTo(x, wy); else g.lineTo(x, wy);
                    }
                    g.stroke();
                }
                // Occasional subtle knot inside a plank.
                if (i % 3 === 1) {
                    var kx = ((i * 97 + 42) % (s - 36)) + 18, ky = y + ph * (0.35 + 0.3 * (i & 1));
                    g.fillStyle = 'rgba(68,38,16,0.22)';
                    g.beginPath(); g.ellipse(kx, ky, 7, 3.2, 0.08, 0, 6.283); g.fill();
                    g.strokeStyle = 'rgba(52,28,10,0.20)'; g.lineWidth = 1;
                    g.beginPath(); g.ellipse(kx, ky, 10, 4.5, 0.08, 0, 6.283); g.stroke();
                }
                // Staggered cross-plank butt joint + nail heads.
                jx = ((i * 83 + 29) % (s - 20)) + 10;
                g.fillStyle = 'rgba(42,22,8,0.28)';
                g.fillRect(jx, y, 2, ph);
                g.fillStyle = 'rgba(35,20,10,0.34)';
                g.beginPath(); g.arc(jx - 5, y + ph * 0.28, 1.5, 0, 6.283); g.arc(jx - 5, y + ph * 0.72, 1.5, 0, 6.283); g.fill();
                g.beginPath(); g.arc(jx + 7, y + ph * 0.28, 1.5, 0, 6.283); g.arc(jx + 7, y + ph * 0.72, 1.5, 0, 6.283); g.fill();
                // Plank bevel seam (dark groove + sunlit lower lip).
                g.fillStyle = 'rgba(34,18,6,0.32)';
                g.fillRect(0, y, s, 2.2);
                g.fillStyle = 'rgba(255,228,188,0.14)';
                g.fillRect(0, y + 2.5, s, 2.2);
            }
            for (n = 0; n < 1600; n++) {
                g.fillStyle = Math.random() < 0.5 ? 'rgba(72,42,16,0.10)' : 'rgba(255,230,196,0.06)';
                g.fillRect(Math.random() * s, Math.random() * s, 4 + Math.random() * 6, 1);
            }
        });
    }

    function woodBump() {
        return canvasTex(256, function (g, s) {
            var planks = 8, ph = s / planks, i, n, x, y, jx;
            g.fillStyle = '#808080';
            g.fillRect(0, 0, s, s);
            for (i = 0; i < planks; i++) {
                y = i * ph;
                for (n = 0; n < 14; n++) {
                    var gy = y + 3 + (n / 14) * (ph - 6), phase = i * 1.9 + n * 0.7;
                    g.strokeStyle = n % 2 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
                    g.lineWidth = 1.2;
                    g.beginPath();
                    for (x = 0; x <= s; x += 8) {
                        var wy = gy + Math.sin(x / s * 6.2832 + phase) * 1.6;
                        if (x === 0) g.moveTo(x, wy); else g.lineTo(x, wy);
                    }
                    g.stroke();
                }
                jx = ((i * 83 + 29) % (s - 20)) + 10;
                g.fillStyle = '#383838';
                g.fillRect(jx, y, 2, ph);
                g.fillStyle = '#2c2c2c';
                g.fillRect(0, y, s, 2.4);
                g.fillStyle = '#a4a4a4';
                g.fillRect(0, y + 2.4, s, 2.0);
            }
        });
    }

    /* Ice, and the trick to it is that ice is not a colour, it is a *depth*.
       A flat pale-blue sheet reads as painted concrete however shiny the
       material over it is; what says "frozen" is stuff suspended under the
       surface — trapped bubbles, a milky bloom where it froze fast, and old
       cracks that have healed into white feathers.

       So it is drawn in that order and none of it touches the top: a cold base,
       broad blooms the size of a bathtub, a scatter of bubbles, and last the
       cracks — long, branching, and white rather than dark, because a crack in
       ice is air and air in ice is bright. The specular in render.js is what
       supplies the wet-looking top, and it can only look like a surface if
       there is something visibly beneath it. */
    function iceTexture() {
        return canvasTex(256, function (g, s) {
            var i, n, x, y, a, len, k;
            g.fillStyle = '#9dc6dc';
            g.fillRect(0, 0, s, s);
            for (n = 0; n < 26; n++) {                    // the milky blooms
                x = Math.random() * s; y = Math.random() * s;
                var rad = s * (0.06 + Math.random() * 0.14);
                var grd = g.createRadialGradient(x, y, 0, x, y, rad);
                grd.addColorStop(0, 'rgba(255,255,255,0.42)');
                grd.addColorStop(1, 'rgba(255,255,255,0)');
                g.fillStyle = grd;
                g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
            }
            for (n = 0; n < 340; n++) {                   // trapped air
                g.fillStyle = 'rgba(255,255,255,' + (0.16 + Math.random() * 0.34).toFixed(3) + ')';
                var br = 1 + Math.random() * 2.2;
                g.beginPath();
                g.arc(Math.random() * s, Math.random() * s, br, 0, 6.283);
                g.fill();
            }
            g.lineCap = 'round';
            for (n = 0; n < 14; n++) {                    // healed cracks
                x = Math.random() * s; y = Math.random() * s;
                a = Math.random() * 6.283;
                g.strokeStyle = 'rgba(255,255,255,0.62)';
                g.lineWidth = 1.4;
                for (k = 0; k < 5; k++) {
                    len = s * (0.04 + Math.random() * 0.09);
                    var nx = x + Math.cos(a) * len, ny = y + Math.sin(a) * len;
                    g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
                    x = nx; y = ny;
                    a += (Math.random() - 0.5) * 1.1;
                }
            }
            for (n = 0; n < 700; n++) {                   // frost grain
                g.fillStyle = 'rgba(255,255,255,0.14)';
                g.fillRect(Math.random() * s, Math.random() * s, 1, 1);
            }
        });
    }

    function roughTexture(theme) {
        if (theme && theme.tallhed) {
            // Boreal tallhed base: mossy bilberry-olive ground mottled with warm
            // pine-needle duff, sandy glacial soil flecks, and pale renlav lichen.
            return canvasTex(256, function (g, s) {
                var n, x, y, r;
                g.fillStyle = theme.rough || '#566434';
                g.fillRect(0, 0, s, s);
                for (n = 0; n < 45; n++) {
                    x = Math.random() * s; y = Math.random() * s; r = 10 + Math.random() * 28;
                    g.fillStyle = n % 3 === 0 ? 'rgba(116,92,60,0.22)'
                        : n % 3 === 1 ? 'rgba(182,184,162,0.16)'
                        : 'rgba(46,66,28,0.24)';
                    g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
                }
                for (n = 0; n < 4200; n++) {
                    var k = Math.random();
                    g.fillStyle = k < 0.36 ? 'rgba(54,76,30,0.42)'
                        : k < 0.66 ? 'rgba(128,104,68,0.34)'
                        : k < 0.86 ? 'rgba(190,192,172,0.28)'
                        : 'rgba(98,118,54,0.32)';
                    g.fillRect(Math.random() * s, Math.random() * s, 2 + (Math.random() * 2 | 0), 2 + (Math.random() * 2 | 0));
                }
            });
        }
        return canvasTex(128, function (g, s) {
            g.fillStyle = (theme && theme.rough) || '#3c6b34';
            g.fillRect(0, 0, s, s);
            for (var n = 0; n < 2200; n++) {
                g.fillStyle = Math.random() < 0.5 ? 'rgba(40,90,35,0.5)' : 'rgba(120,150,80,0.25)';
                g.fillRect(Math.random() * s, Math.random() * s, 3, 3);
            }
        });
    }

    /* The ground beyond the course, and the one texture in here that is asked
       to cover a hundred metres rather than a pad.

       It used to be nine hundred soft blobs all cut from the same fourteen-unit
       stencil, which at any distance is one grey wash and up close is nine
       hundred identical bruises — and, worst of all, a *period*: one blob size
       means one scale, and one scale is the scale at which the eye finds the
       tile. It is now three passes of the same idea at three sizes an octave
       and a bit apart, so what the shader's own noise adds on top (SUR_* in
       shaders.js) lands on grain rather than on wallpaper.

       The last pass is pixel-fine grit, which is what stops the ground under
       the player's feet from being a smooth gradient — and it is drawn as
       single texels rather than as arcs because a hundred and sixty thousand
       one-pixel `arc()` calls is a page freeze and a `fillRect` is not. */
    function rockTexture(tint) {
        return canvasTex(512, function (g, s) {
            var n, r, x, y;
            g.fillStyle = tint;
            g.fillRect(0, 0, s, s);
            // Across an edge it is drawn again on the other side, or the tile shows a cut.
            function wrap(x, y, m, fn) {
                for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) {
                    var X = x + a * s, Y = y + b * s;
                    if (X > -m && Y > -m && X < s + m && Y < s + m) fn(X, Y);
                }
            }
            // Three scales: drifts, patches, gravel. The two large ones have no
            // outline: as discs they were a floor of flat oval spots seen from a
            // ball on it (Hoodoo Bend 1).
            [[46, 60, 0.10, 0.07], [170, 24, 0.09, 0.06]].forEach(function (q) {
                for (n = 0; n < q[0]; n++) {
                    r = q[1] * (0.45 + Math.random() * 0.55);
                    var c = n & 1 ? '255,255,255,' : '0,0,0,', a = (0.3 + 0.7 * Math.random()) * q[n & 1 ? 3 : 2];
                    wrap(Math.random() * s, Math.random() * s, r, function (X, Y) {
                        var soft = g.createRadialGradient(X, Y, 0, X, Y, r);
                        soft.addColorStop(0, 'rgba(' + c + a + ')');
                        soft.addColorStop(0.5, 'rgba(' + c + a * 0.55 + ')');
                        soft.addColorStop(1, 'rgba(' + c + '0)');
                        g.fillStyle = soft;
                        g.fillRect(X - r, Y - r, r * 2, r * 2);
                    });
                }
            });
            // Pebbles: uneven, each on its own shade with the sun on one side.
            for (n = 0; n < 850; n++) {
                r = 0.8 + 3.4 * Math.pow(Math.random(), 3);
                var k, pts = [], turn = Math.random() * 6.283, deep = 0.10 + Math.random() * 0.12, pale = 0.05 + Math.random() * 0.12;
                for (k = 0; k < 6; k++) pts.push([Math.cos(turn + k * 1.047) * r * (0.7 + 0.5 * Math.random()), Math.sin(turn + k * 1.047) * r * (0.55 + 0.4 * Math.random())]);
                wrap(Math.random() * s, Math.random() * s, 8, function (X, Y) {
                    [[r * 0.3, r * 0.35, 'rgba(0,0,0,' + deep + ')'], [0, 0, 'rgba(255,255,255,' + pale + ')']].forEach(function (d) {
                        g.fillStyle = d[2];
                        g.beginPath();
                        pts.forEach(function (q) { g.lineTo(X + d[0] + q[0], Y + d[1] + q[1]); });
                        g.fill();
                    });
                });
            }
            for (n = 0; n < 14000; n++) {
                g.fillStyle = Math.random() < 0.5
                    ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.09)';
                g.fillRect(Math.random() * s | 0, Math.random() * s | 0, 1, 1);
            }
        });
    }

    /* A paved floor rather than a rock one (theme.paving): granite setts laid
       in courses, each course offset half a stone from the last, every stone
       a little different in size, tone and how domed it is, with dark mortar
       between them. For a court and a works yard, where a floor of rock noise
       read as a desert. Sixteen courses to a tile, so a stone is a little over
       half a unit across — about the size of a ball's travel in a frame at
       full pace, which is what makes it read as ground rather than as tiles.

       The shader's de-tiling noise lands on top of it as it does on the rock,
       which here reads as wear: some patches of the yard darker and some sun-
       bleached. */
    function settsTexture(tint) {
        return canvasTex(512, function (g, s) {
            var rows = 16, rh = s / rows, r, x, w, shade, y;
            g.fillStyle = 'rgba(0,0,0,1)';
            g.fillRect(0, 0, s, s);
            g.fillStyle = tint;
            g.globalAlpha = 0.42;
            g.fillRect(0, 0, s, s);           // the mortar: the tint, dark
            g.globalAlpha = 1;
            for (r = 0; r < rows; r++) {
                y = r * rh;
                x = (r % 2) * rh * 0.7 - rh * 1.4;
                while (x < s) {
                    w = rh * (1.15 + Math.random() * 0.55);
                    shade = 0.78 + Math.random() * 0.36;
                    // Drawn twice across the seam so the tile repeats.
                    stone(x, y, w, shade);
                    if (x < 0) stone(x + s, y, w, shade);
                    if (x + w > s) stone(x - s, y, w, shade);
                    x += w;
                }
            }
            function stone(x0, y0, w0, k) {
                var gap = rh * 0.09, x1 = x0 + gap, y1 = y0 + gap, ww = w0 - gap * 2, hh = rh - gap * 2;
                var rad = Math.min(ww, hh) * 0.28;
                g.save();
                g.beginPath();
                g.moveTo(x1 + rad, y1);
                g.arcTo(x1 + ww, y1, x1 + ww, y1 + hh, rad);
                g.arcTo(x1 + ww, y1 + hh, x1, y1 + hh, rad);
                g.arcTo(x1, y1 + hh, x1, y1, rad);
                g.arcTo(x1, y1, x1 + ww, y1, rad);
                g.closePath();
                g.fillStyle = tint;
                g.fill();
                g.clip();
                // Its own tone, then a dome: lit on the sun's side, in its own
                // shadow on the other, which is what makes a sett a stone.
                g.fillStyle = k > 1 ? 'rgba(255,255,255,' + ((k - 1) * 0.9) + ')' : 'rgba(0,0,0,' + ((1 - k) * 0.9) + ')';
                g.fillRect(x1, y1, ww, hh);
                var grd = g.createLinearGradient(x1, y1, x1 + ww * 0.4, y1 + hh);
                grd.addColorStop(0, 'rgba(255,255,255,0.16)');
                grd.addColorStop(0.55, 'rgba(255,255,255,0)');
                grd.addColorStop(1, 'rgba(0,0,0,0.22)');
                g.fillStyle = grd;
                g.fillRect(x1, y1, ww, hh);
                for (var n = 0; n < 14; n++) {
                    g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.08)';
                    g.fillRect(x1 + Math.random() * ww, y1 + Math.random() * hh, 1 + Math.random() * 2, 1 + Math.random() * 2);
                }
                g.restore();
            }
        });
    }

    /* Arcade carpet (theme.paving 'carpet'): the black pile with neon
       confetti on it that every amusement arcade has had since the eighties —
       zigzags, rings, triangles and stars in the cabinet colours, scattered
       so no two are the same and drawn across the seams so it repeats. It is
       lit, not glowing; under the parlour's dim light it reads as a carpet
       you could stand on, and the shapes catch the neon. */
    /* Floorboards (Chain Reaction): long boards laid with their ends staggered,
       each its own tone, with the grain along them. */
    function boardsTexture(tint) {
        return canvasTex(512, function (g, s) {
            var n = 6, w = s / n, i, k, y, j;
            g.fillStyle = tint;
            g.fillRect(0, 0, s, s);
            for (i = 0; i < n; i++) {
                y = (i * 0.37 % 1) * s;
                for (k = 0; k < 2; k++) {
                    g.fillStyle = (i * 2 + k) % 3 ? 'rgba(60,30,8,' + (0.05 + 0.05 * ((i + k) % 3)) + ')' : 'rgba(255,226,170,0.12)';
                    for (j = -1; j <= 1; j++) g.fillRect(i * w, y + (k * 0.5 + j) * s, w, s / 2);
                    g.fillStyle = 'rgba(40,20,8,0.55)';
                    for (j = -1; j <= 1; j++) g.fillRect(i * w, y + (k * 0.5 + j) * s, w, 2);
                }
                for (k = 0; k < 26; k++) {
                    g.fillStyle = 'rgba(70,36,10,' + (0.04 + Math.random() * 0.07) + ')';
                    g.fillRect(i * w + Math.random() * (w - 2), Math.random() * s, 1.5, s * (0.2 + Math.random() * 0.5));
                }
                g.fillStyle = 'rgba(40,20,8,0.6)';
                g.fillRect(i * w, 0, 2, s);
            }
        });
    }

    function carpetTexture(tint) {
        // Darker than the neon itself: the texture is handed over as linear
        // and comes out a good deal brighter than it is drawn (README → "Light").
        var COLS = ['#8a2456', '#227a8c', '#8a7a24', '#4f3690', '#2a8a52'];
        return canvasTex(512, function (g, s) {
            var n, x, y, k, c, a, sz;
            g.fillStyle = tint;
            g.fillRect(0, 0, s, s);
            // The pile: a fine speckle so the black is cloth, not paint.
            for (n = 0; n < 7000; n++) {
                g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.05)';
                g.fillRect(Math.random() * s | 0, Math.random() * s | 0, 1, 1);
            }
            g.lineCap = 'round';
            g.lineJoin = 'round';
            for (n = 0; n < 46; n++) {
                x = Math.random() * s; y = Math.random() * s;
                c = COLS[n % COLS.length]; a = Math.random() * 6.283; sz = 8 + Math.random() * 10;
                k = n % 5;
                for (var dx = -s; dx <= s; dx += s) {
                    for (var dy = -s; dy <= s; dy += s) {
                        if (x + dx < -40 || x + dx > s + 40 || y + dy < -40 || y + dy > s + 40) continue;
                        shape(x + dx, y + dy, k, c, a, sz);
                    }
                }
            }
            function shape(px, py, kind, col, ang, r) {
                g.save();
                g.translate(px, py);
                g.rotate(ang);
                g.strokeStyle = col;
                g.fillStyle = col;
                g.lineWidth = 2.5;
                g.beginPath();
                if (kind === 0) {                 // a zigzag
                    g.moveTo(-r, 0);
                    for (var i = 1; i <= 4; i++) g.lineTo(-r + i * r / 2, i % 2 ? -r * 0.35 : r * 0.35);
                    g.stroke();
                } else if (kind === 1) {          // a ring
                    g.arc(0, 0, r * 0.5, 0, 6.283);
                    g.stroke();
                } else if (kind === 2) {          // a triangle
                    g.moveTo(0, -r * 0.6); g.lineTo(r * 0.55, r * 0.4); g.lineTo(-r * 0.55, r * 0.4);
                    g.closePath();
                    g.stroke();
                } else if (kind === 3) {          // a star
                    for (var j = 0; j < 10; j++) {
                        var rr = j % 2 ? r * 0.22 : r * 0.55, aa = j / 10 * 6.283;
                        g[j ? 'lineTo' : 'moveTo'](Math.cos(aa) * rr, Math.sin(aa) * rr);
                    }
                    g.closePath();
                    g.fill();
                } else {                          // a squiggle
                    g.moveTo(-r, 0);
                    g.bezierCurveTo(-r * 0.4, -r * 0.8, r * 0.1, r * 0.8, r * 0.8, -r * 0.1);
                    g.stroke();
                }
                g.restore();
            }
        });
    }

    function dotTexture() {
        return canvasTex(64, function (g, s) {
            var grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
            grd.addColorStop(0, 'rgba(255,255,255,1)');
            grd.addColorStop(0.55, 'rgba(255,255,255,0.75)');
            grd.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = grd;
            g.fillRect(0, 0, s, s);
        });
    }

    /* Dimples, as a bump map. Modelling them as geometry would cost a few
       thousand triangles on the one object the camera is always closest to;
       a hex grid of soft circles in a canvas costs nothing and reads the same
       at every distance the game ever uses. */
    function dimpleTexture() {
        return canvasTex(512, function (g, s) {
            var cols = 20, r = s / cols / 2, row, col, cx, cz, grd;
            g.fillStyle = '#cfcfcf';
            g.fillRect(0, 0, s, s);
            for (row = 0; row < cols * 2; row++) {
                for (col = -1; col <= cols; col++) {
                    cx = col * (s / cols) + (row % 2 ? r : 0) + r;
                    cz = row * (s / (cols * 2)) + r / 2;
                    grd = g.createRadialGradient(cx, cz, r * 0.08, cx, cz, r * 0.94);
                    grd.addColorStop(0, '#2a2a2a');
                    grd.addColorStop(0.68, '#8a8a8a');
                    grd.addColorStop(0.9, '#e8e8e8');
                    grd.addColorStop(1, '#ffffff');
                    g.fillStyle = grd;
                    g.beginPath();
                    g.arc(cx, cz, r * 0.94, 0, 6.283);
                    g.fill();
                }
            }
        });
    }

    /* ── the shared set ─────────────────────────────────────────────────── */

    function dress(t, repeat) {
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = maxAniso;      // the grazing angles are most of the view
        if (repeat) t.repeat.set(repeat, repeat);
        return t;
    }

    /* The grass seen side-on: a strip of blades standing up from the bottom
       edge, for the fins a pad's open edge wears (render.js → addFins). The
       stack of shells is the turf seen from above and reads as a row of
       parallel sheets from the side; this is what the edge of a lawn looks
       like from there instead. Tall at the top, thick at the roots, every
       blade tapered and leaning a little, in the same neutral tints the
       sheets are drawn in so the material's colour is what makes it a green
       or a rough. Alpha is coverage, nothing else; the colour behind a gap
       is kept (a hair of alpha) for the reason `thatch` gives. */
    function finTexture(w, h) {
        var cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        var g = G3.paper(cv);
        var img = g.createImageData(w, h), d = img.data, i;
        for (i = 0; i < d.length; i += 4) { d[i] = 200; d[i + 1] = 214; d[i + 2] = 170; d[i + 3] = 3; }
        g.putImageData(img, 0, 0);
        var n = Math.round(w * 0.9), k, x, ht, wd, lean, t;
        for (k = 0; k < n; k++) {
            // Short ones first and most of them: the roots are a mat.
            t = k / n;
            x = Math.random() * w;
            ht = h * (t < 0.55 ? 0.18 + Math.random() * 0.35 : 0.40 + Math.pow(Math.random(), 0.7) * 0.58);
            wd = (2.2 + Math.random() * 2.6) * w / 512;
            lean = (Math.random() - 0.5) * ht * 0.45;
            g.fillStyle = 'rgb(' + BLADE_TINTS[(Math.random() * BLADE_TINTS.length) | 0] + ')';
            // Drawn twice, shifted a tile across, so it wraps without a seam.
            [x, x - w, x + w].forEach(function (bx) {
                if (bx < -w * 0.1 || bx > w * 1.1) return;
                g.beginPath();
                g.moveTo(bx - wd / 2, h);
                g.quadraticCurveTo(bx - wd * 0.3 + lean * 0.3, h - ht * 0.55, bx + lean, h - ht);
                g.quadraticCurveTo(bx + wd * 0.3 + lean * 0.3, h - ht * 0.55, bx + wd / 2, h);
                g.closePath();
                g.fill();
            });
        }
        var t3 = G3.paperTex(cv);
        t3.wrapS = THREE.RepeatWrapping;
        t3.wrapT = THREE.ClampToEdgeWrapping;
        t3.anisotropy = maxAniso;
        return t3;
    }

    /* Called once the renderer exists, because the anisotropy limit is a
       property of the context and every texture wants it. */
    function prepare(renderer) {
        maxAniso = renderer.capabilities.getMaxAnisotropy();
        extras.dimple = dimpleTexture();
        extras.dot = dotTexture();

        /* The blade sheets. Ten thousand stamps and a million texels of
           thatch is about a quarter of a second, paid once here rather than
           on every change of course — the blades are a neutral green and the
           course's own colour arrives as the material's, so there is nothing
           theme-shaped in them to rebuild. A coarse pointer gets half the
           resolution, which is the one thing on the page that scales with how
           much GPU there is likely to be.

           The rough is a quarter of the work of the green's, and it is the
           sheet that does the most: it is what makes missing a parkland
           fairway look like a mistake rather than a change of colour. */
        var big = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ? 512 : 1024;
        extras.greenShell = dress(shellTexture(big, {
            cells: 100, per: 1, bias: 0.85, len: 11, grow: 9, wide: 0.30,
            comb: true, spread: 1.5, cover: 0.30, thatch: 0.30
        }));
        extras.fin = finTexture(big >> 1, big >> 3);
        extras.roughShell = dress(shellTexture(big >> 1, {
            cells: 46, per: 1, bias: 0.6, len: 16, grow: 20, wide: 0.26,
            comb: false, spread: 2.6, cover: 0.42, thatch: 0.38
        }));
    }

    /* Theme-independent textures (sand, wood, ice, grass bump) are built once
       and shared across every theme. Only green, fairway and rough depend on
       the theme, and a small LRU cache keeps recent themes warm so course
       switches and showcases avoid regenerating 512² canvases on every swap. */
    var baseSurfaces = null;
    var themeCache = [];              // MRU-last array of { key, green, fairway, rough }
    var THEME_CACHE_MAX = 6;

    function surfaceKey(theme) {
        var g = theme && theme.grass ? theme.grass : ['', ''];
        return g[0] + '|' + g[1] + '|' + ((theme && theme.rough) || '') + '|' + (theme && theme.tallhed ? '1' : '0');
    }

    function ensureBaseSurfaces() {
        if (baseSurfaces) return baseSurfaces;
        baseSurfaces = {
            // The one texture that still tiles by `repeat`: the blades are
            // finer than the mow bands by a fixed ratio, and a ratio is a
            // constant rather than a pad size.
            greenBump: dress(grassBump(), SCALE.green / GRASS_BUMP_SCALE),
            sand: dress(sandTexture()),
            sandBump: dress(sandBump()),
            wood: dress(woodTexture()),
            woodBump: dress(woodBump()),
            ice: dress(iceTexture())
        };
        return baseSurfaces;
    }

    function surfaces(theme) {
        if (shared.theme === theme) return shared;
        var base = ensureBaseSurfaces();
        var key = surfaceKey(theme), entry = null, i;
        for (i = 0; i < themeCache.length; i++) {
            if (themeCache[i].key === key) {
                entry = themeCache.splice(i, 1)[0];
                themeCache.push(entry);
                break;
            }
        }
        if (!entry) {
            if (themeCache.length >= THEME_CACHE_MAX) {
                var old = themeCache.shift();
                if (old.green && old.green.dispose) old.green.dispose();
                if (old.fairway && old.fairway.dispose) old.fairway.dispose();
                if (old.rough && old.rough.dispose) old.rough.dispose();
            }
            entry = {
                key: key,
                green: dress(grassTexture(theme, SCALE.green, 0)),
                // The same turf with the gang mower's bands drawn into it, at the
                // tiling the fairway pads are given (SCALE) so a band comes out
                // MOW_WIDE across on the ground.
                fairway: dress(grassTexture(theme, SCALE.fairway, MOW_WIDE)),
                rough: dress(roughTexture(theme))
            };
            themeCache.push(entry);
        }
        shared = {
            theme: theme,
            green: entry.green,
            fairway: entry.fairway,
            greenBump: base.greenBump,
            sand: theme && theme.rakedSand ? base.sandRaked || (base.sandRaked = dress(sandTexture(true))) : base.sand,
            sandBump: base.sandBump,
            wood: base.wood,
            woodBump: base.woodBump,
            ice: base.ice,
            rough: entry.rough
        };
        return shared;
    }

    function disposeSurfaces() {
        var i, k;
        for (i = 0; i < themeCache.length; i++) {
            if (themeCache[i].green && themeCache[i].green.dispose) themeCache[i].green.dispose();
            if (themeCache[i].fairway && themeCache[i].fairway.dispose) themeCache[i].fairway.dispose();
            if (themeCache[i].rough && themeCache[i].rough.dispose) themeCache[i].rough.dispose();
        }
        themeCache = [];
        if (baseSurfaces) {
            for (k in baseSurfaces) {
                if (baseSurfaces[k] && baseSurfaces[k].dispose) baseSurfaces[k].dispose();
            }
            baseSurfaces = null;
        }
        shared = {};
    }

    /* The surround. Its tiling is baked into the mesh's own UVs the way a
       pad's is (render.js, SUR_TILE), so the texture itself repeats once and
       every course can share the one upload.
       Cached by tint: two holes on the same course ask for the same rock, and
       rebuilding it was a canvas thrown away every hole load. */
    function rock(tint, paving) {
        var key = (paving || 'rock') + tint;
        if (!rocks[key]) {
            rocks[key] = dress(paving === 'setts' ? settsTexture(tint)
                : paving === 'boards' ? boardsTexture(tint) : paving === 'carpet' ? carpetTexture(tint) : rockTexture(tint));
        }
        return rocks[key];
    }

    /* Broken rock, tiling: blocks inside blocks, each a plane leaning its own
       way with a step down to its neighbour. Red and green are which way the
       stone faces, blue is how high it stands (CRAG_GLSL, shaders.js).
       `crowns` draws a wood from above in the same way: domes, packed. */
    function cragTexture(crowns) {
        var S = 256, H = new Float32Array(S * S), px = new Uint8Array(S * S * 4), x, y, o, i, j;
        function hash(a, b, c) { var v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); }
        (crowns === 'planes' ? [[5, 4, 1], [11, 9, 0.3]] : crowns ? [[13, 13, 1], [37, 37, 0.3]] : [[5, 4, 1], [12, 9, 0.5], [29, 23, 0.22]]).forEach(function (oct, n) {
            var U = oct[0], V = oct[1], cells = [];
            for (j = 0; j < V; j++) for (i = 0; i < U; i++) cells.push({
                x: hash(i, j, n), y: hash(i, j, n + 9), h: hash(i, j, n + 17), a: hash(i, j, n + 23) - 0.5, b: hash(i, j, n + 31) - 0.5
            });
            for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
                // The blocks' own edges wander, or they are cut with a ruler.
                var u = x / S * U + 0.16 * Math.sin(6.2832 * (y / S * V + n * 0.3)), v = y / S * V + 0.13 * Math.sin(6.2832 * (x / S * U + n * 0.7));
                var cu = Math.floor(u), cv = Math.floor(v), best = 9, pick = 0;
                for (j = -1; j < 2; j++) for (i = -1; i < 2; i++) {
                    var c = cells[(cv + j + V) % V * U + (cu + i + U) % U], dx = u - cu - i - c.x, dy = v - cv - j - c.y;
                    var d = dx * dx + dy * dy;
                    if (d < best) { best = d; pick = crowns === true ? c.h * 0.5 + 1.1 * Math.sqrt(Math.max(0, 1 - d * 1.5)) : c.h + dx * c.a * 1.3 + dy * c.b * 1.3 - d * 0.25; }
                }
                H[y * S + x] += pick * oct[2];
            }
        });
        // Two rounds of wear, so a step is a slope a few pixels wide.
        for (o = 0; o < 2; o++) {
            var W = H.slice();
            for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
                H[y * S + x] = (W[y * S + x] * 2 + W[y * S + (x + 1) % S] + W[y * S + (x + S - 1) % S] + W[(y + 1) % S * S + x] + W[(y + S - 1) % S * S + x]) / 6;
            }
        }
        var lo = Infinity, hi = -Infinity;
        for (i = 0; i < H.length; i++) { lo = Math.min(lo, H[i]); hi = Math.max(hi, H[i]); }
        function lean(g) { return Math.round(127.5 - 127.5 * g / Math.sqrt(1 + g * g)); }
        for (y = 0; y < S; y++) for (x = 0; x < S; x++) {
            i = (y * S + x) * 4;
            px[i] = lean((H[y * S + (x + 1) % S] - H[y * S + (x + S - 1) % S]) * 9);
            px[i + 1] = lean((H[(y + 1) % S * S + x] - H[(y + S - 1) % S * S + x]) * 9);
            px[i + 2] = Math.round(255 * (H[y * S + x] - lo) / (hi - lo));
            px[i + 3] = 255;
        }
        var t = new THREE.DataTexture(px, S, S, THREE.RGBAFormat);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.magFilter = THREE.LinearFilter;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.generateMipmaps = true;
        t.anisotropy = Math.min(4, maxAniso);
        t.needsUpdate = true;
        return t;
    }

    G3.textures = {
        crag: function () { return extras.crag || (extras.crag = cragTexture()); },
        planes: function () { return extras.planes || (extras.planes = cragTexture('planes')); },
        crowns: function () { return extras.crowns || (extras.crowns = cragTexture(true)); },
        SCALE: SCALE,
        SHELL_SCALE: SHELL_SCALE,
        MOW: MOW,
        MOW_WIDE: MOW_WIDE,
        canvas: canvasTex,
        prepare: prepare,
        // The blade stamps are canvases too, blank after a lost context: drawn again when next asked for.
        forget: function () { blades = null; },
        surfaces: surfaces,
        disposeSurfaces: disposeSurfaces,
        rock: rock,
        get dimple() { return extras.dimple; },
        get dot() { return extras.dot; },
        get greenShell() { return extras.greenShell; },
        get roughShell() { return extras.roughShell; },
        get fin() { return extras.fin; },
        /* A real course's green, close enough to putt on: 3 mm of grass, so no
           blade can be told from the next. Short nap a shade either side of
           the blade sheet's own mean, all of it solid (shaders.js, CLOSE_CUT).
           The blade sheet itself draws 7 cm leaves at life size, longer than
           the ball is wide (the owner, 2026-12-23: "this doesn't feel like a
           green?"). `CUT_SCALE` is the world units one sheet covers. */
        CUT_SCALE: 0.15,
        cutSheet: function (mean) {
            if (!extras.cut) extras.cut = dress(canvasTex(512, function (g, s) {
                var n, k, x, y, a, dx, dy;
                function tone(f) { return 'rgb(' + mean.map(function (v) { return Math.min(255, Math.round(v * f)); }).join(',') + ')'; }
                g.fillStyle = tone(1);
                g.fillRect(0, 0, s, s);
                g.lineWidth = 1.6;
                for (k = 0; k < 8; k++) {
                    g.strokeStyle = tone([0.90, 1.08, 0.94, 1.05, 0.92, 1.10, 0.96, 1.03][k]);
                    g.beginPath();
                    for (n = 0; n < 3400; n++) {
                        x = Math.random() * s; y = Math.random() * s;
                        a = (Math.random() - 0.5) * 2.2;
                        dx = Math.sin(a) * 6; dy = Math.cos(a) * 6;
                        g.moveTo(x, y); g.lineTo(x + dx, y + dy);
                    }
                    g.stroke();
                }
            }));
            return extras.cut;
        },
        // Which blade sheet a surface wears. Two kinds grow; everything else
        // gets nothing back and grows nothing.
        shellFor: function (kind, real) {
            if (real && kind === 'rough') {
                if (!extras.realRough) extras.realRough = dress(shellTexture(512, {
                    cells: 75, per: 2, bias: 0.56, len: 18, grow: 28, wide: 0.105,
                    comb: false, spread: Math.PI, dense: true
                }));
                return extras.realRough;
            }
            /* A long course's fairway, which its blades stand in (render-grass.js
               → addGrassBlades): the same closed roots, no square flecks. */
            if (real && kind === 'fairway') {
                if (!extras.longFairway) extras.longFairway = dress(shellTexture(512, {
                    cells: 128, per: 2, bias: 0.8, len: 11, grow: 13, wide: 0.17,
                    comb: false, spread: 2.4, dense: true
                }));
                return extras.longFairway;
            }
            return kind === 'rough' ? extras.roughShell : extras.greenShell;
        }
    };

})(window.G3);
