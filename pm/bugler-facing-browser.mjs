// #360 in the real client: four Snipers («Трубач») pinned around the hero (pm/bugler-facing-scene.mjs), desktop
// 1280×800 and phone 320×568 (DPR 2). Every drawn frame the Sniper sprite blit is caught (which image — plain or
// mirrored — went to drawImage) and compared, for each Sniper in its windup, with the side of the hero: a Sniper right
// of the hero must face left (mirrored), one left of it — right. Straight above/below has no horizontal side: logged,
// not judged. Writes <tag>-<width>.png (a frame with the right-hand Sniper winding up) and <tag>-facing.json.
// PLAYWRIGHT_MODULE=/abs/node_modules/playwright/index.mjs REVIEW_OUTPUT=/tmp/horde-360 node pm/bugler-facing-browser.mjs [tag]
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'horde-360');
const tag = process.argv[2] ?? 'after';
const SAMPLES = +(process.env.SAMPLES ?? 40);
fs.mkdirSync(out, { recursive: true });
const SIZES = [[1280, 800, false], [320, 568, true]];
const port = +(process.env.REVIEW_PORT ?? 34762), url = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'horde-360-'));
const child = spawn(process.execPath, ['pm/bugler-facing-scene.mjs'], { cwd: root, stdio: 'ignore',
	env: { DIST: '150', ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' } });
const exited = once(child, 'exit');
const report = [];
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
		await page.waitForFunction(() => window.__nh?.game.running && window.__nh.game.latest() && window.__nh.renderer.sprites.get('sniper'));
		await page.evaluate(() => window.__nh.renderer.dprCtl?.lock?.(2));
		// Catch the Sniper blits of every drawEnemies pass and judge the ones in windup.
		await page.evaluate(async () => {
			const c = await import('/shared/content.js');
			const ti = c.ENEMY_TYPES.indexOf('sniper'), WIND = c.ST.windup, foot = c.ENEMIES.sniper.r * 0.85;
			const { renderer, game } = window.__nh, proto = CanvasRenderingContext2D.prototype, draw = proto.drawImage;
			const log = window.__facing = { samples: [], last: {} };
			const orig = renderer.drawEnemies;
			renderer.drawEnemies = function (ctx, view, now) {
				const s = this.sprites.get('sniper'), calls = [];
				proto.drawImage = function (img, ...a) {
					if (img === s.img || img === s.flip) calls.push({ flip: img === s.flip, cx: a[4] + a[6] / 2, by: a[5] + a[7] });
					return draw.call(this, img, ...a);
				};
				try { return orig.call(this, ctx, view, now); } finally {
					proto.drawImage = draw;
					const hx = game.local.x, t = performance.now();
					for (let k = 0; k < this.ecount[ti]; k++) {
						const x = this.ex[ti][k], y = this.ey[ti][k], id = this.eid[ti][k];
						if (!(this.est[ti][k] & WIND)) continue;
						let best = null, bd = Infinity;
						for (const cl of calls) { const d = Math.hypot(cl.cx - x, cl.by - (y + foot)); if (d < bd) { bd = d; best = cl; } }
						if (!best || bd > 60 || t - (log.last[id] ?? -1e9) < 90) continue;
						log.last[id] = t;
						const side = x > hx + 5 ? 'right' : x < hx - 5 ? 'left' : 'above/below';
						// Right of the hero the target is to the left: the sprite must be the mirrored one.
						const ok = side === 'right' ? best.flip : side === 'left' ? !best.flip : null;
						log.samples.push({ id, side, flip: best.flip, ok, dx: +this.edx[ti][k].toFixed(2) });
					}
				}
			};
		});
		// One frame with the right-hand Sniper (target to its left) mid-windup.
		// Mid-windup, not its first frame: the 4th sample of the right-hand Sniper's windups (~0.3 s in).
		const shot = await page.waitForFunction(() => window.__facing.samples.filter((s) => s.side === 'right').length >= 4, null,
			{ timeout: 20000, polling: 30 }).then(() => true, () => false);
		const file = path.join(out, `${tag}-${width}.png`);
		if (shot) await page.screenshot({ path: file });
		const frameFlip = await page.evaluate(() => window.__facing.samples.filter((s) => s.side === 'right').at(-1)?.flip ?? null);
		await page.waitForFunction((n) => window.__facing.samples.length >= n, SAMPLES, { timeout: 30000, polling: 100 }).catch(() => {});
		const samples = await page.evaluate((n) => window.__facing.samples.slice(0, n), SAMPLES);
		const judged = samples.filter((s) => s.ok !== null), bad = judged.filter((s) => !s.ok);
		const bySide = {};
		for (const s of samples) { const b = bySide[s.side] ??= { n: 0, mirrored: 0, wrong: 0 }; b.n++; b.mirrored += s.flip; b.wrong += s.ok === false; }
		report.push({ tag, width, height, frame: shot ? file : null, frameMirrored: frameFlip, samples: samples.length, judged: judged.length, wrong: bad.length, bySide });
		assert.deepEqual(errors, [], `${width}: no page errors`);
		await context.close();
	}
	fs.writeFileSync(path.join(out, `${tag}-facing.json`), JSON.stringify({ runtime: process.version, report }, null, 2));
	console.log(JSON.stringify(report, null, 1));
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
