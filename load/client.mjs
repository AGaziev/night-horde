// node client.mjs <app> <cards> <N> [seconds]: the browser of the witch in a team of N. SLOW=4: slower clocks for a busy machine. CPU of a tick and of a frame, traffic, lost snapshots.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import fs from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT);
const [app, CARDS, N, sec = '25'] = process.argv.slice(2), slow = +(process.env.SLOW ?? 1), dir = fs.mkdtempSync(import.meta.dirname + '/run-');
const child = spawn(process.execPath, ['--import', import.meta.dirname + '/server.mjs', 'server/server.js'], { cwd: app, stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
	env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, NODE_ENV: 'test', VIBE_APP_KEY: '', PORT: '19752', HORDE_RUNS_DIR: dir + '/runs', N, CARDS, SLOW: String(slow) } });
const { ready } = (await once(child, 'message'))[0], base = 'http://127.0.0.1:' + ready;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
const kill = setTimeout(() => { console.log('не уложился'); child.kill('SIGKILL'); process.exit(1); }, 400000);
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'ru-RU', serviceWorkers: 'block' }), p = await ctx.newPage(), cdp = await ctx.newCDPSession(p), errors = [];
p.setDefaultTimeout(60000);
p.on('pageerror', e => errors.push(e.message));
await p.addInitScript(() => { for (const [k, v] of Object.entries({ name: 'В1', mode: 'lunch', hero: 'witch', unlockall: '1' })) localStorage.setItem('nh.' + k, v); });
if (slow !== 1) await p.addInitScript(k => {
	const now = performance.now.bind(performance), date = Date.now.bind(Date), d0 = date(), raf = window.requestAnimationFrame.bind(window);
	performance.now = () => now() / k; Date.now = () => Math.round(d0 + (date() - d0) / k); window.requestAnimationFrame = f => raf(t => f(t / k));
	for (const name of ['setTimeout', 'setInterval']) { const own = window[name].bind(window); window[name] = (f, ms = 0, ...a) => own(f, ms * k, ...a); }
}, slow);
let bytes = 0, on = false;
await cdp.send('Network.enable');
cdp.on('Network.webSocketFrameReceived', e => { if (on) bytes += e.response.opcode === 2 ? e.response.payloadData.length * 3 / 4 : e.response.payloadData.length; });
await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
await p.goto(base + '/');
await p.waitForFunction(() => window.__nh?.net.connected && __nh.renderer.sprites.ready);
await p.locator('#menu-create').click();
await p.waitForFunction(() => __nh.state.lobby?.code);
await p.locator('#lobby-start').click();
await p.waitForFunction(() => __nh.game.running && __nh.game.latest()?.p.length);
await sleep(3000 * slow);
await p.evaluate(() => { const m = window.__m = { frames: 0, seen: new Set() }; const g = __nh.game, own = g.onSnapshot; g.onSnapshot = function (s, ...a) { m.seen.add(s.tm); return own.call(this, s, ...a); }; const f = () => { m.frames++; requestAnimationFrame(f); }; f(); });
const metric = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
const a = await metric(); on = true; child.send('begin');
const f0 = await p.evaluate(() => { __m.seen.clear(); return __m.frames; });
let held = '', i = 0; const till = Date.now() + sec * 1000 * slow;
while (Date.now() < till) {
	const keys = ['D', 'DS', 'S', 'SA', 'A', 'AW', 'W', 'WD'][i++ % 8];
	for (const c of held) if (!keys.includes(c)) await p.keyboard.up('Key' + c);
	for (const c of keys) if (!held.includes(c)) await p.keyboard.down('Key' + c);
	held = keys;
	if (i % 8 === 0) await p.keyboard.press('Space');
	await sleep(480 * slow);
}
const res = once(child, 'message'); child.send('end'); on = false;
const b = await metric(), m = await p.evaluate(() => ({ frames: __m.frames, seen: __m.seen.size })), { result } = (await res)[0];
const frames = m.frames - f0;
console.log(JSON.stringify({ side: CARDS.includes('Flight') ? 'новые' : 'прежние', N: +N, ...result, frames, frameCpu: +((b.TaskDuration - a.TaskDuration) * 1000 / frames).toFixed(2), scriptCpu: +((b.ScriptDuration - a.ScriptDuration) * 1000 / frames).toFixed(2),
	kbPerSec: +(bytes / 1024 / result.sec).toFixed(1), bytesPerSnap: Math.round(bytes / result.snaps), got: m.seen, lost: result.snaps - m.seen, errors }));
clearTimeout(kill); child.kill('SIGKILL'); process.exit(0);
