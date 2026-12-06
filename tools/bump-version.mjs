#!/usr/bin/env node
// Bump a project's cache-busting version everywhere it lives, in one go.
//
//   node tools/bump-version.mjs golf3d            # patch: 1.345.2 → 1.345.3
//   node tools/bump-version.mjs golf3d minor      # 1.345.2 → 1.346.0
//   node tools/bump-version.mjs golf3d 1.350.0    # an exact version
//   node tools/bump-version.mjs golf3d --past 1.346.1
//                                                 # after a merge: patch-bump
//                                                 # above the higher of the two
//
// It writes the source constant (G3.VERSION etc.), every local `?v=` in every
// page tools/versions.mjs lists for the project, and every root index.html link
// into it. Done by hand, one of those was missed again and again — a page left
// serving phones an old build of the same modules. check-site.mjs then proves
// they all agree.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './serve.mjs';
import { VERSIONED, PAGE_ASSET_RE, rootLinkRe } from './versions.mjs';

const SEMVER = /^\d+\.\d+\.\d+$/;
const cmp = (a, b) => {
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
};
const bump = (v, kind) => {
    const [ma, mi, pa] = v.split('.').map(Number);
    return kind === 'minor' ? `${ma}.${mi + 1}.0` : kind === 'major' ? `${ma + 1}.0.0` : `${ma}.${mi}.${pa + 1}`;
};

const [dir, ...rest] = process.argv.slice(2);
const project = VERSIONED.find(p => p.dir === dir);
if (!project) {
    console.error(`usage: node tools/bump-version.mjs <${VERSIONED.map(p => p.dir).join('|')}> [patch|minor|major|X.Y.Z|--past X.Y.Z]`);
    process.exit(2);
}

const read = rel => readFileSync(join(ROOT, rel), 'utf8');
const srcText = read(project.src);
const current = srcText.match(project.re)?.[2];
if (!current || !SEMVER.test(current)) {
    console.error(`could not read a version from ${project.src}`);
    process.exit(1);
}

let next;
const arg = rest[0] || 'patch';
if (arg === '--past') {
    const other = rest[1];
    if (!SEMVER.test(other || '')) { console.error('--past needs a version, e.g. --past 1.346.1'); process.exit(2); }
    next = bump(cmp(current, other) >= 0 ? current : other, rest[2] || 'patch');
} else if (SEMVER.test(arg)) {
    next = arg;
} else if (['patch', 'minor', 'major'].includes(arg)) {
    next = bump(current, arg);
} else {
    console.error(`unknown bump "${arg}"`);
    process.exit(2);
}

const changed = [];
const write = (rel, before, after) => {
    if (after !== before) { writeFileSync(join(ROOT, rel), after); changed.push(rel); }
};

write(project.src, srcText, srcText.replace(project.re, `$1${next}$3`));
for (const page of project.pages) {
    const text = read(page);
    write(page, text, text.replace(PAGE_ASSET_RE, (whole, path) => whole.replace(/\?v=[^"]+"$/, `?v=${next}"`)));
}
const root = read('index.html');
write('index.html', root, root.replace(rootLinkRe(project.dir), `href="${project.dir}/index.html?v=${next}"`));

console.log(`${project.dir}: ${current} → ${next}`);
for (const f of changed) console.log(`  ${f}`);
