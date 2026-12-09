// Frames of #122 in the real client: a mid-night crowd with Snipers («Трубач») and Shieldbearers («Щитоносец») from
// pm/bugler-shield-scene.mjs, desktop 1280×800 and phone 320×568 (DPR 2), effects `full` and `lite`, plus close-ups of
// the nearest Sniper and Shieldbearer with a thin ring of the game radius r drawn over the frame (review only: the
// ring is a screenshot overlay, not part of the game) to compare the visible body with the actual hit zone.
// PLAYWRIGHT_MODULE=/abs/node_modules/playwright/index.mjs REVIEW_OUTPUT=/tmp/horde-122 node pm/bugler-shield-browser.mjs [tag]
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'horde-122');
const tag = process.argv[2] ?? 'after';
fs.mkdirSync(out, { recursive: true });
const SIZES = [[1280, 800, false], [320, 568, true]];
const port = +(process.env.REVIEW_PORT ?? 34761), url = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'horde-122-'));
const child = spawn(process.execPath, ['pm/bugler-shield-scene.mjs'], { cwd: root, stdio: 'ignore',
	env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' } });
const exited = once(child, 'exit');
const results = [];
let browser;
try {
	let ready = false;
	for (let i = 0; i < 100 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'scene server is up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [width, height, touch] of SIZES) {
		const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 2 });
		const page = await context.newPage();
		const errors = [];
		page.on('pageerror', (e) => errors.push(e.message));
		await page.goto(url);
		await page.waitForFunction(() => window.__nh?.net.connected);
		await page.locator('#menu-create').click();
		await page.waitForSelector('#screen-lobby:not([hidden])');
		await page.locator('#lobby-start').click();
		await page.waitForFunction(() => window.__nh?.game.running && window.__nh.game.latest());
		await page.evaluate(() => window.__nh.renderer.dprCtl?.lock?.(2));
		// Let the crowd gather and the specials take their places (Sniper at range, Shieldbearer close).
		await wait(5000);
		// Snipers keep 350–450 px away, beyond a phone's half-width: wait until both kinds are on screen at once.
		const kinds = await page.evaluate(async () => {
			const c = await import('/shared/content.js');
			return [c.ENEMY_TYPES.indexOf('sniper'), c.ENEMY_TYPES.indexOf('shield')];
		});
		const both = await page.waitForFunction((kinds) => {
			const { game, renderer } = window.__nh, b = game.view.b, p = { x: 0, y: 0 }, s = { x: 0, y: 0 }, seen = new Set();
			for (let i = 0; i < b.e.length; i += 6) {
				if (!kinds.includes(b.e[i + 1]) || !game.enemyPos(b.e[i], p)) continue;
				renderer.toScreen(p.x, p.y, s);
				if (s.x > 60 && s.y > 80 && s.x < renderer.w - 60 && s.y < renderer.h - 40) seen.add(b.e[i + 1]);
			}
			return seen.size === kinds.length;
		}, kinds, { timeout: 20000, polling: 200 }).then(() => true, () => false);
		for (const effects of ['full', 'lite']) {
			await page.evaluate((fx) => window.__nh.game.setVisual({ ...window.__nh.game.visual, effects: fx }), effects);
			await wait(700);
			const file = path.join(out, `${tag}-crowd-${effects}-${width}.png`);
			await page.screenshot({ path: file });
			results.push({ tag, width, height, effects, file, both });
		}
		// Close-ups: nearest on-screen Sniper and Shieldbearer, ring of radius r over the body centre.
		const shared = await page.evaluate(async () => {
			const c = await import('/shared/content.js');
			return { types: c.ENEMY_TYPES, r: Object.fromEntries(Object.entries(c.ENEMIES).map(([k, v]) => [k, v.r])) };
		});
		for (const type of ['sniper', 'shield']) {
			const ti = shared.types.indexOf(type);
			const spot = await page.evaluate(({ ti, r }) => {
				const { game, renderer } = window.__nh, b = game.view.b, E = 6, p = { x: 0, y: 0 }, s = { x: 0, y: 0 };
				let best = null;
				for (let i = 0; i < b.e.length; i += E) {
					if (b.e[i + 1] !== ti || !game.enemyPos(b.e[i], p)) continue;
					renderer.toScreen(p.x, p.y, s);
					if (s.x < 60 || s.y < 80 || s.x > renderer.w - 60 || s.y > renderer.h - 40) continue;
					const d = Math.hypot(p.x - game.local.x, p.y - game.local.y);
					if (!best || d < best.d) best = { d, x: s.x, y: s.y, rr: r * renderer.zoom };
				}
				if (!best) return null;
				let o = document.getElementById('review-122-ring');
				if (!o) {
					o = document.createElement('canvas'); o.id = 'review-122-ring';
					Object.assign(o.style, { position: 'fixed', left: 0, top: 0, pointerEvents: 'none', zIndex: 50 });
					document.body.append(o);
				}
				o.width = innerWidth * 2; o.height = innerHeight * 2; o.style.width = innerWidth + 'px'; o.style.height = innerHeight + 'px';
				const c = o.getContext('2d'); c.scale(2, 2); c.strokeStyle = '#ff4081'; c.lineWidth = 0.75;
				c.beginPath(); c.arc(best.x, best.y, best.rr, 0, Math.PI * 2); c.stroke();
				return best;
			}, { ti, r: shared.r[type] });
			if (!spot) { results.push({ tag, width, type, closeup: null }); continue; }
			const half = Math.max(48, Math.round(spot.rr * 3.2));
			const clip = { x: Math.max(0, spot.x - half), y: Math.max(0, spot.y - half * 1.3), width: half * 2, height: half * 2 };
			const file = path.join(out, `${tag}-${type}-zone-${width}.png`);
			await page.screenshot({ path: file, clip });
			await page.evaluate(() => document.getElementById('review-122-ring')?.remove());
			results.push({ tag, width, type, closeup: file, ringPx: spot.rr });
		}
		assert.deepEqual(errors, [], `${width}: no page errors`);
		await context.close();
	}
	fs.writeFileSync(path.join(out, `${tag}-browser.json`), JSON.stringify({ runtime: process.version, results }, null, 2));
	console.log(JSON.stringify(results));
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
