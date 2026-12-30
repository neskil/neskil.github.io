#!/usr/bin/env node
// node golf3d/tools/bake-course-cards.mjs [--real] [--check]
// Bake opening-hole maps, or use a custom still or share picture for each club.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { withPage } from '../../tools/chrome.mjs';
import { shareCourses } from './bake-share.mjs';

const out = new URL('../assets/course-cards/', import.meta.url);
const check = process.argv.includes('--check');

// Match .world-sky (16:10), at twice the usual phone card width.
function renderCards() {
    const images = {};
    for (const c of G3.COURSES) {
        if (c.group === 'long' && !c.real) {
            const hole = c.holes[0];
            const canvas = G3.minimap.render(hole, 352, 220, hole.theme || G3.themeOf(c, 0), 2);
            images[c.id] = canvas.toDataURL('image/webp', 0.96);
        }
    }
    return JSON.stringify(images);
}

// bake-share.mjs puts the title plate at y=460 on a 1200 × 630 still.
// Frame a 16:10 view above it (or to its right at Tyresö).
async function realCard(src, crop) {
    const still = new Image();
    still.src = src;
    await still.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 352;
    canvas.height = 220;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = 'contrast(1.1) saturate(1.18)';
    if (crop) {
        const [left, top = 0] = crop;
        ctx.drawImage(still, left, top, 720, 450, 0, 0, canvas.width, canvas.height);
    } else {
        ctx.drawImage(still, 0, 0, canvas.width, canvas.height);
    }
    return canvas.toDataURL('image/webp', 0.84);
}

async function realCards(page) {
    const images = {};
    const crops = {
        tyreso: [480, 175], 'tyreso-back': [350], 'atvidaberg-back': [410],
        'omberg-back': [440], omberg: [0], loftahammar: [50],
        'landeryd-back': [370], 'mariestad-back': [390], 'appelgarden-back': [160]
    };
    for (const { id } of shareCourses()) {
        // A dedicated 16:10 turntable shot has no title plate to crop off.
        const shot = new URL('./course-views/' + id + '.jpg', import.meta.url);
        const crop = existsSync(shot) ? null : crops[id] || [240];
        const file = crop ? new URL('../../assets/og/golf3d/' + id + '.jpg', import.meta.url) : shot;
        const src = 'data:image/jpeg;base64,' + readFileSync(file).toString('base64');
        const { result, exceptionDetails } = await page.send('Runtime.evaluate', {
            expression: `(${realCard})('${src}', ${JSON.stringify(crop)})`,
            awaitPromise: true, returnByValue: true
        });
        if (exceptionDetails) throw new Error('Could not render ' + id + ': ' + result.description);
        images[id] = result.value;
    }
    return images;
}

const cards = await withPage(30000, async page => {
    if (process.argv.includes('--real')) return realCards(page);
    for (const name of ['config', 'themes', 'physics', 'courses', 'minimap']) {
        const source = readFileSync(new URL('../js/' + name + '.js', import.meta.url), 'utf8');
        if (!await page.evaluate(source + '\ntrue')) throw new Error('Could not load ' + name);
    }
    const result = await page.evaluate(`(${renderCards})()`);
    if (!result) throw new Error('Could not render course cards in Chromium');
    return JSON.parse(result);
});

if (!Object.keys(cards).length) throw new Error('No Long cards found');
if (!check) mkdirSync(out, { recursive: true });
let bytes = 0;
for (const [id, url] of Object.entries(cards)) {
    if (!/^[a-z0-9-]+$/.test(id) || !url.startsWith('data:image/webp;base64,')) throw new Error('Invalid card ' + id);
    const file = new URL(id + '.webp', out);
    const data = Buffer.from(url.split(',')[1], 'base64');
    bytes += data.length;
    if (existsSync(file) && readFileSync(file).equals(data)) continue;
    if (check) {
        console.error('Missing or changed card:', id);
        process.exitCode = 1;
    } else {
        writeFileSync(file, data);
        console.log('Updated', id);
    }
}
console.log(Object.keys(cards).length, 'course cards,', bytes, 'bytes');
