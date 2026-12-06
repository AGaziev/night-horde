// #268: caught by «Капкан» on a phone with the fullest HUD (full left column, «Слаженность», every support line), the
// ◀/▶ tug arrows lie where a tap reaches the field: elementFromPoint at the centre and the corners of each glyph is the
// canvas, alternating taps on the glyph centres free the hero, and the HUD buttons still do their own job (the sound
// panel opens and closes, the support line opens its hint). 320×568, 568×320, 390×844, touch, DPR 2; real server
// (pm/tug-zones-scene.mjs) and client. UI_BASE=<ref> serves that ref's render.js (frames «before»; NO_ASSERT=1).
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/tug-zones [VIEWS=568x320] node pm/tug-zones-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'tug-zones');
fs.mkdirSync(out, { recursive: true });
const base = process.env.UI_BASE ? execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/js/render.js`], { cwd: root, encoding: 'utf8' }) : null;
const VIEWS = [['320x568', { width: 320, height: 568 }], ['568x320', { width: 568, height: 320 }], ['390x844', { width: 390, height: 844 }]]
	.filter(([n]) => !process.env.VIEWS || process.env.VIEWS.split(',').includes(n));
const TAPS = 12;
let browser; const results = [], errors = [];
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34268);
	for (const [view, viewport] of VIEWS) {
		const game = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tug-zones-'));
		const child = spawn(process.execPath, ['pm/tug-zones-scene.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(game + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			assert.ok(ready, 'server up');
			const ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
			const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${view}: ${e.message}`));
			if (base) await p.route(`${game}/js/render.js*`, (r) => r.fulfill({ contentType: 'text/javascript', body: base }));
			await p.goto(game + '/'); await p.waitForFunction(() => window.__nh?.net.connected);
			await p.locator('#menu-create').click(); await p.waitForSelector('#screen-lobby:not([hidden])');
			await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').click();
			await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			await p.waitForFunction(() => document.querySelectorAll('#hud-weapons .hud-icon').length >= 6 && document.querySelectorAll('#hud-passives .hud-icon').length >= 6
				&& !document.getElementById('hud-syn').hidden && !document.getElementById('hud-support').hidden, null, { timeout: 15000 });
			await p.waitForFunction(() => !!__nh.game.myTrap(), null, { timeout: 60000 });
			await wait(1200); // the arrows are re-measured twice a second
			const m = await p.evaluate(() => {
				const T = __nh.renderer.tugBox, zw = Math.round(innerWidth / 3);
				const spots = T ? [[T.lx, T.ly], [T.rx, T.ry]] : [[zw / 2, innerHeight / 2], [innerWidth - zw / 2, innerHeight / 2]];
				const name = (n) => (n ? n.id || n.className || n.tagName : null);
				const at = (x, y) => name(document.elementFromPoint(x, y));
				const size = T?.size ?? 44, k = size / 2 - 6;
				const probes = spots.map(([x, y]) => [[0, 0], [-k, -k], [k, -k], [-k, k], [k, k]].map(([dx, dy]) => at(x + dx, y + dy)));
				const sup = document.getElementById('hud-support').getBoundingClientRect();
				return { size, spots: spots.map(([x, y]) => [Math.round(x), Math.round(y)]), probes, support: [Math.round(sup.top), Math.round(sup.bottom)], supportText: document.getElementById('hud-support').textContent,
					trap: (({ done, need }) => ({ done, need }))(__nh.game.myTrap()),
					hud: __nh.renderer.tugObstacles?.().map((b) => [b.left, b.top, b.right, b.bottom].map(Math.round)) ?? null };
			});
			await p.screenshot({ path: path.join(out, `${view}-1-caught.png`) });
			// Tear at it: alternating taps on the arrow centres (the server counts at most 12 changes a second).
			let done = 0;
			for (let i = 0; i < TAPS && (await p.evaluate(() => !!__nh.game.myTrap())); i++) {
				const [x, y] = m.spots[i % 2];
				await p.touchscreen.tap(x, y);
				await wait(130);
				done = await p.evaluate(() => __nh.game.myTrap()?.done ?? -1);
			}
			const freed = await p.waitForFunction(() => !__nh.game.myTrap(), null, { timeout: 1500 }).then(() => true, () => false);
			await p.screenshot({ path: path.join(out, `${view}-2-after-taps.png`) });
			// The HUD buttons keep their own job.
			await p.evaluate(() => __nh.ui.closeHudTip?.());
			const box = async (sel) => p.locator(sel).boundingBox();
			const tapOn = async (sel) => { const b = await box(sel); await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await wait(250); };
			await tapOn('#snd-more');
			const sndOpen = await p.evaluate(() => !document.getElementById('snd-panel').hidden);
			await tapOn('#snd-more');
			const sndClosed = await p.evaluate(() => document.getElementById('snd-panel').hidden);
			await tapOn('#hud-support');
			const tipOpen = await p.evaluate(() => !document.getElementById('hud-support-tip').hidden);
			await p.evaluate(() => __nh.ui.closeHudTip?.());
			const r = { view, ...m, done, freed, sndOpen, sndClosed, tipOpen };
			r.onField = m.probes.map((list) => list.every((n) => n === 'game'));
			results.push(r);
			console.log(view, JSON.stringify(r));
			await ctx.close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.deepEqual(r.onField, [true, true], `${r.view}: every probe of both arrows lands on the field: ${JSON.stringify(r.probes)}`);
		assert.ok(r.freed, `${r.view}: alternating taps on the arrows free the hero (${r.done}/${r.trap.need})`);
		assert.ok(r.sndOpen && r.sndClosed && r.tipOpen, `${r.view}: the sound panel and the support hint still work`);
	}
	console.log('Tug zones: both arrows on the field, taps on them free the hero, the HUD buttons work on', VIEWS.map(([n]) => n).join(', '), ': OK');
}
