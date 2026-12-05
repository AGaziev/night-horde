// Issue #192: allies off one edge of the screen who write at almost the same time get «💬 Имя: текст» captions by their
// arrows at the edge; the captions must not overlap and both (all) must read. Real server (pm/edge-labels-scene.mjs:
// three allies far to the east, a few px apart) and clients; the host is measured on desktop and phone sizes.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/edge-labels [UI_BASE=origin/main] node pm/edge-labels-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'edge-labels');
fs.mkdirSync(out, { recursive: true });
// UI_BASE=<rev>: serve the client files of that revision (the "before" run on the same server).
const BASE_FILES = ['style.css', 'js/display.js', 'js/render.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['desktop-1280x800', { width: 1280, height: 800 }, false], ['390x844', { width: 390, height: 844 }, true], ['320x568', { width: 320, height: 568 }, true], ['844x390', { width: 844, height: 390 }, true]];
const NAMES = ['Анна', 'Боб', 'Вера', 'Гоша'], SAY = ['Держу центр, иду к аванпосту', 'Нужна помощь у костра', 'Сундук на севере, бегу'];
const hit = (a, b) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const port = +(process.env.PORT || 34192), game = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-labels-'));
const child = spawn(process.execPath, ['pm/edge-labels-scene.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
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
		const pages = [await open(NAMES[0], viewport, touch)];
		for (const n of NAMES.slice(1)) pages.push(await open(n, { width: 800, height: 600 }, false));
		const [A] = pages;
		await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
		const code = await A.evaluate(() => __nh.state.lobby.code);
		for (const p of pages.slice(1)) { await p.locator('#menu-code').fill(code); await p.locator('#menu-join').click(); }
		await A.waitForFunction((n) => document.querySelectorAll('#lobby-players li').length >= n, NAMES.length, { timeout: 8000 }).catch(() => {});
		await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
		for (const p of pages) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
		await wait(600);
		// The three allies write at the same moment.
		await Promise.all(pages.slice(1).map((p, i) => p.evaluate((text) => __nh.net.send({ t: 'chat', text, cid: 'edge-' + Math.random().toString(36).slice(2) }), SAY[i])));
		await A.waitForFunction((n) => document.querySelectorAll('.fx-arrow-chat').length >= n && [...document.querySelectorAll('.fx-arrow-chat')].filter((e) => e.style.display !== 'none').length >= n, NAMES.length - 1, { timeout: 8000 }).catch(() => {});
		await wait(300);
		const m = await A.evaluate(() => {
			const labels = [...document.querySelectorAll('.fx-arrow-chat')].filter((e) => e.style.display !== 'none').map((e) => { const s = e.querySelector('span'), b = s.getBoundingClientRect(), a = e.querySelector('svg').getBoundingClientRect(); return { text: s.textContent, x: b.x, y: b.y, w: b.width, h: b.height, ax: a.x + a.width / 2, ay: a.y + a.height / 2 }; });
			const hud = ['.hud-top', '.fx-minimap', '#snd', '#chat-toggle'].map((s) => document.querySelector(s)).filter((n) => n && !n.closest('[hidden]')).map((n) => { const b = n.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
			return { labels, W: innerWidth, H: innerHeight };
		});
		await A.screenshot({ path: path.join(out, `${name}.png`) });
		// With a burst of four toasts (#191: on desktop a shelf on the right) the captions stay readable: the allies write
		// again and the toasts come at the same moment.
		await Promise.all(pages.slice(1).map((p, i) => p.evaluate((text) => __nh.net.send({ t: 'chat', text, cid: 'edge2-' + Math.random().toString(36).slice(2) }), SAY[(i + 1) % SAY.length])));
		await A.waitForFunction((n) => [...document.querySelectorAll('.fx-arrow-chat')].filter((e) => e.style.display !== 'none').length >= n, NAMES.length - 1, { timeout: 8000 }).catch(() => {});
		const toasted = await A.evaluate(() => {
			['Элита: Вампирская — в награду сундук или золото', 'Аванпост 2 зачищен. Сундук даст команде опыт и лечение',
				'≈ Сродство «Пламя и лёд»: Огненный посох + Ледяной шип — заморозка горит дольше и наносит урон по площади', 'Владыка поглотил орду']
				.forEach((t) => __nh.ui.toast(t, 'info'));
			return new Promise((done) => setTimeout(() => {
				const box = (n) => { const b = n.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
				done({ toasts: [...document.querySelectorAll('#toasts .toast')].map(box).filter((b) => b.h), labels: [...document.querySelectorAll('.fx-arrow-chat')].filter((e) => e.style.display !== 'none').map((e) => box(e.querySelector('span'))) });
			}, 400));
		});
		await A.screenshot({ path: path.join(out, `${name}-toasts.png`) });
		const underToasts = toasted.labels.filter((l) => toasted.toasts.some((t) => hit(l, t))).length, toastedLabels = toasted.labels.length;
		const overlaps = [];
		for (let i = 0; i < m.labels.length; i++) for (let j = i + 1; j < m.labels.length; j++) if (hit(m.labels[i], m.labels[j])) overlaps.push(`${i}×${j}`);
		const outside = m.labels.filter((l) => l.x < -0.5 || l.y < -0.5 || l.x + l.w > m.W + 0.5 || l.y + l.h > m.H + 0.5).length;
		const authors = NAMES.slice(1).filter((n) => m.labels.some((l) => l.text.includes(n)));
		const east = m.labels.every((l) => l.ax > m.W * 0.6);
		results.push({ view: name, underToasts, toastedLabels, shown: m.labels.length, overlaps, outside, authors, east, labels: m.labels.map((l) => ({ text: l.text, x: Math.round(l.x), y: Math.round(l.y), w: Math.round(l.w), h: Math.round(l.h) })) });
		console.log(name, JSON.stringify({ underToasts, toastedLabels, shown: m.labels.length, overlaps, outside, authors: authors.length, east }));
		for (const p of pages) await p.context().close();
	}
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.equal(r.shown, NAMES.length - 1, `${r.view}: a caption per writing ally`);
		assert.deepEqual(r.overlaps, [], `${r.view}: captions overlap`);
		assert.equal(r.outside, 0, `${r.view}: captions off the screen`);
		assert.equal(r.authors.length, NAMES.length - 1, `${r.view}: every author named`);
		assert.ok(r.east, `${r.view}: arrows still point east`);
		assert.equal(r.toastedLabels, NAMES.length - 1, `${r.view}: captions shown with the toasts`);
		if (r.view.startsWith('desktop')) assert.equal(r.underToasts, 0, `${r.view}: captions under the toast shelf`);
	}
	console.log('Edge chat captions: apart, on the screen, every author named, arrows on the allies: OK');
}
