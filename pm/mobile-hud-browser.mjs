// Issue #16 step 2 (+ #127, #128): the battle HUD on a phone. Desktop and phone emulation (portrait, small portrait,
// landscape, notched portrait/landscape with safe-area insets via CDP): the dash label names no keyboard key on touch,
// a tap on the dash fires it, the dash stays off the minimap and inside the safe area, and a burst of real event
// toasts (elite, affinity, outpost) shows at most two compact toasts that keep off the hero in the screen centre.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/m16hud [UI_BASE=origin/main] node pm/mobile-hud-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'mobile-hud');
fs.mkdirSync(out, { recursive: true });
// UI_BASE=<rev>: serve style.css and main.js of that revision (the "before" run on the same server).
const base = process.env.UI_BASE ? Object.fromEntries(['style.css', 'js/main.js'].map(f => [f,
	execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mobile-hud-')), port = +(process.env.PORT || 34618), game = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['app/server/server.js'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const results = [], failures = [];
const CASES = [
	['desktop-1280x800', { width: 1280, height: 800 }, false, null],
	['390x844', { width: 390, height: 844 }, true, null],
	['320x568', { width: 320, height: 568 }, true, null],
	['844x390', { width: 844, height: 390 }, true, null],
	['390x844-notch', { width: 390, height: 844 }, true, { top: 47, bottom: 34, left: 0, right: 0 }],
	['844x390-notch', { width: 844, height: 390 }, true, { top: 0, bottom: 21, left: 47, right: 47 }],
];
// Toasts main.js shows for real events (elite spawn, affinity unlock, outpost cleared); four arrive together in a fight.
const TOASTS = ['Элита: Вампирская — в награду сундук или золото',
	'≈ Сродство «Пламя и лёд»: Огненный посох + Ледяной шип — заморозка горит дольше и наносит урон по площади',
	'Элита: Бронированная — в награду сундук или золото', 'Аванпост 2 зачищен. Сундук даст команде опыт и лечение'];
const check = (row, name, ok) => { row.checks[name] = ok; if (!ok) failures.push(`${row.viewport}: ${name}`); };
const hit = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
try {
	let ready = false; for (let i = 0; i < 100 && !ready; i++) { ready = await fetch(game + '/health').then(r => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
	for (const [name, viewport, touch, insets] of CASES) {
		const context = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
		const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
		await page.route('**/js/main.js', async route => {
			const body = base ? base['js/main.js'] : await (await route.fetch()).text();
			return route.fulfill({ contentType: 'text/javascript', body: body + '\nwindow.__hud={game,net,ui};' });
		});
		if (base) await page.route(`${game}/style.css*`, route => route.fulfill({ contentType: 'text/css', body: base['style.css'] }));
		if (insets) {
			const cdp = await context.newCDPSession(page);
			await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
		}
		await page.goto(game + '/');
		await page.waitForFunction(() => window.__hud?.net.connected, null, { timeout: 15000 });
		const tap = sel => touch ? page.locator(sel).tap() : page.locator(sel).click();
		await tap('#menu-create'); await page.waitForSelector('#screen-lobby:not([hidden])');
		await page.locator('#lobby-start').scrollIntoViewIfNeeded(); await tap('#lobby-start');
		await page.waitForFunction(() => window.__hud.game.running && window.__hud.game.latest() && !document.getElementById('hud-dash').disabled, null, { timeout: 15000 });
		await wait(300);
		const rect = sel => page.evaluate(s => { const el = document.querySelector(s); if (!el || el.hidden) return null; const b = el.getBoundingClientRect(); return b.width ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; }, sel);
		const env = await page.evaluate(() => { const p = document.createElement('div'); p.style.cssText = 'position:fixed;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.append(p); const s = getComputedStyle(p); const r = ['Top', 'Right', 'Bottom', 'Left'].map(k => parseFloat(s['padding' + k])); p.remove(); return r; });
		const row = { viewport: name, touch, insets: env, checks: {} };
		row.dashLabel = await page.locator('#hud-dash').textContent();
		row.dash = await rect('#hud-dash'); row.minimap = await rect('.fx-minimap');
		check(row, touch ? 'dash label names no key' : 'dash label keeps the Space key', touch ? !/пробел/.test(row.dashLabel) : row.dashLabel === 'Рывок · пробел');
		check(row, 'dash off the minimap', !hit(row.dash, row.minimap));
		const [t, r, b, l] = env, { width: W, height: H } = viewport;
		check(row, 'dash inside the safe area', row.dash.x >= l && row.dash.y >= t && row.dash.x + row.dash.w <= W - r && row.dash.y + row.dash.h <= H - b);
		await page.screenshot({ path: path.join(out, `${name}-battle.png`) });
		// The toast burst while the hero stands in the screen centre.
		await page.evaluate(list => list.forEach(m => window.__hud.ui.toast(m, 'info')), TOASTS); await wait(400);
		row.toasts = await page.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map(n => n.getBoundingClientRect()).filter(b => b.height).map(b => ({ x: b.x, y: b.y, w: b.width, h: b.height })));
		const hero = { x: W / 2 - 24, y: H / 2 - 36, w: 48, h: 60 }; // sprite plus the name label above it
		row.toastShare = +(row.toasts.reduce((s, b) => s + b.w * b.h, 0) / (W * H)).toFixed(3);
		check(row, touch ? 'at most two toasts' : 'all four toasts', touch ? row.toasts.length <= 2 : row.toasts.length === 4);
		check(row, 'toasts off the hero', row.toasts.every(b => !hit(b, hero)));
		if (touch) check(row, 'toasts under 20% of the screen', row.toastShare < 0.2);
		await page.screenshot({ path: path.join(out, `${name}-toasts.png`) });
		// A tap (touch) or a click (desktop) on the dash fires it: the cooldown starts.
		await tap('#hud-dash');
		await page.waitForFunction(() => window.__hud.game.dashRemaining() > 0 || window.__hud.game.dashWaiting || window.__hud.game.dashTravel, null, { timeout: 3000 }).then(() => check(row, 'dash fires', true), () => check(row, 'dash fires', false));
		row.errors = errors; check(row, 'no page errors', errors.length === 0);
		results.push(row);
		await context.close();
	}
} finally {
	await browser?.close(); child.kill(); await exited.catch(() => {});
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', results, failures }, null, 1));
	for (const r of results) console.log(r.viewport.padEnd(18), JSON.stringify(r.checks));
	console.log(failures.length ? `FAIL ${failures.length}: ${failures.join('; ')}` : `OK ${results.length} viewports`);
	fs.rmSync(dir, { recursive: true, force: true });
}
process.exitCode = failures.length ? 1 : 0;
