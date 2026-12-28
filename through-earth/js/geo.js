// Hole Through the Earth: the geometry and the geography. No DOM, no clock of
// its own; ../tests.html asserts it.
//
// Two frames. "Earth" is fixed to the globe, radius 1: x out of 0N 0E, y out
// of 0N 90E, z out of the North Pole. "Local" is east, north, up where you
// stand. Azimuth is degrees clockwise from true north, dip is degrees below
// the horizon (negative is sky).
import world from '../data/world.js';

export const R_KM = 6371;
export const RAD = Math.PI / 180;
// Outer edges in km from the centre (PREM).
export const LAYERS = [
    { id: 'crust', name: 'crust', r: 6371 },
    { id: 'mantle', name: 'mantle', r: 6346 },
    { id: 'outer', name: 'outer core', r: 3480 },
    { id: 'inner', name: 'inner core', r: 1221 },
];

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const wrap180 = d => ((d + 180) % 360 + 360) % 360 - 180;
export const wrap360 = d => ((d % 360) + 360) % 360;

export function toVec(lat, lon) {
    const c = Math.cos(lat * RAD);
    return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)];
}
export function toLatLon(v) {
    const n = norm(v);
    return { lat: Math.asin(clamp(n[2], -1, 1)) / RAD, lon: Math.atan2(n[1], n[0]) / RAD };
}

/** East, north and up at a place, as Earth vectors. */
export function basisAt(lat, lon) {
    const up = toVec(lat, lon);
    const east = [-Math.sin(lon * RAD), Math.cos(lon * RAD), 0];
    return { east, north: cross(up, east), up };
}
export function localToEarth(b, v) {
    return [0, 1, 2].map(i => b.east[i] * v[0] + b.north[i] * v[1] + b.up[i] * v[2]);
}
export function earthToLocal(b, v) { return [dot(b.east, v), dot(b.north, v), dot(b.up, v)]; }

export function dirOf(az, dip) {
    const c = Math.cos(dip * RAD);
    return [c * Math.sin(az * RAD), c * Math.cos(az * RAD), -Math.sin(dip * RAD)];
}
export function aimOf(v) {
    const n = norm(v);
    return { az: wrap360(Math.atan2(n[0], n[1]) / RAD), dip: -Math.asin(clamp(n[2], -1, 1)) / RAD };
}

/** Where a straight line from the surface comes out again, or null for sky. */
export function through(from, az, dip) {
    if (dip <= 0) return null;
    const b = basisAt(from.lat, from.lon);
    const d = localToEarth(b, dirOf(az, dip));
    const t = -2 * dot(b.up, d);
    return { ...toLatLon(b.up.map((u, i) => u + d[i] * t)), km: t * R_KM };
}
/** Which way to point to look straight at a place. */
export function aimAt(from, to) {
    const b = basisAt(from.lat, from.lon), p = toVec(to.lat, to.lon);
    const v = p.map((x, i) => x - b.up[i]);
    return { ...aimOf(earthToLocal(b, v)), km: Math.hypot(...v) * R_KM };
}
export function groundKm(a, b) {
    const u = toVec(a.lat, a.lon), v = toVec(b.lat, b.lon);
    return R_KM * Math.atan2(Math.hypot(...cross(u, v)), dot(u, v));
}
/** Degrees between two ways of pointing. */
export function angleBetween(a, b) {
    return Math.acos(clamp(dot(dirOf(a.az, a.dip), dirOf(b.az, b.dip)), -1, 1)) / RAD;
}
/** Points along the great circle between two places. */
export function arc(a, b, n = 40) {
    const u = toVec(a.lat, a.lon), v = toVec(b.lat, b.lon);
    const w = Math.acos(clamp(dot(u, v), -1, 1)), s = Math.sin(w);
    if (s < 1e-6) return [u, v];
    return Array.from({ length: n + 1 }, (_, i) => {
        const p = Math.sin((1 - i / n) * w) / s, q = Math.sin(i / n * w) / s;
        return u.map((x, k) => x * p + v[k] * q);
    });
}

/** What the line passes through, in order: [{ id, km }]. */
export function layersAlong(dip) {
    if (dip <= 0) return [];
    const near = R_KM * Math.cos(dip * RAD);
    const half = LAYERS.map(l => l.r > near ? Math.sqrt(l.r * l.r - near * near) : 0);
    const down = LAYERS.map((l, i) => ({ id: l.id, km: half[i] - (half[i + 1] || 0) })).filter(x => x.km > 0.5);
    const deepest = down.pop();
    return [...down, { id: deepest.id, km: deepest.km * 2 }, ...down.slice().reverse()];
}

/** Unit vector to the sun in the Earth frame (good to about a quarter degree). */
export function sunVec(date) {
    const d = date.getTime() / 86400000 + 2440587.5 - 2451545;
    const g = (357.529 + 0.98560028 * d) * RAD;
    const l = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
    const e = 23.439 * RAD;
    const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / RAD;
    const dec = Math.asin(Math.sin(e) * Math.sin(l)) / RAD;
    return toVec(dec, ra - (280.46062 + 360.98564737 * d));
}
export function sunAltitude(p, date) { return Math.asin(clamp(dot(toVec(p.lat, p.lon), sunVec(date)), -1, 1)) / RAD; }
export function lightAt(p, date) {
    const a = sunAltitude(p, date);
    return a > 6 ? 'daylight' : a > -0.8 ? 'low sun' : a > -8 ? 'twilight' : 'night';
}

/** Degrees a compass needle points east of true north. */
export function declination(lat, lon) {
    const y = clamp((90 - lat) / 10, 0, 17.999), x = clamp((wrap180(lon) + 180) / 10, 0, 35.999);
    const j = Math.floor(y), i = Math.floor(x), fx = x - i, fy = y - j;
    const g = (a, b) => world.decl[a * 37 + b] * RAD;
    let s = 0, c = 0;   // averaged as directions, since the grid wraps near the poles
    for (const [a, b, w] of [[j, i, (1 - fx) * (1 - fy)], [j, i + 1, fx * (1 - fy)], [j + 1, i, (1 - fx) * fy], [j + 1, i + 1, fx * fy]]) {
        s += Math.sin(g(a, b)) * w; c += Math.cos(g(a, b)) * w;
    }
    return Math.atan2(s, c) / RAD;
}

// ── Places ──
const RENAME = {
    'United States of America': 'United States', 'Dem. Rep. Congo': 'DR Congo', 'Congo': 'Republic of the Congo',
    'Central African Rep.': 'Central African Republic', 'S. Sudan': 'South Sudan', 'W. Sahara': 'Western Sahara',
    'Dominican Rep.': 'Dominican Republic', 'Eq. Guinea': 'Equatorial Guinea', 'Bosnia and Herz.': 'Bosnia and Herzegovina',
    'Solomon Is.': 'Solomon Islands', 'Falkland Is.': 'Falkland Islands', 'Faeroe Is.': 'Faroe Islands',
    'Fr. Polynesia': 'French Polynesia', 'Fr. S. Antarctic Lands': 'French Southern Lands', 'N. Cyprus': 'Northern Cyprus',
    'S. Geo. and the Is.': 'South Georgia', 'Heard I. and McDonald Is.': 'Heard Island', 'Macedonia': 'North Macedonia',
    'Cabo Verde': 'Cape Verde', 'Côte d\'Ivoire': 'Ivory Coast', 'eSwatini': 'Eswatini',
};
export const COUNTRIES = world.countries.map(([name, rings]) => {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    const pts = rings.map(r => {
        const out = new Float32Array(r.length);
        let x = 0, y = 0;
        for (let i = 0; i < r.length; i += 2) {
            x += r[i]; y += r[i + 1];
            out[i] = x / world.q; out[i + 1] = y / world.q;
            x0 = Math.min(x0, out[i]); x1 = Math.max(x1, out[i]);
            y0 = Math.min(y0, out[i + 1]); y1 = Math.max(y1, out[i + 1]);
        }
        return out;
    });
    return { name: RENAME[name] || name, rings: pts, box: [x0, y0, x1, y1] };
});
export const CITIES = world.cities.map(([name, lat, lon, pop, n, z]) => {
    const country = world.nations[n];
    return { name, lat, lon, pop, country: RENAME[country] || country, zone: world.zones[z], v: toVec(lat, lon) };
});

export function countryAt(lat, lon) {
    for (const c of COUNTRIES) {
        const [x0, y0, x1, y1] = c.box;
        if (lon < x0 || lon > x1 || lat < y0 || lat > y1) continue;
        let inside = false;
        for (const r of c.rings) {
            for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
                if ((r[i + 1] > lat) !== (r[j + 1] > lat)
                    && lon < (r[j] - r[i]) * (lat - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside;
            }
        }
        if (inside) return c.name;
    }
    // The outline is cut open along the date line, so the pole falls outside it.
    return lat < -80 ? 'Antarctica' : null;
}

// Rough boxes, first hit wins: west, south, east, north.
const SEAS = [
    ['Baltic Sea', 10, 53, 30, 66], ['North Sea', -3, 51, 10, 61], ['Black Sea', 27, 40.8, 42, 47],
    ['Caspian Sea', 46, 36, 55, 48], ['Mediterranean Sea', -5.5, 30, 36.5, 46], ['Red Sea', 32, 12.5, 43.5, 30],
    ['Persian Gulf', 47, 24, 56.5, 31], ['Gulf of Mexico', -98, 18, -81.5, 31], ['Caribbean Sea', -88, 9, -60, 21],
    ['Hudson Bay', -95, 51, -77, 64], ['Norwegian Sea', -8, 61, 16, 72], ['Barents Sea', 16, 67, 60, 80],
    ['Bering Sea', 163, 53, 180, 66], ['Bering Sea', -180, 53, -157, 66], ['Sea of Okhotsk', 136, 44, 160, 62],
    ['Sea of Japan', 128, 34.5, 141.5, 51], ['East China Sea', 118, 25, 130, 41], ['South China Sea', 105, 1, 121, 25],
    ['Philippine Sea', 122, 6, 142, 34], ['Bay of Bengal', 80, 6, 98, 23], ['Arabian Sea', 51, 8, 77, 26],
    ['Coral Sea', 142, -26, 165, -9], ['Tasman Sea', 147, -46, 174, -27], ['Great Australian Bight', 117, -39, 141, -31],
];
export function seaAt(lat, lon) {
    lon = wrap180(lon);
    if (lat > 78) return 'Arctic Ocean';
    if (lat < -60) return 'Southern Ocean';
    for (const [n, w, s, e, t] of SEAS) if (lon >= w && lon <= e && lat >= s && lat <= t) return n;
    if (lat > 66) return 'Arctic Ocean';
    if (lat < 25 && lon > 20 && lon < (lat > -8 ? 100 : lat > -10 ? 115 : 147)) return 'Indian Ocean';
    // The Atlantic ends at the Americas: the isthmus north of 9N, Cape Horn south of it.
    const west = lat > 31 ? -100 : lat > 18 ? -98 : lat > 9 ? -84 : -68;
    return (lon > west && lon <= 20) || (lat > 40 && lon > west && lon < 60) ? 'Atlantic Ocean' : 'Pacific Ocean';
}
export function nearestCity(p) {
    const v = toVec(p.lat, p.lon);
    let best = null, d = -2;
    for (const c of CITIES) { const k = dot(v, c.v); if (k > d) { d = k; best = c; } }
    return { city: best, km: groundKm(p, best) };
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compass = az => COMPASS[Math.round(wrap360(az) / 45) % 8];

/** Clock time at a place: its city's zone near one, the sun's elsewhere. */
export function clockAt(p, date, near = nearestCity(p)) {
    if (near.km < 700) {
        try {
            return { text: new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: near.city.zone }).format(date), solar: false };
        } catch (e) { /* an old browser without this zone: use the sun */ }
    }
    const h = wrap360(date.getUTCHours() * 15 + date.getUTCMinutes() / 4 + p.lon) / 15;
    const m = Math.floor(h * 60);
    return { text: String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), solar: true };
}

export function describe(p, date) {
    const near = nearestCity(p), country = countryAt(p.lat, p.lon);
    // The outlines are simplified, so a coastal city can fall just outside its country.
    const land = country || (near.km < 25 ? near.city.country : null);
    return { title: land || seaAt(p.lat, p.lon), land: !!land, near, clock: clockAt(p, date, near), light: lightAt(p, date) };
}

const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export function searchCities(q, n = 6) {
    q = plain(q);
    if (!q) return [];
    return CITIES.map(c => ({ c, k: plain(c.name).startsWith(q) ? 0 : plain(c.country).startsWith(q) ? 1 : plain(c.name).includes(q) ? 2 : 9 }))
        .filter(x => x.k < 9).sort((a, b) => a.k - b.k || b.c.pop - a.c.pop).slice(0, n).map(x => x.c);
}
/** A first guess at where the visitor is: the largest city on their clock. */
export function guessHome(zone) {
    const alias = { 'Asia/Calcutta': 'Asia/Kolkata', 'Europe/Kiev': 'Europe/Kyiv' }[zone] || zone;
    const c = CITIES.find(x => x.zone === zone || x.zone === alias) || CITIES.find(x => x.name === 'Stockholm');
    return { name: c.name, lat: c.lat, lon: c.lon, guessed: true };
}

// ── The game: five places to point at ──
const FAMOUS = ['Tokyo', 'New York', 'Sydney', 'Cairo', 'Rio de Janeiro', 'Cape Town', 'Mumbai', 'Los Angeles', 'Reykjavík',
    'Singapore', 'Beijing', 'Nairobi', 'Buenos Aires', 'Honolulu', 'Bangkok', 'Lima', 'Dubai', 'Anchorage', 'Perth', 'Auckland',
    'Mexico City', 'Lagos', 'Vancouver', 'Havana', 'Kathmandu', 'Ulaanbaatar', 'Seoul', 'Dakar', 'Jakarta', 'Santiago',
    'Moscow', 'Istanbul', 'Madrid', 'London', 'Antananarivo', 'Manila', 'Chicago', 'Bogota', 'Tehran', 'Ushuaia'];
export const TARGETS = FAMOUS.map(n => CITIES.find(c => plain(c.name) === plain(n))).filter(Boolean);
export function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), a | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
export const daySeed = d => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
/** Five places, none next door and no two close together. */
export function deal(from, seed, n = 5) {
    const rnd = mulberry(seed), pool = TARGETS.map(c => [rnd(), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const out = [];
    for (const c of pool) {
        if (out.length === n) break;
        if (groundKm(from, c) > 1200 && out.every(o => groundKm(o, c) > 2500)) out.push(c);
    }
    return out;
}
export function verdict(deg) {
    return deg < 5 ? 'Dead on' : deg < 12 ? 'Very close' : deg < 25 ? 'Not bad' : deg < 50 ? 'Wrong part of the world' : 'Wrong side of the planet';
}
