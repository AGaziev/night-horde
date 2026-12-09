// #344: the level-up with two older duos and Серп 5 + Капканы 5, then the HUD after a pick; 1280×800 and 320×568.
// PLAYWRIGHT_MODULE=... APP=<app dir> TAG=before|after OUT=<dir> node duo-shots.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const here = path.dirname(new URL(import.meta.url).pathname), out = process.env.OUT, TAG = process.env.TAG;
fs.mkdirSync(out, { recursive: true });
const VIEWS = [['desk-1280', { width: 1280, height: 800 }, false], ['phone-320', { width: 320, height: 568 }, true]];
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
const report = [];
let port = 34344 + (TAG === 'after' ? 10 : 0);
try {
	for (const [name, viewport, touch] of VIEWS) {
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duo344-'));
		const child = spawn(process.execPath, [path.join(here, 'duo-scene.mjs')], { env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		const errors = [];
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			if (!ready) throw new Error('server down');
			const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
			const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
			await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
			await p.locator('#menu-name').fill('Анна'); await p.locator('#menu-name').blur();
			await p.locator('#menu-create').click(); await p.waitForFunction(() => __nh.state.lobby?.code);
			await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').click();
			await p.waitForFunction(() => __nh.game.running && __nh.game.offer, null, { timeout: 20000, polling: 50 });
			await wait(900);
			const cards = await p.evaluate(() => __nh.game.offer.cards ?? __nh.game.offer.choices ?? __nh.game.offer);
			await p.screenshot({ path: path.join(out, `${name}-${TAG}-card.png`) });
			const tap = (sel) => (touch ? p.locator(sel).first().tap() : p.locator(sel).first().click());
			await tap('#levelup-cards .card');
			await p.waitForFunction(() => !__nh.game.offer, null, { timeout: 5000 }).catch(() => {});
			await wait(1500);
			const hud = await p.evaluate(() => document.getElementById('hud-weapons')?.innerText);
			await p.screenshot({ path: path.join(out, `${name}-${TAG}-hud.png`) });
			report.push({ view: name, tag: TAG, cards: JSON.stringify(cards).slice(0, 600), hud, errors });
			await ctx.close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser.close(); }
fs.writeFileSync(path.join(out, `report-${TAG}.json`), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report, null, 1));
