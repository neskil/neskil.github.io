#!/usr/bin/env node
// node golf3d/tools/bake-course-cards.mjs [--check]
// Render the same first-hole map as the picker, without starting WebGL.
// Only made-up Long courses need this. Real cards use flags.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { withPage } from '../../tools/chrome.mjs';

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

const cards = await withPage(30000, async page => {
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
