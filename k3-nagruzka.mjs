// node load.mjs <dir with app> <out.json> : one minute of the peak in the real server and the real page, 1280x720.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT);
const [side, out] = process.argv.slice(2), here = path.dirname(fileURLToPath(import.meta.url)), tmp = fs.mkdtempSync(path.join(process.env.TMPDIR ?? '/tmp', 'load-'));
const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(here, 'load-server.mjs')).href, 'server/server.js'], { cwd: path.join(side, 'app'), stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
	env: { PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, NODE_ENV: 'test', VIBE_APP_KEY: '', PORT: '19688', HORDE_RUNS_DIR: tmp + '/runs' } });
const errors = []; child.stderr.on('data', d => { if (/Error|^\s+at /m.test(d)) errors.push(String(d).slice(0, 500)); });
let browser;
try {
	const [{ ready }] = await once(child, 'message'), base = 'http://127.0.0.1:' + ready;
	browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
	const p = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: 'ru-RU', serviceWorkers: 'block' })).newPage();
	p.on('pageerror', e => errors.push(e.stack.slice(0, 500)));
	await p.route('**/*', r => r.request().url().startsWith(base + '/') ? r.continue() : r.abort());
	await p.addInitScript(() => {
		for (const [k, v] of Object.entries({ name: 'Проверка', mode: 'lunch', hero: 'knight', unlockall: '1' })) localStorage.setItem('nh.' + k, v);
		const raf = requestAnimationFrame.bind(window), L = window.__load = { on: false, work: [], gap: [], last: 0 };
		window.requestAnimationFrame = f => raf(t => { const s = performance.now(); f(t); if (L.on) { L.work.push(performance.now() - s); if (L.last) L.gap.push(t - L.last); } L.last = t; });
	});
	await p.goto(base + '/');
	await p.waitForFunction(() => window.__nh?.net.connected && __nh.renderer.sprites.ready);
	await p.locator('#menu-create').click();
	await p.waitForFunction(() => __nh.state.lobby?.code);
	await p.locator('#lobby-start').click();
	await p.waitForFunction(() => __nh.game.running && __nh.game.latest()?.p.length === 8);
	await p.evaluate(() => { const g = __nh.game, own = g.onSnapshot, L = window.__load; L.snap = []; L.tm = []; g.onSnapshot = function (m) { if (L.on) { L.snap.push(performance.now()); L.tm.push(m.tm); } return own.call(this, m); }; });
	await sleep(5000);
	await p.evaluate(() => { __load.on = true; });
	for (let i = 0; i < +(process.env.ROUNDS ?? 15); i++) for (const k of ['KeyD', 'KeyS', 'KeyA', 'KeyW']) { await p.keyboard.down(k); await sleep(1000); await p.keyboard.up(k); if (i === Math.min(7, +(process.env.ROUNDS ?? 15) - 1) && k === 'KeyS') await p.screenshot({ path: out.replace('.json', '.png') }); }
	const page = await p.evaluate(() => {
		__load.on = false;
		const sum = v => { v = v.slice().sort((a, b) => a - b); const q = x => +v[Math.min(v.length - 1, Math.floor(v.length * x))].toFixed(2); return { n: v.length, avg: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2), p50: q(.5), p95: q(.95), p99: q(.99), max: q(1) }; };
		const d = v => v.slice(1).map((x, i) => x - v[i]), step = d(__load.tm);
		return { work: sum(__load.work), frame: sum(__load.gap), longFrames: __load.gap.filter(x => x > 34).length, snapshotGapMs: sum(d(__load.snap)), snapshotStep: sum(step.map(x => x * 1000)), missed: step.filter(x => x > .15).length };
	});
	child.send('sum');
	const [{ tick }] = await once(child, 'message');
	fs.writeFileSync(out, JSON.stringify({ tick, page, errors }, null, 1));
	console.log(path.basename(out), JSON.stringify({ tick, page, errors }));
} finally { await browser?.close(); child.kill(); fs.rmSync(tmp, { recursive: true, force: true }); }
