// Issue #128: a burst of real event toasts (elite, affinity, outpost) during a run on a phone stays compact and off the
// hero in the screen centre; desktop keeps four full toasts. A second scene (CEO review): the two long affinity toasts
// «Вязкость» and «Наводка» together leave the hero's head and 40 px of the fight above it clear. Real server and
// client, desktop and phone emulation (portrait and landscape).
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/phone-toasts [UI_BASE=origin/main] node pm/phone-toasts-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'phone-toasts');
fs.mkdirSync(out, { recursive: true });
// UI_BASE=<rev>: serve style.css of that revision (the "before" run on the same server).
const base = process.env.UI_BASE ? execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/style.css`], { cwd: root, encoding: 'utf8' }) : null;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phone-toasts-')), port = +(process.env.PORT || 34628), game = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['app/server/server.js'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const results = [];
// Texts main.js shows for real events; four of them arrive together in a fight.
const TOASTS = ['Элита: Вампирская — в награду сундук или золото',
	'≈ Сродство «Пламя и лёд»: Огненный посох + Ледяной шип — заморозка горит дольше и наносит урон по площади',
	'Элита: Бронированная — в награду сундук или золото', 'Аванпост 2 зачищен. Сундук даст команде опыт и лечение'];
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
try {
	let ready = false; for (let i = 0; i < 100 && !ready; i++) { ready = await fetch(game + '/health').then(r => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
	for (const [name, viewport, touch] of [['desktop-1280x800', { width: 1280, height: 800 }, false], ['390x844', { width: 390, height: 844 }, true],
		['375x667', { width: 375, height: 667 }, true], ['320x568', { width: 320, height: 568 }, true], ['844x390', { width: 844, height: 390 }, true], ['568x320', { width: 568, height: 320 }, true]]) {
		const context = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
		const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
		await page.route('**/js/main.js', async route => { const res = await route.fetch(); return route.fulfill({ response: res, body: (await res.text()) + '\nwindow.__pt={game,net,ui};' }); });
		if (base) await page.route(`${game}/style.css*`, route => route.fulfill({ contentType: 'text/css', body: base }));
		await page.goto(game + '/');
		await page.waitForFunction(() => window.__pt?.net.connected, null, { timeout: 15000 });
		const tap = sel => touch ? page.locator(sel).tap() : page.locator(sel).click();
		await tap('#menu-create'); await page.waitForSelector('#screen-lobby:not([hidden])');
		await page.locator('#lobby-start').scrollIntoViewIfNeeded(); await tap('#lobby-start');
		await page.waitForFunction(() => window.__pt.game.running && window.__pt.game.latest(), null, { timeout: 15000 });
		await wait(800);
		const shown = () => page.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map(n => n.getBoundingClientRect()).filter(b => b.height).map(b => ({ x: b.x, y: b.y, w: b.width, h: b.height })));
		const clear = () => page.evaluate(() => { document.getElementById('toasts').replaceChildren(); });
		await page.evaluate(list => list.forEach(m => window.__pt.ui.toast(m, 'info')), TOASTS); await wait(400);
		const boxes = await shown();
		const { width: W, height: H } = viewport, hero = { x: W / 2 - 24, y: H / 2 - 36, w: 48, h: 60 }; // sprite and name label
		const hpBottom = await page.evaluate(() => document.querySelector('.hud-top').getBoundingClientRect().top + 16);
		await page.screenshot({ path: path.join(out, `${name}.png`) });
		// The CEO scene: «Вязкость» and «Наводка» as main.js words them, with the longest weapon names of their roles.
		await clear();
		await page.evaluate(async () => {
			const { AFFINITY, WEAPONS } = await import('/shared/content.js');
			const longest = (role) => Object.values(WEAPONS).filter(w => w.role === role).map(w => w.name).sort((a, b) => b.length - a.length)[0];
			for (const id of ['drag', 'aim']) {
				const A = AFFINITY[id];
				window.__pt.ui.toast(`≈ Сродство «${A.name}»: ${longest(A.roles[0])} + ${longest(A.roles[1])} — ${A.desc}`, 'info');
			}
		});
		await wait(400);
		const aff = await shown();
		const head = H / 2 - 18; // the sprite top (CEO measured 177.2 at 844×390), the name label sits above it
		await page.screenshot({ path: path.join(out, `${name}-affinity.png`) });
		results.push({ viewport: name, touch, shown: boxes.length, share: +(boxes.reduce((s, b) => s + b.w * b.h, 0) / (W * H)).toFixed(3),
			onHero: boxes.some(b => hit(b, hero)), top: Math.round(Math.min(...boxes.map(b => b.y))), hpBottom: Math.round(hpBottom),
			affinity: { shown: aff.length, bottom: Math.round(Math.max(...aff.map(b => b.y + b.h))), top: Math.round(Math.min(...aff.map(b => b.y))), feet: Math.round(H / 2 + 24), head: Math.round(head), lines: await page.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map(n => Math.round(n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight)))) }, errors });
		await context.close();
	}
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', results }, null, 1) + '\n');
for (const r of results) console.log(JSON.stringify(r));
for (const r of results) {
	assert.deepEqual(r.errors, [], r.viewport);
	assert.equal(r.onHero, false, `${r.viewport}: toasts on the hero`);
	assert.ok(r.top >= r.hpBottom, `${r.viewport}: toasts below the health bar`);
	if (r.touch) {
		assert.ok(r.shown <= 2, `${r.viewport}: at most two toasts, got ${r.shown}`);
		assert.ok(r.share < 0.2, `${r.viewport}: toasts take ${r.share} of the screen`);
		assert.equal(r.affinity.shown, 2, `${r.viewport}: both affinity toasts shown`);
		// Above the head with 40 px of the fight, or (#287: a long toast that reads whole only there) under his feet.
		assert.ok(r.affinity.bottom <= r.affinity.head - 40 || r.affinity.top >= r.affinity.feet, `${r.viewport}: affinity toasts at ${r.affinity.top}–${r.affinity.bottom}, the hero from ${r.affinity.head} to ${r.affinity.feet}`);
	} else assert.equal(r.shown, 4, 'desktop keeps four toasts');
}
console.log('Phone toasts: at most two compact toasts off the hero and under 20% of the screen, two affinity toasts 40 px above the hero or under him; desktop keeps four: OK');
