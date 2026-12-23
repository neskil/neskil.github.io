#!/usr/bin/env node
// What stands round a real course besides trees: paths and roads, a railway,
// the fields next door and the buildings, off OpenStreetMap, written into the
// club's own file (js/club-<id>.js → raw.scenery). js/scenery.js draws it and
// REAL-COURSES.md → "Scenery" says why each thing is drawn the way it is.
//
//   node golf3d/tools/bake-scenery.mjs landeryd landeryd-classic vesterby
//
// auto-course.mjs runs this after a bake, for a club whose recipe says
// `scenery: true`. No laser tile is needed, so it is a matter of seconds.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { CLUBS } from './auto-clubs.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const Places = createRequire(import.meta.url)(join(HERE, '..', '..', 'laser-forest', 'js', 'places.js'));
const WORK = join(tmpdir(), 'golf3d-auto', 'scenery');
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;

// Paths the photo shows and OSM has not got, in SWEREF 99 TM metres [E, N],
// read by eye off Lantmäteriet's 2025-06-22 aerial. [width m, kind, points].
const TRACED = {
    'landeryd-classic': [
        // Past the seventh's tees and down beside the sixth green.
        [2.6, 0, [[542345, 6468045], [542350, 6468049], [542357, 6468039], [542367, 6468015], [542383, 6467996], [542399, 6467977], [542407, 6467962], [542411, 6467945], [542412, 6467929]]],
        // Along the fifth's tees.
        [2.6, 1, [[542261, 6468053], [542277, 6468044], [542293, 6468021], [542306, 6467999], [542314, 6467980], [542325, 6467961], [542330, 6467935], [542338, 6467906], [542346, 6467881]]],
        // Down from the seventeenth's green, past both of its tees.
        [2.6, 0, [[541861, 6468700], [541871, 6468685], [541884, 6468669], [541898, 6468663], [541906, 6468650], [541920, 6468636], [541928, 6468636], [541948, 6468637], [541973, 6468620], [541988, 6468616]]]
    ]
};
TRACED.landeryd = TRACED['landeryd-classic'];      // the same ground, next door

// Rows of big stones, the same way: the parapets of the stone bridge at the
// seventeenth's green (Classic), which the owner's photo of the tee looks at.
const STONES = {
    'landeryd-classic': [
        [[541825, 6468718], [541830, 6468722], [541835, 6468724]],
        [[541827, 6468714], [541832, 6468718], [541843, 6468722]],
        // The weir below Masters 13.
        [[542494.8, 6468832.3], [542507.1, 6468839.6]]
    ]
};
STONES.landeryd = STONES['landeryd-classic'];

// Fields OSM has not got, in SWEREF 99 TM metres [E, N], read by eye off
// Lantmäteriet's aerials (2025-06-22 round Linköping, 2026-04-23 at Båstad).
// Good to about three metres. `kind` as in `crops`.
const FIELDS = {
    // Off the 2025-06-03 aerial; OSM has one farmland way over the whole valley, holes and all.
    loftahammar: [
        // Behind the sixth.
        { kind: 'wheat', p: [[600562, 6420335], [600590, 6420338], [600620, 6420365], [600653, 6420393], [600690, 6420392], [600730, 6420380], [600770, 6420362], [600815, 6420340], [600840, 6420337], [600855, 6420360], [600900, 6420397], [600895, 6420430], [600875, 6420490], [600865, 6420550], [600770, 6420560], [600720, 6420530], [600660, 6420470], [600620, 6420440], [600590, 6420410], [600575, 6420370]] },
        // Over the brook left of the seventh.
        { kind: 'oats', p: [[600832, 6420310], [600890, 6420300], [600950, 6420288], [600975, 6420275], [600950, 6420250], [600920, 6420220], [600910, 6420160], [600900, 6420110], [600885, 6420070], [600850, 6420050], [600827, 6420045], [600814, 6420060], [600799, 6420090], [600792, 6420120], [600797, 6420170], [600807, 6420230], [600822, 6420280]] }
    ],
    landeryd: [
        // West of Classic's first two.
        { kind: 'beet', p: [[541535, 6468707], [541644, 6468613], [541669, 6468565], [541699, 6468489], [541715, 6468436], [541740, 6468403], [541764, 6468382], [541760, 6468351], [541720, 6468337], [541669, 6468314], [541603, 6468313], [541590, 6468324], [541575, 6468380], [541641, 6468376], [541680, 6468431], [541669, 6468456], [541608, 6468498], [541535, 6468497], [541575, 6468542], [541537, 6468613], [541498, 6468629], [541509, 6468651], [541504, 6468669], [541527, 6468666], [541536, 6468681], [541527, 6468699]] },
        // Beyond it to the road, cut round the woods that stand in it.
        { kind: 'wheat', p: [[541403, 6468930], [541481, 6468935], [541489, 6468841], [541526, 6468735], [541532, 6468712], [541499, 6468676], [541469, 6468666], [541451, 6468633], [541484, 6468583], [541456, 6468570], [541395, 6468547], [541403, 6468496], [541416, 6468476], [541451, 6468496], [541484, 6468461], [541532, 6468496], [541540, 6468461], [541560, 6468390], [541588, 6468324], [541552, 6468327], [541507, 6468306], [541449, 6468296], [541409, 6468380], [541342, 6468502], [541248, 6468632], [541325, 6468735], [541414, 6468735], [541418, 6468863], [541335, 6468868], [541300, 6468957], [541348, 6468957]] },
        // The same field's far end.
        { kind: 'wheat', p: [[541120, 6469030], [541276, 6468990], [541300, 6468957], [541335, 6468868], [541325, 6468735], [541248, 6468632], [541252, 6468852], [541120, 6468856]] },
        // Over the railway.
        { kind: 'stubble', p: [[542663, 6468707], [542708, 6468723], [542783, 6468588], [542759, 6468476], [542742, 6468418], [542697, 6468437], [542669, 6468532]] },
        // Over the railway, further south.
        { kind: 'stubble', p: [[542770, 6468409], [542813, 6468454], [542813, 6467684], [542753, 6467959], [542759, 6468105], [542764, 6468274]] }
    ],
    vesterby: [
        // All down the left of the twelfth: newly sown in the photo.
        { kind: 'soil', p: [[539924, 6455392], [540170, 6455397], [540154, 6455311], [540151, 6455272], [540189, 6455263], [540186, 6455107], [540151, 6455101], [540173, 6455039], [540105, 6455091], [540073, 6455124], [540083, 6455227], [540105, 6455234], [540115, 6455331], [539998, 6455341], [539972, 6455321], [539959, 6455285], [539992, 6455253], [539976, 6455217], [539974, 6455156], [539937, 6455156], [539934, 6455124], [539891, 6455130], [539895, 6455104], [539911, 6455059], [539929, 6455013], [539924, 6455002], [539864, 6455094], [539874, 6455214], [539883, 6455285], [539902, 6455350]] },
        // Behind the thirteenth's tee.
        { kind: 'stubble', p: [[539545, 6454962], [539662, 6454906], [539616, 6454844], [539524, 6454885], [539509, 6454911]] }
    ],
    bastad: [
        // West of 16.
        { kind: 'stubble', p: [[363440, 6255850], [363540, 6255930], [363550, 6255895], [363575, 6255787], [363524, 6255766], [363440, 6255703]] },
        // West of 16's green and 17.
        { kind: 'soil', p: [[363589, 6255720], [363636, 6255475], [363449, 6255421], [363440, 6255428], [363440, 6255535], [363480, 6255568], [363461, 6255605], [363456, 6255678]] },
        // Over the road.
        { kind: 'soil', p: [[363440, 6256072], [363480, 6256074], [363536, 6255944], [363440, 6255862]] },
        // Behind the first's green.
        { kind: 'wheat', p: [[363834, 6256546], [363932, 6256546], [363961, 6256441], [363861, 6256374], [363893, 6256323], [363787, 6256242], [363768, 6256291], [363763, 6256409], [363802, 6256423], [363839, 6256492]] },
        // All down the left of the fifth.
        { kind: 'oats', p: [[364133, 6256421], [364258, 6256450], [364332, 6256308], [364283, 6256286], [364337, 6256168], [364288, 6256129], [364251, 6256168], [364216, 6256232], [364165, 6256357]] },
        // The next one out.
        { kind: 'beet', p: [[364265, 6256453], [364386, 6256531], [364386, 6256306], [364337, 6256311]] },
        // South-east.
        { kind: 'soil', p: [[364170, 6255921], [364386, 6255964], [364386, 6255791], [364292, 6255829]] }
    ],
    sonnertorp: [
        // Behind 7's green.
        { kind: 'wheat', p: [[362027, 6256265], [362255, 6256208], [362306, 6256175], [362288, 6256077], [362205, 6256098], [362030, 6256121], [362020, 6256158], [361923, 6256245]] },
        // North of the top corner.
        { kind: 'soil', p: [[362265, 6256285], [362611, 6256285], [362580, 6256098], [362406, 6256155], [362258, 6256205]] },
        // Behind the tees of 5 and 7, and left of 4.
        { kind: 'stubble', p: [[361903, 6255856], [362037, 6255829], [362154, 6255809], [362127, 6255641], [362067, 6255578], [361883, 6255779], [361883, 6255816]] },
        // Behind the second's tee.
        { kind: 'oats', p: [[362131, 6255635], [362339, 6255514], [362285, 6255447], [362184, 6255356], [362013, 6255490], [362067, 6255574]] },
        // Left of the eighth.
        { kind: 'stubble', p: [[362406, 6256141], [362580, 6256091], [362537, 6255859], [362516, 6255864], [362523, 6255930], [362492, 6255997], [362408, 6256090]] },
        // Right of the eleventh.
        { kind: 'soil', p: [[362748, 6255698], [362835, 6255682], [362852, 6255621], [362711, 6255531], [362698, 6255574]] },
        // Over the road.
        { kind: 'soil', p: [[362651, 6255420], [362745, 6255527], [362862, 6255407], [362849, 6255353], [362654, 6255370]] },
        // South of the wood.
        { kind: 'stubble', p: [[362298, 6255420], [362446, 6255494], [362533, 6255400], [362466, 6255335], [362366, 6255335]] },
        // South-west.
        { kind: 'soil', p: [[362010, 6255487], [362184, 6255353], [362171, 6255335], [361896, 6255335]] }
    ],
    appelgarden: [
        // The four along the sixteenth, from the west, up to the twelfth's green.
        { kind: 'beet', p: [[371428, 6255684], [371596, 6255711], [371602, 6255640], [371419, 6255563]] },
        { kind: 'wheat', p: [[371599, 6255711], [371778, 6255727], [371853, 6255576], [371670, 6255503], [371606, 6255638]] },
        { kind: 'soil', p: [[371791, 6255728], [371864, 6255721], [371935, 6255612], [371859, 6255583]] },
        { kind: 'soil', p: [[371882, 6255720], [372009, 6255708], [371990, 6255686], [372015, 6255648], [371946, 6255618]] },
        // Left of them, off the sixteenth's tee.
        { kind: 'oats', p: [[371435, 6255559], [371605, 6255637], [371666, 6255503], [371542, 6255446], [371435, 6255490]] },
        // Over the main road.
        { kind: 'oats', p: [[371400, 6255777], [371608, 6255777], [371608, 6255730], [371400, 6255698]] },
        { kind: 'wheat', p: [[371633, 6255777], [371841, 6255777], [371841, 6255752], [371633, 6255742]] },
        { kind: 'soil', p: [[372308, 6255392], [372346, 6255405], [372346, 6254926], [372245, 6254970]] }
    ]
};
FIELDS['landeryd-classic'] = FIELDS.landeryd;      // the same ground, next door
// OSM's one field where the photo shows two crops: way id → the line [E, N]
// between them, and what grows on its left and on its right.
const SPLITS = {
    697125590: { line: [[477831, 6457165], [478301, 6457130]], kinds: ['beet', 'stubble'] }     // Omberg, right of 2 and of 12
};

// Landeryd's own ground, Masters' and Classic's alike, off the 2025-06-22
// aerial: planks over the burns, the jetty in the big pond at Masters 14, the
// boulders set by the water, the fountains, and the ponds edged in dark timber (that and the
// board wall are off photos of the club on GolfPass and Hole19).
const LANDERYD = {
    meadow: true,
    woods: 450,        // the laser's own 1800 stand in front of these
    bridges: [[[541859.5, 6469370.2], [541864.2, 6469363.5], 2],
        [[542373.5, 6469031.4], [542380.1, 6469034.5], 2.2],
        [[542488.4, 6468845.4], [542497.9, 6468852.1], 2.2],
        [[542332.1, 6469167.8], [542320.1, 6469174.0], 1.8],
        [[542316.6, 6469175.8], [542321.6, 6469173.2], 4.5]],
    boulders: [[542167.0, 6468333.8, 1],
        [542167.5, 6468330.5, 0.9],
        [542168.6, 6468342.9, 1],
        [542174.9, 6468343.5, 1.1],
        [542172.1, 6468348.1, 0.8],
        [542194.6, 6468351.1, 1],
        [542324.1, 6468294.8, 1.2],
        [542327.6, 6468296.3, 0.8],
        [542364.4, 6468330.8, 1.1],
        [542378.7, 6469028.6, 1.1],
        [542381.7, 6469029.6, 1],
        [542042.5, 6468591.1, 1.4],
        [542162.7, 6468288.8, 1.2]],
    fountains: [[542304.4, 6469263.9],
        [541599.8, 6469189.0],
        [541893.7, 6468849.8],
        [541547.1, 6469559.2],
        [541561.3, 6469527.9],
        [541213.1, 6469023.4],
        [542336.7, 6468735.0]],
    // The club behind Masters 18 and Classic 1: the round restaurant, the old
    // red farm under tiles, the two-storey range, the pavilions and the car park.
    looks: [[541563, 6469075, 'falun'], [541539, 6469067, 'falun'], [541517, 6469096, 'falun'], [541493, 6469092, 'falun'], [541476, 6469063, 'falun'],
        [541510, 6469065, 'falun'], [541544, 6469036, 'falun'], [541523, 6469183, 'falun'], [541541, 6469176, 'falun'], [541437, 6469124, 'range'],
        [541476, 6469005, 'none']],     // a building site in the photo
    props: [['rotunda', 541556, 6469095, 60], ['barn', 541481, 6469020, 72], ['kiosk', 541560, 6469127, 0], ['kiosk', 541578, 6469035, 0],
        ['flagSwe', 541548, 6469110], ...[0, 1, 2, 3, 4].map((i) => ['flagNavy', 541451 + i * 6.2, 6469056 - i * 2.8]), ...[0, 1, 2, 3, 4].map((i) => ['flagNavy', 541453 + i * 11, 6469025 + i * 2.8])],
    // Four rows, with gaps where nobody has parked.
    cars: [[541361, 6469038, 541424, 6469053, 17], [541391, 6469034, 541434, 6469044, 16], [541387, 6469026, 541436, 6469037, 18], [541375, 6469013, 541434, 6469027, 20]]
        .flatMap(([e, n, e2, n2, k], j) => Array.from({ length: k }, (_, i) => [e + (e2 - e) * i / (k - 1), n + (n2 - n) * i / (k - 1), j % 2 ? 166 : 346]).filter((_, i) => (i * 7 + j * 3) % 5)),
    // The stone chute from the pond at Masters 13 down to the weir.
    beds: [[[542476.4, 6468872.6], [542491.3, 6468849.3], 3.4]],
    // The board wall under Masters 2's green, seen from the seventeenth's.
    boards: [[[541534.8, 6469570.1], [541560.5, 6469568.7], 2]],
    edging: { all: 0.12, at: [[541598.1, 6469211.8, 2], [541554.1, 6469546.8, 2], [542465.1, 6468890.8, 2], [542519.1, 6468809.8, 0.35]] }
};

// Off the owner's photos of 18 and the 2020-06-02 aerial, in SWEREF metres.
// `bridges`: [from, to, width]; `decks`: [E, N, width], a railed deck along the
// wall of the nearest building that faces the point; `boulders`: [E, N, radius];
// `fountains`: [E, N]; `beds`: [from, to, width], a channel laid with
// stone; `edging`: how much of a pond's shore is set with stones,
// `all` for any pond and `at` [E, N, share] for the one there (1: a stone
// wall, 2: dark sleepers); `boards`: [from, to, height], a wall of upright boards.
const EXTRAS = {
    /* Falsterbo off the 2026-04-22 aerial; the clubhouse and the lighthouse as
       they stand in films of the course (looked at, not copied). Which villa is
       white and which has tiles is a pick. */
    falsterbo: {
        homes: true,
        looks: [[361150, 6138900, 362480, 6140830, 'villa'], [361944, 6139486, 'linksclub'], [361964, 6139523, 'darkHall'], [361975, 6139535, 'darkHall'],
            [361999, 6139545, 'darkHall'], [361702, 6139725, 'darkHall'], [361664.5, 6139667.5, 'fyr'], [361667, 6139665.5, 'none'], [361700, 6139677, 'hut']],
        // The long boardwalk to the eleventh's green, and the short one to its tee.
        bridges: [[[361986, 6140048], [361927, 6140045.5], 1.7], [[361993, 6140045.5], [361986, 6140048], 1.7], [[361999, 6140031], [361994, 6140019], 1.4]],
        cars: [...[0, 1, 2, 3, 4].map((i) => [361979 + i * 1.1, 6139484.5 - i * 2.4, 75]),
            ...Array.from({ length: 22 }, (_, i) => [362002 + i * 0.75, 6139566 + i * 3.4, 255 + (i % 3) * 2]).filter((_, i) => i % 7 !== 3)],
        edging: { all: 0, at: [] }
    },
    loftahammar: {
        // Planks over the ditch between the second and the fifth.
        bridges: [[[600143, 6420312], [600147, 6420319], 1.8], [[600231, 6420314], [600235.5, 6420307], 1.8]],
        // The pond by the seventh's green is set with stone.
        edging: { all: 0.1, at: [[600788, 6420060, 1]] },
        // OSM has two of these: the clubhouse too far east, the school as one box.
        looks: [[600676, 6419911, 'none'], [600665, 6419762, 'none']],
        // The clubhouse, the range's bays, the greenkeepers' yard, and the houses
        // along the road and in the village, off the 2025-06-03 aerial.
        buildings: [[600673.5, 6419913, 22.5, 16.5, 181, 'veranda'], [600681, 6419947.5, 21, 6, 200, 'bays'], [600631.7, 6419989.5, 8, 4, 112, 'hut'],
            [600707.5, 6419890, 7, 3.5, 140, 'hut'], [600338.7, 6420200, 12, 8, 135, 'redDark'], [600353, 6420204.3, 11, 8, 135, 'redDark'],
            [600352.5, 6420191, 15, 12, 45, 'redDark'], [600291, 6420143, 10, 6, 55, 'redTile'], [600303.7, 6420143.3, 11, 9, 60, 'tiled'],
            [600302.5, 6420126.3, 12, 7, 45, 'tiled'], [600300, 6420116, 8, 6, 45, 'redTile'], [600382, 6420349, 12, 8, 30, 'tiled'],
            [600403, 6420326, 11, 8, 110, 'tiled'], [600264, 6420422, 10, 8, 30, 'tiled'], [600520.7, 6419877.5, 13, 8, 60, 'tiled'],
            [600498.7, 6419869, 16, 12, 100, 'tiled'], [600509.5, 6419859, 14, 6, 155, 'redTile'], [600504, 6419842.5, 12, 9, 20, 'tiled'],
            [600529.5, 6419839, 13, 9, 20, 'tiled'], [600530, 6419856, 8, 6, 20, 'redTile'], [600561, 6419816, 11, 9, 50, 'tiled'],
            [600561, 6419830, 9, 5, 140, 'redTile'], [600521, 6419787.5, 12, 10, 60, 'tiled'], [600539.5, 6419778, 10, 8, 60, 'redTile'],
            [600567.5, 6419781, 25, 14, 160, 'tiled'], [600540, 6419749, 20, 9, 60, 'tiled'], [600471, 6419748, 20, 10, 20, 'tiled'],
            [600466, 6419768, 18, 9, 30, 'redTile'], [600441, 6419754, 11, 9, 60, 'tiled'], [600641, 6419752, 28, 16, 155, 'tiled'],
            [600665, 6419761, 30, 15, 60, 'tiled'], [600687.5, 6419774, 25, 16, 60, 'tiled']],
        // The solar park beyond the seventh's green, and the padel court.
        props: [['solar', 600842.9, 6420006.9, 255, 17.5], ['solar', 600849.6, 6419996.1, 255, 17.5], ['solar', 600856.7, 6419985.4, 255, 17.5],
            ['solar', 600864.6, 6419974.7, 255, 17.5], ['solar', 600872.3, 6419964.3, 255, 17.5], ['solar', 600879.7, 6419953.9, 255, 17.5],
            ['solar', 600886.6, 6419942.9, 255, 17.5], ['solar', 600893.6, 6419931.4, 255, 17.5], ['court', 600705, 6419862, 62, 20]],
        cars: [[600668.5, 6419837, 160], [600673, 6419839, 160], [600676, 6419840, 160], [600679, 6419840.5, 160], [600683, 6419842, 160], [600677.5, 6419827, 160],
            [600683, 6419826.5, 160], [600694, 6419818, 155], [600626, 6419819, 60], [600684, 6419891, 0], [600661.5, 6419881, 45]],
        // Bare rock standing out of the pine wood, thirty metres and more off play.
        crags: [[600565, 6420183, 4.6], [599855, 6420405, 3.5], [600467, 6420243, 3.4], [599502, 6420456, 4.1], [600432, 6420222, 4.6], [600371, 6420298, 4],
            [599981, 6420336, 3.8], [600634, 6420121, 4.6], [600048, 6420470, 3.7], [600666, 6420297, 4.2], [600542, 6420253, 3.7], [600592, 6420263, 4.6],
            [600225, 6420415, 3], [600014, 6420486, 4.4], [600518, 6420242, 4.6], [600364, 6419999, 3.7], [600059, 6420249, 4.5], [600059, 6420491, 4.6],
            [600358, 6420349, 3.4], [600035, 6420250, 3.7], [600018, 6420511, 3.6]],
        // The great oak by the clubhouse terrace.
        oaks: [[600643, 6419895]]
    },
    atvidaberg: {
        bridges: [[[556757.5, 6451312], [556763.5, 6451320], 2.4]],      // over the ditch across the twelfth
        // Villa Baro off the 2025-07-01 aerial: the hotel wing (OSM has none), the
        // manor, the red barns round the yard and the hut by the shore.
        looks: [[557464.8, 6450844, 'none'], [557413, 6450906, 'none'], [557433.7, 6450882, 'tiled'], [557601, 6450846, 'tiled']],
        buildings: [[557439.7, 6450820.2, 52, 14.5, 178, 'hotel'], [557464.8, 6450844, 33, 14.7, 90, 'manor'], [557407.5, 6450906, 22, 11, 140, 'redTile'],
            [557416.7, 6450889, 14, 12, 70, 'redTile'], [557428, 6450896, 14, 11, 70, 'redDark'], [557383, 6450765.5, 6, 5, 90, 'redTile']],
        // The wall between the park and the sixteenth, the range's mats, the tennis
        // court, the terrace, and the hut on the spit by the eighteenth's tee.
        props: [['wall', 557459.9, 6450774.8, 84.8, 78.5], ['wall', 557525, 6450782, 82.9, 40.3], ['wall', 557558, 6450785.3, 83.8, 15.6],
            ['mats', 557498.7, 6450909.6, 69.2, 62], ['court', 557538, 6450822, 84, 20], ['parasol', 557462.2, 6450822.2, 0], ['parasol', 557464.5, 6450817.2, 0],
            ['parasol', 557468.8, 6450817.2, 0], ['kiosk', 557809.6, 6450679.6, 40]],
        cars: [[557503.3, 6450889.7, 75], [557508.8, 6450892.2, 75], [557504.2, 6450885, 75], [557506.2, 6450880, 75], [557508.8, 6450871.7, 75],
            [557509.7, 6450865.8, 75], [557522.8, 6450886.7, 75], [557524.2, 6450883.3, 75], [557526, 6450878.3, 75], [557493.8, 6450886.2, 165],
            [557492.8, 6450880, 165], [557495.3, 6450880.3, 165], [557484.2, 6450883, 165], [557488.7, 6450867.2, 165], [557485.5, 6450865.8, 165],
            [557496.7, 6450869.2, 165], [557498.8, 6450870, 165], [557544.2, 6450885.5, 165], [557558.7, 6450889.7, 165], [557558.3, 6450875, 165],
            [557560.8, 6450875.5, 165], [557541.3, 6450858.8, 165], [557544.2, 6450859.2, 165], [557551.7, 6450860.5, 165], [557447.5, 6450862.8, 165],
            [557433.8, 6450888.8, 70]],
        // The old stone pier in Bysjön, and water lilies along the eighteenth.
        piers: [[[557553.6, 6450660.0], [557563.1, 6450634.3], 2.4]],
        lilies: [[[557553.9, 6450670.5], [557575.7, 6450670.5], [557575.7, 6450662.5], [557561.0, 6450654.7], [557555.0, 6450663.0]],
            [[557580.0, 6450668.0], [557588.0, 6450673.5], [557603.0, 6450676.0], [557601.0, 6450672.0], [557588.0, 6450665.0], [557581.0, 6450662.0]],
            [[557817.0, 6450675.0], [557821.0, 6450682.0], [557833.0, 6450689.0], [557845.0, 6450693.0], [557860.0, 6450694.0], [557860.0, 6450688.0], [557843.0, 6450684.0], [557831.0, 6450678.0], [557821.0, 6450669.0]]]
    },
    appelgarden: {
        bridges: [[[372112.5, 6255226], [372121.5, 6255225.5], 3]],
        decks: [[372117, 6255205, 1.7], [372128, 6255236, 1.7], [372138, 6255263, 1.7]],
        boulders: [[372119.2, 6255219.5, 1.4], [371747, 6255266, 1.6]],
        edging: { all: 0.3, at: [] }
    },
    // Off the owner's eight photos (which tee and green each shows was settled
    // against the 2025-05-31 aerial) and the aerial itself.
    ada: {
        homes: true,
        fountains: [[646575, 6535267.5]],
        looks: [[646555.8, 6535212.4, 'club'], [646627.9, 6535229.7, 'none'], [646601.8, 6535214.3, 'none'], [646549.3, 6535271.2, 'shed'],
            [646632.9, 6535156.9, 'tiled'], [646649.5, 6535158.7, 'tiled'], [646647, 6535133.4, 'tiled'],
            [646050, 6535075, 646400, 6535250, 'black']],
        props: [['stairs', 646539, 6535263, 300], ['bench', 646533, 6535259, 300], ['pergola', 646600.5, 6535211.5, 25], ['kiosk', 646626.3, 6535229.5, 0],
            ['bench', 646298, 6535005, 10], ['bench', 646612, 6535207, 60],
            // The row by the car park that shows from 18's fairway.
            ['flagSwe', 646541, 6535151], ['flagClub', 646546, 6535143], ['flagClub', 646551, 6535135], ['flagClub', 646561, 6535121], ['flagClub', 646569, 6535108]],
        cars: [[646531, 6535110, 100], [646534, 6535103, 100], [646534, 6535100, 98], [646534, 6535094, 100], [646534, 6535091, 100], [646535, 6535086, 98],
            [646537, 6535074, 95], [646539, 6535064, 95], [646547, 6535114, 95], [646548, 6535111, 95], [646549, 6535108, 98], [646550, 6535105, 95],
            [646565, 6535111, 85], [646565, 6535108, 85], [646566, 6535105, 85], [646566, 6535102, 85], [646567, 6535096, 80], [646568, 6535087, 85],
            [646544, 6535033, 90], [646560, 6535031, 85], [646561, 6535048, 75], [646587, 6535033, 85],
            [646548.5, 6535173, 85], [646549, 6535170, 85], [646553, 6535166, 80], [646554, 6535163, 80], [646555, 6535160, 60]],
        // Granite where no ball can come to rest: beside the clubhouse, over the
        // path below the first tee, and up behind the black houses.
        crags: [[646573, 6535228, 3.4], [646578, 6535224, 2.6], [646626, 6535212, 2.2], [646632, 6535209, 2.8], [646638, 6535206, 1.8],
            [646148, 6535160, 3], [646172, 6535163, 3.6], [646187, 6535156, 2.6], [646210, 6535158, 3.2], [646236, 6535150, 2.6], [646305, 6535152, 3.4], [646318, 6535136, 3], [646352, 6535166, 3]],
        // The big oak in front of the first tee; every other tree is dealt its kind.
        oaks: [[646617.5, 6535218]]
    },
    /* South at Vidbynäs, off the 2025 aerial: the clubhouse and what stands
       round it, the manor, the cottages and new houses past the car park, the
       terraces by the road and Turinge church. White boards, dark roof and the
       two gables of the clubhouse are off the club's flyover of 18. The manor's
       and the houses' wall colours are picks. */
    vidbynas: {
        meadow: true,
        looks: [[639449, 6564833, 'none'], [639411, 6564810, 'none'], [639351, 6564839, 'none'], [639923, 6564922, 'none'],
            [639445, 6564428, 'church'], [639567, 6564404, 'whiteTile'], [639534, 6564363, 'darkHall'], [639565, 6564368, 'darkHall'],
            [639394, 6564486, 'whiteTile'], [639462, 6564519, 'whiteTile'], [639416, 6564473, 'redTile'], [639413, 6564454, 'redTile'],
            [639393, 6564424, 'whiteTile'], [639446, 6565000, 'redDark'], [639897, 6564930, 'falun'], [639959, 6564939, 'redTile'],
            [639949, 6564927, 'redTile'], [640679, 6564918, 'shed'], [639378, 6565040, 'falun'], [639382, 6565059, 'falun'],
            [639379, 6565077, 'falun'], [639400, 6565072, 'falun'], [639399, 6565053, 'falun'], [639395, 6565036, 'falun'],
            [639390, 6565017, 'falun'], [639374, 6565023, 'falun'], [639480, 6565043, 'cube'], [639482, 6565066, 'cube'],
            [639460, 6565049, 'cube'], [639431, 6565051, 'cube'], [639432, 6565026, 'cube'], [639455, 6565024, 'cube'],
            [639480, 6565019, 'cube'], [639475, 6565017, 'none'], [639360, 6564707, 'none'], [639356, 6564716, 'none'],
            [639352, 6564725, 'none'], [639349, 6564734, 'none'], [639345, 6564744, 'none'], [639374, 6564676, 'none'],
            [639370, 6564685, 'none'], [639365, 6564694, 'none'], [639352, 6564667, 'none'], [639348, 6564676, 'none'],
            [639345, 6564685, 'none'], [639342, 6564694, 'none'], [639327, 6564722, 'none'], [639331, 6564714, 'none'],
            [639336, 6564705, 'none'], [639340, 6564759, 'none'], [639337, 6564769, 'none'], [639334, 6564778, 'none'],
            [639331, 6564788, 'none'], [639329, 6564797, 'none'], [639326, 6564806, 'none'], [639323, 6564816, 'none']],
        buildings: [[639449, 6564833, 40, 23, 215, 'lodge'], [639411, 6564810, 27, 17, 77, 'darkHall'], [639427, 6564811, 12, 11, 77, 'marquee'], [639350, 6564839, 26, 12.6, 157, 'redTile'],
            [639503, 6564855, 8, 5.5, 20, 'redTile'], [639569, 6564878, 8, 7, 170, 'shed'], [639314, 6565001, 32, 13, 265, 'estate'], [639308, 6564949, 18, 12, 175, 'whiteTile'],
            [639310, 6565077, 14, 11, 65, 'whiteTile'], [639381, 6565115, 13.6, 9.4, 5, 'falun'], [639377, 6565097, 13.6, 9.4, 5, 'falun'], [639399, 6565109, 13.6, 9.4, 5, 'falun'],
            [639396, 6565092, 13.6, 9.4, 5, 'falun'], [639294, 6564795, 28, 9, 156, 'row'], [639330, 6564788, 70, 9, 166, 'row'], [639304, 6564749, 52, 9, 140.5, 'row'],
            [639352, 6564727, 49, 9, 158, 'row'], [639330, 6564715, 31, 9, 147, 'row'], [639345, 6564682, 39, 9, 159, 'row'], [639370, 6564686, 29, 9, 152, 'row'],
            [639378, 6564665, 14, 10, 150, 'shed'], [639392, 6564670, 20, 8, 150, 'shed'], [639427, 6565137, 17, 14, 80, 'cube'], [639430, 6565115, 17, 15, 80, 'cube'],
            [639432, 6565094, 17, 13, 80, 'cube'], [639454, 6565134, 16, 11, 5, 'cube'], [639455, 6565112, 14, 16, 90, 'cube'], [639477, 6565139, 17, 14, 85, 'cube'],
            [639478, 6565115, 16, 9, 3, 'cube'], [639482, 6565090, 17, 9, 5, 'cube'], [639971, 6564945, 14, 11, 90, 'redDark'], [639914, 6564938, 13, 5, 95, 'shed'],
            [639968, 6564967, 8, 7, 90, 'shed'], [639926, 6564926, 14, 10, 175, 'whiteTile']],
        props: [['mats', 639569, 6564894, 2, 30], ['court', 639398, 6564857, 78, 20], ['flagSwe', 639474, 6564857, 0], ['flagClub', 639479, 6564861, 0],
            ['flagClub', 639484, 6564864, 0], ['bench', 639490, 6564848, 120]],
        // Rows in the car park: from, to, how many, the way they face; every fourth place empty.
        cars: [[639431, 6564960, 639447, 6564960, 5, 170],
            [639430, 6564953, 639446, 6564954, 5, 170],
            [639424, 6564941, 639443, 6564944, 7, 170],
            [639425, 6564935, 639441, 6564937, 6, 170],
            [639421, 6564923, 639440, 6564926, 5, 170],
            [639419, 6564916, 639438, 6564920, 5, 170],
            [639419, 6564904, 639435, 6564907, 5, 170],
            [639415, 6564898, 639434, 6564903, 7, 170],
            [639413, 6564887, 639431, 6564891, 6, 170],
            [639459, 6564966, 639480, 6564969, 6, 170],
            [639460, 6564959, 639481, 6564963, 5, 170],
            [639456, 6564947, 639481, 6564953, 6, 170],
            [639453, 6564929, 639482, 6564938, 8, 170],
            [639453, 6564923, 639482, 6564930, 5, 170],
            [639449, 6564907, 639484, 6564915, 8, 170],
            [639451, 6564896, 639486, 6564904, 8, 170],
            [639387, 6564995, 639408, 6564993, 5, 170],
            [639402, 6564964, 639389, 6564910, 14, 100]]
            .flatMap(([e, n, e2, n2, k, way], j) => Array.from({ length: k }, (_, i) => [e + (e2 - e) * i / (k - 1), n + (n2 - n) * i / (k - 1), way + (i % 2) * 180]).filter((_, i) => (i * 7 + j * 3) % 4)),
        // The bridge and the stone channel in front of the eighteenth's pond, and the brook at 11.
        bridges: [[[639509, 6564660], [639509, 6564648], 3]],
        beds: [[[639468, 6564652], [639504, 6564652], 2.4], [[639514, 6564652], [639529, 6564652], 2.4]],
        edging: { all: 0.15, at: [] }
    },
    // The village left of 1, the farm between 18 and 3, the greenkeepers' yard right
    // of 4, the red hut by 10's green, and the granite: all off the 2025 photos.
    'vidbynas-north': {
        meadow: true,
        // The clubhouse and its hall are South's.
        looks: [[639449, 6564833, 'none'], [639411, 6564810, 'none'],
            [639490, 6.56547e+06, 639730, 6.56517e+06, 'whiteDark'], [639653, 6.56545e+06, 'cube'], [639635, 6.56542e+06, 'cube'], [639648, 6.56545e+06, 'cube'],
            [639629, 6.5654e+06, 'cube'], [639610, 6.5654e+06, 'cube'], [639574, 6.56535e+06, 'cube'], [639584, 6.56536e+06, 'cube'],
            [639593, 6.56536e+06, 'cube'], [639596, 6.56536e+06, 'cube'], [639600, 6.56532e+06, 'cube'], [639556, 6.56532e+06, 'cube'],
            [639551, 6.56532e+06, 'cube'], [639520, 6.56523e+06, 'cube'], [639504, 6.56527e+06, 'cube'], [639668, 6.56539e+06, 'cube'],
            [639675, 6.56537e+06, 'cube'], [639633, 6.56527e+06, 'whiteTile'], [639629, 6.56528e+06, 'whiteTile'], [639615, 6.56527e+06, 'whiteTile'],
            [639615, 6.56526e+06, 'whiteTile'], [639577, 6.56522e+06, 'whiteTile'], [639579, 6.56524e+06, 'whiteTile'], [639564, 6.56522e+06, 'whiteTile'],
            [639560, 6.56521e+06, 'whiteTile'], [639545, 6.56521e+06, 'whiteTile'], [639496, 6.56521e+06, 'whiteTile'], [639500, 6.5652e+06, 'whiteTile'],
            [639506, 6.56519e+06, 'whiteTile'], [639410, 6.56524e+06, 639495, 6.5651e+06, 'whiteDark'], [639415, 6.5651e+06, 639495, 6.56501e+06, 'cube'], [639365, 6.56513e+06, 639408, 6.56501e+06, 'falun'],
            [639445, 6.565e+06, 'shed'], [639940, 6.56508e+06, 'whiteTile'], [639896, 6.56493e+06, 'whiteTile'], [639922, 6.56492e+06, 'whiteTile'],
            [639958, 6.56494e+06, 'falun'], [639948, 6.56493e+06, 'falun'], [640678, 6.56492e+06, 'shed'], [641294, 6.56516e+06, 'none']],
        buildings: [[639449, 6564833, 40, 23, 215, 'lodge'], [639411, 6564810, 27, 17, 77, 'darkHall'], [639427, 6564811, 12, 11, 77, 'marquee'],
            [639503, 6564855, 8, 5.5, 20, 'redTile'], [639569, 6564878, 8, 7, 170, 'shed'],
            [640656, 6.56496e+06, 24, 17, 55, 'shed'], [640720, 6.56488e+06, 19, 13, 152, 'shed'], [641300, 6.56517e+06, 7, 5.5, 25, 'falun'],
            [639931, 6.56494e+06, 13, 10, 80, 'whiteTile'], [639912, 6.56494e+06, 13, 7, 85, 'shed'], [639970, 6.56497e+06, 8, 6, 175, 'shed'],
            [639971, 6.56495e+06, 12, 12, 0, 'shed']],
        props: [['mats', 639569, 6564894, 2, 30], ['flagSwe', 639474, 6564857, 0], ['flagClub', 639495, 6.56495e+06, 0], ['bench', 639550, 6.56504e+06, 40], ['bench', 641260, 6.56517e+06, 100], ['bench', 641531, 6.56484e+06, 200],
            ['court', 639984, 6.56493e+06, 80, 34]],
        // The car park west of 1's tees, as South's, and the greenkeepers' own cars.
        cars: [
            [639458, 6.56496e+06, 639485, 6.56497e+06, 8, 170],
            [639458, 6.56495e+06, 639484, 6.56496e+06, 7, 170],
            [639456, 6.56494e+06, 639485, 6.56495e+06, 8, 170],
            [639456, 6.56493e+06, 639484, 6.56494e+06, 8, 170],
            [639452, 6.56491e+06, 639484, 6.56492e+06, 8, 170],
            [639428, 6.56496e+06, 639446, 6.56496e+06, 5, 170],
            [639425, 6.56494e+06, 639444, 6.56494e+06, 6, 170],
            [639422, 6.56492e+06, 639442, 6.56492e+06, 6, 170]]
            .flatMap(([e, n, e2, n2, k, way], j) => Array.from({ length: k }, (_, i) => [e + (e2 - e) * i / (k - 1), n + (n2 - n) * i / (k - 1), way + (i % 2) * 180]).filter((_, i) => (i * 7 + j * 3) % 4))
            .concat([[640709, 6.56489e+06, 335], [640712, 6.56489e+06, 335], [640716, 6.56489e+06, 335], [640719, 6.56489e+06, 335]]),
        crags: [[641152, 6.56497e+06, 4], [641162, 6.56496e+06, 3.4], [641176, 6.56496e+06, 3.8], [641241, 6.56498e+06, 3.6], [641202, 6.56497e+06, 3],
            [641368, 6.56488e+06, 3.6], [641378, 6.56487e+06, 4.2], [641364, 6.56486e+06, 4], [641496, 6.5649e+06, 3.4], [641498, 6.56488e+06, 3.2],
            [641478, 6.56492e+06, 2.4], [641548, 6.56487e+06, 4.4], [641558, 6.56485e+06, 4.4], [641566, 6.56484e+06, 4], [641578, 6.56483e+06, 4],
            [641572, 6.56486e+06, 3.6], [641391, 6.56481e+06, 3], [641238, 6.5648e+06, 3.8], [641248, 6.56481e+06, 3.4], [641216, 6.56476e+06, 3.6],
            [641521, 6.56461e+06, 4.2], [641540, 6.56463e+06, 3.4], [641562, 6.56463e+06, 3.8], [641605, 6.56466e+06, 4], [641618, 6.56466e+06, 3.6],
            [641632, 6.56466e+06, 4], [641645, 6.56467e+06, 3.6], [641642, 6.56458e+06, 4], [641650, 6.56457e+06, 3.6], [641710, 6.56471e+06, 3.8],
            [641722, 6.56472e+06, 3.4], [641508, 6.56458e+06, 4], [641520, 6.56457e+06, 3.8], [640991, 6.56482e+06, 3], [640994, 6.56481e+06, 3.4],
            [641060, 6.56476e+06, 3.2], [640044, 6.56533e+06, 4.4], [640050, 6.56532e+06, 3.8], [640037, 6.56531e+06, 3.6]],
        // Stone walls hold up the bank of the ponds at 6 and 7.
        edging: { all: 0.15, at: [[641122, 6.56488e+06, 1], [641214, 6.56488e+06, 1], [641340, 6.56488e+06, 1]] }
    },
    landeryd: Object.assign({}, LANDERYD, {
        // The round pair either side of the pond at 18, and how wide each is.
        oaks: [[541593, 6469173.5, 10.5], [541634, 6469186, 10.5]]
    }),
    'landeryd-classic': LANDERYD,
    vesterby: {
        // The boardwalk behind the seventeenth's green.
        bridges: [[[539339.1, 6455360.8], [539375.6, 6455387.6], 2]],
        fountains: [[539234.8, 6455742.1]],
        edging: { all: 0.1, at: [[539234.1, 6455742.1, 0.5]] }
    }
};
TRACED.appelgarden = [
    // Past the moat and along the cabins to the clubhouse.
    [2, 1, [[372108, 6255263], [372114, 6255249], [372120.5, 6255240], [372122.5, 6255231], [372121, 6255220], [372116.5, 6255207], [372112, 6255194], [372114, 6255185], [372124, 6255180]]],
    // From the third green to the fourth tee.
    [2, 1, [[372058, 6255279], [372059, 6255230], [372059, 6255212], [372052, 6255192], [372045, 6255170], [372038, 6255140]]]
];

const WIDTH = { motorway: 10.5, trunk: 9, motorway_link: 6, trunk_link: 6, tertiary: 6.5, secondary: 7, primary: 7.5, residential: 5.5, unclassified: 4.5, service: 3.6, track: 3, footway: 2.2, cycleway: 2.6, path: 1.8 };
const HARD = /^(asphalt|paved|concrete|paving_stones|sett)$/;

// In a town (`town` in the recipe) what is no dwelling is an office, a school
// or a plant: drawn from its footprint with a flat roof, not as a red barn.
const PLAIN = /^(detached|terrace|semidetached_house|house|apartments|residential|garage|garages|carport|shed|farm|farm_auxiliary|barn|greenhouse|roof)$/;
const BLOCK_M2 = 250;
// The corners that shape a footprint: a point within `tol` of the line between
// its neighbours is dropped.
function corners(p, tol) {
    const q = p.slice();
    for (let i = 0; q.length > 4 && i < q.length;) {
        const a = q[(i + q.length - 1) % q.length], b = q[i], c = q[(i + 1) % q.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1e-6;
        if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / L < tol) { q.splice(i, 1); i = Math.max(0, i - 1); } else i++;
    }
    return q;
}
const ringArea = (p) => Math.abs(p.reduce((s, v, i) => { const w = p[(i + 1) % p.length]; return s + v[0] * w[1] - w[0] * v[1]; }, 0)) / 2;

function osm(id, bbox) {
    mkdirSync(WORK, { recursive: true });
    const path = join(WORK, `${id}.osm`);
    if (!existsSync(path)) {
        execFileSync('curl', ['-sS', '--fail', '--max-time', '180', '-o', path, `https://api.openstreetmap.org/api/0.6/map?bbox=${bbox.join(',')}`]);
    }
    const xml = readFileSync(path, 'utf8'), nodes = new Map(), ways = [];
    for (const m of xml.matchAll(/<node id="(\d+)"[^>]*?lat="([-\d.]+)" lon="([-\d.]+)"/g)) nodes.set(m[1], [+m[2], +m[3]]);
    for (const m of xml.matchAll(/<way id="(\d+)"[^>]*>([\s\S]*?)<\/way>/g)) {
        const tags = {};
        for (const t of m[2].matchAll(/<tag k="([^"]*)" v="([^"]*)"\s*\/>/g)) tags[t[1]] = t[2];
        ways.push({ id: +m[1], tags, ll: [...m[2].matchAll(/<nd ref="(\d+)"/g)].map((r) => nodes.get(r[1])).filter(Boolean) });
    }
    // A building with a courtyard is a relation: its outer wall counts as one.
    const byId = new Map(ways.map((w) => [String(w.id), w]));
    for (const m of xml.matchAll(/<relation id="\d+"[^>]*>([\s\S]*?)<\/relation>/g)) {
        const tags = {};
        for (const t of m[1].matchAll(/<tag k="([^"]*)" v="([^"]*)"\s*\/>/g)) tags[t[1]] = t[2];
        if (!tags.building) continue;
        for (const q of m[1].matchAll(/<member type="way" ref="(\d+)" role="outer"\/>/g)) { const w = byId.get(q[1]); if (w && !w.tags.building) w.tags = { ...tags, outer: true }; }
    }
    return ways;
}

// The stretches of a line that lie on the ground, cut at its edge.
function clip(line, W, H) {
    const inside = (p) => p[0] >= 0 && p[0] <= W && p[1] >= 0 && p[1] <= H, out = [];
    let run = [];
    for (let i = 0; i < line.length; i++) {
        const a = line[i - 1], b = line[i];
        if (a) {
            const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5));
            let was = inside(a);
            for (let k = 1; k <= n; k++) {
                const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], now = inside(p);
                if (now && !was) run = [p];
                if (!now && was) { if (run.length > 1 || run.length && k > 1) { run.push([a[0] + (b[0] - a[0]) * (k - 1) / n, a[1] + (b[1] - a[1]) * (k - 1) / n]); out.push(run); } run = []; }
                was = now;
            }
        }
        if (inside(b)) run.push(b);
    }
    if (run.length > 1) out.push(run);
    return out;
}
// Whether a flat ring [x, z, …] holds a point.
function within(f, x, z) {
    let on = false;
    for (let k = 0, q = f.length - 2; k < f.length; q = k, k += 2) {
        if ((f[k + 1] > z) !== (f[q + 1] > z) && x < f[k] + (z - f[k + 1]) / (f[q + 1] - f[k + 1]) * (f[q] - f[k])) on = !on;
    }
    return on;
}
// A polygon cut to the ground (Sutherland-Hodgman).
function clipRing(ring, W, H) {
    const cut = (r, side, at, keep) => r.flatMap((p, i) => {
        const q = r[(i + 1) % r.length], a = keep(p[side]), b = keep(q[side]);
        const t = (at - p[side]) / (q[side] - p[side]);
        const x = a !== b ? [[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]] : [];
        return (a ? [p] : []).concat(x);
    });
    let r = cut(ring, 0, 0, (v) => v >= 0);
    if (r.length) r = cut(r, 0, W, (v) => v <= W);
    if (r.length) r = cut(r, 1, 0, (v) => v >= 0);
    if (r.length) r = cut(r, 1, H, (v) => v <= H);
    return r;
}
// The part of a ring where `side` is not negative.
function half(ring, side) {
    return ring.flatMap((p, i) => {
        const q = ring[(i + 1) % ring.length], a = side(p), b = side(q), t = a / (a - b);
        return (a >= 0 ? [p] : []).concat(a >= 0 !== b >= 0 ? [[p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]] : []);
    });
}
// The smallest box round a footprint: middle, length, width, yaw.
function box(p) {
    let best = null;
    for (let i = 0; i < p.length; i++) {
        const q = p[(i + 1) % p.length], a = Math.atan2(q[0] - p[i][0], q[1] - p[i][1]), s = Math.sin(a), c = Math.cos(a);
        const u = p.map((v) => v[0] * s + v[1] * c), w = p.map((v) => v[0] * c - v[1] * s);
        const u0 = Math.min(...u), u1 = Math.max(...u), w0 = Math.min(...w), w1 = Math.max(...w), A = (u1 - u0) * (w1 - w0);
        if (best && A >= best.A) continue;
        const um = (u0 + u1) / 2, wm = (w0 + w1) / 2;
        best = { A, x: um * s + wm * c, z: um * c - wm * s, len: u1 - u0, wid: w1 - w0, yaw: a };
    }
    if (best.wid > best.len) { [best.len, best.wid] = [best.wid, best.len]; best.yaw += Math.PI / 2; }
    return best;
}

function bake(id) {
    const file = join(HERE, '..', 'js', `club-${id}.js`), text = readFileSync(file, 'utf8');
    const at = text.indexOf('var raw = ') + 10, end = text.indexOf('\n', at);
    const raw = JSON.parse(text.slice(at, end).replace(/;\s*$/, '')), F = raw.frame;
    const W = (raw.nx - 1) * raw.d, H = (raw.nz - 1) * raw.d;
    const game = (e, n) => [(F.e - e) / F.m, (n - F.n) / F.m];
    // How far OSM lies off the ground here, in metres [east, north] (recipe → osmShift).
    const [se, sn] = CLUBS[id].osmShift || [0, 0];
    const gx = (ll) => { const [n, e] = Places.toSweref(ll[0], ll[1]); return game(e + se, n + sn); };
    const paths = [], rails = [], fields = [], yards = [], houses = [], blocks = [], crops = [], rocks = [], ways = osm(id, CLUBS[id].bbox);
    const X = EXTRAS[id] || {};
    const flat = (l, r) => l.flatMap((p) => [r(p[0]), r(p[1])]);
    // A field that something stands on (REAL-COURSES.md → "Farmland") is out
    // of bounds: nothing that is played may lie in it.
    const sow = (kind, r, what) => {
        const p = flat(r, r2), hit = (x, z) => within(p, x, z);
        raw.holes.forEach((h) => { if (hit(...h.tee) || hit(...h.green)) throw new Error(`field ${what} covers a tee or green of ${h.n}`); });
        const mown = (raw.fairways || []).filter((d) => hit(d[0], d[1])).length;
        if (mown) console.log(`  field ${what}: ${mown} fairway discs have their middle in it`);
        crops.push({ kind, p });
    };
    for (const w of ways) {
        const t = w.tags, line = w.ll.map(gx);
        if (t.tunnel) continue;
        if (t.railway === 'rail') for (const l of clip(line, W, H)) rails.push(flat(l, r2));
        else if (WIDTH[t.highway] && t.area !== 'yes') {
            const kind = HARD.test(t.surface || '') || /^(motorway|trunk|tertiary|secondary|primary|residential)(_link)?$/.test(t.highway) ? 0 : 1;
            for (const l of clip(line, W, H)) paths.push([r2((+t.width || WIDTH[t.highway]) / F.m), kind, flat(l, r2)]);
        } else if (t.landuse === 'farmland') {
            const r = clipRing(line.slice(0, -1), W, H);
            if (r.length < 3) continue;
            const kind = (CLUBS[id].crops || {})[w.id];
            if (!kind) { fields.push(flat(r, r1)); continue; }
            if (kind === 'pasture') continue;       // grazed: green like the rough, so nothing is laid on it
            const split = SPLITS[w.id];
            if (!split) { sow(kind, r, w.id); continue; }
            const [A, B] = split.line.map((q) => game(...q)), side = (q) => (B[0] - A[0]) * (q[1] - A[1]) - (B[1] - A[1]) * (q[0] - A[0]);
            // The game's x runs west, so left on the map is the negative side.
            [-1, 1].forEach((sg, k) => sow(split.kinds[k], half(r, (q) => side(q) * sg), w.id));
        } else if (t.amenity === 'parking' && X.cars) {
            const r = clipRing(line.slice(0, -1), W, H);
            if (r.length > 2) yards.push(flat(r, r1));
        } else if (CLUBS[id].openWest && /^(cliff|rock)$/.test(t.natural || '')) {
            // Bare rock where the land goes down to the lake.
            for (const l of clip(line, W, H)) rocks.push(flat(l, r2));
        } else if (CLUBS[id].town && t.amenity === 'parking' && line.length > 3) {
            // A car park is a broad strip of asphalt.
            const b = box(line.slice(0, -1)), e = Math.max(0.1, (b.len - b.wid) / 2), s = Math.sin(b.yaw) * e, c = Math.cos(b.yaw) * e;
            if (b.wid * F.m > 8 && b.x > 6 && b.x < W - 6 && b.z > 6 && b.z < H - 6) paths.push([r2(b.wid), 0, [b.x - s, b.z - c, b.x + s, b.z + c].map(r2)]);
        } else if (t.building && t.building !== 'roof' && line.length > 3) {
            const b = box(line.slice(0, -1)), m2 = ringArea(line.slice(0, -1)) * F.m * F.m;
            if (t.outer && !CLUBS[id].town) continue;
            if (CLUBS[id].town && !PLAIN.test(t.building) && m2 > BLOCK_M2) {
                const ring = corners(line.slice(0, -1), 0.25);
                if (ring.every((q) => q[0] > 1 && q[0] < W - 1 && q[1] > 1 && q[1] < H - 1)) { blocks.push([+t['building:levels'] || (m2 > 3000 ? 2 : 1), flat(ring, r2)]); continue; }
            }
            if (b.x < 3 || b.x > W - 3 || b.z < 3 || b.z > H - 3 || b.len * b.wid * F.m * F.m < 12) continue;
            const home = X.homes && b.len * b.wid * F.m * F.m > 60 || /^(detached|terrace|semidetached_house|house|apartments|residential|garage|garages|carport)$/.test(t.building);
            // [x, z, length, width, yaw, 1 for a dwelling]
            houses.push([r2(b.x), r2(b.z), r2(b.len), r2(b.wid), r2(b.yaw), home ? 1 : 0]);
        }
    }
    (FIELDS[id] || []).forEach((f, i) => {
        const r = clipRing(f.p.map((p) => game(...p)), W, H);
        if (r.length > 2) sow(f.kind, r, `FIELDS ${i}`);
    });
    for (const [w, kind, l] of TRACED[id] || []) for (const q of clip(l.map((p) => game(...p)), W, H)) paths.push([r2(w / F.m), kind, flat(q, r2)]);
    // OSM cuts a railway where a bridge starts: put it back together.
    for (let i = 0; i < rails.length; i++) for (let j = 0; j < rails.length; j++) {
        if (i === j || !rails[i] || !rails[j]) continue;
        const a = rails[i], b = rails[j], near = (x, z, u, v) => Math.hypot(x - u, z - v) < 0.1;
        const turned = b.reduce((o, v, k) => (k % 2 ? o : [v, b[k + 1], ...o]), []);
        const next = near(a[a.length - 2], a[a.length - 1], b[0], b[1]) ? b : near(a[a.length - 2], a[a.length - 1], turned[0], turned[1]) ? turned : null;
        if (next) { rails[i] = a.concat(next.slice(2)); rails.splice(j, 1); i = -1; break; }
    }
    const stones = (STONES[id] || []).flatMap((l) => clip(l.map((p) => game(...p)), W, H)).map((l) => flat(l, r2));
    raw.scenery = { paths, rails, fields, houses, stones, stoneTees: CLUBS[id].stoneTees || [] };
    if (X.bridges) raw.scenery.bridges = X.bridges.map(([a, b, w]) => [...game(...a), ...game(...b), w / F.m].map(r2)).filter((q) => q[0] > 0 && q[0] < W && q[1] > 0 && q[1] < H);
    // A path laid over a sharp-edged pond ran on under its solid water: it
    // crosses on planks. Longer than 3 units it is a path along a bank that the
    // map and the scan do not quite agree on.
    if (raw.cutBanks) for (const [w, , l] of paths) {
        const run = [], wet = (x, z, m) => raw.ponds.some((q) => q.some((o) => Math.hypot(o[0] - x, o[1] - z) < o[2] + m));
        const land = () => {
            const [a, b] = [run[0], run[run.length - 1]], laid = raw.scenery.bridges || [];
const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, over = run.filter(([x, z]) => wet(x, z, -0.1)).length;
            // Half a unit of open water at least, and no bridge there already.
            const there = laid.some((q) => { const L = Math.hypot(q[2] - q[0], q[3] - q[1]), t = Math.max(0, Math.min(1, ((mx - q[0]) * (q[2] - q[0]) + (mz - q[1]) * (q[3] - q[1])) / L / L)); return Math.hypot(q[0] + t * (q[2] - q[0]) - mx, q[1] + t * (q[3] - q[1]) - mz) < 1.5; });
            if (over > 5 && Math.hypot(b[0] - a[0], b[1] - a[1]) < 3 && !there)
                raw.scenery.bridges = laid.concat([[...a, ...b, w].map(r2)]);
            run.length = 0;
        };
        for (let i = 0; i + 3 < l.length; i += 2) {
            const n = Math.max(1, Math.ceil(Math.hypot(l[i + 2] - l[i], l[i + 3] - l[i + 1]) / 0.1));
            for (let k = 0; k < n; k++) {
                const x = l[i] + (l[i + 2] - l[i]) * k / n, z = l[i + 1] + (l[i + 3] - l[i + 1]) * k / n;
                if (wet(x, z, 0.35)) run.push([x, z]); else if (run.length) land();
            }
        }
        run.length = 0;
    }
    if (X.decks) raw.scenery.decks = X.decks.map(([e, n, w]) => {
        const [x, z] = game(e, n), [hx, hz, L, W, yaw] = houses.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? b : a));
        // The wall's two ends, the outside on the right of the way between them.
        const k = Math.sign((x - hx) * Math.cos(yaw) - (z - hz) * Math.sin(yaw)), s = Math.sin(yaw), c = Math.cos(yaw), ox = hx + k * c * W / 2, oz = hz - k * s * W / 2;
        return [ox + k * s * L / 2, oz + k * c * L / 2, ox - k * s * L / 2, oz - k * c * L / 2, w / F.m].map(r2);
    });
    const on = ([x, z]) => x > 0 && x < W && z > 0 && z < H;
    if (X.fountains) raw.scenery.fountains = X.fountains.map(([e, n]) => game(e, n).map(r2)).filter(on);
    // Shares in the order of raw.ponds; `at` goes to the nearest one.
    if (X.edging) {
        const share = (raw.ponds || []).map(() => X.edging.all), far = (p, x, z) => Math.min(...p.map((l) => Math.hypot(l[0] - x, l[1] - z) - l[2]));
        for (const [e, n, v] of X.edging.at) {
            const [x, z] = game(e, n), d = raw.ponds.map((p) => far(p, x, z)), k = d.indexOf(Math.min(...d));
            if (d[k] < 2) share[k] = v;
        }
        raw.scenery.edging = share;
    }
    if (X.boards) raw.scenery.boards = X.boards.map(([a, b, h]) => [...game(...a), ...game(...b), h / F.m].map(r2)).filter((q) => on(q) && on(q.slice(2)));
    if (X.beds) raw.scenery.beds = X.beds.map(([a, b, w]) => [...game(...a), ...game(...b), w / F.m].map(r2)).filter((q) => on(q) && on(q.slice(2)));
    if (X.crags) raw.scenery.crags = X.crags.map(([e, n, r]) => [...game(e, n), r / F.m].map(r2));
    if (X.boulders) raw.scenery.boulders = X.boulders.map(([e, n, r]) => [...game(e, n), r / F.m].map(r2));
    // Long grass and bare rock off the photo (trace-kit/land-use.py), and the
    // car park. A stand in the outermost units would hang over the edge.
    const land = join(HERE, 'traces', `${id}-land.json`);
    if (existsSync(land)) {
        const L = JSON.parse(readFileSync(land, 'utf8'));
        for (const k of ['hay', 'rock', 'sand', 'heath', 'reed']) if (L[k]) raw.scenery[k] = L[k].map((l) => clipRing(l.map((p) => game(...p)), W, H)).filter((r) => r.length > 2).map((r) => flat(r, L.coasts ? r1 : r2));
    }
    if (X.woods) raw.scenery.woods = X.woods;      // how many trees the wood off play is filled with
    if (X.meadow) raw.scenery.meadow = 1;      // the long grass is green in the straw, not all straw
    if (yards.length) raw.scenery.yards = yards;
    // What OSM has not got: [E, N, length, width, the way its length runs in
    // degrees from north, look], in metres off the photo.
    const added = (X.buildings || []).map(([e, n, l, w, d, look]) => [...game(e, n), l / F.m, w / F.m, Math.atan2(-Math.sin(d * Math.PI / 180), Math.cos(d * Math.PI / 180))].map(r2).concat(1, look));
    // [E, N, look]: the building there is drawn as `look` (scenery-props.js).
    // A box [E, N, E, N, look] says it for every one in it.
    for (const l of X.looks || []) {
        const [x, z] = game(l[0], l[1]);
        if (l.length > 3) {
            const [x2, z2] = game(l[2], l[3]);
            houses.forEach((h) => { if (h[5] && (h[0] - x) * (h[0] - x2) < 0 && (h[1] - z) * (h[1] - z2) < 0) h[6] = l[4]; });
        } else if (houses.some((h) => Math.hypot(h[0] - x, h[1] - z) < 4)) houses.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? b : a))[6] = l[2];
    }
    houses.push(...added.filter((h) => h[0] > 3 && h[0] < W - 3 && h[1] > 3 && h[1] < H - 3));
    // Single things: [kind, E, N, the way it faces in degrees from north] and, for
    // what is laid out in a row, its length in metres; for cars, [E, N, way].
    // `piers`: [from, to, width] of loose stone in the water; `lilies`: rings of [E, N].
    if (X.piers) raw.scenery.piers = X.piers.map(([a, b, w]) => [...game(...a), ...game(...b), w / F.m].map(r2));
    if (X.lilies) raw.scenery.lilies = X.lilies.map((l) => flat(l.map((p) => game(...p)), r2));
    if (X.props || X.cars) {
        const turn = (d) => r2(Math.atan2(-Math.sin((d || 0) * Math.PI / 180), Math.cos((d || 0) * Math.PI / 180)));
        raw.scenery.props = (X.props || []).concat((X.cars || []).map((c) => ['car', ...c])).map(([k, e, n, d, len]) => [k, ...game(e, n).map(r2), turn(d), ...(len ? [len] : [])]).filter((q) => on(q.slice(1)));
    }
    if (X.oaks) raw.scenery.oaks = X.oaks.map(([e, n, across]) => game(e, n).map(r2).concat(across ? [r2(across / 5.5)] : []));
    if (crops.length) raw.scenery.crops = crops;
    if (blocks.length) raw.scenery.blocks = blocks;
    if (rocks.length) raw.scenery.rocks = rocks;
    if (CLUBS[id].tileRoofs) raw.scenery.tileRoofs = true;
    // Turbines too far out for the ground (`turbines` in the recipe): [x, z, hub, rotor].
    if (CLUBS[id].turbines) raw.scenery.turbines = CLUBS[id].turbines.map(([lat, lon, hub, rotor]) => [...gx([lat, lon]).map(r2), r2(hub / F.m), r2(rotor / 2 / F.m)]);
    writeFileSync(file, text.slice(0, at) + JSON.stringify(raw) + ';' + text.slice(end));
    console.log(`${id}: ${paths.length} paths, ${rails.length} rail lines, ${fields.length} fields, ${crops.length} with a crop, ${houses.length + blocks.length} buildings (${(JSON.stringify(raw.scenery).length / 1024).toFixed(1)} KB)`);
}

const ids = process.argv.slice(2);
if (!ids.length || ids.some((i) => !CLUBS[i])) { console.error('usage: bake-scenery.mjs <club> …'); process.exit(2); }
ids.forEach(bake);
