#!/usr/bin/env node
// Does the real page still start? A few seconds, for the moment before a push.
//
//   node tools/smoke.mjs golf3d/index.html
//
// Loads the page the visitor gets and fails on a script error, a local file
// that is missing, or a page that never gets going. The harnesses load the
// modules without the page, and a merge can break what is only in the page:
// a script list with a file missing, or two sides that do not fit together.

import { startServer } from './serve.mjs';
import { pageErrors } from './chrome.mjs';

// What "it started" means, page by page.
const READY = {
    'golf3d/index.html': 'window.G3 && G3.game && G3.render && G3.render.state.ready && G3.render.state.holeGroup && G3.render.state.holeGroup.children.length > 0',
};

// And once it has: the menu with a round to go on with, on a mix whose real
// holes are not fetched. It threw there, and every row under it stayed empty.
const THEN = {
    'golf3d/index.html': `(function () {
        G3.update.hold({ course: 'first-nine', hole: 1, turn: 0, scores: [[3]], quest: null });
        document.getElementById('btn-courses').click();
        return ['menu-held-name', 'menu-daily-sub', 'menu-real-eye'].filter(function (id) {
            return !document.getElementById(id).innerHTML;
        }).map(function (id) { return 'menu row left empty: #' + id; }).join(', ');
    })()`,
};

const page = process.argv[2] || 'golf3d/index.html';
const { origin, close } = await startServer();
const started = Date.now();
const errors = await pageErrors(`${origin}/${page}`, { ready: READY[page] || 'document.readyState === "complete"', then: THEN[page] });
await close();
const secs = ((Date.now() - started) / 1000).toFixed(1);
if (errors.length) {
    console.error(`FAIL  ${page} (${secs}s)`);
    for (const e of [...new Set(errors)].slice(0, 10)) console.error(`  ${e}`);
    process.exit(1);
}
console.log(`PASS  ${page} starts clean (${secs}s)`);
