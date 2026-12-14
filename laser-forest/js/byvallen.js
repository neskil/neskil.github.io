/* Svegs GK at Byvallen: the nine holes, and the reader for the baked model
 * (data/byvallen.bin, made by tools/bake-byvallen.mjs from Lantmäteriet's
 * laser scan). Pure logic, no DOM, no three.js; asserted by tests.html.
 *
 * Tees and greens are SWEREF 99 TM picks off Lantmäteriet's Min Karta (the
 * owner's survey for Rift Golf, golf3d/COURSE-FIELDWORK.md): north, east in
 * metres: the yellow tee and the green centre of each hole. Pars as in
 * golf3d/js/courses.js.
 */
(function (root) {
    'use strict';

    var HOLES = [
        { n: 1, par: 4, tee: [6876750, 471859], green: [6877013, 471751] },
        { n: 2, par: 3, tee: [6877038, 471749], green: [6877123, 471817] },
        { n: 3, par: 5, tee: [6877146, 471799], green: [6877320, 472271] },
        { n: 4, par: 4, tee: [6877284, 472303], green: [6877207, 472010] },
        { n: 5, par: 3, tee: [6877145, 472016], green: [6877084, 471873] },
        { n: 6, par: 5, tee: [6877006, 471877], green: [6877162, 472264] },
        { n: 7, par: 4, tee: [6877106, 472178], green: [6876877, 471916] },
        { n: 8, par: 4, tee: [6876893, 471991], green: [6877052, 472228] },
        { n: 9, par: 4, tee: [6876978, 472224], green: [6876777, 471948] }
    ];

    var ATTRIBUTION = 'Laserdata Nedladdning, skog © Lantmäteriet, processed, CC BY 4.0';

    /* Read a byvallen-1 file (layout in tools/bake-byvallen.mjs). Returns
     * { meta, n, height: Float32Array metres above meta.zBase,
     *   strength: Float32Array 0..1, water: Uint8Array 0/1,
     *   trees: { count, x, y, h, crown, strength } } where x and y are
     * metres east and north of the square's south-west corner. */
    function parse(buf) {
        var dv = new DataView(buf);
        var jl = dv.getUint32(0, true);
        var bytes = new Uint8Array(buf, 4, jl);
        var text = '';
        for (var i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
        var meta = JSON.parse(decodeURIComponent(escape(text)));
        if (meta.format !== 'byvallen-1') throw new Error('Unknown model format ' + meta.format);
        var o = 4 + jl;
        o += (4 - (o % 4)) % 4;
        var n = meta.n, nn = n * n;
        if (buf.byteLength < o + nn * 3 + meta.trees * 8) throw new Error('Model file is cut short');
        var q = new Uint16Array(buf, o, nn);
        o += nn * 2;
        var s = new Uint8Array(buf, o, nn);
        o += nn;
        var height = new Float32Array(nn), strength = new Float32Array(nn), water = new Uint8Array(nn);
        var k2m = meta.zRange / 65535;
        for (var k = 0; k < nn; k++) {
            height[k] = q[k] * k2m;
            if (s[k] === 255) { water[k] = 1; strength[k] = 0; }
            else strength[k] = s[k] / 254;
        }
        var t = meta.trees;
        var trees = {
            count: t,
            x: new Float32Array(t), y: new Float32Array(t), h: new Float32Array(t),
            crown: new Float32Array(t), strength: new Float32Array(t)
        };
        for (var j = 0; j < t; j++) {
            var p = o + j * 8;
            trees.x[j] = dv.getUint16(p, true) / 10;
            trees.y[j] = dv.getUint16(p + 2, true) / 10;
            trees.h[j] = dv.getUint16(p + 4, true) / 100;
            trees.crown[j] = dv.getUint8(p + 6) / 10;
            trees.strength[j] = dv.getUint8(p + 7) / 255;
        }
        return { meta: meta, n: n, height: height, strength: strength, water: water, trees: trees };
    }

    /* Ground height (metres above zBase) at x, y metres into the square,
     * bilinear between cell centres. */
    function groundAt(model, x, y) {
        var n = model.n, c = model.meta.cell;
        var u = x / c - 0.5, v = y / c - 0.5;
        if (u < 0) u = 0; if (v < 0) v = 0;
        if (u > n - 1) u = n - 1; if (v > n - 1) v = n - 1;
        var x0 = Math.floor(u), y0 = Math.floor(v);
        var x1 = Math.min(n - 1, x0 + 1), y1 = Math.min(n - 1, y0 + 1);
        var fx = u - x0, fy = v - y0, h = model.height;
        return (h[y0 * n + x0] * (1 - fx) + h[y0 * n + x1] * fx) * (1 - fy) +
               (h[y1 * n + x0] * (1 - fx) + h[y1 * n + x1] * fx) * fy;
    }

    var api = { HOLES: HOLES, ATTRIBUTION: ATTRIBUTION, parse: parse, groundAt: groundAt };

    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.VizByvallen = api;
})(typeof window !== 'undefined' ? window : globalThis);
