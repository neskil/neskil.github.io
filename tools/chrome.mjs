// Finding a headless Chrome, and driving one page with it.
//
// The repo already leans on `chromium --headless` for OG screenshots (see
// README → "Link previews"); this is the same tool pointed at the test pages,
// so CI needs no browser automation library and no lockfile.

import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';

const run = promisify(execFile);

const CANDIDATES = [
    process.env.CHROME,
    process.env.CHROMIUM_BIN,
    '/opt/pw-browsers/chromium',            // this repo's sandboxes
    '/usr/bin/google-chrome',               // GitHub Actions ubuntu images
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    // Windows: standard Chrome and Edge install locations
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA && `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
    process.env.PROGRAMFILES && `${process.env.PROGRAMFILES}\\Google\\Chrome\\Application\\chrome.exe`,
    process.env['PROGRAMFILES(X86)'] && `${process.env['PROGRAMFILES(X86)']}\\Google\\Chrome\\Application\\chrome.exe`,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    process.env['PROGRAMFILES(X86)'] && `${process.env['PROGRAMFILES(X86)']}\\Microsoft\\Edge\\Application\\msedge.exe`,
    process.env.PROGRAMFILES && `${process.env.PROGRAMFILES}\\Microsoft\\Edge\\Application\\msedge.exe`,
].filter(Boolean);

export function findChrome() {
    const found = CANDIDATES.find((p) => existsSync(p));
    if (!found) {
        throw new Error(
            'No Chrome/Chromium found. Set $CHROME to the binary, or install one of:\n  ' +
            CANDIDATES.slice(2).join('\n  ')
        );
    }
    return found;
}

const BASE_FLAGS = [
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    // Software GL, so the WebGL suites compile real shaders on a machine with
    // no graphics hardware. Harmless for the pages that never touch a context.
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--hide-scrollbars',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    '--no-first-run',
    '--disable-extensions',
    // Keep the browser off the network except for the page under test. Chrome
    // otherwise reaches for update and variations endpoints, which is slow on
    // CI and a pile of connection errors in a sandbox with no egress.
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-sync',
    '--metrics-recording-only',
];

/**
 * Load `url` and return its DOM once scripts have settled.
 *
 * `--virtual-time-budget` fast-forwards the page's clock and only then dumps,
 * so a suite that takes 18 real seconds of timers returns in a fraction of
 * that — and, unlike a fixed sleep, a slow suite is not truncated mid-run.
 */
export async function dumpDom(url, { budgetMs = 60000, timeoutMs = 180000 } = {}) {
    const { stdout } = await run(
        findChrome(),
        [...BASE_FLAGS, `--virtual-time-budget=${budgetMs}`, '--dump-dom', url],
        { timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 * 1024 }
    );
    return stdout;
}

// One page in a browser of its own, driven over Chrome's private pipe.
// `use(page)` gets { goto, send, evaluate, on }; the browser is closed when it returns.
export async function withPage(timeoutMs, use) {
    const browser = spawn(findChrome(), [...BASE_FLAGS, '--remote-debugging-pipe', 'about:blank'],
        { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
    const input = browser.stdio[3], output = browser.stdio[4];
    let sequence = 0, buffer = '', rejectRun;
    const pending = new Map(), handlers = new Map();
    const stopped = new Promise((_, reject) => { rejectRun = reject; });
    browser.on('error', rejectRun);
    browser.once('exit', code => rejectRun(new Error('Chrome closed before the page was done (' + code + ')')));
    input.on('error', rejectRun);
    output.on('error', rejectRun);
    output.setEncoding('utf8');
    output.on('data', chunk => {
        buffer += chunk;
        let pos;
        while ((pos = buffer.indexOf('\0')) >= 0) {
            const msg = JSON.parse(buffer.slice(0, pos));
            buffer = buffer.slice(pos + 1);
            if (msg.method) handlers.get(msg.method)?.(msg.params);
            const cb = pending.get(msg.id);
            if (!cb) continue;
            pending.delete(msg.id);
            if (msg.error) rejectRun(new Error(msg.error.message));
            else cb(msg.result);
        }
    });
    function send(method, params, sessionId) {
        return new Promise(resolve => {
            const id = ++sequence;
            pending.set(id, resolve);
            input.write(JSON.stringify({ id, method, params, sessionId }) + '\0');
        });
    }
    async function drive() {
        const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
        return use({
            goto: url => send('Page.navigate', { url }, sessionId),
            send: (method, params = {}) => send(method, params, sessionId),
            evaluate: async expression => (await send('Runtime.evaluate', { expression }, sessionId)).result.value,
            async on(domain, event, fn) {
                handlers.set(domain + '.' + event, fn);
                await send(domain + '.enable', {}, sessionId);
            },
        });
    }
    const timer = setTimeout(() => rejectRun(Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' })), timeoutMs);
    try {
        return await Promise.race([drive(), stopped]);
    } finally {
        clearTimeout(timer);
        browser.kill();
    }
}

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// Wait for the suite's verdict. A virtual clock can outrun a worker or stall
// after a page has already finished its checks.
export async function suiteDom(url, { timeoutMs, parseSummary }) {
    return withPage(timeoutMs, async page => {
        await page.goto(url);
        for (;;) {
            const summary = await page.evaluate("document.getElementById('summary')?.outerHTML");
            if (summary) {
                const verdict = parseSummary(summary);
                if (verdict.ok) return summary;
                // Only a final count is a failure. The initial placeholder
                // has no count. Keep the failure rows for the runner's report.
                if (verdict.failed > 0) return page.evaluate('document.body.outerHTML');
            }
            await pause(60);
        }
    });
}

/**
 * Load a real page until `ready` (an expression) is true, run `then` (another,
 * whose answer is an error unless it is empty) if there is one, give it `settleMs`
 * more, and return every script error and every local file it failed to get.
 */
export async function pageErrors(url, { ready, then, settleMs = 1500, timeoutMs = 60000 }) {
    const errors = [], origin = new URL(url).origin;
    try {
        await withPage(timeoutMs, async page => {
            await page.on('Runtime', 'exceptionThrown', ({ exceptionDetails: d }) =>
                errors.push((d.exception?.description || d.text).split('\n').slice(0, 2).join(' ')));
            await page.on('Network', 'responseReceived', ({ response: r }) => {
                if (r.status >= 400 && r.url.startsWith(origin)) errors.push(`${r.status} ${r.url.slice(origin.length)}`);
            });
            await page.goto(url);
            while (!(await page.evaluate(ready))) {
                if (errors.length) { await pause(500); return; }
                await pause(100);
            }
            const wrong = then && await page.evaluate(then);
            if (wrong) errors.push(wrong);
            await pause(settleMs);
        });
    } catch (err) {
        errors.push(err.code === 'ETIMEDOUT' ? `never became ready (${ready})` : err.message);
    }
    return errors;
}
