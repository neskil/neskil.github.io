/* Laser scene decode worker: one LAZ chunk in, flat typed arrays out.
 *
 * laz-perf decodes about 1.2 M points a second per thread, so the scene runs
 * a small pool of these instead of stalling the page. Message in:
 *   { job, header, chunk (ArrayBuffer, transferred), count, origin, gpsBase }
 * Message out:
 *   { job, data } with every typed array transferred back, or { job, error }.
 * The first message out, before any job, is { ready: true } or
 * { ready: false, error } once the WebAssembly has (or has not) loaded.
 */
/* global importScripts, createLazPerf, VizCopc */
'use strict';

var VENDOR = '../../vendor/laz-perf/';
// The page starts this worker with its own ?v=, so a new release also
// refetches the reader it imports.
var V = self.location.search || '';
var lazPerf = null;

try {
    importScripts(VENDOR + 'laz-perf.js' + V, 'copc.js' + V);
    createLazPerf({
        locateFile: function (path) { return VENDOR + path; }
    }).then(function (mod) {
        lazPerf = mod;
        self.postMessage({ ready: true });
    }, function (err) {
        self.postMessage({ ready: false, error: String(err && err.message || err) });
    });
} catch (err) {
    self.postMessage({ ready: false, error: String(err && err.message || err) });
}

self.onmessage = function (e) {
    var m = e.data;
    if (!lazPerf) {
        self.postMessage({ job: m.job, error: 'decoder not ready' });
        return;
    }
    try {
        var d = VizCopc.decodeNode(lazPerf, m.header, m.chunk, m.count, m.origin, m.gpsBase);
        var transfer = [d.position.buffer, d.classification.buffer, d.intensity.buffer,
                        d.returns.buffer, d.gps.buffer];
        if (d.rgb) transfer.push(d.rgb.buffer);
        self.postMessage({ job: m.job, data: d }, transfer);
    } catch (err) {
        self.postMessage({ job: m.job, error: String(err && err.message || err) });
    }
};
