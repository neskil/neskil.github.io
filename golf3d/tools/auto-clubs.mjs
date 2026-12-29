// The clubs the course pipeline knows (tools/auto-course.mjs), one recipe
// each. A recipe is only what the data cannot say for itself: which OSM
// hole lines are the course (a club with two eighteens maps both), how to
// split them into the game's courses, and the words for the picker.
// PLAN.md §0b → "Keep adding clubs" is the queue; REAL-COURSES.md → "8. The
// course pipeline" is how to add a recipe.
//
//   id       the club's id in G3.REAL_CLUBS, and the file js/club-<id>.js
//   bbox     [west, south, east, north] in WGS 84 degrees, for the OSM
//            download: the course with a little country round it
//   holes    the `golf=hole` way ids, in playing order (1 to 18)
//   trace    instead of holes (or beside them, for what OSM lacks), for a club OSM has not mapped hole by hole:
//            tools/traces/<trace>.json (REAL-COURSES.md §8 → "A club OSM
//            has not mapped"), whose holes are in playing order
//   short    the name a hole is called by ("Båstad 7")
//   courses  the game's courses: id, name, which holes (1-based), blurb
//   tile     optional: a laser scan to prefer (its `o`, e.g. '25a011');
//            otherwise the newest scan of each tile
//   exag     relief multiplier, as Tyresö's 2 and Sveg's 2.5
//   theme    its look in js/themes.js; what grows there is courses.js → CLUB_TREES
//   par      { hole: par } where OSM and the card differ
//   photo    what the aerial photo settled (metres east, metres north; shift.all for the holes not named):
//            shift { hole: [e, n] } its green, bunkers and fairway,
//            water [e, n] every pond and stream, tee { hole: [e, n] } its tee, teeYaw { hole: bearing } a tee mapped as an L, teeBox { hole: [half width, half length] } a round one, skip [OSM way or relation ids] not there
//   sea                   open sea on more than one side, past the coasts (or a great lake's `lake` and `level`) in tools/traces/<club>-land.json
//   openWest, openSouth   a lake that runs off the ground on that side, out to the horizon
//   quality  1 unless it has earned more (REAL-COURSES.md §7)
//   south    true for a club in Götaland: more broadleaf than pine
//   flag     the club's colours for flag.js: cloth, ink, accent and a motif
export const CLUBS = {
    bastad: {
        scenery: true,
        name: 'Båstads GK',
        short: 'Båstad',
        place: 'Gamla banan, Boarp',
        region: 'Skåne',
        flag: { cloth: '#2d6a4f', ink: '#f6f1e1', accent: '#e9c46a', motif: 'pennant' },
        theme: 'bastad',
        horizon: true,
        quality: 2,
        south: true,
        exag: 1.5,
        bbox: [12.74, 56.39, 12.84, 56.44],
        // Gamla banan (par 72): OSM's description of the club names it and
        // Nya banan (par 71), and these are the eighteen that add to 72.
        holes: [1155069172, 1155071842, 1568932524, 1568932525, 1568932526, 1568932527,
            1568932528, 1568932529, 1568932530, 1568932531, 1568932532, 1568932533,
            1568932534, 1568932535, 1568932536, 1568932537, 1568932538, 1568932539],
        // Off the 2026-04-23 flight: each hole's shift is what its own sand
        // says, and the tees are the card's yellow ones. OSM has the second's
        // fairway as a tee; that and two bunkers are traced (trace-kit/bastad).
        trace: 'bastad',
        photo: {
            level: true, cutBanks: true,
            noTree: [[363599.8, 6255907.6, 12]],     // the mill
            shift: { 1: [2.1, -2.8], 2: [0.8, -1], 3: [1.2, -1.5], 4: [0.1, -0.7], 5: [0.6, -1.3], 6: [1.8, -1.3],
                7: [0.2, 0.8], 8: [1.4, -1.1], 9: [1.9, -3.3], 10: [1, -0.8], 11: [1.5, -2.1], 12: [2.4, -3.1],
                13: [0, 1.8], 14: [1.8, -1.9], 15: [1.6, -2.9], 16: [1.6, -2.8], 17: [-0.8, 0], 18: [1, -3.5] },
            tee: { 1: [-37, -26], 2: [55, 69], 4: [0, 2], 7: [24, -20], 8: [5, -4], 10: [-6, -5], 11: [-4, -14], 12: [-15, -10], 18: [1, -51] },
            lane: { 18: 90 },
            skip: [1155071834, 1569523769]      // that tee, and a bunker by 12 that is grass now
        },
        courses: [
            { id: 'bastad', name: 'Båstad Gamla Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of Gamla banan at Båstads GK: the old course at Boarp, from the windmill over the road and back along the ridge.' },
            { id: 'bastad-back', name: 'Båstad Gamla Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of Gamla banan at Båstads GK: long rows between the trees, and a par 5 out of the wood to finish by the windmill.' }
        ]
    },
    falsterbo: {
        ditch: 0.5,
        name: 'Falsterbo GK',
        short: 'Falsterbo',
        place: 'Falsterbonäset',
        region: 'Skåne',
        flag: { cloth: '#c8102e', ink: '#ffffff', accent: '#ffffff', motif: 'waves' },
        theme: 'falsterbo',
        horizon: true,
        quality: 2,
        south: true,
        exag: 2,
        bbox: [12.79, 55.37, 12.86, 55.41],
        // Every bunker lies 1.1 m west and 1.3 m south of where OSM has it on the
        // 2026-04-22 photo, hole after hole. All the fairways are traced off that
        // photo (tools/trace-kit/falsterbo): OSM has them on half the holes only.
        // The ninth's line starts on a mound beside its tee, the twelfth's
        // on a tee 60 m behind the card's longest.
        trace: 'falsterbo',
        sea: true,          // on both sides: the coasts are in traces/falsterbo-land.json
        scenery: true,
        photo: { shift: { all: [-1.1, -1.3] }, tee: { 9: [7, 15], 12: [-26, -47] }, level: true, brim: 0.5, cutBanks: true,
            skip: [1563665063, 1563665078, 1563665112, 1563669378, 1563669402] },   // OSM's own fairways
        // The 18 inside Falsterbo golfklubb's outline (par 71); Flommens GK
        // shares the box and is a recipe of its own when it comes.
        holes: [908095390, 908095391, 900016498, 908095392, 908095393, 908095394, 908095395,
            908095396, 908095397, 908095398, 908095399, 908095400, 908095401, 908095402,
            908095403, 900016497, 908095404, 908095405],
        courses: [
            { id: 'falsterbo', name: 'Falsterbo Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of the links at Falsterbo GK, on the tip of the peninsula: out along the reed marsh and back to the clubhouse by the sea.' },
            { id: 'falsterbo-back', name: 'Falsterbo Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 at Falsterbo GK: round the marsh, past the old lighthouse and home along the dunes.' }
        ]
    },
    halmstad: {
        name: 'Halmstad GK',
        short: 'Halmstad',
        place: 'Norra banan, Tylösand',
        region: 'Halland',
        flag: { cloth: '#0b3d2e', ink: '#f2e6c9', accent: '#d9a441', motif: 'stripes' },
        theme: 'tylosand',
        south: true,
        exag: 1.5,
        bbox: [12.69, 56.62, 12.78, 56.67],
        // Norra banan (par 72), the yellow-tee lines; Södra banan shares
        // the box and is a recipe of its own when it comes.
        holes: [1009313062, 1009326151, 1009339866, 1009339244, 1009362465, 1009362469,
            1009362474, 1009368202, 1009370584, 1009380666, 1009678381, 1009690726,
            1009719288, 1009719293, 1009722865, 1009727611, 1009728686, 1009731630],
        courses: [
            { id: 'halmstad', name: 'Halmstad Norra Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of Norra banan at Halmstad GK, Tylösand, through the pines. Built by the course pipeline from the club\'s holes on OpenStreetMap and Lantmäteriet\'s laser scan of the ground.' },
            { id: 'halmstad-back', name: 'Halmstad Norra Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of Norra banan at Halmstad GK, on the same scanned ground as the front nine. Built by the course pipeline; nothing moved by hand yet.' }
        ]
    },
    appelgarden: {
        sandMax: 0.7,       // the crescent between 18's green and its moat; the real ground goes back under it after
        greenLo: 1.45,      // units: greens traced to their real edge may be this narrow (auto-course.mjs)
        ditch: 0.5,
        name: 'Äppelgårdens GK',
        short: 'Äppelgården',
        place: 'Hemmeslöv, Båstad',
        region: 'Skåne',
        flag: { cloth: '#b5212e', ink: '#ffffff', accent: '#7cb342', motif: 'pennant' },
        theme: 'appelgarden',
        south: true,
        quality: 2,
        exag: 1.5,               // Båstad's, on the same ridge
        // OSM has the outline and three ponds but no holes, and the course is
        // a disc golf park since 2025: everything is read off the 2020 photo
        // (tools/trace-kit/appelgarden), so there is nothing to shift.
        bbox: [12.905, 56.417, 12.937, 56.433],
        trace: 'appelgarden',
        scenery: true,
        horizon: true,           // Hallandsåsen and the bay (bake-horizon.py)
        photo: { shift: {}, tee: {}, level: true, cutBanks: true, skip: [1070276613, 1070276614, 1070276615] },   // the ponds, traced again
        courses: [
            { id: 'appelgarden', name: 'Äppelgården Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of Äppelgårdens GK, the pay-and-play course by Båstad as it was in 2020, before it became a disc golf park: up and down the avenues, then out along the wood.' },
            { id: 'appelgarden-back', name: 'Äppelgården Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of Äppelgårdens GK, as it was in 2020: round the ponds, over the burn, and home to the island green by the clubhouse.' }
        ]
    },
    sonnertorp: {
        greenLo: 1.45,      // units: greens traced to their real edge may be this narrow (auto-course.mjs)
        ditch: 0.5,
        scenery: true,
        name: 'Sönnertorps GK',
        short: 'Sönnertorp',
        place: 'Karpa, Båstad',
        region: 'Skåne',
        flag: { cloth: '#1f4e3d', ink: '#ffffff', accent: '#d4a017', motif: 'pennant' },
        theme: 'bjare',
        horizon: true,
        quality: 2,
        south: true,
        exag: 1.5,               // Båstad's, on the same peninsula
        // Twelve holes, not in OSM at all: read off the 2026 aerial photo
        // (tools/trace-kit/sonnertorp).
        // The skipped bunkers guard a green of the course next door.
        photo: { level: true, cutBanks: true, skip: [1570148036, 1570148037, 1570148038], teeBox: { 1: [0.62, 0.7], 6: [0.6, 0.6] } },
        bbox: [12.758, 56.421, 12.780, 56.432],
        trace: 'sonnertorp',
        courses: [
            { id: 'sonnertorp', name: 'Sönnertorp 1–6', holes: [1, 6],
              blurb: 'Holes 1–6 of Sönnertorps GK, Tommy Nordström\'s twelve-hole course on the Bjäre peninsula: out from the clubhouse between the old stone walls and down the long par 5 at 3. Every hole is traced from the 2026 aerial photo, on laser-scanned ground.' },
            { id: 'sonnertorp-back', name: 'Sönnertorp 7–12', holes: [7, 12],
              blurb: 'Holes 7–12 of Sönnertorps GK: the arc round the ditch at 7, the 457 m par 5 from the top corner, and the two ponds on the way home. Every hole is traced from the 2026 aerial photo, on laser-scanned ground.' }
        ]
    },
    landeryd: {
        ditch: 0.5,
        scenery: true, stoneTees: [8, 11],      // walled with fieldstone and a step up; a pick, not a survey
        crops: { 463268968: 'wheat', 229353115: 'oats', 229353118: 'wheat' },
        name: 'Landeryds GK',
        short: 'Landeryd',
        part: 'Masters',
        place: 'Linköping',
        region: 'Östergötland',
        flag: { cloth: '#1d3f72', ink: '#ffffff', accent: '#e0b23c', motif: 'pennant' },
        theme: 'landeryd',
        horizon: true,
        quality: 2,
        south: true,
        exag: 1.5,
        bbox: [15.698, 58.350, 15.735, 58.371],
        // Masters (Norra until renamed, par 72): the only one of the club's
        // courses OSM maps hole by hole. It has a line from each tee; these
        // are the ones nearest the card's yellow lengths. Classic (Södra)
        // next door has greens and fairways in OSM but no holes.
        holes: [1549170723, 1549170722, 1546780703, 1546780713, 1546781917, 1547245264,
            1547245272, 1547245282, 1547245292, 1547245304, 1547245307, 1547245318,
            1549162986, 1549162996, 1549163004, 1549163014, 463268896, 463268887],
        // Off the 2025-06-22 flight. The bunkers are white marble and every
        // one was found, so each hole's shift is what its own sand says.
        photo: {
            shift: { 1: [-1.2, 0], 2: [-0.7, -1.1], 3: [-1.3, -1.4], 4: [-0.7, -1], 5: [-0.8, -3.1], 6: [0.5, -1.7],
                7: [-0.7, -1.9], 8: [-1.8, -2.8], 9: [-2.9, 0.4], 10: [-1, -1], 11: [-1, -1], 12: [-1.4, -2.6],
                13: [-1.3, -2.3], 14: [-4.7, 0.3], 15: [-5.4, 0.7], 16: [-4.3, -0.6], 17: [-5.5, 2.3], 18: [-6.1, 0.3] },
            tee: { 2: [-6, 0], 7: [8, -1], 15: [-22, -9] },
            trees: [[541634, 6469186]],       // 18: the second of the pair by the pond (the owner)
            skip: [1547245312],     // a third bunker on 11
            level: true, cutBanks: true
        },
        courses: [
            { id: 'landeryd', name: 'Landeryd Masters Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of Masters at Landeryds GK outside Linköping: parkland first, then open heath along the Kinda canal.' },
            { id: 'landeryd-back', name: 'Landeryd Masters Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of Masters at Landeryds GK: back off the heath and home through forest and rock.' }
        ]
    },
    'landeryd-classic': {
        sandLo: 0.18,       // units: its clover-leaf bunkers have waists this narrow
        ditch: 0.5,
        scenery: true, stoneTees: [17],         // in the owner's photo
        crops: { 940580238: 'stubble', 940580239: 'stubble', 940580240: 'stubble' },
        name: 'Landeryds GK Classic',
        of: 'landeryd',
        part: 'Classic',
        short: 'Landeryd Classic',
        place: 'Classic, Linköping',
        region: 'Östergötland',
        flag: { cloth: '#1d3f72', ink: '#ffffff', accent: '#7fb069', motif: 'pennant' },
        theme: 'landeryd-classic',
        horizon: true,
        quality: 2,
        south: true,
        exag: 1.5,
        bbox: [15.705, 58.344, 15.733, 58.362],
        // Classic (Södra until renamed, par 70), next door to Masters. OSM
        // has its ponds only; the rest is read off the 2025 photo
        // (tools/trace-kit/landeryd-classic), so there is nothing to shift.
        trace: 'landeryd-classic',
        photo: { shift: {}, tee: {}, level: true, cutBanks: true, skip: [463268847, 463268852, 1547245312] },   // two ponds the 2025 photo shows as grass, and a bunker on Masters
        courses: [
            { id: 'landeryd-classic', name: 'Landeryd Classic Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of Classic at Landeryds GK outside Linköping: clover-leaf bunkers, and a par 5 seventh to a green on an island.' },
            { id: 'landeryd-classic-back', name: 'Landeryd Classic Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of Classic at Landeryds GK: between the ponds, over the burn at the fourteenth and home under the wood.' }
        ]
    },
    vesterby: {
        ditch: 0.5,
        scenery: true,
        crops: { 941069941: 'stubble' },
        name: 'Landeryds GK Vesterby',
        of: 'landeryd',
        part: 'Vesterby',
        short: 'Vesterby',
        place: 'Vesterby Links, south of Linköping',
        region: 'Östergötland',
        flag: { cloth: '#1d3f72', ink: '#ffffff', accent: '#9fc3e6', motif: 'waves' },
        theme: 'vesterby',
        horizon: true,
        quality: 2,
        south: true,
        exag: 2,
        bbox: [15.650, 58.228, 15.697, 58.249],
        // Vesterby Links (par 71), Landeryds GK's third course.
        holes: [1595282107, 1595283246, 1595283743, 1595284530, 1595285297, 1595286505, 1595287112, 1595287436,
            1595288090, 1595324289, 1595333374, 1595336733, 1595337989, 1595338775, 1595339137, 1595339935,
            1595289709, 1595313579],
        // Off the 2025-06-22 flight: OSM sits two to three metres north of
        // the ground all over, five by the fourteenth.
        photo: {
            shift: { all: [0, -2.5], 1: [-0.7, -3.3], 2: [0.6, -2.3], 5: [0, -1.7], 11: [-1.9, -1.8], 12: [-1.6, -2.6],
                14: [-1.4, -5], 15: [0, -3.5], 17: [-0.9, -2.9] },
            tee: { 8: [28, 8], 10: [42, -85], 17: [20, 5] }, skip: [], level: true, cutBanks: true
        },
        courses: [
            { id: 'vesterby', name: 'Landeryd Vesterby Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of Vesterby Links, Landeryds GK\'s inland links south of Linköping: open ground, water and demanding greens.' },
            { id: 'vesterby-back', name: 'Landeryd Vesterby Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of Vesterby Links, out over the open ground to the lake and back.' }
        ]
    },
    linkoping: {
        ditch: 0.5,
        name: 'Linköpings GK',
        short: 'Linköping',
        place: 'Universitetsvägen, Linköping',
        region: 'Östergötland',
        flag: { cloth: '#0d4ea6', ink: '#ffffff', accent: '#f2c230', motif: 'stripes' },
        theme: 'linkoping',
        horizon: true,
        scenery: true, town: true,
        quality: 2,
        south: true,
        exag: 2,
        bbox: [15.549, 58.391, 15.578, 58.408],
        // The eighteen (par 72), a line to a hole, from the back of the yellow tees.
        holes: [351907434, 351907644, 351907938, 351908188, 351908224, 351908408, 351908442, 351908494,
            351908584, 351908710, 351908781, 351908850, 351908869, 351909067, 351909894, 351909912,
            351909986, 351910128],
        // The 2025-06-21 flight has the sand where OSM has it, to half a metre.
        photo: { shift: {}, tee: { 11: [-5, -63] }, skip: [95007200], level: true, cutBanks: true },      // a "fairway" that is the dry practice field
        courses: [
            { id: 'linkoping', name: 'Linköping Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of Linköpings GK, the old park course from 1949 on the west edge of the city.' },
            { id: 'linkoping-back', name: 'Linköping Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of Linköpings GK, with the club\'s hardest hole at 14, 517 m past the old trees.' }
        ]
    },
    vreta: {
        ditch: 0.5,
        scenery: true,
        crops: { 545786295: 'wheat', 545786293: 'stubble', 545786296: 'stubble', 545786298: 'stubble', 545786300: 'oats', 545735126: 'stubble', 545735128: 'stubble' },
        name: 'Vreta Kloster GK',
        short: 'Vreta Kloster',
        place: 'Ljungsbro, Linköping',
        region: 'Östergötland',
        flag: { cloth: '#5b1f2e', ink: '#f6efe0', accent: '#d9a441', motif: 'pennant' },
        theme: 'vreta',
        horizon: true,
        quality: 2,
        south: true,
        exag: 2,
        bbox: [15.497, 58.515, 15.533, 58.543],
        // The eighteen (par 72); the pay and play nine and the short course share the box.
        holes: [1370145241, 1370145242, 1370145243, 1370145244, 1370145245, 1370145246, 1370145247, 1370145248,
            1370145249, 1370145250, 1370145251, 1370145252, 1370145253, 1370145254, 1370145255, 1370145256,
            1370145257, 1370145258],
        // Off the 2025-06-21 flight: every bunker found lies two metres south of
        // where OSM has it, to within half a metre.
        // Three bunkers have been grassed over, and the fairways, which OSM has
        // none of, are traced (tools/trace-kit/vreta).
        trace: 'vreta',
        par: { 15: 5 },             // the card's; OSM has the 469 m fifteenth as a four
        photo: {
            level: true, cutBanks: true,
            shift: { all: [0, -1.9] }, tee: { 2: [-7, 8], 5: [-8, -8], 10: [-6, 0] },
            skip: [264470783, 264470768, 264470756, 1370147037]
        },
        courses: [
            { id: 'vreta', name: 'Vreta Kloster Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of Vreta Kloster GK at Ljungsbro, north of Linköping, opened in 1990.' },
            { id: 'vreta-back', name: 'Vreta Kloster Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of Vreta Kloster GK, among the fields and woods below the old convent.' }
        ]
    },
    vardsberg: {
        ditch: 0.5,
        scenery: true,
        crops: { 463110112: 'wheat', 500524909: 'oats', 500524900: 'wheat', 523476379: 'beet', 510876174: 'oats', 510876149: 'wheat', 499611661: 'wheat' },
        name: 'Vårdsbergs GK',
        short: 'Vårdsberg',
        place: 'Vårdsberg, Linköping',
        region: 'Östergötland',
        flag: { cloth: '#2f6b3a', ink: '#ffffff', accent: '#e8c84a', motif: 'pennant' },
        theme: 'vardsberg',
        horizon: true,
        quality: 2,
        south: true,
        exag: 2,
        bbox: [15.735, 58.404, 15.762, 58.417],
        // Nine holes (par 34) on the plain east of Linköping. OSM has it all
        // but whole hole lines (tools/trace-kit/vardsberg).
        trace: 'vardsberg',
        photo: { shift: {}, tee: {}, skip: [463110092, 463110108], level: true, cutBanks: true },      // two bunkers that are grass now
        courses: [
            { id: 'vardsberg', name: 'Vårdsberg', holes: [1, 9],
              blurb: 'All nine at Vårdsbergs GK on the plain east of Linköping: short, level, doglegs round the tree rows and a pond at the fourth.' }
        ]
    },
    omberg: {
        ditch: 0.5,
        name: 'Omberg Golf Resort',
        short: 'Omberg',
        place: 'By Vättern, Ödeshög',
        region: 'Östergötland',
        flag: { cloth: '#123a56', ink: '#ffffff', accent: '#d8b45a', motif: 'waves' },
        theme: 'omberg',
        horizon: true,
        quality: 2,
        south: true,
        openWest: true,                 // Vättern: no border on that side, open water to the horizon
        scenery: true,
        // What stands on each field, by OSM way (bake-scenery.mjs → CROPS).
        crops: {
            1431573547: 'wheat',        // along the third, behind the out-of-bounds fence
            697125590: 'beet', 697125592: 'oats',           // right of 2 and 12 (in two, SPLITS), behind 12
            697125591: 'wheat',         // left of 14
            697114479: 'stubble', 1431573548: 'oats', 1431573549: 'beet', 697125593: 'wheat', 697125599: 'oats'
        },
        tileRoofs: true,
        // OSM's, north and north-east of the ground: [lat, lon, hub m, rotor m]
        turbines: [[58.2656358, 14.6256067, 65, 52], [58.2653919, 14.6314824, 65, 52], [58.265204, 14.636955, 65, 52]],
        exag: 1.5,
        bbox: [14.608, 58.249, 14.635, 58.267],
        // OSM has no hole lines and little of the back nine's grass or sand
        // (tools/trace-kit/omberg). Nor is Vättern a closed way in the box:
        // its shore is traced too.
        trace: 'omberg',
        photo: { shift: {}, tee: {}, skip: [], level: true, cutBanks: true, noTree: [[477797, 6457708, 5]] },     // a roof
        courses: [
            { id: 'omberg', name: 'Omberg Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of Omberg Golf Resort south of Omberg by Ödeshög: down from the clubhouse, round the ponds and out towards Vättern.' },
            { id: 'omberg-back', name: 'Omberg Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of Omberg Golf Resort: the par 5 fourteenth runs down to a green on the cliffs over Vättern.' }
        ]
    },
    ada: {
        scenery: true,
        osmShift: [-1.5, 0],
        horizon: true,
        trace: 'ada',
        ditch: 0.5,         // all of them dug, two to six metres wide
        crops: { 1190031156: 'wheat', 1190024660: 'oats' },     // over the road by 16 to 18, and west of it
        name: 'Åda Golf & Country Club',
        short: 'Åda',
        place: 'Trosa',
        region: 'Södermanland',
        flag: { cloth: '#1f4d3a', ink: '#ffffff', accent: '#d9b44a', motif: 'pennant' },
        theme: 'sormland',
        quality: 2,
        south: true,
        exag: 1.5,
        bbox: [17.526, 58.924, 17.579, 58.941],
        // The eighteen (par 72), a line to a hole.
        holes: [1329697208, 1329737856, 1329762512, 1329766124, 1329767685, 1329769660, 1329772221, 1329773644,
            1329774970, 1329775795, 1329886925, 1329890725, 1329896174, 1329911967, 1329911973, 1329917571,
            1329924283, 1329938438],
        // Off the 2025-05-31 flight: OSM sits two metres east of the ground, and
        // its lines start at the longest tee. The tees are the card's 57s.
        photo: {
            shift: { 1: [-1.9, 0.1], 2: [-1, 2.8], 3: [-2.6, -0.4], 4: [-2, 1.6], 5: [-1.2, 4], 6: [2.4, 6.5],
                7: [-0.6, 2.6], 8: [-1.2, 2.6], 9: [-2, 5.5], 10: [-1.6, 1.1], 11: [-0.8, 2.3], 12: [-1.1, 2.5],
                13: [-4, 1.5], 14: [-2.4, -0.8], 15: [-1, 1], 16: [-2.3, -0.2], 17: [-2.6, 0], 18: [-2.5, -0.4] },
            tee: { 2: [19, -18], 3: [5, 5], 4: [19, 0], 5: [-30, 32], 6: [21, -20], 7: [-35, 2], 8: [-9, -11], 9: [-22, 4],
                10: [-3, 9], 12: [-12, 1], 13: [22, -8], 14: [14, -4], 15: [-20, 4], 16: [-6, -19], 17: [30, 17], 18: [6, 4] },
            // Two trenches OSM has as ponds, and the streams between them (traces/ada.json).
            skip: [1329886911, 1329886912, 1329886914, 1329886915, 1329886916], level: true, cutBanks: true
        },
        courses: [
            { id: 'ada', name: 'Åda Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of Åda Golf & Country Club outside Trosa: down the valley from the clubhouse, round the pond at the far end and back through the pines.' },
            { id: 'ada-back', name: 'Åda Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of Åda Golf & Country Club outside Trosa: up through the old deer park, past the ponds and out of the wood to the long bend home.' }
        ]
    },
    umea: {
        ditch: 0.5,
        scenery: true,
        horizon: true,
        name: 'Umeå GK',
        short: 'Umeå',
        place: 'Lövön, Holmsund',
        region: 'Västerbotten',
        flag: { cloth: '#1c4f8c', ink: '#ffffff', accent: '#f0c93a', motif: 'pennant' },
        theme: 'umea',
        quality: 2,
        exag: 2,
        bbox: [20.386, 63.704, 20.429, 63.726],
        // Two of the club's three nines: Blå (1 to 9, par 35) and Gul (10 to
        // 18, par 36). OSM's Röd does not match the card's second and eighth.
        holes: [1578757909, 1578757910, 1578757911, 1578757912, 1578757913, 1578757914, 1578757915, 1578757916,
            1578757917, 1578757918, 1578757919, 1578757920, 1578757921, 1578757922, 1578757923, 1578757924,
            1578757925, 1578757926],
        par: { 1: 3, 2: 4, 3: 4, 4: 4, 5: 5, 6: 3, 7: 5, 8: 4, 9: 3, 10: 5, 11: 4, 12: 3, 13: 4, 14: 5, 15: 3, 16: 4, 17: 5, 18: 3 },
        trace: 'umea',              // one bunker OSM has not got
        // Off the 2024-08-27 flight: OSM sits three to four metres east of the
        // ground everywhere, water too. The tees are the card's yellow ones.
        photo: {
            shift: { all: [-3.2, -1.1], 1: [-4, -1], 4: [-2.6, -1.8], 5: [-4, -1], 12: [-1, -1.5], 14: [-3.8, -0.9], 15: [-2.8, -1.5],
                16: [-4.3, 0], 17: [-4, -0.6], 18: [-3.6, 0] },
            water: [-3.2, -1.1],
            tee: { 1: [-2, 9], 2: [67, 5], 3: [-9, -36], 4: [-4, -4], 5: [-6, -14], 6: [-8, 2], 7: [22, 13], 8: [-7, -3], 9: [15, -20],
                10: [9, 0], 11: [9, -5], 12: [-2, 10], 13: [-7, 25], 14: [-2, 2], 15: [17, 20], 17: [-2, 6], 18: [4, 7] },
            skip: [], level: true, cutBanks: true
        },
        courses: [
            { id: 'umea', name: 'Umeå Blå', holes: [1, 9],
              blurb: 'Blå, the blue nine at Umeå GK on Lövön by Holmsund: ponds, narrow lanes through the pines, and a green on the water at the second.' },
            { id: 'umea-back', name: 'Umeå Gul', holes: [10, 18],
              blurb: 'Gul, the yellow nine at Umeå GK on Lövön by Holmsund: out past the long water, then home through the forest by three par 5s.' }
        ]
    },
    loftahammar: {
        greenLo: 1.45,      // units: greens traced to their real edge may be this narrow (auto-course.mjs)
        ditch: 0.6,         // at 0.5 the face of 7's narrow bunker beside one is too steep for sand
        scenery: true,
        horizon: true,
        name: 'Loftahammars GK',
        short: 'Loftahammar',
        place: 'Loftahammar, Västervik',
        region: 'Småland',
        flag: { cloth: '#1b4f72', ink: '#ffffff', accent: '#e4c25a', motif: 'waves' },
        theme: 'loftahammar',
        quality: 2,
        south: true,
        exag: 1.5,
        bbox: [16.672, 57.903, 16.709, 57.919],
        // Nine holes (par 36). OSM has the outline of the property only; the
        // rest is read off the 2025-06-03 photo (tools/trace-kit/loftahammar).
        trace: 'loftahammar',
        photo: { shift: {}, tee: {}, skip: [], level: true, cutBanks: true },
        courses: [
            { id: 'loftahammar', name: 'Loftahammar', holes: [1, 9],
              blurb: 'All nine at Loftahammars GK in the archipelago north of Västervik: up from the clubhouse, over the road and through narrow lanes between bare rock and pine.' }
        ]
    },
    atvidaberg: {
        greenLo: 1.45,      // units: greens traced to their real edge may be this narrow (auto-course.mjs)
        ditch: 0.5,
        scenery: true,
        horizon: true,
        name: 'Villa Baro Åtvidaberg',
        short: 'Åtvidaberg',
        place: 'By Bysjön, Åtvidaberg',
        region: 'Östergötland',
        flag: { cloth: '#7a1f2b', ink: '#ffffff', accent: '#e8c84a', motif: 'pennant' },
        theme: 'atvidaberg',
        quality: 2,
        south: true,
        exag: 1.5,
        bbox: [15.956, 58.189, 15.988, 58.207],
        osmShift: [-4, -1],             // OSM's roofs lie that far east of the photo's
        openSouth: true,                // Bysjön: open water past the ground's south edge
        // The eighteen (par 71). OSM has the outline and the pond at the
        // fourth; the rest, and the shore of Bysjön, is read off the
        // 2025-07-01 photo (tools/trace-kit/atvidaberg).
        trace: 'atvidaberg',
        photo: { shift: {}, tee: {}, skip: [15730068, 1481674233],     // OSM's Bysjön (the traced shore is closer) and the river's line through it
            level: true, cutBanks: true },
        courses: [
            { id: 'atvidaberg', name: 'Åtvidaberg Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of Villa Baro in Åtvidaberg: away from the old manor and round the park, past ponds and big oaks.' },
            { id: 'atvidaberg-back', name: 'Åtvidaberg Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of Villa Baro in Åtvidaberg: a ditch across the long twelfth, a par 3 over a bay of Bysjön, and home along the shore from a tee out in the lake.' }
        ]
    },
    vidbynas: {
        ditch: 0.5,
        scenery: true,
        horizon: true,
        name: 'Vidbynäs Golf',
        part: 'South Course',
        short: 'Vidbynäs South',
        place: 'South Course, Nykvarn',
        region: 'Stockholm',
        flag: { cloth: '#f3ead3', ink: '#4a2f23', accent: '#1f4d3a', motif: 'pennant' },
        theme: 'vidbynas',
        quality: 2,
        south: true,
        exag: 1.5,
        bbox: [17.4365, 59.1865, 17.4815, 59.2045],
        // South Course (par 72). OSM has the club's outline and nothing in it;
        // all of it is read off the 2025 photos (tools/trace-kit/vidbynas).
        // Off the photo: tilled ground by the motorway and the church, pasture elsewhere.
        crops: { 36237034: 'soil', 884228093: 'soil', 36236923: 'pasture', 36237136: 'pasture', 36237140: 'pasture', 36237363: 'pasture', 37372937: 'pasture', 1377021632: 'pasture', 1377021639: 'pasture' },
        trace: 'vidbynas',
        photo: { shift: {}, tee: {}, level: true, cutBanks: true, skip: [] },
        courses: [
            { id: 'vidbynas', name: 'Vidbynäs South Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of South Course at Vidbynäs in Nykvarn: deep, many-armed bunkers in tall pale grass, a dip into the forest at the fourth to the seventh, and home beside the pond.' },
            { id: 'vidbynas-back', name: 'Vidbynäs South Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of South Course at Vidbynäs in Nykvarn: out between two ponds, through a field of sand, and the long eighteenth over the brook to the clubhouse.' }
        ]
    },
    'vidbynas-north': {
        ditch: 0.5,
        scenery: true,
        horizon: true,
        name: 'Vidbynäs Golf',
        of: 'vidbynas',
        part: 'North Course',
        short: 'Vidbynäs North',
        place: 'North Course, Nykvarn',
        region: 'Stockholm',
        flag: { cloth: '#1f4d3a', ink: '#f3ead3', accent: '#d8a24a', motif: 'pennant' },
        theme: 'vidbynas',
        quality: 2,
        south: true,
        exag: 1.5,
        bbox: [17.438, 59.1962, 17.4845, 59.2092],
        // North Course (par 70), as South: tools/trace-kit/vidbynas-north.
        trace: 'vidbynas-north',
        photo: { shift: {}, tee: {}, level: true, cutBanks: true, skip: [] },
        courses: [
            { id: 'vidbynas-north', name: 'Vidbynäs North Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of North Course at Vidbynäs in Nykvarn: round a bunker with an island in it, then up into pine forest and bare rock, where the fairways bend between the trees.' },
            { id: 'vidbynas-north-back', name: 'Vidbynäs North Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of North Course at Vidbynäs in Nykvarn: a long drop off the tenth tee, a short eleventh across the corner of the lake, and out of the forest again at the last.' }
        ]
    },
    mariestad: {
        scenery: true,
        horizon: true,
        name: 'Mariestads GK',
        short: 'Mariestad',
        place: 'By Vänern, Mariestad',
        region: 'Västergötland',
        flag: { cloth: '#f4f2ea', ink: '#1d3f72', accent: '#1d3f72', motif: 'waves' },
        theme: 'vanern',
        quality: 2,
        south: true,
        exag: 2,
        bbox: [13.742, 58.688, 13.777, 58.706],
        sea: true,          // Vänern, west and north: "lake" in traces/mariestad-land.json
        ditch: 0.5,         // 7 and 8's is dug, five metres from lip to lip
        // OSM has nearly all of it (par 73), up to three metres north-west of the
        // photos of 2024 and 2026. The tees are the card's 57.
        holes: [772856554, 778865046, 778877351, 778877356, 778877361, 778877368, 778900611, 778900616, 778921623,
            779029666, 779029665, 779029664, -1, 779029661, 779036679, 779036685, 779036694, 779036708],
        trace: 'mariestad',         // -1: the thirteenth to its new green, with its fairway; and the ditches
        photo: {
            shift: { 1: [1, 0], 2: [1.2, -0.3], 3: [1, -0.7], 4: [0.5, -0.2], 5: [4.9, -1], 6: [3.3, 0], 7: [2.8, -1.3], 8: [1.4, 0.6], 9: [1.2, -0.9],
                10: [3.6, -1.7], 11: [2.7, -0.9], 12: [4.6, -0.7], 13: [3.6, -2.9], 14: [3.4, -1], 15: [1.4, -1.3], 16: [1.8, -1], 17: [1.1, -0.4], 18: [1, -0.8] },
            water: [1.5, -1],
            tee: { 1: [-13.4, 5.6], 2: [11, -48], 4: [8, -11], 6: [6, -5], 8: [4, 1], 10: [4, 1], 11: [-2, -4], 14: [11, -4], 16: [9, 0] },
            teeYaw: { 16: 3.02 },       // its own tee is mapped as an L
            lane: { 1: 100, 3: 50, 5: 80, 6: 70, 10: 60, 12: 80, 13: 130, 14: 40, 15: 90 },     // tees cut into the wood
            level: true, cutBanks: true,
            skip: [1239458, 779028795, 779028796]     // Vänern itself, which `sea` lays; 13's old green and fairway
        },
        courses: [
            { id: 'mariestad', name: 'Mariestad Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 at Mariestads GK by Vänern: down the open park, a loop past two short holes in the pines, and home beside the road by the long ninth.' },
            { id: 'mariestad-back', name: 'Mariestad Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 at Mariestads GK: over the pond at the eleventh, out to the corner nearest the lake, and three par 5s with the last one up to the clubhouse.' }
        ]
    },
    drottningholm: {
        scenery: true,
        horizon: true,
        ditch: 0.5,
        name: 'Kungl. Drottningholms GK',
        short: 'Drottningholm',
        place: 'Lovön, Drottningholm',
        region: 'Stockholm',
        flag: { cloth: '#1d3f72', ink: '#f2c84b', accent: '#f2c84b', motif: 'pennant' },
        theme: 'drottningholm',
        crops: { 23766699: 'wheat', 34620310: 'oats', 23749572: 'wheat' },
        quality: 2,
        south: true,
        exag: 1.5,
        bbox: [17.843, 59.307, 17.880, 59.332],
        // OSM has the eighteen as lines and some of the greens. All of it is read
        // off the 2025 photo instead (tools/trace-kit/drottningholm), tee II.
        trace: 'drottningholm',
        photo: { shift: {}, tee: {}, level: true, cutBanks: true,
            lane: { 3: 110, 5: 110, 6: 90, 7: 60, 11: 110, 12: 110, 13: 130, 14: 130, 15: 100, 16: 120, 17: 160 },    // tees cut into the wood
            skip: [236525097, 236525101, 236525104, 334925928, 418252709, 418252711, 418252718, 418253415, 418253419, 418253420,
                418253421, 418253425, 418253426, 418253427, 418253428, 418253430, 418253433, 418253435, 418254847,
                23523382, 418254850] },      // OSM's own greens, tees, fairways and two ponds
        courses: [
            { id: 'drottningholm', name: 'Drottningholm Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 of Kungl. Drottningholms GK on Lovön: down to the crown ditch and back over the open park, with pines round the pond at the fifth and the long seventh towards Lovö church.' },
            { id: 'drottningholm-back', name: 'Drottningholm Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 of Kungl. Drottningholms GK on Lovön: over the lime avenue and out through the oak wood, then home across the big pond to the clubhouse.' }
        ]
    },
    knistad: {
        scenery: true,
        horizon: true,
        ditch: 0.5,
        name: 'Knistad Golf & Country Club',
        short: 'Knistad',
        place: 'Knistad herrgård, Skövde',
        region: 'Västergötland',
        flag: { cloth: '#f4f2ea', ink: '#7a2f2a', accent: '#7a2f2a', motif: 'pennant' },
        theme: 'knistad',
        crops: { 1024371867: 'wheat', 1024633810: 'wheat', 1025625648: 'wheat', 1025625646: 'wheat', 1024371845: 'stubble', 1025358703: 'oats' },
        quality: 2,
        south: true,
        exag: 1.5,
        bbox: [13.930, 58.410, 13.974, 58.433],
        // OSM has the outline and most of the sand. All of it is read off the 2024
        // photo instead (tools/trace-kit/knistad), tee 58.
        trace: 'knistad',
        photo: { shift: {}, tee: {}, level: true, cutBanks: true,
            lane: { 2: 100, 4: 70, 5: 90, 13: 70, 14: 60, 15: 60, 17: 100, 18: 130 },    // tees cut into the wood
            skip: [1041499457, 1041499459, 1041499460, 1041499461, 1041499462, 1041499463, 1041499464, 1041499465, 1041499466, 1041499467, 1041499468,
                1041499469, 1041499470, 1041499471, 1041499472, 1041499473, 1041499474, 1041499475, 1041499476, 1041499477, 1041499478, 1041499479,
                1041499480, 1041499481, 1041499482, 1041499483, 1041499484, 1041499485, 1041499486, 1041499487, 1041499488, 1041499489, 1041499490,
                1041499491, 1041499492, 1041499493, 1041499494, 1041499495, 1041499496, 1041499497, 1041499498, 1041499499, 1041499500, 333974279,
                333974283, 1041499538, 1041499539, 1041499540] },      // OSM's own sand and ponds
        courses: [
            { id: 'knistad', name: 'Knistad Front 9', holes: [1, 9],
              blurb: 'Holes 1–9 at Knistad outside Skövde: out along the manor road, back past the pond at the third, then over the lane and round the new villas to the open corner in the west.' },
            { id: 'knistad-back', name: 'Knistad Back 9', holes: [10, 18],
              blurb: 'Holes 10–18 at Knistad outside Skövde: a long par 5 under the wood at the twelfth, a pond off the sixteenth tee, and home beside the avenue to the manor.' }
        ]
    }
};
