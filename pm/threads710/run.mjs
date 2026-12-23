// #710. The same run with cords and a flag string on any revision, 1280x720, normal speed:
//   PLAYWRIGHT=/path/to/playwright/index.mjs node pm/threads710/run.mjs <app dir> <out dir>      SQUAD=5 for a squad
// Result: play.webm, a few PNG, proof.json with what was drawn in every frame and the frame times.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const [app = path.join(here, '../../app'), dir = path.join(here, '../../../horde-710/shots')] = process.argv.slice(2).map(p => path.resolve(p));
const viewport = { width: 1280, height: 720 };
fs.rmSync(dir, { recursive: true, force: true });
fs.mkdirSync(dir, { recursive: true });
const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(here, 'server-scene.mjs')).href, 'server/server.js'], {
	cwd: app, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
	env: { PATH: process.env.PATH, HOME: dir, TMPDIR: dir, NODE_ENV: 'test', VIBE_APP_KEY: '', PORT: '19710', HORDE_RUNS_DIR: dir + '/runs', SQUAD: process.env.SQUAD ?? '1' },
});
const errors = [];
child.stderr.on('data', d => { const s = d.toString(); if (/Error|^\s+at /m.test(s)) errors.push('server: ' + s.slice(0, 600)); });
let browser;
try {
	const { ready } = await Promise.race([once(child, 'message').then(a => a[0]), once(child, 'exit').then(() => ({})), sleep(15000, {}, { ref: false })]);
	assert(ready, 'сервер не поднялся: ' + errors.join('\n'));
	browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio', '--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
	const base = 'http://127.0.0.1:' + ready;
	const ctx = await browser.newContext({ viewport, screen: viewport, deviceScaleFactor: 1, locale: 'ru-RU', serviceWorkers: 'block', recordVideo: { dir, size: viewport } });
	const p = await ctx.newPage(), video = p.video();
	const cdp = await ctx.newCDPSession(p), { windowId } = await cdp.send('Browser.getWindowForTarget');
	await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: viewport.width, height: viewport.height + 87 } });
	p.on('pageerror', e => errors.push(e.stack.slice(0, 600)));
	await p.route('**/*', r => (r.request().url().startsWith(base + '/') ? r.continue() : r.abort()));
	await p.addInitScript(() => { for (const [k, v] of Object.entries({ name: 'Проверка', mode: 'lunch', hero: 'spearmaiden', unlockall: '1' })) localStorage.setItem('nh.' + k, v); });
	await p.goto(base + '/');
	await p.waitForFunction(() => window.__nh?.net.connected && __nh.renderer.sprites.ready);
	await p.locator('#menu-create').click();
	await p.waitForFunction(() => __nh.state.lobby?.code);
	await p.locator('#lobby-start').click();
	await p.waitForFunction(() => __nh.game.running && __nh.game.latest()?.p.length && __nh.game.smithy?.levels);
	await p.mouse.move(8, 295);
	// What the player sees of the own threads: brightness and how far the near end is from the hero.
	await p.evaluate(() => {
		const { renderer, game } = __nh, draw = renderer.draw, log = window.__log = [];
		// The ropes as painted: every strip filled inside Threads.draw, its brightness and its near end in the world.
		let ropes = null;
		if (renderer.threads) {
			const paint = renderer.threads.draw;
			renderer.threads.draw = function (ctx, ...rest) {
				const world = ctx.getTransform().inverse(), fill = ctx.fillRect, base = ctx.globalAlpha;
				ropes = [];
				ctx.fillRect = function (x, y, w, h) {
					if (this.fillStyle instanceof CanvasPattern) {
						const end = world.multiply(this.getTransform()).transformPoint(new DOMPoint(x + w, y + h / 2));
						ropes.push([this.globalAlpha / base, end.x, end.y]);
					}
					return fill.call(this, x, y, w, h);
				};
				try { return paint.call(this, ctx, ...rest); } finally { delete ctx.fillRect; }
			};
		}
		let last = performance.now();
		renderer.draw = function (...a) {
			const from = performance.now();
			const out = draw.apply(this, a);
			const end = performance.now(), me = game.playerPos(game.me, {}) ?? { x: 0, y: 0 };
			const lines = ropes ? ropes.filter(r => r[0] !== .5 || !(game.latest().p.length > 1)).map(([k, x, y]) => [+k.toFixed(2), Math.round(Math.hypot(x - me.x, y - me.y))])
				: game.wireFx.map(w => [+((1 - w.t / w.life) * (w.cut ? .85 : .7)).toFixed(2), Math.round(Math.hypot(w.x2 - me.x, w.y2 - me.y))]);
			log.push({ t: +game.view.tm.toFixed(3), gap: +(from - last).toFixed(1), ms: +(end - from).toFixed(2), lines });
			last = from;
			return out;
		};
	});
	const hold = async (keys, ms) => { for (const k of keys) await p.keyboard.down('Key' + k); await sleep(ms); for (const k of keys) await p.keyboard.up('Key' + k); };
	const shot = n => p.screenshot({ path: path.join(dir, n + '.png') });
	const t0 = Date.now();
	await sleep(1500); // the flag is planted
	const route = ['D', 'DS', 'S', 'SA', 'A', 'AW', 'W', 'WD'];
	for (let lap = 0; lap < 3; lap++) {
		for (const [i, keys] of route.entries()) {
			await hold(keys, 750);
			if (lap === 1 && i % 3 === 1) await shot('run-' + i);
		}
		await sleep(900);
	}
	await shot('end');
	const log = await p.evaluate(() => __log);
	await ctx.close();
	await video.saveAs(dir + '/play.webm');
	await video.delete();
	const q = (list, k) => list.slice().sort((a, b) => a - b)[Math.floor(k * (list.length - 1))];
	const seen = log.filter(f => f.t > log[0].t + 3), best = seen.map(f => Math.max(0, ...f.lines.map(l => l[0])));
	const sum = { frames: seen.length, seconds: (Date.now() - t0) / 1000, empty: best.filter(v => v < .1).length, faint: best.filter(v => v < .35).length,
		lagP95: q(seen.flatMap(f => f.lines.map(l => l[1])), .95), draw: { p50: q(seen.map(f => f.ms), .5), p95: q(seen.map(f => f.ms), .95) }, gap: { p50: q(seen.map(f => f.gap), .5), p95: q(seen.map(f => f.gap), .95) }, errors };
	fs.writeFileSync(dir + '/proof.json', JSON.stringify({ sum, log }));
	console.log(JSON.stringify(sum));
	process.exitCode = errors.length ? 1 : 0;
} finally {
	child.kill('SIGTERM');
	// On a loaded machine Chrome may not answer the close.
	await Promise.race([browser?.close(), sleep(5000)]);
	process.exit();
}
