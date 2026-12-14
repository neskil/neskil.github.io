// Where each versioned project keeps its cache-busting version — the one list
// that tools/check-site.mjs checks and tools/bump-version.mjs writes, so the
// two can never disagree about which pages count.
//
// Each project has one source constant, the pages whose local <script>/<link>
// tags carry `?v=<version>`, and the root index.html links into it
// (`<dir>/index.html?v=<version>`, every one of them — golf3d has two).
// A new page that loads a project's modules goes in `pages` on the commit that
// adds it; check-site then holds it to the same version as the rest.

export const VERSIONED = [
    {
        dir: 'cargo-lander',
        src: 'cargo-lander/game/game.js',
        re: /((?:CargoGame\.|static\s+)VERSION\s*=\s*['"])([^'"]+)(['"])/,
        pages: ['cargo-lander/index.html', 'cargo-lander/level-editor.html', 'cargo-lander/tests.html'],
    },
    {
        dir: 'golf',
        src: 'golf/js/config.js',
        re: /(GOLF\.VERSION\s*=\s*['"])([^'"]+)(['"])/,
        pages: ['golf/index.html', 'golf/level-editor.html'],
    },
    {
        dir: 'golf3d',
        src: 'golf3d/js/config.js',
        re: /(G3\.VERSION\s*=\s*['"])([^'"]+)(['"])/,
        pages: ['golf3d/index.html', 'golf3d/level-editor.html', 'golf3d/turntable.html', 'golf3d/hole-lab.html'],
    },
    {
        dir: 'laser-forest',
        src: 'laser-forest/js/shell.js',
        re: /(LaserApp\.VERSION\s*=\s*['"])([^'"]+)(['"])/,
        pages: ['laser-forest/index.html'],
    },
];

/** Local .js/.mjs/.css references carrying a ?v= string: [whole, path, version]. */
export const PAGE_ASSET_RE = /(?:href|src)="([^"?]+\.(?:m?js|css))\?v=([^"]+)"/g;

/** The root index.html's links into a project: [whole, version]. */
export function rootLinkRe(dir) {
    return new RegExp(`href="${dir}/index\\.html\\?v=([^"]+)"`, 'g');
}
