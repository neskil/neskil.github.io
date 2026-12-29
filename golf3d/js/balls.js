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


    /* The economy (re-priced for the owner's "rebalance the reward points";
       the last prices were set when the game had 456 stars, and the real
       courses had since taken it near 1,200, so a few good rounds bought the
       shop). One band a tier, the same on every shelf: Range 1–3, Clubhouse
       4–6, Pro 7–9, Major 10–14, Legend 30–38. The first things cost one good
       hole, the last a course or two, and everything together about seven
       stars in ten of all there are (tests.html holds it between 60% and 80%).

       A price may go up as well as down. What was paid is kept in the save
       (`save.paid`), and WAS below is what everything cost before there was
       such a record, so nobody is ever charged again for something they own
       (scoring.spentStars takes the lower of paid and today's price).

       `retired: true` takes an item off the shelf for everyone who does not
       own it. `extra: true` is an item added to a shelf people were already
       climbing: owning one counts towards the tiers above, but it is never
       one of those asked for, so adding it shuts nobody out of a tier they
       had open (scoring.tierStatus).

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
    // What things cost up to v1.463, for a save with no record of what it paid.
    var WAS = {
        'optic-yellow': 2, 'tennis': 2, 'beach-ball': 2, 'volleyball': 2, 'basketball': 3,
        'baseball': 3, 'eight-ball': 3, 'football': 3, 'bowling': 3, 'disco': 3,
        'cricket': 3, 'triple-track': 4, 'featherie': 6, 'pix-tour': 6, 'truvis-club': 7,
        'splatter-drip': 8, 'woodland-camo': 8, 'circuit': 8, 'doom-moon': 8, 'lava-lamp': 9,
        'carbon-gold': 10, 'rainbow-tie': 10, 'plasma-globe': 11, 'holo-prism': 12, 'magma-core': 12,
        'cyber-wire': 13, 'quicksilver': 13, 'aurora': 15, 'crystal-glass': 16, 'black-hole': 18,
        'club-brass': 2, 'club-blackout': 3, 'club-persimmon': 3, 'club-copper': 4, 'club-racing': 5,
        'club-marble': 5, 'club-glacier': 6, 'club-damascus': 7, 'club-rose': 8, 'club-oilslick': 8,
        'club-stained': 8, 'club-tour-gold': 9, 'club-frostbite': 10, 'club-inferno': 11, 'club-nebula': 12,
        'bag-staff': 2, 'bag-houndstooth': 3, 'bag-tartan': 3, 'bag-camo': 4, 'bag-tropical': 5,
        'bag-leopard': 6, 'bag-zebra': 7, 'bag-croc': 8, 'bag-carbon': 10, 'cele-confetti': 1,
        'cele-bubbles': 2, 'cele-geyser': 2, 'cele-jackpot': 3, 'cele-shockwave': 3, 'cele-fireworks': 4,
        'cele-thunder': 4, 'cele-ember': 5, 'cele-meteors': 6, 'cele-supernova': 7, 'cele-singularity': 8,
        'trail-stardust': 1, 'trail-smoke': 2, 'trail-rainbow': 2, 'trail-slime': 3,
        'trail-helix': 4, 'trail-fire': 4, 'trail-lightning': 6, 'fit-breton': 1, 'fit-holiday': 2,
        'fit-rain': 3, 'fit-plus': 4, 'fit-tomte': 5, 'fit-loud': 6, 'fit-viking': 8,
        'fit-gala': 10, 'fit-king': 12, 'coral-matte': 3, 'tour-divide': 5, 'bag-argyle': 4
    };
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
            cost: 1, tier: 1,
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
            cost: 3, tier: 1,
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
            cost: 3, retired: true, tier: 2,
            category: 'tour',
            badge: 'Matte',
            inspired: 'Anodized Matte Tour Red',
            blurb: 'Velvety satin crimson shell with soft polymer scatter and a crisp chalk putting bar.',
            mode: 'matte',
            colors: ['#d9383a', '#f7f5ee', '#8f1d22'],
            swatch: { type: 'stripe', base: '#d9383a', accent: '#f7f5ee', trim: '#8f1d22' }
        },
        {
            id: 'watermelon',
            name: 'Watermelon',
            cost: 4, tier: 2,
            category: 'pattern',
            badge: 'Fruit',
            inspired: 'The nineteenth hole in July',
            blurb: 'Striped green rind with a slice cut out of it: red, dripping and full of pips. Do not leave it in the sun.',
            mode: 'melon',
            pose: [0.12, 0],
            colors: ['#1f6b2c', '#e8343f', '#141210'],
            swatch: { type: 'plain', base: '#1f6b2c' }
        },
        {
            id: 'basketball',
            name: 'Full Court',
            cost: 4, tier: 2,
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
            cost: 4, tier: 2,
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
            cost: 4, tier: 2,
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
            cost: 5, tier: 2,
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
            cost: 5, tier: 2,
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
            cost: 5, tier: 2,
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
            cost: 5, tier: 2,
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
            cost: 7, tier: 3,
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
            cost: 5, retired: true, tier: 3,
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
            cost: 7, tier: 3,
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
            cost: 7, tier: 3,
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
            cost: 8, tier: 3,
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
            cost: 9, tier: 3,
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
            cost: 10, tier: 4,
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
            cost: 11, tier: 4,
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
            cost: 11, tier: 4,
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
            cost: 12, tier: 4,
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
            cost: 12, tier: 4,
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
            cost: 13, tier: 4,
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
            cost: 14, tier: 4,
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
            cost: 30, tier: 5,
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
            cost: 32, tier: 5,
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
            cost: 34, tier: 5,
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
            id: 'lost-found',
            name: 'Lost and Found',
            cost: 34, tier: 5,
            lock: 'finder',
            category: 'tour',
            badge: 'Ball Hound',
            inspired: 'A Pocketful of Strays',
            blurb: 'The orange of every ball you went looking for, with a dark band where somebody once wrote their name.',
            mode: 'matte',
            colors: ['#ff7a1a', '#2a2118', '#b34a08'],
            swatch: { type: 'stripe', base: '#ff7a1a', accent: '#2a2118', trim: '#b34a08' }
        },
        {
            id: 'aurora',
            name: 'Northern Lights',
            cost: 36, tier: 5,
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
            cost: 38, tier: 5,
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
            cost: 38, tier: 5,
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
        finder:  { need: 10, title: 'Ball Hound',       text: 'Find the hidden ball on ten made-up courses' },
        perfect: { need: 6,  title: 'Perfect Card',     text: 'Three stars on all six holes of one course' }
    };
    /* The order the Achievements list shows them in: roughly the order a
       player meets them, from the one a good first round can give to the
       one that takes a course learned by heart. (Aces moved down the list
       when they became five different holes, v1.201.0.) */
    var LOCK_ORDER = ['under', 'kinds', 'tour', 'rounds', 'ace', 'courses', 'finder', 'collector', 'perfect'];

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
            id: 'club-stained', kind: 'club', name: 'Stained Glass', cost: 9, tier: 3, badge: 'Leaded',
            blurb: 'Every head a chapel window: panes of ruby, cobalt, emerald and amber held in black lead and lit from inside, the light moving through them as the club turns.',
            paint: 0x1f5bd8, head: 0x15161a, grip: 0x141416, shaft: 0x2a2b30, fx: 'stained', animated: true,
            fxA: 0xd0202a, fxB: 0x1f5bd8, fxC: 0x2fb35a, gripStyle: 'wrap', gripAccent: 0xe0a830,
            colors: ['#d0202a', '#1f5bd8', '#e0a830']
        },
        {
            id: 'club-tour-gold', kind: 'club', name: 'Tour Gold', cost: 12, tier: 4, badge: 'Trophy', lock: 'under',
            blurb: 'Diamond-cut gold that throws a glint across its facets every few seconds, black lacquer fills and a gold shaft: the set they hand you with the trophy.',
            paint: 0x16181c, head: 0xe0b44a, grip: 0x16181c, shaft: 0xd6ad4c, fx: 'trophy', fxA: 0xffe2a0, animated: true,
            gripStyle: 'wrap', gripAccent: 0xe0b44a,
            colors: ['#e0b44a', '#16181c', '#f5d37a']
        },
        {
            id: 'club-frostbite', kind: 'club', name: 'Frostbite', cost: 14, tier: 4, badge: 'Extreme', lock: 'tour',
            blurb: 'Hoarfrost grown over ice-blue heads, glacier-cyan veins breathing under it, ice crystals that glitter as it turns, and grips with glowing seams.',
            paint: 0x9ff3ff, head: 0x9fd8f5, grip: 0xf4f9fc, glow: 'ice', emissive: 0x3cc8f0, headGlow: 0x1f6e94,
            fx: 'frost', fxA: 0x38c6ff, fxB: 0x7ff0ff, gripStyle: 'glow', gripAccent: 0x3cc8f0,
            colors: ['#9ff3ff', '#d8f1ff', '#2fb8e8']
        },
        {
            id: 'club-inferno', kind: 'club', name: 'Inferno', cost: 32, tier: 5, badge: 'Extreme', lock: 'perfect',
            blurb: 'Charred black heads with lava creeping through the cracks, fills that burn like a forge and scorched leather grips glowing at the seams.',
            paint: 0xff6a1a, head: 0x2a1f1b, grip: 0x3a1a10, shaft: 0x2a2320, glow: 'fire', emissive: 0xff4a0a, headGlow: 0x8a2a06,
            fx: 'lava', fxA: 0xff3a06, fxB: 0xffc23a, gripStyle: 'glow', gripAccent: 0xff5a14,
            colors: ['#ff6a1a', '#2a1f1b', '#ffd15c']
        },
        {
            id: 'club-nebula', kind: 'club', name: 'Nebula', cost: 36, tier: 5, badge: 'Extreme', lock: 'kinds',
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
            id: 'bag-tartan', kind: 'bag', name: 'Clubhouse Tartan', cost: 4, tier: 2, badge: 'Heritage',
            blurb: 'Red tartan woven with green and navy, a cream band and brass piping — the bag in the members’ locker room.',
            print: 'tartan', band: 0xeee3c8, accent: 0xc9a352, accentMetal: true, trim: 0x1d1a16, ink: 0x6d1218, inkAccent: 0xc9a352, rough: 0.75,
            colors: ['#9e1b22', '#123420', '#c9a352']
        },
        {
            id: 'bag-camo', kind: 'bag', name: 'Fairway Camo', cost: 5, tier: 2, badge: 'Outdoor',
            blurb: 'Woodland camouflage in fairway greens with an olive band. Lose it in the rough on purpose.',
            print: 'camo', band: 0x3b4a26, accent: 0xd8c690, trim: 0x22281a, ink: 0xd8c690, inkAccent: 0xe9b44c, rough: 0.8,
            colors: ['#5b6b3a', '#3b4a26', '#8a8a55']
        },
        {
            id: 'bag-argyle', kind: 'bag', name: 'Argyle', cost: 4, retired: true, tier: 2, badge: 'Knit',
            blurb: 'A sweater-vest argyle in navy, burgundy and moss with a cream overcheck, a cream band and burgundy piping. Plus-fours not included.',
            print: 'argyle', band: 0xeee3c8, accent: 0x7a1c2c, trim: 0x15203a, ink: 0x15203a, inkAccent: 0x7a1c2c, rough: 0.8,
            colors: ['#1d2c52', '#7a1c2c', '#4d6b3a']
        },
        {
            id: 'bag-tropical', kind: 'bag', name: 'Aloha', cost: 7, tier: 3, badge: 'Resort',
            blurb: 'A loud Hawaiian shirt of a bag: hibiscus and palm fronds on deep teal, a coral band and white piping. Strictly for the nineteenth hole.',
            print: 'tropical', band: 0xf06a4f, accent: 0xffffff, trim: 0x0b2f33, ink: 0xffffff, inkAccent: 0xffd27a, rough: 0.6,
            colors: ['#0f5a5e', '#f06a4f', '#f7c948']
        },
        {
            id: 'bag-dala', kind: 'bag', name: 'Dala Horse', cost: 8, tier: 3, badge: 'Dalarna',
            blurb: 'Falu red, painted all over with horses and kurbits flowers, a white band and yellow piping. Carved by nobody\u2019s grandfather.',
            print: 'dala', band: 0xf5efdf, accent: 0xf0b429, trim: 0x1d3a6b, ink: 0xb3261e, inkAccent: 0x1d3a6b, rough: 0.55,
            colors: ['#b3261e', '#f0b429', '#1d3a6b']
        },
        {
            id: 'bag-leopard', kind: 'bag', name: 'Leopard Leather', cost: 8, tier: 3, badge: 'Leather',
            blurb: 'Leopard-print leather, black patent trim, a cream band and gold piping. Loud, and it knows it.',
            print: 'leopard', band: 0xf3e8d2, accent: 0xd8aa48, accentMetal: true, trim: 0x111112, ink: 0x111112, inkAccent: 0xd8aa48, rough: 0.42,
            colors: ['#e2b06a', '#20150c', '#d8aa48']
        },
        {
            id: 'bag-zebra', kind: 'bag', name: 'Zebra Hide', cost: 9, tier: 3, badge: 'Leather',
            blurb: 'Black and cream zebra stripes on soft hide, a black band and silver piping.',
            print: 'zebra', band: 0x16161a, accent: 0xd5dbe2, accentMetal: true, trim: 0x16161a, ink: 0xefe8da, inkAccent: 0xd5dbe2, rough: 0.5,
            colors: ['#efe8da', '#16161a', '#d5dbe2']
        },
        {
            id: 'bag-croc', kind: 'bag', name: 'Emerald Croc', cost: 12, tier: 4, badge: 'Leather',
            blurb: 'Embossed crocodile in deep emerald, with gold hardware and a gold top. The one in the pro’s office.',
            print: 'croc', band: 0x0e2318, accent: 0xd9b25a, accentMetal: true, trim: 0x0b140f, lid: 0xd9b25a, lidMetal: true,
            ink: 0xd9b25a, inkAccent: 0xf0d58a, rough: 0.3,
            colors: ['#21402c', '#d9b25a', '#0d1f16']
        },
        {
            id: 'bag-arcade', kind: 'bag', name: 'Arcade Carpet', cost: 14, tier: 4, extra: true, badge: '1993',
            blurb: 'The carpet from every bowling alley and arcade there ever was: neon squiggles, comets and triangles on black. Smells of popcorn.',
            print: 'arcade', band: 0x14101f, accent: 0x22e6d8, trim: 0x0d0a14, lid: 0xff3fa4, ink: 0xffe14a, inkAccent: 0xff3fa4, rough: 0.7,
            colors: ['#14101f', '#ff3fa4', '#22e6d8']
        },
        {
            id: 'bag-carbon', kind: 'bag', name: 'Carbon Weave', cost: 34, tier: 5, badge: 'Trophy', lock: 'courses',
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
            blurb: 'Gold sparks off the lip and a fine ring across the green. Quiet, tidy, the clubhouse way.',
            colors: ['#ffd36a', '#fff8e8']
        },
        {
            id: 'cele-confetti', kind: 'cele', name: 'Confetti Cannon', cost: 2, tier: 1, badge: 'Party',
            blurb: 'Three cannons in the cup, and paper all the way down. Somebody will have to sweep.',
            colors: ['#ff4d6d', '#ffd23f', '#3ec1ff', '#7be067']
        },
        {
            id: 'cele-bubbles', kind: 'cele', name: 'Bubble Bath', cost: 3, tier: 1, badge: 'Bubbly',
            blurb: 'The cup foams over, and big wobbling bubbles drift up past the flag and pop one by one.',
            colors: ['#bfe9ff', '#ffc4f0', '#ffffff']
        },
        {
            id: 'cele-geyser', kind: 'cele', name: 'Geyser', cost: 4, tier: 2, badge: 'Nature',
            blurb: 'The cup blows: a column of water five units high, and the drops raining back.',
            colors: ['#4fb6ff', '#9fe2ff', '#ffffff']
        },
        {
            id: 'cele-jackpot', kind: 'cele', name: 'Jackpot', cost: 5, tier: 2, badge: 'Lucky',
            blurb: 'Ding ding ding. Gold coins pour out of the cup, bounce on the green and lie there glinting.',
            colors: ['#ffd23f', '#c99a2e', '#fff3b0']
        },
        {
            id: 'cele-shockwave', kind: 'cele', name: 'Shockwave', cost: 5, tier: 2, badge: 'Impact',
            blurb: 'One thump. The air bends, and a wall of dust runs out across the green.',
            colors: ['#ffcf6a', '#c9a352', '#ff7a2a']
        },
        {
            id: 'cele-fireworks', kind: 'cele', name: 'Fireworks', cost: 7, tier: 3, badge: 'Show',
            blurb: 'Four shells, no two alike, and the last one a gold willow that hangs over the flag.',
            colors: ['#ff4d5e', '#45d0ff', '#ffd447', '#7dff8a']
        },
        {
            id: 'cele-lanterns', kind: 'cele', name: 'Lantern Festival', cost: 8, tier: 3, extra: true, badge: 'Quiet',
            blurb: 'Thirteen paper lanterns drift up past the flag with their candles lit. Nobody says anything.',
            colors: ['#ffd890', '#f0703a', '#fff0b0']
        },
        {
            id: 'cele-thunder', kind: 'cele', name: 'Thunderstrike', cost: 8, tier: 3, badge: 'Storm',
            blurb: 'A black cloud rolls up over the flag and lightning hits the cup. Twice.',
            colors: ['#a8d4ff', '#ffffff', '#3b4150']
        },
        {
            id: 'cele-ember', kind: 'cele', name: 'Ember Spiral', cost: 9, tier: 3, badge: 'Elemental',
            blurb: 'A fire twister winds up out of the cup, smoke off its top, and bursts into embers.',
            colors: ['#ffa53a', '#c4200a', '#fff0a0']
        },
        {
            id: 'cele-meteors', kind: 'cele', name: 'Meteor Shower', cost: 11, tier: 4, badge: 'Cosmic',
            blurb: 'Shooting stars come down round the flag, and the last and biggest goes in the cup.',
            colors: ['#ffb36a', '#9fd8ff', '#ffffff']
        },
        {
            id: 'cele-ufo', kind: 'cele', name: 'Close Encounter', cost: 13, tier: 4, extra: true, badge: 'Unexplained',
            blurb: 'A saucer swings down, beams up every ball in the cup and is gone. Nobody will believe you.',
            colors: ['#8dffb0', '#9aa6b5', '#ffffff']
        },
        {
            id: 'cele-trophy', kind: 'cele', name: 'Silverware', cost: 13, tier: 4, extra: true, badge: 'Champion',
            blurb: 'The cup comes up out of the cup, takes a slow turn in a shower of gold leaf, and goes home.',
            colors: ['#ffc53a', '#ffe59a', '#4a3018']
        },
        {
            id: 'cele-supernova', kind: 'cele', name: 'Supernova', cost: 14, tier: 4, badge: 'Extreme', lock: 'rounds',
            blurb: 'The light falls in on itself, and goes: blue and gold in every direction.',
            colors: ['#9fe9ff', '#ffd36a', '#ffffff']
        },
        {
            id: 'cele-singularity', kind: 'cele', name: 'Singularity', cost: 36, tier: 5, badge: 'Ace Hunter', lock: 'ace',
            blurb: 'A real black hole opens over the cup, drinks the light, and lets it all go again.',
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
            blurb: 'The clubhouse line: thin, white, behind a ball in the air, and gone when it lands.',
            colors: ['#f2f4ea', '#c9cbbf']
        },
        {
            id: 'trail-stardust', kind: 'trail', name: 'Stardust', cost: 2, tier: 1, badge: 'Glitter',
            blurb: 'A gold thread, and a speck of glitter left hanging here and there along it.',
            colors: ['#ffd36a', '#fff4d0']
        },
        {
            id: 'trail-stitch', kind: 'trail', name: 'Running Stitch', cost: 3, tier: 1, extra: true, badge: 'Handmade',
            blurb: 'Red wool, sewn through the air a stitch at a time. Somebody’s grandmother is very proud.',
            colors: ['#db2b33', '#8c1a20']
        },
        {
            id: 'trail-smoke', kind: 'trail', name: 'Smoke Signal', cost: 4, tier: 2, badge: 'Wisp',
            blurb: 'Two threads of smoke that loosen and curl round each other, like a candle just blown out.',
            colors: ['#c9c9c6', '#85858a']
        },
        {
            id: 'trail-vapour', kind: 'trail', name: 'Vapour Trail', cost: 5, tier: 2, extra: true, badge: 'Cruising',
            blurb: 'Two fine white lines, high up, drawing apart. Please put your tray table away.',
            colors: ['#f4f8ff', '#a9bfd6']
        },
        {
            id: 'trail-rainbow', kind: 'trail', name: 'Double Rainbow', cost: 5, tier: 2, badge: 'Colourful',
            blurb: 'Five fine lines side by side, red to blue. No pot of gold, but there is a cup.',
            colors: ['#ee4545', '#f2d94d', '#4d85ed', '#59c26b']
        },
        {
            id: 'trail-bubbles', kind: 'trail', name: 'Bubble Bath', cost: 7, tier: 3, extra: true, badge: 'Soapy',
            blurb: 'A thin wet line, and a soap bubble now and then that wobbles up off it and pops.',
            colors: ['#b8f2ff', '#ffb8ee', '#ffffff']
        },
        {
            id: 'trail-slime', kind: 'trail', name: 'Slime', cost: 7, tier: 3, badge: 'Gooey',
            blurb: 'A string of green goo that sags and beads as it stretches, and drips where it likes.',
            colors: ['#5ccc24', '#2f8a18']
        },
        {
            id: 'trail-party', kind: 'trail', name: 'Party Streamers', cost: 9, tier: 3, extra: true, badge: 'Birthday',
            blurb: 'Three paper streamers curling round each other. The greenkeeper has been told.',
            colors: ['#f55c7a', '#facc4d', '#4daeeb']
        },
        {
            id: 'trail-ink', kind: 'trail', name: 'Brush Stroke', cost: 10, tier: 4, extra: true, badge: 'Calligraphy',
            blurb: 'Black ink off a full brush, and one red hairline beside it. Every shot is signed.',
            colors: ['#14161c', '#cc2921', '#f3ead2']
        },
        {
            id: 'trail-arcade', kind: 'trail', name: 'Insert Coin', cost: 10, tier: 4, extra: true, badge: '8-Bit',
            blurb: 'The ball falls out of 1984: a line one pixel wide, a square at a time.',
            colors: ['#f24559', '#facc3d', '#54d978', '#47a8f5']
        },
        {
            id: 'trail-helix', kind: 'trail', name: 'Helix', cost: 11, tier: 4, badge: 'Neon',
            blurb: 'Two neon wires, cyan and magenta, wound round each other like a strand of DNA.',
            colors: ['#29dbfa', '#ff42c7']
        },
        {
            id: 'trail-fire', kind: 'trail', name: 'Afterburner', cost: 14, tier: 4, badge: 'Blazing',
            blurb: 'White-hot at the ball, cooling through orange to a red thread and a wisp of smoke.',
            colors: ['#ffe28a', '#ff7a1a', '#c8200e']
        },
        {
            id: 'trail-aurora', kind: 'trail', name: 'Northern Lights', cost: 30, tier: 5, extra: true, badge: 'Norrsken',
            blurb: 'A green line across the sky, and a curtain of light hanging up from it, folding slowly.',
            colors: ['#6bffa8', '#38f294', '#9e57f2']
        },
        {
            id: 'trail-lightning', kind: 'trail', name: 'Storm Chaser', cost: 34, tier: 5, badge: 'Portal Hopper', lock: 'tour',
            blurb: 'A hair-thin bolt that strikes again twenty times a second, with a fork off it here and there.',
            colors: ['#a8d4ff', '#ffffff', '#5a7dff']
        }
    ];

    /* Outfits: the sixth shelf (the owner: "We should have differen outfits
       for him in the pro shop!"), worn by the golfer on the real courses.
       `look` is what golfer.js cuts them from: colours by name (`ink`), what
       a cloth is made of (`stuff`: gloss, skin, nap), a `print` on the shirt,
       trousers or sock (its name in golfer.PRINTS and two colours), `legs`
       (long, shorts, plus, boots), `sleeve` (long), a `hat` and `extras`.
       Kept in `save.balls` like everything else, equipped on `save.outfit`. */
    var OUTFITS = [
        {
            id: 'fit-club', kind: 'outfit', name: 'Clubhouse Red', cost: 0, tier: 1, badge: 'Classic',
            blurb: 'What they turned up in: a red shirt with a white band, navy trousers and a white cap with a red peak.',
            look: {}, colors: ['#e8432e', '#3c4c72', '#ffffff']
        },
        {
            id: 'fit-breton', kind: 'outfit', name: 'Harbour Stripe', cost: 2, tier: 1, badge: 'Seaside',
            blurb: 'A navy and white striped jersey, cream trousers and a navy cap, for a links with a harbour at the end of it.',
            look: { plain: true, buttons: [], print: { shirt: ['stripe', 0x24365f, 0x24365f] },
                ink: { shirt: 0xf4f1e6, trim: 0x24365f, trousers: 0xe3d7bb, cap: 0x24365f, brim: 0x24365f, sole: 0xb98a55, strap: 0x24365f } },
            colors: ['#f4f1e6', '#e3d7bb', '#24365f']
        },
        {
            id: 'fit-holiday', kind: 'outfit', name: 'Out of Office', cost: 4, tier: 2, badge: 'Holiday',
            blurb: 'A flowered shirt, sand shorts, white socks pulled up and a straw hat. Back on Monday.',
            look: { plain: true, legs: 'shorts', hat: 'straw', print: { shirt: ['flower', 0xff7f6b, 0xffe08a] },
                ink: { shirt: 0x15909a, trim: 0x15909a, button: 0xf4ead0, trousers: 0xd9c08e, cap: 0xe7cd8c, brim: 0xd6503e, shoe: 0xa9784a, sole: 0x5d3f26, lace: 0xf4ead0, strap: 0xd6503e } },
            colors: ['#15909a', '#d9c08e', '#e7cd8c']
        },
        {
            id: 'fit-rain', kind: 'outfit', name: 'Proper Rain', cost: 5, tier: 2, badge: 'Nordic',
            blurb: "A yellow raincoat, a sou'wester down the neck and green boots. There is no bad weather, only bad scores.",
            look: { plain: true, sleeve: 'long', legs: 'boots', hat: 'rain', buttons: [1.37, 1.27, 1.17, 1.07],
                ink: { shirt: 0xf4bd22, trim: 0xdda211, button: 0x2b2f36, trousers: 0x2f3b4c, cap: 0xf4bd22, brim: 0xf0b51a, shoe: 0x2f6b45, sole: 0xe6dfc8, lace: 0x2f6b45 },
                stuff: { shirt: [0.50, 0, 0.1], trim: [0.50, 0, 0.1], cap: [0.50, 0, 0.1], brim: [0.50, 0, 0.1], shoe: [0.60, 0, 0] } },
            colors: ['#f4bd22', '#2f3b4c', '#2f6b45']
        },
        {
            id: 'fit-plus', kind: 'outfit', name: 'Plus Fours', cost: 7, tier: 3, badge: 'Since 1920',
            blurb: 'An argyle jumper, tweed plus fours, socks to match, a bow tie and a flat cap. Hickory not included.',
            look: { plain: true, sleeve: 'long', legs: 'plus', hat: 'flat', buttons: [], extras: ['bow'],
                print: { shirt: ['argyle', 0x7d2f35, 0xf0e4c6], trousers: ['tweed', 0x57462f, 0xb5713a], sock: ['argyle', 0x7d2f35, 0xf0e4c6] },
                ink: { shirt: 0x2f5a47, trim: 0x25483a, trousers: 0x9b835c, sock: 0x2f5a47, cap: 0x8a7350, brim: 0x755f40, extra: 0x7d2f35, shoe: 0x6b3f22, sole: 0x3a2415, lace: 0xf0e4c6 } },
            colors: ['#2f5a47', '#9b835c', '#8a7350']
        },
        {
            id: 'fit-tomte', kind: 'outfit', name: 'Tomte', cost: 8, tier: 3, badge: 'Winter',
            blurb: 'A Nordic jumper somebody knitted, thick grey breeches, red socks and a pointed red hat. Will play for porridge.',
            look: { plain: true, sleeve: 'long', legs: 'plus', hat: 'tomte', buttons: [],
                print: { shirt: ['nordic', 0xf3ecdc, 0xb3262b] },
                ink: { shirt: 0x39455c, trim: 0xb3262b, trousers: 0x74757a, sock: 0xb3262b, cap: 0xc0282c, brim: 0xf3ecdc, shoe: 0x4a3222, sole: 0x2a1c13, lace: 0xf3ecdc } },
            colors: ['#39455c', '#74757a', '#c0282c']
        },
        {
            id: 'fit-loud', kind: 'outfit', name: 'Loud Trousers', cost: 11, tier: 4, badge: 'Bold',
            blurb: 'Pink shirt, lime visor, and tartan trousers you can hear from the next fairway.',
            look: { plain: true, hat: 'visor', print: { trousers: ['tartan', 0xff5fa2, 0xfff27a] },
                ink: { shirt: 0xff86b4, trim: 0xfff4f8, trousers: 0x1f9e8f, cap: 0xb8e04a, brim: 0xb8e04a, sole: 0xff5fa2, lace: 0xff5fa2, strap: 0xb8e04a } },
            colors: ['#ff86b4', '#1f9e8f', '#b8e04a']
        },
        {
            id: 'fit-viking', kind: 'outfit', name: 'Viking', cost: 13, tier: 4, badge: 'Raider',
            blurb: 'Ring mail, a wolf round the shoulders and the helmet no Viking ever wore. Golf, but as a raid.',
            look: { plain: true, sleeve: 'long', legs: 'boots', hat: 'horns', buttons: [], extras: ['fur', 'belt'],
                print: { shirt: ['mail', 0xc3cad2, 0x5c646e] },
                ink: { shirt: 0x59616b, trim: 0x5b3d25, trousers: 0x6d5136, cap: 0x9aa3ad, brim: 0xb98d3c, extra: 0xd9c9a8, jewel: 0xb98d3c, shoe: 0x4b3220, sole: 0x2c1d12, lace: 0x8a6a48, glove: 0x5b3d25 },
                stuff: { shirt: [0.62, 0, 0], cap: [0.75, 0, 0], brim: [0.70, 0, 0], jewel: [0.70, 0, 0] } },
            colors: ['#8b939c', '#6d5136', '#9aa3ad']
        },
        {
            id: 'fit-gala', kind: 'outfit', name: 'Black Tie', cost: 32, tier: 5, badge: 'Under Par', lock: 'under',
            blurb: 'Dinner jacket, bow tie, top hat and shoes you can see the flag in. Dress for the score you want.',
            look: { plain: true, sleeve: 'long', hat: 'top', buttons: [1.36, 1.29, 1.22], extras: ['bow'],
                print: { shirt: ['jacket', 0xf6f4ee, 0x2b2c33] },
                ink: { shirt: 0x17181d, trim: 0xf6f4ee, button: 0xc9a352, trousers: 0x17181d, cap: 0x17181d, brim: 0x7d1f2c, extra: 0x0d0d11, shoe: 0x101014, sole: 0x24242a, lace: 0x24242a },
                stuff: { cap: [0.38, 0, 0.5], brim: [0.4, 0, 0.3], extra: [0.4, 0, 0.3], shoe: [0.95, 0, 0], button: [0.8, 0, 0] } },
            colors: ['#17181d', '#17181d', '#f6f4ee']
        },
        {
            id: 'fit-king', kind: 'outfit', name: 'Course Record', cost: 38, tier: 5, badge: 'Perfect Card', lock: 'perfect',
            blurb: 'A gold crown, a purple cape with ermine and white breeches, for whoever owns the place now.',
            look: { plain: true, sleeve: 'long', legs: 'plus', hat: 'crown', buttons: [1.36, 1.29, 1.22, 1.15], extras: ['cape', 'fur', 'belt'],
                print: { shirt: ['jacket', 0xf3ead2, 0xd0a23a] },
                ink: { shirt: 0x5a2a86, trim: 0xd0a23a, button: 0xd0a23a, trousers: 0xf3ead2, sock: 0xfaf7ee, cap: 0xf6c544, brim: 0xf6c544, jewel: 0xc02038, belt: 0xd0a23a, extra: 0xf7f3ea, cape: 0x5a2a86, shoe: 0x5a2a86, sole: 0xd0a23a, lace: 0xd0a23a },
                stuff: { cap: [0.80, 0, 0], jewel: [0.9, 0, 0], trim: [0.5, 0, 0], button: [0.7, 0, 0], shoe: [0.7, 0, 0], shirt: [0.2, 0, 1], cape: [0.2, 0, 1] } },
            colors: ['#5a2a86', '#f3ead2', '#e0b040']
        }
    ];

    /* Caddies: the seventh shelf (the owner: "Caddie companion. Make it
       expensive to buy and default is to have none. Make it have googley eyes
       also."), an animal that sits by the bag and reacts to every shot
       (critter.js; `animal` is which, an old shoe and an oracle among them). Luxuries: each costs more than
       anything on the other shelves, there is no ladder up to them (all are
       Legend, with nothing below to own first) and no achievement in the way.
       Equipped on `save.caddie`. */
    var CADDIES = [
        {
            id: 'cad-none', kind: 'caddie', name: 'Nobody', cost: 0, tier: 1, badge: 'Classic',
            blurb: 'Just you and the bag. Nobody to carry it, and nobody to see what happened on the last hole.',
            colors: ['#5d6b4a']
        },
        {
            id: 'cad-frog', kind: 'caddie', name: 'Ripple the Frog', animal: 'frog', cost: 40, tier: 5, badge: 'Water hazard',
            blurb: 'Grew up in a water hazard and is thrilled every time you visit. Goes in after your ball and comes up with somebody else\'s.',
            colors: ['#6fb53a', '#e4eeb0', '#f6a5c4']
        },
        {
            id: 'cad-shoe', kind: 'caddie', name: 'Mulligan the Old Shoe', animal: 'shoe', cost: 45, tier: 5, badge: 'Lost property',
            blurb: 'Left in a locker in 1974 and still waiting for the other one. Tap-dances when you play well. Has a fish in it.',
            colors: ['#e9e0ca', '#7a4526', '#d8433f']
        },
        {
            id: 'cad-hedgehog', kind: 'caddie', name: 'Divot the Hedgehog', animal: 'hedgehog', cost: 50, tier: 5, badge: 'Rough',
            blurb: 'Your biggest fan. Cannot bear to look when it goes wrong, so it builds a sandcastle instead.',
            colors: ['#6d4b33', '#f6e3c6', '#e8432e']
        },
        {
            id: 'cad-goose', kind: 'caddie', name: 'Fore the Goose', animal: 'goose', cost: 65, tier: 5, badge: 'Fairway',
            blurb: 'Has lived on golf courses all its life and has seen better. Honks when impressed. Count the balls in your bag.',
            colors: ['#7a6552', '#1b1b1f', '#b93240']
        },
        {
            id: 'cad-oracle', kind: 'caddie', name: 'The Oracle of Balls', animal: 'oracle', cost: 80, tier: 5, badge: 'Beyond',
            blurb: 'Sees how your shot will end before you hit it, and tells you. Is usually mistaken. Has never once admitted it.',
            colors: ['#f3f1ea', '#4a2f7d', '#e2b545']
        }
    ];

    /* Flags: the eighth shelf (Niklas: "think of if there is any more
       cosmetics you could add? Like a new category?"). The flag on every pin,
       whichever course it is; the free one leaves each course its own.
       flag-art.js paints them, by id. Equipped on `save.flag`. */
    var FLAGS = [
        {
            id: 'flag-course', kind: 'flag', name: 'Course Flag', cost: 0, tier: 1, badge: 'Classic',
            blurb: 'Every course flies its own colours. The way the greenkeeper left it.',
            colors: ['#d93a36', '#fff8ec']
        },
        {
            id: 'flag-red', kind: 'flag', name: 'Plain Red', cost: 1, tier: 1, badge: 'Traditional',
            blurb: 'No name and no slogan. A red flag, easy to find and easy to aim at.',
            colors: ['#d3262b']
        },
        {
            id: 'flag-deck', kind: 'flag', name: 'Deckchair', cost: 3, tier: 1, badge: 'Seaside',
            blurb: 'Teal and cream canvas with an orange thread, cut from a chair nobody could fold.',
            colors: ['#1c7c86', '#f6ecd6', '#e8643c']
        },
        {
            id: 'flag-check', kind: 'flag', name: 'Chequered Flag', cost: 4, tier: 2, badge: 'Finish',
            blurb: 'For everybody who treats the last putt as a photo finish.',
            colors: ['#16171a', '#f7f6f1']
        },
        {
            id: 'flag-oscar', kind: 'flag', name: 'Man Overboard', cost: 6, tier: 2, badge: 'Signal',
            blurb: 'The ship\'s signal flag for somebody in the water. It is usually your ball.',
            colors: ['#d8262c', '#f7cf1d']
        },
        {
            id: 'flag-white', kind: 'flag', name: 'White Flag', cost: 7, tier: 3, badge: 'Surrender',
            blurb: 'A pressed handkerchief with one word sewn on it. For the eighth stroke on a par 3.',
            colors: ['#fbfaf5', '#b3262b']
        },
        {
            id: 'flag-folk', kind: 'flag', name: 'Midsommar', cost: 9, tier: 3, badge: 'Folk art',
            blurb: 'Flowers off an old painted chest, on midnight-sun blue.',
            colors: ['#1d3a66', '#d8412f', '#f2b632']
        },
        {
            id: 'flag-wave', kind: 'flag', name: 'Woodblock Sea', cost: 11, tier: 4, badge: 'Printed',
            blurb: 'A red sun going down behind row upon row of indigo waves.',
            colors: ['#1b3763', '#f3e8d2', '#cf3a2b']
        },
        {
            id: 'flag-pirate', kind: 'flag', name: 'Jolly Bogey', cost: 14, tier: 4, badge: 'Pirate',
            blurb: 'Two crossed irons and a ball in a red kerchief. Takes no prisoners and the odd mulligan.',
            colors: ['#15161a', '#ece7d8', '#c4302b']
        },
        {
            id: 'flag-champion', kind: 'flag', name: 'Club Champion', cost: 32, tier: 5, badge: 'Gold thread',
            blurb: 'The cup in a laurel wreath, gold thread on winner\'s green.',
            colors: ['#14613f', '#d9a93f']
        },
        {
            id: 'flag-stars', kind: 'flag', name: 'Star Chart', cost: 36, tier: 5, badge: 'Star Collector', lock: 'collector',
            blurb: 'A page from an old atlas of the sky, open at a constellation nobody else has found: the Golfer.',
            colors: ['#18285c', '#e2be6c', '#fff6da']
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

    var FIT_BY_ID = {};
    for (i = 0; i < OUTFITS.length; i++) FIT_BY_ID[OUTFITS[i].id] = OUTFITS[i];
    function outfitById(id) {
        return (id && FIT_BY_ID[id]) ? FIT_BY_ID[id] : OUTFITS[0];
    }

    var CADDIE_BY_ID = {};
    for (i = 0; i < CADDIES.length; i++) CADDIE_BY_ID[CADDIES[i].id] = CADDIES[i];
    function caddieById(id) {
        return (id && CADDIE_BY_ID[id]) ? CADDIE_BY_ID[id] : CADDIES[0];
    }

    var FLAG_BY_ID = {};
    for (i = 0; i < FLAGS.length; i++) FLAG_BY_ID[FLAGS[i].id] = FLAGS[i];
    function flagById(id) {
        return (id && FLAG_BY_ID[id]) ? FLAG_BY_ID[id] : FLAGS[0];
    }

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
    G3.OUTFITS = OUTFITS;
    G3.outfitById = outfitById;
    G3.CADDIES = CADDIES;
    G3.caddieById = caddieById;
    G3.FLAGS = FLAGS;
    G3.flagById = flagById;
    G3.SHOP_ITEMS = BALLS.concat(CLUB_FINISHES, CELEBRATIONS, BAG_SKINS, TRAILS, OUTFITS, CADDIES, FLAGS);
    G3.SHOP_WAS = WAS;
    G3.SHOP_LOCKS = LOCKS;
    G3.SHOP_TIERS = TIERS;
    G3.SHOP_TIER_SKIP = TIER_SKIP;
    G3.SHOP_LOCK_ORDER = LOCK_ORDER;

})(window.G3);
