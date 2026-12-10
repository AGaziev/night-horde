// Frames of #168 in the real client: for each control duo a scene server (pm/control-duo-boss-scene.mjs) — the duo at
// level III against a boss among a thin crowd — on desktop 1280×800 and phone 320×568.
// PLAYWRIGHT_MODULE=/abs/playwright/index.mjs REVIEW_OUTPUT=qa-evidence/168 node pm/control-duo-boss-browser.mjs [duo ids csv]
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'control-duo-boss');
fs.mkdirSync(out, { recursive: true });
const only = process.argv[2]?.split(',') ?? ['spectral', 'crystalchoir', 'resonantshield', 'minefield'];
const SIZES = [[1280, 800, false], [320, 568, true]];
const results = [];
let browser;
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = 34168;
	for (const duo of only) {
		const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'duo168-')), url = `http://127.0.0.1:${++port}`;
		const child = spawn(process.execPath, ['pm/control-duo-boss-scene.mjs'], { cwd: root, stdio: 'ignore',
			env: { ...process.env, DUO: duo, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' } });
		const exited = once(child, 'exit');
		try {
			let ready = false;
			for (let i = 0; i < 100 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			assert.ok(ready, 'scene server is up');
			for (const [width, height, touch] of SIZES) {
				const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
				const page = await context.newPage();
				const errors = [];
				page.on('pageerror', (e) => errors.push(e.message));
				await page.goto(url);
				await page.waitForFunction(() => window.__nh?.net.connected);
				await page.locator('#menu-create').click();
				await page.waitForSelector('#screen-lobby:not([hidden])');
				await page.locator('#lobby-start').click();
				await page.waitForFunction(() => window.__nh?.game.running && window.__nh.game.latest());
				// The hero holds the ground next to the boss; a burst of frames (BURST, default 1) catches the strike landing.
				await wait(3500);
				await page.evaluate(() => { document.getElementById('toasts')?.replaceChildren(); document.querySelectorAll('.banner').forEach((b) => { b.hidden = true; }); });
				const burst = +(process.env.BURST ?? 1);
				let file;
				for (let i = 0; i < burst; i++) {
					file = path.join(out, burst > 1 ? `${duo}-${width}-${i}.png` : `${duo}-${width}.png`);
					await page.screenshot({ path: file });
					await wait(180);
				}
				const bossBar = await page.evaluate(() => !document.getElementById('hud-boss')?.hidden);
				assert.deepEqual(errors, [], `${duo} ${width}: no page errors`);
				results.push({ duo, width, height, file: path.relative(root, file), bossBar });
				await context.close();
			}
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2) + '\n');
	console.log(JSON.stringify(results, null, 1));
} finally { await browser?.close(); }
