// Unified geometric vector icon set for Supply Chain Tycoon (DOM SVGs + Canvas Path2D).
// Keeps all UI menus, orders, recipe graphs, tooltips, and map markers cohesive and
// emoji-free while sharing one source of truth for every product and system glyph.
(function () {
    const SC = window.SC = window.SC || {};

    // Every icon is an array of SVG path `d` commands on a 24x24 grid, stroked at
    // stroke-width 2 with round caps/joins (plus optional subtle fills via { f: d }).
    const DEFS = {
        // ── Raw materials ───────────────────────────────────────
        wheat: [
            'M12 21V4',
            'M12 8L8 5', 'M12 8L16 5',
            'M12 12.5L7.5 9.5', 'M12 12.5L16.5 9.5',
            'M12 17L8 14', 'M12 17L16 14'
        ],
        water: [
            'M12 3C12 3 6 10.2 6 14.5a6 6 0 0 0 12 0C18 10.2 12 3 12 3z',
            'M9.5 14.8a2.6 2.6 0 0 0 2.5 2.7'
        ],
        wool: [
            'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17z',
            'M6.2 7.5c3.5 1 6.8 3.6 9.6 8.3',
            'M4.5 13.5c4.5-2.6 9-3.6 15-2.5',
            'M17.5 17.5l3 2.5'
        ],
        rubber: [
            'M9 3h6',
            'M10 3v5.5L5.2 18.2A2 2 0 0 0 7 21h10a2 2 0 0 0 1.8-2.8L14 8.5V3',
            'M7.5 15.5h9'
        ],
        ore: [
            'M4 16l2.5-8.5L12.5 4l7 4.5L18 17.5L10 20z',
            'M6.5 7.5l5.5 4.2 7.5-3.2',
            'M12 11.7L10 20'
        ],
        coal: [
            'M5 14.5l3-7.5 6-2.5 5 5.5-2 8.5-8 1.5z',
            'M8 7l3.5 5.2 5.5-2.2',
            'M11.5 12.2L9 20'
        ],
        chips: [
            'M7 7h10v10H7z',
            'M10 10h4v4h-4z',
            'M9.5 3v4', 'M14.5 3v4', 'M9.5 17v4', 'M14.5 17v4',
            'M3 9.5h4', 'M3 14.5h4', 'M17 9.5h4', 'M17 14.5h4'
        ],
        copper: [
            'M6 8h12l3 9H3z',
            'M8.5 8l1.8 4.5h3.4L15.5 8',
            'M6.5 14h11'
        ],

        // ── Intermediates & finished goods ──────────────────────
        steel: [
            'M5 4h14v3h-5v10h5v3H5v-3h5V7H5z'
        ],
        wire: [
            'M6 5h12', 'M6 19h12',
            'M8 5v14', 'M16 5v14',
            'M8 9h8', 'M8 12h8', 'M8 15h8',
            'M16 15.5h4'
        ],
        circuit: [
            'M3.5 12h4.5l2.5-4.5h4',
            'M3.5 17.5h6l2.5-4.5h8.5',
            'M11 4v3.5',
            'M16.5 6a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z',
            'M20.5 11.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0-3z'
        ],
        bread: [
            'M4 13.5a8 6.5 0 0 1 16 0V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z',
            'M9 9l-1 3.5', 'M13 8.5l-1 3.5', 'M16.5 10l-1 3'
        ],
        shoes: [
            'M3 16h18v2.2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
            'M4 16V9.5l3 2 3-3 3.5 3.8 5 1.2a2 2 0 0 1 1.5 2V16',
            'M12.5 11.5l1.5-1.5'
        ],
        car: [
            'M3 14.5l2-5h8.5l4 3h3.5v4h-2',
            'M9 16.5h6', 'M3 14.5v2h2',
            'M7 14.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4z',
            'M17 14.5a2 2 0 1 0 0 4a2 2 0 1 0 0-4z'
        ],
        robot: [
            'M12 3v3.5',
            'M5 7h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z',
            'M9 12.2h.01', 'M15 12.2h.01',
            'M9 16h6', 'M2 11.5v3', 'M22 11.5v3'
        ],
        tyre: [
            'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z',
            'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z',
            'M12 3v5', 'M12 16v5', 'M3 12h5', 'M16 12h5'
        ],
        cloth: [
            'M4 5.5h16v13H4z',
            'M4 10h16', 'M4 14h16',
            'M9.3 5.5v13', 'M14.7 5.5v13'
        ],
        battery: [
            'M3.5 7h15v10h-15z',
            'M18.5 10h2v4h-2',
            'M7.5 10v4', 'M11 10v4', 'M14.5 10v4'
        ],
        jacket: [
            'M8.5 4l3.5 3 3.5-3 4 3 1 5-3 1v7H6.5v-7l-3-1 1-5z',
            'M12 7v13'
        ],
        bicycle: [
            'M5.5 13.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z',
            'M18.5 13.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z',
            'M5.5 17l4.5-7h5l3.5 7',
            'M10 10l2.2 7H5.5',
            'M15 10l-1-3h3'
        ],
        scooter: [
            'M5 16a2 2 0 1 0 0 4a2 2 0 1 0 0-4z',
            'M19 16a2 2 0 1 0 0 4a2 2 0 1 0 0-4z',
            'M7 18h9.5l-2-11.5h3',
            'M14.5 6.5h-2.5'
        ],

        // ── UI, Toolbar & Map System Icons ──────────────────────
        build: [
            'M14.7 6.3a4 4 0 0 0-5.4 5.4l-5.3 5.3a1.6 1.6 0 0 0 2.3 2.3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.1 2.1-2.3-2.3z'
        ],
        upgrade: [
            'M6.5 17.5L12 12l5.5 5.5',
            'M6.5 11.5L12 6l5.5 5.5'
        ],
        inspect: [
            'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13z',
            'M20 20l-4.5-4.5'
        ],
        heatmap: [
            'M12 2.5c2.6 3.5 6 6.2 6 10.8a6 6 0 0 1-12 0c0-2.5 1.1-4.6 2.5-6.1.3 1.7 1.4 2.6 2.4 2.6C10.9 7 11.1 4.4 12 2.5z'
        ],
        research: [
            'M9 3h6',
            'M10 3v6l-5 9.5A1.8 1.8 0 0 0 6.6 21h10.8a1.8 1.8 0 0 0 1.6-2.5L14 9V3',
            'M7.5 15h9'
        ],
        crane: [
            'M3 20h18',
            'M5 20V6l5-2v16',
            'M10 11l4.5-3v3l4.5-3v12',
            'M13 15h.01', 'M16.5 15h.01'
        ],
        truck: [
            'M2 6h12v10H2z',
            'M14 9h4.2l3.8 3.8V16h-8z',
            'M6.5 16a2 2 0 1 0 0 4a2 2 0 1 0 0-4z',
            'M17.5 16a2 2 0 1 0 0 4a2 2 0 1 0 0-4z'
        ],
        hq: [
            'M12 2.5l2.8 6 6.6.8-4.9 4.5 1.3 6.5L12 17l-5.8 3.3 1.3-6.5-4.9-4.5 6.6-.8z'
        ],
        city: [
            'M4 21V7l6-3v17', 'M10 10h10v11', 'M2 21h20',
            'M13.5 13.5h.01', 'M16.5 13.5h.01', 'M13.5 17h.01', 'M16.5 17h.01'
        ],
        yard: [
            'M3 9.5L12 4l9 5.5V20H3z',
            'M9 20v-6.5h6V20'
        ],
        lab: [
            'M9 3h6',
            'M10 3v6l-5 9.5A1.8 1.8 0 0 0 6.6 21h10.8a1.8 1.8 0 0 0 1.6-2.5L14 9V3',
            'M7.5 15h9'
        ],
        junction: [
            'M12 20v-7', 'M12 13L6 7', 'M12 13l6-6',
            'M6 11V7h4', 'M18 11V7h-4'
        ],
        interchange: [
            'M12 3v18', 'M3 12h18',
            'M12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7z'
        ],
        warn: [
            'M12 3.2L2.5 19.5h19z',
            'M12 10v4.2', 'M12 17h.01'
        ],
        bolt: [
            'M13 2L4.5 13.5H11L10 22l8.5-11.5H12.5z'
        ],
        clear: [
            'M12 7.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9z',
            'M12 2.5v2', 'M12 19.5v2', 'M2.5 12h2', 'M19.5 12h2',
            'M5.3 5.3l1.4 1.4', 'M17.3 17.3l1.4 1.4',
            'M18.7 5.3l-1.4 1.4', 'M6.7 17.3l-1.4 1.4'
        ],
        clouds: [
            'M6.5 18h11.2a3.8 3.8 0 0 0 .5-7.6A5.5 5.5 0 0 0 7.4 9a4.2 4.2 0 0 0-.9 9z'
        ],
        rain: [
            'M6.5 14.5h11a3.5 3.5 0 0 0 .5-7A5 5 0 0 0 7.7 6.5a3.8 3.8 0 0 0-1.2 8z',
            'M8.5 18l-1 2.5', 'M12.5 18l-1 2.5', 'M16.5 18l-1 2.5'
        ],
        snow: [
            'M12 3v18', 'M4.2 7.5l15.6 9', 'M19.8 7.5l-15.6 9',
            'M10 5l2 2 2-2', 'M10 19l2-2 2 2'
        ],
        contract: [
            'M6 3h9l4 4v14H6z', 'M15 3v4h4',
            'M9 11h6', 'M9 15h4'
        ],
        medal: [
            'M12 4a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z',
            'M8.5 14L7 21l5-2.5L17 21l-1.5-7'
        ]
    };

    // High-contrast neon display colors for canvas/UI product icons (darker raw
    // swatches like coal/tyre get a lighter neon tint so they read clearly).
    const COLORS = {
        coal: '#94a3b8',
        tyre: '#94a3b8',
        copper: '#f08c4b',
        hq: '#38bdf8',
        city: '#60a5fa',
        yard: '#38bdf8',
        lab: '#a78bfa',
        junction: '#22d3ee',
        interchange: '#22d3ee',
        warn: '#fbbf24',
        bolt: '#fbbf24',
        clear: '#fbbf24',
        clouds: '#94a3b8',
        rain: '#38bdf8',
        snow: '#bae6fd',
        contract: '#fbbf24'
    };

    function colorFor(key) {
        if (COLORS[key]) return COLORS[key];
        const g = SC.GOODS && SC.GOODS[key];
        return (g && g.color) || '#22d3ee';
    }

    // Map legacy emoji characters (used inside SC.GOODS and render-network)
    // back to vector icon keys so canvas draw sites automatically upgrade.
    const EMOJI_MAP = {
        '⭐': 'hq',
        '🏢': 'city',
        '🔬': 'lab',
        '🅿️': 'yard',
        '➕': 'interchange',
        '🔀': 'junction',
        '⚠️': 'warn',
        '⚠': 'warn',
        '⚡': 'bolt',
        '☀️': 'clear',
        '☁️': 'clouds',
        '🌧️': 'rain',
        '❄️': 'snow'
    };
    let goodsMapped = false;
    function ensureGoodsMap() {
        if (goodsMapped || !SC.GOODS) return;
        goodsMapped = true;
        for (const k of Object.keys(SC.GOODS)) {
            if (SC.GOODS[k].emoji) EMOJI_MAP[SC.GOODS[k].emoji] = k;
        }
    }

    function resolveKey(keyOrEmoji) {
        if (!keyOrEmoji) return null;
        if (DEFS[keyOrEmoji]) return keyOrEmoji;
        ensureGoodsMap();
        return EMOJI_MAP[keyOrEmoji] || null;
    }

    // Inline SVG string for DOM usage. Inherits `currentColor` unless `color`
    // is passed (or `goodColor` is true, which tints product icons in their hue).
    function svg(key, opts) {
        const k = resolveKey(key);
        const paths = k && DEFS[k];
        if (!paths) return '';
        const o = opts || {};
        const cls = o.cls ? `sc-ico ${o.cls}` : 'sc-ico';
        const col = o.color || (o.tint ? colorFor(k) : '');
        const style = col ? ` style="color:${col}"` : '';
        const body = paths.map(d => `<path d="${d}"/>`).join('');
        return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"${style}>${body}</svg>`;
    }

    // Product icon helper (automatically tinted with the product's neon color).
    function good(id, cls) {
        return svg(id, { tint: true, cls: cls ? `sc-ico-good ${cls}` : 'sc-ico-good' });
    }

    // Compiled Path2D cache for synchronous 60fps Canvas 2D drawing.
    const pathCache = {};
    function pathsFor(k) {
        if (!pathCache[k]) {
            pathCache[k] = DEFS[k].map(d => new Path2D(d));
        }
        return pathCache[k];
    }

    function draw(ctx, keyOrEmoji, sx, sy, size, overrideColor) {
        const k = resolveKey(keyOrEmoji);
        if (!k || !DEFS[k]) return false;
        const ps = pathsFor(k);
        const col = overrideColor || colorFor(k);
        const s = size / 24;
        ctx.save();
        ctx.translate(sx - size * 0.5, sy - size * 0.5);
        ctx.scale(s, s);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // Subtle dark halo behind strokes so icons stay crisp on bright roofs/terrain.
        ctx.strokeStyle = 'rgba(6, 12, 24, 0.85)';
        ctx.lineWidth = 4.2;
        for (let i = 0; i < ps.length; i++) ctx.stroke(ps[i]);
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.15;
        for (let i = 0; i < ps.length; i++) ctx.stroke(ps[i]);
        ctx.restore();
        return true;
    }

    SC.icons = { svg, good, draw, resolveKey, colorFor, has: k => !!resolveKey(k) };
})();
