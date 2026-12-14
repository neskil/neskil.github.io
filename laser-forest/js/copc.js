/* COPC (Cloud Optimized Point Cloud) reader: pure logic, no DOM, no three.js.
 *
 * A COPC file is a LAS 1.4 file whose points are stored as an octree of
 * independently compressed LAZ chunks, one per node. The header and two
 * VLRs say where the octree's hierarchy pages are; each hierarchy entry says
 * where one node's chunk is and how many points it holds. Reading the root
 * node alone gives a sparse cloud of the whole tile; every deeper level adds
 * points to it (levels are additive, not replacements). That is what lets a
 * viewer show the whole tile in a second and sharpen it as more loads.
 *
 * Everything here reads through a `source`:
 *   { size: bytes, read(offset, length) -> Promise<ArrayBuffer> }
 * so a dropped File and an HTTP range request look the same. Decompression
 * is laz-perf's ChunkDecoder (vendor/laz-perf), handed in by the caller.
 *
 * Spec: https://copc.io (COPC 1.0) and ASPRS LAS 1.4 R15.
 * Loaded by laser-forest/index.html and tests.html as window.VizCopc, and by Node
 * (module.exports) for checks against a real tile outside the repo.
 */
(function (root) {
    'use strict';

    var LAS_SIG = 'LASF';
    // Adjusted standard GPS time is GPS seconds minus 1e9 (LAS 1.4, global
    // encoding bit 0). GPS time started 1980-01-06 and is 18 s ahead of UTC
    // since 2017; the replay clock shows UTC.
    var GPS_EPOCH_MS = Date.UTC(1980, 0, 6);
    var GPS_UTC_LEAP_S = 18;

    function ascii(dv, off, len) {
        var s = '';
        for (var i = 0; i < len; i++) {
            var c = dv.getUint8(off + i);
            if (c === 0) break;
            s += String.fromCharCode(c);
        }
        return s;
    }

    function u64(dv, off) {
        // Offsets and counts here stay well under 2^53.
        return dv.getUint32(off, true) + dv.getUint32(off + 4, true) * 4294967296;
    }

    /* The public header block, LAS 1.4 (375 bytes). Earlier versions are
     * rejected: COPC requires 1.4 and point formats 6–8. */
    function parseHeader(buf) {
        var dv = new DataView(buf);
        if (buf.byteLength < 375 || ascii(dv, 0, 4) !== LAS_SIG) throw new Error('Not a LAS file');
        var major = dv.getUint8(24), minor = dv.getUint8(25);
        if (major !== 1 || minor !== 4) throw new Error('LAS ' + major + '.' + minor + ' is not COPC (needs 1.4)');
        var fmtByte = dv.getUint8(104);
        return {
            version: major + '.' + minor,
            globalEncoding: dv.getUint16(6, true),
            headerSize: dv.getUint16(94, true),
            pointDataOffset: dv.getUint32(96, true),
            vlrCount: dv.getUint32(100, true),
            pointFormat: fmtByte & 0x3f,
            compressed: (fmtByte & 0x80) !== 0,
            pointLength: dv.getUint16(105, true),
            scale: [dv.getFloat64(131, true), dv.getFloat64(139, true), dv.getFloat64(147, true)],
            offset: [dv.getFloat64(155, true), dv.getFloat64(163, true), dv.getFloat64(171, true)],
            max: [dv.getFloat64(179, true), dv.getFloat64(195, true), dv.getFloat64(211, true)],
            min: [dv.getFloat64(187, true), dv.getFloat64(203, true), dv.getFloat64(219, true)],
            evlrOffset: u64(dv, 235),
            evlrCount: dv.getUint32(243, true),
            pointCount: u64(dv, 247)
        };
    }

    /* VLR headers are 54 bytes: reserved(2) userId(16) recordId(2)
     * length(2) description(32), then the payload. `buf` starts at file
     * offset 0 and must reach the point data offset. */
    function parseVlrs(buf, header) {
        var dv = new DataView(buf);
        var out = [], p = header.headerSize;
        for (var i = 0; i < header.vlrCount; i++) {
            if (p + 54 > buf.byteLength) throw new Error('VLRs run past the bytes read');
            var len = dv.getUint16(p + 20, true);
            out.push({
                userId: ascii(dv, p + 2, 16),
                recordId: dv.getUint16(p + 18, true),
                description: ascii(dv, p + 22, 32),
                dataOffset: p + 54,
                length: len
            });
            p += 54 + len;
        }
        return out;
    }

    /* The COPC info VLR (user "copc", record 1, 160 bytes). The octree is a
     * cube: centre ± halfsize on every axis. */
    function parseInfo(dv, off) {
        return {
            center: [dv.getFloat64(off, true), dv.getFloat64(off + 8, true), dv.getFloat64(off + 16, true)],
            halfsize: dv.getFloat64(off + 24, true),
            spacing: dv.getFloat64(off + 32, true),
            rootHierOffset: u64(dv, off + 40),
            rootHierSize: u64(dv, off + 48),
            gpsMin: dv.getFloat64(off + 56, true),
            gpsMax: dv.getFloat64(off + 64, true)
        };
    }

    /* A hierarchy page is a run of 32-byte entries: key (level, x, y, z as
     * int32), offset (uint64), byteSize (int32), pointCount (int32). A count
     * of -1 marks a child page rather than a node; 0 is a node with no
     * points (it exists so its children can). */
    function parsePage(buf) {
        var dv = new DataView(buf);
        var n = Math.floor(buf.byteLength / 32), nodes = [], pages = [];
        for (var i = 0; i < n; i++) {
            var o = i * 32;
            var e = {
                key: [dv.getInt32(o, true), dv.getInt32(o + 4, true), dv.getInt32(o + 8, true), dv.getInt32(o + 12, true)],
                offset: u64(dv, o + 16),
                byteSize: dv.getInt32(o + 24, true),
                pointCount: dv.getInt32(o + 28, true)
            };
            if (e.pointCount === -1) pages.push(e);
            else nodes.push(e);
        }
        return { nodes: nodes, pages: pages };
    }

    function keyId(k) { return k[0] + '-' + k[1] + '-' + k[2] + '-' + k[3]; }

    function parentId(k) {
        return k[0] === 0 ? null : keyId([k[0] - 1, k[1] >> 1, k[2] >> 1, k[3] >> 1]);
    }

    /* A node's box in file coordinates. Level L splits the cube into 2^L
     * cells per axis. */
    function nodeBounds(info, k) {
        var side = info.halfsize * 2 / Math.pow(2, k[0]);
        var x0 = info.center[0] - info.halfsize + k[1] * side;
        var y0 = info.center[1] - info.halfsize + k[2] * side;
        var z0 = info.center[2] - info.halfsize + k[3] * side;
        return { min: [x0, y0, z0], max: [x0 + side, y0 + side, z0 + side], side: side };
    }

    /* Open a COPC source: header, VLRs, and the whole hierarchy (pages are
     * small, so they are read eagerly). Resolves to
     * { header, info, nodes: [entry + id + parent + bounds], wkt }. */
    function open(source) {
        var head = Math.min(source.size || 65536, 65536);
        return source.read(0, head).then(function (buf) {
            var header = parseHeader(buf);
            if (header.pointDataOffset > buf.byteLength) {
                return source.read(0, header.pointDataOffset).then(function (b2) { return [header, b2]; });
            }
            return [header, buf];
        }).then(function (pair) {
            var header = pair[0], buf = pair[1], dv = new DataView(buf);
            var vlrs = parseVlrs(buf, header);
            var copc = vlrs.filter(function (v) { return v.userId === 'copc' && v.recordId === 1; })[0];
            if (!copc || copc !== vlrs[0]) throw new Error('No COPC info VLR first: not a COPC file');
            if (!header.compressed) throw new Error('Points are not LAZ-compressed');
            if (header.pointFormat < 6 || header.pointFormat > 8) {
                throw new Error('Point format ' + header.pointFormat + ' is not COPC (6, 7 or 8)');
            }
            var info = parseInfo(dv, copc.dataOffset);
            var wktVlr = vlrs.filter(function (v) { return v.userId === 'LASF_Projection' && v.recordId === 2112; })[0];
            var wkt = wktVlr ? ascii(dv, wktVlr.dataOffset, wktVlr.length) : '';
            var nodes = [];
            function readPage(offset, size) {
                return source.read(offset, size).then(function (pbuf) {
                    var page = parsePage(pbuf);
                    Array.prototype.push.apply(nodes, page.nodes);
                    return Promise.all(page.pages.map(function (p) { return readPage(p.offset, p.byteSize); }));
                });
            }
            return readPage(info.rootHierOffset, info.rootHierSize).then(function () {
                nodes.forEach(function (n) {
                    n.id = keyId(n.key);
                    n.parent = parentId(n.key);
                    n.bounds = nodeBounds(info, n.key);
                });
                nodes.sort(function (a, b) { return a.key[0] - b.key[0]; });
                return { header: header, info: info, nodes: nodes, wkt: wkt, vlrs: vlrs };
            });
        });
    }

    /* Point record formats 6–8 share their first 30 bytes:
     *   0 X, 4 Y, 8 Z (int32, scaled)   12 intensity (uint16)
     *   14 return number (bits 0–3) | number of returns (bits 4–7)
     *   15 class flags, scanner channel, scan direction, edge of flight line
     *   16 classification   17 user data   18 scan angle (int16, 0.006°)
     *   20 point source id (uint16)   22 GPS time (float64)
     * Format 7 adds RGB at 30 and format 8 NIR at 36; only RGB is kept. */

    /* Decode one node's compressed chunk into flat typed arrays.
     * `origin` is subtracted from x/y/z before they become float32, so a
     * 2.5 km tile keeps centimetre precision. `lazPerf` is the instantiated
     * laz-perf module. */
    function decodeNode(lazPerf, header, chunk, count, origin, gpsBase) {
        var len = header.pointLength;
        var chunkU8 = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
        var inPtr = lazPerf._malloc(chunkU8.byteLength);
        var outPtr = lazPerf._malloc(len);
        var decoder = new lazPerf.ChunkDecoder();
        var out = {
            count: count,
            position: new Float32Array(count * 3),
            classification: new Uint8Array(count),
            intensity: new Uint16Array(count),
            returns: new Uint8Array(count),
            gps: new Float32Array(count),
            rgb: header.pointFormat >= 7 ? new Uint8Array(count * 3) : null
        };
        try {
            lazPerf.HEAPU8.set(chunkU8, inPtr);
            decoder.open(header.pointFormat, len, inPtr);
            var sx = header.scale[0], sy = header.scale[1], sz = header.scale[2];
            var ox = header.offset[0] - origin[0], oy = header.offset[1] - origin[1], oz = header.offset[2] - origin[2];
            var pos = out.position, rgb = out.rgb;
            var heap = null, dv = null;
            for (var i = 0; i < count; i++) {
                decoder.getPoint(outPtr);
                // The heap's buffer is replaced when wasm memory grows, so
                // the view is rebuilt only then, not once per point.
                if (lazPerf.HEAPU8.buffer !== heap) {
                    heap = lazPerf.HEAPU8.buffer;
                    dv = new DataView(heap, outPtr, len);
                }
                pos[i * 3] = dv.getInt32(0, true) * sx + ox;
                pos[i * 3 + 1] = dv.getInt32(4, true) * sy + oy;
                pos[i * 3 + 2] = dv.getInt32(8, true) * sz + oz;
                out.intensity[i] = dv.getUint16(12, true);
                out.returns[i] = dv.getUint8(14);
                out.classification[i] = dv.getUint8(16);
                out.gps[i] = dv.getFloat64(22, true) - gpsBase;
                if (rgb) {
                    // 16-bit colour; keep the high byte.
                    rgb[i * 3] = dv.getUint16(30, true) >> 8;
                    rgb[i * 3 + 1] = dv.getUint16(32, true) >> 8;
                    rgb[i * 3 + 2] = dv.getUint16(34, true) >> 8;
                }
            }
        } finally {
            decoder.delete();
            lazPerf._free(inPtr);
            lazPerf._free(outPtr);
        }
        return out;
    }

    /* Adjusted standard GPS time (seconds) to a JS Date in UTC. */
    function gpsToDate(adjusted) {
        return new Date(GPS_EPOCH_MS + (adjusted + 1e9 - GPS_UTC_LEAP_S) * 1000);
    }

    /* ASPRS standard classes this viewer names. Lantmäteriet's forest scan
     * leaves trees and bushes in class 1 (unclassified) rather than 3–5. */
    var CLASS_NAMES = {
        1: 'Unclassified', 2: 'Ground', 3: 'Low vegetation', 4: 'Medium vegetation',
        5: 'High vegetation', 6: 'Building', 7: 'Noise', 9: 'Water', 17: 'Bridge', 18: 'High noise'
    };

    /* Sources. A File (or Blob) reads by slicing; a URL reads by HTTP range,
     * with an optional Basic login for Lantmäteriet's download server. */
    function fileSource(file) {
        return {
            size: file.size,
            name: file.name || 'tile',
            read: function (offset, length) {
                return file.slice(offset, offset + length).arrayBuffer();
            }
        };
    }

    function basicAuth(user, pass) {
        var s = user + ':' + pass;
        // btoa only takes Latin-1: send the login as UTF-8.
        return 'Basic ' + root.btoa(unescape(encodeURIComponent(s)));
    }

    function urlSource(url, auth, fetchFn) {
        var f = fetchFn || root.fetch.bind(root);
        return {
            size: 0,
            name: url.split('/').pop(),
            read: function (offset, length) {
                var headers = { Range: 'bytes=' + offset + '-' + (offset + length - 1) };
                if (auth) headers.Authorization = auth;
                return f(url, { headers: headers }).then(function (res) {
                    if (res.status === 401 || res.status === 403) {
                        var err = new Error('Lantmäteriet refused the login (' + res.status + ')');
                        err.status = res.status;
                        throw err;
                    }
                    if (res.status !== 206 && res.status !== 200) throw new Error('Download failed: HTTP ' + res.status);
                    return res.arrayBuffer().then(function (buf) {
                        // A server that ignores Range sends the whole file.
                        if (res.status === 200 && buf.byteLength > length) return buf.slice(offset, offset + length);
                        return buf;
                    });
                });
            }
        };
    }

    var api = {
        parseHeader: parseHeader,
        parseVlrs: parseVlrs,
        parseInfo: parseInfo,
        parsePage: parsePage,
        keyId: keyId,
        parentId: parentId,
        nodeBounds: nodeBounds,
        open: open,
        decodeNode: decodeNode,
        gpsToDate: gpsToDate,
        CLASS_NAMES: CLASS_NAMES,
        fileSource: fileSource,
        urlSource: urlSource,
        basicAuth: basicAuth
    };

    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.VizCopc = api;
})(typeof window !== 'undefined' ? window : globalThis);
