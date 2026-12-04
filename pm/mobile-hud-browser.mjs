// Issue #16 step 2 (+ #127, #128): the battle HUD on a phone. Desktop and phone emulation (portrait, small portrait,
// landscape, notched portrait/landscape with safe-area insets via CDP): the dash label names no keyboard key on touch,
// a tap on the dash fires it, the dash stays off the minimap and inside the safe area, and a burst of real event
// toasts (elite, affinity, outpost) shows at most two compact toasts that keep off the hero in the screen centre.
// Phones also check: the HUD starts below the notch, battle buttons are at least 44 px, a tap on the field closes
// the open chat without steering the hero, and a second finger picks an upgrade card while the first holds the
// joystick (portrait cases, real offer).
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/m16hud [UI_BASE=origin/main] [ONLY=<regex>] node pm/mobile-hud-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'mobile-hud');
fs.mkdirSync(out, { recursive: true });
// UI_BASE=<rev>: serve style.css, main.js and input.js of that revision (the "before" run on the same server).
const base = process.env.UI_BASE ? Object.fromEntries(['style.css', 'js/main.js', 'js/input.js'].map(f => [f,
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
	for (const [name, viewport, touch, insets] of CASES.filter(([n]) => !process.env.ONLY || new RegExp(process.env.ONLY).test(n))) {
		const context = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
		const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
		await page.route('**/js/main.js', async route => {
			const body = base ? base['js/main.js'] : await (await route.fetch()).text();
			return route.fulfill({ contentType: 'text/javascript', body: body + '\nwindow.__hud={game,net,ui,input,chat};' });
		});
		if (base) for (const f of ['style.css', 'js/input.js']) await page.route(`${game}/${f}*`, route => route.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
		const cdp = await context.newCDPSession(page);
		if (insets) await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
		const T = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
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
		check(row, 'no diag overlay without ?diag=1', !(await page.$('.diag')));
		row.hudTop = (await rect('.hud-xp')).y;
		check(row, 'HUD below the notch', row.hudTop >= t);
		if (touch) {
			row.small = await page.evaluate(() => [...document.querySelectorAll('#hud button, #snd button, #chat-toggle')].filter(e => { const b = e.getBoundingClientRect(); return b.width && getComputedStyle(e).pointerEvents !== 'none' && (b.width < 44 || b.height < 44); }).map(e => `${e.id || e.className.split(' ')[0]} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`));
			check(row, 'battle buttons at least 44 px', row.small.length === 0);
		}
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
		if (touch) {
			// Chat open with the keyboard up: a tap on the field closes it and does not move the hero.
			await page.waitForFunction(() => !window.__hud.game.dashTravel); await wait(200);
			await page.locator('#chat-toggle').tap(); await wait(200);
			const x0 = await page.evaluate(() => [window.__hud.game.local.x, window.__hud.game.local.y]);
			await T('touchStart', [{ x: W * 0.7, y: H * 0.35, id: 1 }]); await T('touchMove', [{ x: W * 0.7 + 40, y: H * 0.35, id: 1 }]);
			await wait(300); await T('touchEnd', []); await wait(200);
			const after = await page.evaluate(() => ({ open: window.__hud.chat.isOpen(), focus: document.activeElement?.id || '', pos: [window.__hud.game.local.x, window.__hud.game.local.y] }));
			row.chatTap = { ...after, moved: Math.round(Math.hypot(after.pos[0] - x0[0], after.pos[1] - x0[1])) };
			check(row, 'field tap closes the chat', !after.open && after.focus !== 'chat-input');
			check(row, 'field tap does not steer the hero', row.chatTap.moved < 12);
		}
		if (touch && H > W) {
			// The player walks with the joystick when the level-up panel rises; the finger stays down and a second
			// finger picks a card.
			const jx = W * 0.3, jy = H * 0.62;
			await T('touchStart', [{ x: jx, y: jy, id: 1 }]); await T('touchMove', [{ x: jx + 30, y: jy, id: 1 }]);
			const offered = await page.waitForFunction(() => window.__hud.game.offer && !document.querySelector('#levelup')?.hidden, null, { timeout: 60000 }).then(() => true, () => false);
			if (offered) {
				await wait(1200);
				const card = await rect('#levelup .card');
				const before = await page.evaluateHandle(() => window.__hud.game.offer);
				const held = await page.evaluate(() => window.__hud.input.joy.active);
				const c = { x: card.x + card.w / 2, y: card.y + card.h / 2 };
				await T('touchStart', [{ x: jx + 30, y: jy, id: 1 }, { x: c.x, y: c.y, id: 2 }]);
				// touchEnd lists the released point: the card finger lifts, the joystick finger stays down.
				await T('touchEnd', [{ x: c.x, y: c.y, id: 2 }]);
				const picked = await page.waitForFunction(o => window.__hud.game.offer !== o, before, { timeout: 3000 }).then(() => true, () => false);
				row.secondFinger = { held, picked, stillHeld: await page.evaluate(() => window.__hud.input.joy.active) };
				await T('touchEnd', []);
				check(row, 'second finger picks a card while the joystick is held', held && row.secondFinger.picked);
				await page.screenshot({ path: path.join(out, `${name}-after-pick.png`) });
			} else { await T('touchEnd', []); check(row, 'offer within 60 s', false); }
		}
		row.errors = errors; check(row, 'no page errors', errors.length === 0);
		results.push(row);
		await context.close();
	}
	// ?diag=1 (the phone check overlay): taps on the field are listed with their target, the game still runs.
	if (!process.env.ONLY) {
		const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
		const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
		await page.goto(game + '/?diag=1'); await page.waitForSelector('.diag pre');
		await page.locator('#menu-create').tap(); await page.waitForSelector('#screen-lobby:not([hidden])');
		const text = await page.locator('.diag pre').textContent();
		const row = { viewport: '390x844 ?diag=1', checks: {}, sample: text.split('\n').slice(0, 4) };
		check(row, 'diag lists the tap', /pointerdown touch #\d+ \d+,\d+ → #menu-create/.test(text) && /^vv 390×844 ×1\.00/.test(text));
		await page.screenshot({ path: path.join(out, 'diag.png') });
		row.errors = errors; check(row, 'no page errors', errors.length === 0);
		results.push(row); await context.close();
	}
} finally {
	await browser?.close(); child.kill(); await exited.catch(() => {});
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', results, failures }, null, 1));
	for (const r of results) console.log(r.viewport.padEnd(18), JSON.stringify(r.checks));
	console.log(failures.length ? `FAIL ${failures.length}: ${failures.join('; ')}` : `OK ${results.length} viewports`);
	fs.rmSync(dir, { recursive: true, force: true });
}
process.exitCode = failures.length ? 1 : 0;
