// #125: battle with and without the sprite atlas, all 16 enemy types on screen; 1280×800 and 320×568.
// Modes: atlas — normal; none — every sprite sheet and the manifest fail; partial — only sniper, shield, goldshade,
// ghoul and boss sheets fail. Fails on any page or console error.
// PLAYWRIGHT_MODULE=<.../playwright/index.mjs> [CHROME=<chromium binary>] APP=<app dir> OUT=<dir> [TAG=after] node battle-shots.mjs
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const here = path.dirname(new URL(import.meta.url).pathname), out = process.env.OUT, TAG = process.env.TAG || 'after';
fs.mkdirSync(out, { recursive: true });
const VIEWS = [['desk-1280', { width: 1280, height: 800 }, false, 1.4], ['phone-320', { width: 320, height: 568 }, true, 0.55]];
const MODES = ['atlas', 'none', 'partial'];
const PARTIAL = ['sniper', 'shield', 'goldshade', 'ghoul', 'boss'];
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
const report = [];
let port = 34125 + (TAG === 'before' ? 20 : 0), failed = false;
try {
	for (const [name, viewport, touch, zoom] of VIEWS) for (const mode of MODES) {
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fallback125-'));
		const child = spawn(process.execPath, [path.join(here, 'battle-scene.mjs')], { env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		const errors = [], blocked = [];
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			if (!ready) throw new Error('server down');
			const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: 2 });
			const p = await ctx.newPage();
			p.on('pageerror', (e) => errors.push(e.message));
			p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
			if (mode === 'none') await p.route(/\/sprites\/[^/]+\.(png|webp|json)$/, (r) => { blocked.push(r.request().url()); return r.abort(); });
			if (mode === 'partial') await p.route(new RegExp(`/sprites/(${PARTIAL.join('|')})\\.png$`), (r) => { blocked.push(r.request().url()); return r.abort(); });
			await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
			await p.locator('#menu-name').fill('Анна'); await p.locator('#menu-name').blur();
			await p.locator('#menu-create').click(); await p.waitForFunction(() => __nh.state.lobby?.code);
			await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').click();
			await p.waitForFunction(() => __nh.game.running, null, { timeout: 20000 });
			await p.evaluate((z) => { __nh.renderer.baseZoom = z; }, zoom);
			await wait(2500);
			const state = await p.evaluate(async () => {
				const { ENEMY_TYPES } = await import('/shared/content.js');
				const sp = __nh.renderer.sprites;
				return {
					ready: sp.ready,
					atlas: ENEMY_TYPES.filter((t) => sp.get(t)),
					silhouette: ENEMY_TYPES.filter((t) => !sp.get(t) && sp.fallback?.get(t)),
					blank: ENEMY_TYPES.filter((t) => !(sp.visual ? sp.visual(t) : sp.get(t))),
				};
			});
			const file = `${name}-${mode}-${TAG}.png`;
			await p.screenshot({ path: path.join(out, file) });
			const row = { view: name, mode, tag: TAG, file, ...state, blocked: blocked.length, errors };
			report.push(row);
			console.log(JSON.stringify(row));
			if (errors.length) failed = true;
			await ctx.close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally {
	await browser.close();
	fs.writeFileSync(path.join(out, `report-${TAG}.json`), JSON.stringify(report, null, 1) + '\n');
}
if (failed) process.exitCode = 1;
