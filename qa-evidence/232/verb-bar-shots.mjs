// #232: the verb bar half charged, full and fired (Страж «Рубеж», Звонарь «Колокол») and Ведьма's double, 1280×800 and
// 320×568. PLAYWRIGHT_MODULE=... APP=<app dir> OUT=<dir> node verb-bar-shots.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const here = path.dirname(new URL(import.meta.url).pathname), out = process.env.OUT;
fs.mkdirSync(out, { recursive: true });
const VIEWS = [['desk-1280', { width: 1280, height: 800 }, false], ['phone-320', { width: 320, height: 568 }, true]];
const browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
const report = [];
let port = 34400;
const verbOf = (p) => p.evaluate(() => __nh.game.latest()?.pMap.get(__nh.game.me)?.[__nh.P.verb] ?? null);
const until = async (p, fn, what, ms = 40000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn(await verbOf(p))) return; await wait(50); } throw new Error('timeout: ' + what + ' last ' + JSON.stringify(await verbOf(p)) + ' ' + JSON.stringify(await p.evaluate(() => [__nh.game.me, [...(__nh.game.latest()?.pMap.keys() ?? [])], __nh.P.verb]))); };
const flashed = (p) => p.waitForFunction(() => (__nh.renderer.verbBars?.get(__nh.game.me)?.flashAt ?? -Infinity) > -Infinity, null, { timeout: 20000, polling: 30 });
try {
	for (const hero of (process.env.HEROES ?? 'knight,herald,witch').split(',')) for (const [name, viewport, touch] of VIEWS) {
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bar232-'));
		const child = spawn(process.execPath, [path.join(here, process.env.SCENE_FILE ?? 'verb-bar-scene.mjs')], { env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '', SCENE_HERO: hero }, stdio: 'ignore' });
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
			const shot = async (tag) => { const f = `${name}-bar-${hero}-${tag}.png`; await p.screenshot({ path: path.join(out, f) }); shots.push([tag, f, JSON.stringify(await verbOf(p))]); };
			if (hero === 'witch') {
				await wait(1500);
				await p.keyboard.down('d'); await wait(900); await p.keyboard.down('w'); await wait(900);
				await shot('double');
				await p.keyboard.up('w'); await p.keyboard.up('d');
			} else {
				const half = hero === 'knight' ? (v) => v?.[0] === 1 && v[1] === 6 : (v) => v?.[0] === 20;
				const full = hero === 'knight' ? (v) => v?.[0] === 1 && v[1] === 11 : (v) => v?.[0] === 40;
				await until(p, half, 'half'); await wait(400); await shot('half');
				await until(p, full, 'full'); await wait(450); await shot('full');
				await flashed(p); await wait(120); await shot('fired');
			}
			report.push({ hero, view: name, shots, errors });
			await ctx.close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser.close(); }
fs.writeFileSync(path.join(out, 'report-bar.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
