// #324: caught by «Капкан» on a portrait phone, the tug hint «◀ тапайте ▶» and the chain icon under the hero are not
// covered by any visible layer: toasts, the banner, the support line, the column, the bars and buttons. Overlap of the
// rectangles (not elementFromPoint): the hint's box from the hero's screen point, the zoom and the measured text and
// icon. Measured in the first second of the catch with the toasts of the phase start on screen (the real texts of
// main.js) and again a second later. 320×568, 375×667, 390×844; the fullest column (pm/tug-zones-scene.mjs) and an
// ordinary one (COLUMN=plain). UI_BASE=<ref> serves that ref's render.js, ui.js and main.js (frames «before»; NO_ASSERT=1).
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/trap-hint [VIEWS=375x667] [COLUMNS=full] node pm/trap-hint-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'trap-hint');
fs.mkdirSync(out, { recursive: true });
const base = process.env.UI_BASE ? Object.fromEntries(['render.js', 'ui.js', 'main.js'].map((f) => [f,
	execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/js/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['320x568', { width: 320, height: 568 }], ['375x667', { width: 375, height: 667 }], ['390x844', { width: 390, height: 844 }]]
	.filter(([n]) => !process.env.VIEWS || process.env.VIEWS.split(',').includes(n));
const COLUMNS = ['full', 'plain'].filter((c) => !process.env.COLUMNS || process.env.COLUMNS.split(',').includes(c));
const TOASTS = ['Тьма сомкнётся кольцом. Убьёте Владыку — рассвет наступит сразу', '≈ Сродство «Тиски»: Оберег + Иней — удар по врагу, только что задетому другим, +35% урона'];
const LAYERS = '#toasts > .toast, #banner, #hud-support, .hud-left > *, .hud-center > *, .hud-right > *, .hud-xp, #hud-allies, #hud-pause,'
	+ ' #hud-boss, #hud-marks, #hud-dash, #hud-item, #hud-down, #snd, #chat-toggle';
const probe = (LAYERS) => {
	const { renderer: r, game } = window.__nh, p = game.playerPos(game.me, {}), s = r.toScreen(p.x, p.y, {}), z = r.zoom;
	const c = document.createElement('canvas').getContext('2d'); c.font = 'bold 16px sans-serif';
	const tw = c.measureText('◀ тапайте ▶').width, icon = r.sprites?.get?.('lord_chain_icon'), k = 0.5 * 1.4;
	// The box drawn by render.js: the hint (16 px bold, centred at +62) and the chain icon (anchor at +88); after #324 the
	// renderer reports where it put them (renderer.trapHint), before it they were always there.
	const hw = Math.max(tw / 2 + 2, icon ? Math.max(icon.ax, icon.cw - icon.ax) * k : 0) * z;
	const plain = { left: s.x - hw, top: s.y + Math.min(62 - 11, icon ? 88 - icon.ay * k : 99) * z, right: s.x + hw,
		bottom: s.y + Math.max(62 + 11, icon ? 88 + (icon.ch - icon.ay) * k : 0) * z };
	const hint = r.trapHint ?? plain;
	const name = (n) => n.id ? '#' + n.id : n.className ? '.' + String(n.className).split(' ')[0] : n.tagName;
	const layers = [...document.querySelectorAll(LAYERS)].filter((n) => !n.closest('[hidden]') && getComputedStyle(n).display !== 'none'
		&& getComputedStyle(n).visibility !== 'hidden' && +getComputedStyle(n).opacity > 0.05)
		.map((n) => ({ n: name(n), text: n.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), b: n.getBoundingClientRect() })).filter((o) => o.b.width && o.b.height);
	const R = (b) => [b.left, b.top, b.right, b.bottom].map(Math.round);
	const over = layers.filter(({ b }) => b.left < hint.right && b.right > hint.left && b.top < hint.bottom && b.bottom > hint.top);
	return { hero: [Math.round(s.x), Math.round(s.y)], zoom: +z.toFixed(3), hint: R(hint), moved: !!r.trapHint && Math.round(r.trapHint.top) !== Math.round(plain.top),
		toasts: layers.filter((o) => o.n === '.toast').map((o) => [o.text, R(o.b)]), support: layers.filter((o) => o.n === '#hud-support').map((o) => [o.text, R(o.b)]),
		over: over.map((o) => [o.n, o.text, R(o.b)]) };
};
let browser; const results = [], errors = [];
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34324);
	for (const column of COLUMNS) for (const [view, viewport] of VIEWS) {
		const game = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trap-hint-'));
		const child = spawn(process.execPath, ['pm/trap-hint-scene.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '', COLUMN: column }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(game + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			assert.ok(ready, 'server up');
			const ctx = await browser.newContext({ viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
			const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${column} ${view}: ${e.message}`));
			if (base) for (const [f, body] of Object.entries(base)) await p.route(`${game}/js/${f}*`, (r) => r.fulfill({ contentType: 'text/javascript', body }));
			await p.goto(game + '/'); await p.waitForFunction(() => window.__nh?.net.connected);
			await p.locator('#menu-create').click(); await p.waitForSelector('#screen-lobby:not([hidden])');
			await p.locator('#lobby-start').scrollIntoViewIfNeeded(); await p.locator('#lobby-start').click();
			await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			await p.waitForFunction(() => !document.getElementById('hud-support').hidden, null, { timeout: 15000 });
			await p.waitForFunction(() => !!__nh.game.myTrap(), null, { timeout: 60000 });
			const natural = await p.evaluate(probe, LAYERS);
			// The toasts of a phase start, at the catch (they come together at the start of a phase of the finale).
			await p.evaluate((list) => { for (const t of list) __nh.ui.toast(t, 'info'); }, TOASTS);
			await wait(300);
			const first = await p.evaluate(probe, LAYERS);
			await p.screenshot({ path: path.join(out, `${column}-${view}-1-caught.png`) });
			await wait(1100);
			const later = await p.evaluate(probe, LAYERS);
			await p.screenshot({ path: path.join(out, `${column}-${view}-2-later.png`) });
			const r = { column, view, natural, first, later, caught: await p.evaluate(() => !!__nh.game.myTrap()) };
			results.push(r);
			console.log(column, view, JSON.stringify({ hint: first.hint, moved: first.moved, over: first.over, laterOver: later.over, toasts: first.toasts.map((t) => t[1]) }));
			await ctx.close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.ok(r.caught, `${r.column} ${r.view}: still caught at the second probe`);
		assert.ok(r.first.toasts.length > 0, `${r.column} ${r.view}: the toasts of the phase start are on screen`);
		for (const k of ['natural', 'first', 'later']) assert.deepEqual(r[k].over, [], `${r.column} ${r.view} (${k}): nothing over the hint and the chain ${JSON.stringify(r[k].hint)}`);
	}
	console.log('Trap hint: the tug hint and the chain icon clear of toasts, support line and HUD on', COLUMNS.join(', '), '×', VIEWS.map(([n]) => n).join(', '), ': OK');
}
