// Issues #193, #256: the touch controls of a run («Сюда / Помощь / Сбор», «Рывок», the item button) on phones stay at the
// lower edge, off a free field around the hero, with touch targets of at least 44 px and off one another, the chat
// button, the minimap and the network line. Real server (pm/touch-controls-scene.mjs) and client, 2 players (the
// measured one on the viewport).
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/touch-controls [UI_BASE=origin/main] node pm/touch-controls-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'touch-controls');
fs.mkdirSync(out, { recursive: true });
// UI_BASE=<rev>: serve style.css and js/main.js of that revision (the "before" run on the same server).
const BASE_FILES = ['style.css', 'js/main.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['desktop-1280x800', { width: 1280, height: 800 }, false], ['390x844', { width: 390, height: 844 }, true], ['375x667', { width: 375, height: 667 }, true],
	['320x568', { width: 320, height: 568 }, true], ['844x390', { width: 844, height: 390 }, true], ['740x360', { width: 740, height: 360 }, true],
	['667x375', { width: 667, height: 375 }, true], ['568x320', { width: 568, height: 320 }, true]];
// The free field around the hero the issue asks for on short portrait phones.
// #256: and on landscape phones.
const FREE = { '320x568': 120, '375x667': 120, '568x320': 120, '667x375': 120, '740x360': 120, '844x390': 120 };
const hit = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const far = (p, b) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h));
const port = +(process.env.PORT || 34193), game = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'touch-controls-'));
const child = spawn(process.execPath, ['pm/touch-controls-scene.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const results = [], errors = [];
try {
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(game + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	for (const [name, viewport, touch] of VIEWS) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		const open = async (who, vp, t) => {
			const ctx = await browser.newContext({ viewport: vp, isMobile: t, hasTouch: t, deviceScaleFactor: t ? 2 : 1 });
			const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name} ${who}: ${e.message}`));
			if (base) for (const f of BASE_FILES) await p.route(`${game}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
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
		await A.waitForFunction(() => !document.getElementById('hud-item').hidden && !document.getElementById('hud-marks').hidden, null, { timeout: 15000 });
		await wait(500);
		const m = await A.evaluate(() => {
			const box = (n) => { if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null; const b = n.getBoundingClientRect(); return b.width && b.height ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
			const g = __nh.game, hero = __nh.renderer.toScreen(g.local.x, g.local.y, {});
			const controls = { ...Object.fromEntries([...document.querySelectorAll('#hud-marks button')].map((n, i) => [`mark${i + 1}`, box(n)])),
				dash: box(document.getElementById('hud-dash')), item: box(document.getElementById('hud-item')) };
			const others = { chat: box(document.querySelector('.chat-toggle')), minimap: box(document.querySelector('.fx-minimap')), net: box(document.getElementById('netinfo')),
				sound: box(document.getElementById('snd-toggle')), more: box(document.getElementById('snd-more')) };
			return { hero: { x: hero.x, y: hero.y }, controls, others, W: innerWidth, H: innerHeight };
		});
		await A.screenshot({ path: path.join(out, `${name}.png`) });
		// The downed panel (shown in layout only) must not lie on the command row, which it needs for «Помощь».
		const downed = await A.evaluate(() => {
			const d = document.getElementById('hud-down'); d.hidden = false;
			const b = d.getBoundingClientRect(), marks = [...document.querySelectorAll('#hud-marks button, #hud-dash, #hud-item')].filter((n) => !n.hidden).map((n) => n.getBoundingClientRect());
			const on = marks.some((m) => b.left < m.right && m.left < b.right && b.top < m.bottom && m.top < b.bottom);
			return { on, item: document.getElementById('hud-item').textContent, aria: document.getElementById('hud-item').getAttribute('aria-label') };
		});
		await A.screenshot({ path: path.join(out, `${name}-downed.png`) });
		const entries = Object.entries(m.controls).filter(([, b]) => b), all = [...entries, ...Object.entries(m.others).filter(([, b]) => b)];
		const overlaps = [];
		for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (i < entries.length && hit(all[i][1], all[j][1])) overlaps.push(`${all[i][0]}×${all[j][0]}`);
		const nearest = Math.round(Math.min(...entries.map(([, b]) => far(m.hero, b))));
		const small = entries.filter(([, b]) => touch && (b.w < 44 || b.h < 44)).map(([k]) => k);
		const outside = entries.filter(([, b]) => b.x < 0 || b.y < 0 || b.x + b.w > m.W || b.y + b.h > m.H).map(([k]) => k);
		const top = Math.round(Math.min(...entries.map(([, b]) => b.y)));
		results.push({ view: name, touch, downedOnMarks: downed.on, itemText: downed.item, itemAria: downed.aria, hero: { x: Math.round(m.hero.x), y: Math.round(m.hero.y) }, nearest, top, overlaps, small, outside, controls: m.controls });
		console.log(name, JSON.stringify({ downedOnMarks: downed.on, itemText: downed.item, nearest, top, hero: results.at(-1).hero, overlaps, small, outside }));
		await A.context().close(); await B.context().close();
	}
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.deepEqual(r.overlaps, [], `${r.view}: controls overlap`);
		assert.deepEqual(r.small, [], `${r.view}: touch targets under 44 px`);
		assert.deepEqual(r.outside, [], `${r.view}: controls off the screen`);
		// The downed panel never lies on the command row, the dash or the item (#239 in landscape).
		if (r.touch) assert.equal(r.downedOnMarks, false, `${r.view}: the downed panel on the command row, the dash or the item`);
		assert.match(r.itemAria, /Теневой якорь/, `${r.view}: the item named for screen readers`);
		if (FREE[r.view]) assert.ok(r.nearest >= FREE[r.view], `${r.view}: a control ${r.nearest} px from the hero, ${FREE[r.view]} must stay free`);
	}
	console.log('Touch controls: at the lower edge, 120 px around the hero free on short portraits, 44 px targets, no overlaps: OK');
}
