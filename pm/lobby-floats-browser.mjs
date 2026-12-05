// Issue #194: in the lobby on a phone the floating buttons (sound 🔊 and «…», chat 💬, the «WS · N мс» line) never lie
// on the lobby: not on hero cards, «История героя», the player list or the lobby buttons, at any scroll position, with
// the settings and the duo book open. A tap on each floating button reaches it. In the run they keep their places.
// Real server and client, host on the viewport and a guest.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/lobby-floats [UI_BASE=origin/main] node pm/lobby-floats-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'lobby-floats');
fs.mkdirSync(out, { recursive: true });
const base = process.env.UI_BASE ? execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/style.css`], { cwd: root, encoding: 'utf8' }) : null;
const VIEWS = [['desktop-1280x800', { width: 1280, height: 800 }, false], ['390x844', { width: 390, height: 844 }, true], ['375x667', { width: 375, height: 667 }, true],
	['320x568', { width: 320, height: 568 }, true], ['844x390', { width: 844, height: 390 }, true], ['568x320', { width: 568, height: 320 }, true]];
const FLOATS = ['#snd-toggle', '#snd-more', '#chat-toggle', '#netinfo'];
// What a floating button must not lie on.
const LOBBY = '#screen-lobby .hero-card, #screen-lobby .hero-story-btn, #screen-lobby .player-list li, #screen-lobby button, #screen-lobby summary, #screen-lobby select, #screen-lobby input, #screen-lobby .room-code';
const port = +(process.env.PORT || 34194), game = `http://127.0.0.1:${port}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lobby-floats-'));
const child = spawn(process.execPath, ['app/server/server.js'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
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
			if (base) await p.route(`${game}/style.css*`, (r) => r.fulfill({ contentType: 'text/css', body: base }));
			await p.goto(game + '/'); await p.waitForFunction(() => window.__nh?.net.connected);
			await p.locator('#menu-name').fill(who); await p.locator('#menu-name').blur();
			return p;
		};
		const A = await open('Анна', viewport, touch), B = await open('Боб', { width: 1280, height: 800 }, false);
		await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
		const code = await A.evaluate(() => __nh.state.lobby.code);
		await B.locator('#menu-code').fill(code); await B.locator('#menu-join').click();
		await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 2, null, { timeout: 8000 }).catch(() => {});
		await wait(400);
		const sweep = (state) => A.evaluate(async ({ FLOATS, LOBBY, state }) => {
			const box = (n) => { if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null; const b = n.getBoundingClientRect(); return b.width && b.height ? b : null; };
			const hit = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
			const raf = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
			const scr = document.getElementById('screen-lobby'), max = scr.scrollHeight - scr.clientHeight, step = Math.max(40, scr.clientHeight / 2), found = new Set();
			let taps = true;
			for (let y = 0; ; y = Math.min(max, y + step)) {
				scr.scrollTop = y; await raf();
				// A lobby part counts where it is visible: clipped by the scrolling lobby and the screen.
				const view = scr.getBoundingClientRect();
				const clip = (b) => b && { left: Math.max(b.left, view.left), right: Math.min(b.right, view.right), top: Math.max(b.top, view.top, 0), bottom: Math.min(b.bottom, view.bottom, innerHeight) };
				const targets = [...document.querySelectorAll(LOBBY)].map((n) => [n, clip(box(n))]).filter(([, b]) => b && b.bottom > b.top && b.right > b.left);
				for (const sel of FLOATS) {
					const f = box(document.querySelector(sel)); if (!f) continue;
					for (const [n, b] of targets) if (hit(f, b)) found.add(`${sel.slice(1)}×${n.id || n.className.split(' ')[0] || n.tagName.toLowerCase()}`);
					if (sel !== '#netinfo') { const at = document.elementFromPoint((f.left + f.right) / 2, (f.top + f.bottom) / 2); if (!document.querySelector(sel).contains(at)) taps = false; }
				}
				if (y >= max) break;
			}
			scr.scrollTop = 0; await raf();
			const sizes = FLOATS.slice(0, 3).map((s) => box(document.querySelector(s))).filter(Boolean).map((b) => Math.min(b.width, b.height));
			return { state, max: Math.round(max), overlaps: [...found], taps, minTap: Math.round(Math.min(...sizes)) };
		}, { FLOATS, LOBBY, state });
		const closed = await sweep('closed');
		await A.evaluate(() => { const s = document.getElementById('lobby-settings'); if (s) s.open = true; const d = document.getElementById('duo-book'); if (d) d.open = true; });
		await wait(200);
		const opened = await sweep('settings+book');
		await A.evaluate(() => { const s = document.getElementById('screen-lobby'); s.scrollTop = 0; });
		await A.screenshot({ path: path.join(out, `${name}-top.png`) });
		await A.evaluate(() => { const s = document.getElementById('screen-lobby'); s.scrollTop = s.scrollHeight; });
		await wait(100);
		await A.screenshot({ path: path.join(out, `${name}-end.png`) });
		// The sound panel opens inside the screen (upwards from the strip on a phone).
		await A.evaluate(() => { document.getElementById('screen-lobby').scrollTop = 0; });
		await (touch ? A.locator('#snd-more').tap() : A.locator('#snd-more').click());
		await wait(200);
		const panel = await A.evaluate(() => { const b = document.getElementById('snd-panel').getBoundingClientRect(); return { shown: !document.getElementById('snd-panel').hidden, inside: b.left >= -0.5 && b.top >= -0.5 && b.right <= innerWidth + 0.5 && b.bottom <= innerHeight + 0.5 }; });
		await A.screenshot({ path: path.join(out, `${name}-sound.png`) });
		await (touch ? A.locator('#snd-more').tap() : A.locator('#snd-more').click());
		// In the run the floating buttons keep their places.
		await A.evaluate(() => { const s = document.getElementById('lobby-settings'); if (s) s.open = false; });
		await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
		await A.waitForFunction(() => __nh.game.running, null, { timeout: 20000 });
		await wait(300);
		const run = await A.evaluate(() => Object.fromEntries(['#snd', '.chat', '#netinfo'].map((s) => { const b = document.querySelector(s).getBoundingClientRect(); return [s, { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(innerWidth - b.right), b: Math.round(innerHeight - b.bottom) }]; })));
		results.push({ view: name, touch, closed, opened, panel, run });
		console.log(name, JSON.stringify({ panel, closed: closed.overlaps, opened: opened.overlaps, taps: closed.taps && opened.taps, max: [closed.max, opened.max], minTap: closed.minTap, run }));
		await A.context().close(); await B.context().close();
	}
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.deepEqual(r.panel, { shown: true, inside: true }, `${r.view}: the sound panel opens inside the screen`);
		for (const s of [r.closed, r.opened]) {
			assert.deepEqual(s.overlaps, [], `${r.view} (${s.state}): floating buttons on the lobby`);
			assert.ok(s.taps, `${r.view} (${s.state}): a tap reaches each floating button`);
			if (r.touch) assert.ok(s.minTap >= 44, `${r.view}: floating buttons ${s.minTap} px`);
		}
	}
	console.log('Lobby floats: sound, chat and the network line off the lobby at every scroll position; taps reach them: OK');
}
