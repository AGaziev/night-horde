// Issue #42 evidence: the real client against pm/finale-readability-scene.mjs. Once the Lord's shock-wave telegraph is
// live inside the crowd, the client is frozen (game.update stops; the network keeps running but no new frame is
// built), the same frame is captured with the candidate renderer and with the baseline draw order (`draw` and
// `drawEnemies` from BASE_REV, default origin/main), and both are timed on that frame, alternating.
// Step 2 (CLUTTER=1, default): before capture the frozen frame gets a fixed pile of damage numbers, crits, death rings,
// lightning and particles over the Lord (what weapons of several heroes leave in the fight centre); `drawEffects` and
// `drawBossMarks` are swapped together with `draw`.
// Issue #136 (ELITES=1, default): the frozen frame also gets two elite ghouls overlapping the Lord — one with its feet
// above his, one below — and one draw pass records the boss/elite order for the baseline and the candidate.
// PLAYWRIGHT_MODULE=/path/to/node_modules/playwright/index.js REVIEW_OUTPUT=/tmp/f42 node pm/finale-readability-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'finale-readability');
fs.mkdirSync(out, { recursive: true });
const baseRev = process.env.BASE_REV || 'origin/main', clutter = process.env.CLUTTER !== '0', elites = process.env.ELITES !== '0';
const { ENEMY_TYPES, ST } = await import(new URL('../app/public/shared/content.js', import.meta.url)); const bossType = ENEMY_TYPES.indexOf('boss');
const eliteRow = { ghoul: ENEMY_TYPES.indexOf('ghoul'), flag: ST.elite };
const baseSrc = execFileSync('git', ['show', `${baseRev}:app/public/js/render.js`], { cwd: root, encoding: 'utf8' });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'finale-42-')), port = +(process.env.PORT || 34642), url = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['pm/finale-readability-scene.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const results = [];
try {
	let ready = false; for (let i = 0; i < 100 && !ready; i++) { ready = await fetch(url + '/health').then(r => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of [['desktop', { width: 1280, height: 800 }, false], ['mobile', { width: 390, height: 844 }, true]]) {
		const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
		const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
		await page.route('**/js/main.js', async route => { const res = await route.fetch(); return route.fulfill({ response: res, body: (await res.text()) + '\nwindow.__review={game,renderer,ui};' }); });
		await page.route('**/js-base/*', async route => {
			const file = new URL(route.request().url()).pathname.split('/').pop();
			if (file === 'render.js') return route.fulfill({ contentType: 'text/javascript', body: baseSrc });
			const res = await route.fetch({ url: `${url}/js/${file}` }); return route.fulfill({ response: res });
		});
		await page.goto(url); await page.waitForFunction(() => window.__review?.game);
		await page.locator('#menu-create').click(); await page.waitForSelector('#screen-lobby:not([hidden])'); await page.locator('#lobby-start').click();
		await page.waitForFunction(() => window.__review.game.running && window.__review.game.latest());
		// The Lord's shock wave (r 190 around him) half-way through its warning, with the crowd around him.
		await page.waitForFunction(() => {
			const { game } = window.__review, w = game.warns.find(w => w.r === 190);
			return w && w.t / w.life > 0.45 && game.latest().e.length / 6 > 40;
		}, null, { timeout: 90000, polling: 30 });
		const scene = await page.evaluate(async ([clutter, bossType, elites, eliteRow]) => {
			const { game, renderer } = window.__review;
			game.update = () => {};
			const Base = (await import('/js-base/render.js')).Renderer.prototype;
			const swap = ['draw', 'drawEnemies', 'drawEffects'], own = Object.fromEntries(swap.map(k => [k, renderer[k]]));
			window.__use = (which) => { for (const k of swap) renderer[k] = which === 'baseline' ? Base[k] : own[k]; };
			let order = null;
			if (elites) {
				// Feet: the Lord's r 40 → +34; an elite ghoul's 14·1.35 → +16. «above» has feet 30 px higher, «below» 30 px lower.
				const b = game.view.b, lord = [];
				for (let i = 0; i + 6 <= b.e.length; i += 6) if (b.e[i + 1] === bossType) lord.push(b.e[i]);
				const at = game.enemyPos(lord[0], { x: 0, y: 0, dx: 0 });
				const add = (id, dx, dy) => { b.eIdx.set(id, b.e.length); b.e.push(id, eliteRow.ghoul, at.x + dx, at.y + dy, 100, eliteRow.flag); };
				add(1e9 + 1, -26, 34 - 16 - 30);
				add(1e9 + 2, 26, 34 - 16 + 30);
				order = (which) => {
					window.__use(which);
					const seq = [], db = renderer.drawBoss, de = renderer.drawElite;
					renderer.drawBoss = function (c, x, y, n, ty, ...r) { seq.push(ty === bossType ? 'Lord' : 'boss'); return db.call(this, c, x, y, n, ty, ...r); };
					renderer.drawElite = function (c, el, ...r) { seq.push(el.id === 1e9 + 1 ? 'elite-above' : el.id === 1e9 + 2 ? 'elite-below' : 'elite'); return de.call(this, c, el, ...r); };
					renderer.draw(game, 0.016);
					renderer.drawBoss = db; renderer.drawElite = de;
					return seq;
				};
				window.__order = { baseline: order('baseline'), candidate: order('candidate') };
			}
			const e = game.latest().e;
			if (clutter) {
				let lx = 0, ly = 0;
				for (let i = 0; i + 6 <= e.length; i += 6) if (e[i + 1] === bossType) { lx = e[i + 2]; ly = e[i + 3]; }
				let seed = 42; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
				for (let i = 0; i < 36; i++) game.numbers.push({ x: lx + (rnd() - 0.5) * 90, y: ly + (rnd() - 0.5) * 80, v: 5 + (rnd() * 60 | 0), t: rnd() * 0.4, crit: i % 5 === 0, mine: i % 10 === 0 });
				for (let i = 0; i < 6; i++) game.rings.push({ x: lx + (rnd() - 0.5) * 60, y: ly + (rnd() - 0.5) * 60, r0: 10, r1: 70, t: 0.1 + rnd() * 0.2, life: 0.5, color: ['#ffd54f', '#81d4fa', '#ce93d8'][i % 3] });
				for (let i = 0; i < 4; i++) { const pts = []; for (let j = 0; j < 6; j++) pts.push(lx - 80 + j * 32, ly + (rnd() - 0.5) * 70); game.zaps.push({ pts, t: 0.05 }); }
				for (let i = 0; i < 80; i++) game.particles.push({ x: lx + (rnd() - 0.5) * 100, y: ly + (rnd() - 0.5) * 100, size: 3 + rnd() * 4, color: '#ff8a65', t: 0, life: 1 });
			}
			return { order: window.__order ?? null, enemies: e.length / 6, warns: game.warns.map(w => ({ r: w.r, k: +(w.t / w.life).toFixed(2) })), blines: game.blines.length, effects: game.visual?.effects ?? 'full', numbers: game.numbers.length, rings: game.rings.length, zaps: game.zaps.length, particles: game.particles.length };
		}, [clutter, bossType, elites, eliteRow]);
		for (const which of ['baseline', 'candidate']) {
			await page.evaluate(w => window.__use(w), which); await wait(120);
			await page.screenshot({ path: path.join(out, `${which}-${name}.png`) });
		}
		// Frame cost on the frozen frame: renderer.draw plus a 1-px readback that forces the canvas to rasterise, alternating
		// blocks to share thermal/GC conditions.
		const timing = await page.evaluate(() => {
			const { game, renderer } = window.__review, ms = { baseline: [], candidate: [] }, ctx = renderer.ctx;
			for (let block = 0; block < 10; block++) for (const which of block % 2 ? ['candidate', 'baseline'] : ['baseline', 'candidate']) {
				window.__use(which);
				for (let i = 0; i < 40; i++) { const t0 = performance.now(); renderer.draw(game, 0.016); ctx.getImageData(0, 0, 1, 1); ms[which].push(performance.now() - t0); }
			}
			window.__use('candidate');
			const stat = a => { const s = [...a].sort((x, y) => x - y); return { n: s.length, median: +s[s.length >> 1].toFixed(3), p95: +s[Math.floor(s.length * 0.95)].toFixed(3), mean: +(s.reduce((x, y) => x + y, 0) / s.length).toFixed(3) }; };
			return { baseline: stat(ms.baseline), candidate: stat(ms.candidate) };
		});
		assert.deepEqual(errors, []);
		if (elites) {
			const seq = (w) => scene.order[w].filter(x => x !== 'elite' && x !== 'boss');
			assert.deepEqual(seq('baseline'), ['elite-above', 'elite-below', 'Lord'], 'baseline: the Lord over every elite');
			assert.deepEqual(seq('candidate'), ['elite-above', 'Lord', 'elite-below'], 'candidate: by feet depth');
		}
		results.push({ viewport: name, ...viewport, touch, scene, timing });
		await context.close();
	}
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ runtime: process.version, baseRev, chromium: browser.version(), results }, null, 2) + '\n');
	console.log(JSON.stringify(results, null, 1));
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
