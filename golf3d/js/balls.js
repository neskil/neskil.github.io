/* Golf ball cosmetics catalog and metadata.

   Pure data — no DOM, no three.js, no WebGL — so pure logic tests (`tests.html`),
   shader tests (`shader-tests.html`), the game (`index.html`), turntable and editor
   can all share the exact same catalog and star prices.

   Players earn stars across courses and World Tour holes and spend them here.
   Every shelf climbs five tiers (TIERS below): an item opens once every item
   of the tier under it on the same shelf is owned (scoring.tierStatus). */
window.G3 = window.G3 || {};
(function (G3) {
    'use strict';

    var CATEGORIES = [
        { id: 'all',     name: 'All' },
        { id: 'tour',    name: 'Tour' },
        { id: 'pattern', name: 'Patterns' },
        { id: 'novelty', name: 'Other Sports' },
        { id: 'shader',  name: 'Shader FX' },
        { id: 'glass',   name: 'Glass & Void' }
    ];

    /* The economy: 456 stars in the game (378 on the twenty-one courses, 78
       on the World Tour). The thirty-three balls cost 231, the sixteen club
       finishes 101, the eleven bags 52, the twelve hole-in celebrations 45
       and the nine trails 25, so 454 buys everything with two to spare. The
       celebrations, Plasma Globe, Thunderstrike, three finishes and then the
       tiers' new items, the Doomsday Moon and the Trails shelf (v1.329.0)
       each went in by taking a star or a few off the dearer things — never
       adding one, so nothing a player owns can cost more than they paid: a
       new item past them means re-pricing, not loosening the test.

       The tiers (v1.329.0, the owner: "make the later stuff not unlock until
       you unlocked the previous tier"). `tier` is 1–5 on every item, the
       catalog of each shelf runs in tier order and in rising price inside a
       tier, and the top of one tier never costs more than the bottom of the
       next. A tier is shut until all but TIER_SKIP of the items in the tiers
       below it on the same shelf are owned (v1.330.0, the owner: "some
       leeway … so you can skip some steps. Similar to the unlocks works in
       helldiver's 2"); buying in any order is still true inside a tier.

       Stars and a tier are not the only price at the top. An item with a
       `lock` also needs the achievement of that name met (LOCKS below, judged
       by `scoring.lockStatus`), so the showpieces are earned by playing the
       game widely rather than by grinding one course for stars. */
    // How many items on a shelf may be passed over and the climb go on (scoring.tierStatus).
    var TIER_SKIP = 3;
    var TIERS = [
        { n: 1, name: 'Range' },
        { n: 2, name: 'Clubhouse' },
        { n: 3, name: 'Pro' },
        { n: 4, name: 'Major' },
        { n: 5, name: 'Legend' }
    ];
    var BALLS = [
        {
            id: 'tour-white',
            name: 'Tour White',
            cost: 0, tier: 1,
            category: 'tour',
            badge: 'Classic',
            inspired: 'Classic Cast Urethane Tour',
            blurb: 'Crisp pearlescent white urethane, 492 geodesic dimples, equatorial seam and brass sight line.',
            mode: 'tour',
            colors: ['#f7f5ee', '#b9382c', '#c9a352'],
            swatch: { type: 'stripe', base: '#f7f5ee', accent: '#b9382c', trim: '#c9a352' }
        },
        {
            id: 'optic-yellow',
            name: 'Hi-Vis Volt',
            cost: 2, tier: 1,
            category: 'tour',
            badge: 'Tour',
            inspired: 'Pro Optic Yellow',
            blurb: 'High-contrast electric tour yellow-lime engineered to track cleanly against overcast dusk skies.',
            mode: 'optic',
            colors: ['#e8f235', '#1b263b', '#9db316'],
            swatch: { type: 'stripe', base: '#e8f235', accent: '#1b263b', trim: '#9db316' }
        },
        {
            id: 'tennis',
            name: 'Baseline Fuzz',
            cost: 2, tier: 1,
            category: 'novelty',
            badge: 'Tennis',
            inspired: 'Pressurised Tennis Ball',
            blurb: 'Optic-yellow felt you can almost feel, wrapped in the white rubber seam of a fresh can. Plays like a golf ball, sounds like one too.',
            mode: 'tennis',
            colors: ['#cfe23a', '#f4f4ea', '#9fb21c'],
            swatch: { type: 'plain', base: '#cfe23a' }
        },
        {
            id: 'beach-ball',
            name: 'Beach Day',
            cost: 2, tier: 1,
            category: 'novelty',
            badge: 'Beach',
            inspired: 'Inflatable Beach Ball',
            blurb: 'Six bright vinyl gores and two white caps, straight off the sand. It keeps the weight of a golf ball, sadly for the windmill.',
            mode: 'beach',
            colors: ['#e2302a', '#2a6ad8', '#f5c71f'],
            swatch: { type: 'plain', base: '#e2302a' }
        },
        {
            id: 'volleyball',
            name: 'Match Point',
            cost: 2, tier: 1,
            category: 'novelty',
            badge: 'Volley',
            inspired: 'Beach Volleyball',
            blurb: 'Eighteen soft panels in three swirling bands of white, sky blue and sunshine yellow. Bump, set, putt.',
            mode: 'volley',
            colors: ['#f4f4ee', '#2a62c9', '#f2c230'],
            swatch: { type: 'plain', base: '#2a62c9' }
        },
        {
            id: 'coral-matte',
            name: 'Crimson Flare',
            cost: 3, tier: 2,
            category: 'tour',
            badge: 'Matte',
            inspired: 'Anodized Matte Tour Red',
            blurb: 'Velvety satin crimson shell with soft polymer scatter and a crisp chalk putting bar.',
            mode: 'matte',
            colors: ['#d9383a', '#f7f5ee', '#8f1d22'],
            swatch: { type: 'stripe', base: '#d9383a', accent: '#f7f5ee', trim: '#8f1d22' }
        },
        {
            id: 'basketball',
            name: 'Full Court',
            cost: 3, tier: 2,
            category: 'novelty',
            badge: 'Hoops',
            inspired: 'Pebbled Basketball',
            blurb: 'Pebble-grain orange leather with black channel ribs. The only thing in the bag that wants to be bounced.',
            mode: 'basketball',
            colors: ['#d65d1c', '#141210', '#a8461a'],
            swatch: { type: 'plain', base: '#d65d1c' }
        },
        {
            id: 'baseball',
            name: 'Seventh Inning',
            cost: 3, tier: 2,
            category: 'novelty',
            badge: 'Diamond',
            inspired: 'Stitched Baseball',
            blurb: 'White horsehide and a hundred and eight red stitches in a double row, scuffed just enough to look used.',
            mode: 'baseball',
            colors: ['#f3efe2', '#c41c22', '#d8d2c0'],
            swatch: { type: 'plain', base: '#f3efe2' }
        },
        {
            id: 'eight-ball',
            name: 'Behind the Eight',
            cost: 3, tier: 2,
            category: 'novelty',
            badge: 'Billiards',
            inspired: 'Black Eight Ball',
            blurb: 'Lacquered black with the white roundel and the eight on it. Sink it last.',
            mode: 'eightball',
            pose: [0.2, -0.45],   // the shop thumbnail turns the marking to face you
            colors: ['#0d0d10', '#f4f2ea', '#2a2a30'],
            swatch: { type: 'plain', base: '#0d0d10' }
        },
        {
            id: 'football',
            name: 'Classic Panel',
            cost: 3, tier: 2,
            category: 'novelty',
            badge: 'Football',
            inspired: 'Black-and-White Panel Football',
            blurb: 'Twelve black pentagons, twenty white hexagons, stitched along every seam: the ball everyone draws when they draw a football.',
            mode: 'football',
            colors: ['#f4f4ef', '#111114', '#bfc2c4'],
            swatch: { type: 'plain', base: '#f4f4ef' }
        },
        {
            id: 'bowling',
            name: 'Strike Night',
            cost: 3, tier: 2,
            category: 'novelty',
            badge: 'Bowling',
            inspired: 'Reactive Resin Bowling Ball',
            blurb: 'Polished purple resin swirled with magenta, three finger holes drilled into it. Rolls true; knocks over nothing.',
            mode: 'bowling',
            pose: [0.2, -0.45],   // the shop thumbnail turns the marking to face you
            colors: ['#3b1666', '#c43a8e', '#120a24'],
            swatch: { type: 'plain', base: '#3b1666' }
        },
        {
            id: 'disco',
            name: 'Mirror Ball',
            cost: 3, tier: 2,
            category: 'novelty',
            badge: 'Disco',
            inspired: 'Mirrored Disco Ball',
            blurb: 'Hundreds of flat mirror tiles that catch the sun one at a time and throw it back as it turns.',
            mode: 'disco',
            colors: ['#c8ccd4', '#8e939c', '#ffffff'],
            swatch: { type: 'plain', base: '#c8ccd4' }
        },
        {
            id: 'cricket',
            name: 'Red Cherry',
            cost: 3, tier: 2,
            category: 'novelty',
            badge: 'Cricket',
            inspired: 'Leather Cricket Ball',
            blurb: 'Polished red leather and a proud white seam of six stitched rows round its middle, scuffed on one side from the bowler\u2019s trousers.',
            mode: 'cricket',
            colors: ['#9e1a1c', '#f1ead8', '#5a0c0e'],
            swatch: { type: 'plain', base: '#9e1a1c' }
        },
        {
            id: 'triple-track',
            name: 'Triple Track',
            cost: 4, tier: 3,
            category: 'tour',
            badge: 'Tour',
            inspired: 'Vernier 3-Line Alignment',
            blurb: 'Three parallel putting lines — crimson center flanked by cobalt rails — for dead-straight reads.',
            mode: 'triple',
            colors: ['#f6f4ec', '#cc2936', '#2155b8'],
            swatch: { type: 'triple', base: '#f6f4ec', center: '#cc2936', side: '#2155b8' }
        },
        {
            id: 'tour-divide',
            name: 'Half & Half',
            cost: 5, tier: 3,
            category: 'tour',
            badge: 'Spin',
            inspired: '50/50 Dual-Tone Divide',
            blurb: 'Ruby crimson fused 50/50 with championship gold so every degree of topspin and sidespin reads.',
            mode: 'divide',
            colors: ['#c92b39', '#eab63e', '#261d19'],
            swatch: { type: 'divide', left: '#c92b39', right: '#eab63e' }
        },
        {
            id: 'featherie',
            name: 'Featherie',
            cost: 6, tier: 3,
            category: 'tour',
            badge: 'Heritage',
            inspired: 'Hand-Stitched Leather, c. 1840',
            blurb: 'Before dimples: oiled cowhide stitched tight over a hatful of boiled feathers, with a waxed-linen seam all round.',
            mode: 'featherie',
            colors: ['#b98a55', '#6b4527', '#efe2c4'],
            swatch: { type: 'featherie', base: '#b98a55', dark: '#6b4527', thread: '#efe2c4' }
        },
        {
            id: 'pix-tour',
            name: 'Pix Diamond',
            cost: 6, tier: 3,
            category: 'pattern',
            badge: 'Tour',
            inspired: 'ClearPath Geometric Clusters',
            blurb: 'Twelve symmetric orange-and-navy diamond clusters framing an unmissable roll pattern.',
            mode: 'pix',
            colors: ['#f5f3ea', '#e86624', '#1b2c4e'],
            swatch: { type: 'dots', base: '#f5f3ea', a: '#e86624', b: '#1b2c4e' }
        },
        {
            id: 'truvis-club',
            name: 'Checkered Classic',
            cost: 7, tier: 3,
            category: 'pattern',
            badge: 'Pattern',
            inspired: 'Soccer-Pentagon Tour Print',
            blurb: 'Sharp dodecahedral pentagons in clubhouse cobalt across bright tour white to make the ball read bigger.',
            mode: 'truvis',
            colors: ['#f6f4ec', '#20457c', '#c9a352'],
            swatch: { type: 'pentagon', base: '#f6f4ec', accent: '#20457c', trim: '#c9a352' }
        },
        {
            id: 'splatter-drip',
            name: 'Clubhouse Drip',
            cost: 8, tier: 3,
            category: 'pattern',
            badge: 'Custom',
            inspired: 'Paint-Splatter Tour Drip',
            blurb: 'Fresh bone urethane flung with teal, coral, brass and midnight paint splatters all round.',
            mode: 'splatter',
            colors: ['#f3f0e6', '#21a698', '#e25c4b', '#d9a441'],
            swatch: { type: 'splatter', base: '#f3f0e6', palette: ['#21a698', '#e25c4b', '#d9a441', '#223866'] }
        },
        {
            id: 'woodland-camo',
            name: 'Woodland Camo',
            cost: 8, tier: 3,
            category: 'pattern',
            badge: 'Camo',
            inspired: 'Tactical Peat & Moss',
            blurb: 'Layered organic camouflage in forest moss, olive sage, bark clay and dark peat.',
            mode: 'camo',
            colors: ['#4b6137', '#7b8b52', '#8f7854', '#22281d'],
            swatch: { type: 'camo', palette: ['#4b6137', '#7b8b52', '#8f7854', '#22281d'] }
        },
        {
            id: 'circuit',
            name: 'Overclock',
            cost: 8, tier: 4,
            category: 'shader',
            badge: 'Live Shader',
            inspired: 'Printed Circuit Board',
            blurb: 'Solder-mask green with gold traces and vias all over it, and pulses of light racing along the tracks to a chip that glows at the top.',
            mode: 'circuit',
            animated: true,
            colors: ['#0d3b26', '#e6b84a', '#62ffb0'],
            swatch: { type: 'plain', base: '#0d3b26' }
        },
        {
            id: 'doom-moon',
            name: 'Doomsday Moon',
            cost: 8, tier: 4,
            category: 'shader',
            badge: 'Battle Station',
            inspired: 'A Moon-Sized Battle Station',
            blurb: 'Not a moon: grey armour plating in a thousand panels, a trench round its middle with lights running along it, and a great dish in the north that charges up blue and fires.',
            mode: 'moon',
            pose: [0.3, -0.52],   // the shop thumbnail turns the dish to face you
            animated: true,
            colors: ['#8d9196', '#4c5157', '#5fd8ff'],
            swatch: { type: 'plain', base: '#8d9196' }
        },
        {
            id: 'lava-lamp',
            name: 'Lava Lamp',
            cost: 9, tier: 4,
            category: 'shader',
            badge: 'Animated',
            inspired: '1960s Lava Lamp',
            blurb: 'Glass full of warm violet liquid and soft blobs of glowing orange wax that swell, rise, split and sink again as it rolls.',
            mode: 'lavalamp',
            animated: true,
            colors: ['#3a0f5e', '#ff7a2a', '#ffcf5a'],
            swatch: { type: 'plain', base: '#3a0f5e' }
        },
        {
            id: 'carbon-gold',
            name: 'Forged Carbon',
            cost: 10, tier: 4,
            category: 'pattern',
            badge: 'Crafted',
            inspired: 'Woven Twill & Brass',
            blurb: 'Anisotropic carbon-fiber twill weave bound by an inlaid brushed-brass meridian ring.',
            mode: 'carbon',
            colors: ['#24272c', '#3d424b', '#d6b25e'],
            swatch: { type: 'carbon', base: '#24272c', weave: '#3d424b', ring: '#d6b25e' }
        },
        {
            id: 'rainbow-tie',
            name: 'Chroma Swirl',
            cost: 10, tier: 4,
            lock: 'kinds',
            category: 'shader',
            badge: 'Animated',
            inspired: 'Liquid Spectrum Shader',
            blurb: 'Flowing 3D spectral marbling churning beneath a mirror-clear urethane coat.',
            mode: 'rainbow',
            animated: true,
            colors: ['#ff4b6e', '#ffd147', '#35d0ba', '#6f7bff'],
            swatch: { type: 'rainbow' }
        },
        {
            id: 'plasma-globe',
            name: 'Plasma Globe',
            cost: 11, tier: 4,
            category: 'shader',
            badge: 'Live Shader',
            inspired: 'Tesla Plasma Lamp',
            blurb: 'A plasma lamp you can putt: violet lightning crawling from a glowing core out to the glass, with a hot spot wherever it touches.',
            mode: 'plasma',
            animated: true,
            colors: ['#0a0418', '#c46bff', '#ffb3f5'],
            swatch: { type: 'plasma' }
        },
        {
            id: 'holo-prism',
            name: 'Prismatic Holo',
            cost: 12, tier: 4,
            lock: 'ace',
            category: 'shader',
            badge: 'Shader FX',
            inspired: 'Thin-Film Iridescent Foil',
            blurb: 'View-angle thin-film interference and metallic micro-flakes that flash rainbow across every dimple.',
            mode: 'holo',
            animated: true,
            colors: ['#63e6e2', '#e77fff', '#ffe066'],
            swatch: { type: 'holo' }
        },
        {
            id: 'magma-core',
            name: 'Molten Ember',
            cost: 12, tier: 5,
            lock: 'tour',
            category: 'shader',
            badge: 'Emissive',
            inspired: 'Volcanic Obsidian Core',
            blurb: 'Charred basalt crust split by pulsing rivers of incandescent magma.',
            mode: 'magma',
            animated: true,
            colors: ['#1f1918', '#ff591e', '#ffd15c'],
            swatch: { type: 'magma' }
        },
        {
            id: 'cyber-wire',
            name: 'Neon Grid',
            cost: 13, tier: 5,
            lock: 'rounds',
            category: 'shader',
            badge: 'Shader FX',
            inspired: 'Challenge Mode Synth Grid',
            blurb: 'Deep synthwave obsidian laced with pulsing cyan and magenta laser meridians.',
            mode: 'cyber',
            animated: true,
            colors: ['#131026', '#33f0ff', '#ff47b6'],
            swatch: { type: 'cyber' }
        },
        {
            id: 'quicksilver',
            name: 'Quicksilver',
            cost: 13, tier: 5,
            lock: 'collector',
            category: 'shader',
            badge: 'Liquid Metal',
            inspired: 'A Drop of Mercury',
            blurb: 'A drop of liquid mirror: it holds the sky and the sun, and ripples keep running across it as if it had only just landed.',
            mode: 'chrome',
            animated: true,
            colors: ['#e8eef4', '#7d8a99', '#ffffff'],
            swatch: { type: 'plain', base: '#b8c2cc' }
        },
        {
            id: 'aurora',
            name: 'Northern Lights',
            cost: 15, tier: 5,
            lock: 'under',
            category: 'shader',
            badge: 'Animated',
            inspired: 'Arctic Midnight Links',
            blurb: 'A night sky in urethane: green and violet aurora curtains rippling slowly over a starfield.',
            mode: 'aurora',
            animated: true,
            colors: ['#0a1430', '#3cf0a0', '#a46bff'],
            swatch: { type: 'aurora' }
        },
        {
            id: 'crystal-glass',
            name: 'Crystal Glass',
            cost: 16, tier: 5,
            lock: 'courses',
            category: 'glass',
            badge: 'Glass Shader',
            inspired: 'Refractive Optical Crystal',
            blurb: 'Translucent faceted optical glass with Fresnel sky reflections, dispersion rim and suspended emerald prism core.',
            mode: 'glass',
            animated: true,
            transparent: true,
            colors: ['#aeeeff', '#34d8b4', '#ffffff'],
            swatch: { type: 'glass' }
        },
        {
            id: 'black-hole',
            name: 'Singularity',
            cost: 18, tier: 5,
            lock: 'perfect',
            category: 'glass',
            badge: 'Void Shader',
            inspired: 'Multiverse Accretion Horizon',
            blurb: 'A pocket gravitational singularity — pitch-dark event horizon framed by a warped golden-violet accretion ring.',
            mode: 'singularity',
            animated: true,
            colors: ['#07060b', '#ffb84d', '#8e5bff'],
            swatch: { type: 'singularity' }
        }
    ];

    /* Achievements a top-shelf item asks for besides its stars. `need` is the
       target, and scoring.lockStatus counts the player's progress to it. */
    var LOCKS = {
        kinds:   { need: 4,  title: 'All-Rounder',      text: 'Finish a round in all four kinds of course: mini, crazy, adventure and the long game' },
        /* Five different holes, not five aces: one generous hole could be
           played until it gave an ace (the owner, v1.201.0: "hole in one is
           quite easy on the right map"), and could hand out all five. */
        ace:     { need: 5,  title: 'Ace Hunter',       text: 'Make a hole in one on five different holes' },
        tour:    { need: 6,  title: 'Portal Hopper',    text: 'Earn stars on six Multiverse holes' },
        rounds:  { need: 10, title: 'Regular',          text: 'Finish ten rounds' },
        under:   { need: 1,  title: 'Under Par',        text: 'Finish a round under par' },
        courses: { need: 8,  title: 'Course Collector', text: 'Finish a round on eight different courses' },
        collector: { need: 200, title: 'Star Collector', text: 'Earn 200 stars' },
        perfect: { need: 6,  title: 'Perfect Card',     text: 'Three stars on all six holes of one course' }
    };
    /* The order the Achievements list shows them in: roughly the order a
       player meets them, from the one a good first round can give to the
       one that takes a course learned by heart. (Aces moved down the list
       when they became five different holes, v1.201.0.) */
    var LOCK_ORDER = ['under', 'kinds', 'tour', 'rounds', 'ace', 'courses', 'collector', 'perfect'];

    /* Club finishes: the second tab of the Pro Shop. A finish repaints every
       club in the bag at once — the lacquered `paint` panels, a tint on the
       head's steel, and the grips — and `paint: null` keeps each club's own
       colour, which is how the bag ships. Bought with the same stars as the
       balls and kept in the same list (`save.balls`), so the wallet is one
       wallet. */
    var CLUB_FINISHES = [
        {
            id: 'club-stock', kind: 'club', name: 'Factory Colours', cost: 0, tier: 1, badge: 'Classic',
            blurb: 'Every club in its own colour, as the bag ships: blue driver, orange five iron, gold wedge.',
            paint: null, head: null, grip: 0x1d2127,
            colors: ['#1f6fff', '#f97316', '#eab308', '#22c55e']
        },
        /* `fx` names the pattern the finish is worked in, per pixel (bag.js
           → cfShade), and `fxA`–`fxC` are its colours: what each one means
           is that pattern's business. `gripStyle` is the grip's: a leather
           `wrap`, a `cord`, or a wrap whose seams `glow`, stitched in
           `gripAccent`. `shaft` tints the shaft (chrome without it), and
           `animated` keeps the clock running for a pattern that moves. */
        {
            id: 'club-brass', kind: 'club', name: 'Clubhouse Brass', cost: 2, tier: 1, badge: 'Hammered',
            blurb: 'Hand-hammered brass heads with the patina of a hundred club nights, oxblood leather wraps and cream stitching.',
            paint: 0xc9a352, head: 0xc8a565, grip: 0x4a2620, fx: 'brass',
            gripStyle: 'wrap', gripAccent: 0xe8dcc0,
            colors: ['#c9a352', '#8a6a34', '#4a2620']
        },
        {
            id: 'club-blackout', kind: 'club', name: 'Blackout', cost: 3, tier: 1, badge: 'Stealth',
            blurb: 'Bead-blasted gunmetal with a laser-etched honeycomb you only see when the light finds it, a forged-carbon crown and a black shaft.',
            paint: 0x16181c, head: 0x3a3f47, grip: 0x101113, shaft: 0x23262b, fx: 'stealth',
            gripStyle: 'cord', gripAccent: 0x3a3f47,
            colors: ['#2a2d33', '#3f444c', '#101113']
        },
        {
            id: 'club-persimmon', kind: 'club', name: 'Persimmon', cost: 3, tier: 1, badge: 'Heritage',
            blurb: 'Oiled persimmon with the grain running right through the head, red fills like an old insert line and brown leather wraps: the woods your grandfather swore by.',
            paint: 0x8a1f1c, head: 0x5a2c14, grip: 0x3d2416, shaft: 0x9aa0a6, fx: 'wood', fxA: 0x1e0c05, fxB: 0x8a4e24,
            gripStyle: 'wrap', gripAccent: 0xe8dcc0,
            colors: ['#8a4d26', '#c07a40', '#9a2a22']
        },
        {
            id: 'club-copper', kind: 'club', name: 'Raw Copper', cost: 4, tier: 2, badge: 'Patina',
            blurb: 'Raw copper left out in the weather: heat-tinted where it was worked, blooming verdigris where it was not. Tan leather wraps.',
            paint: 0xd0703c, head: 0xd08a5c, grip: 0x7a5434, fx: 'patina', fxA: 0x4fa592,
            gripStyle: 'wrap', gripAccent: 0x3f2a1a,
            colors: ['#d0703c', '#4fa592', '#7a5434']
        },
        {
            id: 'club-racing', kind: 'club', name: 'Racing Green', cost: 5, tier: 2, badge: 'Lacquer',
            blurb: 'Deep green metal-flake lacquer that sparkles as it turns, cream fills and cream grips with green stitching, like an old roadster.',
            paint: 0xece3c8, head: 0x175c3a, grip: 0xe8dfc8, fx: 'flake', fxA: 0x6dffa6,
            gripStyle: 'wrap', gripAccent: 0x1f6b45,
            colors: ['#1f6b45', '#ece3c8', '#a6b0b8']
        },
        {
            id: 'club-marble', kind: 'club', name: 'Carrara', cost: 5, tier: 2, badge: 'Marble',
            blurb: 'Heads cut from white Carrara marble, grey veins wandering through them and the odd one traced in gold leaf. Gold fills, white grips stitched in gold.',
            paint: 0xd6b25e, head: 0xeceae4, grip: 0xf2f0ea, shaft: 0xd8d4cc, fx: 'marble', fxA: 0x5d626a, fxB: 0xd9b25a,
            gripStyle: 'wrap', gripAccent: 0xd6b25e,
            colors: ['#eceae4', '#5d626a', '#d9b25a']
        },
        {
            id: 'club-glacier', kind: 'club', name: 'Glacier', cost: 6, tier: 2, badge: 'Crackle',
            blurb: 'Frosted silver crazed like old lake ice, with blue light in the cracks, ice-blue fills and white grips.',
            paint: 0x7fd3ff, head: 0xd4e2ec, grip: 0xeef2f5, fx: 'crackle', fxA: 0x3aa7e8, fxB: 0x9fdcff,
            gripStyle: 'wrap', gripAccent: 0x7fd3ff,
            colors: ['#7fd3ff', '#cfdde8', '#eef2f5']
        },
        {
            id: 'club-damascus', kind: 'club', name: 'Damascus', cost: 7, tier: 3, badge: 'Forged',
            blurb: 'Folded steel, etched so every layer of the forging shows in the head as a wave of bright and dark. Gunmetal fills, dark leather wraps.',
            paint: 0x3b3f46, head: 0xc5ccd3, grip: 0x2a1d16, fx: 'damascus', fxA: 0x464b53, fxB: 0x1a1c20,
            gripStyle: 'wrap', gripAccent: 0x9aa3ad,
            colors: ['#c5ccd3', '#2b2e33', '#2a1d16']
        },
        {
            id: 'club-rose', kind: 'club', name: 'Rose Gold', cost: 8, tier: 3, badge: 'Guilloché',
            blurb: 'Rose-gold heads engine-turned like a watch case, pearl blush fills that shift to gold edge-on, and ivory grips.',
            paint: 0xe39a8f, head: 0xd9a48c, grip: 0xf1e9dd, shaft: 0xd8b0a0, fx: 'guilloche', fxA: 0xf3cf8a,
            gripStyle: 'wrap', gripAccent: 0xd9a48c,
            colors: ['#e39a8f', '#d9a48c', '#f1e9dd']
        },
        {
            id: 'club-oilslick', kind: 'club', name: 'Oil Slick', cost: 8, tier: 3, badge: 'Iridescent',
            blurb: 'Black chrome under a film of oil: every colour of a puddle in the car park, sliding across the head as it turns.',
            paint: 0x1a1426, head: 0x30343c, grip: 0x121116, shaft: 0x2c2f36, fx: 'oilslick', fxA: 0x1a1426, animated: true,
            gripStyle: 'wrap', gripAccent: 0x6a4cff,
            colors: ['#7a5cff', '#1fd1c1', '#ff5fa2']
        },
        {
            id: 'club-stained', kind: 'club', name: 'Stained Glass', cost: 8, tier: 3, badge: 'Leaded',
            blurb: 'Every head a chapel window: panes of ruby, cobalt, emerald and amber held in black lead and lit from inside, the light moving through them as the club turns.',
            paint: 0x1f5bd8, head: 0x15161a, grip: 0x141416, shaft: 0x2a2b30, fx: 'stained', animated: true,
            fxA: 0xd0202a, fxB: 0x1f5bd8, fxC: 0x2fb35a, gripStyle: 'wrap', gripAccent: 0xe0a830,
            colors: ['#d0202a', '#1f5bd8', '#e0a830']
        },
        {
            id: 'club-tour-gold', kind: 'club', name: 'Tour Gold', cost: 9, tier: 4, badge: 'Trophy', lock: 'under',
            blurb: 'Diamond-cut gold that throws a glint across its facets every few seconds, black lacquer fills and a gold shaft: the set they hand you with the trophy.',
            paint: 0x16181c, head: 0xe0b44a, grip: 0x16181c, shaft: 0xd6ad4c, fx: 'trophy', fxA: 0xffe2a0, animated: true,
            gripStyle: 'wrap', gripAccent: 0xe0b44a,
            colors: ['#e0b44a', '#16181c', '#f5d37a']
        },
        {
            id: 'club-frostbite', kind: 'club', name: 'Frostbite', cost: 10, tier: 4, badge: 'Extreme', lock: 'tour',
            blurb: 'Hoarfrost grown over ice-blue heads, glacier-cyan veins breathing under it, ice crystals that glitter as it turns, and grips with glowing seams.',
            paint: 0x9ff3ff, head: 0x9fd8f5, grip: 0xf4f9fc, glow: 'ice', emissive: 0x3cc8f0, headGlow: 0x1f6e94,
            fx: 'frost', fxA: 0x38c6ff, fxB: 0x7ff0ff, gripStyle: 'glow', gripAccent: 0x3cc8f0,
            colors: ['#9ff3ff', '#d8f1ff', '#2fb8e8']
        },
        {
            id: 'club-inferno', kind: 'club', name: 'Inferno', cost: 11, tier: 5, badge: 'Extreme', lock: 'perfect',
            blurb: 'Charred black heads with lava creeping through the cracks, fills that burn like a forge and scorched leather grips glowing at the seams.',
            paint: 0xff6a1a, head: 0x2a1f1b, grip: 0x3a1a10, shaft: 0x2a2320, glow: 'fire', emissive: 0xff4a0a, headGlow: 0x8a2a06,
            fx: 'lava', fxA: 0xff3a06, fxB: 0xffc23a, gripStyle: 'glow', gripAccent: 0xff5a14,
            colors: ['#ff6a1a', '#2a1f1b', '#ffd15c']
        },
        {
            id: 'club-nebula', kind: 'club', name: 'Nebula', cost: 12, tier: 5, badge: 'Extreme', lock: 'kinds',
            blurb: 'A pocket of deep space in every head: violet and teal gas drifting slowly through it, stars twinkling, fills lit from inside.',
            paint: 0x2a1850, head: 0x0d1030, grip: 0x0b0b14, shaft: 0x1c1d2a, fx: 'nebula', animated: true,
            fxA: 0x7a3cff, fxB: 0x1fc8d8, fxC: 0xff4fb0, gripStyle: 'glow', gripAccent: 0x8a5cff,
            colors: ['#7a3cff', '#1fc8d8', '#ff4fb0']
        }
    ];

    /* Bag skins: the fourth shelf, worn by the bag in the corner (bag.js →
       setSkin / paintBag). `print` is one of bag.js's tileable PRINTS laid
       over the body's cloth; without one the body is `body`. `band` is the
       ring under the cuff that carries the name, `accent` the piping, `trim`
       the moulded top, foot and strap (`lid` the top alone when it differs),
       and `ink` / `inkAccent` the name and the rule under it. Kept in
       `save.balls` like everything else, equipped on `save.bag`. */
    var BAG_SKINS = [
        {
            id: 'bag-stock', kind: 'bag', name: 'Tour Navy', cost: 0, tier: 1, badge: 'Classic',
            blurb: 'The bag it came in: navy nylon, a white band with the name on it and sky-blue piping.',
            colors: ['#1b2b4b', '#eef2f7', '#38bdf8']
        },
        {
            id: 'bag-staff', kind: 'bag', name: 'Staff White', cost: 2, tier: 1, badge: 'Tour',
            blurb: 'A tour staff bag: gloss white with a red band and black trim, made to be seen on television.',
            body: 0xf1f3f5, band: 0xc8202e, accent: 0x15171b, trim: 0x15171b, ink: 0xffffff, inkAccent: 0x15171b, rough: 0.34,
            colors: ['#f1f3f5', '#c8202e', '#15171b']
        },
        {
            id: 'bag-houndstooth', kind: 'bag', name: 'Houndstooth', cost: 3, tier: 1, badge: 'Tweed',
            blurb: 'Black and cream houndstooth wool, a black band, cream piping and tan leather trim: the cap your caddie wore, made into a bag.',
            print: 'houndstooth', band: 0x16161a, accent: 0xefe6d2, trim: 0x7a5434, ink: 0xefe6d2, inkAccent: 0xc9a352, rough: 0.82,
            colors: ['#efe6d2', '#16161a', '#7a5434']
        },
        {
            id: 'bag-tartan', kind: 'bag', name: 'Clubhouse Tartan', cost: 3, tier: 2, badge: 'Heritage',
            blurb: 'Red tartan woven with green and navy, a cream band and brass piping — the bag in the members’ locker room.',
            print: 'tartan', band: 0xeee3c8, accent: 0xc9a352, accentMetal: true, trim: 0x1d1a16, ink: 0x6d1218, inkAccent: 0xc9a352, rough: 0.75,
            colors: ['#9e1b22', '#123420', '#c9a352']
        },
        {
            id: 'bag-camo', kind: 'bag', name: 'Fairway Camo', cost: 4, tier: 2, badge: 'Outdoor',
            blurb: 'Woodland camouflage in fairway greens with an olive band. Lose it in the rough on purpose.',
            print: 'camo', band: 0x3b4a26, accent: 0xd8c690, trim: 0x22281a, ink: 0xd8c690, inkAccent: 0xe9b44c, rough: 0.8,
            colors: ['#5b6b3a', '#3b4a26', '#8a8a55']
        },
        {
            id: 'bag-argyle', kind: 'bag', name: 'Argyle', cost: 4, tier: 2, badge: 'Knit',
            blurb: 'A sweater-vest argyle in navy, burgundy and moss with a cream overcheck, a cream band and burgundy piping. Plus-fours not included.',
            print: 'argyle', band: 0xeee3c8, accent: 0x7a1c2c, trim: 0x15203a, ink: 0x15203a, inkAccent: 0x7a1c2c, rough: 0.8,
            colors: ['#1d2c52', '#7a1c2c', '#4d6b3a']
        },
        {
            id: 'bag-tropical', kind: 'bag', name: 'Aloha', cost: 5, tier: 3, badge: 'Resort',
            blurb: 'A loud Hawaiian shirt of a bag: hibiscus and palm fronds on deep teal, a coral band and white piping. Strictly for the nineteenth hole.',
            print: 'tropical', band: 0xf06a4f, accent: 0xffffff, trim: 0x0b2f33, ink: 0xffffff, inkAccent: 0xffd27a, rough: 0.6,
            colors: ['#0f5a5e', '#f06a4f', '#f7c948']
        },
        {
            id: 'bag-leopard', kind: 'bag', name: 'Leopard Leather', cost: 6, tier: 3, badge: 'Leather',
            blurb: 'Leopard-print leather, black patent trim, a cream band and gold piping. Loud, and it knows it.',
            print: 'leopard', band: 0xf3e8d2, accent: 0xd8aa48, accentMetal: true, trim: 0x111112, ink: 0x111112, inkAccent: 0xd8aa48, rough: 0.42,
            colors: ['#e2b06a', '#20150c', '#d8aa48']
        },
        {
            id: 'bag-zebra', kind: 'bag', name: 'Zebra Hide', cost: 7, tier: 3, badge: 'Leather',
            blurb: 'Black and cream zebra stripes on soft hide, a black band and silver piping.',
            print: 'zebra', band: 0x16161a, accent: 0xd5dbe2, accentMetal: true, trim: 0x16161a, ink: 0xefe8da, inkAccent: 0xd5dbe2, rough: 0.5,
            colors: ['#efe8da', '#16161a', '#d5dbe2']
        },
        {
            id: 'bag-croc', kind: 'bag', name: 'Emerald Croc', cost: 8, tier: 4, badge: 'Leather',
            blurb: 'Embossed crocodile in deep emerald, with gold hardware and a gold top. The one in the pro’s office.',
            print: 'croc', band: 0x0e2318, accent: 0xd9b25a, accentMetal: true, trim: 0x0b140f, lid: 0xd9b25a, lidMetal: true,
            ink: 0xd9b25a, inkAccent: 0xf0d58a, rough: 0.3,
            colors: ['#21402c', '#d9b25a', '#0d1f16']
        },
        {
            id: 'bag-carbon', kind: 'bag', name: 'Carbon Weave', cost: 10, tier: 5, badge: 'Trophy', lock: 'courses',
            blurb: 'Carbon-fibre twill with a chrome top and electric-lime piping, for the player who has been everywhere.',
            print: 'carbon', band: 0x15181d, accent: 0xc6ff3d, trim: 0x0c0d10, lid: 0xc9d1d9, lidMetal: true,
            ink: 0xc6ff3d, inkAccent: 0xffffff, rough: 0.28, metal: 0.25,
            colors: ['#3a4048', '#101216', '#c6ff3d']
        }
    ];

    /* Hole-in celebrations: the third shelf. What goes off over the cup on a
       hole in one — the equipped one, in the ace's replay (any other drop
       gets the plain pop). How each one moves is js/celebrate.js; this is what
       they are called and what they cost. Kept in `save.balls` like the
       rest, equipped on `save.cele`. */
    var CELEBRATIONS = [
        {
            id: 'cele-classic', kind: 'cele', name: 'Cup Sparkle', cost: 0, tier: 1, badge: 'Classic',
            blurb: 'A pop of gold sparks off the lip and a ring across the green. Quiet, tidy, the clubhouse way.',
            colors: ['#ffd36a', '#fff8e8']
        },
        {
            id: 'cele-confetti', kind: 'cele', name: 'Confetti Cannon', cost: 1, tier: 1, badge: 'Party',
            blurb: 'Three cannon shots of paper out of the cup, fluttering down on the green round the flag.',
            colors: ['#ff4d6d', '#ffd23f', '#3ec1ff', '#7be067']
        },
        {
            id: 'cele-bubbles', kind: 'cele', name: 'Bubble Bath', cost: 2, tier: 1, badge: 'Bubbly',
            blurb: 'The cup foams over: soap bubbles wobble up out of it catching rainbows, drift over the flag and pop one by one.',
            colors: ['#bfe9ff', '#ffc4f0', '#ffffff']
        },
        {
            id: 'cele-geyser', kind: 'cele', name: 'Geyser', cost: 2, tier: 2, badge: 'Nature',
            blurb: 'The cup blows: a column of spray five units high, a splash ring and the drops raining back.',
            colors: ['#4fb6ff', '#9fe2ff', '#ffffff']
        },
        {
            id: 'cele-jackpot', kind: 'cele', name: 'Jackpot', cost: 3, tier: 2, badge: 'Lucky',
            blurb: 'Ding ding ding: a fountain of gold coins pours out of the cup, spinning as they fly, and rains down in a glittering heap round the flag.',
            colors: ['#ffd23f', '#c99a2e', '#fff3b0']
        },
        {
            id: 'cele-shockwave', kind: 'cele', name: 'Shockwave', cost: 3, tier: 2, badge: 'Impact',
            blurb: 'A flash, three rings racing out across the green and a skirt of sparks and dust thrown off it.',
            colors: ['#ffcf6a', '#c9a352', '#ff7a2a']
        },
        {
            id: 'cele-fireworks', kind: 'cele', name: 'Fireworks', cost: 4, tier: 3, badge: 'Show',
            blurb: 'Three rockets out of the cup on fizzing trails, each bursting in its own colour over the flag.',
            colors: ['#ff4d5e', '#45d0ff', '#ffd447', '#7dff8a']
        },
        {
            id: 'cele-thunder', kind: 'cele', name: 'Thunderstrike', cost: 4, tier: 3, badge: 'Storm',
            blurb: 'A storm cloud gathers over the flag and lightning hits the cup — twice — with a flash, a shock ring, sparks off the lip and the green left crackling.',
            colors: ['#a8d4ff', '#ffffff', '#3b4150']
        },
        {
            id: 'cele-ember', kind: 'cele', name: 'Ember Spiral', cost: 5, tier: 3, badge: 'Elemental',
            blurb: 'A fire twister winds up out of the cup in a column of light and bursts into embers at the top.',
            colors: ['#ffa53a', '#c4200a', '#fff0a0']
        },
        {
            id: 'cele-meteors', kind: 'cele', name: 'Meteor Shower', cost: 6, tier: 4, badge: 'Cosmic',
            blurb: 'Shooting stars streak down round the flag, each landing in a flash of sparks, and the last and biggest goes straight in the cup.',
            colors: ['#ffb36a', '#9fd8ff', '#ffffff']
        },
        {
            id: 'cele-supernova', kind: 'cele', name: 'Supernova', cost: 7, tier: 4, badge: 'Extreme', lock: 'rounds',
            blurb: 'A white flash, a pillar of light ten units tall and a shell of ice-blue and gold blown out in every direction.',
            colors: ['#9fe9ff', '#ffd36a', '#ffffff']
        },
        {
            id: 'cele-singularity', kind: 'cele', name: 'Singularity', cost: 8, tier: 5, badge: 'Ace Hunter', lock: 'ace',
            blurb: 'A real black hole tears open over the cup, bends the course round it and drinks a spiral of light — then shuts, and lets it all go in a ripple through space.',
            colors: ['#b27bff', '#5fa8ff', '#ffc44d']
        },
        /* The Easter egg. Free, and not for sale: `secret` keeps it a "???"
           card on the shelf that buyBall refuses, until the save has finished
           `unlock.need` different holes (scoring.lockProgress 'holes'), when
           it turns up by itself (game.js → checkSecrets, the owner: "auto
           unlock after you played 20 maps"). `hint` is all the card says. */
        {
            id: 'cele-ducks', kind: 'cele', name: 'Rubber Duck Parade', cost: 0, badge: 'Secret', secret: true,
            unlock: { key: 'holes', need: 20 },
            hint: 'Finish twenty different holes and something will turn up.',
            blurb: 'Mother Duck rises out of the cup, a flock of ducklings drops in around her and waddles round the flag in a squeaking parade — then everybody jumps, and pop.',
            colors: ['#ffd21f', '#ff7a1a', '#9fe2ff']
        }
    ];

    /* Ball trails: the fifth shelf (v1.329.0, the owner: "add new category,
       ball trail? Could be fire, smoke, etc. … Standard is the white line").
       What each one looks like is trails.js (keyed by id, like celebrate.js);
       this is only what it costs and says. Kept in `save.balls` like
       everything else, equipped on `save.trail`. */
    var TRAILS = [
        {
            id: 'trail-classic', kind: 'trail', name: 'White Line', cost: 0, tier: 1, badge: 'Classic',
            blurb: 'The clubhouse streak: a thin white line behind a ball in the air, gone the moment it lands.',
            colors: ['#f2f4ea', '#c9cbbf']
        },
        {
            id: 'trail-stardust', kind: 'trail', name: 'Stardust', cost: 1, tier: 1, badge: 'Glitter',
            blurb: 'A gold streak, and glitter left hanging in the air behind the ball, twinkling as it drifts down.',
            colors: ['#ffd36a', '#fff4d0']
        },
        {
            id: 'trail-smoke', kind: 'trail', name: 'Smoke Signal', cost: 2, tier: 2, badge: 'Puff',
            blurb: 'Grey smoke pours off the ball and billows up behind it, as if it had been fired out of a cannon.',
            colors: ['#9a9a96', '#5c5c58']
        },
        {
            id: 'trail-rainbow', kind: 'trail', name: 'Double Rainbow', cost: 2, tier: 2, badge: 'Colourful',
            blurb: 'A streak that runs through the whole spectrum from head to tail, throwing coloured sparks off it.',
            colors: ['#ff4d6d', '#ffd23f', '#3ec1ff', '#7be067']
        },
        {
            id: 'trail-slime', kind: 'trail', name: 'Slime', cost: 3, tier: 3, badge: 'Gooey',
            blurb: 'Luminous green goo: a glowing streak, and fat drips falling off the ball and splatting wherever it rolls.',
            colors: ['#7dff4a', '#2f9a18']
        },
        {
            id: 'trail-frost', kind: 'trail', name: 'Frost', cost: 3, tier: 3, badge: 'Icy',
            blurb: 'An icy blue streak, a breath of cold mist and snowflakes left drifting down behind the ball.',
            colors: ['#9fe2ff', '#ffffff']
        },
        {
            id: 'trail-helix', kind: 'trail', name: 'Helix', cost: 4, tier: 4, badge: 'Neon',
            blurb: 'Two neon strands, cyan and magenta, twisting round each other behind the ball like a strand of DNA.',
            colors: ['#33e6ff', '#ff3fd8']
        },
        {
            id: 'trail-fire', kind: 'trail', name: 'Afterburner', cost: 4, tier: 4, badge: 'Blazing',
            blurb: 'The ball is on fire: white-hot at the core, flames licking off orange and red, embers flying and dark smoke behind.',
            colors: ['#ffe28a', '#ff7a1a', '#c8200e']
        },
        {
            id: 'trail-lightning', kind: 'trail', name: 'Storm Chaser', cost: 6, tier: 5, badge: 'Portal Hopper', lock: 'tour',
            blurb: 'A jagged bolt of lightning behind the ball, crackling and flickering and throwing sparks off as it goes.',
            colors: ['#a8d4ff', '#ffffff', '#5a7dff']
        }
    ];

    var BY_ID = {};
    for (var i = 0; i < BALLS.length; i++) BY_ID[BALLS[i].id] = BALLS[i];

    function ballById(id) {
        return (id && BY_ID[id]) ? BY_ID[id] : BALLS[0];
    }

    var CLUB_BY_ID = {};
    for (i = 0; i < CLUB_FINISHES.length; i++) CLUB_BY_ID[CLUB_FINISHES[i].id] = CLUB_FINISHES[i];
    function clubFinishById(id) {
        return (id && CLUB_BY_ID[id]) ? CLUB_BY_ID[id] : CLUB_FINISHES[0];
    }

    var BAG_BY_ID = {};
    for (i = 0; i < BAG_SKINS.length; i++) BAG_BY_ID[BAG_SKINS[i].id] = BAG_SKINS[i];
    function bagSkinById(id) {
        return (id && BAG_BY_ID[id]) ? BAG_BY_ID[id] : BAG_SKINS[0];
    }

    var CELE_BY_ID = {};
    for (i = 0; i < CELEBRATIONS.length; i++) CELE_BY_ID[CELEBRATIONS[i].id] = CELEBRATIONS[i];
    function celebrationById(id) {
        return (id && CELE_BY_ID[id]) ? CELE_BY_ID[id] : CELEBRATIONS[0];
    }

    var TRAIL_BY_ID = {};
    for (i = 0; i < TRAILS.length; i++) TRAIL_BY_ID[TRAILS[i].id] = TRAILS[i];
    function trailById(id) {
        return (id && TRAIL_BY_ID[id]) ? TRAIL_BY_ID[id] : TRAILS[0];
    }

    G3.BALL_CATEGORIES = CATEGORIES;
    G3.BALLS = BALLS;
    G3.ballById = ballById;
    G3.CLUB_FINISHES = CLUB_FINISHES;
    G3.clubFinishById = clubFinishById;
    // Everything the one wallet buys: what scoring's spentStars counts.
    G3.CELEBRATIONS = CELEBRATIONS;
    G3.celebrationById = celebrationById;
    G3.BAG_SKINS = BAG_SKINS;
    G3.bagSkinById = bagSkinById;
    G3.TRAILS = TRAILS;
    G3.trailById = trailById;
    G3.SHOP_ITEMS = BALLS.concat(CLUB_FINISHES, CELEBRATIONS, BAG_SKINS, TRAILS);
    G3.SHOP_LOCKS = LOCKS;
    G3.SHOP_TIERS = TIERS;
    G3.SHOP_TIER_SKIP = TIER_SKIP;
    G3.SHOP_LOCK_ORDER = LOCK_ORDER;

})(window.G3);
