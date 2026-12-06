// #311: with the fullest left HUD (column, «Слаженность», every support line) the edge pointers to the ally («● Боб»)
// and the Lord («☠ Владыка») off the left edge keep their icon and caption off the sound buttons, the rows of the
// column, the support line, the chat button, the command row, the item and «Рывок», still on the left and turned to their target.
// 568×320, 320×568, 844x390, 390×844 (touch, DPR 2); real server (pm/edge-hud-scene.mjs) and client.
// UI_BASE=<ref> serves that ref's render.js and display.js (frames «before»; NO_ASSERT=1).
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/edge-hud [VIEWS=568x320] node pm/edge-hud-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'edge-hud');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['js/render.js', 'js/display.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['568x320', { width: 568, height: 320 }], ['320x568', { width: 320, height: 568 }], ['844x390', { width: 844, height: 390 }], ['390x844', { width: 390, height: 844 }]]
	.filter(([n]) => !process.env.VIEWS || process.env.VIEWS.split(',').includes(n));
// Bearings from the host in the scene (world px): the ally 1400 west and 300 south, the Lord 1200 west and 200 north.
const WANT = { ally: Math.atan2(300, -1400), lord: Math.atan2(-200, -1200) };
const hit = (a, b) => a.x < b.x + b.w - 0.5 && a.x + a.w > b.x + 0.5 && a.y < b.y + b.h - 0.5 && a.y + a.h > b.y + 0.5;
let browser; const results = [], errors = [];
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34311);
	for (const [view, viewport] of VIEWS) {
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'edge-hud-'));
		const child = spawn(process.execPath, ['pm/edge-hud-scene.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			assert.ok(ready, 'server up');
			const open = async (name, opts) => {
				const p = await (await browser.newContext(opts)).newPage();
				p.on('pageerror', (e) => errors.push(`${view} ${name}: ${e.message}`));
				if (base) for (const f of BASE_FILES) await p.route(`${url}/${f}*`, (r) => r.fulfill({ contentType: 'text/javascript', body: base[f] }));
				await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
				await p.locator('#menu-name').fill(name); await p.locator('#menu-name').blur();
				return p;
			};
			const A = await open('Анна', { viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }), B = await open('Боб', { viewport: { width: 1280, height: 800 } });
			await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
			const code = await A.evaluate(() => __nh.state.lobby.code);
			await B.locator('#menu-code').fill(code); await B.locator('#menu-join').click();
			await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 2, null, { timeout: 8000 }).catch(() => {});
			await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
			for (const p of [A, B]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			await A.waitForFunction(() => document.querySelectorAll('#hud-weapons .hud-icon').length >= 6 && !document.getElementById('hud-syn').hidden && !document.getElementById('hud-support').hidden
				&& [...document.querySelectorAll('.fx-arrow')].some((n) => n.style.display !== 'none' && n.textContent.startsWith('☠'))
				&& [...document.querySelectorAll('.fx-arrow-ally')].some((n) => n.style.display !== 'none'), null, { timeout: 60000 }).catch(async (e) => {
				console.error(view, 'waiting:', JSON.stringify(await A.evaluate(() => ({ weapons: document.querySelectorAll('#hud-weapons .hud-icon').length, syn: !document.getElementById('hud-syn').hidden,
					support: !document.getElementById('hud-support').hidden, arrows: [...document.querySelectorAll('.fx-arrow')].filter((n) => n.style.display !== 'none').map((n) => n.className + ' ' + n.textContent), fin: __nh.game.finale?.(), list: (__nh.renderer.arrowList(__nh.game, performance.now() / 1000) ?? []).map((a) => a.name), p: __nh.game.latest()?.p?.map((r) => r.slice(0, 4)), pool: document.querySelectorAll(".fx-arrow").length }))));
				throw e;
			});
			await wait(1300); // the obstacles and the captions are measured twice a second
			const m = await A.evaluate(() => {
				const box = (n, text) => { if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null; let b = n.getBoundingClientRect();
					if (text && n.firstChild) { const r = document.createRange(); r.selectNodeContents(n); const t = r.getBoundingClientRect(); if (t.width) b = t; }
					return b.width && b.height ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
				const keep = [];
				const add = (k, n, text) => { const b = box(n, text); if (b) keep.push({ k, ...b }); };
				add('snd-toggle', document.getElementById('snd-toggle')); add('snd-more', document.getElementById('snd-more')); add('support', document.getElementById('hud-support'), true);
				add('chat', document.getElementById('chat-toggle')); add('item', document.getElementById('hud-item')); add('dash', document.getElementById('hud-dash'));
				for (const n of document.querySelectorAll('.hud-left > *')) add(n.id || n.className.split(' ')[0], n, n.children.length === 0);
				for (const n of document.querySelectorAll('#hud-marks button')) add(n.id || 'mark', n);
				const arrows = [...document.querySelectorAll('.fx-arrow')].filter((n) => n.style.display !== 'none' && (n.classList.contains('fx-arrow-ally') || n.textContent.startsWith('☠'))).map((n) => {
					const poly = n.querySelector('polygon').getBoundingClientRect(), label = n.querySelector('span').getBoundingClientRect();
					const rot = +(/rotate\(([-\d.]+)rad\)/.exec(n.querySelector('svg').style.transform)?.[1] ?? NaN);
					return { who: n.classList.contains('fx-arrow-ally') ? 'ally' : 'lord', text: n.textContent, rot, icon: { x: poly.x, y: poly.y, w: poly.width, h: poly.height }, label: { x: label.x, y: label.y, w: label.width, h: label.height } };
				});
				return { keep, arrows, W: innerWidth, H: innerHeight };
			});
			await A.screenshot({ path: path.join(out, `${view}.png`) });
			const arrows = m.arrows.map((a) => ({ who: a.who, text: a.text, rot: +a.rot.toFixed(3), skew: +Math.abs(Math.atan2(Math.sin(a.rot - WANT[a.who]), Math.cos(a.rot - WANT[a.who]))).toFixed(3),
				left: a.icon.x + a.icon.w / 2 < m.W / 2, icon: [a.icon.x, a.icon.y, a.icon.w, a.icon.h].map(Math.round), label: [a.label.x, a.label.y, a.label.w, a.label.h].map(Math.round),
				iconHits: m.keep.filter((k) => hit(a.icon, k)).map((k) => k.k), labelHits: m.keep.filter((k) => hit(a.label, k)).map((k) => k.k),
				labelOut: a.label.x < 0 || a.label.y < 0 || a.label.x + a.label.w > m.W || a.label.y + a.label.h > m.H }));
			const r = { view, arrows };
			results.push(r); console.log(JSON.stringify(r));
			await A.context().close(); await B.context().close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.deepEqual(r.arrows.map((a) => a.who).sort(), ['ally', 'lord'], `${r.view}: both pointers shown`);
		for (const a of r.arrows) {
			assert.deepEqual([a.iconHits, a.labelHits], [[], []], `${r.view} ${a.text}: icon and caption off the left HUD`);
			assert.ok(!a.labelOut && a.left, `${r.view} ${a.text}: on the left, caption on the screen`);
			assert.ok(a.skew <= 0.25, `${r.view} ${a.text}: turned to the target (${a.skew} rad off)`);
		}
	}
	console.log('Edge pointers: the ally and the Lord off the left edge keep clear of the sound buttons, the column, the support line and the command row, turned to them, on', VIEWS.map(([n]) => n).join(', '), ': OK');
}
