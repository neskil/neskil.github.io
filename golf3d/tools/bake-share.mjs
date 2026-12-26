#!/usr/bin/env node
// The page and picture behind a real course's share link.
//
//   node golf3d/tools/bake-share.mjs                  # write the pages, list missing pictures
//   node golf3d/tools/bake-share.mjs --shoot ada      # take a course's picture too (about a minute)
//   node golf3d/tools/bake-share.mjs --check          # exits 1 if a page or picture is missing or stale
//
// A chat app (Messenger, WhatsApp, iMessage) reads a link's preview out of the
// page's own tags and runs no script, and GitHub Pages serves one index.html
// whatever the query string says. So ?course=ada can only ever show the
// game's card. /golf3d/ada/ is a small page with that course's tags, which
// sends a person straight on to ?course=ada. README.md → "Share links".

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { startServer } from '../../tools/serve.mjs';
import { withPage } from '../../tools/chrome.mjs';

const SITE = 'https://neskil.github.io';
const GOLF = new URL('../', import.meta.url);
const PICS = new URL('../../assets/og/golf3d/', import.meta.url);
const W = 1200, H = 630;

/* Where each picture is taken from: the hole (counted within its nine) and
   turntable.html's `card`: units from the cup, units up, degrees round the
   green from the line to the tee. Pick one off a contact sheet:
   turntable.html?course=<id>&tile=420&ratio=0.525&views=card,card2,card3&card=14,4,0;16,5,120;16,5,240 */
const DEFAULT = [1, '14,4,0'];
const CAMERAS = {
    sveg: [1, '16,5,240'],
    tyreso: [1, '16,5,240'],
    'tyreso-back': [1, '16,5,120'],
    bastad: [3, '14,4,0'],
    falsterbo: [5, '14,4,0'],
    landeryd: [2, '14,4,0'],
    'landeryd-classic': [7, '14,4,0'],
    linkoping: [7, '14,4,0'],
    vesterby: [5, '14,4,0'],
    vreta: [7, '14,4,0'],
    omberg: [3, '14,4,0'],
    umea: [2, '14,4,0'],
    loftahammar: [7, '14,4,0'],
    atvidaberg: [4, '14,4,0'],
    appelgarden: [2, '14,4,0'],
    sonnertorp: [1, '16,5,240'],
    vardsberg: [3, '14,4,0'],
    'bastad-back': [1, '14,4,0'],
    'falsterbo-back': [6, '14,4,0'],
    'landeryd-back': [8, '14,4,0'],
    'landeryd-classic-back': [8, '14,4,0'],
    'linkoping-back': [5, '14,4,0'],
    'vesterby-back': [8, '14,4,0'],
    'vreta-back': [9, '16,5,240'],
    'omberg-back': [5, '16,5,240'],
    'umea-back': [9, '14,4,0'],
    'appelgarden-back': [9, '14,4,0'],
    'atvidaberg-back': [9, '14,4,0'],
    'sonnertorp-back': [4, '16,5,240'],
    ada: [4, '16,5,240'],
    'ada-back': [9, '14,4,0'],
    vidbynas: [9, '16,5,240'],
    'vidbynas-back': [1, '14,4,0'],
    'vidbynas-north': [1, '30,9,0'],
    'vidbynas-north-back': [2, '14,4,0'],
    mariestad: [9, '7,2,30', 'mariestad-back'],   // 18's green, for the clubhouse and Vänern
    'mariestad-back': [8, '14,4,0'],
    drottningholm: [9, '14,4,0', 'drottningholm-back'],   // 18's green over the pond, and the yellow clubhouse
    'drottningholm-back': [9, '30,9,0'],
    knistad: [9, '4.2,1.2,46', 'knistad-back'],   // 18's green, for the manor
    'knistad-back': [7, '14,4,0']
};
// The game's own card (assets/og/golf3d.jpg), which every ?course= link shows: --shoot game.
const GAME = { id: 'ada', camera: [3, '14,4,0'], name: 'Rift Golf', line: 'Real Swedish courses and strange worlds' };

/** Every released real course (quality 2 and up), with the words for its card. */
export function shareCourses() {
    const box = { console };
    box.window = box;
    vm.createContext(box);
    for (const name of ['config', 'themes', 'physics', 'courses', 'clubs']) {
        vm.runInContext(readFileSync(new URL(`js/${name}.js`, GOLF), 'utf8'), box);
    }
    const G3 = box.G3, all = G3.COURSES.filter((c) => c.real && G3.realQuality(c) >= 2);
    return all.map((c) => {
        const club = G3.realClub(c.club);
        const nines = all.filter((o) => o.club === c.club);
        // The club's first course stands for the whole club; the others for themselves.
        const whole = nines[0] === c, told = whole ? nines : [c];
        const holes = told.reduce((n, o) => n + G3.holeCount(o), 0);
        const par = told.reduce((n, o) => n + G3.coursePar(o), 0);
        return {
            id: c.id,
            name: !whole ? c.name : club.name + (club.part && !club.name.includes(club.part) ? ' ' + club.part : ''),
            line: `${holes} holes · Par ${par} · ${club.region}`,
            place: club.place
        };
    });
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function pageFor(c) {
    const url = `${SITE}/golf3d/${c.id}/`;
    const title = esc(`Play ${c.name} in 3D | Rift Golf`);
    const text = esc(`${c.line}. ${c.place}. The real course, rebuilt from laser scans of the ground. Free in the browser, and works on a phone.`);
    return `<!DOCTYPE html>
<!-- Written by golf3d/tools/bake-share.mjs: do not edit by hand. -->
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title}</title>
    <meta name="description" content="${text}">
    <link rel="canonical" href="${url}">
    <meta property="og:site_name" content="Rift Golf">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${text}">
    <meta property="og:type" content="website">
    <meta property="og:url" content="${url}">
    <meta property="og:image" content="${SITE}/assets/og/golf3d/${c.id}.jpg">
    <meta property="og:image:type" content="image/jpeg">
    <meta property="og:image:width" content="${W}">
    <meta property="og:image:height" content="${H}">
    <meta property="og:image:alt" content="${esc(`A green at ${c.name} in Rift Golf, with the course around it.`)}">
    <meta name="twitter:card" content="summary_large_image">
    <script>
        // Straight on to the game, with anything else the link said (&hole=3).
        location.replace('../?course=${c.id}' + location.search.replace(/^\\?/, '&') + location.hash);
    </script>
    <script async src="https://www.googletagmanager.com/gtag/js?id=G-9GP823TGLB"></script>
    <style>
        body { background: #1c1f17; color: #f1ead8; font-family: system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; margin: 0; }
        a { color: #d9b45a; }
    </style>
</head>
<body>
    <p><a href="../?course=${c.id}">Play ${esc(c.name)} in Rift Golf</a></p>
</body>
</html>
`;
}

const pageUrl = (c) => new URL(`${c.id}/index.html`, GOLF);
const picUrl = (id) => new URL(`${id}.jpg`, PICS);

/** What is missing or out of date, in words. tools/check-site.mjs asks. */
export function shareProblems(courses = shareCourses()) {
    const out = [];
    for (const c of courses) {
        if (!existsSync(pageUrl(c)) || readFileSync(pageUrl(c), 'utf8') !== pageFor(c)) {
            out.push(`golf3d/${c.id}/ is missing or stale: run node golf3d/tools/bake-share.mjs`);
        }
        if (!existsSync(picUrl(c.id))) {
            out.push(`no preview picture for ${c.id}: run node golf3d/tools/bake-share.mjs --shoot ${c.id}, and look at it`);
        }
    }
    return out;
}

// Runs in the page: the still, with the name on a matte plate, as a JPEG.
function finish(name, line, w, h) {
    window.CARD = null;
    const still = document.querySelector('.tile img');
    const c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = w; c.height = h;
    x.drawImage(still, 0, 0, w, h);
    const big = '700 58px "Barlow Semi Condensed"', small = '600 30px "Barlow Semi Condensed"';
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@600;700&display=swap';
    css.onerror = () => { window.CARD = 'no font'; };
    css.onload = () => Promise.all([document.fonts.load(big, name), document.fonts.load(small, line)]).then((got) => {
        if (!got[0].length || !got[1].length) { window.CARD = 'no font'; return; }
        x.font = big; const a = x.measureText(name).width;
        x.font = small; const b = x.measureText(line).width;
        const pw = Math.max(a, b) + 64, ph = 134, px = 36, py = h - ph - 36;
        x.fillStyle = '#1c1f17'; x.fillRect(px, py, pw, ph);
        x.fillStyle = '#d9b45a'; x.fillRect(px, py, 8, ph);
        x.textBaseline = 'alphabetic';
        x.fillStyle = '#f1ead8'; x.font = big; x.fillText(name, px + 34, py + 66);
        x.fillStyle = '#d9b45a'; x.font = small; x.fillText(line, px + 34, py + 108);
        window.CARD = c.toDataURL('image/jpeg', 0.84);
    }, () => { window.CARD = 'no font'; });
    document.head.appendChild(css);
}

const pause = (ms) => new Promise((go) => setTimeout(go, ms));

async function shoot(origin, course, file, [hole, card, on = course.id] = DEFAULT) {
    const data = await withPage(240000, async (page) => {
        await page.goto(`${origin}/golf3d/turntable.html?course=${on}&hole=${hole}&tile=${W}&ratio=${H / W}&weather=clear&views=card&card=${card}`);
        while (!(await page.evaluate('window.DONE === true'))) await pause(250);
        await page.evaluate(`(${finish})(${JSON.stringify(course.name)}, ${JSON.stringify(course.line)}, ${W}, ${H})`);
        for (;;) {
            const got = await page.evaluate('window.CARD');
            if (got === 'no font') throw new Error('Barlow Semi Condensed did not load, so the plate would be in the wrong type');
            if (got) return got;
            await pause(100);
        }
    });
    mkdirSync(PICS, { recursive: true });
    writeFileSync(file, Buffer.from(data.split(',')[1], 'base64'));
    console.log('Shot', fileURLToPath(file));
}

async function main() {
    const args = process.argv.slice(2), courses = shareCourses();
    if (args[0] === '--check') {
        const bad = shareProblems(courses);
        bad.forEach((b) => console.error(b));
        process.exit(bad.length ? 1 : 0);
    }
    if (args[0] === '--shoot') {
        const { origin, close } = await startServer();
        try {
            for (const id of args.slice(1)) {
                if (id === 'game') { await shoot(origin, GAME, new URL('../golf3d.jpg', PICS), GAME.camera); continue; }
                const c = courses.find((k) => k.id === id);
                if (!c) throw new Error(`"${id}" is not a released real course`);
                await shoot(origin, c, picUrl(id), CAMERAS[id]);
            }
        } finally { await close(); }
    }
    // A page without its picture would be a worse card than none, so it waits for one.
    const ready = courses.filter((c) => existsSync(picUrl(c.id)));
    for (const c of ready) {
        mkdirSync(new URL('./', pageUrl(c)), { recursive: true });
        writeFileSync(pageUrl(c), pageFor(c));
    }
    console.log(ready.length, 'share pages written');
    shareProblems(courses).forEach((b) => console.log(b));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
