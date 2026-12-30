/* What each course looks like, as data.

   A theme is a palette and nothing else: no geometry, no behaviour, no
   three.js. It is the file to open to change how a course *looks* without
   reading a line of the renderer, and the reason it is separate from
   render.js is that those are two different jobs — this one is picking
   colours, and it should not require scrolling past a cloud shader.

     sky        the gradient, top then bottom. The horizon stop is also what
                the water reflects.
     fog        where the ground plane fades to. Matched to the sky's bottom
                stop, or the join across the middle of the picture shows.
     sun        the light's colour; sunPos its direction, as an offset from
                the middle of the hole.
     ambient    the fill from the sky, and ambientI how much of it.
     grass      the two greens the mow bands run between.
     rail       the paint on the fences.
     surroundY  how far below the course the surrounding ground sits, and
                `surround` what it is made of: water, rock or floor.
     side       the earth colour on the cut face of a raised pad.

   Optional, and only where a course needs them:

     stars      how bright, on a course played after dark.
     cloudLum   scales the cloud colours, for the same reason.
     noClouds   a sky with none at all: a room, or a place with no air.
     ground     tints the rock, so two rock courses are not the same place.
     floor      the same for a `floor` surround.
     paving     lays that floor rather than leaving it rock: 'setts' for a
                court or a yard, 'carpet' for the arcade (textures.js).
     machine    what the marks on a travelator, a launch pad and a pipe mouth
                are painted (render.js, "the machinery"). They have to be the
                first thing read from the tee, and what colour does that
                depends on what the ground is: hot pink at a fair, cold cyan on
                the ice. Left out, they are the amber everything else uses.
     birds      false to keep them out of the sky.
     ridge      the ranges on the horizon, two hundred units out and built:
                `colour` the rock or heather of them, `cap` what the tops catch
                — snow on a mountain, bare sun on a mesa — `peak` how tall the
                tallest is in world units, and `rough` how broken the skyline
                is (0.4 is a moor, 0.6 is an alp). `peak` is a small number, and
                it is arithmetic rather than modesty: at two hundred units and
                an eye four above the ground, seventeen units is already most
                of the sky this camera has above the horizon. 7 is a coast
                across the water, 12 is an alp. `air`, above one, thins the
                haze in front of them, for a night range that has to come out
                darker than the sky it stands against. Leave it out and the
                horizon is flat, which is what a course played indoors wants.
     air        how much further than usual the fog starts and ends (the
                mountain's thin air, render.buildHole), and half as much again
                for a camera looking down (render.overFog) — so from above the
                hole stands clear and only the country round it fades. The
                long courses have it; the links keeps the least, because sea
                haze at the height of a ball is part of the place. Leave it
                out for 1.
     range      mountains between the hole and the horizon (render.addRange):
                `peak` how tall, `depth` how far they run, `snowline` and
                `treeline` as fractions of the peak, and the three colours.
     relief     how many units the surrounding ground rolls, out where it can
                no longer touch the hole. Leave it out for a floor that is
                meant to be a floor.

   The weather (weather.js) moves all of this around at run time; these are
   the numbers it starts from. */
(function (G3) {
    'use strict';

    G3.THEMES = {
        seaside: {
            sky: [0x3f93cf, 0xc9e8f7],
            fog: 0xc9e8f7,
            sun: 0xfff3dc, sunPos: [9, 16, 7], ambient: 0x9fd0ea, ambientI: 0.55,
            grass: ['#4fae54', '#43a04a'],
            rail: 0xf4f7f5,
            surroundY: -0.95, surround: 'water',
            /* A coast on the far side of the water, low and blue with
               distance. It is scenery, not a place you can reach — but it is
               what turns the sea from a floor into a sea. */
            ridge: { colour: '#5c7686', cap: '#a8c0cc', peak: 8, rough: 0.44 },
            water: 0x2079ab,
            side: '#a08a5f'
        },
        quarry: {
            sky: [0xcf9558, 0xf6e2c2],
            fog: 0xf6e2c2,
            sun: 0xffe6bd, sunPos: [-8, 15, 6], ambient: 0xd8b58e, ambientI: 0.6,
            grass: ['#6f9c4e', '#628f45'],
            rail: 0xc7ae8c,
            surroundY: -2.4, surround: 'rock',
            /* Mesa country: the quarry is a bite out of a desert, and the
               rest of that desert is on the horizon. Tall, broken, and capped
               with the same bare sun that is on the sand. */
            ridge: { colour: '#8a5f37', cap: '#d9ab6b', peak: 11, rough: 0.55 },
            relief: 3.4,
            water: 0x2f7fa8,
            side: '#8d7355'
        },
        lagoon: {
            air: 1.3,
            sky: [0x1f86c8, 0xbfe9f4],
            fog: 0xbfe9f4,
            sun: 0xfff7e6, sunPos: [7, 17, -6], ambient: 0x9adfe8, ambientI: 0.62,
            grass: ['#5cba62', '#4faa55'],
            rail: 0xfbf4e4,
            surroundY: -0.78, surround: 'water',
            ridge: { colour: '#4e7d80', cap: '#9fcfc4', peak: 7, rough: 0.42 },
            water: 0x11a5c0,
            side: '#c9b287',
            /* Old reef: sand up to the shore (-0.28), a dark band the tide
               wets, then coral limestone in cream and rose to the clifftops
               (0.8 and 2.3), brown under the turf. Tidewater Reach, the mini
               course in this theme, shows only the wet band, under its floats. */
            strata: [
                [-99, '#c9b287'], [-0.24, '#8f7d64'], [0.0, '#d9c8a2'], [0.34, '#cfa283'],
                [0.56, '#e6d8b6'], [1.05, '#d3ab8c'], [1.3, '#eadfc2'], [1.95, '#c9ae86']
            ],
            /* Coral Keys' horizon (v1.310.0): green volcanic islands standing
               apart in the sea, sand at the waterline (`patchy`, `beach`).
               Only an open hole draws a range, so the mini lagoon has none. */
            range: { peak: 30, depth: 110, gap: 6, rise: 14, patchy: 0.46, beach: 0.9, snowline: 9, treeline: 9,
                jungle: true, clear: 0.42, rock: '#6a5238', forest: '#245226', sand: '#e6d6a4', snow: '#ffffff' }
        },
        highland: {
            sky: [0x4d74ab, 0xd9e5f0],
            fog: 0xd9e5f0,
            sun: 0xffeccb, sunPos: [-8, 14, -7], ambient: 0xa6bcd4, ambientI: 0.5,
            grass: ['#4a9159', '#3f8149'],
            rail: 0x99a3ac,
            /* Moor, not quarry: the surround takes a tint of its own so the
               two rock courses do not read as the same place. It lands about
               twice as bright as it looks here once the sun, the hemisphere
               and the tone map have all had a go at it. */
            surroundY: -2.7, surround: 'rock', ground: '#454c3c',
            /* The one course with real mountains behind it, and the only
               one with snow on them: high, broken and cold enough that the
               tops stay white under a sun that is warming everything else. */
            ridge: { colour: '#3f4f70', cap: '#e6eef7', peak: 12, rough: 0.60 },
            relief: 4.2,
            water: 0x2b6d8d,
            side: '#7d7566'
        },
        parkland: {
            air: 1.8,
            /* The one course that is not mini golf, and the palette says so:
               a long summer afternoon over a lot of grass. The surround is a
               `floor` rather than water or rock because what lies beyond the
               boundary fence of a parkland course is more of the same country
               — so it is tinted grass-green and left to fade into the fog. */
            sky: [0x4a92d8, 0xd7ecf6],
            fog: 0xd7ecf6,
            sun: 0xfff2d6, sunPos: [10, 18, 8], ambient: 0xa8d4ea, ambientI: 0.56,
            grass: ['#57ae52', '#4a9f49'],
            rail: 0x8a7355,
            surroundY: -0.9, surround: 'floor', floor: '#33582f',
            ridge: { colour: '#3f5c42', cap: '#7a9670', peak: 9, rough: 0.40 },
            relief: 2.6,
            water: 0x2a7ea6,
            side: '#8f7a55',
            /* What grows where the hole ends (render.addFringe): a shrubbery
               of three greens and a stand of trees in the thick of it. */
            fringe: {
                shrubs: [
                    { shape: 'bush', colour: 0x356b2e, size: 0.6 },
                    { shape: 'bush', colour: 0x4a7d34, size: 0.5 },
                    { shape: 'bush', colour: 0x3f5f2a, size: 0.7 }
                ],
                trees: 0.34, conifer: 0.45, leaf: [0x3d7a32, 0x59993f], density: 0.6
            },
            /* …and the forest the park is cut out of (render.addWoods): oak,
               beech and pine in stands, over the country and down the bank. */
            woods: {
                density: 1, conifer: 0.4, h: [3.4, 6.6], reach: 62,
                leaf: [0x255a24, 0x2f6328, 0x3a6e2c, 0x1f4a24, 0x447a30]
            },
            /* Wooded downs round the park (v1.310.0): round-shouldered hills
               rather than crags, grass on the tops and the forest climbing
               them from the valley (render.addRange, `soft`). */
            range: { peak: 30, depth: 120, gap: 14, rise: 34, soft: true, crowns: true, clear: 0.75, scale: 1.3, snowline: 9, treeline: 0.55,
                rock: '#4f7a3c', snow: '#ffffff', forest: '#2a5226' },
            // A brook through the woods beyond the green (render.addCreek).
            creek: { w: 1.4, mud: 0x4f4632, stone: 0x8c877c, reeds: 0x6b8a3c }
        },
        /* Emberwood Vale: the park in October. The same country as
           Ashdown — floor surround, woods in stands, a ridge on the horizon —
           under a low gold afternoon sun, with the woods gone to copper,
           scarlet and gold and a few pines left green among them. The grass
           is a shade tired and yellower than summer's, so the fairway still
           reads against the rough but nothing on the hole is greener than the
           greens. `leaf` turns the trees in play as well (render.js R.surf),
           which on every other course keep the summer's two greens. */
        autumn: {
            air: 2.25,
            sky: [0x5a86c4, 0xe8d4b8],
            fog: 0xe3cfb2,
            sun: 0xffd9a0, sunPos: [-12, 9, 9], ambient: 0xd8c0a0, ambientI: 0.55,
            grass: ['#7aa84e', '#6d9a45'],
            rail: 0x8a6a48,
            surroundY: -0.9, surround: 'floor', floor: '#5a5a2c',
            ridge: { colour: '#6a4a32', cap: '#a8784a', peak: 9, rough: 0.42 },
            relief: 2.6,
            water: 0x2f6f8f,
            side: '#8f6f4a',
            leaf: [0xc4521f, 0xe0a030, 0xd8752a],
            fringe: {
                shrubs: [
                    { shape: 'bush', colour: 0xa8441e, size: 0.6 },
                    { shape: 'bush', colour: 0xc98a2a, size: 0.5 },
                    { shape: 'bush', colour: 0x6b5a2a, size: 0.7 }
                ],
                trees: 0.2, conifer: 0.25, leaf: [0xb8481c, 0xd99a2b], density: 0.55
            },
            woods: {
                density: 0.85, conifer: 0.25, h: [3.4, 6.2], reach: 34,
                leaf: [0xb03a1a, 0xd0782a, 0xe2aa34, 0x8a3018, 0x2f5a2a, 0xc45a22]
            }
        },
        /* Blossom Brook: a Japanese garden in April (v1.333.0; until then
           the park in April under woods of cherry blossom, pink and white,
           which the owner did not like: "looks a bit weird and out of place
           … Make it full Japan theme in this case. More hills", and "Dont
           like pink tree like i said before"). A clean blue sky, new grass,
           and woods of dark pine and maple with a white cherry here and
           there (one tree in eight each); the trees in play are green. Steep wooded
           hills stand close round it with a snow-capped peak behind them
           (`range`), and the stone lanterns, torii and pagodas are the
           holes' own (courses → bloom). */
        spring: {
            air: 1.8,
            sky: [0x4f93dc, 0xe6eef6],
            fog: 0xe6eef6,
            sun: 0xfff6e6, sunPos: [10, 15, 8], ambient: 0xc8d8ec, ambientI: 0.58,
            grass: ['#5fb653', '#52a649'],
            rail: 0x8a7355,
            surroundY: -0.9, surround: 'floor', floor: '#3f6a34',
            ridge: { colour: '#3f5f4a', cap: '#e9eef2', peak: 15, rough: 0.45 },
            relief: 3.2,
            water: 0x2f86b0,
            side: '#8f7a55',
            leaf: [0x2f5f36, 0x3d7040, 0x4f8a3e],
            fringe: {
                shrubs: [
                    // Clipped azalea and box, as a Japanese garden keeps them.
                    { shape: 'bush', colour: 0x3f7a34, size: 0.55, bloom: 0xfbf6f0 },
                    { shape: 'bush', colour: 0x4f8a3a, size: 0.6 },
                    { shape: 'bush', colour: 0x2f5f2c, size: 0.7 }
                ],
                trees: 0.2, conifer: 0.55, leaf: [0x2f5f36, 0x3d7040], density: 0.55
            },
            woods: {
                density: 0.9, conifer: 0.6, h: [3.4, 6.4], reach: 40,
                leaf: [0x2a5530, 0x35663a, 0x2f5f36, 0x3d7040, 0x2a5530, 0x35663a, 0xb5442a, 0xf3ede6]
            },
            range: { peak: 34, depth: 110, gap: 10, rise: 36, soft: true, crowns: true, clear: 0.75, scale: 1.1, snowline: 0.78, treeline: 0.7,
                rock: '#5d6e58', snow: '#f4f6f8', forest: '#2c5530' }
        },
        /* Hakone Peaks: Japanese volcanic highlands — misty mountain ridges,
           dark basalt crags with snow on the highest peaks, deep sugi cedar
           forests punctuated by crimson maples (momiji), jade caldera water,
           and vermilion torii gates and mountain shrines. Crisp morning sky
           fading to pale mountain mist, with a low warm sun raking across the
           terraces and gorges so the elevation reads from every tee. */
        hakone: {
            groundMist: 1,        // hot springs: mist lies here in any weather (render-mist.js)
            air: 2.0,
            sky: [0x2b4b7a, 0xd8e2ec],
            fog: 0xd8e2ec,
            sun: 0xffe4bc, sunPos: [-13, 10, 9], ambient: 0x9eb8d4, ambientI: 0.58,
            grass: ['#479652', '#3d8848'],
            rail: 0xc8402a,
            surroundY: -5.6, surround: 'floor', floor: '#263f2e',
            relief: 4.8,
            ridge: { colour: '#29384a', cap: '#eef3f8', peak: 19, rough: 0.62 },
            range: { peak: 58, depth: 120, gap: 0, rise: 16, snowline: 0.56, treeline: 0.36,
                rock: '#3d4652', snow: '#f2f6fa', forest: '#1e3c2c' },
            creek: { w: 1.5, mud: 0x454a44, stone: 0x6f757a, reeds: 0x4f783a },
            water: 0x1c6f7c,
            side: '#464d53',
            leaf: [0x1f4b30, 0x2a5a38, 0xb82e24],
            fringe: {
                shrubs: [
                    { shape: 'bush', colour: 0x224b2e, size: 0.6 },
                    { shape: 'bush', colour: 0x9e3222, size: 0.5 },
                    { shape: 'rock', colour: 0x565c62, size: 0.48 },
                    { shape: 'bush', colour: 0x2f5a38, size: 0.55 }
                ],
                trees: 0.32, conifer: 0.72, leaf: [0x1e4a30, 0x2a5a38, 0xb82e24], density: 0.55
            },
            woods: {
                density: 0.92, conifer: 0.72, h: [3.8, 7.0], reach: 64,
                leaf: [0x1d472e, 0x265436, 0x1a3e29, 0x2d5e3a, 0x1f4b30, 0xb82e24, 0xd44a28]
            },
            strata: [
                [-99, '#22262c'], [-3.0, '#2e343c'], [0.5, '#3b424b'], [3.5, '#464e57'],
                [6.8, '#3d454e'], [9.8, '#545d66'], [12.5, '#68717a']
            ],
            crag: 'fluted'       // no beds: round a cone they were courses of masonry (strataOn)
        },
        links: {
            air: 1.3,
            /* Open country under a big cold sky. The one theme whose surround
               matters: on every other course it is scenery beyond a fence, and
               here it is the horizon the hole runs into, so it is tinted to
               the same turf as the rough and sits just under the ground rather
               than a metre below it. Get that wrong and the course reads as a
               tray of grass sitting on a table. */
            sky: [0x5f8fc4, 0xd3e4ee],
            fog: 0xd3e4ee,
            /* A low sun, and the only one on the course list that is low on
               purpose. Everything interesting about this course is the shape
               of the ground, and a sun overhead lights a dune and a lawn
               identically — it is the raking light that turns a hump into
               something you can read from the tee and from the overview. */
            sun: 0xfff0d8, sunPos: [-13, 8.5, 11], ambient: 0xb4cbdd, ambientI: 0.52,
            grass: ['#7aa657', '#6e9b4e'],
            rail: 0xe8ece4,
            /* Tinted to the rough and sitting a hand's breadth under it, both
               so that the seam where the hole's own ground ends and the
               country beyond begins is a change of mowing rather than a
               cliff. It is the only place on the course where that seam is
               visible at all, and it is thirty units out and in haze. */
            surroundY: -0.55, surround: 'floor', floor: '#456b39',
            ridge: { colour: '#4e6540', cap: '#87996a', peak: 9, rough: 0.45 },
            relief: 3.0,
            water: 0x2c6f92,
            side: '#8a7c58',
            // Whin (gorse) in flower, and marram in tussocks (render.addFringe).
            fringe: {
                shrubs: [
                    { shape: 'bush', colour: 0x4b5e33, size: 0.6, bloom: 0xe8c234 },
                    { shape: 'bush', colour: 0x56683a, size: 0.5, bloom: 0xe0b92c },
                    { shape: 'tussock', colour: 0xb7ae78, size: 0.45 }
                ],
                density: 0.6
            },
            // Pale fescue in drifts through the rough in play (render-trees.js, wildAt).
            wild: { shape: 'tussock', colours: [0x6f8a3c, 0x64853a, 0x868c48], size: 0.32, thick: 1.1, turf: [0.37, 0.47, 0.17] },
            /* Wind-bent pine in clumps on the far dunes (v1.310.0): a links
               has few trees, but a horizon of none read as a lawn. */
            woods: { density: 0.16, conifer: 0.9, h: [2.4, 4.2], reach: 50, leaf: [0x3a5634, 0x44603a, 0x334b30] },
            // …and the grassy hills inland behind the dunes.
            range: { peak: 20, depth: 110, gap: 22, rise: 34, soft: true, crowns: true, fields: true, clear: 0.45, scale: 1.5, snowline: 9, treeline: 0.18,
                rock: '#6e8a52', snow: '#ffffff', forest: '#40603a' },
            // A burn out to the sea, between sandy banks.
            creek: { w: 1.5, mud: 0x8c7d58, stone: 0x9a978c, reeds: 0xa59c68 }
        },
        /* Lyngvik Links: a Scandinavian links (the owner's photographs of
           Danish and Swedish courses). Greener and softer than Whinstone,
           under a higher, paler northern sky, with golden fescue standing on
           the mounds between the holes (the course dresses those, life.js →
           fescue) and in tussocks along the edge, juniper among it, and pines
           in the woods round the property (the owner on Neighbours: "the Pines
           look great but the other tree looks a bit out of place"). */
        nordic: {
            air: 1.3,
            sky: [0x6d9ccb, 0xdde9f0],
            fog: 0xdde9f0,
            sun: 0xfff3dc, sunPos: [-12, 10, 12], ambient: 0xbcd0de, ambientI: 0.55,
            grass: ['#76a957', '#699d4c'],
            leaf: [0x33553a, 0x4a7242, 0x5d8448],
            rail: 0xeef0ea,
            surroundY: -0.55, surround: 'floor', floor: '#4f7440',
            ridge: { colour: '#55704a', cap: '#8fa178', peak: 8, rough: 0.4 },
            relief: 2.6,
            water: 0x2f6a8c,
            side: '#86794f',
            fringe: {
                shrubs: [
                    { shape: 'tussock', colour: 0xc9b679, size: 0.5 },
                    { shape: 'tussock', colour: 0xb9a466, size: 0.45 },
                    { shape: 'tussock', colour: 0xd6c78e, size: 0.4 },
                    { shape: 'bush', colour: 0x3f5a3a, size: 0.55 }
                ],
                trees: 0.12, conifer: 1, leaf: [0x35573a, 0x4d7444], density: 0.7
            },
            woods: { density: 0.42, conifer: 1, h: [3, 5.2], reach: 54, leaf: [0x33553a, 0x4a7242, 0x5d8448] },
            range: { peak: 16, depth: 110, gap: 22, rise: 30, soft: true, crowns: true, fields: true, clear: 0.5, scale: 1.4, snowline: 99, treeline: 0.55,
                rock: '#6a8452', snow: '#ffffff', forest: '#3d5e3a' },
            creek: { w: 1.4, mud: 0x7d7352, stone: 0x9a978c, reeds: 0xb3a66c }
        },
        /* Svegs GK (Byvallen, Härjedalen): warm Swedish summer meadow turf on
           Holes 1 and 9 transitioning into boreal Scots-pine heath (tallhed) —
           earthy bilberry-olive rough mottled with pine-needle duff and pale
           reindeer lichen, coarse Nordic granite sand, and deep pine woods
           and blue-green Härjedalen ridges on the horizon. */
        sveg: {
            air: 1.75,
            sky: [0x1c5ec2, 0x9ecbf0],
            fog: 0xbdd9ee,
            sun: 0xfff4dd, sunPos: [-13, 11.5, 10], ambient: 0xaec6da, ambientI: 0.48,
            grass: ['#76a03d', '#628a32'],
            rough: '#4b5e30',
            sand: '#bfae8c',
            tallhed: true,
            leaf: [0x223d26, 0x2c4a2d, 0x3b5c34],
            rail: 0xeef0ea,
            surroundY: -0.55, surround: 'floor', floor: '#3d4f2e',
            ridge: { colour: '#3a5a64', cap: '#5a7d8a', peak: 11, rough: 0.44 },
            relief: 2.8,
            water: 0x2a5f78,
            side: '#786c4d',
            woods: { density: 0.56, conifer: 1, pine: true, h: [3.2, 5.2], reach: 58,
                leaf: [0x223d26, 0x2c4a2d, 0x375835, 0x1d3522] },
            range: { peak: 18, depth: 115, gap: 22, rise: 32, soft: true, scale: 1.4, snowline: 99, treeline: 0.58,
                rock: '#405d5c', snow: '#ffffff', forest: '#2b4a46' },
            creek: { w: 1.4, mud: 0x6b6046, stone: 0x8e8d84, reeds: 0x9b955a }
        },
        /* The arcade. A basement at night with the lights left on: a black
           ceiling, one warm neon over the table and a floor that is not
           pretending to be ground at all. The grass is the baize on a table
           rather than a lawn, so it is darker and bluer than any of the
           daylight courses, and the rails are painted the colour of the
           cabinet. Stars, because the roof is nominally the sky and a flat
           black one reads as a bug. */
        arcade: {
            sky: [0x0c0716, 0x24123a],
            fog: 0x24123a,
            sun: 0xffc8f0, sunPos: [5, 15, 5], ambient: 0x7d6aa8, ambientI: 0.68,
            grass: ['#1f6b63', '#1a5d57'],
            rail: 0xf472b6,
            stars: 0.7,
            cloudLum: 0.16,
            // Arcade carpet (textures.js), and the hall round it (life.js).
            surroundY: -2.2, surround: 'floor', floor: '#100b18', paving: 'carpet',
            water: 0x1c5f8f,
            side: '#3b2a4a',
            /* Its own grade, over the weather's, as the grid world has (render.js
               has why). Under the clear sky's daylight bloom and rays the pink
               rails and the vault on Jackpot bled into a violet haze over the
               whole table. A dimmer room with a high threshold, so only the
               neon — the sign, the inserts, the magnet's sparks — glows. */
            grade: { bloom: 0.2, threshold: 0.93, rays: 0, exposure: 0.64, contrast: 1.12,
                saturation: 1.08, vignette: 0.4, grain: 0.014, aberration: 0.6,
                lift: [0, 0, 0], tint: [0.98, 0.98, 1.02] }
        },
        /* Brass and dusk. The court is a machine and it is lit like one — a
           low warm sun off to one side so every blade and every gate throws a
           long shadow across the floor, which is the one thing that makes a
           mechanism readable from the tee. The surround is workshop floor, and
           the rails are the same brass as the works. */
        clockwork: {
            /* A real dusk since v1.327.0: indigo overhead going down to amber
               at the horizon. It was brown over orange, the same colour as the
               floor, and the court sat in one muddy wash with no horizon; the
               cold top is what makes the brass read warm. `air` pushes the fog
               back so the country round the court (life.js) stands clear. */
            air: 1.5,
            sky: [0x2c3160, 0xf0ad6a],
            fog: 0xeaa76a,
            sun: 0xffd79a, sunPos: [-11, 9, 6], ambient: 0xb89070, ambientI: 0.62,
            grass: ['#4a7f45', '#40713d'],
            rail: 0xc9974a,
            cloudLum: 0.85,
            /* Country beyond the court (v1.328.0): the court itself is paved
               in life.js (plaza), and past its kerb the ground is dry olive
               fields rolling out to mountains. They are a deep violet because a
               clear dusk's haze leaves only two thirds of a range's own colour,
               and anything paler is the sky's colour by the time it gets here. */
            surroundY: -2.5, surround: 'floor', floor: '#3e4a2a', relief: 2.6,
            ridge: { colour: '#140e40', cap: '#8a4a5a', peak: 24, rough: 0.6 },
            water: 0x2d6a86,
            side: '#6b543a'
        },
        /* And the mill, which is the opposite kind of place on purpose. The
           other three crazy courses are lit for their machinery — the works
           after dark, the parlour under its cabinet, the court at dusk with
           everything throwing a long shadow — and this one is a bright
           morning on a river, because the water is the hazard and water only
           reads as water when there is a sky in it.

           So: a high clean sun, meadow beyond the fence, and rails limewashed
           rather than painted, which is what mill timber actually is and also
           the only colour that stays legible against both the grass and the
           race. The river is a shade greener than the sea on the other courses
           — it is a leat off a hillside, not a lagoon. */
        mill: {
            sky: [0x5aa0d8, 0xdfeef2],
            fog: 0xdfeef2,
            sun: 0xfff4dd, sunPos: [8, 15, -6], ambient: 0xaed4e6, ambientI: 0.6,
            grass: ['#59a94e', '#4d9a45'],
            rail: 0xe8e2d2,
            surroundY: -0.85, surround: 'floor', floor: '#3f6b35',
            relief: 2.2,
            ridge: { colour: '#4b6b46', cap: '#93ab7f', peak: 8, rough: 0.42 },
            water: 0x2f86a8,
            side: '#8a7a5e'
        },
        /* Up in the bell loft at dusk, which is the one crazy golf course
           played somewhere with a view. The louvres are open on a cold blue
           evening over the roofs — hence a ridge, on a course that is
           otherwise indoors — and the light inside is what is left of the
           sunset coming through them, low and warm against a lot of cold grey
           stone. The turf is baize rather than lawn, like the parlour's,
           because a bright green floor eight storeys up reads as a mistake.
           The rails are lead and the ring is brass. */
        belfry: {
            sky: [0x141d33, 0x63769a],
            fog: 0x63769a,
            sun: 0xffdcae, sunPos: [11, 8, -6], ambient: 0x8593b2, ambientI: 0.7,
            grass: ['#2f6b4a', '#296044'],
            rail: 0xa8b2c0,
            stars: 0.6,
            cloudLum: 0.32,
            surroundY: -2.4, surround: 'floor', floor: '#2a2f3b',
            ridge: { colour: '#2f3b52', cap: '#7e8ba6', peak: 9, rough: 0.5 },
            water: 0x2b5f7f,
            side: '#5a5f6b'
        },
        /* Heathland, early and grey-blue. The point of the course is that the
           ground you want is narrow and the ground you get is everywhere else,
           and that only reads if the light is flat enough to show the mown
           line against the heather rather than drowning it in contrast. So:
           a high thin overcast, a cool sun, and a surround tinted to the
           heather so the hole runs out into more of the same country. */
        heath: {
            groundMist: 1,        // a moor: mist lies here in any weather (render-mist.js)
            air: 1.7,
            sky: [0x6b7fa8, 0xd6d2df],
            fog: 0xd6d2df,
            /* Low, for the same reason Whinstone's is low and it matters more
               here: everything interesting about this course is the shape of
               the ground, and a sun overhead lights a crest and a lawn exactly
               alike. Under a raking light a hump has a lit side and a shaded
               one and can be read from the tee; under a high one it is a patch
               of grass the same colour as the grass around it. */
            sun: 0xf6ecdc, sunPos: [-13, 7.5, 10], ambient: 0xb8b6c8, ambientI: 0.58,
            grass: ['#5f9a4e', '#548c46'],
            rail: 0x8a7f93,
            /* Lower than the other drawn courses, and for a reason the other
               drawn courses do not have: Dunmore has a gorge on it, and the
               floor of that gorge is over two units below the hole. A surround
               at the usual hand's breadth would be drawn straight across it and
               the one landform on the course you can actually fall into would
               be invisible from the tee — so this number is the gorge's own
               depth (2.8 at the deepest, since it was carved) with room to
               spare, and it moves when the gorge does. */
            surroundY: -3.2, surround: 'floor', floor: '#5a4a63',
            ridge: { colour: '#4d4763', cap: '#8f86a6', peak: 11, rough: 0.50 },
            relief: 3.6,
            water: 0x35657f,
            side: '#7a6a58',
            // Heather in two shades, gorse in flower and the odd Scots pine.
            fringe: {
                shrubs: [
                    { shape: 'heather', colour: 0x7a4f86, size: 0.7 },
                    { shape: 'heather', colour: 0x8f6492, size: 0.6 },
                    { shape: 'heather', colour: 0x5f4a63, size: 0.8 },
                    { shape: 'bush', colour: 0x46593a, size: 0.55, bloom: 0xe5bf2e }
                ],
                trees: 0.16, conifer: 1, leaf: [0x2f5a36, 0x3b6b3a], density: 0.65
            },
            // Heather in drifts through the rough in play.
            wild: { shape: 'heather', colours: [0x7d4f86, 0x8c5f90, 0x5f6a48], size: 0.36, thick: 1.0, turf: [0.29, 0.29, 0.23] },
            // A heath with Scots pine in clumps on it, not a forest.
            woods: { density: 0.5, conifer: 0.85, h: [3, 5.4], reach: 56, leaf: [0x2f5a36, 0x3b6b3a, 0x34502f] },
            /* Moorland fells behind the heath (v1.310.0): heather-brown
               slopes with grey scree on the faces, a darker band of pine
               on the lower ground. */
            range: { peak: 34, depth: 120, gap: 12, rise: 30, soft: true, crowns: true, moor: true, clear: 0.62, snowline: 9, treeline: 0.32,
                rock: '#6c5a6c', snow: '#ffffff', forest: '#20351f' },
            // A peaty beck across the moor.
            creek: { w: 1.2, mud: 0x3f3328, stone: 0x7e7884, reeds: 0x7b7a46 }
        },
        /* ── the adventure courses ──────────────────────────────────────

           Three palettes for the three things a course made of machinery can
           be.

           Icehouse Yard is lit like a cold clear morning and it is the one
           theme in the file where the *specular* is the subject: ice reads as
           ice because of what the light does on top of it, so the sun is low
           and off to one side where it can lie along the surface, and the
           surround is snow — a rock surround tinted almost white, rolling a
           little, with alps behind it. The turf is a frosted green rather than
           a summer one, because a bright lawn beside a sheet of ice looks like
           two different courses photographed together. */
        icehouse: {
            sky: [0x4d84be, 0xd9eaf6],
            fog: 0xd9eaf6,
            sun: 0xfff2e4, sunPos: [-12, 7, 9], ambient: 0xc2daec, ambientI: 0.8,
            grass: ['#7fae97', '#74a28c'],
            rail: 0xeaf4fa,
            machine: 0x39c8ff,
            surroundY: -1.5, surround: 'rock', ground: '#c4d6e2',
            relief: 3.5,
            ridge: { colour: '#8ba2b6', cap: '#f4fafd', peak: 13, rough: 0.62 },
            water: 0x2a6f9c,
            side: '#8aa9bd'
        },
        /* And the fair, which is the other half of adventure golf and has to
           look like somewhere you would queue up to play: dusk over a pier,
           lamps rather than sun, and the machinery in hot pink so a belt and a
           launch pad are the brightest things on the hole. That last part is
           the whole reason `machine` is a theme key at all — the marks on the
           ground have to be the first thing you see from the tee, and what
           colour does that depends entirely on what the ground is. */
        fairground: {
            sky: [0x241b47, 0xef7f72],
            fog: 0xef7f72,
            sun: 0xffd7a4, sunPos: [8, 10, -7], ambient: 0x9c74c2, ambientI: 0.85,
            grass: ['#2f8f60', '#288056'],
            rail: 0xf7e267,
            machine: 0xff5aa0,
            stars: 0.45,
            cloudLum: 0.55,
            surroundY: -2.4, surround: 'floor', floor: '#2c2039',
            water: 0x2b6f8f,
            side: '#5b4070'
        },
        /* The third of them, and the one where the ground itself is the
           subject. Cinder Cone is played at dusk on the side of a live
           mountain, so the light comes from two directions that do not agree:
           a low sun going down behind the cone, and an ember glow off the
           bottom of the sky that the fog carries all the way to the horizon.
           That is why the fog is the hot colour rather than the sky's top —
           distance here should look *warmer* than what is in front of you,
           which is the one thing that says the haze is ash rather than water.

           The ground is basalt, tinted dark and rolling a long way out, with a
           ridge behind it lit on top rather than capped with snow. Turf grows
           on volcanic soil and grows well, so the grass is the deepest green
           on the card and it is the only bright thing in the picture besides
           the machinery — which is mint, because amber marks on ember ground
           are marks nobody can find, and finding them is the whole job of the
           colour. No birds.

           The sun stands over the player's shoulder, not behind the cone:
           every hole here climbs away from the tee, and lit from the far side
           the slope the putt goes up was black (v1.543.0). */
        volcano: {
            sky: [0x1e0f26, 0x9a4b2e],
            fog: 0x9a4b2e,
            sun: 0xffb47a, sunPos: [-11, 8, -4], ambient: 0xa8705a, ambientI: 0.82,
            grass: ['#4e8a4c', '#43793f'],
            rail: 0xc9b6a4,
            machine: 0x5ef2d0,
            stars: 0.5,
            cloudLum: 0.35,
            birds: false,
            surroundY: -2.6, surround: 'rock', ground: '#2f2830',
            relief: 3.8,
            ridge: { colour: '#3a2836', cap: '#c9744a', peak: 13, rough: 0.58 },
            water: 0x1d5f6b,
            side: '#4b332c',
            motes: 'embers'      // weather.js: sparks going up, under any sky
        },
        /* Red rock, late in the afternoon. The two desert palettes on the
           card are a quarry and this, and the thing that keeps them apart is
           that a quarry is a bite somebody took out of the ground and a canyon
           is what water did to it over a very long time: warmer, redder, and
           lit from low down so the walls of the cut have a shadowed side. That
           matters more here than on any other course, because the hole is the
           ground that is *missing* — a canyon with no shadow in it reads as a
           dark rectangle painted on a lawn.

           `side` is the colour of the cut face of a raised pad, which on this
           course is every wall of every ravine, so it is doing real work
           rather than trimming an edge. */
        canyon: {
            groundMist: 0,        // no mist lies in a desert (render-mist.js)
            air: 1.6,
            sky: [0x5c7fb4, 0xecd0ac],
            fog: 0xecd0ac,
            sun: 0xffd9a2, sunPos: [-14, 9, 8], ambient: 0xc9a582, ambientI: 0.55,
            grass: ['#7c9c4a', '#6f9042'],
            rail: 0xb08a63,
            /* Just under the canyon floor (courses.js, CANYON_FLOOR = -4),
               which is where the country is: since v1.130.0 every piece of
               the course stands on its own walls out of that floor, so the
               surround is the floor carried on to the horizon rather than a
               desert plane the canyons are cut into. It used to sit at -1.1
               and then -2.7, and each time it cut through the bottom of
               something. */
            surroundY: -4.6, surround: 'rock', ground: '#8d4f34',
            relief: 3.9,
            /* Mesas and buttes out on the plain (v1.310.0): the range snapped
               to benches (`terrace`), bedded in the canyon's own colours. */
            range: { peak: 36, depth: 120, gap: 18, rise: 26, terrace: 4, scale: 1.2, snowline: 9, treeline: 0,
                bands: [[0, '#7a5337'], [0.22, '#a9553a'], [0.42, '#b3603e'], [0.58, '#8f402b'], [0.7, '#d9c49b'], [0.82, '#b7946a']] },
            ridge: { colour: '#7d3f2b', cap: '#d9955c', peak: 12, rough: 0.52 },
            water: 0x2f7f9a,
            side: '#a85c39',
            /* The beds, bottom up, as the Grand Canyon has them and at the
               heights the course is built to (render.strataOn): dark schist
               at the river, the brown Tapeats and the grey-green shale over
               it, the Redwall from the canyon floor's shoulder to the
               plateaus the fairways are on, red Supai and Hermit beds up the
               rims, the pale Coconino band near the top, and the buff
               Kaibab capping the tallest buttes. */
            strata: [
                [-99, '#4b3b37'], [-3.3, '#7a5337'], [-2.3, '#86795b'], [-1.1, '#927461'],
                [-0.2, '#a9553a'], [1.6, '#b3603e'], [2.4, '#a24d33'], [4.2, '#b8683f'],
                [5.4, '#8f402b'], [6.8, '#d9c49b'], [8.0, '#b7946a'], [9.2, '#cfb68e']
            ],
            crag: true
        },
        /* Hoodoo country, on a clear morning: the canyon's own ground gone
           pale. Where Redstone is deep red under a dusty sky, this is orange,
           pink and cream in thin beds under a hard blue one, so the spires
           (courses.js `spire`) stand out against it all the way up. */
        hoodoo: {
            groundMist: 0,        // as the canyon (render-mist.js)
            air: 1.6,
            sky: [0x2f74bd, 0xf3d9c6],
            fog: 0xf0d6c4,
            sun: 0xffe2b8, sunPos: [12, 11, -5], ambient: 0xc4a79c, ambientI: 0.6,
            grass: ['#86a552', '#789848'],
            rail: 0xc79a72,
            surroundY: -4.6, surround: 'rock', ground: '#c2744a',     // canyon's: the same floor (courses.redrock)
            relief: 3.9,
            range: { peak: 30, depth: 110, gap: 20, rise: 24, terrace: 3, scale: 1.1, snowline: 9, treeline: 0,
                clear: 0.55, bands: [[0, '#a5522f'], [0.2, '#c96d3e'], [0.38, '#dfa273'], [0.5, '#cd7444'], [0.66, '#e6c39c'], [0.8, '#d38a5a']] },
            ridge: { colour: '#b9694a', cap: '#f0c9a4', peak: 11, rough: 0.5 },
            water: 0x3c93a6,
            side: '#d98452',
            strata: [
                [-99, '#8a4a33'], [-3.2, '#b5633d'], [-2.0, '#d07a4c'], [-0.9, '#c56a43'],
                [0.2, '#e0905e'], [1.3, '#efc09a'], [2.0, '#dc8352'], [3.2, '#e79c6c'],
                [4.1, '#f3d8bc'], [4.8, '#dd8a5c'], [6.0, '#eeb68c'], [6.8, '#e2966a'],
                [7.8, '#f6e4cf'], [9.0, '#edbf99'], [10.2, '#f7e9d8']
            ],
            crag: true
        },
        /* Bellwater: a mountain lake. Dark slate water, turf on grey rock,
           pale abbey stone and bronze bells (render-bells.js). */
        mere: {
            groundMist: 1,        // a mountain lake: mist lies here in any weather (render-mist.js)
            air: 1.7,
            sky: [0x2f74bd, 0xd3e2ea],
            fog: 0xc6d6de,
            sun: 0xfff0dc, sunPos: [-13, 12, -7], ambient: 0xa9b8cc, ambientI: 0.66,
            grass: ['#77a856', '#6a9b4c'],
            rail: 0xcdbfa4,
            surroundY: -0.78, surround: 'water',
            ridge: { colour: '#56636f', cap: '#dfe6ea', peak: 14, rough: 0.6 },
            range: { peak: 34, depth: 110, gap: 26, rise: 18, patchy: 0.4, beach: 0.5, snowline: 0.72, treeline: 0.5,
                jungle: true, clear: 0.42, rock: '#5a5f64', forest: '#1c3a26', sand: '#8d8a7c', snow: '#efe9e2' },
            water: 0x2f6679,
            side: '#8d8878',
            strata: [
                [-99, '#5d5f5a'], [-2.4, '#6a6a60'], [-1.5, '#77766a'], [-0.62, '#4d534b'],
                [-0.45, '#8f8b7c'], [0.1, '#a39d8b'], [0.6, '#8a8678'], [1.1, '#b1aa96'], [1.7, '#979283']
            ],
            crag: true
        },
        /* High country (Alpenglow Pass): clear thin air, a deep blue overhead
           paling to the snowfields on the horizon, and a high white sun that
           still rakes across a meadow because the meadow is never level. The
           fog is the pale blue of distance rather than a haze, so the ranges
           read sharp. Meadow turf a shade yellower than a lowland's; granite
           for the cut face, banded the way `strata` bands the canyon's — grey
           beds, a darker one, and snow from ten units up, so a cliff tall
           enough is snow-capped on its own; and the tarn and the stream the
           milky turquoise of glacier water. */
        alpine: {
            sky: [0x1f5fc4, 0xb2cfec],
            fog: 0xb2cfec,
            air: 2.0,
            sun: 0xfffaf0, sunPos: [-11, 13, 8], ambient: 0xa8c2df, ambientI: 0.6,
            grass: ['#74ad4c', '#679f44'],
            rail: 0xd9d4c8,
            /* A valley floor of alpine meadow (v1.234.0): it was the
               granite `rock` surround, which drew everything past the rough
               — the country, the bank, the floor — as grey stone. */
            surroundY: -5.4, surround: 'floor', floor: '#56783e',
            relief: 4.6,
            ridge: { colour: '#3e4957', cap: '#f6f9fc', peak: 18, rough: 0.64 },
            /* …and the range itself, near enough to be mountains rather than
               a skyline (render.addRange): faceted granite from past the
               skirt out a hundred and ten units, up to forty high, snow above
               half of that where the ground is gentle enough to hold it, dark
               forest on the low slopes. */
            /* Since v1.234.0 it stands at the foot of the bank and is up
               within sixteen units, so the hole is in the mountains and not
               on a plain with mountains round it; the woods climb its lower
               slopes (render.addWoods). */
            range: { peak: 52, depth: 120, gap: 0, rise: 16, snowline: 0.5, treeline: 0.3,
                rock: '#5c6067', snow: '#f2f6fa', forest: '#2a4430' },
            ice: 0x9fd4ee,
            // A glacier stream over grey shingle.
            creek: { w: 1.5, mud: 0x8a8a86, stone: 0xb4b5b4, reeds: 0x5f7a3a },
            water: 0x4cc4c4,
            side: '#6b6e74',
            // Dwarf pine, alpine rose, boulders, and firs (render.addFringe).
            fringe: {
                shrubs: [
                    { shape: 'bush', colour: 0x2f5134, size: 0.55 },
                    { shape: 'heather', colour: 0x8e5a6e, size: 0.5 },
                    { shape: 'rock', colour: 0x80848b, size: 0.45 },
                    { shape: 'bush', colour: 0x3c5f37, size: 0.45 }
                ],
                trees: 0.3, conifer: 1, leaf: [0x2c5638, 0x335f3e], density: 0.5
            },
            // Fir forest below the treeline.
            woods: { density: 0.9, conifer: 1, h: [3.6, 6.8], reach: 64, leaf: [0x2c5638, 0x335f3e, 0x264a33] },
            strata: [
                [-99, '#55585d'], [-2.5, '#63666b'], [1.2, '#6e7176'], [3.4, '#5e6166'],
                [5.0, '#76797e'], [7.6, '#84878c'], [10.0, '#eef2f6']
            ],
            crag: 'snow'        // its cliffs are carved, not flat planes, and white only where snow would lie (strataOn)
        },
        /* The yard where the ball weighs a different amount on every hole, and
           the palette has one job: to make that look like a reason rather than
           a rule. So it is the only course with no sky worth speaking of —
           a black band overhead falling to the dust colour of the ground —
           with the stars up at full and the clouds turned almost all the way
           down, because what few there are should read as haze off the
           regolith rather than as weather.

           The sun is white and low and there is nothing in the air to soften
           it, which is what gives the shadows their edge; `ambientI` is the
           lowest on the card for the same reason. The machinery goes cold
           cyan, as it does on the ice, because the ground here is a warm grey
           and amber would sink into it. And no birds. */
        /* Challenge mode, and the one theme that is not a place: a grid
           world at the end of a long evening. Vaporwave and Tron in the same
           breath — a violet sky going magenta at the horizon, a black floor
           ruled in cyan out to the fog, the course itself drawn as dark
           indigo turf with hot pink lines across it, and rails that glow.

           The grid is the point rather than the dressing (render.addGrid): a
           sine sea or a saddle is unreadable as a smooth dark sheet, and the
           lines bending over it are how the shape gets from the ground to the
           eye. No birds, no clouds to speak of, stars up. */
        neon: {
            sky: [0x0a0220, 0x7a1f8f],
            fog: 0x3a0f5c,
            sun: 0xffb3f0, sunPos: [-7, 11, 9], ambient: 0x7b5cff, ambientI: 0.85,
            grass: ['#1b1446', '#16103a'],
            rail: 0x27f0ff,
            glow: true,
            motes: false,
            grid: { colour: '#ff3df2', floor: '#27c8ff', every: 1, floorEvery: 3 },
            rain: 0x3df0ff,         // neon rain: weather.js draws its streaks in this
            tintScale: { rain: 0.2, drizzle: 0.25 },   // rain cools this sky, never greys it (render.tintScale)
            /* Its own grade, over the weather's (render.js has why): a tight
               bloom with a low threshold, so the lines glow and the floor
               between them stays dark; no rays; a touch more contrast,
               saturation, vignette and fringing for the screen it is meant to
               look like it is on. */
            grade: { bloom: 0.22, threshold: 0.62, rays: 0, exposure: 0.74, contrast: 1.12,
                saturation: 1.2, vignette: 0.42, grain: 0.02, aberration: 1.2,
                lift: [0, 0, 0], tint: [1, 1, 1] },
            machine: 0xff3df2,
            stars: 1,
            cloudLum: 0.25,
            birds: false,
            surroundY: -2.4, surround: 'floor', floor: '#07031a',
            water: 0x00e5ff,
            side: '#1d1145'
        },
        /* Every Way Up (v1.337.0): a station in orbit, where the plating
           under every face is its own floor. Black overhead going to the
           blue of the earth's limb at the bottom of the sky; a hard white
           sun, because nothing out here softens it; the hull of the station
           as the floor round every hole, and the gravity bands in cyan. */
        station: {
            sky: [0x010208, 0x14284a],
            fog: 0x14284a,
            sun: 0xfff7ea, sunPos: [-8, 12, 6], ambient: 0x6a7fae, ambientI: 0.75,
            grass: ['#3aa574', '#34966a'],
            rail: 0xe6ecf3,
            machine: 0x5fd4ff,
            stars: 1,
            cloudLum: 0.06, noClouds: true,
            birds: false,
            surroundY: -2.6, surround: 'floor', floor: '#161b24',
            water: 0x2b6f8f,
            side: '#aab3bd'
        },
        lunar: {
            sky: [0x05060c, 0x2b2f3c],
            fog: 0x2b2f3c,
            sun: 0xfffdf6, sunPos: [-11, 9, 6], ambient: 0x565f7a, ambientI: 0.42,
            grass: ['#55705f', '#4b6656'],
            rail: 0xcfd6dd,
            machine: 0x39c8ff,
            stars: 1,
            cloudLum: 0.12, noClouds: true,
            birds: false,
            surroundY: -2.9, surround: 'rock', ground: '#6b6a63',
            relief: 3.6,
            /* Crater walls rather than mountains: broad, low and lit on top by
               the same white sun that is on the fairway. */
            ridge: { colour: '#4a4a48', cap: '#b7b3a4', peak: 10, rough: 0.5 },
            water: 0x2b6f8f,
            side: '#75705f'
        },
        /* Fractal Gardens (freeform): a sculpture garden on a still lake at
           dusk. Lilac overhead going to peach at the horizon, the light low
           and warm, every hole a plinth of pale stone standing in the water —
           the shapes are the point, so nothing round them competes. */
        dream: {
            sky: [0x34307a, 0xf3b9c4],
            fog: 0xf3c4c8,
            sun: 0xffe6cf, sunPos: [-10, 9, 7], ambient: 0xc3b6f2, ambientI: 0.8,
            grass: ['#62b98f', '#58ad85'],
            rail: 0xfbf3ec,
            machine: 0xff7ac8,
            stars: 0.35,
            cloudLum: 0.95,
            surroundY: -1.2, surround: 'water',
            ridge: { colour: '#7a6aa8', cap: '#f4c9c9', peak: 6, rough: 0.35 },
            water: 0x6d63c6,
            side: '#ece1d4'
        },
        /* Prism Pavilion (freeform): a glass pavilion at night. Deep
           violet overhead going to a rose horizon, the felt indigo like a
           baize under a lamp, every rail silvered (theme.mirror), on the
           pavilion's dark floor under a moon. */
        prism: {
            sky: [0x0b0820, 0x5a2f6e],
            fog: 0x3a2556,
            sun: 0xb9b2ff, sunPos: [8, 12, -5], ambient: 0x7c78c8, ambientI: 0.8,
            grass: ['#4a5bd0', '#4152c2'],
            rail: 0xe9e4ff,
            mirror: 0x8fd6ff,
            machine: 0x7df9ff,
            stars: 0.9,
            cloudLum: 0.1,
            birds: false,
            // A soft bloom, so the silver and the spectra glow a little.
            grade: { bloom: 0.16, threshold: 0.7, rays: 0, exposure: 0.86, contrast: 1.08,
                saturation: 1.15, vignette: 0.34, grain: 0.02, aberration: 0.3,
                lift: [0, 0, 0], tint: [1, 1, 1] },
            /* A floor, not a lake: the sea reflects its sky, and a night sky
               in it came out a grey chop flecked with foam. Near black, so
               the felt, the silver and the spectra are what is lit. */
            surroundY: -1.6, surround: 'floor', floor: '#020106',
            ridge: { colour: '#2a1f4a', cap: '#6d5a9c', peak: 7, rough: 0.4 },
            water: 0x120e30,
            side: '#4a4470'
        },
        /* Encore Hall (freeform): a concert stage with the house lights
           down — red felt like the seats, brass rails, a warm spot from
           above, and the dark of the hall all round. The instruments wear
           their own colours (pad.tint, wall.tint). */
        stage: {
            sky: [0x050307, 0x2b0d1c],
            fog: 0x1c0b15,
            sun: 0xffdcae, sunPos: [-6, 14, -4], ambient: 0x9a7484, ambientI: 0.72,
            grass: ['#8c2232', '#7f1e2d'],
            rail: 0xd8b25c,
            machine: 0xffd34d,
            stars: 0,
            cloudLum: 0.03, noClouds: true,         // not 0: render reads 0 as unset, and lights them fully
            birds: false,
            grade: { bloom: 0.2, threshold: 0.68, rays: 0, exposure: 0.9, contrast: 1.08,
                saturation: 1.1, vignette: 0.4, grain: 0.025, aberration: 0.2,
                lift: [0, 0, 0], tint: [1.04, 1, 0.95] },
            surroundY: -1.4, surround: 'floor', floor: '#050304',
            ridge: { colour: '#24101a', cap: '#4a2232', peak: 6, rough: 0.3 },
            water: 0x14080e,
            side: '#3a1a22'
        },
        /* Chain Reaction: a playroom on a bright afternoon, seen from the
           height of a toy. Felt lanes on wooden blocks, a boarded floor a long
           way down, papered walls (life.js → playroom) and daylight from one
           side, so every domino throws its own shadow. */
        playroom: {
            sky: [0xbfd3da, 0xe9e0cd],
            fog: 0xe6dcc8,
            air: 1.6,
            sun: 0xfff0d2, sunPos: [-9, 14, -5], ambient: 0xcfc3b2, ambientI: 0.62,
            grass: ['#4d9a6a', '#458f61'],
            rail: 0xc99a5e,
            machine: 0xe0ad35,
            cloudLum: 0.03, noClouds: true,
            birds: false,
            surroundY: -3.2, surround: 'floor', floor: '#b98652', paving: 'boards',
            water: 0x3a7fa0,
            side: '#b07c46'
        },
        /* Half Moon Park (classic): a town's putting park on a summer
           afternoon — lanes of felt laid in poured concrete, white kerbs, a
           lawn round them with limes and a bandstand, and a pond at the far
           end of the last hole. The slab's cut face is the concrete it is
           cast in, so a ramp reads as a ramp from the tee: the face is pale
           against the lawn and grows as the lane climbs. */
        park: {
            sky: [0x4a95d6, 0xe3eff2],
            fog: 0xe3eff2,
            sun: 0xfff1d8, sunPos: [-9, 15, 8], ambient: 0xb3d3e6, ambientI: 0.58,
            grass: ['#3fa65a', '#37984f'],
            rail: 0xf3f1ea,
            surroundY: -0.7, surround: 'floor', floor: '#4f8a3e',
            ridge: { colour: '#4f7352', cap: '#93ad85', peak: 7, rough: 0.38 },
            relief: 1.6,
            water: 0x3b8fb0,
            side: '#c9c4b6'
        },
        works: {
            /* The mill town behind the yard (life.js, v1.327.0) wants to be
               seen, so the fog starts further out, and the bottom of the sky
               has the warmth of the town's own lights in it. Further still
               since v1.374.0 (1.4 → 1.8; the owner on The Mill: "Too much
               fog"). */
            air: 1.8,
            sky: [0x0d121d, 0x3d4462],
            fog: 0x3a4260,
            sun: 0xffe0b0, sunPos: [6, 14, -4], ambient: 0x5a6c94, ambientI: 0.75,
            grass: ['#2f7f5c', '#2a7355'],
            rail: 0xd9b36a,
            stars: 0.9,             // the one course played after dark
            cloudLum: 0.20,         // …so its clouds are moonlit, not sunlit
            /* The yard is paved in life.js (plaza); past it the moor rolls
               out to low hills, black against the glow of the mist (v1.328.0):
               dark ground, a near-black range, and `ridge.air` so the haze does
               not lift it paler than the night sky behind it. */
            surroundY: -2.6, surround: 'floor', relief: 2.4,
            ridge: { colour: '#05070d', cap: '#262c40', peak: 14, rough: 0.5, air: 1.5 },
            water: 0x2b6f8f,
            floor: '#15181a',
            side: '#4a4a55'
        }
    };

    /* The imported clubs, each in its own country (v1.436.0). They all wore
       `nordic`, whose woods are spruce, so a links on the Falsterbo flats and
       a pine wood at Tylösand looked alike, and every tree the scan could not
       name was drawn a spruce. Only what differs from `nordic` is written; the
       trees in play are courses.js → CLUB_TREES. */
    function from(base, own) {
        var o = {}, k;
        for (k in G3.THEMES[base]) o[k] = G3.THEMES[base][k];
        for (k in own) o[k] = own[k];
        return o;
    }
    // Falsterbo: a flat links between two seas. Straw fescue, sandy ground,
    // reeds, thorn bushes, next to no trees, and a lot of pale sky.
    G3.THEMES.falsterbo = from('nordic', {
        fullCrown: true,
        air: 1.6,
        sky: [0x5f9bd0, 0xe3edf0], fog: 0xe3edf0,
        sun: 0xfff2d6, sunPos: [-13, 8.5, 11],
        grass: ['#8ba85a', '#7f9c50'], rough: '#93925a',
        leaf: [0x55693a, 0x647845, 0x74854e],
        floor: '#8d8a58', side: '#b5a67a',
        ridge: { colour: '#8a8c5c', cap: '#b3ab78', peak: 4, rough: 0.35 }, relief: 1.4,
        water: 0x22333a, sea: 0x2c7f94, beach: true,       // the marsh water is near black, the sea is not
        fringe: {
            shrubs: [
                { shape: 'tussock', colour: 0xcdbb7e, size: 0.55 },
                { shape: 'tussock', colour: 0xb9a86a, size: 0.5 },
                { shape: 'tussock', colour: 0xd9cb92, size: 0.42 },
                { shape: 'bush', colour: 0x5a6b3c, size: 0.5 }
            ],
            trees: 0.02, conifer: 0, leaf: [0x55693a, 0x647845], density: 0.9
        },
        woods: { density: 0.05, conifer: 0, h: [1.4, 2.4], reach: 50, leaf: [0x55693a, 0x647845, 0x74854e] },
        range: { peak: 5, depth: 110, gap: 26, rise: 40, soft: true, scale: 1.6, snowline: 99, treeline: 0.1,
            rock: '#9a9868', snow: '#ffffff', forest: '#7c8458' },
        creek: { w: 1.4, mud: 0x9a8a62, stone: 0xa8a48f, reeds: 0xc7b67c }
    });
    // Halmstad Norra: fairways cut through tall pines on the sand at Tylösand.
    G3.THEMES.tylosand = from('nordic', {
        sky: [0x5688be, 0xd3e2ea], fog: 0xd3e2ea,
        sun: 0xffeccb, sunPos: [-12, 9.5, 12], ambient: 0xaabfcc, ambientI: 0.5,
        grass: ['#6a9c4a', '#5d8d40'], rough: '#5c6b3b',
        leaf: [0x29452d, 0x355434, 0x42633a],
        floor: '#58603a', side: '#a08c5e',
        fringe: {
            shrubs: [
                { shape: 'bush', colour: 0x3f5530, size: 0.5 },
                { shape: 'bush', colour: 0x6d4a63, size: 0.36, bloom: 0xa8709a },
                { shape: 'tussock', colour: 0xb3a468, size: 0.42 }
            ],
            trees: 0.16, conifer: 1, leaf: [0x29452d, 0x355434], density: 0.7
        },
        woods: { density: 0.62, conifer: 0.94, pine: true, h: [3.4, 5.4], reach: 58, leaf: [0x29452d, 0x355434, 0x42633a] }
    });
    // Båstad Gamla and Äppelgården: old Skåne parkland, oak and beech, green
    // to the hedges, with the Hallandsås ridge behind.
    G3.THEMES.skane = from('nordic', {
        fullCrown: true,
        sky: [0x6aa2d6, 0xe2ecee], fog: 0xe2ecee,
        grass: ['#76a54b', '#699840'], rough: '#5a7c42',
        leaf: [0x3f6b31, 0x51803a, 0x679146],
        floor: '#5f8a40', side: '#7d6a48',
        ridge: { colour: '#4c7040', cap: '#7f9c62', peak: 13, rough: 0.35 },
        fringe: {
            shrubs: [
                { shape: 'bush', colour: 0x47702f, size: 0.6 },
                { shape: 'bush', colour: 0x5a8038, size: 0.52, bloom: 0xf5efe4 },
                { shape: 'tussock', colour: 0xb7b16c, size: 0.4 }
            ],
            trees: 0.16, conifer: 0.04, leaf: [0x3f6b31, 0x51803a], density: 0.7
        },
        woods: { density: 0.34, conifer: 0.06, h: [2.8, 4.6], reach: 54, leaf: [0x3f6b31, 0x51803a, 0x679146] },
        range: { peak: 20, depth: 110, gap: 22, rise: 30, soft: true, scale: 1.4, snowline: 99, treeline: 0.6,
            rock: '#6f9050', snow: '#ffffff', forest: '#47703c' }
    });
    /* Tyresö: a parkland valley south of Stockholm. The turf is matched to
       the 2025 aerial: a fairway a shade lighter and warmer than the rough, no
       more, and the rough a cool summer green gone dry in patches (`meadow`:
       shaders.js, biome 3, with the scan's canopy for the forest floor). It
       wore the links' theme until v1.444.0, whose default rough was a flat
       neon green (the owner: "a bit off still"). */
    G3.THEMES.tyreso = from('nordic', {
        sky: [0x6a9fd2, 0xdfe9ee], fog: 0xdfe9ee,
        grass: ['#6c9a48', '#62903f'], rough: '#446b3c', meadow: true,
        // Coarse and pinkish, off the owner's photo of a bunker.
        sand: '#ca998a', rakedSand: true,
        leaf: [0x35592f, 0x4a7038, 0x5f8442],
        floor: '#506a3a', side: '#7a6a48',
        water: 0x26424a,
        ridge: { colour: '#4a6841', cap: '#7f9468', peak: 8, rough: 0.4 },
        fringe: {
            shrubs: [
                { shape: 'bush', colour: 0x3f5f34, size: 0.55 },
                { shape: 'bush', colour: 0x4f7038, size: 0.48 },
                { shape: 'tussock', colour: 0xa9a566, size: 0.4 }
            ],
            trees: 0.14, conifer: 0.6, leaf: [0x35573a, 0x4d7444], density: 0.7
        },
        creek: { w: 1.4, mud: 0x5d5238, stone: 0x86837a, reeds: 0x98955c }
    });
    // Östergötland: mixed country round Linköping, pine and spruce on the
    // rock and broadleaf on the plain.
    G3.THEMES.ostgota = from('nordic', {
        fullCrown: true,
        sky: [0x5f9bd6, 0xdfeaf0], fog: 0xdfeaf0,
        grass: ['#76a24a', '#6a9540'], rough: '#5a7546',
        leaf: [0x365f30, 0x477338, 0x5c8743],
        floor: '#567a3c', side: '#7d7050',
        ridge: { colour: '#466a42', cap: '#7f9668', peak: 8, rough: 0.4 },
        water: 0x33606f,
        fringe: {
            shrubs: [
                { shape: 'bush', colour: 0x47682f, size: 0.55 },
                { shape: 'tussock', colour: 0xb7a566, size: 0.45 },
                { shape: 'tussock', colour: 0xc7b679, size: 0.4 }
            ],
            trees: 0.16, conifer: 0.45, leaf: [0x365f30, 0x477338], density: 0.7
        },
        woods: { density: 0.45, conifer: 0.5, h: [3, 5], reach: 54, leaf: [0x2f5630, 0x3f6b35, 0x54803f] }
    });
    // Södermanland: Åda's valley between hills of pine and spruce on bare rock.
    G3.THEMES.sormland = from('ostgota', {
        sand: '#d3bf9b',
        woods: { density: 0.62, conifer: 0.82, pine: true, h: [3.2, 5.2], reach: 58, leaf: [0x2b4a2e, 0x375936, 0x46703a] }
    });
    // Vidbynäs: Södermanland again, in long grass that stands pale all summer.
    G3.THEMES.vidbynas = from('sormland', {
        sand: '#d8bd92', rough: '#6b7a48',
        fringe: {
            shrubs: [
                { shape: 'bush', colour: 0x47682f, size: 0.5 },
                { shape: 'tussock', colour: 0xc4b27a, size: 0.55 },
                { shape: 'tussock', colour: 0xd2c48e, size: 0.48 },
                { shape: 'tussock', colour: 0xb5a868, size: 0.42 }
            ],
            trees: 0.12, conifer: 0.6, leaf: [0x365f30, 0x477338], density: 0.8
        }
    });
    // Mariestad: park and mixed wood on the shore of Vänern, the big grey-blue lake.
    G3.THEMES.vanern = from('ostgota', {
        sand: '#d9ccbd', sea: 0x3a6274, water: 0x2a3f45,
        woods: { density: 0.6, conifer: 0.72, pine: true, h: [3.2, 5.2], reach: 58, leaf: [0x2b4a2e, 0x3a5a35, 0x54803f] }
    });
    // The coast of Norrland, at Umeå: pine, spruce and birch, a cooler light.
    G3.THEMES.norrland = from('ostgota', {
        sky: [0x5a94cf, 0xe0ebf0], fog: 0xe0ebf0,
        grass: ['#6f9c4b', '#638f42'], rough: '#50693f',
        leaf: [0x2f5230, 0x3f6637, 0x587c44],
        floor: '#4e6b3c', water: 0x23424f,
        woods: { density: 0.66, conifer: 0.86, pine: true, h: [3, 4.8], reach: 58, leaf: [0x294a2f, 0x345535, 0x456c3b] }
    });
    // Vesterby: open land in long grass gone golden, and brown sand.
    G3.THEMES.vesterby = from('ostgota', {
        sand: '#ad8a72', rough: '#667347',
        fringe: {
            shrubs: [
                { shape: 'bush', colour: 0x47682f, size: 0.5 },
                { shape: 'tussock', colour: 0xc2a865, size: 0.55 },
                { shape: 'tussock', colour: 0xcfb878, size: 0.46 },
                { shape: 'tussock', colour: 0xb09a58, size: 0.42 }
            ],
            trees: 0.08, conifer: 0.2, leaf: [0x365f30, 0x477338], density: 0.8
        }
    });
    // Landeryd Masters: crushed white marble in every bunker.
    G3.THEMES.landeryd = from('ostgota', { sand: '#ece8dc', rakedSand: true });
    // The other clubs' sand, off the aerials with Landeryd's marble as white
    // (REAL-COURSES.md → "Sand"). `kin` is whose flowers and scrub they grow.
    [
        ['vreta', 'ostgota', '#ece7dc'],
        ['omberg', 'ostgota', '#e9e1d0'],
        ['vardsberg', 'ostgota', '#d2b89c'],
        ['linkoping', 'ostgota', '#c3a285'],
        ['atvidaberg', 'ostgota', '#c0a07f'],
        ['landeryd-classic', 'ostgota', '#dccdb5'],
        ['loftahammar', 'sormland', '#d6c4ab'],
        ['drottningholm', 'ostgota', '#dcc8b4'],
        ['knistad', 'ostgota', '#dccfbe'],
        ['umea', 'norrland', '#c08c68'],
        ['appelgarden', 'skane', '#c9c2ac'],
        ['bastad', 'skane', '#c8beae']
    ].forEach(function (t) { G3.THEMES[t[0]] = from(t[1], { sand: t[2], kin: t[1], rakedSand: true }); });
    // The clay under both shows in their ponds: brown on every aerial, not blue.
    G3.THEMES.drottningholm.water = 0x55564a;
    G3.THEMES.knistad.water = 0x4a4438;
    // Sönnertorp: open farmland on the Bjäre peninsula, birch and thorn along
    // the stone walls, purple heather in the rough.
    G3.THEMES.bjare = from('nordic', {
        fullCrown: true,
        air: 1.5,
        sky: [0x6797c6, 0xe6e9e4], fog: 0xe6e9e4,
        grass: ['#82a552', '#759847'], rough: '#687a4a',
        leaf: [0x4f7038, 0x648344, 0x7b9450],
        floor: '#7c8648', side: '#8a7a55',
        ridge: { colour: '#6d7f4a', cap: '#a09c68', peak: 7, rough: 0.4 },
        fringe: {
            shrubs: [
                { shape: 'bush', colour: 0x6a4d68, size: 0.4, bloom: 0xb07aa6 },
                { shape: 'bush', colour: 0x566b3a, size: 0.5 },
                { shape: 'tussock', colour: 0xc2b272, size: 0.46 }
            ],
            trees: 0.06, conifer: 0.1, leaf: [0x4f7038, 0x648344], density: 0.75
        },
        woods: { density: 0.14, conifer: 0.12, h: [2.2, 3.8], reach: 54, leaf: [0x4f7038, 0x648344, 0x7b9450] }
    });

    /* Clockwork Court after dark, for its last hole (Midnight, v1.475.0; the
       owner: "could be improved visuals"): the same court under stars, its
       lamps and brass lit. */
    G3.THEMES.midnight = from('clockwork', {
        sky: [0x080c20, 0x2c3566], fog: 0x2a3260,
        sun: 0x8fa6e0, sunPos: [-7, 13, 5], ambient: 0x5c6ca6, ambientI: 0.6,
        grass: ['#2f7a52', '#2a6e4b'],
        stars: 1, cloudLum: 0.2, floor: '#1c2320',
        ridge: { colour: '#060812', cap: '#232b4a', peak: 24, rough: 0.6, air: 1.5 }
    });

    G3.themeFor = function (name) {
        return G3.THEMES[name] || G3.THEMES.seaside;
    };

})(window.G3);
