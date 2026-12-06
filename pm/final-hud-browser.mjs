// Issue #189: the top HUD of the finale (the Lord's rage, 3 players) and of a boss fight with full 6 + 6 slots on phones.
// Real server (pm/final-hud-scene.mjs) and client; the measured player is on the viewport, two allies on desktop.
// Checks that the clock, the mode line, the dawn plate, the outposts line, the kills, the boss bar and the slot rows do
// not overlap each other or the sound button, and that in landscape the top block takes at most a third of the height.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/final-hud [UI_BASE=origin/main] node pm/final-hud-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'final-hud');
fs.mkdirSync(out, { recursive: true });
// UI_BASE=<rev>: serve the client files of that revision (the "before" run on the same server).
const BASE_FILES = ['style.css', 'js/ui.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['desktop-1280x800', { width: 1280, height: 800 }, false], ['390x844', { width: 390, height: 844 }, true],
	['320x568', { width: 320, height: 568 }, true], ['568x320', { width: 568, height: 320 }, true], ['844x390', { width: 844, height: 390 }, true]];
const ONLY = process.env.VIEWS?.split(',');
// Pieces of the top HUD that must not overlap one another.
const PARTS = { time: '#hud-time', mode: '#hud-mode', peak: '#hud-peak', outposts: '#hud-outposts', kills: '.hud-kills', bossName: '#hud-boss-name',
	bossBar: '.hud-boss-bar', hp: '.hud-hp', weapons: '#hud-weapons', passives: '#hud-passives', relics: '#hud-relics', syn: '#hud-syn',
	support: '#hud-support', sound: '#snd', pause: '#hud-pause', allies: '#hud-allies', level: '#hud-level' };
// Text boxes of stacked lines touch by a pixel or two (negative margins); a real overlap is deeper.
const hit = (a, b) => a.x < b.x + b.w - 2 && b.x < a.x + a.w - 2 && a.y < b.y + b.h - 2 && b.y < a.y + a.h - 2;
let browser; const results = [], errors = [];
async function server(scene, port) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'final-hud-'));
	const child = spawn(process.execPath, ['pm/final-hud-scene.mjs'], { cwd: root, env: { ...process.env, SCENE: scene, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	return async () => { child.kill(); await once(child, 'exit').catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); };
}
async function client(url, name, view, tag) {
	const [, viewport, touch] = view;
	const ctx = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
	const p = await ctx.newPage();
	p.on('pageerror', (e) => errors.push(`${tag} ${name}: ${e.message}`));
	if (base) for (const f of BASE_FILES) await p.route(`${url}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
	await p.goto(url);
	await p.waitForFunction(() => window.__nh?.net.connected);
	await p.locator('#menu-name').fill(name);
	await p.locator('#menu-name').blur();
	return p;
}
const measure = (page) => page.evaluate((PARTS) => {
	const box = {};
	for (const [k, sel] of Object.entries(PARTS)) {
		const n = document.querySelector(sel);
		if (!n || n.closest('[hidden]') || !n.getClientRects().length) continue;
		// A line measures by its content (text, icons of a slot row), not by the full-width block.
		const r = document.createRange(); r.selectNodeContents(n);
		const b = n.firstChild && !['sound', 'bossBar'].includes(k) ? r.getBoundingClientRect() : n.getBoundingClientRect();
		if (b.width && b.height) box[k] = { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) };
	}
	// Lines a text takes: distinct tops of its line boxes.
	const lines = (sel) => { const n = document.querySelector(sel); if (!n || n.hidden) return 0; const r = document.createRange(); r.selectNodeContents(n); return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size; };
	return { box, texts: { mode: document.getElementById('hud-mode').textContent, peak: document.getElementById('hud-peak').textContent, boss: document.getElementById('hud-boss-name').textContent },
		modeLines: lines('#hud-mode'), bossLines: lines('#hud-boss-name') };
}, PARTS);
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34189);
	for (const scene of ['lord', 'boss']) for (const view of VIEWS) {
		if (ONLY && !ONLY.includes(view[0])) continue;
		const tag = `${scene}-${view[0]}`, url = `http://127.0.0.1:${++port}`;
		const stop = await server(scene, port);
		try {
			const pages = [];
			const desk = VIEWS[0];
			for (let i = 0; i < 3; i++) pages.push(await client(url, ['Анна', 'Боб', 'Вера'][i], i === 0 ? view : desk, tag));
			const [A] = pages;
			await A.locator('#menu-create').click();
			await A.waitForFunction(() => __nh.state.lobby?.code);
			const code = await A.evaluate(() => __nh.state.lobby.code);
			for (const p of pages.slice(1)) { await p.locator('#menu-code').fill(code); await p.locator('#menu-join').click(); }
			await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 3, null, { timeout: 8000 }).catch(() => {});
			await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
			for (const p of pages) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			if (scene === 'lord') await A.waitForFunction(() => __nh.game.finale()?.duel === 3 && !document.getElementById('hud-outposts').hidden, null, { timeout: 60000, polling: 50 });
			else await A.waitForFunction(() => !document.getElementById('hud-boss').hidden, null, { timeout: 30000, polling: 50 });
			await A.evaluate(() => { document.getElementById('toasts').replaceChildren(); document.querySelectorAll('.banner').forEach((b) => { b.hidden = true; }); });
			await wait(300);
			const m = await measure(A);
			await A.screenshot({ path: path.join(out, `${tag}.png`) });
			// Two toasts of a fight on top: on a phone they stay off the boss bar and 40 px above the hero's head (320×568 shows
			// only the newest; so does 568×320 with the command row at the bottom edge, #256).
			await A.evaluate(() => { __nh.ui.bannerUntil = 0; document.getElementById('toasts').replaceChildren(); }); await A.evaluate(() => ['Элита: Вампирская — в награду сундук или золото', 'Аванпост 2 зачищен. Сундук даст команде опыт и лечение'].forEach((t) => __nh.ui.toast(t, 'info')));
			await wait(400);
			const toasts = await A.evaluate(() => [...document.querySelectorAll('#toasts .toast')].map((n) => n.getBoundingClientRect()).filter((b) => b.height).map((b) => ({ x: b.x, y: b.y, w: b.width, h: b.height })));
			await A.screenshot({ path: path.join(out, `${tag}-toasts.png`) });
			const names = Object.keys(m.box), overlaps = [];
			for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) if (hit(m.box[names[i]], m.box[names[j]])) overlaps.push(`${names[i]}×${names[j]}`);
			const { width: W, height: H } = view[1];
			// The top block: the centre lines and the boss bar; the slot column on the left is measured apart.
			const bottom = (keys) => Math.max(0, ...keys.filter((k) => m.box[k]).map((k) => m.box[k].y + m.box[k].h));
			const top = bottom(['time', 'mode', 'peak', 'outposts', 'kills', 'bossName', 'bossBar']), slots = bottom(['hp', 'weapons', 'passives', 'relics', 'syn']);
			const head = view[1].height / 2 - 18, onBoss = toasts.some((t) => ['bossName', 'bossBar'].some((k) => m.box[k] && hit(t, m.box[k])));
			const onHead = toasts.some((t) => t.y < head && t.y + t.h > head - 40 && t.x < view[1].width / 2 + 30 && t.x + t.w > view[1].width / 2 - 30);
			results.push({ toasts: { n: toasts.length, onBoss, onHead }, tag, scene, view: view[0], touch: view[2], landscape: W > H, overlaps, top: Math.round(top), slots: Math.round(slots), third: Math.round(H / 3), modeLines: m.modeLines, bossLines: m.bossLines, texts: m.texts, box: m.box });
			console.log(tag, JSON.stringify({ overlaps, top: Math.round(top), slots: Math.round(slots), H, modeLines: m.modeLines, bossLines: m.bossLines }));
			for (const p of pages) await p.context().close();
		} finally { await stop(); }
	}
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.deepEqual(r.overlaps, [], `${r.tag}: HUD parts overlap`);
		assert.equal(r.modeLines, 1, `${r.tag}: the mode line on one line`);
		assert.equal(r.bossLines, 1, `${r.tag}: the boss name on one line`);
		if (r.touch) assert.deepEqual(r.toasts, { n: /320x568/.test(r.tag) || r.landscape ? 1 : 2, onBoss: false, onHead: false }, `${r.tag}: toasts off the boss bar and the hero's head`);
		if (r.touch && r.landscape) assert.ok(r.top <= r.third, `${r.tag}: the top block ends at ${r.top}, a third is ${r.third}`);
	}
	console.log('Final HUD: clock, mode, dawn plate, outposts, boss bar and slot rows apart; landscape top block within a third: OK');
}
