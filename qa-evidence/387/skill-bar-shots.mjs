// #387: the verb gauge under the hp bar of all 8 heroes in a fight (the player is Копейщица, 7 bots), 1280×800 and
// 320×568: right after her dash (the gauge refills, refunds jump it), and ready again. report.json — every hero's fill.
// PLAYWRIGHT_MODULE=... APP=<app dir> OUT=<dir> node skill-bar-shots.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const here = path.dirname(new URL(import.meta.url).pathname), out = process.env.OUT;
fs.mkdirSync(out, { recursive: true });
const VIEWS = [['desk-1280', { width: 1280, height: 800 }, false], ['phone-320', { width: 320, height: 568 }, true]];
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
const report = [];
let port = 34870;
const bars = (p) => p.evaluate(() => [...(__nh.renderer.verbBars ?? new Map())].map(([pid, s]) => [__nh.game.meta(pid)?.hero, Math.round(s.frac * 100) / 100]));
try {
	for (const [name, viewport, touch] of VIEWS) {
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bar387-'));
		const child = spawn(process.execPath, [path.join(here, 'skill-bar-scene.mjs')], { env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		const errors = [], shots = [];
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			if (!ready) throw new Error('server down');
			const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
			const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
			await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
			await p.locator('#menu-name').fill('Анна'); await p.locator('#menu-name').blur();
			await p.locator('#menu-create').click(); await p.waitForFunction(() => __nh.state.lobby?.code);
			await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await (touch ? p.locator('#lobby-start').tap() : p.locator('#lobby-start').click());
			await p.waitForFunction(() => __nh.game.running, null, { timeout: 20000 });
			const shot = async (tag) => {
				const f = `${name}-${tag}.png`; await p.screenshot({ path: path.join(out, f) });
				const b = await bars(p); shots.push({ tag, file: f, bars: b });
				if (!touch) { const c = `${name}-${tag}-crop.png`; await p.screenshot({ path: path.join(out, c), clip: { x: 640 - 400, y: 400 - 220, width: 640, height: 440 } }); }
			};
			await wait(3500);
			await shot('before-dash');
			await p.evaluate(() => __nh.input.onDash());
			await p.waitForFunction(() => __nh.game.dashReadyAt > __nh.game.view.tm, null, { timeout: 5000, polling: 50 });
			await wait(1800);
			await shot('dash-recharge');
			await p.waitForFunction(() => __nh.game.dashReadyAt <= __nh.game.view.tm, null, { timeout: 20000, polling: 100 });
			await wait(300);
			await shot('dash-ready');
			report.push({ view: name, shots, errors });
			await ctx.close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser.close(); }
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 1) + '\n');
console.log(JSON.stringify(report, null, 1));
