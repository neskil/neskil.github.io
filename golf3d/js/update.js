/* Is there a newer build than the one this page is running?

   A tab left open for days plays the build it was opened with, and nothing on
   it says so (the owner, 2026-12-23, reported a green as unfixed from a tab
   three hours older than the fix). So the page asks: when it is come back to,
   and every quarter of an hour while it is looked at. The answer is the head
   of the live config.js, which holds G3.VERSION, so there is no second place
   for the version to be written and to go stale.

   What to do about it is game.js's (`syncUpdate`): a button, never a reload
   of its own accord. The round in hand crosses the reload in sessionStorage
   (`keep`, `take`). No DOM in here, so tests.html can run it. */
(function (G3) {
    'use strict';

    var KEEP_KEY = 'loftLinks.updateRound', TRIED_KEY = 'loftLinks.updateTried';
    var EVERY = 15 * 60 * 1000, GAP = 60 * 1000, KEEP_FOR = 10 * 60 * 1000;
    var found = null, lastAsk = -Infinity, told = null;

    function newer(a, b) {
        var x = String(a).split('.'), y = String(b).split('.'), i, d;
        for (i = 0; i < 3; i++) {
            d = (+x[i] || 0) - (+y[i] || 0);
            if (d) return d > 0;
        }
        return false;
    }
    function versionIn(text) {
        var m = /G3\.VERSION\s*=\s*'(\d+\.\d+\.\d+)'/.exec(text || '');
        return m ? m[1] : null;
    }
    function read(key) {
        try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch (e) { return null; }
    }
    function write(key, v) {
        try { sessionStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; }
    }

    function ask() {
        var now = Date.now();
        if (document.hidden || now - lastAsk < GAP || typeof fetch !== 'function') return;
        lastAsk = now;
        // The version stands in the first kilobyte. A server that ignores the range sends it all.
        fetch('js/config.js', { cache: 'no-store', headers: { Range: 'bytes=0-2047' } }).then(function (r) {
            return r.ok ? r.text() : '';
        }).then(function (text) {
            var v = versionIn(text), tried = read(TRIED_KEY);
            if (!v || !newer(v, G3.VERSION)) return;
            // Just reloaded for this one and it did not come: some cache is behind. Not offered in a loop.
            if (tried && tried.v === v && Date.now() - tried.at < KEEP_FOR) return;
            found = v;
            if (told) told(v);
        }).catch(function () { /* offline: ask again another time */ });
    }

    G3.update = {
        newer: newer,
        versionIn: versionIn,
        get found() { return found; },
        watch: function (cb) {
            told = cb;
            document.addEventListener('visibilitychange', ask);
            window.addEventListener('pageshow', ask);
            setInterval(ask, EVERY);
            // The page itself may have come out of a cache.
            setTimeout(ask, 20000);
        },
        /* Reload, carrying `round` across (null for nothing to carry). */
        go: function (round) {
            write(TRIED_KEY, { v: found, at: Date.now() });
            write(KEEP_KEY, { from: G3.VERSION, at: Date.now(), round: round || null });
            location.reload();
        },
        /* What `go` left, once: null unless this page is that reload. */
        take: function () {
            var k = read(KEEP_KEY);
            try { sessionStorage.removeItem(KEEP_KEY); } catch (e) { /* no storage */ }
            return k && Date.now() - k.at < KEEP_FOR ? k : null;
        }
    };
})(window.G3);
