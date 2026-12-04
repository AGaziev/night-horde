// Issue #16: mobile entry and gestures with the game embedded like in Bitrix24. The real local server runs the game in
// a cross-origin iframe inside a taller scrollable host page (the portal / app shell). Real touch scroll gestures
// (CDP Input.synthesizeScrollGesture, touch source) go to the menu, the lobby, the game field, the HUD and the level-up
// cards; a gesture that leaks out of the game moves the host page (scroll chaining), which in the Bitrix24 app is what
// lets the shell react to an inner swipe. The same run also checks entry over WS, the joystick and a tap on a card.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/m16 [UI_BASE=origin/main] node pm/mobile-b24-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'mobile-b24');
fs.mkdirSync(out, { recursive: true });
// UI_BASE=<rev>: serve style.css and input.js of that revision (the "before" run on the same server).
const base = process.env.UI_BASE ? Object.fromEntries(['style.css', 'js/input.js'].map(f => [f,
	execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mobile-b24-')), port = +(process.env.PORT || 34616), game = `http://127.0.0.1:${port}`;
const host = 'http://portal.b24.test';
const child = spawn(process.execPath, ['app/server/server.js'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const results = [];
const SHELL = `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Portal shell</title><body style="margin:0;background:#eef2f4;font:14px system-ui">
<header style="height:56px;background:#2fc6f6;color:#fff;display:flex;align-items:center;padding:0 12px">Приложение</header>
<iframe id="app" src="${game}/" style="display:block;width:100%;height:calc(100vh - 160px);border:0" allow="autoplay"></iframe>
<div style="height:150vh;padding:12px">Лента портала под приложением</div></body></html>`;
try {
	let ready = false; for (let i = 0; i < 100 && !ready; i++) { ready = await fetch(game + '/health').then(r => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport] of [['390x844', { width: 390, height: 844 }], ['320x568', { width: 320, height: 568 }], ['844x390', { width: 844, height: 390 }]]) {
		const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
		const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
		await page.route(host + '/**', route => route.fulfill({ contentType: 'text/html', body: SHELL }));
		await page.route('**/js/main.js', async route => { const res = await route.fetch(); return route.fulfill({ response: res, body: (await res.text()) + '\nwindow.__m16={game,net,input,ui};' }); });
		if (base) for (const [f, body] of Object.entries(base)) await page.route(`${game}/${f}*`, route => route.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body }));
		const cdp = await context.newCDPSession(page);
		await page.goto(host + '/app');
		const frameEl = await page.waitForSelector('#app'); const frame = await frameEl.contentFrame();
		await frame.waitForFunction(() => window.__m16?.net.connected, null, { timeout: 15000 });
		// The host starts scrolled by START px, so a leak shows in both directions (pull down = shell scrolls up).
		const START = 50;
		// One real touch scroll gesture at (x, y) of the iframe; returns how far the host page and the game moved.
		const swipe = async (label, x, y, dx, dy) => {
			await page.evaluate(y => scrollTo(0, y), START);
			await frame.evaluate(() => { for (const el of document.querySelectorAll('.screen, .levelup')) el.scrollTop = 0; }); await wait(50);
			const box = await frameEl.boundingBox();
			const before = await frame.evaluate(() => ({ doc: document.scrollingElement.scrollTop, screens: [...document.querySelectorAll('.screen:not([hidden])')].map(s => s.scrollTop) }));
			await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(box.x + x), y: Math.round(box.y + y), xDistance: dx, yDistance: dy, gestureSourceType: 'touch', speed: 1500, repeatCount: 3, repeatDelayMs: 60 });
			await wait(250);
			const after = await frame.evaluate(() => ({ doc: document.scrollingElement.scrollTop, screens: [...document.querySelectorAll('.screen:not([hidden])')].map(s => s.scrollTop) }));
			const shell = await page.evaluate(() => [scrollX, scrollY]);
			const row = { viewport: name, gesture: label, at: [Math.round(x), Math.round(y)], shellMoved: [shell[0], shell[1] - START], gameDocScroll: after.doc, screenScroll: after.screens.map((v, i) => v - (before.screens[i] ?? 0)) };
			results.push(row); return row;
		};
		const { width: W, height: H } = await frameEl.boundingBox();
		// Menu: a long upward drag scrolls the menu to its end and keeps pulling; then a downward one.
		await swipe('menu: drag up (content scrolls down)', W / 2, H * 0.6, 0, -H * 1.5);
		await swipe('menu: drag down (pull past the top)', W / 2, H * 0.4, 0, H * 1.5);
		await swipe('menu: horizontal drag', W * 0.8, H / 2, -W * 0.6, 0);
		await page.screenshot({ path: path.join(out, `${name}-menu.png`) });
		// Entry: create a room in the frame, then start the run.
		const t0 = Date.now();
		await frame.locator('#menu-create').tap(); await frame.waitForSelector('#screen-lobby:not([hidden])');
		await swipe('lobby: drag up', W / 2, H * 0.6, 0, -H * 1.5);
		await swipe('lobby: drag down', W / 2, H * 0.4, 0, H * 1.5);
		await frame.locator('#lobby-start').scrollIntoViewIfNeeded(); await frame.locator('#lobby-start').tap();
		await frame.waitForFunction(() => window.__m16.game.running && window.__m16.game.latest());
		const entry = await frame.evaluate(() => ({ transport: window.__m16.net.transport, running: window.__m16.game.running }));
		results.push({ viewport: name, gesture: 'entry: menu → lobby → run', ms: Date.now() - t0, ...entry });
		// Game field: joystick drag in the middle moves the hero; drags on the field and from the screen edges.
		const x0 = await frame.evaluate(() => window.__m16.game.local.x);
		await swipe('field: joystick drag right from centre', W / 2, H / 2, W * 0.3, 0);
		await swipe('field: vertical drag from centre', W / 2, H / 2, 0, -H * 0.4);
		await swipe('field: drag from left edge (4 px)', 4, H / 2, W * 0.5, 0);
		await swipe('field: drag from top edge (4 px)', W / 2, 4, 0, H * 0.4);
		const x1 = await frame.evaluate(() => window.__m16.game.local.x);
		results.push({ viewport: name, gesture: 'field: hero moved by joystick drags', dx: Math.round(x1 - x0) });
		// HUD widgets over the field (status card, dash button): a drag that starts on them.
		for (const sel of ['#hud-dash', '.hud-hp', '#hud-time']) {
			const r = await frame.evaluate(s => { const el = document.querySelector(s); if (!el || el.hidden) return null; const b = el.getBoundingClientRect(); return b.width && b.height && getComputedStyle(el).pointerEvents !== 'none' ? { x: b.x + b.width / 2, y: b.y + b.height / 2 } : null; }, sel);
			if (r) await swipe(`hud ${sel}: vertical drag`, r.x, r.y, 0, -H * 0.4);
		}
		await page.screenshot({ path: path.join(out, `${name}-field.png`) });
		// Level-up cards: wait for a real offer, drag over it, then tap the first card.
		const offered = await frame.waitForFunction(() => window.__m16.game.offer && !document.querySelector('#levelup')?.hidden, null, { timeout: 60000 }).then(() => true, () => false);
		if (offered) {
			const r = await frame.evaluate(() => { const b = document.querySelector('#levelup').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
			await swipe('level-up: drag up over cards', r.x, r.y, 0, -H);
			await swipe('level-up: drag down over cards', r.x, r.y, 0, H);
			await page.screenshot({ path: path.join(out, `${name}-levelup.png`) });
			const card = frame.locator('#levelup button.card, #levelup .card').first();
			await card.scrollIntoViewIfNeeded(); await card.tap(); await wait(400);
			results.push({ viewport: name, gesture: 'level-up: tap first card', closed: await frame.evaluate(() => !window.__m16.game.offer) });
		} else results.push({ viewport: name, gesture: 'level-up: no offer within 60 s' });
		results.push({ viewport: name, gesture: 'page errors', errors });
		await context.close();
	}
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ runtime: process.version, chromium: browser.version(), uiBase: process.env.UI_BASE || null, results }, null, 2) + '\n');
	for (const r of results) console.log(JSON.stringify(r));
	if (!base) {
		// Candidate expectations: no gesture moves the host page; menus scroll inside; entry, joystick and cards work.
		for (const r of results) {
			if (r.shellMoved) assert.deepEqual(r.shellMoved, [0, 0], `${r.viewport} ${r.gesture} moved the host page`);
			if (r.errors) assert.deepEqual(r.errors, [], r.viewport);
			if ('closed' in r) assert.equal(r.closed, true, `${r.viewport} card tap`);
			if ('dx' in r) assert.ok(r.dx > 100, `${r.viewport} joystick`);
			if (r.transport) assert.equal(r.running, true);
		}
		assert.ok(results.filter(r => /^menu: drag up/.test(r.gesture)).every(r => r.screenScroll[0] > 0), 'menu scrolls inside');
		console.log('Mobile Bitrix24 embedding: no gesture leaks to the host page, menus scroll inside: OK');
	}
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
