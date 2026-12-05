// Issue #228 after #225: a hero who is down with the level-up waiting (#levelup.defer) still gets the measured toast band:
// two toasts off the slot rows, «Слаженность», the support line and the downed panel with its «Выбор улучшения ждёт
// подъёма»; after the revive the cards come back and the same band holds. Real server (pm/downed-offer-scene.mjs) and
// clients: the host on the viewport, two allies. Portrait phones only (the band is theirs).
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/hud-lines-downed [UI_BASE=origin/main] node pm/hud-lines-downed-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'hud-lines-downed');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['390x844', { width: 390, height: 844 }], ['320x568', { width: 320, height: 568 }]];
const TOASTS = ['Союзник поднял «Боевой рог» — враги рядом оглушены', 'Новый рекорд серии убийств: 120 подряд без урона'];
const hit = (a, b) => a.x < b.x + b.w - 0.5 && a.x + a.w > b.x + 0.5 && a.y < b.y + b.h - 0.5 && a.y + a.h > b.y + 0.5;
let browser; const results = [], errors = [];
const measure = async (A) => {
	await A.evaluate((list) => { __nh.ui.bannerUntil = 0; document.getElementById('toasts').replaceChildren(); document.querySelectorAll('.banner').forEach((b) => { b.hidden = true; }); list.forEach((t) => __nh.ui.toast(t, 'info')); }, TOASTS);
	await wait(450);
	return A.evaluate(() => {
		const box = (n, whole) => { if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null; const r = document.createRange(); r.selectNodeContents(n); const b = n.firstChild && !whole ? r.getBoundingClientRect() : n.getBoundingClientRect(); return b.width && b.height ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
		const rows = Object.fromEntries([...document.querySelectorAll('.hud-left > *'), document.getElementById('hud-support')].map((n) => [n.id || n.className.split(' ')[0], box(n)]).filter(([, b]) => b));
		const down = box(document.getElementById('hud-down'), true);
		if (down) rows['hud-down'] = down;
		const toasts = [...document.querySelectorAll('#toasts .toast')].map((n) => { const b = n.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; }).filter((b) => b.h);
		const t = document.getElementById('toasts');
		return { rows, toasts, place: { side: t.dataset.side || '', lines: t.dataset.lines || '', count: t.dataset.count || '' }, defer: document.getElementById('levelup').classList.contains('defer'),
			cards: document.getElementById('levelup').getClientRects().length > 0, waitLine: !document.getElementById('hud-down-offer').hidden, W: innerWidth, H: innerHeight };
	});
};
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34328);
	for (const [name, viewport] of VIEWS) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hud-lines-downed-'));
		const child = spawn(process.execPath, ['pm/downed-offer-scene.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '', UP_AT: '10' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			assert.ok(ready, 'server up');
			const open = async (who, vp, t) => {
				const ctx = await browser.newContext({ viewport: vp, isMobile: t, hasTouch: t, deviceScaleFactor: t ? 2 : 1 });
				const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${name} ${who}: ${e.message}`));
				if (base) for (const f of BASE_FILES) await p.route(`${url}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
				await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
				await p.locator('#menu-name').fill(who); await p.locator('#menu-name').blur();
				return p;
			};
			const pages = [await open('Анна', viewport, true), await open('Боб', { width: 1280, height: 800 }, false), await open('Вера', { width: 1280, height: 800 }, false)];
			const [A] = pages;
			await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
			const code = await A.evaluate(() => __nh.state.lobby.code);
			for (const p of pages.slice(1)) { await p.locator('#menu-code').fill(code); await p.locator('#menu-join').click(); }
			await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 3, null, { timeout: 8000 }).catch(() => {});
			await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
			for (const p of pages) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			await A.waitForFunction(() => !document.getElementById('hud-down').hidden && document.getElementById('levelup').classList.contains('defer'), null, { timeout: 20000, polling: 50 });
			await wait(800);
			const down = await measure(A);
			await A.screenshot({ path: path.join(out, `${name}-down.png`) });
			await A.waitForFunction(() => document.getElementById('hud-down').hidden, null, { timeout: 30000, polling: 100 });
			await wait(800);
			const up = await measure(A);
			await A.screenshot({ path: path.join(out, `${name}-up.png`) });
			for (const [phase, m] of [['down', down], ['up', up]]) {
				const covers = [...new Set(m.toasts.flatMap((t) => Object.entries(m.rows).filter(([, r]) => hit(t, r)).map(([k]) => k)))];
				const head = m.H / 2 - 18, onHero = m.toasts.some((t) => t.y + t.h > head - 40 && t.x < m.W / 2 + 30 && t.x + t.w > m.W / 2 - 30);
				results.push({ view: name, phase, place: m.place, defer: m.defer, cards: m.cards, waitLine: m.waitLine, shown: m.toasts.length, covers, onHero });
				console.log(name, phase, JSON.stringify(results.at(-1)));
			}
			for (const p of pages) await p.context().close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.ok(r.place.lines && r.place.count, `${r.view} ${r.phase}: the toast band is measured`);
		assert.ok(r.shown >= 1 && r.shown <= 2, `${r.view} ${r.phase}: one or two toasts shown`);
		assert.deepEqual(r.covers, [], `${r.view} ${r.phase}: toasts on the slot rows, the support line or the downed panel`);
		assert.equal(r.onHero, false, `${r.view} ${r.phase}: toasts within 40 px of the hero's head`);
		if (r.phase === 'down') assert.ok(r.defer && !r.cards && r.waitLine, `${r.view}: the cards wait while down`);
		else assert.ok(!r.defer && r.cards, `${r.view}: the cards are back after the revive`);
	}
	console.log('HUD lines toasts with a deferred level-up: the band holds while down and after the revive: OK');
}
