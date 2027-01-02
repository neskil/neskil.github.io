/* Everything that grows: the fringe, leaf-card trees, the woods, how they
   lean in the wind, and the far trees' level of detail. */
(function (G3) {
    'use strict';

    var P = G3.physics;
    var DW = G3.draw;
    var R = DW.R;

    // Used by the other drawing files.
    DW.leafDepth = leafDepth;
    DW.addFringe = addFringe;
    DW.skirtAt = skirtAt;
    DW.addSway = addSway;
    DW.addWorldSway = addWorldSway;
    DW.addLocalSway = addLocalSway;
    DW.addFlagSway = addFlagSway;
    DW.addWoods = addWoods;
    DW.innerWoods = innerWoods;
    DW.treeHash = treeHash;
    DW.addTree = addTree;
    DW.barkify = barkify;
    DW.buildPineLOD = buildPineLOD;
    DW.buildBirchLOD = buildBirchLOD;
    DW.updateLOD = updateLOD;
    DW.lodProfile = lodProfile;
    DW.reflectionTrees = reflectionTrees;
    DW.swayTrees = swayTrees;

    /* ── the fringe: gorse, heather and the odd tree where the hole ends ──

       Two lines were left on every long hole once the country was drawn
       past the stakes (splitCountry): the rough's own edge, which is cut by
       whole triangles and so reads from above as a saw blade of bright grass
       on the heather, and the slab's outer edge, a long straight crease
       where the ground turns down into the bank. Real country has neither,
       because something grows along both: a hedge of whin at the edge of a
       links, heather and gorse on a heath, a shrubbery and a stand of trees
       round a park, dwarf pine and boulders on a mountain. So that is what
       goes there — clumps in thickets and gaps (a slow noise of where you
       are, so a hole has a dense side and a thin one), thickest on the two
       lines and scattered thin over the country between them.

       Scenery only, and always well past the stakes: a ball is out the
       moment it crosses them and is never simulated past, so nothing here
       is solid and nothing needs to be. Drawn instanced — one mesh per
       shape and colour, a handful of draw calls for every clump on the
       hole. Which plants, and how thick, is the theme's (`theme.fringe`);
       a theme without one gets none. */
    var FRINGE_STEP = 0.85;     // the sampling grid, in units
    var FRINGE_OUT = 1.3;       // never nearer the stakes than this
    var FRINGE_MAX = 900;       // clumps on one hole, at most
    var WILD_STEP = 0.62;       // the same two for the low plants in the rough in play
    var WILD_MAX = 1400;
    // Made fresh each hole: disposeGroup takes the geometry with the hole.
    /* ── leaf-card trees (v1.315.0) ──────────────────────────────────────

       The owner: "can you make them nicer? take inspo from models found in
       the portal worlds?" The Portals worlds' trees (vendor/portals →
       kit/flora.js) get their look from one idea, which is reimplemented
       here in this renderer's own terms rather than borrowed: a tree is a
       skeleton — a trunk and a few boughs — with its foliage as a lumpy dark
       core shingled over with small cut-out cards, each one a printed
       cluster of leaves (or, on a conifer, a bough of needles) from one
       procedural atlas. The core stops you seeing through the crown; the
       cards make the silhouette ragged and catch the light leaf by leaf; and
       every card's normal points out from the middle of the crown, so the
       whole thing shades like one soft volume and is dark inside and under.

       One atlas (leafAtlas) for every tree: a leaf cluster, a conifer bough
       and a solid cell the bark and the core sample. The geometry carries
       `aLeaf` — 1 for foliage, which the instance colour tints, 0 for bark,
       which keeps its own brown — so a whole tree, trunk and all, is one
       instanced draw. Sizes are a tree one unit tall standing on y = 0. */
    var ATLAS_CELL = { leaf: [0, 0.5, 0.25, 1], bough: [0.25, 0.5, 0.5, 1], solid: [0.5625, 0.5625, 0.5625, 0.5625],
        pad: [0, 0, 0.25, 0.5], rosette: [0.25, 0, 0.5, 0.5], mass: [0.75, 0, 1, 0.5],
        leafyA: [0.752, 0.504, 0.875, 0.998], leafyB: [0.875, 0.504, 0.998, 0.998],
        spruceA: [0.502, 0.004, 0.625, 0.498], spruceB: [0.625, 0.004, 0.748, 0.498] };
    var _atlas = null;
    function leafAtlas() {
        if (_atlas) return _atlas;
        var S = 256, cv = document.createElement('canvas');
        cv.width = S * 4; cv.height = S * 2;
        var g = G3.paper(cv), i, a, r, x, y, len, wd, v, k;
        var rnd = (function () { var s = 7; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
        /* Red is how light a leaf is; green and blue which way it faces (half is
           flat), which the shader lights it by, leaf by leaf (leafify). */
        function shade(v, nx, nz) { return 'rgb(' + Math.round(255 * v) + ',' + Math.round(127.5 + 127 * (nx || 0)) + ',' + Math.round(127.5 + 127 * (nz || 0)) + ')'; }
        /* A spray of leaves: a forked twig up through the cell with its leaves
           along it, and daylight between them. A card is two or three metres
           across on a grown tree, so a leaf is a twentieth of the cell: at a
           fourteenth they were as long as a hand and an oak read as a pot plant. */
        g.save();
        g.beginPath(); g.rect(1, 1, S - 2, S - 2); g.clip();
        g.translate(S / 2, S / 2);
        g.lineCap = 'round';
        var lv = [], shoots = [];
        for (k = 0; k < 13; k++) {
            a = -Math.PI / 2 + (k - 6) * 0.36 + (rnd() - 0.5) * 0.2;
            len = S * (0.62 + rnd() * 0.2) * (1 - 0.055 * Math.abs(k - 6));
            shoots.push({ x: 0, y: S * 0.33, a: a, len: len, bow: (rnd() - 0.5) * 0.5 });
        }
        shoots.forEach(function (sh) {
            var n = Math.round(sh.len / S * 24), px = sh.x, py = sh.y, an = sh.a;
            for (i = 0; i < n; i++) {
                var t = i / n, st = sh.len / n;
                an += sh.bow / n;
                var qx = px + Math.cos(an) * st, qy = py + Math.sin(an) * st;
                if (Math.abs(qx) > S * 0.45 || qy < -S * 0.45) break;
                g.strokeStyle = shade(0.4); g.lineWidth = 2.4 * (1 - t) + 0.8;
                g.beginPath(); g.moveTo(px, py); g.lineTo(qx, qy); g.stroke();
                if (t > 0.12) {
                    // A side twig at every other joint, with its own few leaves.
                    var side = i % 2 ? 1 : -1, sa = an + side * (0.7 + rnd() * 0.5), sl = S * (0.03 + rnd() * 0.04);
                    var ex = qx + Math.cos(sa) * sl, ey = qy + Math.sin(sa) * sl;
                    g.lineWidth = 0.8; g.beginPath(); g.moveTo(qx, qy); g.lineTo(ex, ey); g.stroke();
                    lv.push({ x: qx, y: qy, a: an - side * (0.8 + rnd() * 0.4) }, { x: ex, y: ey, a: sa + 0.7 }, { x: ex, y: ey, a: sa - 0.6 });
                }
                px = qx; py = qy;
            }
        });
        lv.sort(function () { return rnd() - 0.5; });
        lv.forEach(function (q, n) {
            var deep = n / lv.length;       // the first drawn lie under the rest
            len = S * (0.024 + rnd() * 0.013); wd = len * (0.7 + rnd() * 0.35);
            var ta = rnd() * Math.PI * 2, tl = 0.35 + rnd() * 0.6;
            v = 0.5 + 0.42 * deep + (rnd() - 0.5) * 0.16;
            // Dark in at the twig and pale out at the tips, which is what is left of the spray from afar.
            v *= 0.55 + 0.62 * Math.min(1, Math.hypot(q.x, q.y - S * 0.2) / (S * 0.48));
            g.save();
            g.translate(q.x + Math.cos(q.a) * len, q.y + Math.sin(q.a) * len);
            g.rotate(q.a + Math.PI / 2);
            for (k = 0; k < 2; k++) {       // the two halves of a leaf fold a little
                g.beginPath(); g.moveTo(0, -len); g.quadraticCurveTo((k ? -1 : 1) * wd, -len * 0.1, 0, len); g.closePath();
                g.fillStyle = shade(Math.min(1, v * (k ? 0.9 : 1.04)), Math.cos(ta + k * 0.8) * tl, Math.sin(ta + k * 0.8) * tl);
                g.fill();
            }
            g.restore();
        });
        g.restore();
        /* A spruce bough: a stem from the bottom of the cell to its top, twigs
           off both sides swept forward, and each twig a brush of short
           needles, pale at its tip where the year's growth is. */
        g.save();
        g.translate(S * 1.5, S);
        g.lineCap = 'round';
        function sprig(x0, y0, x1, y1, hw, lo, rise, wide) {
            var dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, n = Math.ceil(L / 1.7), q, e, w;
            dx /= L; dy /= L;
            for (q = 0; q <= n; q++) {
                var t = q / n, bx = x0 + dx * L * t, by = y0 + dy * L * t;
                w = hw * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.75))) * (0.8 + rnd() * 0.4);
                for (e = -1; e <= 1; e += 2) {
                    g.strokeStyle = shade(Math.max(0.1, Math.min(1, lo + rise * t * t + (rnd() - 0.5) * 0.16)), e * 0.6 + (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 1.2);
                    g.lineWidth = wide || 1.9;
                    g.beginPath(); g.moveTo(bx, by);
                    g.lineTo(bx + (dx * 0.75 - dy * e) * w, Math.max(-S + 3, by + (dy * 0.75 + dx * e) * w));
                    g.stroke();
                }
            }
        }
        /* The shade between the twigs is needles too, dark ones, but only in by
           the stem: out at the tips there is daylight between one twig and the
           next, and each has small twigs of its own. Filled to its edge the
           bough had a leaf's outline, and a spruce looked cut out of plastic. */
        var twigs = [], subs = [];
        for (i = 0; i < 10; i++) {
            var up = i / 10, reach = S * 0.45 * Math.pow(1 - up, 0.7) * Math.min(1, 0.66 + up * 2.4) + S * 0.03;
            for (k = -1; k <= 1; k += 2) {
                len = Math.min(S * 0.465, reach * (0.66 + rnd() * 0.5)); y = -S * (0.02 + up * 0.86 + (k > 0 ? 0.045 : 0));
                twigs.push([y, k * len, Math.max(-S * 0.96, y - len * (0.40 + rnd() * 0.34)), up]);
            }
        }
        twigs.forEach(function (q) { sprig(0, q[0], q[1] * 0.52, q[0] + (q[2] - q[0]) * 0.52, S * 0.05, 0.12, 0.1, 1.9); });
        twigs.forEach(function (q) {
            var L = Math.hypot(q[1], q[2] - q[0]), m = Math.round(L / (S * 0.075)), f, e;
            for (f = 1; f < m; f++) for (e = -1; e <= 1; e += 2) {
                var t = (f + (e > 0 ? 0.45 : 0)) / m, x0 = q[1] * t, y0 = q[0] + (q[2] - q[0]) * t, an = Math.atan2(q[2] - q[0], q[1]) + e * (0.62 + rnd() * 0.3);
                var l = S * (0.075 - 0.035 * t) * (0.7 + rnd() * 0.6), x1 = x0 + Math.cos(an) * l, y1 = y0 + Math.sin(an) * l;
                if (Math.abs(x1) < S * 0.475 && y1 < -3 && y1 > -S * 0.97 && x1 * q[1] > 0) subs.push([x0, y0, x1, y1, t]);
            }
        });
        subs.forEach(function (q) { sprig(q[0], q[1], q[2], q[3], S * 0.013, 0.2 + 0.2 * q[4], 0.3, 1.1); });
        twigs.forEach(function (q) { sprig(0, q[0], q[1], q[2], S * 0.017, 0.3 + 0.12 * q[3], 0.55, 1.2); });
        sprig(0, 0, 0, -S * 0.95, S * 0.022, 0.3, 0.5, 1.4);
        g.restore();
        function twig(x0, y0, x1, y1, w, light) {
            var tl = Math.hypot(x1 - x0, y1 - y0) || 1;
            g.strokeStyle = shade(Math.min(1, light), (x1 - x0) / tl * 0.7, (y1 - y0) / tl * 0.7);
            g.lineWidth = w;
            g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
        }
        /* Scots pine needle clusters (v1.413, from the owner's Sveg photos):
           two rounded needle-tuft clouds in the bottom row (`pad` and
           `rosette`). Each is a dense, bushy mass of chunky radiating pine
           shoots — opaque in the middle so mipmaps never turn to dark dust at
           distance, ragged with spiky needle tufts around the rim, lit warm on
           top and shaded underneath without crushing to black. */
        function brush(cx, cy, rr, n, lo, hi) {
            g.fillStyle = shade(lo + 0.05);
            g.beginPath(); g.arc(cx, cy, rr * 0.48, 0, Math.PI * 2); g.fill();
            var nd = [];
            for (var q = 0; q < n; q++) {
                var th = rnd() * Math.PI * 2, uy = -Math.sin(th);
                var ln = rr * (0.68 + rnd() * 0.56) * (uy > 0 ? 1.08 : 0.85);
                var r0 = rr * 0.14 * rnd();
                nd.push({
                    x0: cx + Math.cos(th) * r0, y0: cy + Math.sin(th) * r0,
                    x1: cx + Math.cos(th) * (r0 + ln), y1: cy + Math.sin(th) * (r0 + ln),
                    v: lo + (hi - lo) * (0.5 + 0.5 * uy) + (rnd() - 0.5) * 0.14,
                    w: 2 + rnd() * 1.4
                });
            }
            nd.sort(function (p1, p2) { return p1.v - p2.v; });
            nd.forEach(function (p) { twig(p.x0, p.y0, p.x1, p.y1, p.w, p.v); });
        }
        /* A shoot: a dark twig end with fine needles all round it, long and pale
           above where the light gets at them, short and dark below. */
        function shoot(cx, cy, rr, tone) {
            var nd = [], q;
            for (q = 0; q < 58; q++) {
                var th = rnd() * Math.PI * 2, uy = -Math.sin(th), ln = rr * (0.72 + rnd() * 0.5) * (0.86 + 0.22 * uy);
                nd.push([th, ln, (0.33 + 0.37 * (0.5 + 0.5 * uy) + (rnd() - 0.5) * 0.24) * tone, uy]);
            }
            nd.sort(function (p1, p2) { return p1[2] - p2[2]; });
            g.fillStyle = shade(0.13);
            g.beginPath(); g.arc(cx, cy + rr * 0.12, rr * 0.5, 0, Math.PI * 2); g.fill();
            nd.forEach(function (p) {
                var c = Math.cos(p[0]), sn = Math.sin(p[0]), r0 = rr * 0.1, rm = p[1] * 0.55;
                // Dark in at the twig, pale out at the tip: that is what draws the shoot.
                twig(cx + c * r0, cy + sn * r0, cx + c * rm, cy + sn * rm, 1.5, Math.max(0.1, p[2] * 0.62));
                twig(cx + c * rm, cy + sn * rm, cx + c * p[1], cy + sn * p[1], 1.25, Math.min(1, p[2] * 1.45));
            });
        }
        function drawPineCluster(ox) {
            g.save();
            g.beginPath(); g.rect(ox + 2, S + 2, S - 4, S - 4); g.clip();
            g.translate(ox + S * 0.5, S * 1.5);
            g.lineCap = 'round';
            /* Shade in the middle, and shoots standing out on it with the dark
               between them and bays of sky in the outline. Thick pale strokes
               filled the whole cell before, and near by a pad was felt. */
            var tufts = [];
            for (k = 0; k < 7; k++) {
                var ra = k / 7 * Math.PI * 2 + rnd() * 0.5, rd = S * (0.12 + rnd() * 0.06);
                brush(Math.cos(ra) * rd, Math.sin(ra) * rd * 0.86, S * (0.12 + rnd() * 0.03), 60, 0.13, 0.26);
            }
            for (k = 0; k < 40; k++) {
                var ta = k * 2.39996 + rnd() * 0.5, td = S * 0.385 * Math.sqrt((k + 0.5) / 40) * (0.92 + rnd() * 0.16);
                tufts.push([Math.cos(ta) * td, Math.sin(ta) * td * 0.9, S * (0.058 + rnd() * 0.026)]);
            }
            // The lower first, so the upper stand clear in front.
            tufts.sort(function (p1, p2) { return p2[1] - p1[1]; });
            tufts.forEach(function (t2) { shoot(t2[0], t2[1], t2[2], 0.95 + 0.35 * (0.5 - t2[1] / S)); });
            g.restore();
        }
        drawPineCluster(0);
        drawPineCluster(S);
        /* Leaves in tufts, for a crown of few and large cards: a tree some way
           off, a bush. Each tuft is a small dome, pale in its middle, facing out
           round its rim and dark where it dips behind the next, with bays of sky
           in the outline. As one even spread of leaves a card was a sheet of
           crumpled felt, and so was the crown. */
        g.save();
        g.beginPath(); g.rect(S * 3 + 2, S + 2, S - 4, S - 4); g.clip();
        var tuft = [];
        for (k = 0; k < 19; k++) {
            a = k * 2.39996 + rnd() * 0.5; r = S * 0.37 * Math.sqrt((k + 0.6) / 19);
            tuft.push({ x: S * 3.5 + Math.cos(a) * r, y: S * 1.5 + Math.sin(a) * r, r: S * (0.075 + 0.035 * rnd()) * (r > S * 0.27 ? 0.86 : 1.12), v: 0.9 + 0.2 * rnd() });
        }
        tuft.sort(function () { return rnd() - 0.5; });
        tuft.forEach(function (q) {
            for (i = 0; i < 190; i++) {
                // From the rim in, so the palest lie on top.
                var f = 1 - i / 190, rho = Math.sqrt(f) * (0.85 + rnd() * 0.4), an = rnd() * 6.283, cx = Math.cos(an) * rho, cy = Math.sin(an) * rho;
                v = (0.31 + 0.52 * Math.pow(Math.max(0, 1 - rho * 0.8), 0.7) + (rnd() - 0.5) * 0.3) * q.v;
                g.fillStyle = shade(Math.max(0.14, Math.min(1, v)), cx * 0.55 + (rnd() - 0.5) * 0.7, cy * 0.55 + (rnd() - 0.5) * 0.7);
                g.beginPath(); g.ellipse(q.x + cx * q.r, q.y + cy * q.r, 3 + rnd() * 1.6, 1.5 + rnd() * 0.8, rnd() * 3.14, 0, 7); g.fill();
            }
        });
        g.restore();
        /* Two whole spruces side by side, for the closed wood (spruceFill): tier
           over tier of boughs seen from the side and head on, each dark at the
           stem and pale at its tip, over the shade it throws on the tier below.
           Each fills half a cell and stands on its lower edge. */
        function wholeSpruce(cx, W, tiers) {
            var H = S - 6, y0 = 2 * S - 3, q, m, pass;
            g.save();
            g.beginPath(); g.rect(cx - W / 2 + 1, S + 1, W - 2, S - 2); g.clip();
            g.lineCap = 'round';
            twig(cx, y0, cx, y0 - H * 0.9, 5, 0.2);
            for (q = 0; q < tiers; q++) {
                var t = q / tiers, y = y0 - H * (0.09 + 0.87 * Math.pow(t, 0.9)), half = W * (0.05 + 0.43 * Math.pow(1 - t, 0.85)) * (0.86 + rnd() * 0.22);
                var n = 4 + Math.round(5 * (1 - t)), bs = [];
                for (m = 0; m < n; m++) bs.push(Math.sin((m / (n - 1) * 2 - 1 + (rnd() - 0.5) * 0.22) * 1.45));
                bs.sort(function (p, o) { return Math.abs(o) - Math.abs(p); });    // the ones facing you last
                for (pass = 0; pass < 2; pass++) bs.forEach(function (x) {
                    var face = 1 - Math.abs(x), ex = cx + half * x * (0.88 + rnd() * 0.2), ey = y + H * (0.035 + 0.055 * face) * (1.25 - 0.7 * t) + (rnd() - 0.5) * 5;
                    var st = 10, wd = half * (0.2 + 0.08 * face) + 2, dark = pass ? 0 : 1;
                    for (i = 0; i <= st; i++) {
                        var f = i / st, bx = cx + (ex - cx) * f, by = y - H * 0.025 + (ey - y + H * 0.025) * (0.35 * f + 0.65 * f * f) - Math.max(0, f - 0.75) * 14 * (1 - face);
                        var w = wd * Math.sin(Math.PI * (0.22 + 0.62 * f)), lt = dark ? 0.13 : 0.22 + 0.62 * f * f + 0.1 * t + (rnd() - 0.5) * 0.16;
                        by += dark * H * 0.028;
                        // Twigs either side of the bough, sagging with their own weight.
                        for (var e = -1; e <= 1; e++) {
                            var sx = (e || rnd() - 0.5) * w * (0.45 + 0.55 * face) + x * w * 0.7, sy = w * (0.5 + rnd() * 0.5);
                            twig(bx, by, bx + sx, by + sy, dark ? 3 : 1.7, lt * (e ? 1 : 1.12));
                        }
                    }
                });
            }
            twig(cx, y0 - H * 0.9, cx, y0 - H, 2, 0.6);
            for (i = 0; i < 6; i++) twig(cx, y0 - H * (0.93 + i * 0.01), cx + (i % 2 ? 1 : -1) * (6 - i * 0.7), y0 - H * (0.94 + i * 0.01), 1.6, 0.65);
            g.restore();
        }
        wholeSpruce(S * 2.25, S / 2, 13);
        wholeSpruce(S * 2.75, S / 2, 11);
        /* …and two leafy trees, down to the ground as they are at a wood's edge:
           heads of leaves one before the other, each pale on top and dark where
           it sits on the next. */
        function wholeLeafy(cx, W, heads) {
            var H = S - 6, y0 = S - 3, hs = [], q, m;
            for (q = 0; q < heads; q++) {
                var t = (q + 0.5) / heads, wide = Math.sin(Math.PI * (0.16 + 0.74 * t)) * 0.36, u = (q * 0.618 % 1) * 2 - 1;
                hs.push({ x: cx + u * wide * W * (0.8 + rnd() * 0.3), y: y0 - H * (0.09 + 0.78 * t), r: W * (0.17 + 0.05 * rnd()) * (1.1 - 0.35 * t), t: t, d: Math.abs(u) });
            }
            g.save();
            g.beginPath(); g.rect(cx - W / 2 + 1, 1, W - 2, S - 2); g.clip();
            g.lineCap = 'round';
            hs.sort(function (p, o) { return (o.d - p.d) + (p.t - o.t) * 0.5; });
            hs.forEach(function (h) {
                g.fillStyle = shade(0.2);
                g.beginPath(); g.ellipse(h.x, h.y + h.r * 0.28, h.r * 0.95, h.r * 0.85, 0, 0, 7); g.fill();
                for (m = 0; m < 300; m++) {
                    var up = m / 300, an = rnd() * 6.283, rr = Math.sqrt(rnd()) * h.r * 1.22, lx = Math.cos(an) * rr, ly = Math.sin(an) * rr * 0.9;
                    if (ly / h.r > 1.1 - up * 1.7) continue;       // the last and palest only on top
                    var v = 0.24 + 0.5 * up * (0.75 - 0.35 * ly / h.r) + 0.12 * h.t + (rnd() - 0.5) * 0.18;
                    g.fillStyle = shade(Math.max(0.12, Math.min(1, v)), (rnd() - 0.5) * 1.4, (rnd() - 0.5) * 1.4);
                    g.beginPath(); g.ellipse(h.x + lx, h.y + ly, 2.2 + rnd() * 1.1, 1.1 + rnd() * 0.6, rnd() * 3.14, 0, 7); g.fill();
                }
            });
            g.restore();
        }
        wholeLeafy(S * 3.25, S / 2, 17);
        wholeLeafy(S * 3.75, S / 2, 14);
        // Solid white, for the bark and the core.
        g.fillStyle = shade(1);
        g.fillRect(S * 2, 0, S, S);
        // Under it all a grey far below the cut-out: clear canvas is black, and
        // the smaller copies seen from afar would darken every fine edge with it.
        g.globalCompositeOperation = 'destination-over';
        g.fillStyle = 'rgba(96,128,128,0.04)';
        g.fillRect(0, 0, cv.width, cv.height);
        g.globalCompositeOperation = 'source-over';
        _atlas = G3.paperTex(cv);
        // A bough lies near edge on to the eye: at 2 its needles ran together into a smooth green blade.
        _atlas.anisotropy = DW.rich() ? 8 : 2;
        return _atlas;
    }

    /* Spruce twigs from a hand's breadth off, in a tile that repeats: a brown
       stalk with straight needles off both sides, one over the next. Red is how
       light it is, green how much is needle and not the gap between. */
    var _needles = null;
    DW.needleMap = function () {
        if (_needles) return _needles;
        var S = 512, cv = document.createElement('canvas'), rnd = tseed(77), i, a, b, q, e;
        cv.width = cv.height = S;
        var g = G3.paper(cv);
        g.fillStyle = 'rgb(70,0,0)'; g.fillRect(0, 0, S, S);
        g.lineCap = 'round';
        function twig(len, tilt, lit, needles) {
            g.rotate(tilt);
            g.strokeStyle = 'rgb(' + Math.round(60 + 60 * lit) + ',255,0)'; g.lineWidth = 2.6;
            g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len); g.stroke();
            needles.forEach(function (n) {
                var y = -len * n[0], l = 24 * (1 - 0.4 * n[0] * n[0]) * n[2], x1 = n[1] * l * (0.6 + 0.24 * n[3]), y1 = y - l * (0.85 - 0.35 * n[3]);
                g.strokeStyle = 'rgb(' + Math.round(Math.min(255, (78 + 96 * n[3] + 46 * n[0]) * lit)) + ',255,0)'; g.lineWidth = 1.7;
                g.beginPath(); g.moveTo(0, y); g.lineTo(x1, y1); g.stroke();
            });
        }
        for (i = 0; i < 120; i++) {
            var x = rnd() * S, y = rnd() * S, len = 70 + rnd() * 70, tilt = (rnd() < 0.5 ? -1 : 1) * (0.1 + rnd() * 0.75), lit = 0.55 + 0.7 * i / 120, nd = [];
            for (q = 0; q < len / 5; q++) for (e = -1; e <= 1; e += 2) nd.push([(q + rnd() * 0.7) / (len / 5), e, 0.75 + rnd() * 0.5, rnd()]);
            for (a = -1; a <= 1; a++) for (b = -1; b <= 1; b++) {
                var X = x + a * S, Y = y + b * S;
                if (X < -170 || X > S + 170 || Y < -170 || Y > S + 170) continue;
                g.save(); g.translate(X, Y); twig(len, tilt, lit, nd); g.restore();
            }
        }
        _needles = G3.paperTex(cv);
        _needles.wrapS = _needles.wrapT = THREE.RepeatWrapping;
        _needles.anisotropy = 8;
        return _needles;
    };

    function TreeBuilder() { this.p = []; this.n = []; this.c = []; this.u = []; this.l = []; this.i = []; this.count = 0; }
    TreeBuilder.prototype.v = function (p, n, c, uv, leaf) {
        this.p.push(p[0], p[1], p[2]);
        var nl = Math.hypot(n[0], n[1], n[2]) || 1;
        this.n.push(n[0] / nl, n[1] / nl, n[2] / nl);
        this.c.push(c[0], c[1], c[2]);
        this.u.push(uv[0], uv[1]);
        this.l.push(leaf);
        return this.count++;
    };
    TreeBuilder.prototype.quad = function (a, b, c, d) { this.i.push(a, b, c, a, c, d); };
    TreeBuilder.prototype.geometry = function () {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
        g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.l, 1));
        g.setIndex(this.i);
        return g;
    };
    function tseed(seed) {
        var s = (seed * 2654435761) >>> 0 || 1;
        return function () { s = (s + 0x6d2b79f5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    var BARK = [0.34, 0.25, 0.17], SOLID = [ATLAS_CELL.solid[0], ATLAS_CELL.solid[1]];
    // A tapering tube of bark through pts, `sides` round (optional per-ring colour fn).
    function barkTube(G, pts, rad, sides, colFn) {
        var rings = [], i, k;
        for (i = 0; i < pts.length; i++) {
            var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
            var t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], tl = Math.hypot(t[0], t[1], t[2]) || 1;
            t = [t[0] / tl, t[1] / tl, t[2] / tl];
            var up = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
            var n1 = [up[1] * t[2] - up[2] * t[1], up[2] * t[0] - up[0] * t[2], up[0] * t[1] - up[1] * t[0]];
            var nl = Math.hypot(n1[0], n1[1], n1[2]); n1 = [n1[0] / nl, n1[1] / nl, n1[2] / nl];
            var n2 = [t[1] * n1[2] - t[2] * n1[1], t[2] * n1[0] - t[0] * n1[2], t[0] * n1[1] - t[1] * n1[0]];
            var ring = [], u = i / (pts.length - 1 || 1);
            for (k = 0; k < sides; k++) {
                var an = k / sides * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an);
                var d = [n1[0] * ca + n2[0] * sa, n1[1] * ca + n2[1] * sa, n1[2] * ca + n2[2] * sa];
                var dk = 0.8 + 0.2 * u;
                var bc = colFn ? colFn(u, k) : [BARK[0] * dk, BARK[1] * dk, BARK[2] * dk];
                ring.push(G.v([pts[i][0] + d[0] * rad[i], pts[i][1] + d[1] * rad[i], pts[i][2] + d[2] * rad[i]], d,
                    bc, SOLID, 0));
            }
            if (i) for (k = 0; k < sides; k++) G.quad(rings[i - 1][k], rings[i - 1][(k + 1) % sides], ring[(k + 1) % sides], ring[k]);
            rings.push(ring);
        }
    }
    var CORE = 1.35;        // what the leaves painted on a core take off its shade
    var _ico = {};
    function icoDirs(detail) {
        if (_ico[detail]) return _ico[detail];
        var g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, out = [];
        for (var k = 0; k < p.count; k++) out.push([p.getX(k), p.getY(k), p.getZ(k)]);
        return (_ico[detail] = out);
    }
    /* Where corner `k` of a core's faces falls in the atlas: each face takes a
       piece of the dense middle of a leaf cell, turned its own way. A core was
       one flat tone, and wherever the cards part, or from underneath, a smooth
       ball showed in the crown. */
    function coreUv(cell, k) {
        var f = Math.floor(k / 3), a = f * 2.39996 + (k % 3) * 2.0944, w = cell[2] - cell[0], h = cell[3] - cell[1];
        return [(cell[0] + cell[2]) / 2 + Math.cos(a) * w * 0.25, (cell[1] + cell[3]) / 2 + Math.sin(a) * h * 0.25];
    }
    /* One clump of foliage: a lumpy dark core and `cards` leaf cards
       shingled over its upper surface. `crown` is the middle of the whole
       crown, which the shading and the card normals are taken from. */
    function foliageClump(G, rnd, c, r, cards, crown, crownR, cell, detail, finer) {
        // `finer` times as many cards, each as much smaller: the same leaf in all.
        finer = finer || 1; cards = Math.round(cards * finer);
        if (finer < 2 && cell === ATLAS_CELL.leaf) cell = ATLAS_CELL.mass;
        var w = [], k, d, j;
        for (k = 0; k < 3; k++) w.push([(rnd() - 0.5) * 6, (rnd() - 0.5) * 6, (rnd() - 0.5) * 6, rnd() * 6.28]);
        function lump(d) { var s = 0; for (var q = 0; q < 3; q++) s += Math.sin(d[0] * w[q][0] + d[1] * w[q][1] + d[2] * w[q][2] + w[q][3]); return 1 + 0.22 * s / 3; }
        var dirs = icoDirs(Math.max(0, detail)),     // below nought: cards alone, on a clump that has a core
             base = G.count;
        for (k = 0; detail >= 0 && k < dirs.length; k++) {
            d = dirs[k];
            var s = lump(d) * (finer > 2 ? 0.66 : 0.82), p = [c[0] + d[0] * r * s, c[1] + d[1] * r * s * (d[1] < 0 ? 0.7 : 1), c[2] + d[2] * r * s];
            var q = [p[0] - crown[0], p[1] - crown[1], p[2] - crown[2]], ql = Math.hypot(q[0], q[1], q[2]) || 1;
            var f = (finer > 2 ? 0.6 : 1) * (0.3 + 0.18 * (d[1] * 0.5 + 0.5)) * (0.55 + 0.45 * Math.min(1, ql / crownR));
            G.v(p, [d[0] * 0.6 + q[0] / ql * 0.4, d[1] * 0.6 + q[1] / ql * 0.4, d[2] * 0.6 + q[2] / ql * 0.4], [f * CORE, f * CORE, f * CORE], coreUv(cell, k), 1);
        }
        for (k = 0; detail >= 0 && k < dirs.length; k += 3) G.i.push(base + k, base + k + 1, base + k + 2);
        // The cards: a golden-angle spiral down from the top, over the upper
        // three quarters of the clump, each tilted out and drooping a little.
        var off = rnd() * 6.28;
        for (j = 0; j < cards; j++) {
            var yy = 1 - (j + 0.5) / cards * (finer > 2 ? 1.75 : 1.55), rr = Math.sqrt(Math.max(0, 1 - yy * yy)), th = off + j * 2.39996;
            d = [Math.cos(th) * rr + (rnd() - 0.5) * 0.25, yy + (rnd() - 0.5) * 0.2, Math.sin(th) * rr + (rnd() - 0.5) * 0.25];
            var dl = Math.hypot(d[0], d[1], d[2]); d = [d[0] / dl, d[1] / dl, d[2] / dl];
            var sz = r * (0.6 + rnd() * 0.3) / Math.sqrt(finer), out = finer > 2 ? 0.6 + rnd() * 0.45 : 0.78 + rnd() * 0.2;
            var p2 = [c[0] + d[0] * r * out, c[1] + d[1] * r * out, c[2] + d[2] * r * out];
            var rv = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5];
            var tg = [d[1] * rv[2] - d[2] * rv[1], d[2] * rv[0] - d[0] * rv[2], d[0] * rv[1] - d[1] * rv[0]];
            var tl = Math.hypot(tg[0], tg[1], tg[2]) || 1; tg = [tg[0] / tl, tg[1] / tl, tg[2] / tl];
            /* A card of tufts lies on the clump's round, only a little askew: standing
               out from it like a shingle, as a spray of leaves does, a few big
               ones made a jagged star of the crown. */
            var stand = cell === ATLAS_CELL.mass ? 0.18 : 0.36;
            var U = [d[0] * stand + tg[0] * 0.8, d[1] * stand + tg[1] * 0.8 - 0.2, d[2] * stand + tg[2] * 0.8];
            var ul = Math.hypot(U[0], U[1], U[2]); U = [U[0] / ul * sz, U[1] / ul * sz, U[2] / ul * sz];
            var V = [U[1] * d[2] - U[2] * d[1], U[2] * d[0] - U[0] * d[2], U[0] * d[1] - U[1] * d[0]];
            var vl = Math.hypot(V[0], V[1], V[2]) || 1; V = [V[0] / vl * sz, V[1] / vl * sz, V[2] / vl * sz];
            /* Each corner is shaded for where it is in the crown, not for the card:
               a card with one tone of its own read as a sheet of crumpled paper,
               and on a tree of 25 m a sheet is as large as a house. */
            var tone = 0.94 + rnd() * 0.12, fx = rnd() < 0.5, u0 = fx ? cell[2] : cell[0], u1 = fx ? cell[0] : cell[2];
            var corner = function (a, b, u, v) {
                var p = [p2[0] + U[0] * a + V[0] * b, p2[1] + U[1] * a + V[1] * b, p2[2] + U[2] * a + V[2] * b];
                var q = [p[0] - crown[0], p[1] - crown[1], p[2] - crown[2]], ql = Math.hypot(q[0], q[1], q[2]) || 1;
                var e = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], el = Math.hypot(e[0], e[1], e[2]) || 1;
                // Bright on top of its own clump and dark where one clump sits on the next.
                var lit = (0.48 + 0.52 * Math.min(1, ql / crownR)) * (0.74 + 0.38 * e[1] / el) * (0.88 + 0.24 * q[1] / crownR) * tone;
                return G.v(p, [e[0] / el * 0.5 + q[0] / ql * 0.5, e[1] / el * 0.5 + q[1] / ql * 0.5 + 0.12, e[2] / el * 0.5 + q[2] / ql * 0.5],
                    [lit, lit, lit], [u, v], 1);
            };
            var i0 = corner(-1, -1, u0, cell[1]), i1 = corner(-1, 1, u1, cell[1]), i2 = corner(1, 1, u1, cell[3]), i3 = corner(1, -1, u0, cell[3]);
            G.quad(i0, i1, i2, i3);
        }
    }
    /* A broadleaf one unit tall: a leaning trunk forking into three or four
       boughs, a clump at the end of each and one over the middle. With
       `crownOnly` there is no wood and the crown is centred on the origin,
       one unit across, for a tree whose trunk is drawn on its own (addTree). */
    function broadleafTree(seed, lo, crownOnly, thin) {
        var G = new TreeBuilder(), rnd = tseed(seed + 11), i;
        var lean = [(rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06];
        var crown = [lean[0], 0.62, lean[1]], crownR = 0.4;
        var nb = lo ? 2 : 3 + (rnd() < 0.5 ? 1 : 0), tips = [];
        if (!crownOnly) barkTube(G, [[0, 0, 0], [lean[0] * 0.5, 0.2, lean[1] * 0.5], [lean[0], 0.42, lean[1]]], [0.045, 0.034, 0.024], lo ? 5 : 6);
        var a0 = rnd() * 6.28;
        for (i = 0; i < nb; i++) {
            var a = a0 + i / nb * 6.28 + (rnd() - 0.5) * 0.6, out = 0.2 + rnd() * 0.08, yb = 0.34 + rnd() * 0.08;
            var b0 = [lean[0] * yb / 0.46, yb, lean[1] * yb / 0.46];
            var tip = [b0[0] + Math.cos(a) * out, yb + 0.18 + rnd() * 0.1, b0[2] + Math.sin(a) * out];
            if (!crownOnly) barkTube(G, [b0, [(b0[0] + tip[0]) / 2, (b0[1] + tip[1]) / 2 + 0.02, (b0[2] + tip[2]) / 2], tip], [0.02, 0.013, 0.007], 4);
            tips.push(tip);
        }
        if (lo) {
            // One head over the middle with the core, and three lower ones round it.
            foliageClump(G, rnd, [crown[0], crown[1] + 0.05, crown[2]], 0.29, 9, crown, crownR, ATLAS_CELL.leaf, 0);
            for (i = 0; i < 3; i++) {
                var la = a0 + i * 2.094 + (rnd() - 0.5) * 0.5, lr = 0.17 + rnd() * 0.05;
                foliageClump(G, rnd, [crown[0] + Math.cos(la) * lr, crown[1] - 0.06 + rnd() * 0.1, crown[2] + Math.sin(la) * lr], 0.2 + rnd() * 0.04, 4, crown, crownR, ATLAS_CELL.leaf, -1);
            }
        } else {
            foliageClump(G, rnd, [crown[0], crown[1] + 0.08, crown[2]], 0.27, 22, crown, crownR, ATLAS_CELL.leaf, thin ? 0 : 1, thin ? 1 : DW.rich() ? 3 : 1.35);
            tips.forEach(function (t) {
                foliageClump(G, rnd, [t[0], t[1] + 0.04, t[2]], 0.17 + rnd() * 0.05, 14, crown, crownR, ATLAS_CELL.leaf, 0, thin ? 1 : DW.rich() ? 3 : 1.35);
            });
        }
        var g = G.geometry();
        if (crownOnly) { g.translate(-crown[0], -crown[1], -crown[2]); g.scale(1.45, 1.45, 1.45); }
        return g;
    }
    /* A conifer one unit tall: a straight stem, a dark spire of a core, and
       whorls of drooping bough cards, long at the bottom and short at the
       top, each whorl turned from the last. The boughs lie like shingles, wide
       enough to meet their neighbours and hanging past the whorl below, or the
       smooth cone inside shows between them. With `crownOnly`, no stem and the
       foliage from y = 0 up. */
    function boughCard(G, base, tip, side, hw, up, lo2, hi2, cell) {
        var i0 = G.v([base[0] - side[0] * hw * 0.35, base[1] - side[1] * hw * 0.35, base[2] - side[2] * hw * 0.35], up, lo2, [cell[0], cell[1]], 1);
        var i1 = G.v([base[0] + side[0] * hw * 0.35, base[1] + side[1] * hw * 0.35, base[2] + side[2] * hw * 0.35], up, lo2, [cell[2], cell[1]], 1);
        var i2 = G.v([tip[0] + side[0] * hw, tip[1] + side[1] * hw, tip[2] + side[2] * hw], up, hi2, [cell[2], cell[3]], 1);
        var i3 = G.v([tip[0] - side[0] * hw, tip[1] - side[1] * hw, tip[2] - side[2] * hw], up, hi2, [cell[0], cell[3]], 1);
        G.quad(i0, i1, i2, i3);
    }
    function coniferTree(seed, lo, crownOnly, thin) {
        var G = new TreeBuilder(), rnd = tseed(seed + 23), T = lo ? 8 : 12, per = lo ? 5 : 6, i, j;
        var y0 = crownOnly ? 0 : 0.14, y1 = 1;
        if (!crownOnly) barkTube(G, [[0, 0, 0], [0, 0.5, 0], [0, 0.9, 0]], [0.032, 0.02, 0.006], lo ? 5 : 6);
        // The core: a dark cone so the crown is never see-through.
        var core = new THREE.ConeGeometry(0.13, (y1 - y0) * 0.9, lo ? 6 : 8, 1, true), cp = core.attributes.position, cn = core.attributes.normal;
        var cb = G.count, cidx = core.index.array;
        for (i = 0; i < cp.count; i++) {
            var yy = cp.getY(i) + y0 + (y1 - y0) * 0.45;
            var f = 0.15 + 0.12 * (yy - y0) / (y1 - y0);
            G.v([cp.getX(i), yy, cp.getZ(i)], [cn.getX(i), cn.getY(i), cn.getZ(i)], [f, f, f], SOLID, 1);
        }
        for (i = 0; i < cidx.length; i++) G.i.push(cb + cidx[i]);
        var cell = ATLAS_CELL.bough, mid = [0, (y0 + y1) / 2, 0];
        for (i = 0; i < T; i++) {
            var t = i / (T - 1), y = y0 + (y1 - y0) * (0.04 + 0.88 * t);
            var L = 0.3 * Math.pow(1 - t, 0.9) + 0.05, wd = L * 1.05, a0 = rnd() * 6.28;
            for (j = 0; j < per; j++) {
                var a = a0 + j / per * 6.28 + (rnd() - 0.5) * 0.4, dx = Math.cos(a), dz = Math.sin(a);
                var droop = 0.45 + rnd() * 0.25, L2 = L * (0.85 + rnd() * 0.3);
                var base = [dx * 0.02, y, dz * 0.02], tip = [dx * L2, Math.max(y0 - 0.09, y - L2 * droop), dz * L2];
                // Rolled about its own length, so a whorl reads from the side as well as from above.
                var roll = (j % 2 ? 1 : -1) * (0.12 + rnd() * 0.22);
                var side = [-dz * Math.cos(roll), Math.sin(roll), dx * Math.cos(roll)];
                var hw = wd * 0.62;
                var up = [dx * 0.4, 1, dz * 0.4];
                var lit = (0.66 + 0.34 * t) * (0.88 + rnd() * 0.24), lo2 = [lit * 0.7, lit * 0.7, lit * 0.7], hi2 = [lit * 1.05, lit * 1.05, lit * 1.05];
                boughCard(G, base, tip, side, hw, up, lo2, hi2, cell);
                // …crossed by a second, rolled the other way and steeper, so
                // a bough still has body when it is seen end on.
                if (!lo && !thin) boughCard(G, base, tip, [-dz * Math.cos(-roll * 4), Math.sin(-roll * 4), dx * Math.cos(-roll * 4)], hw * 0.8, up, lo2, hi2, cell);
            }
        }
        // …and the leader: one upright card at the top.
        var lt = G.count, th2 = 0.08, ld = [0.9, 0.9, 0.9];
        G.v([-th2 * 0.5, y1 - 0.12, 0], [0, 0.3, 1], ld, [cell[0], cell[1]], 1);
        G.v([th2 * 0.5, y1 - 0.12, 0], [0, 0.3, 1], ld, [cell[2], cell[1]], 1);
        G.v([th2 * 0.5, y1 + 0.04, 0], [0, 0.3, 1], ld, [cell[2], cell[3]], 1);
        G.v([-th2 * 0.5, y1 + 0.04, 0], [0, 0.3, 1], ld, [cell[0], cell[3]], 1);
        G.quad(lt, lt + 1, lt + 2, lt + 3);
        return G.geometry();
    }
    /* A tree of the closed wood, some 36 triangles: the painted tree on three
       upright cards for its outline, and for its body and the look down on it
       from the flyover three sagging skirts of boughs (a spruce) or a dome of
       leaf cards. `far` is the same outline in 14 to 16 triangles, for a stand
       past CANOPY.fade: there are 25 000 of them on the densest courses. `variant` 0 and 1 are spruces, 2 and 3 leafy. */
    function fillTree(variant, near, far) {
        var key = 'fill' + variant + (near ? 'n' : far ? 'f' : '');
        if (_treeCache[key]) return _treeCache[key];
        var G = new TreeBuilder(), rnd = tseed(variant * 31 + 9), k, j, leafy = variant > 1;
        var cells = leafy ? [ATLAS_CELL.leafyA, ATLAS_CELL.leafyB] : [ATLAS_CELL.spruceA, ATLAS_CELL.spruceB], B = ATLAS_CELL.bough;
        /* A leafy one near by has no painted card: seen at an angle each folded
           back on the next. It is heads of leaf cards, one over the other. */
        if (leafy && !far) {
            (variant > 2 ? [[0, 0.3, 0, 0.36, 13], [0.1, 0.6, -0.07, 0.28, 9], [-0.06, 0.82, 0.06, 0.17, 5]]
                : [[0.05, 0.28, -0.04, 0.34, 12], [-0.12, 0.56, 0.06, 0.25, 8], [0.11, 0.72, 0.02, 0.24, 8]]).forEach(function (h) {
                foliageClump(G, rnd, h, h[3], h[4], [0, 0.45, 0], 0.55, ATLAS_CELL.leaf, 0, 2.01);
            });
            // Down to the grass, and dark there.
            for (k = 0; k < G.count; k++) {
                var hy = G.p[k * 3 + 1] = Math.max(0.005, G.p[k * 3 + 1]), foot = 0.5 + 0.6 * Math.min(1, hy * 1.6);
                for (j = 0; j < 3; j++) G.c[k * 3 + j] *= foot;
            }
            return (_treeCache[key] = G.geometry());
        }
        // One card lying on a head's round, shaded for where it is on it and in the tree.
        function leafCard(d, h, z) {
            var th = Math.atan2(d[2], d[0]), ring = Math.hypot(d[0], d[2]), M = ATLAS_CELL.mass, roll = rnd() * 6.28, cr = Math.cos(roll), sr = Math.sin(roll);
            var U = [-Math.sin(th), 0, Math.cos(th)], V = [-d[1] * Math.cos(th), ring, -d[1] * Math.sin(th)], tone = 0.92 + rnd() * 0.16;
            var ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (p) {
                var u = p[0] * cr - p[1] * sr, w = p[0] * sr + p[1] * cr;
                // Its corners fall away with the round, so no card stands off as a sheet.
                var at = [0, 1, 2].map(function (n) { return h[n] + d[n] * h[3] * 0.62 * (n === 1 ? 0.9 : 1) + (U[n] * u + V[n] * w) * z; });
                at[1] = Math.max(0.01, at[1]);
                var f = (0.42 + 0.34 * Math.min(1, at[1]) + 0.26 * Math.max(-0.7, Math.min(1, d[1] + V[1] * w * 0.5))) * tone;
                return G.v(at, [d[0] + U[0] * u * 0.5, d[1] + 0.35 + V[1] * w * 0.5, d[2] + U[2] * u * 0.5], [f, f, f], [p[0] > 0 ? M[2] : M[0], p[1] > 0 ? M[3] : M[1]], 1);
            });
            G.quad(ids[0], ids[1], ids[2], ids[3]);
        }
        for (k = 0; k < 3; k++) {
            var a = k / 3 * Math.PI + 0.2, c = Math.cos(a), s = Math.sin(a), flip = k === 2, cell = cells[(k + variant) % 2];    // two pictures by turns: one crossed with itself is a mirror image
            var v = [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]].map(function (p) {
                // The light turns round the tree with the card's own edge, and lifts to its top.
                var f = (0.62 + 0.42 * p[1]) * (near ? 0.42 : 1), w = near ? 0.36 : 1;
                return G.v([c * p[0] * w, p[1] * (near ? 0.97 : 1), s * p[0] * w], [c * p[0] * 1.3, 0.45, s * p[0] * 1.3], [f, f, f], [(p[0] > 0) !== !!flip ? cell[2] : cell[0], p[1] ? cell[3] : cell[1]], 1);
            });
            G.quad(v[0], v[1], v[2], v[3]);
        }
        if (leafy) {
            // Four cards on top, for the look down on it from the flyover.
            for (k = 0; k < 4; k++) {
                var yf = 0.9 - k * 0.16, rf = Math.sqrt(1 - yf * yf), tf = k * 2.39996;
                leafCard([Math.cos(tf) * rf, yf, Math.sin(tf) * rf], [0, 0.56, 0, 0.5], 0.3);
            }
            return (_treeCache[key] = G.geometry());
        }
        if (near) {
            /* A spruce to stand beside: tiers of boughs sagging from the stem,
               each a card a little over the next. The painted cards are drawn in
               and dark, the shade by the stem: at their full width they covered
               the boughs, and close to they are smooth green paper. The
               tiers draw together as the boughs grow short: spread evenly,
               the top was four tufts on a bare stem. */
            for (k = 0; k < 13; k++) {
                var t = 1 - Math.pow(1 - k / 13, 1.4), y = 0.13 + 0.83 * t, R0 = 0.032 + 0.43 * Math.pow(1 - t, 0.9), many = [9, 8, 8, 8, 7, 7, 6, 5, 5, 4, 4, 4, 3][k], turn = rnd() * 6.28;
                for (j = 0; j < many; j++) {
                    var az = turn + (j + (rnd() - 0.5) * 0.4) / many * 6.283, R1 = R0 * (0.85 + rnd() * 0.3), cx = Math.cos(az), cz = Math.sin(az), tilt = (rnd() - 0.5) * 0.5;
                    /* The lowest boughs level out over the grass. Let into it,
                       the ground cut them off in one straight line. */
                    var tipLow = 0.055 + 0.03 * ((j * 7 % 5) / 4);
                    var lit = (0.6 + 0.34 * t) * (0.88 + rnd() * 0.24);
                    boughCard(G, [cx * R1 * 0.12, y + 0.02, cz * R1 * 0.12], [cx * R1, Math.max(tipLow, y - R1 * (0.2 + rnd() * 0.12 + 0.35 * t)), cz * R1],
                        [-cz * Math.cos(tilt), Math.sin(tilt) * 0.35, cx * Math.cos(tilt)], R1 * 0.4, [cx * 0.5, 1, cz * 0.5],
                        [lit * 0.42, lit * 0.42, lit * 0.42], [lit * 1.08, lit * 1.08, lit * 1.08], B);
                }
            }
            return (_treeCache[key] = G.geometry());
        }
        for (k = far ? 1 : 0; k < (far ? 2 : 3); k++) {
            var top = [0.44, 0.70, 0.95][k], low = [0.10, 0.37, 0.64][k], R0 = [0.44, 0.33, 0.2][k], off = rnd() * 6.28;
            for (j = 0; j < 5; j++) {
                var a0 = off + j / 5 * 6.283, a1 = off + (j + 1.12) / 5 * 6.283, r = R0 * (0.9 + rnd() * 0.2);
                var lit = 0.6 + 0.16 * k, dim = lit * 0.55;
                var n0 = [Math.cos(a0), 0.7, Math.sin(a0)], n1 = [Math.cos(a1), 0.7, Math.sin(a1)];
                var i0 = G.v([n0[0] * 0.03, top, n0[2] * 0.03], n0, [dim, dim, dim], [B[0], B[1]], 1);
                var i1 = G.v([n1[0] * 0.03, top, n1[2] * 0.03], n1, [dim, dim, dim], [B[2], B[1]], 1);
                var i2 = G.v([n1[0] * r, low, n1[2] * r], n1, [lit, lit, lit], [B[2], B[3]], 1);
                var i3 = G.v([n0[0] * r, low, n0[2] * r], n0, [lit, lit, lit], [B[0], B[3]], 1);
                G.quad(i0, i1, i2, i3);
            }
        }
        return (_treeCache[key] = G.geometry());
    }
    /* Boreal Scots pine (Pinus sylvestris, Svegs GK): slender slightly crooked
       trunk bare on its lower ~45% with a smooth charcoal-grey-to-terracotta
       bark transition, lower deadwood stubs, woody upper boughs, and tall
       irregular tiered needle bough sprays (never a round oak balloon). */
    function scotsBarkCol(u, k) {
        var fiss = 0.88 + 0.16 * Math.sin(k * 2.7 + u * 5.4);
        var m = Math.max(0, Math.min(1, (u - 0.24) / 0.30));
        m = m * m * (3 - 2 * m);
        return [
            (0.22 + (0.66 - 0.22) * m) * fiss,
            (0.18 + (0.34 - 0.18) * m) * fiss,
            (0.15 + (0.20 - 0.15) * m) * fiss
        ];
    }
    function buildScotsTrunk(G, rnd, lod, cast) {
        var L = lod === true ? 1 : (lod || 0);
        if (L >= 2) {
            barkTube(G, [[0, 0, 0], [0, 0.50, 0], [0, 0.92, 0]], [0.032, 0.020, 0.008], 4, scotsBarkCol);
            return;
        }
        var leanX = (rnd() - 0.5) * 0.036, leanZ = (rnd() - 0.5) * 0.036;
        var midX = leanX * 0.45 + (rnd() - 0.5) * 0.016, midZ = leanZ * 0.45 + (rnd() - 0.5) * 0.016;
        function stemAt(y) {
            var q = y * y;
            return [midX * y + (leanX - midX) * q, y, midZ * y + (leanZ - midZ) * q];
        }
        var ys = L === 1 ? [0, 0.35, 0.68, 0.95] : [0, 0.22, 0.44, 0.66, 0.84, 0.96];
        var rs = L === 1 ? [0.032, 0.022, 0.014, 0.005] : [0.032, 0.025, 0.020, 0.015, 0.010, 0.004];
        if (cast) { ys = [0, 0.45, 0.95]; rs = [0.036, 0.022, 0.006]; }
        barkTube(G, ys.map(stemAt), rs, cast ? 3 : L === 1 ? 5 : 6, scotsBarkCol);
        if (L >= 1) return;
        // Short weathered lower deadwood stubs (LOD 0 only); the crown
        // carries its own branches (scotsPineTree).
        var i, a, yb, b0, dx, dz, len, tip;
        var stubCol = function (u) { var s = 0.34 - 0.06 * u; return [s, s * 0.94, s * 0.85]; };
        for (i = 0; i < 2; i++) {
            yb = 0.37 + i * 0.07 + rnd() * 0.03;
            a = rnd() * 6.283; dx = Math.cos(a); dz = Math.sin(a);
            b0 = stemAt(yb); len = 0.04 + rnd() * 0.03;
            tip = [b0[0] + dx * len, yb - len * 0.18, b0[2] + dz * len];
            barkTube(G, [b0, tip], [0.0045, 0.0018], 3, stubCol);
        }
    }
    function scotsTrunkShape(variant, lod) {
        var L = lod === true ? 1 : (lod || 0);
        var key = 'scotstrunk' + variant + 'L' + L;
        if (_treeCache[key]) return _treeCache[key];
        var G = new TreeBuilder(), rnd = tseed(variant * 19 + 41);
        buildScotsTrunk(G, rnd, L);
        return (_treeCache[key] = G.geometry());
    }
    /* The crown (v1.413, rebuilt from the owner's Sveg photos). A mature
       Härjedalen Scots pine above its bare grey-to-terracotta stem is a tall,
       narrow, irregularly lobed column of rounded needle puffs with a soft
       domed top — not flat horizontal plates or pixelated fern fronds. Each
       lobe has a lumpy shaded 3D inner core (blocking trunk show-through and
       keeping distant LOD 1 / hero forests lush and speckle-free) shingled
       over with ragged chunky pine-needle cluster cards whose normals point
       smoothly out from the whole crown so sunlight models the entire tree as
       one cohesive boreal volume. */
    function scotsPineTree(seed, lod, crownOnly) {
        var L = lod === true ? 1 : (lod || 0);
        var G = new TreeBuilder(), rnd = tseed(seed + 53), i;
        var y0 = crownOnly ? 0.0 : 0.46, span = crownOnly ? 1.0 : 0.54;
        if (!crownOnly) buildScotsTrunk(G, tseed(seed + 41), L >= 1 ? 1 : 0);
        var RX = crownOnly ? 1.0 : 0.60;
        var PAD = ATLAS_CELL.pad, ROS = ATLAS_CELL.rosette;
        var lx = (rnd() - 0.5) * 0.05 * RX, lz = (rnd() - 0.5) * 0.05 * RX;
        var crown = [lx * 0.5, y0 + span * 0.50, lz * 0.5];
        var crownR = 0.52 * span;

        // One 3D needle-puff lobe: lumpy shaded inner core + golden-angle
        // shingled shaggy pine-cluster cards oriented smoothly around the crown.
        function pinePuff(c, rH, rV, cards) {
            var w = [], k, d, j;
            for (k = 0; k < 3; k++) w.push([(rnd() - 0.5) * 6, (rnd() - 0.5) * 6, (rnd() - 0.5) * 6, rnd() * 6.28]);
            function lump(dir) {
                var s = 0;
                for (var q = 0; q < 3; q++) s += Math.sin(dir[0] * w[q][0] + dir[1] * w[q][1] + dir[2] * w[q][2] + w[q][3]);
                return 1 + 0.18 * s / 3;
            }
            var dirs = icoDirs(0), base = G.count;
            var coreScale = L >= 1 ? 0.72 : 0.58;
            for (k = 0; k < dirs.length; k++) {
                d = dirs[k];
                var s = lump(d) * coreScale;
                var p = [c[0] + d[0] * rH * s, c[1] + d[1] * rV * s * (d[1] < 0 ? 0.78 : 1.0), c[2] + d[2] * rH * s];
                var qv = [p[0] - crown[0], p[1] - crown[1], p[2] - crown[2]], ql = Math.hypot(qv[0], qv[1], qv[2]) || 1;
                var topK = Math.max(0, Math.min(1, (p[1] - y0) / span));
                var f = (0.44 + 0.22 * (d[1] * 0.5 + 0.5)) * (0.76 + 0.24 * topK) * (0.76 + 0.24 * Math.min(1, ql / crownR));
                G.v(p, [d[0] * 0.45 + qv[0] / ql * 0.55, d[1] * 0.45 + qv[1] / ql * 0.55 + 0.12, d[2] * 0.45 + qv[2] / ql * 0.55],
                    [f * CORE, f * CORE, f * CORE], coreUv(PAD, k), 1);
            }
            for (k = 0; k < dirs.length; k += 3) G.i.push(base + k, base + k + 1, base + k + 2);

            var off = rnd() * 6.283;
            for (j = 0; j < cards; j++) {
                var yy = 1 - (j + 0.5) / cards * 1.66;
                var rr = Math.sqrt(Math.max(0, 1 - yy * yy));
                var th = off + j * 2.39996;
                d = [Math.cos(th) * rr + (rnd() - 0.5) * 0.30, yy + (rnd() - 0.5) * 0.24, Math.sin(th) * rr + (rnd() - 0.5) * 0.30];
                var dl = Math.hypot(d[0], d[1], d[2]) || 1;
                d = [d[0] / dl, d[1] / dl, d[2] / dl];
                var out = 0.68 + rnd() * 0.28;
                var p2 = [c[0] + d[0] * rH * out, c[1] + d[1] * rV * out, c[2] + d[2] * rH * out];
                var rv = [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5];
                var tg = [d[1] * rv[2] - d[2] * rv[1], d[2] * rv[0] - d[0] * rv[2], d[0] * rv[1] - d[1] * rv[0]];
                var tl = Math.hypot(tg[0], tg[1], tg[2]) || 1;
                tg = [tg[0] / tl, tg[1] / tl, tg[2] / tl];
                var sz = 0.78 + rnd() * 0.30;
                var U = [d[0] * 0.2 + tg[0] * 0.95, d[1] * 0.2 + tg[1] * 0.95, d[2] * 0.2 + tg[2] * 0.95];
                var ul = Math.hypot(U[0], U[1], U[2]) || 1;
                U = [U[0] / ul * rH * sz, U[1] / ul * rV * sz, U[2] / ul * rH * sz];
                var V = [U[1] * d[2] - U[2] * d[1], U[2] * d[0] - U[0] * d[2], U[0] * d[1] - U[1] * d[0]];
                var vl = Math.hypot(V[0], V[1], V[2]) || 1;
                V = [V[0] / vl * rH * sz, V[1] / vl * rV * sz, V[2] / vl * rH * sz];
                var tone = 0.93 + rnd() * 0.14;
                var cell = (j & 1) ? ROS : PAD;
                var fx = rnd() < 0.5, u0 = fx ? cell[2] : cell[0], u1 = fx ? cell[0] : cell[2];
                // Shaded corner by corner, as a leafy clump's (foliageClump): a pad of
                // needles is bright on top and dark under, so one pad stands off the next.
                var corner = function (a, b, u, v) {
                    var p = [p2[0] + U[0] * a + V[0] * b, p2[1] + U[1] * a + V[1] * b, p2[2] + U[2] * a + V[2] * b];
                    var q = [p[0] - crown[0], p[1] - crown[1], p[2] - crown[2]], ql = Math.hypot(q[0], q[1], q[2]) || 1;
                    var e = [(p[0] - c[0]) / rH, (p[1] - c[1]) / rV, (p[2] - c[2]) / rH], el = Math.hypot(e[0], e[1], e[2]) || 1;
                    var topK = Math.max(0, Math.min(1, (p[1] - y0) / span));
                    var lit = (0.72 + 0.26 * topK) * (0.8 + 0.34 * e[1] / el) * (0.72 + 0.32 * Math.min(1, ql / crownR)) * tone;
                    return G.v(p, [e[0] / el * 0.5 + q[0] / ql * 0.5, e[1] / el * 0.6 + q[1] / ql * 0.4 + 0.16, e[2] / el * 0.5 + q[2] / ql * 0.5],
                        [lit, lit, lit], [u, v], 1);
                };
                var i0 = corner(-1, -1, u0, cell[1]), i1 = corner(-1, 1, u1, cell[1]), i2 = corner(1, 1, u1, cell[3]), i3 = corner(1, -1, u0, cell[3]);
                G.quad(i0, i1, i2, i3);
            }
        }

        if (L >= 1) {
            // LOD 1 (~124 tris): 4 overlapping 3D puffs matching LOD 0's exact
            // tall narrow Scots pine silhouette & brightness for seamless cross-fade.
            var aBase = rnd() * 6.283;
            var tiers = [
                { t: 0.19, out: 0.10, rH: 0.29, rV: 0.125, cards: 6 },
                { t: 0.44, out: 0.09, rH: 0.28, rV: 0.14, cards: 6 },
                { t: 0.68, out: 0.07, rH: 0.24, rV: 0.13, cards: 6 },
                { t: 0.89, out: 0.02, rH: 0.17, rV: 0.11, cards: 5 }
            ];
            for (i = 0; i < tiers.length; i++) {
                var tr = tiers[i], ang = aBase + i * 2.39996;
                pinePuff([
                    lx * tr.t + Math.cos(ang) * tr.out * RX,
                    y0 + span * tr.t,
                    lz * tr.t + Math.sin(ang) * tr.out * RX
                ], tr.rH * RX, tr.rV * span, tr.cards);
            }
            return G.geometry();
        }

        // LOD 0 (~340 tris): irregular spreading lower bough puffs on short bark
        // limbs + staggered mid-crown column lobes + narrower rounded dome apex.
        var limbCol = function (u) { var m = 0.5 - 0.22 * u; return [m, m * 0.5, m * 0.28]; };
        var a0 = rnd() * 6.283;
        // 3 spreading lower boughs with visible warm-bark limbs & airy gaps.
        for (i = 0; i < 3; i++) {
            var tl = 0.12 + i * 0.11 + (rnd() - 0.5) * 0.04;
            var al = a0 + i * 2.18 + (rnd() - 0.5) * 0.5;
            var dx = Math.cos(al), dz = Math.sin(al);
            var outL = (0.18 + rnd() * 0.08) * RX;
            var cy = y0 + span * tl, sx = lx * tl, sz = lz * tl;
            var tip = [sx + dx * outL, cy + span * (0.04 + rnd() * 0.04), sz + dz * outL];
            barkTube(G, [[sx, cy - 0.02 * span, sz], [sx + dx * outL * 0.55, cy + 0.01 * span, sz + dz * outL * 0.55], tip],
                [0.010 * RX, 0.006 * RX, 0.002 * RX], 3, limbCol);
            pinePuff(tip, (0.2 + rnd() * 0.05) * RX, (0.085 + rnd() * 0.02) * span, 9);
        }
        // Central lower-mid body puff so the stem never cuts cleanly through.
        pinePuff([lx * 0.36, y0 + span * 0.35, lz * 0.36], 0.17 * RX, 0.15 * span, 7);
        // 3 staggered mid-to-upper column puffs tapering naturally up the crown.
        for (i = 0; i < 3; i++) {
            var tm = 0.46 + i * 0.15 + (rnd() - 0.5) * 0.04;
            var am = a0 + 1.05 + i * 2.25 + (rnd() - 0.5) * 0.48;
            var outM = (0.13 - i * 0.025 + rnd() * 0.05) * RX;
            var px = lx * tm + Math.cos(am) * outM, pz = lz * tm + Math.sin(am) * outM;
            pinePuff([px, y0 + span * tm, pz], (0.2 - i * 0.026 + rnd() * 0.04) * RX, (0.1 + rnd() * 0.025) * span, 9);
        }
        // Rounded dome crown cap: asymmetric shoulder puff + narrower apex tuft.
        var at = a0 + 2.4 + rnd() * 0.8;
        pinePuff([lx * 0.84 + Math.cos(at) * 0.055 * RX, y0 + span * 0.83, lz * 0.84 + Math.sin(at) * 0.055 * RX],
            0.155 * RX, 0.09 * span, 8);
        pinePuff([lx, y0 + span * 0.93, lz], 0.125 * RX, 0.115 * span, 8);
        return G.geometry();
    }
    /* Silver birch (Betula pendula, Svegs GK): slender papery-white trunk
       with dark fissured charcoal base and lenticel bands, graceful upright
       forked limbs, and a tall weeping teardrop crown of airy fine leaves. */
    function birchBarkCol(u, k) {
        // Black and rough at the foot; its marks are the shader's (BARK_SKIN).
        if (u < 0.1) {
            var d = 0.075 + 0.02 * Math.sin(k * 3.1);
            return [d, d * 0.94, d * 0.86];
        }
        var v = 0.66 + 0.05 * Math.sin(k * 2.3);
        return [v, v * 0.97, v * 0.9];
    }
    function birchTrunkShape(variant, lo) {
        var key = 'birchtrunk' + variant + (lo ? 'l' : 'h');
        if (_treeCache[key]) return _treeCache[key];
        var G = new TreeBuilder();
        buildBirchTrunk(G, tseed(variant * 17 + 67), lo, false, variant);
        return (_treeCache[key] = G.geometry());
    }
    function buildBirchTrunk(G, rnd, lo, cast, variant) {
        var leanX = (rnd() - 0.5) * 0.05, leanZ = (rnd() - 0.5) * 0.05;
        function stemAt(y) { return [leanX * y * (0.6 + 0.4 * y), y, leanZ * y * (0.6 + 0.4 * y)]; }
        var ys = [0, 0.12, 0.24, 0.40, 0.56, 0.72, 0.86];
        var rs = [0.042, 0.035, 0.030, 0.024, 0.017, 0.010, 0.004];
        if (cast) { ys = [0, 0.12, 0.45, 0.86]; rs = [0.047, 0.040, 0.025, 0.005]; }
        barkTube(G, ys.map(stemAt), rs, cast ? 3 : lo ? 5 : 7, birchBarkCol);
        var nf = lo ? 2 : 4, i;
        if (DW.rich() && !lo && !cast) {
            // The limbs the crown hangs from, in the stem's own narrower scale: thin and
            // dark. White and thick as the stem, they stuck out of the leaves like pipes.
            birchLimbs(variant).forEach(function (L) {
                var at = L.pts.map(function (p) { return [p[0] * 2 + leanX * p[1] * 0.8, p[1], p[2] * 2 + leanZ * p[1] * 0.8]; });
                barkTube(G, at, [L.r * 1.1, L.r * 0.75, L.r * 0.45, L.r * 0.12], 3, function () { return [0.115, 0.095, 0.08]; });
            });
            nf = 0;
        }
        for (i = 0; i < nf; i++) {
            var yb = 0.36 + i * 0.09 + rnd() * 0.04, a = i * 2.39996 + rnd() * 0.6;
            var b0 = stemAt(yb), out = 0.12 + rnd() * 0.06;
            var mid = [b0[0] + Math.cos(a) * out * 0.55, yb + 0.16, b0[2] + Math.sin(a) * out * 0.55];
            var tip = [b0[0] + Math.cos(a) * out, Math.min(0.90, yb + 0.28 + rnd() * 0.08), b0[2] + Math.sin(a) * out];
            if (cast) barkTube(G, [b0, mid, tip], [0.013, 0.008, 0.003], 3, birchBarkCol);
            else barkTube(G, [b0, mid, tip], [0.012, 0.007, 0.003], 4, birchBarkCol);
        }
    }
    /* A silver birch's limbs climb steeply and lean out at the tip, longest a third
       of the way up. Stem and crown are two meshes, so both are made from these. */
    var LIMBS = 19;
    function birchLimbs(variant) {
        var rnd = tseed((variant || 0) * 31 + 5), out = [], i;
        for (i = 0; i < LIMBS; i++) {
            var t = i / (LIMBS - 1), y = 0.33 + 0.55 * t + (rnd() - 0.5) * 0.03, a = i * 2.39996 + (rnd() - 0.5) * 0.7;
            var len = (0.03 + 0.28 * Math.sin(Math.PI * Math.min(1, 0.30 + t * 0.71))) * (0.72 + rnd() * 0.5);
            var up = 0.10 + 0.05 * rnd(), c = Math.cos(a), n = Math.sin(a);
            out.push({ r: 0.012 * (1 - 0.6 * t), len: len, a: a, t: t, pts: [
                [0, y, 0], [c * len * 0.3, y + up * 0.55, n * len * 0.3], [c * len * 0.66, y + up * 0.9, n * len * 0.66], [c * len, y + up * 0.85, n * len]] });
        }
        return out;
    }
    /* The crown is what hangs from them: tassels of twigs, longest at the tips of
       the low limbs, with air between. Clumps on cores made a clipped hedge of
       it, solid to the ground (the approach at Båstad 9). */
    function birchCrown(G, rnd, variant, lo) {
        var cell = lo ? ATLAS_CELL.mass : ATLAS_CELL.leaf, mid = [0, 0.56, 0];
        function card(p, th, hw, hh, tone) {
            var ux = Math.cos(th) * hw, uz = Math.sin(th) * hw, tip = (rnd() - 0.5) * hw * 0.7, fx = rnd() < 0.5;
            var u0 = fx ? cell[2] : cell[0], u1 = fx ? cell[0] : cell[2];
            function v(a, b, u, w) {
                var q = [p[0] + ux * a + (b < 0 ? tip : 0), p[1] + hh * b + a * tip * 0.5, p[2] + uz * a], d = [q[0], (q[1] - mid[1]) * 0.55, q[2]];
                var l = Math.hypot(d[0], d[1], d[2]) || 1, e = Math.min(1, l / 0.24), f = tone * (0.24 + 0.56 * e * e) * (0.92 + 0.45 * (q[1] - mid[1]) + 0.12 * b);
                return G.v(q, [d[0] / l, d[1] / l + 0.35, d[2] / l], [f, f, f], [u, w], 1);
            }
            G.quad(v(-1, -1, u0, cell[1]), v(1, -1, u1, cell[1]), v(1, 1, u1, cell[3]), v(-1, 1, u0, cell[3]));
        }
        birchLimbs(variant).forEach(function (L, i) {
            var n = lo ? 5 : 4, j, k, own = 0.9 + rnd() * 0.18;       // each limb its own tone, so one stands out from the next
            for (j = 0; j < n; j++) {
                var f = 0.34 + 0.72 * (j + rnd() * 0.5) / n, A = L.pts[0], B = L.pts[3], side = (rnd() - 0.5) * 0.11;
                var x = B[0] * f - Math.sin(L.a) * side, z = B[2] * f + Math.cos(L.a) * side, y = A[1] + (B[1] - A[1]) * Math.min(1, f * 1.25);
                var m = lo ? 1 : 2 + (rnd() < 0.25 + 0.9 * f * (1 - L.t) ? 1 : 0) + (j === n - 1 && L.t > 0.15 && L.t < 0.55 ? 1 : 0), hw = (lo ? 0.088 : 0.066) * (1 - 0.3 * L.t);
                for (k = 0; k < m; k++) {
                    // Strewn a little: straight under each other they hang like sausages from thirty metres.
                    // Each still touches the one above, and none comes near the ground: a loose one floats.
                    x += (rnd() - 0.5) * 0.045; z += (rnd() - 0.5) * 0.045;
                    var low = y + 0.02 - k * hw * 0.95 - 0.035 * rnd();
                    if (low < 0.27) break;
                    card([x, low, z], rnd() * 6.28,
                        hw * (1.05 - 0.2 * k) * (0.8 + 0.4 * rnd()), hw * (1 - 0.1 * k), own * (0.92 + rnd() * 0.16));
                }
            }
        });
        for (var q = 0; q < (lo ? 3 : 7); q++) card([(rnd() - 0.5) * 0.05, 0.86 + 0.018 * q, (rnd() - 0.5) * 0.05], rnd() * 6.28, lo ? 0.07 : 0.05, lo ? 0.08 : 0.055, 1);
    }
    function birchTree(seed, lo, crownOnly) {
        var G = new TreeBuilder(), rnd = tseed(seed + 71), i;
        if (DW.rich()) {
            birchCrown(G, rnd, (seed - 7) / 9, lo);
            var gr = G.geometry();
            if (crownOnly) { gr.translate(0, -0.58, 0); gr.scale(1.38, 1.85, 1.38); }
            return gr;
        }
        // Tall weeping teardrop crown: central tall oval + 4–5 airy drooping sub-clusters.
        var crown = [0, 0.60, 0], crownR = 0.46;
        if (lo) {
            foliageClump(G, rnd, [0, 0.78, 0], 0.20, 11, crown, crownR, ATLAS_CELL.leaf, 0);
            foliageClump(G, rnd, [0, 0.56, 0], 0.24, 12, crown, crownR, ATLAS_CELL.leaf, 0);
            for (i = 0; i < 3; i++) {
                var la = i * 2.094 + rnd() * 0.45, lr = 0.14 + rnd() * 0.04;
                foliageClump(G, rnd, [Math.cos(la) * lr, 0.44 + (i % 2) * 0.10, Math.sin(la) * lr],
                    0.16, 6, crown, crownR, ATLAS_CELL.leaf, 0);
            }
        } else {
            foliageClump(G, rnd, [0, 0.82, 0], 0.17, 16, crown, crownR, ATLAS_CELL.leaf, 0, DW.rich() ? 2.6 : 1);
            foliageClump(G, rnd, [0, 0.62, 0], 0.23, 22, crown, crownR, ATLAS_CELL.leaf, 0, DW.rich() ? 2.6 : 1);
            for (i = 0; i < 4; i++) {
                var a = i * 1.57 + rnd() * 0.55, r = 0.13 + rnd() * 0.05;
                foliageClump(G, rnd, [Math.cos(a) * r, 0.44 + (i % 2) * 0.14 + rnd() * 0.05, Math.sin(a) * r],
                    0.15 + rnd() * 0.04, 14, crown, crownR, ATLAS_CELL.leaf, 0, DW.rich() ? 2.6 : 1);
            }
        }
        var g = G.geometry();
        if (crownOnly) { g.translate(0, -0.58, 0); g.scale(1.38, 1.85, 1.38); }
        return g;
    }
    var _treeCache = {};
    /* Bark, worked out in the shader: furrows down the stem that wander, split
       and join, broken across into plates. By the angle round the stem and the
       height up it, so it needs no picture, no texture coordinates and no draw
       of its own. A pine's is broad plates low down and smooth above, where the
       colour turns; a birch's only its rough black foot. It goes where a furrow
       is thinner than a pixel, so a far wood does not glitter. */
    var BARKS = { oak: { n: 22, y: 9, deep: 0.62 }, pine: { n: 11, y: 7.5, deep: 0.5 }, birch: { n: 9, y: 9, deep: 0.45 } };
    /* What lies on the bark (barkify): a birch's black scars and thin dashes on
       the white, a pine's flakes of orange over its grey plates, a broadleaf's
       weathering. Each goes where it is thinner than a pixel (`bkFar`). */
    var BARK_SKIN = {
        birch: [
            // The black foot climbs the white in cracked tongues, and ends in chips.
            'float bkL = clamp((vColor.r - 0.075) / 0.56, 0.0, 1.0);',
            'float bkQ = bkNo(vec2(bkU * 7.0, bkV * 6.0), 7.0) * 0.6 + bkNo(vec2(bkU * 19.0, bkV * 26.0), 19.0) * 0.4;',
            'float bkW = smoothstep(-0.08, 0.08, bkL - 0.42 - 1.7 * (bkQ - 0.42)) * step(0.001, bkL);',
            'diffuseColor.rgb = mix(vec3(0.05, 0.046, 0.042), diffuseColor.rgb * 0.64 / max(vColor.r, 0.05), bkW);',
            'float bkM = bkNo(vec2(bkU * 5.0, bkV * 5.0), 5.0);',
            'diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.74, 0.71, 0.66), vec3(1.0, 0.99, 0.97), bkM), bkW);',
            /* A scar where a branch was: a rough crack across the stem, thin and
               drooping at the ends, and brown-grey inside. Tall, black and one
               above the other they were windows in a white pipe (the owner:
               "the birch tree look hollow?"). */
            'vec2 bkC2 = vec2(bkU * 3.0, bkV * 8.0); bkC2.x += 3.0 * bkH(vec2(5.0, floor(bkC2.y)));',
            'vec2 bkI2 = vec2(mod(floor(bkC2.x), 3.0), floor(bkC2.y)), bkF2 = fract(bkC2) - 0.5;',
            'float bkR2 = bkH(bkI2 + 7.0);',
            'bkF2.y += abs(bkF2.x) * 0.34 - 0.07 + 0.3 * (bkR2 - 0.5) + 0.2 * (bkNo(vec2(bkU * 22.0, bkV * 46.0), 22.0) - 0.5);',
            'bkF2.x += 0.22 * (bkNo(vec2(bkU * 9.0, bkV * 70.0), 9.0) - 0.5);',
            'float bkS = 1.0 - smoothstep(0.4, 1.0, length(bkF2 / vec2(0.26 + 0.24 * bkR2, 0.07 + 0.09 * fract(bkR2 * 7.0))));',
            'bkS *= step(0.2, bkR2) * (1.0 - smoothstep(0.07, 0.2, bkFar));',
            // Some way off the marks run together into dark bands.
            'float bkBd = smoothstep(0.56, 0.7, bkNo(vec2(bkU * 2.0, bkV * 3.1), 2.0)) * smoothstep(0.02, 0.07, bkFar) * (1.0 - smoothstep(0.12, 0.3, fwidth(bkV)));',
            // The dashes round the stem.
            'vec2 bkC3 = vec2(bkU * 6.0, bkV * 34.0); bkC3.x += bkH(vec2(3.0, floor(bkC3.y)));',
            'vec2 bkF3 = fract(bkC3) - 0.5; float bkR3 = bkH(vec2(mod(floor(bkC3.x), 6.0), floor(bkC3.y)));',
            'float bkD = step(0.5, bkR3) * (1.0 - smoothstep(0.35, 1.0, length(bkF3 / vec2(0.2 + 0.28 * bkR3, 0.19))));',
            'bkD *= 1.0 - smoothstep(0.006, 0.018, bkFar);',
            'diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.05, 0.043, 0.037), vec3(0.17, 0.145, 0.12), bkNo(vec2(bkU * 40.0, bkV * 90.0), 40.0)), bkW * max(max(bkS * 0.9, bkD * 0.62), bkBd * 0.5));'
        ],
        pine: [
            'float bkO = smoothstep(0.30, 0.50, vColor.r);',
            'float bkM = bkNo(vec2(bkU * 7.0, bkV * 9.0), 7.0) * 0.6 + bkNo(vec2(bkU * 17.0, bkV * 26.0), 17.0) * 0.4;',
            'float bkK = 1.0 - smoothstep(0.012, 0.05, bkFar);',
            // Above, thin orange skin peeling in flakes; below, grey over rust in the cracks.
            'diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.5, 0.36, 0.3), vec3(1.3, 1.2, 1.05), smoothstep(0.36, 0.56, bkM)), bkO * bkK);',
            'diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.95, 0.68, 0.54), vec3(1.0, 1.06, 1.12), smoothstep(0.38, 0.58, bkM)), (1.0 - bkO) * bkK);'
        ],
        oak: [
            'float bkM = bkNo(vec2(bkU * 6.0, bkV * 6.0), 6.0) * 0.6 + bkNo(vec2(bkU * 23.0, bkV * 30.0), 23.0) * 0.4;',
            'diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.6, 0.56, 0.52), vec3(1.0, 1.05, 1.04), smoothstep(0.34, 0.64, bkM)), 1.0 - smoothstep(0.02, 0.07, bkFar));'
        ]
    };
    /* `leafy`: a tree drawn whole in one material (leafify), where only the wood
       of it is bark (`aLeaf`): the fringe and the woods of a made-up course,
       whose trunks were one smooth brown and looked turned out of plastic. */
    function barkify(m, kind, leafy) {
        var B = BARKS[kind], prev = m.onBeforeCompile;
        m.extensions = { derivatives: true };
        m.alphaToCoverage = true;     // for peek
        m.onBeforeCompile = function (sh) {
            if (prev) prev(sh);
            if (!leafy) peek(sh);
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nvarying vec4 vBark;' + (leafy ? '\nvarying float vBkLeaf;' : ''))
                .replace('#include <begin_vertex>', ['#include <begin_vertex>', leafy ? 'vBkLeaf = aLeaf;' : '',
                    'vBark = vec4(normal, position.y);',
                    '#ifdef USE_INSTANCING',
                    'vBark.w *= length(instanceMatrix[1].xyz);',
                    // No two stems marked alike.
                    'vBark.w += floor(fract(dot(instanceMatrix[3].xz, vec2(0.371, 0.713))) * 23.0);',
                    '#endif'].join('\n'));
            sh.fragmentShader = sh.fragmentShader
                .replace('#include <common>', ['#include <common>\nvarying vec4 vBark;', leafy ? 'varying float vBkLeaf;' : '',
                    'float bkH(vec2 p) { p = fract(p * vec2(0.1031, 0.1137)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.0); }',
                    // Noise that closes on itself `n` cells round the stem.
                    'float bkNo(vec2 p, float n) {',
                    '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
                    '  float x0 = mod(i.x, n), x1 = mod(i.x + 1.0, n);',
                    '  return mix(mix(bkH(vec2(x0, i.y)), bkH(vec2(x1, i.y)), f.x), mix(bkH(vec2(x0, i.y + 1.0)), bkH(vec2(x1, i.y + 1.0)), f.x), f.y);',
                    '}'].join('\n'))
                .replace('#include <color_fragment>', ['#include <color_fragment>', leafy ? 'if (vBkLeaf < 0.5) {' : '',
                    'float bkN = ' + B.n.toFixed(1) + ';',
                    'float bkPx = max(length(fwidth(vBark.xz)) * bkN * 0.16, fwidth(vBark.w) * ' + (B.y * 0.8).toFixed(2) + ');',
                    'float bkIn = ' + B.deep.toFixed(2) + ' * (1.0 - smoothstep(0.22, 0.7, bkPx));',
                    kind === 'oak' ? '' : 'bkIn *= ' + (kind === 'pine' ? '1.0 - 0.8 * smoothstep(0.34, 0.52, vColor.r)' : '1.0 - smoothstep(0.12, 0.36, vColor.r)') + ';',
                    'if (bkIn > 0.01) {',
                    '  float bkA = atan(vBark.x, vBark.z), bkY = vBark.w * ' + B.y.toFixed(2) + ';',
                    '  float bkT = bkA * bkN * 0.15915494 + 0.30 * sin(bkY * 0.7 + bkA * 2.0) + 0.24 * sin(bkY * 1.9 - bkA * 5.0) + 0.12 * sin(bkY * 5.3 + bkA * 8.0) + 1.1 * (bkNo(vec2((bkA * 0.15915494 + 0.5) * 24.0, vBark.w * 22.0), 24.0) - 0.5);',
                    '  float bkE = bkNo(vec2((bkA * 0.15915494 + 0.5) * 12.0, vBark.w * 9.0) + 40.0, 12.0);',
                    '  float bkR = abs(fract(bkT) - 0.5) * 2.0;',
                    '  float bkI = mod(floor(bkT), bkN);',
                    '  float bkC = abs(fract(bkY * 0.8 + fract(bkI * 0.618) + 0.12 * sin(bkA * 9.0)) - 0.5) * 2.0;',
                    '  float bkG = (1.0 - smoothstep(0.2, 0.92, bkR + 0.5 * (bkNo(vec2((bkA * 0.15915494 + 0.5) * 64.0, vBark.w * 16.0), 64.0) - 0.5))) * mix(1.0, 1.0 - smoothstep(0.80, 0.98, bkC), 0.6);',
                    '  diffuseColor.rgb *= mix(1.0, 0.36 + 1.05 * bkG + 0.12 * sin(bkI * 2.4), bkIn * (0.45 + 1.1 * bkE));',
                    '}',
                    'float bkU = (atan(vBark.x, vBark.z) * 0.15915494 + 0.5), bkV = vBark.w;',
                    'float bkFar = max(length(fwidth(vBark.xz)) * 0.16, fwidth(bkV));'
                ].concat(BARK_SKIN[kind], kind === 'birch' ? [] : [
                    // Up close, splinters and grit: without them the furrows look poured.
                    'float bkFi = 1.0 - smoothstep(0.004, 0.012, bkFar);',
                    'if (bkFi > 0.01) diffuseColor.rgb *= 1.0 + bkFi * (0.75 * (bkNo(vec2(bkU * 90.0, bkV * 26.0), 90.0) - 0.5) + 0.5 * (bkNo(vec2(bkU * 160.0, bkV * 150.0), 160.0) - 0.5));'
                ], leafy ? ['}'] : []).join('\n'));
        };
        var key = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
        m.customProgramCacheKey = function () { return key + '|bark7-' + kind + (leafy ? '-leafy' : ''); };
        return m;
    }
    /* A broadleaf's stem, one unit tall and one unit thick at the foot, which
       is what the ball meets (physics.isTrunk). It draws in fast over the root
       flare, as a stem does, and forks into the crown. A conifer's is straight
       and thins evenly. */
    var STEM = { broad: [[0, 1], [0.05, 0.8], [0.16, 0.66], [0.42, 0.56], [0.72, 0.38], [1, 0.2]], straight: [[0, 1], [1, 0.6]],
        // …and on a made-up course, where it stands bare to a crown that starts high.
        post: [[0, 1], [0.05, 0.86], [0.16, 0.76], [0.6, 0.62], [1, 0.36]] };
    function stemShape(kind, variant, lo, fork, reach) {
        var key = 'stem' + kind + variant + (lo ? 'l' : 'h' + fork + ',' + reach);
        if (_treeCache[key]) return _treeCache[key];
        var G = new TreeBuilder(), rnd = tseed(variant * 23 + 9), P0 = STEM[kind], i;
        function col(u) { var c = 0.86 + 0.2 * u; return [c, c, c]; }
        barkTube(G, P0.map(function (q) { return [0, q[0], 0]; }), P0.map(function (q) { return q[1]; }), 7, col);
        /* Cut level at both ends: a stem is some thirty times taller than it is
           thick, and a cut square to the limb is drawn out into a blade. */
        function limb(p, q, r0, r1) {
            var b = G.count, k, c = col(0.6);
            for (k = 0; k < 10; k++) {
                var an = k % 5 / 5 * 6.2832, ca = Math.cos(an), sa = Math.sin(an), e = k < 5 ? p : q, w = k < 5 ? r0 : r1;
                G.v([e[0] + ca * w, e[1], e[2] + sa * w], [ca, 0, sa], c, SOLID, 0);
            }
            for (k = 0; k < 5; k++) G.quad(b + k, b + 5 + k, b + 5 + (k + 1) % 5, b + (k + 1) % 5);
        }
        // The limbs, up into the crown from `fork`, `reach` stems out: `lo` is a stem alone.
        for (i = 0; kind === 'broad' && !lo && i < 3; i++) {
            var a = i * 2.1 + rnd() * 0.9, y = fork + i * 0.04, out = reach * (0.7 + rnd() * 0.3);
            limb([0, y, 0], [Math.cos(a) * out, y + (1 - fork) * (0.4 + rnd() * 0.12), Math.sin(a) * out], 0.4, 0.14);
        }
        return (_treeCache[key] = G.geometry());
    }
    function treeShape(kind, variant, lo, crownOnly) {
        var lodTag = typeof lo === 'number' ? 'L' + lo : (lo ? 'l' : 'h');
        var key = kind + variant + lodTag + (crownOnly ? 'c' : '') + (DW.rich() ? '' : 'p');
        if (_treeCache[key]) return _treeCache[key];
        var g = kind === 'scots' ? scotsPineTree(variant * 11 + 5, lo, crownOnly)
            : kind === 'birch' ? birchTree(variant * 9 + 7, lo, crownOnly)
            : kind === 'conifer' ? coniferTree(variant * 7 + 3, lo, crownOnly)
            : broadleafTree(variant * 5 + 1, lo, crownOnly);
        // Shared across holes: disposeGroup's dispose only frees the GPU copy,
        // which three uploads again the next time a hole draws it.
        return (_treeCache[key] = g);
    }
    /* The material for leaf cards: cut out by the atlas, both faces drawn,
       and — instanced — the instance colour tinting the foliage only
       (`aLeaf`), so the bark stays bark. Adds cheap vertex-level sun-side
       translucency so backlit crowns glow warmly rather than going flat dark. */
    var LEAF_U = DW.LEAF_U = {
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunCol: { value: new THREE.Color(0xfff2d6) },
        fine: { value: null }, leaves: { value: null }, fineK: { value: 0 }, cut: { value: 0.1 }, calm: { value: 0 }      // needles close to, on the detailed look
    };
    /* A tree in front of the camera is see-through on a real course while a
       shot is set up (the owner: "Camera being stuck in a tree", then "show
       some transparent variant of the tree"): bark and leaves inside a cone
       from the eye to the ball are drawn faintly. `ball` is where the cone
       ends, in the camera's own space. `r` is how wide it is there, how wide
       at the eye, how far from the eye nothing is drawn at all (0: no cut),
       and how solid the cone's trees are. render.js → peekTrees sets them.
       Faint is a share of the pixel's four samples (alpha to coverage), so a
       crown forty leaves deep is as faint as one leaf and nothing is sorted;
       without WebGL2 there are no samples, and it is a dither. A `blended`
       material takes it as opacity. The tree's shade is another material. */
    var PEEK_U = DW.PEEK_U = { ball: { value: new THREE.Vector3(0, 0, -1) }, r: { value: new THREE.Vector4(0, 0, 0, 1) } };
    PEEK_U.stop = { value: new THREE.Vector4() };
    DW.peek = peek;
    function peek(sh, blended) {
        sh.uniforms.uPeek = PEEK_U.ball;
        sh.uniforms.uPeekStop = PEEK_U.stop;
        sh.uniforms.uPeekR = PEEK_U.r;
        sh.vertexShader = sh.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vPeek;')
            .replace('#include <fog_vertex>', '#include <fog_vertex>\nvPeek = mvPosition.xyz;');
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform vec3 uPeek;\nuniform vec4 uPeekStop;\nuniform vec4 uPeekR;\nvarying vec3 vPeek;')
            .replace('#include <clipping_planes_fragment>', ['#include <clipping_planes_fragment>',
                'float pkA = 1.0;',
                'if (uPeekR.z > 0.0 && dot(vPeek, uPeekStop.xyz) < uPeekStop.w && vPeek.z > uPeek.z * 0.96 - uPeekR.y * 0.3) {',
                '  float pkI = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) - 0.5;',
                '  float pkT = clamp(dot(vPeek, uPeek) / dot(uPeek, uPeek), 0.0, 1.0);',
                '  float pkD = length(vPeek - uPeek * pkT) / mix(uPeekR.y, uPeekR.x, pkT);',
                '  pkA = mix(uPeekR.w, 1.0, smoothstep(0.7, 1.0, pkD)) * smoothstep(uPeekR.z * 0.92, uPeekR.z, length(vPeek));',
                // Between two of the four steps, the grain of both.
                '  if (pkA < 0.99 && abs(pkA - uPeekR.w) > 0.01) pkA += pkI * 0.22;',
                '  if (pkA < 0.1) discard;',
                blended ? '' : '#if __VERSION__ < 300\n  if (pkA < pkI + 0.5) discard;\n#endif',
                '}'].join('\n'))
            .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a ' + (blended ? '*= pkA;' : '= pkA;'));
    }
    /* An edge covers the share of the pixel's samples the leaf really does, on a
       ramp a pixel wide, as the turf's does (shaders.js, TURF_A2C): a pixel
       wholly leaf or wholly sky made every crown glitter as the camera moved.
       `uCut` is a half while the pond's picture is baked: no samples there. */
    var LEAF_GO = 'if (lfCov < uCut) discard;';
    var LEAF_CUT = [
        'float lfCov = 1.0;',
        '#if __VERSION__ >= 300',
        'lfCov = clamp((diffuseColor.a - ALPHATEST) / max(fwidth(diffuseColor.a), 0.12) + 0.5, 0.0, 1.0);',
        LEAF_GO,
        '#else',
        'if (diffuseColor.a < ALPHATEST) discard;',
        '#endif'
    ].join('\n');
    function leafify(m) {
        m.map = leafAtlas();
        m.alphaTest = 0.42;
        m.alphaToCoverage = true;     // for peek
        m.extensions = { derivatives: true };
        m.side = THREE.DoubleSide;
        m.vertexColors = true;
        var prev = m.onBeforeCompile;
        m.onBeforeCompile = function (sh) {
            if (prev) prev(sh);
            peek(sh);
            sh.uniforms.uLeafSunDir = LEAF_U.sunDir;
            sh.uniforms.uLeafSunCol = LEAF_U.sunCol;
            sh.uniforms.uNeedles = LEAF_U.fine;
            sh.uniforms.soilMap = LEAF_U.leaves;
            sh.uniforms.uFine = LEAF_U.fineK;
            sh.uniforms.uCut = LEAF_U.cut;
            sh.uniforms.uCalm = LEAF_U.calm;
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nattribute float aLeaf;\nuniform vec3 uLeafSunDir;\nuniform vec3 uLeafSunCol;\nvarying vec4 vLfW;')
                .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n\tvColor.xyz = color.xyz * mix(vec3(1.0), instanceColor.xyz, aLeaf);\n#endif')
                .replace('#include <lights_lambert_vertex>', [
                    '#include <lights_lambert_vertex>',
                    'vec4 lWp = vec4(transformed, 1.0);',
                    '#ifdef USE_INSTANCING',
                    'lWp = instanceMatrix * lWp;',
                    '#endif',
                    'lWp = modelMatrix * lWp;',
                    'vLfW = vec4(lWp.xyz, 1.0 - abs(normalize(transformedNormal).z));',
                    // From the eye to the leaf, against the way to the sun. r128 gives a Lambert no cameraPosition.
                    'float lDot = clamp(dot(normalize(lWp.xyz + viewMatrix[3].xyz * mat3(viewMatrix)), uLeafSunDir), 0.0, 1.0), lBack = lDot * lDot * lDot;',
                    'vec3 lTrans = uLeafSunCol * ((0.06 + 0.34 * lBack) * aLeaf);',
                    'vLightFront += lTrans;',
                    /* With the sun behind it a crown is not black: light comes
                       through leaf after leaf, yellow green, most round the rim,
                       where they are few. It goes with the sky's light, for the crown's own
                       shadow is what it has come through. */
                    'vec3 lGlow = uLeafSunCol * vec3(1.20, 1.15, 0.46) * (smoothstep(0.15, 0.9, lDot) * (1.0 - 0.75 * abs(normalize(transformedNormal).z)) * aLeaf);',
                    'vIndirectFront += lGlow;',
                    '#ifdef DOUBLE_SIDED',
                    'vLightBack += lTrans;',
                    'vIndirectBack += lGlow;',
                    // A card seen from behind is still leaves in the same light: turned
                    // over, its normal points into the crown, and it was a dark blade.
                    'vLightBack = mix(vLightBack, vLightFront, 0.85 * aLeaf);',
                    '#endif'
                ].join('\n'));
            /* Leaf by leaf: each is lit by the way it faces, so a crown glitters
               and dims as leaves do and is no longer one sheet of paint. A card
               seen edge on is let go, which was a blade in the crown. From afar
               the leaves run together: what the smaller copies of the picture
               lose of their edge is given back, or the crown thins out. */
            sh.fragmentShader = sh.fragmentShader
                .replace('#include <common>', '#include <common>\nuniform vec3 uLeafSunDir;\nuniform sampler2D uNeedles;\nuniform sampler2D soilMap;\nuniform float uFine;\nuniform float uCut;\nuniform float uCalm;\nvarying vec4 vLfW;')
                .replace('#include <alphatest_fragment>', LEAF_CUT)
                .replace('#include <map_fragment>', [
                    'vec4 lfT = texture2D(map, vUv);',
                    'vec2 lfN = (lfT.gb - 0.502) * 2.0;',
                    'vec2 lfPx = max(abs(dFdx(vUv)), abs(dFdy(vUv))) * vec2(1024.0, 512.0);',
                    'float lfMip = max(0.0, log2(max(max(lfPx.x, lfPx.y), 1.0)));',
                    'bool lfWhole = vUv.y < 0.5 && vUv.x > 0.5 && vUv.x < 0.75;',      // the painted tree behind the boughs
                    /* The two sizes of twig or leaf that a distance lies between:
                       the even one and the odd. Each changes only where the
                       other is all that shows, so nothing jumps there. */
                    'float lfEv = 2.0 * floor(0.5 * lfMip + 0.5), lfOd = 2.0 * floor(0.5 * lfMip) + 1.0, lfOdd = 1.0 - abs(mod(lfMip, 2.0) - 1.0);',
                    // The small copies of the picture run into the next one in the atlas: specks in the sky round a treetop.
                    'vec2 lfC = fract(vUv * vec2(4.0, 2.0));',
                    'if (vUv.y > 0.5 ? vUv.x > 0.75 : lfWhole) lfC.x = fract(vUv.x * 8.0);',     // painted trees, two to a cell
                    'lfC = min(lfC, 1.0 - lfC) * 256.0;',
                    'lfT.a *= smoothstep(0.3, 1.2, min(lfC.x, lfC.y) * exp2(-lfMip));',
                    /* Needles from nearer than the picture was drawn for: a bough is
                       some metres of 256 pixels, and by the ball it was cut paper.
                       Twigs at their own size (needleMap) lie along its two sides,
                       fray its edge and leave shade between them. */
                    'float lfNear = uFine * (1.0 - smoothstep(0.35, 0.95, min(lfPx.x, lfPx.y)));',
                    /* A pine's pad is seven metres across in life and its forty
                       shoots stars of nearly one: from beside it, big dark
                       flowers. They sink to light and shade under shoots of a
                       hand's length, lying two ways. */
                    'if (lfNear > 0.01 && vUv.y < 0.5 && vUv.x < 0.5) {',
                    '  vec2 lfQ = vUv * vec2(13.0, 6.5);',
                    '  vec2 lfD = texture2D(uNeedles, mat2(0.6, 0.8, -0.8, 0.6) * lfQ).rg, lfE = texture2D(uNeedles, mat2(0.5, -0.87, 0.87, 0.5) * lfQ * 0.83 + 0.4).rg;',
                    '  lfD = mix(lfE * vec2(0.62, 1.0), lfD, lfD.g);',
                    '  lfT.r = mix(lfT.r, (0.42 + 0.5 * lfT.r) * (0.12 + 2.5 * lfD.r) * mix(0.3, 1.0, lfD.g), lfNear);',
                    '  lfT.a = clamp(lfT.a + (0.12 - 0.8 * (1.0 - lfD.g)) * lfNear * step(0.02, lfT.a), 0.0, 1.0);',
                    '} else if (lfNear > 0.01 && (lfWhole || (vUv.y > 0.5 && vUv.x > 0.25 && vUv.x < 0.5))) {',
                    '  vec2 lfQ = vec2(abs(vUv.x - 0.375) * 4.0, (vUv.y - 0.5) * 2.0);',
                    '  lfQ = lfWhole ? vec2(vUv.x * 36.0, -vUv.y * 44.0) : mat2(0.82, 0.57, -0.57, 0.82) * lfQ * 4.4 + step(0.375, vUv.x) * 0.37;',
                    '  vec2 lfD = texture2D(uNeedles, lfQ).rg;',
                    '  lfT.r *= mix(1.0, (0.36 + 1.7 * lfD.r) * mix(0.6, 1.0, lfD.g), lfNear);',
                    '  lfT.a = clamp(lfT.a - (lfWhole ? 0.7 : 0.56) * (1.0 - lfD.g) * lfNear, 0.0, 1.0);',
                    '}',
                    /* From across a fairway a bough was a fern: pale leaflets with
                       a clean edge. The same twigs lie over it there, at whatever
                       size keeps one some thirty pixels long, and break the edge. */
                    'float lfTw = uFine * (1.0 - lfNear) * (1.0 - smoothstep(2.6, 4.2, lfMip));',
                    'if (lfTw > 0.01 && vUv.y > 0.5 && vUv.x > 0.25 && vUv.x < 0.5) {',
                    '  vec2 lfQ = mat2(0.82, 0.57, -0.57, 0.82) * vec2(abs(vUv.x - 0.375) * 4.0, (vUv.y - 0.5) * 2.0) * 2.3, lfO2 = vec2(step(0.375, vUv.x) * 0.37);',
                    '  vec2 lfD = mix(texture2D(uNeedles, lfQ * exp2(-lfEv) + lfO2 + lfEv * 0.2).rg, texture2D(uNeedles, lfQ * exp2(-lfOd) + lfO2 + lfOd * 0.2).rg, lfOdd);',
                    '  lfT.r = mix(lfT.r, (0.27 + 0.32 * lfT.r) * (0.22 + 2.3 * lfD.r) * mix(0.45, 1.0, lfD.g), lfTw);',
                    '  lfT.a = clamp(lfT.a + (0.1 - 0.72 * (1.0 - lfD.g)) * lfTw * step(0.02, lfT.a), 0.0, 1.0);',
                    '}',
                    'diffuseColor.a *= min(1.0, lfT.a * (1.0 + 0.3 * lfMip));',
                    'vec3 lfF = normalize(cross(dFdx(vPeek), dFdy(vPeek)));',
                    'float lfEdge = abs(dot(lfF, normalize(vPeek)));',
                    'if (dot(lfT.gb, lfT.gb) > 0.0 && lfEdge < 0.22 + 0.2 * lfNear) diffuseColor.a *= smoothstep(0.08 + 0.08 * lfNear, 0.22 + 0.2 * lfNear, lfEdge);',
                    /* The boughs of a leafy crown, where it stands in the world (before
                       the wind): hollows of shade between them, and bays of sky where
                       one falls on the rim. Some way off a card's own leaves are one
                       even tone, and without these the crown was carved foam. */
                    'float lfPine = step(vUv.y, 0.5) * step(vUv.x, 0.5);',
                    'if (vUv.x > 0.75 || lfPine > 0.5 || (vUv.x < 0.25 && vUv.y > 0.5)) {',
                    '  vec3 lfP = vLfW.xyz * 13.0;',
                    '  float lfB = dot(sin(lfP), cos(lfP.yzx * 1.13 + 1.7));',
                    '  lfP = vec3(lfP.x * 0.8 + lfP.z * 0.6, lfP.y, lfP.z * 0.8 - lfP.x * 0.6) * 2.7;',
                    '  lfB = lfB * 0.6 + 0.45 * dot(sin(lfP), cos(lfP.yzx * 1.13));',
                    '  float lfFar = smoothstep(0.3, 1.6, lfMip);',
                    /* Leaves to sense at any distance. The picture's own have run
                       together, so the turf's scattered leaves (soilMap) are laid
                       over at whatever size makes one some six pixels, each
                       doubling of the distance fading into the next (lfEv, lfOd). They fray the
                       hollows too, which were round holes in foam. */
                    '  float lfK = uFine * smoothstep(0.02, 0.7, lfMip);',
                    '  if (lfK > 0.01) {',
                    '    vec2 lfU = vUv * vec2(4.6, 2.3);',
                    '    float lfL = (mix(texture2D(soilMap, lfU * exp2(-lfEv) + lfEv * 0.31).g, texture2D(soilMap, lfU * exp2(-lfOd) + lfOd * 0.31).g, lfOdd) - 0.5) * lfK;',
                    '    lfB += lfL * 2.6;',
                    '    diffuseColor.rgb *= (1.0 + 1.9 * lfL) * (1.0 - 0.12 * lfK);',
                    '    diffuseColor.a = clamp(diffuseColor.a + (lfL * 1.5 - 0.10 * lfK) * step(0.05, diffuseColor.a), 0.0, 1.0);',
                    '  }',
                    '  diffuseColor.rgb *= mix(1.0, mix(0.46, 1.34, smoothstep(-0.9, 0.8, lfB)), lfFar);',
                    '  diffuseColor.a *= 1.0 - lfFar * (1.0 - smoothstep(0.0, 0.3, lfB + 0.85 - 0.95 * vLfW.w * vLfW.w * (1.0 - 0.5 * lfPine)));',
                    '}',
                    'float lfS = lfN.x * uLeafSunDir.x + lfN.y * uLeafSunDir.z;',
                    'diffuseColor.rgb *= lfT.r * (1.0 + 0.7 * lfS) * (1.0 + vec3(0.14, 0.0, -0.2) * lfN.x);'
                ].join('\n'))
                /* A leaf in full sun is still green. Much brighter than the turf the
                   film burns it out, and pale crowns stood as if in frost: the
                   light over a mown lawn's is taken down, the colour kept. */
                .replace('#include <envmap_fragment>', ['#include <envmap_fragment>',
                    'outgoingLight = max(outgoingLight, vec3(0.0));',   // below nought, the division sparks white
                    'float lfLum = dot(outgoingLight, vec3(0.30, 0.59, 0.11)), lfOver = max(0.0, lfLum - LF_KNEE);',
                    'outgoingLight *= mix(1.0, (lfLum - lfOver + LF_ROOM * (1.0 - exp(-lfOver / LF_ROOM))) / max(lfLum, 1e-4), uCalm);',
                    'outgoingLight = max(vec3(0.0), mix(vec3(dot(outgoingLight, vec3(0.30, 0.59, 0.11))), outgoingLight, 1.0 + 0.1 * uCalm * smoothstep(0.0, LF_ROOM, lfOver)));'
                ].join('\n').replace(/LF_KNEE/g, '0.13').replace(/LF_ROOM/g, '0.2'))
                .replace('gl_FragColor.a = pkA;', 'gl_FragColor.a = pkA * lfCov;');
        };
        var key = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
        m.customProgramCacheKey = function () { return key + '|leafcard17'; };
        return m;
    }
    // A leaf material of cards in the colour of a plain one (addTree's
    // crowns), made once per material and kept on it.
    function cardLeaf(plain) {
        var u = plain.userData;
        if (!u.card) {
            u.card = leafify(new THREE.MeshLambertMaterial({ color: plain.color.clone() }));
            if (u.card.color) u.card.color.multiplyScalar(1.35);   // the cards' baked shade darkens it
            u.card.userData.crown = 'still';
            plain.addEventListener('dispose', function () { if (u.card) { u.card.dispose(); u.card = null; } });
        }
        return u.card;
    }
    /* The same in white, for crowns of every colour in one mesh: standAll puts
       each crown's colour in its vertices, where the material's would have
       multiplied them. `kind` is what cardLeaf and cardLeafSway wrote in
       `userData.crown`. */
    var _crownMats = {};
    DW.crownMat = function (kind) {
        if (!_crownMats[kind]) {
            var m = _crownMats[kind] = leafify(new THREE.MeshLambertMaterial());
            if (kind !== 'still') addWorldSway(m, kind, 0.75);
        }
        return _crownMats[kind];
    };
    // Swaying variant of cardLeaf for static merged thicket crowns (`standAll`).
    function cardLeafSway(plain, amp) {
        var u = plain.userData, key = 'cardSway_' + amp;
        if (!u[key]) {
            var mat = leafify(new THREE.MeshLambertMaterial({ color: plain.color.clone() }));
            if (mat.color) mat.color.multiplyScalar(1.35);
            addWorldSway(mat, amp, 0.75);
            mat.userData.crown = amp;
            u[key] = mat;
            plain.addEventListener('dispose', function () { if (u[key]) { u[key].dispose(); u[key] = null; } });
        }
        return u[key];
    }
    var _leafDepth = null;
    function leafDepth() {
        return _leafDepth || (_leafDepth = new THREE.MeshDepthMaterial({
            depthPacking: THREE.RGBADepthPacking, map: leafAtlas(), alphaTest: 0.42, side: THREE.DoubleSide }));
    }

    /* A bush in leaf cards (v1.358.0, the owner: "Bushes could also use the
       new leaf type"): a low dome of clumps on the ground — one over the
       middle and a ring round it — in the same atlas and shading as the
       trees, so a thicket stops reading as a heap of green gems next to a
       wood of leafy ones. No wood at all; about the old icosahedron's size
       (two across, a unit high), so every theme's `size` still means what
       it meant. */
    function bushShape(seed, lo) {
        var key = 'bush' + seed + (lo ? 'l' : 'h');
        if (_treeCache[key]) return _treeCache[key];
        var G = new TreeBuilder(), rnd = tseed(seed * 13 + 29), k;
        var crown = [0, 0.4, 0], crownR = 0.85;
        // Leaves of its own size: a far crown's tufts (`mass`) on a bush a metre high made a cauliflower of it.
        var cell = lo ? ATLAS_CELL.leaf : ATLAS_CELL.leaf.slice();
        foliageClump(G, rnd, [(rnd() - 0.5) * 0.15, 0.5, (rnd() - 0.5) * 0.15], 0.46, lo ? 12 : 22, crown, crownR, cell, 0);
        var n = lo ? 3 : 4 + (rnd() < 0.5 ? 1 : 0), a0 = rnd() * 6.28;
        for (k = 0; k < n; k++) {
            var a = a0 + k / n * 6.28 + (rnd() - 0.5) * 0.8, r = 0.36 + rnd() * 0.24;
            foliageClump(G, rnd, [Math.cos(a) * r, 0.2 + rnd() * 0.2, Math.sin(a) * r],
                0.26 + rnd() * 0.14, lo ? 8 : 12, crown, crownR, cell, 0);
        }
        // Shoots standing up out of it, so its outline is no dome.
        for (k = 0; !lo && k < 13; k++) {
            var sa = a0 + k * 2.39996, out = Math.sqrt((k + 0.5) / 13), up = 1.15 - 0.75 * out, len = 0.34 + rnd() * 0.26, w = len * 0.42;
            var bx = Math.cos(sa) * out * 0.52, bz = Math.sin(sa) * out * 0.52, by = 0.62 - 0.4 * out * out;
            var dir = [Math.cos(sa) * out * 0.9, up, Math.sin(sa) * out * 0.9], dl = Math.hypot(dir[0], dir[1], dir[2]), face = rnd() * 3.14;
            dir = dir.map(function (q) { return q / dl * len; });
            var sx = Math.cos(face) * w, sz = Math.sin(face) * w, q4 = [];
            [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(function (q) {
                var lit = 0.5 + 0.42 * q[1];
                q4.push(G.v([bx + sx * q[0] + dir[0] * q[1], by + dir[1] * q[1], bz + sz * q[0] + dir[2] * q[1]],
                    [Math.cos(sa) * out, 0.9, Math.sin(sa) * out], [lit, lit, lit], [cell[q[0] < 0 ? 0 : 2], cell[q[1] ? 3 : 1]], 1));
            });
            G.quad(q4[0], q4[1], q4[2], q4[3]);
        }
        /* Shoots low down all round, out over the grass: a ball of leaves tucks in
           under itself, and stood on the lawn like a thing put down there. Two
           rings, the inner upright, so there is no seeing in under it. */
        var low = lo ? 6 : 16;
        for (k = 0; k < low; k++) {
            var la = a0 + k / low * 6.2832 + (rnd() - 0.5) * 0.35, inner = k % 2, lr = inner ? 0.42 : 0.56 + rnd() * 0.12, lx = Math.cos(la), lz = Math.sin(la);
            var ll = 0.36 + rnd() * 0.14, lw = lo ? 0.34 : 0.24 + rnd() * 0.06, outw = inner ? 0.25 : 0.62, q5 = [];
            [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(function (q) {
                var d = lr + ll * outw * q[1], lt = 0.55 + 0.4 * q[1];
                q5.push(G.v([lx * d - lz * lw * q[0], -0.06 + ll * 0.95 * q[1], lz * d + lx * lw * q[0]], [lx, 0.7, lz], [lt, lt, lt], [cell[q[0] < 0 ? 0 : 2], cell[q[1] ? 3 : 1]], 1));
            });
            G.quad(q5[0], q5[1], q5[2], q5[3]);
        }
        // Dark at the foot and in between, or in full sun it is one pale heap.
        for (k = 0; k < G.count; k++) {
            var t = Math.max(0, Math.min(1, G.p[k * 3 + 1] / 0.95)), sh = 0.42 + 0.66 * t * (2 - t);
            for (var j = 0; j < 3; j++) G.c[k * 3 + j] *= sh;
        }
        return (_treeCache[key] = G.geometry());
    }

    /* Leaf-card bushes for another module's dressing (life.js → shrub):
       `list` of { x, y, z, s, yaw, hex }, s the bush's half-width, its
       foot at y. One instanced draw per variant, coloured per bush. */
    var SPRIG = 1.9;            // the sprigs are painted grey: what brings a bush back to its own colour
    R.leafBushes = function (group, list, opts) {
        var o = opts || {};
        var by = [[], [], []], v, i, it, c = new THREE.Color();
        for (i = 0; i < list.length; i++) by[Math.floor(treeHash(list[i].x * 0.7, list[i].z * 1.3) * 3) % 3].push(list[i]);
        var casting = [];
        for (v = 0; v < 3; v++) {
            if (!by[v].length) continue;
            // Not a real course's: painted sprigs (render-bushes.js).
            var mat = o.made ? DW.sprigMat() : leafify(new THREE.MeshLambertMaterial({ color: 0xffffff }));
            mat.color.multiplyScalar(o.made ? SPRIG : 1.3);
            if (!o.made) addSway(mat, 0.03, 0.1);
            var entries = [];
            for (i = 0; i < by[v].length; i++) {
                it = by[v][i];
                _fm.makeRotationY(it.yaw || 0);
                _fm.scale(_fs.set(it.s, it.s * 1.15, it.s));
                _fm.setPosition(it.x, it.y, it.z);
                entries.push({
                    m: _fm.clone(), x: it.x, y: it.y, z: it.z,
                    c: c.setHex(it.hex).multiplyScalar(0.9 + 0.2 * treeHash(it.z, it.x)).clone()
                });
            }
            if (o.cast !== false) casting = casting.concat(entries);
            DW.buildInstancedChunks(group, (o.made ? DW.sprigBush : bushShape)(v, o.lo || R.quality === 'low'), mat, entries, 'shrub-cards', {
                castShadow: false, receiveShadow: true, depth: o.made ? null : leafDepth(), yOff: 0.6, yRad: 1.5, padR: 2, maxDist: o.maxDist || 95
            });
        }
        castBushes(group, casting);
    };

    /* What the bushes cast: one light bush for every variant, in one mesh.
       A bush out of sight had to be drawn in the picture too for its shade to
       be there, and each cast its whole near model: 861 of them were 290,000
       triangles of the sun's map on Sveg 3. */
    function castBushes(group, entries) {
        if (entries.length) DW.castInstanced(castOnly(group, bushShape(0, true), entries.length, true), entries, { yOff: 0.6, yRad: 1.5, padR: 3 });
    }

    /* What the crowns and stems of a long hole cast (standAll draws them, in
       squares 36 across). Each square with any of it in the sun's box cast all
       of its trees, from the near models: Båstad 7 had 700,000 triangles of
       that. Here a light crown and a plain stem a tree, each on its own. */
    var _cm = new THREE.Matrix4(), _cq = new THREE.Quaternion(), _ce = new THREE.Euler(), _cs = new THREE.Vector3(), _cp = new THREE.Vector3();
    /* A tree on open ground by the sea grows away from the wind (`bent`,
       courses.js → bendTrees: which way it leans, x and z, and by how much, in
       radians). `f` is its foot; a point at `v` over it, turned `yaw`, goes to
       the place and turn this gives, tipped `k` times as far. */
    var _bt = new THREE.Quaternion(), _by = new THREE.Quaternion(), _bv = new THREE.Vector3(), _be = new THREE.Euler(), _up = new THREE.Vector3(0, 1, 0);
    function bend(bent, f, v, yaw, k) {
        _bv.set(bent[1], 0, -bent[0]);
        _bt.setFromAxisAngle(_bv, bent[2]);
        var at = v.clone().sub(f).applyQuaternion(_bt).add(f);
        _bt.setFromAxisAngle(_bv, bent[2] * k).multiply(_by.setFromAxisAngle(_up, yaw));
        _be.setFromQuaternion(_bt);
        return { p: at, q: _bt.clone(), x: _be.x, y: _be.y, z: _be.z };
    }
    // A crown the wind has combed, its lee to +x: cut away on the weather side and drawn out, higher, on the other.
    function combed(v, lo) {
        var key = 'combed' + v + (lo ? 'l' : '');
        if (_treeCache[key]) return _treeCache[key];
        var geo = treeShape('broadleaf', v, lo, true).clone(), p = geo.attributes.position, box = new THREE.Box3().setFromBufferAttribute(p);
        var low = box.min.y, tall = box.max.y - low, wide = (box.max.x - box.min.x) / 2;
        for (var i = 0; i < p.count; i++) {
            var x = p.getX(i), u = (p.getY(i) - low) / tall, e = Math.max(-1, Math.min(1, x / wide));
            p.setX(i, x * (e < 0 ? 0.72 : 1.16) + (u - 0.25) * tall * 0.42);
            p.setY(i, low + u * tall * (0.8 + 0.2 * e));
        }
        p.needsUpdate = true;
        geo.computeBoundingSphere();
        return (_treeCache[key] = geo);
    }
    function castTree(kind, x, y, z, yaw, sx, sy, sz, turn) {
        _cm.compose(_cp.set(x, y, z), turn || _cq.setFromEuler(_ce.set(0, yaw, 0)), _cs.set(sx, sy, sz));
        (R.castTrees[kind] || (R.castTrees[kind] = [])).push({ m: _cm.clone(), x: x, y: y, z: z, r: Math.max(sx, sy, sz) });
    }
    /* The near oak is clumps standing clear of its stem, and the far one a
       ball: cast from that, a tree by the tee stood in its own shade. The far
       spruce has gaps between its boughs, and let the sun through on to Åda
       7's tee. So both cast from the near one, the spruce less its crossed
       cards and the oak with a plain core. Every card of the oak stays: with
       half of them its shade was a card's width smaller all round. */
    function castCrown(kind) {
        var v = kind.split('|');
        if (v[0] === 'palm') return palmShape(+v[1], +v[2], true, true);
        if (v[0] === 'shrub') return bushShape(0, true);
        if (v[1] === undefined) return treeShape(kind, 0, true, true);
        var key = 'castcrown' + kind;
        return _treeCache[key] || (_treeCache[key] = v[0] === 'conifer' ? coniferTree(v[1] * 7 + 3, false, true, true)
            : broadleafTree(v[1] * 5 + 1, false, true, true));
    }
    // A tree of the closed wood, stem and all, as it is in the sun's map.
    function castWood(key) {
        var v = +key.slice(3), k = 'castwood' + key;
        return _treeCache[k] || (_treeCache[k] = /^con/.test(key) ? coniferTree(v * 7 + 3, false, false, true) : broadleafTree(v * 5 + 1, false, false, true));
    }
    function castTrees(group) {
        var lots = R.castTrees, kind;
        R.castTrees = null;
        for (kind in lots || {}) {
            var stem = kind === 'stem' || /^palm/.test(kind), r = lots[kind].reduce(function (a, t) { return Math.max(a, t.r); }, 0);
            var geo = kind === 'stem' ? castStem('broad') : castCrown(kind);
            DW.castInstanced(castOnly(group, geo, lots[kind].length, !stem), lots[kind], { yOff: 0, yRad: r, padR: 1 });
        }
    }
    DW.castTrees = castTrees;

    /* No plant stands over the ball or in the last four units of the line from it
       to the eye, and those beside it, or beside the way it has just come
       (DW.WAKE, render-mist.js), lean out of its way and come back up. */
    function partPlants(m) {
        m.onBeforeCompile = function (sh) {
            sh.uniforms.turfNest = R.nest;
            sh.uniforms.uWake = DW.WAKE;
            sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 turfNest, uWake;')
                .replace('#include <begin_vertex>', ['#include <begin_vertex>', '#ifdef USE_INSTANCING', 'if (turfNest.w > 0.0) {',
                    '  vec2 ppEye = -(viewMatrix[3].xyz * mat3(viewMatrix)).xz - turfNest.xz, ppAt = instanceMatrix[3].xz - turfNest.xz;',
                    '  ppEye *= min(1.0, 4.0 / max(length(ppEye), 1e-3));',
                    '  float ppT = clamp(dot(ppAt, ppEye) / max(dot(ppEye, ppEye), 1e-4), 0.0, 1.0);',
                    '  transformed *= smoothstep(0.35, 1.0, length(ppAt - ppEye * ppT));',
                    '  vec2 pwAb = uWake.xy - turfNest.xz;',
                    '  vec2 pwOff = ppAt - pwAb * clamp(dot(ppAt, pwAb) / max(dot(pwAb, pwAb), 1e-4), 0.0, 1.0);',
                    '  float pwD = length(pwOff), pwK = (1.0 - smoothstep(0.5, 2.1, pwD)) * max(0.0, transformed.y);',
                    '  vec3 pwTo = vec3(pwOff.x, 0.0, pwOff.y) / max(pwD, 0.05) * pwK * 0.62 * length(instanceMatrix[1].xyz);',
                    '  transformed.xz += (pwTo * mat3(instanceMatrix)).xz / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);',
                    '  transformed.y *= 1.0 - 0.38 * pwK;', '}', '#endif'].join('\n'));
        };
        m.customProgramCacheKey = function () { return 'part-lean'; };
        return m;
    }
    /* Heather in flower, or fescue: painted sprigs on three crossed cards, dark
       at the foot. Solid sprigs were crystals from a ball lying among them. */
    var _wildTex = {};
    function wildTex(kind) {
        if (_wildTex[kind]) return _wildTex[kind];
        var W = 512, H = 256, cv = document.createElement('canvas'), g, i, k, rnd = tseed(kind === 'heather' ? 41 : 73), pick = function (l) { return l[Math.floor(rnd() * l.length)]; };
        cv.width = W; cv.height = H;
        g = G3.paper(cv);
        g.lineCap = 'round';
        var n = kind === 'heather' ? 250 : 190;
        for (i = 0; i < n; i++) {
            var u = (rnd() + rnd()) - 1, deep = i / n, x = W * (0.5 + (kind === 'heather' ? 0.3 : 0.4) * u);
            var tall = (0.5 + 0.45 * rnd()) * (1 - (kind === 'heather' ? 0.5 : 0.25) * u * u) * (0.75 + 0.25 * (1 - deep)), top = H * (1 - tall), tx = x + u * W * 0.13 + (rnd() - 0.5) * 34;
            if (kind === 'heather') {
                g.strokeStyle = deep < 0.35 ? '#22281a' : pick(['#3a4326', '#465030', '#4a3a2c']); g.lineWidth = 2.2;
                g.beginPath(); g.moveTo(x, H); g.quadraticCurveTo(x, (top + H) / 2, tx, top); g.stroke();
                // Leaves close along the stem, then the bells up the top half of it.
                var bare = rnd() < 0.18, tone = deep < 0.35 ? ['#4a3550', '#553c58'] : pick([['#8a5a92', '#a06fa6'], ['#95649a', '#b080b0'], ['#7c5086', '#93649b']]);
                for (k = 0; k < 26; k++) {
                    var t = 0.25 + 0.75 * k / 25, q = (1 - t) * (1 - t), bx = x * (q + 2 * t * (1 - t)) + tx * t * t, by = H * q + (top + H) * t * (1 - t) + top * t * t;
                    var w = t < 0.55 || bare ? 3.4 : 4.6 * (1.25 - 0.8 * (t - 0.55) / 0.45);
                    g.fillStyle = t < 0.55 || bare ? pick(deep < 0.35 ? ['#2a321d', '#313a22'] : ['#4c5a30', '#5a6838', '#424f2a']) : pick(tone);
                    g.beginPath(); g.ellipse(bx + (k % 2 ? 1 : -1) * w * 0.8, by, w * 0.8, 3.4, k % 2 ? 0.6 : -0.6, 0, 7); g.fill();
                }
            } else {
                g.strokeStyle = deep < 0.3 ? '#2f4a1e' : pick(['#4f7a30', '#5b8638', '#688c3c', '#426a2a', '#879050']); g.lineWidth = 1.7 + rnd();
                g.beginPath(); g.moveTo(x, H); g.quadraticCurveTo(x + (tx - x) * 0.1, (top + H) / 2, tx + u * 24, top); g.stroke();
                if (deep > 0.75) {
                    g.fillStyle = pick(['#a59d62', '#918a55']);
                    for (k = 0; k < 7; k++) { g.beginPath(); g.ellipse(tx + u * 24 + (k % 2 ? 1.6 : -1.6), top + k * 4.5, 1.7, 4.4, 0, 0, 7); g.fill(); }
                }
            }
        }
        var t2 = G3.paperTex(cv);
        t2.anisotropy = 4;
        t2.userData = { keep: true };
        return (_wildTex[kind] = t2);
    }
    /* Tall grass gone to seed, painted pale so the course's own straw tints it:
       fine stems arching out of one tussock, green and dark at the foot, each
       with a loose head nodding the way the stem leans. */
    function strawTex() {
        if (_wildTex.straw) return _wildTex.straw;
        var W = 1024, H = 512, cv = document.createElement('canvas'), g, i, k, rnd = tseed(97), pick = function (l) { return l[Math.floor(rnd() * l.length)]; };
        // Back to front: how many, how tall, the tones, how many have a head.
        var LAYERS = [
            [130, 0.46, ['#3a4a22', '#445427', '#34431f'], 0, 3.0],
            [170, 0.58, ['#56702f', '#66793a', '#4d6a2c', '#7c8046'], 0, 2.6],
            [60, 0.84, ['#8f8a58', '#7f7f4c', '#9c9462'], 0.6, 1.7],
            [62, 0.98, ['#bbae82', '#a89b6c', '#c9bb90', '#978c60'], 0.95, 1.6]
        ];
        cv.width = W; cv.height = H;
        g = G3.paper(cv);
        g.lineCap = 'round';
        LAYERS.forEach(function (L) {
            for (i = 0; i < L[0]; i++) {
                var u = (rnd() + rnd() + rnd()) / 1.5 - 1, x = W * (0.5 + 0.24 * u), high = L[1] * (0.42 + 0.56 * rnd()) * (1 - 0.3 * u * u);
                var lean = (u * 260 + (rnd() - 0.5) * 210) * high, top = H * (1 - high) + Math.abs(lean) * 0.12, tx = x + lean;
                g.strokeStyle = g.fillStyle = pick(L[2]); g.lineWidth = L[4] * (0.8 + 0.5 * rnd());
                g.beginPath(); g.moveTo(x, H - 16 * rnd() * rnd()); g.quadraticCurveTo(x + lean * 0.1, (top + H) / 2, tx, top); g.stroke();
                if (rnd() < L[3]) for (k = 0; k < 15; k++) {
                    // Down the last of the stem, wider in the middle of the head.
                    var t = 1 - k * 0.013, q = (1 - t) * (1 - t), hx = x * q + 2 * (x + lean * 0.1) * t * (1 - t) + tx * t * t, hy = H * q + (top + H) * t * (1 - t) + top * t * t;
                    var side = (k % 2 ? 1 : -1) * (0.8 + 3.4 * Math.sin(k / 14 * 3.0));
                    g.beginPath(); g.ellipse(hx + side, hy + 2, 1.7, 5, lean * 0.005 - side * 0.09, 0, 7); g.fill();
                }
            }
        });
        var f = g.createLinearGradient(0, H, 0, H * 0.5);
        f.addColorStop(0, 'rgba(30,38,16,0.8)'); f.addColorStop(0.45, 'rgba(40,52,20,0.35)'); f.addColorStop(1, 'rgba(40,52,20,0)');
        g.globalCompositeOperation = 'source-atop'; g.fillStyle = f; g.fillRect(0, 0, W, H);
        var t2 = G3.paperTex(cv);
        t2.anisotropy = 4;
        t2.userData = { keep: true };
        return (_wildTex.straw = t2);
    }
    /* The stands of tall grass on a made-up long course (life.js, fescue): a
       tussock each, in one draw. `list` is { x, y, z, w, h, yaw, hex }. */
    DW.strawStands = function (group, list) {
        var wet = R.weather ? R.weather.wet || 0 : 0, c = new THREE.Color(), _pale = new THREE.Color(0xffffff);
        var mat = new THREE.MeshLambertMaterial({ map: strawTex(), vertexColors: true, alphaTest: 0.35, alphaToCoverage: true });
        addSway(partPlants(mat), 0.07, 0.05, 0.75);
        DW.buildInstancedChunks(group, wildCards(1, 1), mat, list.map(function (o) {
            _fm.makeRotationY(o.yaw); _fm.scale(_fs.set(o.w, o.h, o.w)); _fm.setPosition(o.x, o.y, o.z);
            c.setHex(o.hex);
            // The course's straw only leans on the picture's own colours.
            c.multiplyScalar(1 / Math.max(c.r, c.g, c.b)).lerp(_pale, 0.6).multiplyScalar((0.78 + 0.16 * treeHash(o.x, o.z)) * (1 - wet * 0.22));
            return { m: _fm.clone(), x: o.x, y: o.y, z: o.z, c: c.clone() };
        }), 'straw-stands', { castShadow: false, receiveShadow: true, yOff: 0.4, yRad: 0.8, padR: 1, maxDist: 130 });
    };
    function wildCards(w, h) {
        var pos = [], uv = [], nor = [], col = [], idx = [], k, i, n = 0;
        for (k = 0; k < 3; k++) {
            var a = k * 1.047 + 0.2, dx = Math.cos(a) * w / 2, dz = Math.sin(a) * w / 2;
            pos.push(-dx, 0, -dz, dx, 0, dz, dx, h, dz, -dx, h, -dz);
            uv.push(0, 0, 1, 0, 1, 1, 0, 1);
            for (i = 0; i < 4; i++) { nor.push(0, 1, 0); var f = i < 2 ? 0.6 : 1.1; col.push(f, f, f); }
            // Both ways round: a double-sided face goes dark behind.
            idx.push(n, n + 1, n + 2, n, n + 2, n + 3, n, n + 2, n + 1, n, n + 3, n + 2);
            n += 4;
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx);
        return g;
    }
    // Where heather or fescue has taken the rough: the same drift as shaders.js, TURF_WILD.
    function wildAt(x, z) {
        return Math.sin(x * 0.31 + 1.9 * Math.sin(z * 0.17 + 2)) + Math.sin(z * 0.27 + 1.7 * Math.sin(x * 0.21 + 0.5));
    }

    function fringeShapes(made) {
        var heather = wildCards(2.3, 1), tussock = wildCards(1.9, 1.15);
        var rock = made ? DW.fieldStone() : new THREE.DodecahedronGeometry(1, 0);
        if (!made) { rock.scale(1, 0.55, 0.8); rock.translate(0, 0.2, 0); }
        var bloom = DW.blossoms(18, 0.3);
        bloom.scale(1.6, 1.6, 1.6);
        var out = { heather: heather, tussock: tussock, rock: rock, bloom: bloom };
        for (var v = 0; v < 3; v++) {
            out['bush' + v] = (made ? DW.sprigBush : bushShape)(v, R.quality === 'low');
            out['ftreeC' + v] = treeShape('conifer', v + 3, R.quality === 'low');
            out['ftreeB' + v] = treeShape('broadleaf', v + 3, R.quality === 'low');
        }
        return out;
    }

    function addFringe(group, hole, theme) {
        var spec = theme.fringe;
        if (!spec || !hole.open || !hole.fence || hole.stakes === false || hole.portal) return;
        var fences = P.fenceRects(hole), pads = hole.pads;
        var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, q, p;
        for (q = 0; q < pads.length; q++) {
            p = pads[q];
            minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x + p.w);
            minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z + p.d);
        }
        if (!isFinite(minX)) return;

        var wet = R.weather ? (R.weather.wet || 0) : 0;
        var made = !G3.realHole(hole), shapes = fringeShapes(made);
        if (theme.wild) shapes.wild = shapes[theme.wild.shape];
        var lots = {};
        function put(shape, colour, x, y, z, sx, sy, sz, yaw) {
            var key = shape + colour;
            var lot = lots[key] || (lots[key] = { shape: shape, colour: colour, m: [] });
            _fm.makeRotationY(yaw);
            _fm.scale(_fs.set(sx, sy, sz));
            _fm.setPosition(x, y, z);
            lot.m.push(_fm.clone());
        }
        // Ground under a point, if it is the rough of this hole and not wet.
        function groundAt(x, z) {
            var s = P.surfaceTop(hole, x, z);
            if (!s || s.pad.kind !== 'rough' || s.pad.oob || s.pad.inlay || s.pad.stands) return null;
            if (P.waterAt(hole, x, z)) return null;
            if (hole.outFields && P.inField(hole.outFields, x, z)) return null;
            return s;
        }
        function edgeNear(x, z, r) {
            return !P.surfaceTop(hole, x + r, z) || !P.surfaceTop(hole, x - r, z) ||
                !P.surfaceTop(hole, x, z + r) || !P.surfaceTop(hole, x, z - r);
        }

        var shrubs = spec.shrubs, density = spec.density || 0.5, count = 0, mix = woodsMix(hole);
        var x, z, gx, gz, h1, h2, h3, h4, s, d, line, w, n, size, k, kind, y, slope;
        for (gx = minX; gx <= maxX && count < FRINGE_MAX; gx += FRINGE_STEP) {
            for (gz = minZ; gz <= maxZ && count < FRINGE_MAX; gz += FRINGE_STEP) {
                h1 = treeHash(gx * 1.31 + 3.7, gz * 0.77 - 1.9);
                h2 = treeHash(gz * 1.13 - 5.1, gx * 0.91 + 2.3);
                x = gx + (h1 - 0.5) * FRINGE_STEP;
                z = gz + (h2 - 0.5) * FRINGE_STEP;
                d = DW.fenceDist(fences, x, z);
                if (d < FRINGE_OUT) continue;
                if (R.creekAt && R.creekAt(x, z, 0.5)) continue;
                s = groundAt(x, z);
                if (!s) continue;
                line = DW.countryLine(x, z);
                // How much this spot wants a plant: the rough's edge, the
                // ground's edge, or the open country between.
                /* The ground's edge is a straight line, so the band along it
                   stands in from it by a distance that wanders (`off`) — a
                   band hard against the edge would draw the very rectangle it
                   is there to hide. */
                n = DW.surNoise(x * 0.06 + 31, z * 0.06 - 17);
                var off = 3.6 * DW.surNoise(x * 0.09 + 5, z * 0.09 + 9);
                w = Math.abs(d - line) < 0.75 ? 1
                    : edgeNear(x, z, off + 1.4) && !edgeNear(x, z, off) ? 0.7
                    : d > line ? 0.1 : 0.03;
                w *= Math.min(1, Math.max(0.12, (n - 0.28) * 2.4)) * density;
                h3 = treeHash(x * 2.71 - 9.3, z * 3.17 + 4.4);
                h4 = treeHash(z * 0.53 + 8.1, x * 1.77 - 6.6);
                /* A tree, now and then, where the country is well out from
                   the stakes and the thicket is thick: a stand, wherever it
                   falls, rather than a row along either line. */
                var tree = spec.trees && d > Math.max(3, line + 1.2) + ((hole.woods && hole.woods.back) || 0) && n > 0.55 &&
                    h4 < spec.trees * mix.amount * (n - 0.45) * 0.9;
                if (!tree && h3 >= w) continue;
                // Not on a bank too steep to grow on.
                slope = Math.abs(P.padHeight(s.pad, x + 0.3, z) - s.y) +
                        Math.abs(P.padHeight(s.pad, x, z + 0.3) - s.y);
                if (slope > 0.35) continue;
                y = s.y - 0.06;
                count++;

                if (tree) {
                    var th = 2.2 + h1 * 1.6, cr = 0.75 + h2 * 0.45;
                    var conifer = treeHash(x + 0.5, z - 0.5) < (spec.conifer === undefined ? 0.5 : spec.conifer);
                    // A leaf-card tree (v1.315.0), trunk and all: see leafAtlas.
                    var fv = Math.floor(h4 * 3) % 3;
                    var fl = spec.leaf[h3 < w / 2 ? 0 : 1];
                    if (conifer) put('ftreeC' + fv, turned(fl) ? NEEDLES : fl, x, y - 0.05, z, cr * 1.6, th * 1.25, cr * 1.6, h2 * 6.28);
                    else put('ftreeB' + fv, fl, x, y - 0.05, z, cr * 2.2, th * 1.05, cr * 2.2, h2 * 6.28);
                    continue;
                }

                kind = shrubs[Math.floor(h4 * shrubs.length) % shrubs.length];
                // A five-sided straw cone taller than a golfer is a tent (real courses have the real thing: scenery.js).
                if (kind.shape === 'tussock' && G3.realHole(hole)) continue;
                size = (kind.size || 0.55) * (0.6 + h1 * 0.8);
                put(kind.shape === 'bush' ? 'bush' + (Math.floor(h2 * 3) % 3) : kind.shape, kind.colour, x, y, z,
                    size * (0.85 + h2 * 0.3), size * (0.8 + h3 * 0.5), size, h4 * 6.28);
                /* Gorse in flower: a few chips of yellow over the clump. */
                if (kind.bloom) {
                    for (k = 0; k < 4; k++) {
                        var a = (h1 * 7 + k * 1.7) % 6.283, rr = size * (0.35 + 0.15 * k % 0.5);
                        put('bloom', kind.bloom,
                            x + Math.cos(a) * rr, y + size * (0.55 + 0.2 * ((k * h2) % 1)), z + Math.sin(a) * rr,
                            0.105, 0.105, 0.105, a);
                    }
                }
            }
        }

        /* The rough in play, where the ground is wild (theme.wild): low plants,
           thick in the middle of a patch and gone at its edge. The turf under
           them takes the patch's colour, and they bow out of the way of the
           ball and of the eye on it (partPlants). */
        var wild = G3.sizes(hole).kind === 'long' && theme.wild, tee = hole.tee || hole.start || {}, low = 0;
        for (gx = minX; wild && gx <= maxX && low < WILD_MAX; gx += WILD_STEP) {
            for (gz = minZ; gz <= maxZ && low < WILD_MAX; gz += WILD_STEP) {
                h1 = treeHash(gx * 2.31 + 1.7, gz * 1.77 - 3.9);
                h2 = treeHash(gz * 2.13 - 4.1, gx * 1.91 + 6.3);
                x = gx + (h1 - 0.5) * WILD_STEP; z = gz + (h2 - 0.5) * WILD_STEP;
                n = wildAt(x, z);
                h3 = treeHash(x * 3.71 - 2.3, z * 2.17 + 5.4);
                if (n < 0.6 || h3 > (n - 0.6) * wild.thick) continue;
                if (Math.abs(x - tee.x) < 3 && Math.abs(z - tee.z) < 3) continue;
                if (DW.fenceDist(fences, x, z) >= FRINGE_OUT) continue;
                s = groundAt(x, z);
                if (!s || edgeNear(x, z, 0.4) || (R.creekAt && R.creekAt(x, z, 0.5))) continue;
                h4 = treeHash(z * 1.53 + 3.1, x * 2.77 - 1.6);
                size = wild.size * (0.7 + 0.6 * h1);
                put('wild', wild.colours[Math.floor(h4 * wild.colours.length)], x, s.y, z, size, size * (0.8 + 0.4 * h2), size, h4 * 6.28);
                low++;
            }
        }
        R.wildPlants = low;

        var key, lot, mesh, i, mat, casting = [], fc = new THREE.Color(), _white = new THREE.Color(0xffffff);
        for (key in lots) {
            lot = lots[key];
            var ftree = /^(ftree|bush)/.test(lot.shape), card = /^bush/.test(lot.shape);
            if (ftree) {
                // The foliage takes the colour per instance, so the bark keeps its own.
                // A bush's cards brightened, as cardLeaf's are: the baked shade
                // darkens them, and the theme's colour was for a lit solid.
                mat = card && made ? DW.sprigMat() : leafify(new THREE.MeshLambertMaterial({ color: 0xffffff }));
                if (made && !card) barkify(mat, 'oak', true);
                if (card) mat.color.multiplyScalar(made ? SPRIG : 1.3);
                if (!card || !made) addSway(mat, /^ftreeC/.test(lot.shape) ? 0.028 : card ? 0.036 : 0.044, card ? 0.1 : 0.25, card ? 0.85 : 0.75);
            } else {
                mat = new THREE.MeshLambertMaterial({
                    color: new THREE.Color(lot.colour).multiplyScalar(1 - wet * 0.22),
                    vertexColors: !!shapes[lot.shape].attributes.color
                });
                if (made && lot.shape === 'rock') DW.cragify(mat);
                // Painted plants: the lot's colour only leans on the picture's own.
                var painted = lot.shape === 'wild' ? theme.wild.shape : lot.shape;
                if (painted === 'heather' || painted === 'tussock') {
                    mat.map = wildTex(painted);
                    mat.alphaTest = 0.35; mat.alphaToCoverage = true;
                    fc.setHex(lot.colour);
                    var peak = Math.max(fc.r, fc.g, fc.b);
                    mat.color.setRGB(fc.r / peak, fc.g / peak, fc.b / peak).lerp(_white, 0.7).multiplyScalar((painted === 'heather' ? 0.68 : 0.8) * (1 - wet * 0.22));
                }
                if (lot.shape === 'wild') addSway(partPlants(mat), 0.06, 0.05, 0.6);
                else if (lot.shape === 'tussock') addSway(mat, 0.07, 0.05, 0.85);
                else if (lot.shape === 'bloom') addSway(mat, 0.036, -0.45, 0.7);
            }
            var entries = [], _fp = new THREE.Vector3();
            for (i = 0; i < lot.m.length; i++) {
                _fp.setFromMatrixPosition(lot.m[i]);
                var colObj = null;
                if (ftree) {
                    colObj = fc.setHex(lot.colour).multiplyScalar((0.88 + treeHash(i * 0.71, i * 1.37) * 0.22) * (1 - wet * 0.22)).clone();
                }
                entries.push({ m: lot.m[i], x: _fp.x, y: _fp.y, z: _fp.z, c: colObj });
            }
            if (card) casting = casting.concat(entries);
            DW.buildInstancedChunks(group, shapes[lot.shape], mat, entries, lot.shape === 'wild' ? 'wild-plants' : 'fringe-' + lot.shape, {
                castShadow: lot.shape !== 'bloom' && lot.shape !== 'wild' && !card, receiveShadow: true,
                depth: ftree && !(card && made) ? leafDepth() : null, yOff: card ? 0.6 : 2, yRad: card ? 1.5 : 4, padR: 3,
                maxDist: lot.shape === 'wild' ? 60 : (card || !ftree) ? 95 : 0
            });
        }
        castBushes(group, casting);
        R.fringe = count;
    }
    var _fm = DW._fm = new THREE.Matrix4(), _fl = new THREE.Matrix4(), _fs = DW._fs = new THREE.Vector3(), _fe = DW._fe = new THREE.Euler();

    /* ── the woods: a forest the hole is cut out of ─────────────────────

       The fringe dresses the edge of the hole; this is what stands behind
       it. On a course that is a park in a forest (Ashdown) or a pass below
       the treeline (Alpenglow), a hole on a plain with a few trees round it
       reads as a lawn in a field. A fairway cut through woodland — the view
       from the tee that every heathland and pine course is remembered by —
       wants the trees to go on: over the country past the stakes, down the
       bank and out across the plain until the fog takes them, in stands and
       glades by a slow noise of where you are.

       Scenery only, like the fringe, and further out than it: never nearer
       the stakes than the rough's own edge plus WOODS_IN (the fringe's
       thickets are what stand in that band), and never in a clearing round
       the tee, where the camera stands behind the first shot. Instanced,
       with a colour per instance, so a whole forest is a dozen draw calls at
       most (three shapes of each kind, near and far cut) and a shadow pass each. Which trees and how
       thick is the theme's (`theme.woods`). */
    var WOODS_STEP = 1.9;       // the sampling grid, in units
    var WOODS_IN = 1.6;         // past the rough's edge before a wood starts
    var WOODS_TEE = 15;         // a clearing this wide round the tee
    var WOODS_MAX = 2400;       // trees on one hole, at most
    var LEAN_REACH = 0.45;      // a crown's drift off its root at the most a tree leans (addWoods)

    // The height of the bank on a point, read off the skirt's own plan:
    // null on the slab (the pads answer there) and past the bank.
    function skirtAt(plan, theme, x, z) {
        if (!plan) return null;
        var dx = x - plan.cx, dz = z - plan.cz, r = Math.sqrt(dx * dx + dz * dz);
        var f = (Math.atan2(dz, dx) / (Math.PI * 2) + 1) % 1 * DW.SKIRT_SECT;
        var j0 = Math.floor(f) % DW.SKIRT_SECT, j1 = (j0 + 1) % DW.SKIRT_SECT, u = f - Math.floor(f);
        var a = plan.edge[j0], b = plan.edge[j1];
        if (!a || !b) return null;
        var er = a.r + (b.r - a.r) * u, ey = a.y + (b.y - a.y) * u;
        if (r < er + DW.SKIRT_SHOULDER) return null;
        if (r > er + plan.width) return null;
        var t = (r - er - DW.SKIRT_SHOULDER) / (plan.width - DW.SKIRT_SHOULDER);
        return theme.surroundY + DW.SKIRT_LIP + (1 - t * t * (3 - 2 * t)) * (ey - DW.SKIRT_SINK - theme.surroundY);
    }

    /* A wood the camera can stand in. The side seat stands out from the
       hole, square to the shot, and on a course cut out of a forest that is
       among the trees: so a tree within WOODS_NEAR of the eye is not drawn
       there (a discard on the distance from the camera, which the vertex
       shader has for nothing). Its shadow stays, which is right — it is
       still standing. */
    var WOODS_NEAR = 4.5;

    /* The wind in the wood. A crown on its own pivot (addTree) is one draw
       call a tree, which a forest of two thousand cannot afford, so the
       instanced trees lean in the vertex shader instead: each vertex is
       pushed downwind by how far it stands above the tree's root, and rocks
       on the gusts at a beat set by where the tree stands — the same wind and
       the same rhythm swayTrees gives the hole's own trees, plus a faster
       flutter that runs up the crown. It is a handful of ALU per vertex and
       no extra draw; the shadow does not move with it, which at a few
       centimetres nobody sees. One set of uniforms (SWAY_U) is shared by every
       swaying material and stepped once a frame (swayTrees) on a continuously
       integrated phase so gusts never phase-jump. */
    function addSway(m, amp, root, flAmp) {
        // `root`: how far up the shape (in its own units) the sway starts.
        // `flAmp`: bough/leaf flutter weight (0 on solid trunks, ~0.6–0.9 on crowns/reeds).
        var bias = root === undefined ? 0.9 : -root;
        var fl = flAmp === undefined ? 0.75 : flAmp;
        var prev = m.onBeforeCompile;
        m.onBeforeCompile = function (sh) {
            if (prev) prev(sh);
            sh.uniforms.uSwayT = DW.SWAY_U.uSwayT;
            sh.uniforms.uSwayW = DW.SWAY_U.uSwayW;
            sh.uniforms.uGust = DW.GUST;
            var lines = [
                'vec4 mvPosition = vec4(transformed, 1.0);',
                '#ifdef USE_INSTANCING',
                'mvPosition = instanceMatrix * mvPosition;',
                'vec3 swRoot = instanceMatrix[3].xyz;',
                'float swH = max(0.0, transformed.y + ' + bias.toFixed(2) + ') * length(instanceMatrix[1].xyz);',
                'float swPh = dot(swRoot.xz, vec2(0.37, 0.61));',
                'float swS = dot(swRoot.xz, uGust.xy), swC = dot(swRoot.xz, vec2(-uGust.y, uGust.x));',
                'float swWave = 0.5 + 0.5 * sin(swS * 0.14 - uGust.z * 0.55 + 1.2 * sin(swC * 0.09));',
                'float swRock = 0.42 + 0.34 * sin(uSwayT * 1.05 + swPh - swS * 0.08) + 0.42 * swWave * swWave;',
                'vec2 swAir = uSwayW.xy * swRock + vec2(sin(uSwayT * 0.78 + swPh), cos(uSwayT * 0.64 + swPh * 1.3)) * (0.12 + uSwayW.z * 0.16);'
            ];
            if (fl > 0) {
                lines.push(
                    'float swLPh = dot(mvPosition.xz, vec2(1.7, -1.3)) + mvPosition.y * 1.4 + swPh * 3.1;',
                    'float swFlA = sin(uSwayT * 2.25 + swLPh);',
                    'float swFlB = cos(uSwayT * 3.40 - swLPh * 1.27 + swPh);',
                    'swAir += vec2(swFlA, swFlB * 0.78) * (0.15 + uSwayW.z * 0.38) * ' + fl.toFixed(2) + ';',
                    'mvPosition.y += (swFlB * 0.22 * ' + fl.toFixed(2) + ' - length(swAir) * 0.10) * swH * ' + amp.toFixed(3) + ';'
                );
            } else {
                lines.push(
                    'mvPosition.y -= length(swAir) * 0.08 * swH * ' + amp.toFixed(3) + ';'
                );
            }
            lines.push(
                'mvPosition.xz += swAir * swH * ' + amp.toFixed(3) + ';',
                '#endif',
                'mvPosition = modelViewMatrix * mvPosition;',
                'gl_Position = projectionMatrix * mvPosition;'
            );
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nuniform float uSwayT;\nuniform vec3 uSwayW;\nuniform vec4 uGust;')
                .replace('#include <project_vertex>', lines.join('\n'));
        };
        var key = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
        m.customProgramCacheKey = function () { return key + '|sway2-' + amp + '|' + bias + '|' + fl; };
        return m;
    }

    /* World-space vertex sway for merged non-instanced foliage (`standAll`
       static thicket crowns and `life.js` wildflowers / fescue / heather):
       each vertex carries `attribute vec3 aSway` = (rootX, rootZ, heightAboveRoot)
       so every piece sways cohesively around its own root with zero extra draws. */
    function addWorldSway(m, amp, flAmp) {
        var fl = flAmp === undefined ? 0.85 : flAmp;
        var prev = m.onBeforeCompile;
        m.userData.worldSway = true;
        m.onBeforeCompile = function (sh) {
            if (prev) prev(sh);
            sh.uniforms.uSwayT = DW.SWAY_U.uSwayT;
            sh.uniforms.uSwayW = DW.SWAY_U.uSwayW;
            sh.uniforms.uGust = DW.GUST;
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec3 aSway;\nuniform float uSwayT;\nuniform vec3 uSwayW;\nuniform vec4 uGust;')
                .replace('#include <project_vertex>', [
                    'vec4 mvPosition = vec4(transformed, 1.0);',
                    '#ifdef USE_INSTANCING',
                    'mvPosition = instanceMatrix * mvPosition;',
                    '#endif',
                    'float swH = aSway.z;',
                    'if (swH > 0.0) {',
                    '\tfloat swPh = dot(aSway.xy, vec2(0.37, 0.61));',
                    '\tfloat swS = dot(aSway.xy, uGust.xy), swC = dot(aSway.xy, vec2(-uGust.y, uGust.x));',
                    '\tfloat swWave = 0.5 + 0.5 * sin(swS * 0.14 - uGust.z * 0.55 + 1.2 * sin(swC * 0.09));',
                    '\tfloat swRock = 0.42 + 0.34 * sin(uSwayT * 1.05 + swPh - swS * 0.08) + 0.42 * swWave * swWave;',
                    '\tvec2 swAir = uSwayW.xy * swRock + vec2(sin(uSwayT * 0.78 + swPh), cos(uSwayT * 0.64 + swPh * 1.3)) * (0.12 + uSwayW.z * 0.16);',
                    '\tfloat swLPh = dot(mvPosition.xz, vec2(1.7, -1.3)) + mvPosition.y * 1.4 + swPh * 3.1;',
                    '\tfloat swFlA = sin(uSwayT * 2.25 + swLPh);',
                    '\tfloat swFlB = cos(uSwayT * 3.40 - swLPh * 1.27 + swPh);',
                    '\tswAir += vec2(swFlA, swFlB * 0.78) * (0.15 + uSwayW.z * 0.38) * ' + fl.toFixed(2) + ';',
                    '\tmvPosition.xz += swAir * swH * ' + amp.toFixed(3) + ';',
                    '\tmvPosition.y += (swFlB * 0.22 * ' + fl.toFixed(2) + ' - length(swAir) * 0.10) * swH * ' + amp.toFixed(3) + ';',
                    '}',
                    'mvPosition = modelViewMatrix * mvPosition;',
                    'gl_Position = projectionMatrix * mvPosition;'
                ].join('\n'));
        };
        var key = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
        m.customProgramCacheKey = function () { return key + '|wsway2-' + amp + '|' + fl; };
        return m;
    }

    /* Local-space subtle foliage sway for non-instanced props whose base is at
       local y = 0 (hedges), applying the wind displacement in world XZ so
       rotated props still lean downwind. */
    function addLocalSway(m, amp, root) {
        var r0 = root === undefined ? 0.15 : root;
        var prev = m.onBeforeCompile;
        m.onBeforeCompile = function (sh) {
            if (prev) prev(sh);
            sh.uniforms.uSwayT = DW.SWAY_U.uSwayT;
            sh.uniforms.uSwayW = DW.SWAY_U.uSwayW;
            sh.uniforms.uGust = DW.GUST;
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nuniform float uSwayT;\nuniform vec3 uSwayW;\nuniform vec4 uGust;')
                .replace('#include <project_vertex>', [
                    'vec4 swWorld = modelMatrix * vec4(transformed, 1.0);',
                    'float swH = max(0.0, transformed.y - ' + r0.toFixed(2) + ');',
                    'if (swH > 0.0) {',
                    '\tfloat swPh = dot(swWorld.xz, vec2(0.41, 0.67));',
                    '\tfloat swS = dot(swWorld.xz, uGust.xy);',
                    '\tfloat swWave = 0.5 + 0.5 * sin(swS * 0.18 - uGust.z * 0.65);',
                    '\tfloat swRock = 0.45 + 0.32 * sin(uSwayT * 1.15 + swPh) + 0.38 * swWave * swWave;',
                    '\tfloat swLPh = dot(swWorld.xz, vec2(1.9, -1.5)) + swWorld.y * 1.6 + swPh * 2.7;',
                    '\tvec2 swFl = vec2(sin(uSwayT * 2.4 + swLPh), cos(uSwayT * 3.3 - swLPh * 1.2)) * (0.14 + uSwayW.z * 0.32);',
                    '\tswWorld.xz += (uSwayW.xy * swRock + swFl) * swH * ' + amp.toFixed(3) + ';',
                    '}',
                    'vec4 mvPosition = viewMatrix * swWorld;',
                    'gl_Position = projectionMatrix * mvPosition;'
                ].join('\n'));
        };
        var key = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
        m.customProgramCacheKey = function () { return key + '|lsway2-' + amp + '|' + r0; };
        return m;
    }

    /* Lightweight vertex ripple for neighbouring-hole estate flags (`pin`
       decor): built on a unit [0..1] plane scaled to (fw, fh, 1) so the hoist
       at x = 0 stays pinned to the pole while the fly ripples in the wind and
       droops slightly when the air drops, with no UV/map dependency. */
    function addFlagSway(m) {
        var prev = m.onBeforeCompile;
        m.onBeforeCompile = function (sh) {
            if (prev) prev(sh);
            sh.uniforms.uSwayT = DW.SWAY_U.uSwayT;
            sh.uniforms.uSwayW = DW.SWAY_U.uSwayW;
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nuniform float uSwayT;\nuniform vec3 uSwayW;')
                .replace('#include <begin_vertex>', [
                    '#include <begin_vertex>',
                    'float flF = clamp(transformed.x, 0.0, 1.0);',
                    'vec3 flOrig = modelMatrix[3].xyz;',
                    'float flPh = dot(flOrig.xz, vec2(0.53, 0.89));',
                    'float flGust = min(1.0, uSwayW.z / 0.95);',
                    'float flSpan = length(modelMatrix[0].xyz);',
                    'float flRip = sin(uSwayT * 4.4 - flF * 5.2 + flPh) * (0.035 + flGust * 0.13) * flF;',
                    'transformed.z += flRip * flSpan;',
                    'transformed.y -= (1.0 - flGust) * 0.34 * flF * flF + abs(flRip) * 0.35;'
                ].join('\n'));
        };
        var key = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
        m.customProgramCacheKey = function () { return key + '|flagsway'; };
        return m;
    }

    /* On a clear day a far wood goes blue before it goes pale, and never all
       the way, as the hills behind it do (RANGE_FS_FOG). three.js's own fog
       ran to the full, so Whinstone 2's wood was pale grey cut-outs in front
       of green hills. In a mist it still goes. */
    DW.farAir = function (m) {
        var prev = m.onBeforeCompile, key = m.customProgramCacheKey();
        var clear = Math.max(0, Math.min(1, ((R.weather ? R.weather.fog : 1) - 0.7) / 0.4));
        m.onBeforeCompile = function (sh) {
            if (prev) prev(sh);
            sh.uniforms.uFarAir = { value: clear };
            sh.fragmentShader = 'uniform float uFarAir;\n' + sh.fragmentShader.replace('#include <fog_fragment>', [
                '#ifdef USE_FOG',
                '\tfloat faK = smoothstep(fogNear, fogFar, fogDepth) * (1.0 - 0.5 * uFarAir);',
                '\tgl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * mix(vec3(1.0), vec3(0.60, 0.76, 0.86), uFarAir), faK);',
                '#endif'].join('\n'));
        };
        m.customProgramCacheKey = function () { return key + '|farair'; };
        return m;
    };

    // `whole`: a tree this near goes altogether, or a stem with its near side cut off showed its hollow inside.
    function woodsMaterial(shaded, near, whole) {
        near = (near || WOODS_NEAR).toFixed(1);
        var m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: shaded });
        m.onBeforeCompile = function (sh) {
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nvarying float vEyeD;')
                .replace('#include <project_vertex>', '#include <project_vertex>\n' + (whole ?
                    '#ifdef USE_INSTANCING\nvEyeD = length(instanceMatrix[3].xz + (viewMatrix[3].xyz * mat3(viewMatrix)).xz);\n#else\nvEyeD = 1e4;\n#endif' : 'vEyeD = length(mvPosition.xyz);'));
            sh.fragmentShader = sh.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying float vEyeD;')
                .replace('void main() {', 'void main() {\n\tif (vEyeD < ' + near + ') discard;');
        };
        m.customProgramCacheKey = function () { return 'woods-near' + near + (whole ? 'w' : ''); };
        return m;
    }

    /* How wooded this hole is, against its course's own `woods`. A course
       is one country, but no two holes in it are cut through the same stand
       (the owner, v1.313.0: "the amount of trees per map can differ"), so
       each hole gets a factor on the course's density, from 0.45 (a clearing)
       to 1.5 (deep wood), and a nudge to its mix of conifer and broadleaf —
       both off the hole's name, so a hole is the same wood every visit. A
       hole may name its own with `woods: { amount, conifer }`, or
       `woods: false` for none. The fringe's trees follow the same amount.
       `woods.back` stands the wood that many units further out from the
       stakes (v1.333.0, the owner on The Waste: "move back the trees a
       little"). */
    function woodsMix(hole) {
        var o = hole.woods, key = String(hole.name || '') + (hole.par || ''), k, h = 0;
        if (o === false) return { amount: 0, conifer: 0 };
        for (k = 0; k < key.length; k++) h = (h * 31 + key.charCodeAt(k)) % 100003;
        var a = treeHash(h * 0.013 + 1.7, h * 0.029 - 3.1), c = treeHash(h * 0.041 - 0.4, h * 0.007 + 2.2);
        var mix = { amount: 0.45 + a * 1.05, conifer: (c - 0.5) * 0.4 };
        if (o && o.amount !== undefined) mix.amount = o.amount;
        if (o && o.conifer !== undefined) mix.conifer = o.conifer;
        return mix;
    }

    /* A leaf no needle has: the reds and golds of autumn, a white cherry. On a
       spruce of boughs it is a painted tree (Blossom, v1.529.0). */
    function turned(hex) { return (hex >> 16) > ((hex >> 8) & 255) * 0.9; }
    var NEEDLES = 0x2c5638;

    // How far off a far shore is looked for, and how close its trees stand.
    var SHORE_FAR = 240, SHORE_STEP = 1.5;
    function addWoods(group, hole, theme, plan) {
        var spec = theme.woods;
        if (!spec || !hole.open || !hole.fence || hole.stakes === false || hole.portal) return;
        var fences = P.fenceRects(hole), b = hole.bounds, reach = spec.reach || 30, land = DW.landRound(hole);
        var tee = hole.tee || { x: (b.minX + b.maxX) / 2, z: b.minZ };
        // No tree through a house: a circle for each, and four along the manor.
        var buildings = [];
        (hole.decor || []).forEach(function (d) {
            var r = { farmhouse: 3.5, chalet: 3.6, pagoda: 3.4, shrine: 4.2 }[d.kind];
            if (r) buildings.push({ x: d.x, z: d.z, r: r });
            if (d.kind === 'manor') [-9, -3, 3, 9].forEach(function (u) { buildings.push({ x: d.x + u, z: d.z + 1.5, r: 7 }); });
        });
        var via = null; (hole.walls || []).forEach(function (w) { if (w.viaduct) via = w.viaduct; });
        var ice = null; (hole.walls || []).forEach(function (w) { if (w.glacier) ice = w.glacier; });
        var mix = woodsMix(hole);
        var density = (spec.density || 0.6) * mix.amount;
        var conifer = Math.max(0, Math.min(1, (spec.conifer === undefined ? 0.5 : spec.conifer) + mix.conifer));
        var lo = spec.h ? spec.h[0] : 3, hi = spec.h ? spec.h[1] : 5.5;
        var leaves = spec.leaf, mostlyGreen = leaves.filter(turned).length * 2 < leaves.length, wet = R.weather ? (R.weather.wet || 0) : 0;
        var lots = {}, count = 0, trees = [], tr;
        // Each tree's parts are kept together until the end, so a hole with
        // more than WOODS_MAX of them can be thinned evenly over the whole
        // wood rather than cut off along one side of the grid.
        /* No tree in a wood stands dead plumb: each leans a few degrees,
           off where it stands, the trunk and crown together (the crown is
           carried along the lean so it stays on its trunk). */
        var leanX, leanZ, rootY;
        function put(shape, colour, x, y, z, sx, sy, sz, yaw) {
            // root · lean · (up the trunk) · yaw · size
            _fm.makeRotationY(yaw);
            _fm.scale(_fs.set(sx, sy, sz));
            _fm.setPosition(0, y - rootY, 0);
            _fe.set(leanX, 0, leanZ, 'XYZ');
            _fl.makeRotationFromEuler(_fe);
            _fl.setPosition(x, rootY, z);
            tr.push({ s: shape, m: _fl.multiply(_fm).clone(), c: colour });
        }
        var gx, gz, x, z, h1, h2, h3, h4, d, s, y, n, want, th, cr, con, leaf, slope, far;
        for (gx = b.minX - reach; gx <= b.maxX + reach; gx += WOODS_STEP) {
            for (gz = b.minZ - reach; gz <= b.maxZ + reach; gz += WOODS_STEP) {
                h1 = treeHash(gx * 0.71 + 13.1, gz * 1.37 - 4.2);
                h2 = treeHash(gz * 0.67 - 2.9, gx * 1.19 + 8.8);
                x = gx + (h1 - 0.5) * WOODS_STEP * 0.9;
                z = gz + (h2 - 0.5) * WOODS_STEP * 0.9;
                d = DW.fenceDist(fences, x, z);
                // LEAN_REACH: how far a leaning crown can carry over its root.
                if (d < DW.countryLine(x, z) + WOODS_IN + LEAN_REACH + ((hole.woods && hole.woods.back) || 0)) continue;
                if (Math.hypot(x - tee.x, z - tee.z) < WOODS_TEE + LEAN_REACH) continue;
                if (P.waterAt(hole, x, z)) continue;
                if (via && Math.abs(z - via.z - via.d / 2) < via.d / 2 + 2.2) continue;
                if (ice && DW.onGlacier(ice, x, z, 3)) continue;
                if (hole.scenery && hole.scenery.lake && G3.lakeOff(hole.scenery.lake, x, z) > -6) continue;
                if (hole.outFields && P.inField(hole.outFields, x, z)) continue;
                if (R.creekAt && R.creekAt(x, z, 1.4)) continue;
                /* Stands and glades: a slow noise decides how thick the wood
                   is here, and a faster one breaks the edge of each stand so
                   no glade is a circle. */
                n = DW.surNoise(x * 0.045 - 21, z * 0.045 + 37) * 0.75 + DW.surNoise(x * 0.16 + 3, z * 0.16 - 11) * 0.25;
                want = density * Math.min(1, Math.max(0, (n - 0.3) * 3.2));
                // Real land round the course is wooded where it really is.
                if (land && (x < land.x0 || z < land.z0 || x > land.x1 || z > land.z1)) {
                    var lw = land.at(x, z, 0);
                    // Past where it lies true a full-size tree is a giant.
                    // On open fields they stand in groves: one here and one there reads as toys on a tray.
                    want = lw.kind === 0 || lw.k < 0.5 ? 0 : 0.45 * Math.max(0, Math.min(1, (n - 0.62) * 8)) * (1 - lw.wood) + lw.wood * (lw.gap < 16 ? 0.75 : 0.12);
                }
                h3 = treeHash(x * 3.11 + 1.7, z * 2.29 - 7.3);
                if (h3 >= want) continue;
                // Keep the added woodland clear of roofs and their yards.
                for (var bi = 0; bi < buildings.length; bi++) {
                    if (Math.hypot(x - buildings[bi].x, z - buildings[bi].z) < buildings[bi].r) break;
                }
                if (bi < buildings.length) continue;
                // On the ground wherever it is: the rough past the stakes,
                // the bank, or the plain.
                s = P.surfaceTop(hole, x, z);
                if (s) {
                    if (s.pad.kind !== 'rough' || s.pad.inlay || s.pad.oob || s.pad.stands) continue;
                    slope = Math.abs(P.padHeight(s.pad, x + 0.3, z) - s.y) +
                            Math.abs(P.padHeight(s.pad, x, z + 0.3) - s.y);
                    if (slope > 0.4) continue;
                    y = s.y;
                } else {
                    y = skirtAt(plan, theme, x, z);
                    if (y === null) y = R.groundAt ? R.groundAt(x, z) : theme.surroundY;
                    /* …or up the mountainside, where there is a range: the
                       forest climbs its lower slopes to the treeline and
                       leaves the faces too steep to hold a tree. */
                    var up = R.rangeAt ? R.rangeAt(x, z) : null;
                    if (up && up.y > y) {
                        if (up.y > up.tree + (h1 - 0.5) * 3) continue;
                        var u2 = R.rangeAt(x + 1, z), u3 = R.rangeAt(x, z + 1);
                        if (u2 && u3 && Math.abs(u2.y - up.y) + Math.abs(u3.y - up.y) > 1.3) continue;
                        y = up.y - 0.3;
                    }
                }
                y -= 0.1;
                h4 = treeHash(z * 1.91 - 3.3, x * 0.43 + 5.5);
                far = d > 14;
                th = lo + (hi - lo) * h4;
                cr = th * (0.24 + h1 * 0.1);
                con = treeHash(x - 0.7, z + 0.9) < conifer;
                leaf = leaves[Math.floor(h2 * leaves.length) % leaves.length];
                // Among green woods it is a maple or a cherry; in an autumn wood the conifers stay green.
                if (con && turned(leaf)) { if (mostlyGreen) con = false; else leaf = NEEDLES; }
                trees.push(tr = []);
                leanX = (treeHash(x * 0.61, z * 1.7) - 0.5) * 0.12;
                leanZ = (treeHash(z * 0.83, x * 1.3) - 0.5) * 0.12;
                rootY = y;
                /* One leaf-card tree a tree (v1.315.0), trunk and all, in one
                   of three shapes of each kind so a stand is not one tree
                   repeated; the far wood in the cheaper cut. */
                var vr = Math.floor(treeHash(x * 2.3 + 0.1, z * 1.9 - 0.4) * 3) % 3;
                if (con && spec.pine) put((far ? 'conF' : 'con') + vr, leaf, x, y - 0.05, z, th * 0.92, th * 1.18, th * 0.92, h2 * 6.28);
                else if (con) put((far ? 'conF' : 'con') + vr, leaf, x, y - 0.05, z, cr * 3.1, th * 1.15, cr * 3.1, h2 * 6.28);
                else put((far ? 'broF' : 'bro') + vr, leaf, x, y - 0.05, z, cr * 2.35, th * 0.92, cr * 2.35, h2 * 6.28);
            }
        }
        /* The wood on the far side of a lake (Åtvidaberg's): the grid stops at
           the water, and past it the land is a smooth sheet. Two rows of the
           cheap trees along the shore, wherever it is wooded, are its edge
           and its skyline. */
        if (land && hole.scenery && hole.scenery.lake) for (var ba = 0; ba < Math.PI * 2;) {
            var bx = Math.cos(ba), bz = Math.sin(ba), ex = land.exit(bx, bz), was = false, sh = null, br;
            for (br = ex; br < SHORE_FAR; br += 1) {
                sh = land.put(bx, bz, br, ex, 0);
                if (was && !sh.sunk) break;
                was = was || sh.sunk;
            }
            ba += Math.min(0.03, SHORE_STEP * (sh ? Math.max(0.4, sh.k) : 1) / Math.max(20, br));
            if (br >= SHORE_FAR || Math.max(sh.wood, land.put(bx, bz, br + 3, ex, 0).wood) < 0.5) continue;
            for (var row = 0; row < 2; row++) {
                h1 = treeHash(ba * 91.7 + row * 7.3, br * 0.31); h2 = treeHash(br * 0.73 - row * 3.1, ba * 57.1); h4 = treeHash(ba * 133.1 + 0.4, row + 2.7);
                d = br + (row * 1.5 + h1 * 0.9 - 1.5) * sh.k;
                x = land.x + bx * d; z = land.z + bz * d;
                var at = land.put(bx, bz, d, ex, 0);
                y = land.sheetY(hole.scenery.lake.y, at.dist, d) + 0.35 * row * at.k;
                th = (2.1 + 1.5 * h4) * at.k; cr = th * (0.26 + h1 * 0.08);
                con = h2 < conifer;
                leaf = con ? NEEDLES : leaves[Math.floor(h2 * 7919) % leaves.length];
                trees.push(tr = []); leanX = leanZ = 0; rootY = y;
                y -= 0.05;
                put((con ? 'conF' : 'broF') + Math.floor(h4 * 2.99), leaf, x, y, z,
                    con ? (spec.pine ? th * 0.92 : cr * 3.1) : cr * 2.35, con ? th * 1.15 : th * 0.92, con ? (spec.pine ? th * 0.92 : cr * 3.1) : cr * 2.35, h1 * 6.28);
            }
        }
        var every = Math.max(1, trees.length / WOODS_MAX), q;
        for (q = 0; q < trees.length; q += every) {
            trees[Math.floor(q)].forEach(function (part) { (lots[part.s] || (lots[part.s] = [])).push(part); });
            count++;
        }
        if (!count) return;
        // The near wood in the full cut, the far wood (past `far`) in the
        // cheap one (`lo`: fewer whorls and clumps where nobody can count them).
        var made = !G3.realHole(hole), lowQ = R.quality === 'low', shapes = {}, conKind = spec.pine ? 'scots' : 'conifer';
        for (var sv = 0; sv < 3; sv++) {
            shapes['con' + sv] = treeShape(conKind, sv, spec.pine ? 1 : lowQ);
            shapes['conF' + sv] = treeShape(conKind, sv, spec.pine ? 1 : true);
            shapes['bro' + sv] = treeShape('broadleaf', sv, lowQ);
            shapes['broF' + sv] = treeShape('broadleaf', sv, true);
        }
        var key, lot, mesh, mat, i, col = new THREE.Color(), hv;
        for (key in lots) {
            lot = lots[key];
            if (!lot.length) continue;
            var card = !!shapes[key].attributes.aLeaf, leafy = !!shapes[key].attributes.color;
            mat = card ? leafify(woodsMaterial(true, 0, made)) : woodsMaterial(leafy);
            if (card && made) barkify(mat, spec.pine && /^con/.test(key) ? 'pine' : 'oak', true);
            // Conifers are stiffer than broadleaves, as swayTrees has it.
            if (card) addSway(mat, /^con/.test(key) ? 0.025 : 0.04, 0.25);
            else if (leafy) addSway(mat, /^cone/.test(key) ? 0.012 : 0.02);
            if (made) DW.farAir(mat);
            var entries = [], _wp = new THREE.Vector3();
            for (i = 0; i < lot.length; i++) {
                _wp.setFromMatrixPosition(lot[i].m);
                // Each tree a shade of its own, so a stand is not one colour.
                /* …and a hue too: some a touch yellower, some bluer, the
                   way a real stand has young growth and old beside it. */
                hv = treeHash(i * 1.91 + 0.3, i * 0.53);
                col.setHex(lot[i].c).offsetHSL((hv - 0.5) * 0.05, (hv - 0.5) * 0.12, 0)
                    .multiplyScalar((0.86 + treeHash(i * 0.37, i * 1.13) * 0.24) * (1 - wet * 0.22));
                entries.push({ m: lot[i].m, x: _wp.x, y: _wp.y, z: _wp.z, c: col.clone() });
            }
            // Far surround woods (> 14 u past the boundary) stay out of the
            // shadow pass so mobile GPUs aren't burning alpha-tested depth
            // draws on distant backdrop trees.
            // Their shade is cast by the same tree with fewer and larger leaf
            // cards. Then one out of the picture is not drawn in it either.
            var lite = card && !lowQ && /^(bro|con)\d$/.test(key) && !(spec.pine && /^con/.test(key));
            if (lite) DW.castInstanced(castOnly(group, castWood(key), entries.length, true), entries, { yOff: 2.5, yRad: 5, padR: 4 });
            DW.buildInstancedChunks(group, shapes[key], mat, entries, 'woods-' + key, {
                castShadow: !lite && !/F\d$/.test(key), receiveShadow: true,
                depth: card ? leafDepth() : null, cell: 52, yOff: 2.5, yRad: 5, padR: 4
            });
        }
        R.woods = count;
    }

    /* The rest of a real course's own wood. The bake's trees, which are solid,
       are spent within some ten units of play; past them the land inside the
       property was bare hills. These stand where the laser found crowns
       (`hole.wood`), thinner with distance, and join the bake's in the pools
       that draw a far tree in a few dozen triangles (buildPineLOD). Off play
       they cast no shadow: the wood's floor is painted dark as it is. */
    var INNER = { step: 1.5, near: 18, thin: 0.17, most: 3000 };
    function innerWoods(hole, group) {
        if (!hole.wood || !R.pinePool || !R.birchPool || !hole.scenery) return;
        var W = DW.woodGrid(hole.wood), sc = hole.scenery, taken = {}, out = [], fill = [], open = openGround(sc), firs = coniferShare(sc.trees, W);
        sc.trees.forEach(function (t) { taken[Math.floor((t.x + t.w / 2) / INNER.step) + ',' + Math.floor((t.z + t.d / 2) / INNER.step)] = 1; });
        // From the nearest hole of the whole property: the trees are built once for all of them.
        // A dogleg goes by its corner: the straight line to the cup runs through the wood it bends round.
        var legs = [];
        // The wood map has the laser's hits on a wind turbine's blades as crowns.
        var mills = (hole.decor || []).filter(function (q) { return q.kind === 'turbine'; });
        sc.tees.forEach(function (t) {
            if (t.aim) legs.push([t.x, t.z, t.aim.x, t.aim.z], [t.aim.x, t.aim.z, t.cx, t.cz]);
            else legs.push([t.x, t.z, t.cx, t.cz]);
        });
        function off(x, z) {
            return Math.sqrt(legs.reduce(function (o, l) {
                var dx = l[2] - l[0], dz = l[3] - l[1], k = Math.max(0, Math.min(1, ((x - l[0]) * dx + (z - l[1]) * dz) / (dx * dx + dz * dz || 1e-6))), a = l[0] + dx * k - x, b = l[1] + dz * k - z;
                return Math.min(o, a * a + b * b);
            }, 1e9));
        }
        for (var i = 1; i * INNER.step < sc.w - 2; i++) for (var j = 1; j * INNER.step < sc.d - 2; j++) {
            var h1 = treeHash(i * 0.71 + 13.1, j * 1.37 - 4.2), h2 = treeHash(j * 0.67 - 2.9, i * 1.19 + 8.8);
            var x = (i + 0.1 + 0.8 * h1) * INNER.step, z = (j + 0.1 + 0.8 * h2) * INNER.step;
            if (!W.v[Math.round(z / W.d) * W.nx + Math.round(x / W.d)]) continue;
            var h3 = treeHash(x, z * 0.7), d = off(x, z);
            if (d < 6) continue;
            if (h3 > (d < INNER.near ? 0.55 : INNER.thin)) {
                if (d > CANOPY.from && !taken[i + ',' + j] && !open(x, z) && !mills.some(function (q) { return Math.hypot(q.x - x, q.z - z) < q.w + 0.5; })) fill.push([x, z, h1, h2]);
                continue;
            }
            var close = 0;
            for (var a = -1; a <= 1 && !close; a++) for (var b = -1; b <= 1; b++) if (taken[(i + a) + ',' + (j + b)]) close = 1;
            if (close || mills.some(function (q) { return Math.hypot(q.x - x, q.z - z) < q.w + 0.5; }) || sc.houses.some(function (q) { return Math.hypot(q[0] - x, q[1] - z) < q[2] / 2 + 1; })) continue;
            out.push([d, x, z, h1, h2]);
        }
        out.sort(function (a, b) { return a[0] - b[0]; });
        out.slice(0, sc.woods || INNER.most).forEach(function (q) {
            var d0 = q[0], x = q[1], z = q[2], a = q[3], b = q[4], g = P.surfaceTop(hole, x, z), h = 2.5 + 1.5 * b;
            if (!g || g.pad.kind !== 'rough' || drowned(hole, x, z, g.y)) return;
            if (treeHash(z, x) < firs(x, z)) R.pinePool.push({
                far: d0 > 12 ? a : 0, x: x, y: g.y, z: z, yaw: b * 6.283, v: Math.floor(a * 6) & 1, h: h, pScale: 1, pineW: Math.max(1.35, h * (0.44 + b * 0.12)), pineH: h * (0.56 + a * 0.10),
                crownY: g.y + h * (0.44 - a * 0.06), color: (R.surf.pineLeaves[Math.floor((a * 7 + b * 3) * 3) % 3] || R.surf.pineLeaf).color
            });
            else R.birchPool.push({ far: d0 > 12 ? a : 0, x: x, y: g.y, z: z, yaw: b * 6.283, v: Math.floor(a * 6) & 1, h: h * 0.9, bScale: h * 0.32, bW: h * 0.47, bH: h * 0.58, crownY: g.y + h * 0.56 });
        });
        fillCanopy(hole, group, fill, firs);
    }

    /* A real wood is closed: from a tee there is no ground to be seen in it.
       The trees above are too dear to stand that thick, so behind them every
       empty cell of the wood gets a plain crown of leaf cards, 34 triangles,
       dark at the foot, lower than the trees round it and without a shadow.
       They start CANOPY.from units off the line of play, and are drawn in
       squares of CANOPY.cell: at 40 an iPad had 54 draws of them on Åda 1, at
       60 it has 28; at 80 a phone draws too many it cannot see. */
    var CANOPY = { from: 9, cell: 40, fade: [16, 30] };
    // physics.waterAt answers for the whole box round a lake, its wooded slopes too: under water is below its level.
    function drowned(hole, x, z, y) { var w = P.waterAt(hole, x, z); return !!w && y < w.y + 0.04; }
    // Whether something keeps the wood open at a point: a path, a house, a power line.
    function openGround(sc) {
        var hit = {}, C = 1;
        function along(ax, az, bx, bz, r) {
            for (var n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.5) || 1, k = 0; k <= n; k++) {
                var x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
                for (var i = Math.round((x - r) / C); i <= Math.round((x + r) / C); i++) for (var j = Math.round((z - r) / C); j <= Math.round((z + r) / C); j++) hit[i + ',' + j] = 1;
            }
        }
        (sc.paths || []).forEach(function (p) {
            for (var k = 0; k + 3 < p[2].length; k += 2) along(p[2][k], p[2][k + 1], p[2][k + 2], p[2][k + 3], p[0] / 2 + 0.7);
        });
        (sc.poles || []).forEach(function (p, k, all) { if (k) along(all[k - 1][0], all[k - 1][1], p[0], p[1], 3); });
        sc.houses.forEach(function (q) { along(q[0], q[1], q[0], q[1], q[2] / 2 + 1.2); });
        return function (x, z) { return hit[Math.round(x / C) + ',' + Math.round(z / C)]; };
    }
    // The share of conifers at a point: the photo's word, or as the bake's own trees round it have it.
    function coniferShare(trees, W) {
        if (W.firs) return function (x, z) { return W.firs[Math.round(z / W.d) * W.nx + Math.round(x / W.d)] ? 0.92 : 0.1; };
        var C = 14, near = {}, all = [0, 0];
        trees.forEach(function (t) {
            var k = Math.floor(t.x / C) + ',' + Math.floor(t.z / C), q = near[k] || (near[k] = [0, 0]), fir = t.pine || t.spruce ? 1 : 0;
            q[0] += fir; q[1]++; all[0] += fir; all[1]++;
        });
        var mean = all[1] ? all[0] / all[1] : 0.8;
        return function (x, z) {
            var q = near[Math.floor(x / C) + ',' + Math.floor(z / C)] || [0, 0];
            return (q[0] + mean * 6) / (q[1] + 6);
        };
    }
    function fillCanopy(hole, group, cells, firs) {
        if (!group || !cells.length) return;
        var geo = [0, 1, 2, 3].map(function (v) { return fillTree(v); }), far = [0, 1, 2, 3].map(function (v) { return fillTree(v, false, true); }), mats = [0, 1].map(function (t) { return woodFade(leafify(woodsMaterial(true, 8)), t); });
        var lots = {}, c = new THREE.Color(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3();
        cells.forEach(function (f) {
            var x = f[0], z = f[1], g = P.surfaceTop(hole, x, z);
            if (!g || g.pad.kind !== 'rough' || drowned(hole, x, z, g.y)) return;
            var kind = (treeHash(z, x) < firs(x, z) ? 0 : 2) + (Math.floor(x / CANOPY.cell) + Math.floor(z / CANOPY.cell) & 1), key = kind + ':' + Math.floor(x / CANOPY.cell) + ',' + Math.floor(z / CANOPY.cell);
            var lot = lots[key] || (lots[key] = { kind: kind, at: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] });
            lot.at.push([x, g.y, z, f[2], f[3]]);
            [x, g.y, z].forEach(function (v, k) { lot.lo[k] = Math.min(lot.lo[k], v); lot.hi[k] = Math.max(lot.hi[k], v); });
        });
        Object.keys(lots).forEach(function (key) {
            var lot = lots[key], mesh = new THREE.InstancedMesh(geo[lot.kind], mats[0], lot.at.length), afar = new THREE.InstancedMesh(far[lot.kind], mats[1], lot.at.length);
            lot.at.forEach(function (t, i) {
                var h = lot.kind > 1 ? 2 + 0.9 * t[4] : 2.5 + 1.5 * t[4], w = lot.kind > 1 ? 2 * (0.85 + 0.35 * t[3]) : h * (0.42 + 0.12 * t[3]);
                m.compose(at.set(t[0], t[1], t[2]), q.setFromAxisAngle(up, t[3] * 6.283), size.set(w, h, w));
                mesh.setMatrixAt(i, m);
                var leaf = lot.kind > 1 ? (t[3] > 0.5 ? R.surf.birchLeaf : R.surf.leaf[0]) : R.surf.pineLeaves[Math.floor(t[3] * 3) % 3];
                mesh.setColorAt(i, c.copy(leaf.color).multiplyScalar((lot.kind > 1 ? 0.8 : 0.68) + 0.3 * t[4]));
            });
            afar.instanceMatrix = mesh.instanceMatrix;
            afar.instanceColor = mesh.instanceColor;
            var a = lot.lo, b = lot.hi, r = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 2 + 3;
            [mesh, afar].forEach(function (m, t) {
                m.name = 'canopy';
                m.castShadow = false; m.receiveShadow = false;
                m.frustumCulled = false;
                group.add(m);
                // Four units of slack: the list is gone through once the camera has moved three.
                DW.registerCull(m, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 1.5, (a[2] + b[2]) / 2, r, t ? { shadow: false, maxDist: 0, from: CANOPY.fade[0] - 4 } : { shadow: false, maxDist: 0, to: CANOPY.fade[1] + 4 });
            });
        });
    }

    /* A coconut palm, one unit tall: a ringed trunk as thick at the foot as
       the ball meets it, bowed from half way up, and fronds that arch out of
       the top with their leaflets hanging off both sides. All of it is
       geometry (no cut-out card), so its shadow is a palm's too: cast by a
       lighter one with broad leaflets (`cast`), or the thin ones fall between
       the points of the sun's map and leave a speckle on the sand. */
    var _palmMat = null;
    function palmMat() {
        return _palmMat || (_palmMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    }
    function palmShape(seed, foot, lo, cast) {
        var key = 'palm' + seed + ':' + foot + (cast ? 'c' : lo ? 'l' : 'h');
        if (_treeCache[key]) return _treeCache[key];
        var rnd = tseed(seed * 31 + 7), pos = [], nor = [], col = [], i, j, k;
        var V = function (x, y, z) { return new THREE.Vector3(x, y, z); }, UP = V(0, 1, 0);
        function put(p, n, c, s) { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(c[0] * s, c[1] * s, c[2] * s); }
        var bow = 0.10 + rnd() * 0.10, H = 0.80, SIDES = lo ? 6 : 9, RINGS = lo ? 7 : 16, bark = [0.36, 0.27, 0.19];
        function spine(t) { return V(bow * t * t * t, H * t, 0); }
        function ring(t, a, wide) {
            var r = foot * (0.62 + 0.38 * Math.pow(1 - t, 3)) * wide, q = spine(t);
            return V(q.x + Math.cos(a) * r, q.y, q.z + Math.sin(a) * r);
        }
        for (i = 0; i < RINGS; i++) for (j = 0; j < SIDES; j++) {
            // Every ring is the scar of an old frond: wide and pale on top, narrow and dark under it.
            var t0 = i / RINGS, t1 = (i + 1) / RINGS, a0 = j / SIDES * 6.2832, a1 = (j + 1) / SIDES * 6.2832;
            var c = [ring(t0, a0, 0.93), ring(t0, a1, 0.93), ring(t1, a1, 1.04), ring(t1, a0, 1.04)];
            var n0 = V(Math.cos(a0), 0, Math.sin(a0)), n1 = V(Math.cos(a1), 0, Math.sin(a1)), nn = [n0, n1, n1, n0], ss = [0.62, 0.62, 1.12, 1.12];
            [0, 2, 1, 0, 3, 2].forEach(function (q) { put(c[q], nn[q], bark, ss[q]); });
        }
        var crown = spine(1), N = lo ? 11 : 17, ST = lo ? 9 : 17;
        for (k = 0; k < N; k++) {
            // The young ones stand up in the middle, the old hang round the outside; the last two are dead.
            var age = k / (N - 1), dead = k > N - 3, az = k * 2.39996 + rnd() * 0.4;
            var rise = dead ? -0.9 : 1.25 - 1.35 * age + (rnd() - 0.5) * 0.2, len = (dead ? 0.30 : 0.40 + 0.10 * Math.sin(age * 3.1)) * (0.92 + rnd() * 0.16);
            var out = V(Math.cos(az), 0, Math.sin(az)), side = V(-out.z, 0, out.x), at = crown.clone().addScaledVector(out, foot * 0.35), el = rise;
            var leaf = dead ? [0.42, 0.30, 0.14] : [0.17 + 0.09 * (1 - age), 0.40 + 0.08 * (1 - age), 0.12], rib = dead ? [0.4, 0.3, 0.17] : [0.42, 0.48, 0.18];
            var twist = (rnd() - 0.5) * 0.5;
            for (i = 0; i < ST; i++) {
                var t = i / ST, dir = out.clone().multiplyScalar(Math.cos(el)).addScaledVector(UP, Math.sin(el));
                var next = at.clone().addScaledVector(dir, len / ST), over = side.clone().cross(dir).multiplyScalar(-1).normalize();
                if (over.y < 0 && !dead) over.multiplyScalar(-1);
                var w0 = 0.007 * (1.1 - t), w1 = 0.007 * (1.1 - t - 1 / ST);
                var A = at.clone().addScaledVector(side, -w0), B = at.clone().addScaledVector(side, w0), C = next.clone().addScaledVector(side, w1), D = next.clone().addScaledVector(side, -w1);
                [A, B, C, A, C, D].forEach(function (q) { put(q, over, rib, 1); });
                if (t > 0.12) for (j = -1; j < 2; j += 2) {
                    // Longest a third of the way out, short at the tip, hanging more the older the frond.
                    var L = len * 0.40 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + 0.80 * t)), 0.7) * (0.9 + rnd() * 0.2);
                    var hang = 0.30 + 0.55 * age + rnd() * 0.18 + twist * j * 0.5;
                    var ld = side.clone().multiplyScalar(j).addScaledVector(dir, 0.55 + 0.7 * t).addScaledVector(over, 0.28 - hang).normalize();
                    var wide = len / ST * (cast ? 1.9 : lo ? 0.62 : 0.50), mid = at.clone().addScaledVector(ld, L * 0.42).addScaledVector(UP, L * 0.03);
                    var tip = at.clone().addScaledVector(ld, L).addScaledVector(UP, -L * (0.16 + 0.2 * age));
                    var M0 = mid.clone().addScaledVector(dir, -wide * 0.5), M1 = mid.clone().addScaledVector(dir, wide * 0.5);
                    var ln = over.clone().addScaledVector(side, j * 0.45).addScaledVector(UP, 0.35).normalize(), tone = 0.82 + rnd() * 0.34;
                    put(at, ln, leaf, tone * 0.62); put(M0, ln, leaf, tone); put(M1, ln, leaf, tone);
                    put(M0, ln, leaf, tone); put(tip, ln, leaf, tone * 1.3); put(M1, ln, leaf, tone);
                }
                at = next;
                el -= (1.5 + 0.9 * age) / ST * (0.45 + 1.1 * t);
                if (dead) el = Math.max(el, -1.45);
            }
        }
        // Coconuts in the crook of the fronds.
        for (k = 0; k < (lo ? 0 : 5); k++) {
            var nut = new THREE.IcosahedronGeometry(0.026, 1), np = nut.attributes.position, na = k * 1.3 + seed;
            for (i = 0; i < np.count; i++) {
                var o = V(np.getX(i), np.getY(i) * 1.15, np.getZ(i));
                put(o.clone().add(V(crown.x + Math.cos(na) * foot * 0.85, crown.y - 0.028, crown.z + Math.sin(na) * foot * 0.85)), o.clone().normalize(), k % 2 ? [0.30, 0.34, 0.12] : [0.32, 0.22, 0.12], 1);
            }
            nut.dispose();
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        return (_treeCache[key] = g);
    }

    /* A tree.

       The solid part of it is the trunk and only the trunk — courses.js says
       why — so everything above the first metre is free to be as big as it
       looks. What it is *not* is a billboard: a course seen from the overview
       and from the ball's own eyeline in the same round has no view a flat
       sheet survives. Its crown is a leaf-card tree (leafAtlas), many small
       cards round a solid core, which holds up from every side.

       Every dimension is shaken out of where the tree stands, so a treeline is
       a treeline rather than a row of identical bollards, and it is the same
       treeline every time the hole is built. Half of them are conifers, which
       is one `if` for twice the wood. */
    function treeHash(x, z) {
        var n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
        return n - Math.floor(n);
    }

    var SHRUB_H = 1.25;
    function addTree(group, wall) {
        if (P.youngPine(wall)) wall = Object.assign({}, wall, { pine: false, spruce: true, young: true });
        var B = P.wallBox(wall, 0);
        /* A palm, on the keys (palmShape), stood on the ground the trunk is
           seated in (`seat` below its base) and turned and sized off where it
           stands. It leans from its foot in the wind, which is how a palm
           moves. The trunk the ball hits is the wall, as for any tree. */
        if (wall.palm) {
            var ph = treeHash(B.cx, B.cz), tall = wall.h * (1.05 + ph * 0.3);
            var pivot = new THREE.Group();
            pivot.position.set(B.cx, B.base + (wall.seat === undefined ? 0.4 : wall.seat), B.cz);
            pivot.rotation.y = ph * 6.283;
            var kin = Math.floor(ph * 97) % 4, foot0 = Math.round(B.hw * P.TRUNK / tall * 100) / 100;
            var pm = new THREE.Mesh(palmShape(kin, foot0, R.quality === 'low'), palmMat());
            pm.scale.setScalar(tall);
            pm.castShadow = !R.castTrees;
            pm.receiveShadow = true;
            if (R.castTrees) castTree('palm|' + kin + '|' + foot0, B.cx, pivot.position.y, B.cz, pivot.rotation.y, tall, tall, tall);
            pivot.add(pm);
            group.add(pivot);
            (R.canopies || (R.canopies = [])).push({ g: pivot, k: 0.042, ph: ph * 9.7, x: B.cx, z: B.cz });
            return;
        }
        var a = treeHash(B.cx, B.cz), b = treeHash(B.cz * 1.7, B.cx * 0.9);
        var trunkR = Math.max(B.hw, B.hd) * 0.55;
        // Tall enough to look like a tree from the ball, which is lower down
        // than the collision box needs to be: the wall stops the ball, the
        // canopy stops the player thinking the hole is open there.
        var conChance = R.surf && R.surf.conifer !== undefined ? R.surf.conifer : 0.5;
        var isCon = wall.spruce || !wall.fir && !wall.birch && !wall.pine && !wall.oak && a < conChance;
        var isBroad = !wall.fir && !wall.pine && !isCon;
        var h = wall.h * (wall.pine || wall.spruce ? (0.95 + a * 0.25) : (1.05 + a * 0.5)) * (isBroad ? 0.78 : 1);
        var crown = Math.max(B.hw, B.hd) * (2.6 + b * 1.1);
        /* What the scan found low and broad on a real course is a shrub, leaves
           down to the grass and about as wide as it is high (v1.638.0). As a
           tree it kept a grown one's crown on a stem of two metres: a flat mat
           six metres across, a wood of ivy at Äppelgården 4. */
        var shrub = wall.still && isBroad && !wall.birch && !wall.crown && !wall.bent && wall.h < SHRUB_H && R.castTrees && !R.crownsTogether;
        if (shrub) crown = h * (1 + b * 0.35);
        var leaf = R.surf.leaf[a < 0.5 ? 0 : 1];
        if (isCon && R.theme && R.theme.leaf && turned(R.theme.leaf[a < 0.5 ? 0 : 1])) leaf = R.surf.fir;

        // The trunk stands still, with every other trunk on the hole (stand).
        /* …and drawn at the foot exactly as thick as the ball meets it
           (physics.isTrunk): what you see is what you can play round. */
        if (P.isTrunk && P.isTrunk(wall)) trunkR = B.hw * P.TRUNK / 1.15;
        var lo = R.quality === 'low';
        /* A Scots pine (`pine`, Svegs GK): tall slender bare trunk with smooth
           charcoal-to-cinnamon bark transition, deadwood stubs and upper limbs,
           so neighbouring fairways remain visible between the trunks. */
        if (wall.pine) {
            var pVar = Math.floor(a * 6) % 3;
            var pScale = (trunkR * 0.48) / 0.032;
            var pineW = Math.max(1.35, h * (0.44 + b * 0.12));
            var pineH = h * (0.56 + a * 0.10);
            var crownY = B.base + h * (0.44 - a * 0.06);
            var pLeaf = R.surf.pineLeaves[Math.floor((a * 7 + b * 3) * 3) % 3] || R.surf.pineLeaf;
            // Static thicket Scots pines route into the 3-tier camera-distance
            // InstancedMesh LOD manager (buildPineLOD / updateLOD) so distant
            // pines drop to 44-tri mid and 28-tri non-shadow impostors.
            if (wall.still && R.pinePool) {
                R.pinePool.push({
                    x: B.cx, y: B.base, z: B.cz, yaw: b * 6.283, v: pVar & 1,
                    h: h, pScale: pScale, pineW: pineW, pineH: pineH, crownY: crownY,
                    color: pLeaf.color
                });
                return;
            }
            DW.stand(group, scotsTrunkShape(pVar, lo ? 1 : 0), R.surf.pineBark,
                B.cx, B.base, B.cz, 0, b * 6.283, 0, pScale, h, pScale);
        } else if (wall.birch) {
            /* Silver birch (Home Turf): dark fissured base, papery white stem
               and ascending forked limbs. */
            var bVar = Math.floor(a * 6) % 3;
            var bScale = Math.min(trunkR * 0.42 / 0.042, h * 0.36);
            if (wall.still && R.birchPool) {
                var bW0 = Math.max(crown * 1.45, h * 0.52);
                var bH0 = Math.max(crown * 1.85, h * 0.64);
                R.birchPool.push({
                    x: B.cx, y: B.base, z: B.cz, yaw: b * 6.283, v: bVar & 1,
                    h: h, bScale: bScale, bW: bW0, bH: bH0, crownY: B.base + h * 0.62, bent: wall.bent
                });
                return;
            }
            DW.stand(group, birchTrunkShape(bVar, lo), R.surf.birchBarkVC,
                B.cx, B.base, B.cz, 0, b * 6.283, 0, bScale, h, bScale);
        } else {
            // A spruce's is lost among its boughs, and its top is all needles.
            var stem = wall.spruce || shrub ? h * 0.5 : h, foot = trunkR * 1.15, sk = isCon || wall.fir ? (R.crownsTogether && !wall.spruce ? 'post' : 'straight') : 'broad';
            if (sk !== 'broad') DW.stand(group, stemShape(sk, 0, lo, 0, 0), R.surf.trunkBark, B.cx, B.base, B.cz, 0, b * 6.283, 0, foot, stem, foot);
            if (R.castTrees) castTree('stem', B.cx, B.base, B.cz, b * 6.283, foot, stem, foot, wall.bent && bend(wall.bent, new THREE.Vector3(), new THREE.Vector3(), b * 6.283, 1).q);
            // Its foot is drawn on a real course (render-roots.js), but for a spruce's, which its boughs cover.
            if (R.stems && (wall.still || R.crownsTogether) && !wall.spruce && !wall.bent) R.stems.push({ x: B.cx, z: B.cz, kind: 'oak', stem: STEM[sk].map(function (q) {
                return { x: B.cx, y: B.base + h * q[0], z: B.cz, r: foot * q[1] };
            }) });
        }

        // Its foot, for the shade there (render-figure.js): how thick, and how high it is bare.
        if (R.trunkFeet) R.trunkFeet.push({ x: B.cx, y: B.base, z: B.cz, r: trunkR * (wall.pine || wall.birch ? 0.45 : 1.1), h: h * 0.42, crown: crown });

        var top = B.base + h;
        var i, mesh, geo, plainLeaf;
        /* The crown hangs off a pivot at the top of the trunk rather than
           being placed in the world, so the wind can lean it (swayTrees) and
           it bends where a tree bends — not about its own middle, which is a
           ball of leaves wobbling on a stick. Positions below are relative to
           that pivot. */
        var crownAt = new THREE.Group();
        crownAt.position.set(B.cx, top - crown * 0.4, B.cz);
        group.add(crownAt);
        var lift = crown * 0.4;
        /* Every crown is a leaf-card tree (v1.337.0, the owner: "I think we
           move only to the new tree model, it looks so much better"): the
           same models as the woods behind it, its crown hung on the pivot. */
        if (wall.pine) {
            /* Boreal Scots pine crown: tall, slender tiered needle sprays
               starting ~50% up the bare trunk and tapering to a tufted top,
               varied across three pine greens so stands read with depth. */
            plainLeaf = R.surf.pineLeaves[Math.floor((a * 7 + b * 3) * 3) % 3] || R.surf.pineLeaf;
            mesh = new THREE.Mesh(treeShape('scots', Math.floor(a * 6) % 3, lo, true), cardLeaf(plainLeaf));
            var pineW = Math.max(2.15, h * (0.64 + b * 0.16));
            var pineH = h * (0.54 + a * 0.07);
            mesh.scale.set(pineW, pineH, pineW);
            mesh.position.set(0, (B.base + h * (0.50 - b * 0.03)) - crownAt.position.y, 0);
            mesh.rotation.y = b * 6.283;
        } else if (wall.birch) {
            /* Weeping silver birch crown: tall airy teardrop silhouette of
               dappled light-olive foliage above the white forked stems. */
            plainLeaf = R.surf.birchLeaf;
            mesh = new THREE.Mesh(treeShape('birch', Math.floor(a * 6) % 3, lo, true), cardLeaf(plainLeaf));
            var bW = Math.max(crown * 1.45, h * 0.56);
            var bH = Math.max(crown * 1.85, h * 0.62);
            mesh.scale.set(bW, bH, bW);
            mesh.position.set(0, (B.base + h * 0.66) - crownAt.position.y, 0);
            mesh.rotation.y = b * 6.283;
        } else if (wall.fir) {
            /* A mountain fir (courses.tree `fir`): a conifer of bough cards
               drawn narrow and dark, in the envelope the four-skirt spire it
               replaced had — its lowest whorl `spire` out from the trunk at
               the old skirt's height, its point at the old point — so the
               octagon portals.fir stands under it is still the skirt drawn.
               The model's whorls hang to 0.09 under its foot and reach 0.38
               out; its point is 1.04 up. */
            var spire = crown * 0.82, foot = lift - h * 0.42 - spire * 0.75, tall = spire * 3.66 / 1.13;
            plainLeaf = R.surf.fir;
            mesh = new THREE.Mesh(treeShape('conifer', Math.floor(b * 3), lo, true), cardLeaf(plainLeaf));
            mesh.scale.set(spire / 0.38, tall, spire / 0.38);
            mesh.position.set(0, foot + 0.09 * tall, 0);
            mesh.rotation.y = a * 6.283;
        } else if (isCon) {
            // A conifer, from 1.4 crowns under the top of the trunk to 1.4 over it.
            plainLeaf = wall.young ? R.surf.pineLeaves[Math.floor((a * 7 + b * 3) * 3) % 3] || R.surf.pineLeaf : leaf;
            mesh = new THREE.Mesh(treeShape('conifer', Math.floor(b * 3), lo, true), cardLeaf(plainLeaf));
            mesh.scale.set(crown * 2.9, crown * 2.8, crown * 2.9);
            mesh.position.set(0, lift - crown * 1.4, 0);
            mesh.rotation.y = a * 6.283;
            if (wall.spruce) {
                // Green down to the grass, and slimmer the taller it is.
                var skirt = wall.crown || Math.min(h * ((wall.young ? 0.62 : 0.5) + b * 0.12), 1.7);
                mesh.geometry = fillTree(Math.floor(b * 7) & 1, !lo);
                mesh.scale.set(skirt * 0.86, h * 1.08, skirt * 0.86);
                mesh.position.y = B.base - crownAt.position.y + (wall.seat || 0) * 0.5 - h * 0.02;
            }
        } else if (shrub) {
            plainLeaf = b > 0.62 ? (R.surf.leafWarm || leaf) : leaf;
            mesh = new THREE.Mesh(bushShape(Math.floor(a * 6) % 3, lo), cardLeaf(plainLeaf));
            mesh.scale.set(crown * 0.66, h * 0.84, crown * 0.66);
            mesh.position.y = B.base - crownAt.position.y + (wall.seat || 0);
            mesh.rotation.y = b * 6.283;
        } else {
            /* A broadleaf. A third of them in the theme's warm green (the
               round trees' colour before the cards), so a stand still reads
               as several kinds and the autumn course keeps its third colour. */
            plainLeaf = wall.birch ? R.surf.birchLeaf : b > 0.62 ? (R.surf.leafWarm || leaf) : leaf;
            mesh = new THREE.Mesh(treeShape('broadleaf', Math.floor(a * 6) % 3, lo, true), cardLeaf(plainLeaf));
            mesh.scale.setScalar(crown * 2.05);
            mesh.position.set(0, lift - crown * 0.25, 0);
            if (R.theme && R.theme.fullCrown) {
                /* An oak at the edge of a wood is in leaf nearly to the
                   ground (the owner's photos of Landeryd): the same crown,
                   drawn down over the trunk, though
                   not so far that a camera behind a tee stands in it. */
                var full = Math.max(crown * 2.05, h * 0.74);
                mesh.scale.set(Math.max(crown * 2.05, h * 0.56), full, Math.max(crown * 2.05, h * 0.56));
                mesh.position.y = lift + crown * 0.1 - full * 0.5;
            }
            if (wall.crown) {
                // A round park tree whose width a photo gave (courses.tree).
                mesh.scale.set(wall.crown, h * 0.84, wall.crown);
                mesh.position.y = lift - h * 0.4;
            }
            mesh.rotation.y = b * 6.283;
            /* Its stem forks just under the crown and the limbs end inside it.
               At one height for every tree they stood out bare under a small
               crown on a tall stem (Båstad 8). In steps, to share the shapes. */
            // A combed crown lies to one side of its stem's top, so that ends lower, inside it.
            var stemH = wall.bent ? Math.min(h, Math.max(h * 0.2, crownAt.position.y + mesh.position.y + mesh.scale.y * 0.06 - B.base)) : h;
            var under = (crownAt.position.y + mesh.position.y - mesh.scale.y * 0.34 - B.base) / stemH;
            var fork = Math.round(Math.min(0.8, Math.max(0.3, under)) * 20) / 20;
            var reach = Math.max(1, Math.min(5, Math.round(mesh.scale.x * 0.34 / (trunkR * 1.15))));
            if (wall.bent) {
                mesh.geometry = combed(Math.floor(a * 6) % 3, lo);
                mesh.rotation.y = Math.atan2(-wall.bent[1], wall.bent[0]);
            }
            var st = wall.bent ? bend(wall.bent, new THREE.Vector3(), new THREE.Vector3(), b * 6.283, 1) : { x: 0, y: b * 6.283, z: 0 };
            DW.stand(group, stemShape('broad', Math.floor(a * 6) % 3, lo, fork, reach), R.surf.trunkBark,
                B.cx, B.base, B.cz, st.x, st.y, st.z, trunkR * 1.15, stemH, trunkR * 1.15);
        }
        mesh.castShadow = true;
        mesh.customDepthMaterial = leafDepth();
        crownAt.add(mesh);
        /* A tree in a thicket (courses.forest `still`) is batched by standAll
           for draw-call efficiency and sways in the vertex shader (`cardLeafSway`,
           `aSway`) so whole stands move gently with the wind at zero CPU cost.
           So is every crown of a made-up long hole: hung one by one, each was
           a draw in the picture and one in the shadow map, ninety on Blossom 5. */
        if ((wall.still || R.crownsTogether) && R.standing) {
            var stillMat = cardLeafSway(plainLeaf, (isCon || wall.fir || wall.pine) ? 0.028 : 0.042);
            var swayBase = B.base + h * 0.15;
            crownAt.children.slice().forEach(function (m) {
                var at = crownAt.position.clone().add(m.position), turn = m.rotation;
                if (wall.bent) { turn = bend(wall.bent, new THREE.Vector3(B.cx, B.base, B.cz), at, m.rotation.y, 0.5); at = turn.p; }
                DW.stand(group, m.geometry, stillMat, at.x, at.y, at.z, turn.x, turn.y, turn.z,
                    m.scale.x, m.scale.y, m.scale.z, swayBase);
                if (R.castTrees) castTree(shrub ? 'shrub' : wall.pine ? 'scots' : wall.birch ? 'birch' : isCon || wall.fir ? (lo ? 'conifer' : 'conifer|' + Math.floor(b * 3)) : lo ? 'broadleaf' : 'broadleaf|' + Math.floor(a * 6) % 3,
                    at.x, at.y, at.z, m.rotation.y, m.scale.x, m.scale.y, m.scale.z, turn.q);
            });
            group.remove(crownAt);
            return;
        }
        // Conifers are stiffer than broadleaves, and every tree has a beat of
        // its own, off where it stands.
        (R.canopies || (R.canopies = [])).push({
            g: crownAt, k: (isCon || wall.fir || wall.pine) ? 0.045 : 0.068,
            ph: (a + b) * 9.7, x: B.cx, z: B.cz
        });
    }

    /* ── camera-distance LOD for static Scots pines, birches & grass shells ──

       Two full-silhouette tree tiers with complementary GPU screen-door
       cross-fade (Interleaved Gradient Noise) measured from a forward-looking
       shot corridor [uLodA, uLodB] rather than a single camera point:
         - Active fairway / driver flight corridor stays LOD 0 well ahead of
           the camera (~78–96 u downrange), so trees lining the landing zone
           are already detailed before the ball arrives.
         - Beyond rIn (52 u from the corridor; 34 u on Low), LOD 0 dissolves
           smoothly into LOD 1 across a 20 u (~110 m) band updated every frame
           on the GPU — zero popping, zero alpha-sorting artifacts, zero shadow
           pops (their shade is not theirs to cast: castOnly).
       Grass shells use the separate distance and quality limits in lodProfile. */
    var LOD_U = {
        a: { value: new THREE.Vector2(0, 0) },
        b: { value: new THREE.Vector2(0, 0) },
        band: { value: new THREE.Vector2(52, 72) },
        over: { value: 0 }
    };

    function addLodFade(mat, tier) {
        var prev = mat.onBeforeCompile;
        mat.onBeforeCompile = function (sh) {
            if (prev) prev(sh);
            sh.uniforms.uLodA = LOD_U.a;
            sh.uniforms.uLodB = LOD_U.b;
            sh.uniforms.uLodBand = LOD_U.band;
            sh.uniforms.uLodOver = LOD_U.over;
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', [
                    '#include <common>',
                    'uniform vec2 uLodA, uLodB, uLodBand;',
                    'uniform float uLodOver;',
                    'varying float vLodT;'
                ].join('\n'))
                .replace('#include <begin_vertex>', [
                    '#include <begin_vertex>',
                    '#ifdef USE_INSTANCING',
                    'vec2 lOrig = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz;',
                    '#else',
                    'vec2 lOrig = modelMatrix[3].xz;',
                    '#endif',
                    'vec2 lAB = uLodB - uLodA;',
                    'float lL2 = dot(lAB, lAB);',
                    'float lPr = lL2 > 1e-4 ? clamp(dot(lOrig - uLodA, lAB) / lL2, 0.0, 1.0) : 0.0;',
                    'float lDist = length(lOrig - (uLodA + lAB * lPr));',
                    'vLodT = uLodOver > 0.5 ? 1.0 : smoothstep(uLodBand.x, uLodBand.y, lDist);'
                ].join('\n'));
            // Overlapping IGN cross-fade: LOD 1 fades in across [0.0, 0.60]
            // while LOD 0 stays solid until 0.40 and fades out across [0.40, 1.0].
            // Eliminates the see-through speckled sky holes that complementary
            // 50/50 dither leaves when LOD 0 and LOD 1 silhouettes differ slightly.
            fadeTier(sh, tier, FADE_CUT[tier]);
        };
        var key = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
        mat.customProgramCacheKey = function () { return key + '|lodfade2' + tier; };
        return mat;
    }
    /* The cut of either tier. Leaf cards fade by the share of a pixel's samples
       they cover (LEAF_CUT), the grain only between two of its four steps: a
       whole grain of pixels on or off stood still on the screen while the trees
       moved under it, and glittered. */
    function fadeTier(sh, tier, cut) {
        var leaf = sh.fragmentShader.indexOf(LEAF_GO) >= 0;
        sh.fragmentShader = sh.fragmentShader
            .replace('#include <common>', '#include <common>\nvarying float vLodT;')
            .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + (leaf ? '#if __VERSION__ < 300\n' + cut + '\n#endif' : cut));
        if (leaf) sh.fragmentShader = sh.fragmentShader.replace(LEAF_GO, [
            'float lfGo = ' + (tier === 0 ? '1.0 - clamp((vLodT - 0.40) * 1.6667, 0.0, 1.0);' : 'clamp(vLodT * 1.6667, 0.0, 1.0);'),
            'if (lfGo < 1.0) lfCov *= clamp(lfGo + (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) - 0.5) * 0.25 * step(0.01, lfGo), 0.0, 1.0);',
            LEAF_GO].join('\n'));
    }
    var FADE_CUT = [
        'if (vLodT > 0.40) { float lOut = (vLodT - 0.40) * 1.6667; float lIgn = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (lIgn < lOut) discard; }',
        'if (vLodT < 0.60) { float lIn = vLodT * 1.6667; float lIgn = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))); if (lIgn >= lIn) discard; }'];
    /* The trees of a closed wood, tree by tree: leaves near the camera, a
       painted card further off, the one fading into the other (CANOPY.fade).
       They used to change forty units of wood at a time, in one frame, as the
       camera came in over the green (the owner: "trees shimmer on the approach
       shot. Perhaps lod stuff"). A tree wholly of the other kind is folded
       into a point, so it costs no pixels. */
    var WOOD_EYE = { value: new THREE.Vector3() };
    function woodFade(mat, tier) {
        var prev = mat.onBeforeCompile;
        mat.onBeforeCompile = function (sh) {
            if (prev) prev(sh);
            sh.uniforms.uWoodEye = WOOD_EYE;
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nuniform vec3 uWoodEye;\nvarying float vLodT;')
                .replace('#include <begin_vertex>', ['#include <begin_vertex>',
                    'vLodT = smoothstep(' + CANOPY.fade[0].toFixed(1) + ', ' + CANOPY.fade[1].toFixed(1) + ', length((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz - uWoodEye));',
                    tier ? 'if (vLodT <= 0.0) transformed = vec3(0.0);' : 'if (vLodT >= 1.0) transformed = vec3(0.0);'].join('\n'));
            fadeTier(sh, tier, FADE_CUT[tier]);
        };
        var key = mat.customProgramCacheKey ? mat.customProgramCacheKey() : '';
        mat.customProgramCacheKey = function () { return key + '|woodfade' + tier; };
        return mat;
    }

    function segDist2(px, pz, ax, az, bx, bz) {
        var abx = bx - ax, abz = bz - az;
        var l2 = abx * abx + abz * abz;
        var t = l2 > 1e-4 ? ((px - ax) * abx + (pz - az) * abz) / l2 : 0;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        var dx = px - (ax + abx * t), dz = pz - (az + abz * t);
        return dx * dx + dz * dz;
    }

    /* What the pines and birches cast (v1.442.2): one light model for every
       tree in the sun's box, whatever the picture is drawing of it. The two
       drawn models used to cast for themselves, and only the near one did: so
       a tree's shade came and went with its distance, with Auto's rung (which
       moves that distance) and with the overview, in the middle of a shot.
       The far model is a third of the near one's triangles, so the shadow
       pass is also the cheaper for it. Nothing of this is in the picture: the
       colour pass finds it holding no trees (onBeforeRender). */
    var _castOnly = null;
    function castOnly(group, geo, n, depth) {
        // Both faces: the shadow pass takes its side from here, and a leaf
        // card has a shadow whichever way it faces the sun.
        if (!_castOnly) _castOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
        var m = new THREE.InstancedMesh(geo, _castOnly, n), held = 0;
        m.count = 0;
        m.castShadow = true;
        m.receiveShadow = false;
        m.frustumCulled = false;
        m.userData.noSSAO = true;
        if (depth) m.customDepthMaterial = leafDepth();
        m.onBeforeRender = function () { held = m.count; m.count = 0; };
        m.onAfterRender = function () { m.count = held; };
        group.add(m);
        return m;
    }

    /* The stem in that light model: three-sided, and jointed only where it
       bends. A stem is about a texel wide in the sun's map, so the rings that
       carry the bark's colour are lost there. The radii are 1.13 of the drawn
       stem's: a triangle is that much narrower than the pentagon round it. */
    function castStem(kind) {
        var key = 'caststem-' + kind;
        if (_treeCache[key]) return _treeCache[key];
        var G = new TreeBuilder();
        if (kind === 'broad') barkTube(G, [[0, 0, 0], [0, 0.1, 0], [0, 0.8, 0]], [1.1, 0.83, 0.38], 3);
        else if (kind === 'scots') buildScotsTrunk(G, tseed(41), 1, true);
        else buildBirchTrunk(G, tseed(67), true, true);
        return (_treeCache[key] = G.geometry());
    }

    function buildPineLOD(group) {
        var pool = R.pinePool;
        R.pinePool = null;
        R.pineLOD = null;
        if (!pool || !pool.length) return;
        var n = pool.length, i, p;
        var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3(), eu = new THREE.Euler();
        var items = new Array(n);
        for (i = 0; i < n; i++) {
            p = pool[i];
            eu.set(0, p.yaw, 0);
            q.setFromEuler(eu);
            var mT = new Float32Array(16), mC = new Float32Array(16);
            m4.compose(pos.set(p.x, p.y, p.z), q, s.set(p.pScale, p.h, p.pScale)).toArray(mT);
            m4.compose(pos.set(p.x, p.crownY, p.z), q, s.set(p.pineW, p.pineH, p.pineW)).toArray(mC);
            items[i] = {
                x: p.x, y: p.y + p.h * 0.5, z: p.z, r: Math.max(p.pineW, p.h) * 0.65 + 2.5, v: p.v || 0, far: p.far,
                mT: mT, mC: mC,
                rC: Math.min(1, p.color.r * 1.35), gC: Math.min(1, p.color.g * 1.35), bC: Math.min(1, p.color.b * 1.35)
            };
        }
        // Trunk and crown share the same root XZ and wind sway amplitude: the
        // trunk bows gently above y = 0.15 with zero flutter, and the crown
        // (seated at ~0.44h with height ~0.60h) picks up the exact same lean
        // at its base (0.48 * 0.60h ≈ 0.29h) plus subtle needle-tuft flutter.
        var bark0 = addSway(addLodFade(barkify(R.surf.pineBark.clone(), 'pine'), 0), 0.030, 0.15, 0);
        var bark1 = addSway(addLodFade(barkify(R.surf.pineBark.clone(), 'pine'), 1), 0.030, 0.15, 0);
        var crown0 = addSway(addLodFade(leafify(new THREE.MeshLambertMaterial({ color: 0xffffff })), 0), 0.030, -0.48, 0.55);
        var crown1 = addSway(addLodFade(leafify(new THREE.MeshLambertMaterial({ color: 0xffffff })), 1), 0.030, -0.48, 0.45);
        function makeInst(geo, mat, shadow, depth, hasCol) {
            var m = new THREE.InstancedMesh(geo, mat, n);
            m.count = 0;
            m.castShadow = shadow;
            m.receiveShadow = true;
            m.frustumCulled = false;
            if (depth) m.customDepthMaterial = leafDepth();
            if (hasCol) {
                m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
            }
            group.add(m);
            return m;
        }
        var t0a = makeInst(scotsTrunkShape(0, 0), bark0, false, false, false);
        var c0a = makeInst(treeShape('scots', 0, 0, true), crown0, false, true, true);
        var t0b = makeInst(scotsTrunkShape(1, 0), bark0, false, false, false);
        var c0b = makeInst(treeShape('scots', 1, 0, true), crown0, false, true, true);
        var t1 = makeInst(scotsTrunkShape(0, 1), bark1, false, false, false);
        t1.userData.noSSAO = true;
        var c1 = makeInst(treeShape('scots', 0, 1, true), crown1, false, true, true);
        t0a.userData.standing = n;
        R.pineLOD = { items: items, t0a: t0a, c0a: c0a, t0b: t0b, c0b: c0b, t1: t1, c1: c1,
            sT: castOnly(group, castStem('scots'), n, false), sC: castOnly(group, treeShape('scots', 0, 1, true), n, true) };
    }

    function buildBirchLOD(group) {
        var pool = R.birchPool;
        R.birchPool = null;
        R.birchLOD = null;
        if (!pool || !pool.length) return;
        var n = pool.length, i, p;
        var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3(), eu = new THREE.Euler();
        var items = new Array(n);
        for (i = 0; i < n; i++) {
            p = pool[i];
            eu.set(0, p.yaw, 0);
            q.setFromEuler(eu);
            var mT = new Float32Array(16), mC = new Float32Array(16);
            pos.set(p.x, p.crownY, p.z);
            var foot = p.bent && new THREE.Vector3(p.x, p.y, p.z), crownQ = q;
            if (foot) { q.copy(bend(p.bent, foot, foot, p.yaw, 1).q); var over = bend(p.bent, foot, pos, p.yaw, 1.8); crownQ = over.q; pos.copy(over.p); }
            m4.compose(pos, crownQ, s.set(p.bW, p.bH, p.bW)).toArray(mC);
            m4.compose(pos.set(p.x, p.y, p.z), q, s.set(p.bScale, p.h, p.bScale)).toArray(mT);
            items[i] = {
                x: p.x, y: p.y + p.h * 0.5, z: p.z, r: Math.max(p.bW, p.h) * 0.65 + 2.5,
                v: p.v || 0, far: p.far, mT: mT, mC: mC
            };
        }
        // Birches are more supple than Scots pines: crown center sits at 0.62h
        // with height ~0.64h, matching trunk lean (0.47h ≈ 0.74 * 0.64h) plus
        // graceful weeping-foliage flutter.
        var bark0 = addSway(addLodFade(barkify(R.surf.birchBarkVC.clone(), 'birch'), 0), 0.044, 0.15, 0);
        var bark1 = addSway(addLodFade(barkify(R.surf.birchBarkVC.clone(), 'birch'), 1), 0.044, 0.15, 0);
        var bCol = R.surf.birchLeaf.color.clone().multiplyScalar(1.35);
        var crown0 = addSway(addLodFade(leafify(new THREE.MeshLambertMaterial({ color: bCol.clone() })), 0), 0.044, -0.74, 0.85);
        var crown1 = addSway(addLodFade(leafify(new THREE.MeshLambertMaterial({ color: bCol.clone() })), 1), 0.044, -0.74, 0.65);
        function makeInst(geo, mat, shadow, depth) {
            var m = new THREE.InstancedMesh(geo, mat, n);
            m.count = 0;
            m.castShadow = shadow;
            m.receiveShadow = true;
            m.frustumCulled = false;
            if (depth) m.customDepthMaterial = leafDepth();
            group.add(m);
            return m;
        }
        var t0a = makeInst(birchTrunkShape(0, false), bark0, false, false);
        var c0a = makeInst(treeShape('birch', 0, false, true), crown0, false, true);
        var t0b = makeInst(birchTrunkShape(1, false), bark0, false, false);
        var c0b = makeInst(treeShape('birch', 1, false, true), crown0, false, true);
        var t1 = makeInst(birchTrunkShape(0, true), bark1, false, false);
        t1.userData.noSSAO = true;
        var c1 = makeInst(treeShape('birch', 0, true, true), crown1, false, true);
        t0a.userData.standing = n;
        R.birchLOD = { items: items, t0a: t0a, c0a: c0a, t0b: t0b, c0b: c0b, t1: t1, c1: c1,
            sT: castOnly(group, castStem('birch'), n, false), sC: castOnly(group, treeShape('birch', 0, true, true), n, true) };
    }

    // How much of the wood off play is drawn: all of it, half or a quarter,
    // with the graphics tier. The trees that edge the holes always stand.
    var farKeep = 1;
    function updateTreeLOD(L, ax, az, bx, bz, rInPad2, rOutPad2, over, hasFrust, sb, colored) {
        if (!L) return;
        var items = L.items, na = 0, nb = 0, n1 = 0, ns = 0, i, it, d2, want0, want1;
        var sTa = L.sT.instanceMatrix.array, sCa = L.sC.instanceMatrix.array;
        var t0aa = L.t0a.instanceMatrix.array, c0aa = L.c0a.instanceMatrix.array;
        var t0ba = L.t0b.instanceMatrix.array, c0ba = L.c0b.instanceMatrix.array;
        var t1a = L.t1.instanceMatrix.array, c1a = L.c1.instanceMatrix.array;
        var c0ac = colored ? L.c0a.instanceColor.array : null;
        var c0bc = colored ? L.c0b.instanceColor.array : null;
        var c1c = colored ? L.c1.instanceColor.array : null;
        for (i = 0; i < items.length; i++) {
            it = items[i];
            if (it.far > farKeep) continue;
            d2 = over ? Infinity : segDist2(it.x, it.z, ax, az, bx, bz);
            want0 = !over && d2 < rOutPad2;
            want1 = over || d2 > rInPad2;
            // Its shade, wherever the camera looks and whichever model is drawn.
            if (!it.far && (!sb || DW.inSunBox(sb, it.x, it.y, it.z, it.r))) {
                sTa.set(it.mT, ns * 16); sCa.set(it.mC, ns * 16);
                ns++;
            }
            if (hasFrust) {
                DW._cullSph.center.set(it.x, it.y, it.z);
                DW._cullSph.radius = it.r + (want0 ? 5 : 7);
                if (!DW._cullFrust.intersectsSphere(DW._cullSph)) continue;
            }
            if (want0) {
                if (it.v === 0) {
                    t0aa.set(it.mT, na * 16); c0aa.set(it.mC, na * 16);
                    if (colored) { c0ac[na * 3] = it.rC; c0ac[na * 3 + 1] = it.gC; c0ac[na * 3 + 2] = it.bC; }
                    na++;
                } else {
                    t0ba.set(it.mT, nb * 16); c0ba.set(it.mC, nb * 16);
                    if (colored) { c0bc[nb * 3] = it.rC; c0bc[nb * 3 + 1] = it.gC; c0bc[nb * 3 + 2] = it.bC; }
                    nb++;
                }
            }
            if (want1) {
                t1a.set(it.mT, n1 * 16); c1a.set(it.mC, n1 * 16);
                if (colored) { c1c[n1 * 3] = it.rC; c1c[n1 * 3 + 1] = it.gC; c1c[n1 * 3 + 2] = it.bC; }
                n1++;
            }
        }
        L.t0a.count = L.c0a.count = na;
        L.t0b.count = L.c0b.count = nb;
        L.t1.count = L.c1.count = n1;
        L.sT.count = L.sC.count = ns;
        // Only what is filled goes up: the buffers have room for every tree.
        [L.t0a, L.c0a, L.t0b, L.c0b, L.t1, L.c1, L.sT, L.sC].forEach(sendFilled);
    }
    function sendFilled(m) {
        if (!m.count) return;
        m.instanceMatrix.updateRange.count = m.count * 16;
        m.instanceMatrix.needsUpdate = true;
        if (!m.instanceColor) return;
        m.instanceColor.updateRange.count = m.count * 3;
        m.instanceColor.needsUpdate = true;
    }

    function lodProfile() {
        // The cut ends it: what the wipe uncovers is the tee as it is played.
        var flying = !!(R.fly && !R.fly.arrive);
        var q = R.quality;
        var step = (q === 'auto' && R.autoStep !== undefined) ? R.autoStep : (R.liveCoarse ? 1 : 0);
        var liftOver = (R.lift || 0) > 0.3;
        // At top quality tiers (Ultra, High, Auto rung 0) — and during the
        // intro flyover whenever the user hasn't picked Low — keep full grass
        // shell stacks and long LOD 0 tree reach so flyover sweeps and normal
        // play on fast hardware never show mid-field tile seams or tree-LOD
        // snaps. Only step LOD distances down when graphics quality drops.
        // `film` is the flyover's own reach, further than any tier's: it goes
        // the length of the hole in seconds, so whatever swaps by distance is
        // seen swapping (README → "The flyover holds its detail").
        if (q === 'ultra' || q === 'high' || (q === 'auto' && step === 0) || (flying && q !== 'low')) {
            var ultraOrFly = q === 'ultra' || flying;
            return {
                tier: 2, flying: flying,
                over: !flying && liftOver && q !== 'ultra' && q !== 'high',
                film: flying,
                rIn: flying ? 170 : ultraOrFly ? 105 : 82,
                rOut: flying ? 210 : ultraOrFly ? 135 : 110,
                ahead: 32, maxAhead: 52,
                sNear: 1e6
            };
        }
        if (q === 'medium' || (q === 'auto' && step <= 2)) {
            return {
                tier: 1, flying: flying,
                over: !flying && liftOver,
                rIn: 46, rOut: 66,
                ahead: 24, maxAhead: 40,
                sNear: 64
            };
        }
        return {
            tier: 0, flying: flying,
            over: !flying && liftOver,
            rIn: flying ? 44 : 26,
            rOut: flying ? 62 : 38,
            ahead: 14, maxAhead: 24,
            sNear: flying ? 54 : 38
        };
    }

    /* How far out the grass is a solid mat (shaders.js, TURF_LOD): past the
       distance where a pixel covers `far` of ground, the top layer covers
       every one under it, so those need not be drawn. Along the ground a pixel
       covers d² / height times its angle; half as far again for the slopes. */
    function solidFrom(cam) {
        if (!cam || !R.ball || !R.renderer || !R.cssH) return Infinity;
        var h = Math.max(1, cam.position.y - R.ball.position.y + 1);
        var px = 2 * Math.tan(cam.fov * Math.PI / 360) / (R.cssH * R.renderer.getPixelRatio());
        var far = G3.shaders.TURF_LOD.far / px;
        return Math.max(14, 1.5 * Math.min(far, Math.sqrt(far * h)));
    }

    // How far the sun's shadow map has gone since the last repack, squared.
    function sunMoved(L) {
        if (!R.sun) return 0;
        var dx = R.sun.target.position.x - L.sx, dz = R.sun.target.position.z - L.sz;
        return dx * dx + dz * dz;
    }

    // Keep the same detail bands as the main view, but choose trees
    // against the current cube face. The far bank can be behind the player.
    function reflectionTrees(cam) {
        DW._cullProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
        DW._cullFrust.setFromProjectionMatrix(DW._cullProj);
        packTrees(true, null);
        DW.updateInstCull(0, 0, true, true, null);
    }

    function packTrees(hasFrust, sb) {
        var a = LOD_U.a.value, b = LOD_U.b.value, band = LOD_U.band.value;
        var over = !!LOD_U.over.value;
        var inner = Math.max(0, band.x - 5), outer = band.y + 5;
        updateTreeLOD(R.pineLOD, a.x, a.y, b.x, b.y, inner * inner, outer * outer, over, hasFrust, sb, true);
        updateTreeLOD(R.birchLOD, a.x, a.y, b.x, b.y, inner * inner, outer * outer, over, hasFrust, sb, false);
    }

    var FAR_LAWN = 26;      // from here on a lawn is drawn with fewer triangles (render-grass.js, farCells)
    var SHOT_CORRIDOR = 16; // radius around the landing-to-stop path promoted to full grass & bunker detail
    var SHOT_PROMOTE = 65;  // camera distance from the landing-to-stop path at which GPU detail turns on early
    function updateLOD(camPos, force, noFrust, ballPos) {
        if (!camPos) return;
        var cx = camPos.x, cy = camPos.y, cz = camPos.z;
        var want = DW.shellCountFor();
        var prof = lodProfile();
        farKeep = [0.25, 0.5, 1][prof.tier];
        var over = prof.over;
        var tier = prof.tier;
        var flying = prof.flying;
        var cam = R.camera;
        var fx = 0, fy = 0, fz = 1;
        if (cam) {
            cam.updateMatrixWorld();
            cam.getWorldDirection(DW._cullFwd);
            fx = DW._cullFwd.x; fy = DW._cullFwd.y; fz = DW._cullFwd.z;
        }
        var shot = !over && !flying && DW.shotForecast ? DW.shotForecast(R.hole) : null;
        var shotNearCam = !!(shot && DW.shotNear(shot, cx, cz, SHOT_PROMOTE));
        // Compute forward shot/view corridor endpoint [a, b] every frame so the
        // GPU cross-fade glides at 60 fps and trees ahead of a driver shot are
        // already LOD 0 before the ball reaches them.
        var hLen = Math.hypot(fx, fz);
        var ahead = prof.ahead;
        var tbx = hLen > 0.05 ? cx + (fx / hLen) * ahead : cx;
        var tbz = hLen > 0.05 ? cz + (fz / hLen) * ahead : cz;
        // The ball is behind the flyover, on the tee.
        if ((shot || ballPos) && !over && !flying) {
            var tx = ballPos ? ballPos.x : cx, tz = ballPos ? ballPos.z : cz;
            if (shot) {
                var sdx = shot.x - cx, sdz = shot.z - cz;
                var bdx0 = tx - cx, bdz0 = tz - cz;
                if (sdx * sdx + sdz * sdz > bdx0 * bdx0 + bdz0 * bdz0) { tx = shot.x; tz = shot.z; }
            }
            var bdx = tx - cx, bdz = tz - cz;
            var bDist = Math.hypot(bdx, bdz);
            var maxAhead = prof.maxAhead;
            if (bDist > ahead) {
                var sc = Math.min(bDist, maxAhead) / bDist;
                tbx = cx + bdx * sc;
                tbz = cz + bdz * sc;
            }
        }
        if (force || !R.lodEnd || (R.lodCam && R.lodCam.flying !== flying)) {
            R.lodEnd = { x: tbx, z: tbz };
        } else {
            R.lodEnd.x += (tbx - R.lodEnd.x) * 0.18;
            R.lodEnd.z += (tbz - R.lodEnd.z) * 0.18;
        }
        LOD_U.a.value.set(cx, cz);
        WOOD_EYE.value.set(cx, cy || 0, cz);
        LOD_U.b.value.set(R.lodEnd.x, R.lodEnd.z);
        LOD_U.band.value.set(prof.rIn, prof.rOut);
        LOD_U.over.value = over ? 1 : 0;

        if (!force && R.lodCam && R.lodCam.want === want && R.lodCam.over === over &&
            R.lodCam.tier === tier && R.lodCam.flying === flying && !R.lodCam.noFrust &&
            R.lodCam.shot === shot && R.lodCam.shotNear === shotNearCam) {
            var mdx = cx - R.lodCam.x, mdz = cz - R.lodCam.z;
            var edx = R.lodEnd.x - R.lodCam.bx, edz = R.lodEnd.z - R.lodCam.bz;
            var fdot = fx * R.lodCam.fx + fy * R.lodCam.fy + fz * R.lodCam.fz;
            if (mdx * mdx + mdz * mdz < 9 && edx * edx + edz * edz < 9 && fdot > 0.995 &&
                sunMoved(R.lodCam) < 16) return; // < 3 u move and < ~5.7 deg turn, and the shadow map within 4 u
        }
        R.lodCam = { x: cx, z: cz, bx: R.lodEnd.x, bz: R.lodEnd.z, fx: fx, fy: fy, fz: fz, want: want, over: over, tier: tier, flying: flying, noFrust: !!noFrust,
            shot: shot, shotNear: shotNearCam,
            sx: R.sun ? R.sun.target.position.x : 0, sz: R.sun ? R.sun.target.position.z : 0 };

        var hasFrust = !noFrust && !!(cam && cam.projectionMatrix && !R.fold.on);
        if (hasFrust) {
            DW._cullProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
            DW._cullFrust.setFromProjectionMatrix(DW._cullProj);
        }
        var sb = DW.sunShadowBounds();

        // 1. 2-tier camera-frustum-culled Scots pine & silver birch LOD with
        //    ±5 u buffer padding around the GPU fade band (> 3 u repack step)
        //    so instances never appear/vanish while their fade opacity is non-zero.
        packTrees(hasFrust, sb);

        // 2. Single-draw instanced culling (woods, fringe, shrub-cards).
        DW.updateInstCull(cx, cz, over || !!prof.film, hasFrust, sb);

        var map = (R.lift || 0) > 0.3;
        var shotPath = shotNearCam && !map ? shot : null;
        if (cam) DW.packBunkers(cam, over || !!prof.film, hasFrust, shotPath, SHOT_CORRIDOR);

        // 3. Grass shell distance LOD on multi-pad long courses: disabled at
        //    top performance tiers and during non-Low flyovers (sNear = 1e6),
        //    stepping down only on Medium/Low well past TURF_LOD.far so cell
        //    boundaries never show as pale rectangular seams. Cells along the
        //    known landing-to-stop corridor stay at full detail as the camera
        //    closes in so grass does not swap LOD around the landing ball.
        var sh = R.shells, i, solid = solidFrom(cam);
        // Looking down from higher than that, all of it is a mat.
        if (map && solid < 1e5 && cy - R.ball.position.y > solid / 1.5) solid = -1e6;
        if (sh && sh.length > 24 && want > 0) {
            var top = want - 1, sNear = Math.min(prof.sNear, solid);
            for (i = 0; i < sh.length; i++) {
                var s = sh[i];
                // A tour hole's strips and ghosts are put away while its live
                // world is drawn (syncLive). This LOD used to run only on the
                // estates; since it reached every hole with more than 24
                // shells it switched those back on whenever the camera moved,
                // and they flickered in over the world (v1.413.4).
                if (DW.keptOff(s.mesh)) { s.mesh.visible = false; continue; }
                if (s.k === 0) { s.mesh.visible = want > 0; continue; } // edge fins
                if (s.layer >= want) { s.mesh.visible = false; continue; }
                var sd = Math.hypot(s.x - cx, s.z - cz) - (s.r || 0);
                var onPath = !!(shotPath && DW.shotNear(shotPath, s.x, s.z, SHOT_CORRIDOR + (s.r || 0)));
                if (s.far) {
                    if (!onPath && Math.hypot(Math.max(0, sd), cy - R.ball.position.y) > FAR_LAWN) s.mesh.geometry.setDrawRange(s.full, s.far);
                    else s.mesh.geometry.setDrawRange(0, s.full);
                }
                // The map wants the tips alone, but zoomed in on a sharp
                // screen they are not a mat yet, and the soil showed pale
                // between them in bands (v1.482.0).
                if (over) { s.mesh.visible = s.layer === top || sd < solid; continue; }
                if (sNear >= 1e5 || onPath) { s.mesh.visible = true; continue; }
                s.mesh.visible = sd < sNear ? true : (s.layer === top);
            }
        }

        // Cells that far off go in one mesh a block (render.js, farMesh).
        if (sh && sh.length > 24 && want > 0) DW.stepFarTurf(cx, cz, solid, want - 1, shotPath, SHOT_CORRIDOR);

        /* …and the ground under a mat that solid is not drawn at all, bar what
           grows nothing. From overhead it was also what shimmered: the grass
           stands a few thousandths of a unit over it, less than the depth
           buffer can tell apart up there, and the two came through each other
           as pale flakes (the owner's iPad, 2026-12-22). Where a sharper
           screen still sees between the blades from the map, the ground is
           pushed back instead (`polygonOffset`). */
        var gr = R.grounds || [], back = map && solid > 0, gLim = Math.max(solid + 16, 44);
        for (i = 0; i < gr.length; i++) {
            var gd = gr[i], gm = gd.mesh.material;
            var gdD = Math.hypot(gd.x - cx, gd.z - cz) - gd.r;
            var covered = gdD > solid && !(shotPath && gdD < gLim && DW.shotNear(shotPath, gd.x, gd.z, SHOT_CORRIDOR + gd.r));
            gd.mesh.geometry.setDrawRange(0, covered ? gd.bare : Infinity);
            // Nothing left of it is still a draw to three.js, which sets all of it up first.
            gd.mesh.layers.mask = gd.mesh.userData.far || covered && !gd.bare ? 0 : 1;
            if (gm.polygonOffset !== back) { gm.polygonOffset = back; gm.polygonOffsetFactor = 1; gm.polygonOffsetUnits = 12; }
        }

        // 4. Spatial chunk frustum culling (estate decor).
        if (hasFrust) DW.updateCullChunks(cam);
    }

    /* The wind in the trees: each crown leans downwind by however hard it is
       blowing, and rocks on top of that at a rate the gusts set — the same
       wind vector the grass and the flag read, so the three agree about which
       way it is going. A still day is a breath of movement and no more. */
    function swayTrees(dt, wind) {
        var i, c, rock, ws = Math.min(1.4, Math.max(0, wind.speed || 0));
        R.swayPhase = (R.swayPhase || 0) + (dt || 0) * (0.95 + ws * 1.15);
        var phT = R.swayPhase % 36000;
        DW.SWAY_U.uSwayT.value = phT;
        DW.SWAY_U.uSwayW.value.set(wind.x, wind.z, ws);
        for (i = 0; i < R.canopies.length; i++) {
            c = R.canopies[i];
            var gust = ((c.x || 0) * wind.x + (c.z || 0) * wind.z) * -0.08;
            rock = 0.60 + 0.40 * Math.sin(phT * 1.05 + c.ph + gust);
            c.g.rotation.x = (c.rx || 0) + wind.z * c.k * rock + Math.sin(phT * 0.78 + c.ph) * 0.010;
            c.g.rotation.z = (c.rz || 0) - wind.x * c.k * rock + Math.cos(phT * 0.64 + c.ph * 1.3) * 0.010;
        }
        var bg = R.bgFlags;
        if (bg && bg.length) {
            var windYaw = Math.atan2(-wind.z, wind.x);
            var gAmt = Math.min(1, ws / 0.95);
            for (i = 0; i < bg.length; i++) {
                var bf = bg[i];
                bf.m.rotation.y = windYaw - bf.parentYaw + Math.sin(phT * 0.95 + bf.ph) * (0.04 + 0.08 * gAmt);
            }
        }
    }
})(window.G3);
