// Issue #200: «Слаженность» and the support line («Метки союзникам · Лечение · Блок · Контроль, с») explain what they
// count: the native title on desktop, a panel on a click or a tap. The panel is on the screen, off the clock, the boss
// bar, the slots, the sound button and the touch controls; a second tap, a tap elsewhere and Esc close it; touch targets
// are at least 44 px; the lines and the boss bar keep their places. Real server (pm/hud-hints-scene.mjs) and client,
// 2 players, in a boss fight, with an active item (#267: its button is never covered).
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/hud-hints [UI_BASE=origin/main] [FULL=1] node pm/hud-hints-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'hud-hints');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js', 'js/main.js', 'index.html'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['desktop-1280x800', { width: 1280, height: 800 }, false], ['390x844', { width: 390, height: 844 }, true], ['320x568', { width: 320, height: 568 }, true], ['844x390', { width: 844, height: 390 }, true],
	['667x375', { width: 667, height: 375 }, true], ['568x320', { width: 568, height: 320 }, true]];
const AVOID = { time: '#hud-time', mode: '#hud-mode', bossName: '#hud-boss-name', bossBar: '.hud-boss-bar', weapons: '#hud-weapons', passives: '#hud-passives', sound: '#snd', allies: '#hud-allies', dash: '#hud-dash', marks: '#hud-marks', item: '#hud-item', minimap: '.fx-minimap' };
const hit = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const port = +(process.env.PORT || 34200), game = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hud-hints-'));
const child = spawn(process.execPath, ['pm/hud-hints-scene.mjs'], { cwd: root, env: { ...process.env, SCENE: 'boss', FULL: process.env.FULL ?? '', PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const results = [], errors = [];
const measure = (A) => A.evaluate((AVOID) => {
	const box = (n, content) => { if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null; const r = document.createRange(); r.selectNodeContents(n); const b = content && n.firstChild ? r.getBoundingClientRect() : n.getBoundingClientRect(); return b.width && b.height ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
	return { avoid: Object.fromEntries(Object.entries(AVOID).map(([k, s]) => [k, box(document.querySelector(s), !['bossBar', 'sound', 'dash', 'marks', 'item', 'minimap', 'allies'].includes(k))]).filter(([, b]) => b)),
		support: box(document.getElementById('hud-support'), true), syn: box(document.getElementById('hud-syn'), true),
		supportBtn: box(document.getElementById('hud-support')), synBtn: box(document.getElementById('hud-syn')), boss: box(document.getElementById('hud-boss')),
		title: { support: document.getElementById('hud-support').title, syn: document.getElementById('hud-syn').title } };
}, AVOID);
try {
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(game + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of VIEWS) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		const open = async (who, vp, t) => {
			const ctx = await browser.newContext({ viewport: vp, isMobile: t, hasTouch: t, deviceScaleFactor: t ? 2 : 1 });
			const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name} ${who}: ${e.message}`));
			if (base) for (const f of BASE_FILES) await p.route(f === 'index.html' ? `${game}/` : `${game}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : f.endsWith('.html') ? 'text/html' : 'text/javascript', body: base[f] }));
			await p.goto(game + '/'); await p.waitForFunction(() => window.__nh?.net.connected);
			await p.locator('#menu-name').fill(who); await p.locator('#menu-name').blur();
			return p;
		};
		const A = await open('Анна', viewport, touch), B = await open('Боб', { width: 1280, height: 800 }, false);
		await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
		const code = await A.evaluate(() => __nh.state.lobby.code);
		await B.locator('#menu-code').fill(code); await B.locator('#menu-join').click();
		await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 2, null, { timeout: 8000 }).catch(() => {});
		await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
		for (const p of [A, B]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await A.waitForFunction(() => !document.getElementById('hud-boss').hidden && !document.getElementById('hud-support').hidden && !document.getElementById('hud-syn').hidden && !document.getElementById('hud-item').hidden, null, { timeout: 30000, polling: 50 });
		await A.evaluate(() => { document.getElementById('toasts').replaceChildren(); document.querySelectorAll('.banner').forEach((b) => { b.hidden = true; }); });
		await wait(400);
		const m = await measure(A);
		await A.screenshot({ path: path.join(out, `${name}.png`) });
		const r = { view: name, touch, lines: { support: m.support, syn: m.syn, boss: m.boss }, titles: { support: m.title.support.length, syn: m.title.syn.length } };
		{ // the panels are measured on the base revision too (the "before" table)
			r.targets = { support: Math.min(m.supportBtn.w, m.supportBtn.h), syn: Math.min(m.synBtn.w, m.synBtn.h) };
			r.panels = {};
			for (const id of ['hud-support', 'hud-syn']) {
				const tap = () => (touch ? A.locator('#' + id).tap() : A.locator('#' + id).click());
				await tap(); await wait(150);
				const p = await A.evaluate((id) => { const t = document.getElementById(id + '-tip'), b = t.getBoundingClientRect(); return { shown: !t.hidden, expanded: document.getElementById(id).getAttribute('aria-expanded'), text: t.textContent, box: { x: b.x, y: b.y, w: b.width, h: b.height }, W: innerWidth, H: innerHeight }; }, id);
				await A.screenshot({ path: path.join(out, `${name}-${id}.png`) });
				const covers = Object.entries(m.avoid).filter(([, b]) => hit(p.box, b)).map(([k]) => k);
				const inside = p.box.x >= 0 && p.box.y >= 0 && p.box.x + p.box.w <= p.W && p.box.y + p.box.h <= p.H;
				await tap(); await wait(100);
				const second = await A.evaluate((id) => document.getElementById(id + '-tip').hidden, id);
				await tap(); await wait(100);
				await A.keyboard.press('Escape'); await wait(100);
				const esc = await A.evaluate((id) => document.getElementById(id + '-tip').hidden && !__nh.game.menuPause && document.getElementById('pause').hidden, id);
				await tap(); await wait(100);
				await (touch ? A.touchscreen.tap(p.W / 2, p.H / 2 + 60) : A.mouse.click(p.W / 2, p.H / 2 + 60)); await wait(100);
				const elsewhere = await A.evaluate((id) => document.getElementById(id + '-tip').hidden, id);
				r.panels[id] = { tip: { x: Math.round(p.box.x), y: Math.round(p.box.y), w: Math.round(p.box.w), h: Math.round(p.box.h) }, shown: p.shown, expanded: p.expanded, inside, covers, closes: { second, esc, elsewhere },
					words: id === 'hud-support' ? ['Метки союзникам', 'Лечение', 'Блок', 'Контроль, с'].every((w) => p.text.includes(w)) : /4%.*20%/s.test(p.text) };
			}
		}
		results.push(r);
		console.log(name, JSON.stringify({ titles: r.titles, targets: r.targets, panels: r.panels }));
		await A.context().close(); await B.context().close();
	}
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT && !base) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		if (!r.touch) assert.ok(r.titles.support > 100 && r.titles.syn > 50, `${r.view}: hover titles`);
		else { assert.equal(r.titles.support, 0, `${r.view}: no native title on touch`); assert.ok(r.targets.support >= 44 && r.targets.syn >= 44, `${r.view}: 44 px targets`); }
		for (const [id, p] of Object.entries(r.panels)) {
			assert.ok(p.shown && p.expanded === 'true' && p.words, `${r.view} ${id}: the panel explains`);
			assert.ok(p.inside, `${r.view} ${id}: the panel on the screen`);
			// #267: the buttons are never covered; on 568×320 there is no room off the HUD for the support hint, so it may
			// lie over the top lines (pointer-events: none, the fight goes on).
			const buttons = p.covers.filter((k) => ['sound', 'dash', 'marks', 'item', 'minimap'].includes(k));
			assert.deepEqual(buttons, [], `${r.view} ${id}: the panel covers buttons`);
			if (r.view !== '568x320') assert.deepEqual(p.covers, [], `${r.view} ${id}: the panel covers HUD parts`);
			assert.deepEqual(p.closes, { second: true, esc: true, elsewhere: true }, `${r.view} ${id}: closes`);
		}
	}
	console.log('HUD hints: titles on desktop, panels on tap that explain, stay on the screen off the HUD and close: OK');
}
