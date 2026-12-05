// Issue #250: with the fullest left HUD column (6 weapons, 6 artifacts, 2 items, embers, «Слаженность», the victory
// banner) no row of the column lies on the sound button or «…», and the sound buttons stay on the screen, off the chat
// button, the dash, the item, the command row and the minimap. Real server (pm/left-column-scene.mjs) and client.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/left-column [UI_BASE=origin/main] node pm/left-column-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'left-column');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['320x568', { width: 320, height: 568 }, true], ['375x667', { width: 375, height: 667 }, true], ['390x844', { width: 390, height: 844 }, true],
	['568x320', { width: 568, height: 320 }, true], ['844x390', { width: 844, height: 390 }, true], ['desktop-1280x800', { width: 1280, height: 800 }, false]];
const hit = (a, b) => a.x < b.x + b.w - 2 && b.x < a.x + a.w - 2 && a.y < b.y + b.h - 2 && b.y < a.y + a.h - 2;
const port = +(process.env.PORT || 34250), game = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'left-column-'));
const child = spawn(process.execPath, ['pm/left-column-scene.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const results = [], errors = [];
try {
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(game + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of VIEWS) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
		const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
		if (base) for (const f of BASE_FILES) await p.route(`${game}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
		await p.goto(game + '/'); await p.waitForFunction(() => window.__nh?.net.connected);
		await p.locator('#menu-create').click(); await p.waitForSelector('#screen-lobby:not([hidden])');
		await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').click();
		await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await p.waitForFunction(() => document.querySelectorAll('#hud-weapons .hud-icon').length >= 6 && document.querySelectorAll('#hud-passives .hud-icon').length >= 6
			&& !document.getElementById('hud-embers').hidden && !document.getElementById('hud-syn').hidden && !document.getElementById('hud-trophy').hidden, null, { timeout: 15000 });
		await p.evaluate(() => { document.getElementById('toasts').replaceChildren(); document.querySelectorAll('.banner').forEach((b) => { b.hidden = true; }); });
		await wait(1300); // a lazy re-measure has time to run
		const m = await p.evaluate(() => {
			const box = (n) => { if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null; const b = n.getBoundingClientRect(); return b.width && b.height ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
			const text = (n) => { const b0 = box(n); if (!b0) return null; const r = document.createRange(); r.selectNodeContents(n); const b = n.firstChild ? r.getBoundingClientRect() : null; return b && b.width ? { x: b.x, y: b.y, w: b.width, h: b.height } : b0; };
			const rows = Object.fromEntries([...document.querySelectorAll('.hud-left > *')].map((n) => [n.id || n.className.split(' ')[0], text(n)]).filter(([, b]) => b));
			const sound = { toggle: box(document.getElementById('snd-toggle')), more: box(document.getElementById('snd-more')) };
			const others = { chat: box(document.querySelector('.chat-toggle')), dash: box(document.getElementById('hud-dash')), item: box(document.getElementById('hud-item')), minimap: box(document.querySelector('.fx-minimap')),
				...Object.fromEntries([...document.querySelectorAll('#hud-marks button')].map((n, i) => [`mark${i + 1}`, box(n)])) };
			return { rows, sound, others, W: innerWidth, H: innerHeight, top: getComputedStyle(document.getElementById('snd')).top };
		});
		await p.screenshot({ path: path.join(out, `${name}.png`) });
		const onSound = [], soundOn = [];
		for (const [k, r] of Object.entries(m.rows)) for (const [s, b] of Object.entries(m.sound)) if (b && hit(r, b)) onSound.push(`${k}×${s}`);
		for (const [s, b] of Object.entries(m.sound)) { if (!b) continue; for (const [k, o] of Object.entries(m.others)) if (o && hit(b, o)) soundOn.push(`${s}×${k}`); if (b.y < 0 || b.y + b.h > m.H) soundOn.push(`${s}×edge`); }
		results.push({ view: name, onSound, soundOn, sound: Object.fromEntries(Object.entries(m.sound).map(([k, b]) => [k, b && Math.round(b.y)])), colBottom: Math.round(Math.max(...Object.values(m.rows).map((r) => r.y + r.h))), top: m.top });
		console.log(name, JSON.stringify(results.at(-1)));
		await ctx.close();
	}
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.deepEqual(r.onSound, [], `${r.view}: rows of the left column on the sound buttons`);
		assert.deepEqual(r.soundOn, [], `${r.view}: the sound buttons on other controls or off the screen`);
	}
	console.log('Left column: no row on the sound buttons with the fullest column; the sound buttons on the screen off the controls: OK');
}
