// Which way the phone points. The maths is DOM-free and asserted by
// ../tests.html; createAim() at the end is the part that listens.
//
// A view is { right, up, fwd }, three local (east, north, up) unit vectors.
// The phone looks out of its back, so holding it flat looks straight down.
import { RAD, dirOf, aimOf, dot, norm, cross, wrap180 } from './geo.js';

/** W3C deviceorientation angles (degrees) and the screen's turn, as a view. */
export function viewFromDevice(alpha, beta, gamma, screenAngle = 0) {
    const a = alpha * RAD, b = beta * RAD, g = gamma * RAD, s = screenAngle * RAD;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
    // Columns of Rz(alpha) Rx(beta) Ry(gamma): the device's own axes.
    const x = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg];
    const y = [-sa * cb, ca * cb, sb];
    const z = [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg];
    const cs = Math.cos(s), sn = Math.sin(s);
    return { right: x.map((v, i) => v * cs - y[i] * sn), up: x.map((v, i) => v * sn + y[i] * cs), fwd: z.map(v => -v) };
}
/** The same for an upright view towards an azimuth and dip. */
export function viewFromAim(az, dip) {
    const s = Math.sin(dip * RAD), c = Math.cos(dip * RAD), e = Math.sin(az * RAD), n = Math.cos(az * RAD);
    return { right: [n, -e, 0], up: [e * s, n * s, c], fwd: dirOf(az, dip) };
}
/** Turns a view clockwise about the vertical. */
export function turn(view, deg) {
    const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
    const f = v => [v[0] * c + v[1] * s, v[1] * c - v[0] * s, v[2]];
    return { right: f(view.right), up: f(view.up), fwd: f(view.fwd) };
}
/** Moves a view part of the way to another and squares it up again. */
export function ease(from, to, k) {
    if (!from || dot(from.fwd, to.fwd) < -0.5) return to;
    const mix = (a, b) => a.map((v, i) => v + (b[i] - v) * k);
    const fwd = norm(mix(from.fwd, to.fwd));
    const right0 = mix(from.right, to.right);
    const d = dot(right0, fwd);
    const right = norm(right0.map((v, i) => v - fwd[i] * d));
    return { right, fwd, up: cross(right, fwd) };
}

export function createAim({ onSource }) {
    const st = { source: 'drag', az: 150, dip: 52, nudge: 0, decl: 0, view: null, raw: null, relative: false };
    let absolute = false, seen = false, iosOffset = null, timer = 0;

    function onOrient(e) {
        if (e.alpha === null || e.beta === null) return;
        const ios = Number.isFinite(e.webkitCompassHeading);
        const abs = e.type === 'deviceorientationabsolute' || e.absolute === true || ios;
        if (absolute && !abs) return;
        if (abs) absolute = true;
        let alpha = e.alpha;
        if (ios) {
            // The heading is only steady while the phone is not on edge, so the
            // offset is learned there and kept.
            if (e.webkitCompassAccuracy >= 0 && Math.abs(e.beta) < 60 && Math.abs(e.gamma) < 40) {
                const o = wrap180(360 - e.webkitCompassHeading - e.alpha);
                iosOffset = iosOffset === null ? o : iosOffset + wrap180(o - iosOffset) * 0.08;
            }
            alpha += iosOffset || 0;
        }
        const angle = (screen.orientation && screen.orientation.angle) || Number(window.orientation) || 0;
        st.raw = viewFromDevice(alpha, e.beta, e.gamma, angle);
        st.relative = !absolute;
        if (!seen) { seen = true; clearTimeout(timer); st.source = 'motion'; onSource('motion'); }
    }

    return {
        state: st,
        /** Must be called from a tap: iPhones only ask for motion then. */
        async start() {
            const D = window.DeviceOrientationEvent;
            if (!D) return onSource('drag');
            let refused = false;
            if (typeof D.requestPermission === 'function') {
                try { refused = await D.requestPermission() !== 'granted'; } catch (e) { refused = true; }
            }
            // Listened for even after a refusal: some browsers answer the question
            // wrongly and send the events anyway.
            addEventListener('deviceorientationabsolute', onOrient);
            addEventListener('deviceorientation', onOrient);
            timer = setTimeout(() => { if (!seen) onSource(refused ? 'refused' : 'drag'); }, 1200);
        },
        setSource(s) { st.source = s === 'motion' && seen ? 'motion' : 'drag'; onSource(st.source); },
        hasMotion: () => seen,
        /** Finger movement, already in degrees of view. */
        drag(dx, dy) {
            if (st.source === 'motion') { st.nudge = wrap180(st.nudge - dx); return; }
            st.az -= dx / Math.max(0.35, Math.cos(st.dip * RAD));
            st.dip = Math.max(-25, Math.min(89.5, st.dip - dy));
        },
        /** Turns the drag view towards a direction over a few frames. */
        lookAt(az, dip) { st.want = { az, dip: Math.min(89.5, dip) }; },
        cancelLook() { st.want = null; },
        update(dt) {
            if (st.source === 'motion' && st.raw) {
                const to = turn(st.raw, st.nudge + (st.relative ? 0 : st.decl));
                st.view = ease(st.view, to, 1 - Math.exp(-dt / 0.07));
                const a = aimOf(st.view.fwd);
                st.az = a.az; st.dip = a.dip;
            } else {
                if (st.want) {
                    const k = 1 - Math.exp(-dt / 0.28), da = wrap180(st.want.az - st.az), dd = st.want.dip - st.dip;
                    st.az += da * k; st.dip += dd * k;
                    if (Math.abs(da) + Math.abs(dd) < 0.05) st.want = null;
                }
                st.view = viewFromAim(st.az, st.dip);
            }
            return st.view;
        },
    };
}
