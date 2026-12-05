// Issue #191: on desktop a burst of event toasts (four, two of them the long affinity ones) never covers the run clock,
// the mode line, the dawn plate, the outposts line, the kills, the boss bar, the allies or the hero — in a plain run,
// in a boss fight and in the finale (the Lord's rage). Real server (pm/final-hud-scene.mjs) and client, 2 players.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/desktop-toasts [UI_BASE=origin/main] node pm/desktop-toasts-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'desktop-toasts');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['1280x800', { width: 1280, height: 800 }], ['1366x768', { width: 1366, height: 768 }], ['1920x1080', { width: 1920, height: 1080 }]];
const SCENES = (process.env.SCENES ?? 'run,boss,lord').split(',');
const PARTS = { time: '#hud-time', mode: '#hud-mode', peak: '#hud-peak', event: '#hud-event', outposts: '#hud-outposts', kills: '.hud-kills',
	bossName: '#hud-boss-name', bossBar: '.hud-boss-bar', allies: '#hud-allies', hp: '.hud-hp', dash: '#hud-dash', marks: '#hud-marks', item: '#hud-item' };
const hit = (a, b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1;
let browser; const results = [], errors = [];
async function server(scene, port) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'desktop-toasts-'));
	const env = { ...process.env, SCENE: scene, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' };
	const child = spawn(process.execPath, scene === 'run' ? ['app/server/server.js'] : ['pm/final-hud-scene.mjs'], { cwd: root, env, stdio: 'ignore' });
	let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	return async () => { child.kill(); await once(child, 'exit').catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); };
}
async function client(url, name, viewport, tag) {
	const ctx = await browser.newContext({ viewport });
	const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${tag} ${name}: ${e.message}`));
	if (base) for (const f of BASE_FILES) await p.route(`${url}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : 'text/javascript', body: base[f] }));
	await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
	await p.locator('#menu-name').fill(name); await p.locator('#menu-name').blur();
	return p;
}
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34191);
	for (const scene of SCENES) for (const [name, viewport] of VIEWS) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(name)) continue;
		const tag = `${scene}-${name}`, url = `http://127.0.0.1:${++port}`;
		const stop = await server(scene, port);
		try {
			const A = await client(url, 'Анна', viewport, tag), B = await client(url, 'Боб', { width: 1280, height: 800 }, tag);
			await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
			const code = await A.evaluate(() => __nh.state.lobby.code);
			await B.locator('#menu-code').fill(code); await B.locator('#menu-join').click();
			await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 2, null, { timeout: 8000 }).catch(() => {});
			await A.locator('#lobby-start').click();
			for (const p of [A, B]) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			if (scene === 'lord') await A.waitForFunction(() => __nh.game.finale()?.duel === 3 && !document.getElementById('hud-outposts').hidden, null, { timeout: 90000, polling: 50 });
			else if (scene === 'boss') await A.waitForFunction(() => !document.getElementById('hud-boss').hidden, null, { timeout: 30000, polling: 50 });
			else await wait(800);
			// Four toasts as main.js words them, two of them the long affinity toasts (the longest weapon names).
			await A.evaluate(async () => {
				document.getElementById('toasts').replaceChildren(); document.querySelectorAll('.banner').forEach((b) => { b.hidden = true; });
				const { AFFINITY, WEAPONS } = await import('/shared/content.js');
				const longest = (role) => Object.values(WEAPONS).filter((w) => w.role === role).map((w) => w.name).sort((a, b) => b.length - a.length)[0];
				__nh.ui.toast('Элита: Вампирская — в награду сундук или золото', 'info');
				for (const id of ['drag', 'aim']) { const A = AFFINITY[id]; __nh.ui.toast(`≈ Сродство «${A.name}»: ${longest(A.roles[0])} + ${longest(A.roles[1])} — ${A.desc}`, 'info'); }
				__nh.ui.toast('Владыка поглотил орду', 'info');
			});
			await wait(400);
			const m = await A.evaluate((PARTS) => {
				const box = (n) => { if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null; const r = document.createRange(); r.selectNodeContents(n); const b = n.firstChild && !n.matches('.hud-boss-bar, #hud-dash, #hud-marks, #hud-item, #hud-allies') ? r.getBoundingClientRect() : n.getBoundingClientRect(); return b.width && b.height ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
				const parts = Object.fromEntries(Object.entries(PARTS).map(([k, s]) => [k, box(document.querySelector(s))]).filter(([, b]) => b));
				const toasts = [...document.querySelectorAll('#toasts .toast')].map((n) => { const b = n.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, cut: n.scrollHeight > n.clientHeight + 1 }; }).filter((b) => b.h);
				return { parts, toasts, W: innerWidth, H: innerHeight };
			}, PARTS);
			await A.screenshot({ path: path.join(out, `${tag}.png`) });
			const hero = { x: m.W / 2 - 32, y: m.H / 2 - 40, w: 64, h: 76 }; // the sprite with its name label
			const covered = [...new Set(m.toasts.flatMap((t) => Object.entries({ ...m.parts, hero }).filter(([, b]) => hit(t, b)).map(([k]) => k)))];
			results.push({ tag, scene, view: name, shown: m.toasts.length, cut: m.toasts.some((t) => t.cut), covered, toasts: m.toasts.map((t) => ({ x: Math.round(t.x), y: Math.round(t.y), w: Math.round(t.w), h: Math.round(t.h) })) });
			console.log(tag, JSON.stringify({ shown: m.toasts.length, covered, cut: results.at(-1).cut }));
			await A.context().close(); await B.context().close();
		} finally { await stop(); }
	}
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.equal(r.shown, 4, `${r.tag}: desktop keeps four toasts`);
		assert.equal(r.cut, false, `${r.tag}: toast text not cut`);
		assert.deepEqual(r.covered, [], `${r.tag}: toasts cover HUD parts or the hero`);
	}
	console.log('Desktop toasts: four full toasts off the clock, mode, dawn plate, outposts, boss bar, allies and the hero: OK');
}
