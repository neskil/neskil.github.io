/* Rift Golf — the map of Sweden the Real courses are picked from.

   The owner (v1.409.0): "promote the new real life golf courses on the main
   screen with a special picker (with a stylized map of sweden) I will add
   more in the future", and then "a map … that has a line and a pin on the
   actual location so you can spread out the clickable area while still being
   true on the location" — imagining more clubs round Tyresö, with Sveg
   alone further north.

   So every club is two things here. A pin, which is only a mark and stands
   exactly where the club is. And a tag — its name, the thing that is
   pressed — out in a column down one side of the map, tied to its pin by a
   leader line. The tags are spread along their column so that none overlaps
   another, however close the pins are: five clubs round Stockholm are five
   pins on top of one another and five tags in a neat stack in the Baltic,
   each with its own line back to its own pin. On a plate too narrow for a
   column each side (a phone), a tag never lies over another club's pin:
   layout() slides the country left and stacks every tag on its right.

   What is drawn, and where it comes from:

   - The outlines are Natural Earth (public domain), projected and simplified
     once by tools/bake-sweden-map.mjs into the GEO block below — Sweden,
     its neighbours as far as the panel can show them, and its big lakes.
   - The projection is a spherical transverse Mercator on 15°E, SWEREF 99 TM's
     own central meridian, so the country stands upright the way Lantmäteriet
     draws it. `project` is the same arithmetic the bake used, which is all a
     pin needs: a club is placed from its latitude and longitude alone.
   - A club is `G3.REAL_CLUBS` in courses.js; game.js → drawRealMap builds
     the page round this and REAL-COURSES.md → "Putting a club on the map"
     says how a new one is added.

   The map is an SVG in the frame's own units (1000 tall) with its overflow
   showing, centred in a panel wider than it; the pins, lines and tags are a
   layer over the panel in CSS pixels, laid out again whenever the panel
   changes size. Nothing here runs per frame. */
(function (G3) {
    'use strict';

    /* @baked-start: tools/bake-sweden-map.mjs writes this block; do not edit it by hand. */
    var GEO = {
        lon0: 15, x0: -3.134151, y0: 69.478436, k: 68.630467, w: 540, h: 1000,
        land: 'M364 795l-9 9 0 15 5 6-27 34 5-11-8-13 1-19 13-20 10-1 3-6zM273 904l-3 4-2-5 0-18 22-53 4 1zM88 713l2 9 6-1 7-24-3-21 9-19 20-15 4-24-8-38 14-4 6-19-22-27 6-38-5-21 4-28-5-21 6-20 20-27 12-5 23 5 5-11-1-20-13-8 25-49 5-34-3-23 14-3 12-9-1-13 26-39-8-25 12-15 4-18 14-15 15 9 8-41 43 11 6-9-7-4 7-22-6-11 12-2 38 32 22 8 24 25 0 34 8 2 0 20 12 21-2 39 17 28-13 1-16 8-11-8-5 6-5-4-2 19-9 5 0 8-9 2 3 9-6-3 6 13-11 23 14 22-13 21-6 22-24 20-5 10-7-2 0 6-4-4-9 17-7-1 1 4-7 2-9 13 6 0-1 7-8 8-10-6 6 19-6 7-8 4-6-4 2 12 6 7-7 25 3 12-9-2-1 10 6 60 10 4 4 7 10-4 35 42 2 13-33 29 6 3 13-7 4 5-7 3-4 13-45 33-28 2 21 3 5 6-10 4 5 15-7 28 4 21-6 17 2 13-19 58-6 7-8-4-32 2-1 9-8-1-13 14 4 21-6 9-14-2-19 5-17-5 4-23-18-38 12 3-5-13 8 0 1-12-16-20-13-38-3 2-2-18-6-3 0-17-9-11 1-15-7-2-1-43 2-6z',
        near: 'M-420 1060l0-333 17 5 3 14-20 26 0 174 31 43-7 6 7 30-29-14 14 5 14 19 4 23zM960 -60l0 1120-68 0-8-7 2-13 33-1 18-22-3-7-13-14-30-1-1-16-19-7-18-17 1-10-16-7 2-20-12-36-28-11-27 17-8-16-12-4-10 8-27-9-7-27-13-19-8 2 1-32-20-12 11-26-24-57 17-48-9-27 11 4 4-12 15-1 4-14 35 2 0-6-19-13-21 5-17-9-9-20-22 15 48-82 31-74 4-30-16-19-45-26 11-23-3-12-18-13-4-22-17-10 4-14-8-5-3-26 9-7-2-7-45-67 12-58-23-22-18-5-10-19 2-25-10-3 30-41 0-17 16 3 2-8 64 0-2 22 16-22 70 0 56 25 35 7 3-8 23 15 17 1 24 27 7 27-13 45-31 31-91 9-22-8-8 7-3-6-38-2-10-15-28 3 60 34-6 10 22 1 21 13 7 11-2 28 38 57 18-2 29 18 34 2 14-15-1-11-9-13-24 2-24-17-7-11 5-19 89 10 8-18 10-3-33-31-6-16 29-53 7-34 20-1 0-61-13-39zM448 965l-13 21 12 4 12-3 0-22 53 8 12 12 1 36-126 4 12-33 21-7zM206 1060l57-18 14-18 28-13 41-9 18 9-13-3 7 15 16 11 25-9 131-7 25 14 7 28zM353 24l-12 2 6 11-6 35-43-11-8 41-15-9-14 15-16 33 8 25-26 39 1 13-26 12-2 57-25 49 13 8 1 20-5 11-35 0-20 27-6 20 6 70-6 38 22 27-6 19-14 4 8 38-4 24-29 34-4 45-6 1-3-14-18-6-6-40-18 50-12 3-10-11 3 10-58 51-26 6-17-2-4-9-10 2 3-11-20-10-16-27 6-19 16 12 10-8-9 2-6-11 22-29-40 22-8-5 11-28 33-7-17-5 18-24 14-10-2 17 19-22-30 8-41 43 7-30 17 0-13-8-3-17 20-14-15 6-4-5 1-28 59 1 7 14 1-9 20-6-8-8 4-8-11 17-17-11-9 10-35-3-8-11 1-13 11-2-9-12 0-17 34 12 24-3-46-11-2-16 27-14 21 4-14-2 9-13 40 8-3-7 17-5-41-2 8-13 21-10 16 3 15 18-13-23 16-11-7-11 7-6 17 2 0 9 18-10 8 17 23-3 0-12 20-11-5-7 9-6-8-3-9 18-28 16-13-13 1-8 32-40 29-21 2-5-8 4 6-15 20-13 10 6 12-16-14 10-8-7 17-42 10-3-6-10 34-13-25 4 3-28 21-10-8-8 12-14 35-6-26-5 14-20 17 15 2-12-11-5 1-11-12 7-1-10 9-12 12 2-8-8 18-11 8 23-3-30 33-8-26-7 38-44 3-22 15 10-7-11 24-24 1 27 13-38-1 42 14-13-6-27 13 1 6-10 14 11-17-26 38 0 10 12-3-12 184 0 0 7-18-2 2 13-15 13-5 21-6-9 7-23-7-12-22-8-41 3-10 21 1 46-15 31-25-11-15 13-24-2-24-36-12 6 1 12zM234 63l13-21 6 16-13 16-34 14-10-4 29-25 2-29 13-18zM525 1021l-1-36-12-12-53-8-12-55 21-19 46-10 48 3 26-14 11 13 23 3 41 24-2 23 13 3-34 36-4 36 10 11-9 1-4-9-22 14-2 12-48 10-10-18zM663 910l-41-24-23-3-11-13-26 14-78-1-37 27-4-52 19-53 30-14 32 41 14 6 25-23-8-42 26-17 35 10 20 17 18-7 19 2 16 13-1 32 9 0 19 41-17 31-21 1zM-44 1060l24 0-10-6 1-20-10-3 14-16-9-26 47 12 4 14-6 7 33 13 12-3-10 20 4 6 23 2 26-12 19-19 18 4 31 27zM472 233l-17-28 2-39-12-21 0-20-8-2 0-34-24-25-22-8-38-32 11-1-1-12 12-6 24 36 24 2 15-13 25 11 15-31-1-46 8-20 43-4 22 8 7 12-7 23 6 9-12 11 10 4-2 24 10 19 18 5 23 22-12 58 45 67 2 7-9 7 3 26 8 5-4 14 17 10 4 22 18 13 3 12-11 23 45 26 16 19-4 30-31 74-48 82-40 16-2-15-4 15-15-1 5 9-9 6-4-4-38 28-33 7-14 13 5-14-12-12-13 14 1-24-40-11-1-69-14-26-9-43 14-30-5-11 23-10-1-13 34-41 21-56 20-8-5-42-21-10-3-12zM669 779l-15-3-18 7-48-27-33 17 2-34-13 8-14-5-12-19 5-9-10-8 0-19 20-10 8-13 37-9 1-9 52 5 36-10 6 7-17 45 9 38 15 21zM487 730l26 8-32 20-11 21 5-16-12-6-2-16zM121 938l-14 22 7 12-13 6-3 26-7 2-7-28-14-2-4-9-6-27 13-2 13-13 6 18 3-18 14-10 13 4zM7 998l-41-9 1-36-18-14 8-68 19 9 9-16 7-3 5 7 4-21-10-2-10 20-12 3-7-7 7-15 9-8 30-2 22-26 24-9-17 75 24 14-8 13-14-1-9 26-11 1 4 6-18 17 2 15-10 15 9 4zM46 946l4 34-14 4-17-9-3-24zM562 1060l-5-14 34-1 42-34 4 9 9-1-10-11 4-36 34-36-13-3 2-23 15-14 21-1 16-28 28 9 10-8 12 4 8 16 27-17 28 11 12 36-2 20 16 7-1 10 18 17 19 7 1 16 30 1 16 21-18 22-33 1-2 13 8 7z',
        lakes: 'M184 714l-5 5-1 12-10 10-2-2-9 5-6 8-3-2 2-5-7 0-14 16-3-1 4-6-4 5-8 0 12-17-4-3 1-7-4-2 4 1-3-11 5 10 5-17 6-1 9 12 4 0-5-25 3-6 4 4 0-4 14-2 3 1-1 4 11 0-5 17 5 1 0-3zM212 732l-3 15 5 5-11 9-5 19-13 22-3-11 7-24 10-23 13-17 3 4zM187 430l-3-9 13 7 3-4 9 15-9-6-3 1 0 25-2-22zM263 698l-17 7-2 4-9-2 3-2-4-4-11-1 12-3 9 4 0-4 9 4zM323 694l-4 0-3 8-10-5 0 5-9-7 2 5-6 0 3-7-9 0-8-8-5 1 7 4-2 2-6-6-17 2-5-3 8-1 2 3 7-5 0-5 7 5 3-5 9 4-1-5 13 9-1-12 5 10 7 4 2-7-8-8 2-5-4 2 1 9-2-11-4-1 6 0 2-4 3 5-3 5 4 2 1-5 3 8 0 14zM305 138l-23-14-8-1-2-2 5 1-9-7 30 14z'
    };
    /* @baked-end */

    var D2R = Math.PI / 180, R2D = 180 / Math.PI;

    /* Latitude and longitude to frame units: x right, y down, the frame
       GEO.w by GEO.h with Sweden inside it. */
    function project(lat, lon) {
        var p = lat * D2R, l = (lon - GEO.lon0) * D2R;
        var b = Math.cos(p) * Math.sin(l);
        var x = 0.5 * Math.log((1 + b) / (1 - b)) * R2D;
        var y = Math.atan2(Math.tan(p), Math.cos(l)) * R2D;
        return [(x - GEO.x0) * GEO.k, (GEO.y0 - y) * GEO.k];
    }

    // Sweden's box, loosely: a club outside it would be a pin off the map.
    function inSweden(lat, lon) {
        return lat >= 55.2 && lat <= 69.1 && lon >= 10.9 && lon <= 24.2;
    }

    /* The map itself, as markup. Flat and matte like every other plate in
       the clubhouse (the owner: "close to rest of UI feel … a bit less
       detailed and stylized"): the neighbours, Sweden and its big lakes,
       and no words (the owner, v1.410.0, struck NORWAY, FINLAND, Baltic Sea
       and the Arctic Circle off it). Every colour is the stylesheet's
       (.rm-*), so the map is restyled there, not here. */
    function svg(opts) {
        opts = opts || {};
        var W = GEO.w, H = GEO.h;
        return '<svg class="rm-svg' + (opts.cls ? ' ' + opts.cls : '') + '" viewBox="' + (opts.viewBox || ('0 0 ' + W + ' ' + H)) +
            '" preserveAspectRatio="xMidYMid meet" overflow="visible" aria-hidden="true" focusable="false">' +
            '<path class="rm-near" d="' + GEO.near + '"/>' +
            '<path class="rm-land" d="' + GEO.land + '"/>' +
            '<path class="rm-lakes" d="' + GEO.lakes + '"/>' +
            '</svg>';
    }

    /* The door's eye: the country in a disc of sea, and a light on each club. */
    function mini(host, clubs) {
        if (!host || !GEO) return;
        var W = GEO.w, H = GEO.h, S = H * 1.1;
        var vb = (W / 2 - S / 2).toFixed(0) + ' ' + (H / 2 - S / 2 + 10).toFixed(0) + ' ' + S.toFixed(0) + ' ' + S.toFixed(0);
        var html = svg({ cls: 'rm-mini', viewBox: vb });
        var dots = (clubs || []).map(function (c, i) {
            var q = project(c.lat, c.lon);
            return '<circle class="rm-mini-ring" style="animation-delay:' + (-1.1 * i).toFixed(1) + 's" cx="' + q[0].toFixed(0) + '" cy="' + q[1].toFixed(0) + '" r="60"/>' +
                '<circle class="rm-mini-dot" cx="' + q[0].toFixed(0) + '" cy="' + q[1].toFixed(0) + '" r="34"/>';
        }).join('');
        host.innerHTML = html.replace('</svg>', dots + '</svg>');
    }

    /* Spread tags along a column: each wants its middle level with its pin
       (`want`, px), none may overlap the next, and all stay inside [lo, hi].
       Overlapping tags are merged into a block that is placed where its
       tags would sit nearest their pins on average, again and again until
       nothing overlaps — so a stack round Stockholm stays centred on
       Stockholm instead of running off downhill. Sets each item's `top`. */
    function spread(items, lo, hi, gap) {
        items.sort(function (a, b) { return a.want - b.want; });
        var blocks = items.map(function (it) { return { items: [it], offs: [it.h / 2], h: it.h }; });
        function place(b) {
            var s = 0;
            b.items.forEach(function (it, i) { s += it.want - b.offs[i]; });
            b.top = Math.max(lo, Math.min(hi - b.h, s / b.items.length));
        }
        blocks.forEach(place);
        for (var i = 1; i < blocks.length; i++) {
            var a = blocks[i - 1], b = blocks[i];
            if (a.top + a.h + gap <= b.top) continue;
            a.offs = a.offs.concat(b.offs.map(function (o) { return o + a.h + gap; }));
            a.items = a.items.concat(b.items);
            a.h += gap + b.h;
            place(a);
            blocks.splice(i, 1);
            i = 0;   // a block that grew may now reach the one before it
        }
        blocks.forEach(function (b) {
            var y = b.top;
            b.items.forEach(function (it) { it.top = y; y += it.h + gap; });
        });
    }

    var live = null;

    /* The picker's map in `panel`. `clubs` are { id, name, sub, lat, lon };
       pressing a tag (or a pin) calls opts.onSelect(id). Returns
       { select(id), layout() }. Only one is ever live: a new one disconnects
       the last one's watcher. */
    function mount(panel, clubs, opts) {
        opts = opts || {};
        if (live && live.ro) live.ro.disconnect();
        live = null;
        if (!panel || !GEO) return null;
        panel.innerHTML = '';
        panel.classList.add('rm-panel');

        var map = document.createElement('div');
        map.className = 'rm-map';
        map.style.aspectRatio = GEO.w + ' / ' + GEO.h;
        map.innerHTML = svg();
        panel.appendChild(map);

        var NS = 'http://www.w3.org/2000/svg';
        var over = document.createElementNS(NS, 'svg');
        over.setAttribute('class', 'rm-over');
        over.setAttribute('aria-hidden', 'true');
        panel.appendChild(over);

        var selected = opts.selected || null;
        var items = clubs.map(function (c) {
            var q = project(c.lat, c.lon);
            var tag = document.createElement('button');
            tag.type = 'button';
            tag.className = 'rm-tag';
            tag.setAttribute('data-club', c.id);
            tag.setAttribute('aria-pressed', 'false');
            tag.innerHTML = '<b>' + c.name + '</b>' + (c.sub || c.badge ? '<span>' + (c.badge || '') + (c.sub || '') + '</span>' : '');
            tag.addEventListener('click', function () { if (opts.onSelect) opts.onSelect(c.id); });
            panel.appendChild(tag);
            var g = document.createElementNS(NS, 'g');
            g.setAttribute('class', 'rm-pin');
            g.innerHTML = '<path class="rm-lead"/><circle class="rm-ring" r="9"/>' +
                '<path class="rm-flag" d="M0 0V-15l8 3-8 3"/><circle class="rm-dot" r="3.6"/>';
            over.appendChild(g);
            return { club: c, fx: q[0], fy: q[1], tag: tag, g: g };
        });

        function select(id) {
            selected = id;
            items.forEach(function (it) {
                var on = it.club.id === id;
                it.tag.classList.toggle('on', on);
                it.tag.setAttribute('aria-pressed', on ? 'true' : 'false');
                it.g.classList.toggle('on', on);
                // The lit pin is drawn last, over its neighbours.
                if (on) over.appendChild(it.g);
            });
        }

        function layout() {
            var P = panel.clientWidth, PH = panel.clientHeight;
            if (!P || !PH) return;
            map.style.marginLeft = map.style.marginRight = '';
            if (!place(P, PH, false)) return;
            /* A tag lies over another club's pin: on a narrow plate, with
               no room for a column each side, a west-coast club's tag went
               east and an east-coast club's went west (Halmstad over
               Tyresö, on a phone). Then slide the country left and put every
               tag in one column on its right, if that fits. */
            var mW = map.offsetWidth, reach = 18, pad = 6, wR = 0, far = 0.74;
            items.forEach(function (it) { wR = Math.max(wR, it.tag.offsetWidth); far = Math.max(far, it.fx / GEO.w + reach / mW); });
            var s = (P - far * mW - wR) / 2;
            if (s < pad) { place(P, PH, false); return; }
            map.style.marginLeft = s.toFixed(1) + 'px';
            map.style.marginRight = 'auto';
            place(P, PH, true);
        }

        // Lay the tags out; true if one ends up over a pin that is not its own.
        function place(P, PH, east) {
            var mW = map.offsetWidth, mH = map.offsetHeight, mL = map.offsetLeft, mT = map.offsetTop;
            over.setAttribute('viewBox', '0 0 ' + P + ' ' + PH);
            over.setAttribute('width', P);
            over.setAttribute('height', PH);
            var pad = 6, reach = 18, knee = 10;
            var left = [], right = [];
            items.forEach(function (it) {
                it.px = mL + it.fx / GEO.w * mW;
                it.py = mT + it.fy / GEO.h * mH;
                it.w = it.tag.offsetWidth;
                it.h = it.tag.offsetHeight;
                it.want = it.py;
                /* West of the middle the tag goes out to the left, east of
                   it to the right — unless there is no room that way. */
                var west = !east && it.fx < GEO.w * 0.5;
                if (west && it.px - reach - it.w < pad) west = false;
                if (!east && !west && it.px + reach + it.w > P - pad && it.px - reach - it.w >= pad) west = true;
                (west ? left : right).push(it);
                it.west = west;
            });
            /* Each column is one straight edge, as near the map as its pins
               allow: the left one stops short of its westmost pin, the right
               one starts past its eastmost. */
            var wL = 0, wR = 0, edgeL = mL + mW * 0.3, edgeR = mL + mW * 0.74;
            left.forEach(function (it) { wL = Math.max(wL, it.w); edgeL = Math.min(edgeL, it.px - reach); });
            right.forEach(function (it) { wR = Math.max(wR, it.w); edgeR = Math.max(edgeR, it.px + reach); });
            edgeL = Math.max(edgeL, pad + wL);
            edgeR = Math.min(edgeR, P - pad - wR);
            spread(left, pad, PH - pad, 6);
            spread(right, pad, PH - pad, 6);
            var clash = false;
            items.forEach(function (it) {
                var x = it.west ? edgeL - it.w : edgeR;
                it.tag.style.left = x.toFixed(1) + 'px';
                it.tag.style.top = it.top.toFixed(1) + 'px';
                it.tag.classList.toggle('west', it.west);
                var ty = it.top + it.h / 2, ex = it.west ? edgeL : edgeR, kx = it.west ? ex + knee : ex - knee;
                it.g.setAttribute('transform', 'translate(' + it.px.toFixed(1) + ' ' + it.py.toFixed(1) + ')');
                it.g.firstChild.setAttribute('d', 'M0 0L' + (kx - it.px).toFixed(1) + ' ' + (ty - it.py).toFixed(1) +
                    'L' + (ex - it.px).toFixed(1) + ' ' + (ty - it.py).toFixed(1));
                items.forEach(function (o) {
                    if (o !== it && o.px > x - 14 && o.px < x + it.w + 14 && o.py > it.top - 8 && o.py < it.top + it.h + 8) clash = true;
                });
            });
            return clash;
        }

        select(selected);
        layout();
        var api = { select: select, layout: layout, ro: null };
        if (window.ResizeObserver) {
            api.ro = new ResizeObserver(function () { layout(); });
            api.ro.observe(panel);
        }
        // The tags' text is set in the page's web font: lay out again once it is in.
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { if (live === api) layout(); });
        live = api;
        return api;
    }

    // The page has gone: stop watching its panel.
    function unmount() {
        if (live && live.ro) live.ro.disconnect();
        live = null;
    }

    G3.realMap = {
        get geo() { return GEO; },
        project: project,
        inSweden: inSweden,
        svg: svg,
        mini: mini,
        mount: mount,
        unmount: unmount,
        spread: spread
    };

})(window.G3);
