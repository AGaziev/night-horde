// Issue #228: on a portrait phone the compact toasts never lie on the rows under the slots — «Слаженность» and the
// support line («Метки союзникам · Лечение · Блок · Контроль, с») — or on the slot rows, with a short and a long left
// column and under a boss bar, and the hero stays clear (40 px above the head, #128). Real server
// (pm/hud-lines-scene.mjs; FULL=1 for the long column, SCENE=boss for the bar) and client, 2 players; two real toasts.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/hud-lines-toasts [UI_BASE=origin/main] node pm/hud-lines-toasts-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'hud-lines-toasts');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['390x844', { width: 390, height: 844 }], ['375x667', { width: 375, height: 667 }], ['320x568', { width: 320, height: 568 }]];
const TOASTS = ['Анна: связка «Гравитационный звон»', '≈ Сродство «Пламя и лёд»: Огненный посох + Ледяной шип — заморозка горит дольше и наносит урон по площади'];
const hit = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
let browser; const results = [], errors = [];
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34228);
	for (const [full, scene] of [['', ''], ['1', ''], ['', 'boss']]) for (const [name, viewport] of VIEWS) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		const tag = `${name}${full ? '-full' : ''}${scene ? '-' + scene : ''}`, url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hud-lines-toasts-'));
		const child = spawn(process.execPath, ['pm/hud-lines-scene.mjs'], { cwd: root, env: { ...process.env, FULL: full, SCENE: scene, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			assert.ok(ready, 'server up');
			const open = async (who, vp, t) => {
				const ctx = await browser.newContext({ viewport: vp, isMobile: t, hasTouch: t, deviceScaleFactor: t ? 2 : 1 });
				const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${tag} ${who}: ${e.message}`));
				if (base) for (const f of BASE_FILES) await p.route(`${url}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
				await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
				await p.locator('#menu-name').fill(who); await p.locator('#menu-name').blur();
				return p;
			};
			const A = await open('Анна', viewport, true), B = await open('Боб', { width: 1280, height: 800 }, false);
			await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
			const code = await A.evaluate(() => __nh.state.lobby.code);
			await B.locator('#menu-code').fill(code); await B.locator('#menu-join').click();
			await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 2, null, { timeout: 8000 }).catch(() => {});
			await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
			for (const p of [A, B]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			await A.waitForFunction((full) => !document.getElementById('hud-syn').hidden && !document.getElementById('hud-support').hidden && (!full || document.querySelectorAll('#hud-passives .hud-icon').length >= 6), full, { timeout: 20000 });
			if (scene) await A.waitForFunction(() => !document.getElementById('hud-boss').hidden, null, { timeout: 20000 });
			await wait(1300);
			await A.evaluate((list) => { __nh.ui.bannerUntil = 0; document.getElementById('toasts').replaceChildren(); document.querySelectorAll('.banner').forEach((b) => { b.hidden = true; }); list.forEach((t) => __nh.ui.toast(t, 'info')); }, TOASTS);
			await wait(450);
			const m = await A.evaluate(() => {
				const text = (n) => { if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null; const r = document.createRange(); r.selectNodeContents(n); const b = n.firstChild ? r.getBoundingClientRect() : n.getBoundingClientRect(); return b.width && b.height ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
				const rows = Object.fromEntries([...document.querySelectorAll('.hud-left > *'), document.getElementById('hud-support'), document.getElementById('hud-boss')].map((n) => [n.id || n.className.split(' ')[0], text(n)]).filter(([, b]) => b));
				const toasts = [...document.querySelectorAll('#toasts .toast')].map((n) => { const b = n.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; }).filter((b) => b.h);
				return { rows, toasts, W: innerWidth, H: innerHeight };
			});
			await A.screenshot({ path: path.join(out, `${tag}.png`) });
			const covers = [...new Set(m.toasts.flatMap((t) => Object.entries(m.rows).filter(([, r]) => hit(t, r)).map(([k]) => k)))];
			const head = m.H / 2 - 18, low = Math.round(Math.max(0, ...m.toasts.map((t) => t.y + t.h)));
			const onHero = m.toasts.some((t) => t.y + t.h > head - 40 && t.y < m.H / 2 + 24 && t.x < m.W / 2 + 30 && t.x + t.w > m.W / 2 - 30);
			const R = (b) => ({ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) });
			const place = await A.evaluate(() => { const t = document.getElementById('toasts'); return { side: t.dataset.side || '', lines: t.dataset.lines || '', count: t.dataset.count || '' }; });
			results.push({ tag, view: name, full: !!full, scene, place, rows: Object.fromEntries(Object.entries(m.rows).map(([k, b]) => [k, R(b)])), shown: m.toasts.length, covers, onHero, low, head: Math.round(head), toasts: m.toasts.map((t) => ({ x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.w), h: Math.round(t.h) })) });
			console.log(tag, JSON.stringify({ place, shown: m.toasts.length, covers, onHero, low, head: Math.round(head) }));
			await A.context().close(); await B.context().close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.ok(r.shown >= 1, `${r.tag}: a toast is shown`);
		assert.deepEqual(r.covers, [], `${r.tag}: toasts on the rows under the slots`);
		assert.equal(r.onHero, false, `${r.tag}: toasts within 40 px of the hero's head`);
	}
	console.log('HUD lines toasts: toasts off «Слаженность», the support line, the slot rows and the boss bar, the hero clear: OK');
}
