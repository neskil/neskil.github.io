/* Laser Forest — finding a laser tile anywhere in Sweden.
 *
 *  - SWEREF 99 TM (EPSG:3006), the grid Lantmäteriet's tiles are cut on, to
 *    and from WGS84, by Lantmäteriet's own Gauss-Krüger formulas. Good to a
 *    millimetre across Sweden, which is far more than a 2.5 km tile needs.
 *  - The tile catalogue: Lantmäteriet's STAC search answers any page (CORS *)
 *    without a login, so finding which tile covers a point costs one POST.
 *    Only downloading the tile needs the Geotorget system account.
 *  - TileMap: a small slippy map on OpenStreetMap tiles to point at a place.
 *    Drag to pan, wheel or pinch to zoom, tap to pick. Small and home-grown
 *    rather than a vendored map library, because picking a point is all it
 *    has to do.
 *
 * The pure parts (projection, search request and reply) need no DOM and are
 * asserted by tests.html. Loaded as window.LaserPlaces.
 */
(function (root) {
    'use strict';

    var STAC_SEARCH = 'https://api.lantmateriet.se/stac-hojd/v1/search';
    var COLLECTION = 'dsm-skoglig-copc';
    var OSM_TILES = 'https://tile.openstreetmap.org/';

    /* ---------- SWEREF 99 TM ---------- */

    var A = 6378137, F = 1 / 298.257222101, LON0 = 15 * Math.PI / 180, K0 = 0.9996, FE = 500000;
    var E2 = F * (2 - F), N1 = F / (2 - F);
    var AR = A / (1 + N1) * (1 + N1 * N1 / 4 + Math.pow(N1, 4) / 64);

    /** WGS84 lat, lon (degrees) to SWEREF 99 TM [north, east] in metres. */
    function toSweref(lat, lon) {
        var n = N1, e2 = E2;
        var a1 = e2, b1 = (5 * e2 * e2 - e2 * e2 * e2) / 6;
        var c1 = (104 * Math.pow(e2, 3) - 45 * Math.pow(e2, 4)) / 120;
        var d1 = 1237 * Math.pow(e2, 4) / 1260;
        var b = [n / 2 - 2 * n * n / 3 + 5 * Math.pow(n, 3) / 16 + 41 * Math.pow(n, 4) / 180,
                 13 * n * n / 48 - 3 * Math.pow(n, 3) / 5 + 557 * Math.pow(n, 4) / 1440,
                 61 * Math.pow(n, 3) / 240 - 103 * Math.pow(n, 4) / 140,
                 49561 * Math.pow(n, 4) / 161280];
        var phi = lat * Math.PI / 180, lam = lon * Math.PI / 180;
        var s = Math.sin(phi), s2 = s * s;
        var phis = phi - s * Math.cos(phi) * (a1 + b1 * s2 + c1 * s2 * s2 + d1 * s2 * s2 * s2);
        var dl = lam - LON0;
        var xi = Math.atan(Math.tan(phis) / Math.cos(dl));
        var eta = atanh(Math.cos(phis) * Math.sin(dl));
        var x = xi, y = eta;
        for (var k = 0; k < 4; k++) {
            var m = 2 * (k + 1);
            x += b[k] * Math.sin(m * xi) * Math.cosh(m * eta);
            y += b[k] * Math.cos(m * xi) * Math.sinh(m * eta);
        }
        return [K0 * AR * x, K0 * AR * y + FE];
    }

    /** SWEREF 99 TM north, east (metres) to WGS84 [lat, lon] in degrees. */
    function toWgs(north, east) {
        var n = N1, e2 = E2;
        var d = [n / 2 - 2 * n * n / 3 + 37 * Math.pow(n, 3) / 96 - Math.pow(n, 4) / 360,
                 n * n / 48 + Math.pow(n, 3) / 15 - 437 * Math.pow(n, 4) / 1440,
                 17 * Math.pow(n, 3) / 480 - 37 * Math.pow(n, 4) / 840,
                 4397 * Math.pow(n, 4) / 161280];
        var as = e2 + e2 * e2 + Math.pow(e2, 3) + Math.pow(e2, 4);
        var bs = -(7 * e2 * e2 + 17 * Math.pow(e2, 3) + 30 * Math.pow(e2, 4)) / 6;
        var cs = (224 * Math.pow(e2, 3) + 889 * Math.pow(e2, 4)) / 120;
        var ds = -(4279 * Math.pow(e2, 4)) / 1260;
        var xi = north / (K0 * AR), eta = (east - FE) / (K0 * AR);
        var xp = xi, ep = eta;
        for (var k = 0; k < 4; k++) {
            var m = 2 * (k + 1);
            xp -= d[k] * Math.sin(m * xi) * Math.cosh(m * eta);
            ep -= d[k] * Math.cos(m * xi) * Math.sinh(m * eta);
        }
        var phis = Math.asin(Math.sin(xp) / Math.cosh(ep));
        var dl = Math.atan(Math.sinh(ep) / Math.cos(xp));
        var s = Math.sin(phis), s2 = s * s;
        var phi = phis + s * Math.cos(phis) * (as + bs * s2 + cs * s2 * s2 + ds * s2 * s2 * s2);
        return [phi * 180 / Math.PI, (LON0 + dl) * 180 / Math.PI];
    }

    function atanh(x) { return 0.5 * Math.log((1 + x) / (1 - x)); }

    /* ---------- the tile catalogue ---------- */

    /** The POST body asking which forest-scan tiles cover a point. */
    function searchBody(lat, lon) {
        return {
            collections: [COLLECTION],
            intersects: { type: 'Point', coordinates: [lon, lat] },
            limit: 10
        };
    }

    /* A STAC reply to tiles, newest scan first. Each: id, url, size (bytes),
     * date ('YYYY-MM-DD'), bbox [west, south, east, north] in degrees. */
    function parseSearch(json) {
        var out = [];
        var feats = (json && json.features) || [];
        for (var i = 0; i < feats.length; i++) {
            var f = feats[i], asset = f.assets && (f.assets.data || firstAsset(f.assets));
            if (!asset || !/\.copc\.laz$/i.test(asset.href || '')) continue;
            var p = f.properties || {};
            out.push({
                id: f.id,
                url: asset.href,
                size: asset['file:size'] || 0,
                date: String(p.datetime || p.start_datetime || '').slice(0, 10),
                bbox: f.bbox || null
            });
        }
        out.sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
        return out;
    }

    function firstAsset(assets) {
        for (var k in assets) if (Object.prototype.hasOwnProperty.call(assets, k)) return assets[k];
        return null;
    }

    /** Tiles covering lat, lon, newest first; [] where nothing was scanned. */
    function findTiles(lat, lon, fetchFn) {
        var f = fetchFn || root.fetch.bind(root);
        return f(STAC_SEARCH, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(searchBody(lat, lon))
        }).then(function (res) {
            if (res.status !== 200) {
                var err = new Error('the tile catalogue answered HTTP ' + res.status);
                err.status = res.status;
                throw err;
            }
            return res.json();
        }).then(parseSearch);
    }

    /* ---------- web mercator ---------- */

    var TILE = 256;

    function project(lat, lon, z) {
        var w = TILE * Math.pow(2, z);
        var s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180);
        return [(lon + 180) / 360 * w, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * w];
    }

    function unproject(x, y, z) {
        var w = TILE * Math.pow(2, z);
        var lon = x / w * 360 - 180;
        var n = Math.PI - 2 * Math.PI * y / w;
        return [180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lon];
    }

    /* ---------- the map ---------- */

    /* opt: lat, lon, zoom, minZoom, maxZoom, onPick(lat, lon), and tileUrl(z, x, y)
     * (OpenStreetMap unless given; the tests pass a blank image). The
     * container must have a size; the map follows it on resize. */
    function TileMap(box, opt) {
        opt = opt || {};
        var self = this;
        this.box = box;
        this.z = opt.zoom || 6;
        this.minZoom = opt.minZoom || 3;
        this.maxZoom = opt.maxZoom || 16;
        this.onPick = opt.onPick || null;
        this.tileUrl = opt.tileUrl || function (z, x, y) { return OSM_TILES + z + '/' + x + '/' + y + '.png'; };
        var c = project(opt.lat || 62, opt.lon || 15, this.z);
        this.cx = c[0];
        this.cy = c[1];
        this.marker = null;
        this.home = null;
        this.footprint = null;
        this.tiles = {};

        box.classList.add('tmap');
        this.layer = document.createElement('div');
        this.layer.className = 'tmap-layer';
        this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        this.svg.setAttribute('class', 'tmap-over');
        var zoom = document.createElement('div');
        zoom.className = 'tmap-zoom';
        zoom.innerHTML = '<button type="button" aria-label="Zoom in">+</button><button type="button" aria-label="Zoom out">−</button>';
        var credit = document.createElement('div');
        credit.className = 'tmap-credit';
        credit.innerHTML = 'Map © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
        box.appendChild(this.layer);
        box.appendChild(this.svg);
        box.appendChild(zoom);
        box.appendChild(credit);
        zoom.children[0].addEventListener('click', function () { self.zoomAt(1); });
        zoom.children[1].addEventListener('click', function () { self.zoomAt(-1); });

        var pts = {}, count = 0, start = null, last = null, moved = 0, pinch = 0;
        function spread() {
            var a = null, b = null;
            for (var k in pts) { if (!a) a = pts[k]; else if (!b) b = pts[k]; }
            return a && b ? { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
        }
        this._down = function (e) {
            if (e.target.closest && e.target.closest('.tmap-zoom, .tmap-credit')) return;
            pts[e.pointerId] = { x: e.clientX, y: e.clientY };
            count++;
            if (count === 1) { start = last = { x: e.clientX, y: e.clientY }; moved = 0; }
            if (count === 2) { var s = spread(); pinch = s ? s.d : 0; }
            try { box.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
            e.preventDefault();
        };
        this._move = function (e) {
            if (!pts[e.pointerId]) return;
            pts[e.pointerId] = { x: e.clientX, y: e.clientY };
            if (count >= 2) {
                var s = spread();
                if (s && pinch > 0) {
                    var r = box.getBoundingClientRect();
                    if (s.d / pinch > 1.6) { self.zoomAt(1, s.x - r.left, s.y - r.top); pinch = s.d; }
                    else if (s.d / pinch < 0.62) { self.zoomAt(-1, s.x - r.left, s.y - r.top); pinch = s.d; }
                }
                moved = 99;
                return;
            }
            var dx = e.clientX - last.x, dy = e.clientY - last.y;
            last = { x: e.clientX, y: e.clientY };
            moved += Math.abs(dx) + Math.abs(dy);
            self.cx -= dx;
            self.cy -= dy;
            self.render();
        };
        this._up = function (e) {
            if (!pts[e.pointerId]) return;
            delete pts[e.pointerId];
            count = Math.max(0, count - 1);
            if (count === 0 && moved < 6 && self.onPick) {
                var r = box.getBoundingClientRect();
                var ll = self.toLatLon(e.clientX - r.left, e.clientY - r.top);
                self.onPick(ll[0], ll[1]);
            }
            if (count < 2) pinch = 0;
        };
        this._wheel = function (e) {
            e.preventDefault();
            var r = box.getBoundingClientRect();
            self._wheelAcc = (self._wheelAcc || 0) + e.deltaY;
            if (Math.abs(self._wheelAcc) >= 60) {
                self.zoomAt(self._wheelAcc < 0 ? 1 : -1, e.clientX - r.left, e.clientY - r.top);
                self._wheelAcc = 0;
            }
        };
        box.addEventListener('pointerdown', this._down);
        box.addEventListener('pointermove', this._move);
        box.addEventListener('pointerup', this._up);
        box.addEventListener('pointercancel', this._up);
        box.addEventListener('wheel', this._wheel, { passive: false });
        if (root.ResizeObserver) {
            this._ro = new root.ResizeObserver(function () { self.render(); });
            this._ro.observe(box);
        }
        this.render();
    }

    TileMap.prototype.size = function () {
        return [this.box.clientWidth || 300, this.box.clientHeight || 240];
    };

    TileMap.prototype.toLatLon = function (px, py) {
        var s = this.size();
        return unproject(this.cx - s[0] / 2 + px, this.cy - s[1] / 2 + py, this.z);
    };

    TileMap.prototype.setView = function (lat, lon, z) {
        if (z !== undefined) this.z = Math.max(this.minZoom, Math.min(this.maxZoom, z));
        var c = project(lat, lon, this.z);
        this.cx = c[0];
        this.cy = c[1];
        this.render();
    };

    /* Zoom one step in (+1) or out (-1), keeping the point under px, py still. */
    TileMap.prototype.zoomAt = function (dir, px, py) {
        var nz = Math.max(this.minZoom, Math.min(this.maxZoom, this.z + dir));
        if (nz === this.z) return;
        var s = this.size();
        if (px === undefined) { px = s[0] / 2; py = s[1] / 2; }
        var ll = this.toLatLon(px, py);
        this.z = nz;
        var p = project(ll[0], ll[1], nz);
        this.cx = p[0] - px + s[0] / 2;
        this.cy = p[1] - py + s[1] / 2;
        this.render();
    };

    TileMap.prototype.setMarker = function (lat, lon) { this.marker = lat === null ? null : [lat, lon]; this.render(); };
    TileMap.prototype.setHome = function (lat, lon, label) { this.home = [lat, lon, label || '']; this.render(); };
    /* bbox: [west, south, east, north] in degrees, or null. */
    TileMap.prototype.setFootprint = function (bbox) { this.footprint = bbox; this.render(); };

    TileMap.prototype.render = function () {
        var s = this.size(), w = s[0], h = s[1], z = this.z;
        var n = Math.pow(2, z), world = TILE * n;
        this.cy = Math.max(h / 2 - TILE, Math.min(world - h / 2 + TILE, this.cy));
        var x0 = this.cx - w / 2, y0 = this.cy - h / 2;
        var want = {};
        for (var ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + h) / TILE); ty++) {
            if (ty < 0 || ty >= n) continue;
            for (var tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + w) / TILE); tx++) {
                var wx = ((tx % n) + n) % n;
                var key = z + '/' + wx + '/' + ty + '/' + tx;
                want[key] = true;
                var img = this.tiles[key];
                if (!img) {
                    img = document.createElement('img');
                    img.alt = '';
                    img.draggable = false;
                    img.decoding = 'async';
                    img.src = this.tileUrl(z, wx, ty);
                    this.layer.appendChild(img);
                    this.tiles[key] = img;
                }
                img.style.transform = 'translate(' + Math.round(tx * TILE - x0) + 'px,' + Math.round(ty * TILE - y0) + 'px)';
            }
        }
        for (var k in this.tiles) {
            if (!want[k]) { this.tiles[k].remove(); delete this.tiles[k]; }
        }

        var svg = '';
        var px = function (lat, lon) { var p = project(lat, lon, z); return [p[0] - x0, p[1] - y0]; };
        if (this.footprint) {
            var b = this.footprint, a = px(b[3], b[0]), c = px(b[1], b[2]);
            svg += '<rect class="tmap-tile" x="' + a[0].toFixed(1) + '" y="' + a[1].toFixed(1) +
                   '" width="' + Math.max(2, c[0] - a[0]).toFixed(1) + '" height="' + Math.max(2, c[1] - a[1]).toFixed(1) + '"/>';
        }
        if (this.home) {
            var hp = px(this.home[0], this.home[1]);
            svg += '<g class="tmap-home" transform="translate(' + hp[0].toFixed(1) + ',' + hp[1].toFixed(1) + ')">' +
                   '<circle r="5"/><text x="8" y="4">' + esc(this.home[2]) + '</text></g>';
        }
        if (this.marker) {
            var mp = px(this.marker[0], this.marker[1]);
            svg += '<g class="tmap-pin" transform="translate(' + mp[0].toFixed(1) + ',' + mp[1].toFixed(1) + ')">' +
                   '<path d="M0 0 C-7 -10 -9 -14 -9 -18 A9 9 0 1 1 9 -18 C9 -14 7 -10 0 0Z"/><circle cy="-18" r="3.4"/></g>';
        }
        this.svg.setAttribute('width', w);
        this.svg.setAttribute('height', h);
        this.svg.innerHTML = svg;
    };

    TileMap.prototype.destroy = function () {
        this.box.removeEventListener('pointerdown', this._down);
        this.box.removeEventListener('pointermove', this._move);
        this.box.removeEventListener('pointerup', this._up);
        this.box.removeEventListener('pointercancel', this._up);
        this.box.removeEventListener('wheel', this._wheel);
        if (this._ro) this._ro.disconnect();
        this.box.innerHTML = '';
        this.tiles = {};
    };

    function esc(s) {
        return String(s).replace(/[&<>"]/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        });
    }

    var api = {
        STAC_SEARCH: STAC_SEARCH,
        COLLECTION: COLLECTION,
        toSweref: toSweref,
        toWgs: toWgs,
        searchBody: searchBody,
        parseSearch: parseSearch,
        findTiles: findTiles,
        project: project,
        unproject: unproject,
        TileMap: TileMap
    };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.LaserPlaces = api;
})(typeof window !== 'undefined' ? window : globalThis);
