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

// Wait for the suite's verdict over Chrome's private pipe. A virtual clock
// can outrun a worker or stall after a page has already finished its checks.
export async function suiteDom(url, { timeoutMs, parseSummary }) {
    const browser = spawn(findChrome(), [...BASE_FLAGS, '--remote-debugging-pipe', 'about:blank'],
        { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
    const input = browser.stdio[3], output = browser.stdio[4];
    let sequence = 0, buffer = '', rejectRun;
    const pending = new Map();
    const stopped = new Promise((_, reject) => { rejectRun = reject; });
    browser.on('error', rejectRun);
    browser.once('exit', code => rejectRun(new Error('Chrome closed before suite verdict (' + code + ')')));
    input.on('error', rejectRun);
    output.on('error', rejectRun);
    output.setEncoding('utf8');
    output.on('data', chunk => {
        buffer += chunk;
        let pos;
        while ((pos = buffer.indexOf('\0')) >= 0) {
            const msg = JSON.parse(buffer.slice(0, pos));
            buffer = buffer.slice(pos + 1);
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
    async function read() {
        const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
        await send('Page.navigate', { url }, sessionId);
        const expression = "document.getElementById('summary')?.outerHTML";
        for (;;) {
            const { result } = await send('Runtime.evaluate', { expression }, sessionId);
            if (result.value) {
                const verdict = parseSummary(result.value);
                if (verdict.ok) return result.value;
                // Only a final count is a failure. The initial placeholder
                // has no count. Keep the failure rows for the runner's report.
                if (verdict.failed > 0) {
                    const body = await send('Runtime.evaluate', { expression: 'document.body.outerHTML' }, sessionId);
                    return body.result.value;
                }
            }
            await new Promise(resolve => setTimeout(resolve, 60));
        }
    }
    const timer = setTimeout(() => rejectRun(Object.assign(new Error('suite timeout'), { code: 'ETIMEDOUT' })), timeoutMs);
    try {
        return await Promise.race([read(), stopped]);
    } finally {
        clearTimeout(timer);
        browser.kill();
    }
}
