// Issue #290: the Lord's phase stays on screen beside his bar on every phone, 568×320 included: the name gives way, the
// phase never does. Real server (pm/final-hud-scene.mjs, SCENE=lord FULL=1: the Lord's rage, the fullest left column)
// and clients: the measured player on the viewport, four allies on desktop (the allies list as wide as in the v47 playtest). Checks that «фаза N» is whole inside the
// name line, the line keeps one row, and the name and the bar lie off the slot rows, the clock and the allies (#189).
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/boss-phase [UI_BASE=origin/main] node pm/boss-phase-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'boss-phase');
fs.mkdirSync(out, { recursive: true });
const BASE_FILES = ['style.css', 'js/ui.js', 'index.html'];
const base = process.env.UI_BASE ? Object.fromEntries(BASE_FILES.map((f) => [f, execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/${f}`], { cwd: root, encoding: 'utf8' })])) : null;
const VIEWS = [['568x320', { width: 568, height: 320 }, true], ['667x375', { width: 667, height: 375 }, true], ['844x390', { width: 844, height: 390 }, true],
	['320x568', { width: 320, height: 568 }, true], ['390x844', { width: 390, height: 844 }, true], ['desktop-1280x800', { width: 1280, height: 800 }, false]];
const OFF = { time: '#hud-time', mode: '#hud-mode', weapons: '#hud-weapons', passives: '#hud-passives', relics: '#hud-relics', allies: '#hud-allies', sound: '#snd', pause: '#hud-pause' };
const hit = (a, b) => a.x < b.x + b.w - 2 && b.x < a.x + a.w - 2 && a.y < b.y + b.h - 2 && b.y < a.y + a.h - 2;
let browser; const results = [], errors = [];
try {
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	let port = +(process.env.PORT || 34290);
	for (const view of VIEWS) {
		if (process.env.VIEWS && !process.env.VIEWS.split(',').includes(view[0])) continue;
		const url = `http://127.0.0.1:${++port}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'boss-phase-'));
		const child = spawn(process.execPath, ['pm/final-hud-scene.mjs'], { cwd: root, env: { ...process.env, SCENE: 'lord', FULL: '1', PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
		const exited = once(child, 'exit');
		try {
			let ready = false; for (let i = 0; i < 200 && !ready; i++) { ready = await fetch(url + '/health').then((r) => r.ok, () => false); if (!ready) await wait(50); }
			assert.ok(ready, 'server up');
			const open = async (who, [, vp, t]) => {
				const ctx = await browser.newContext({ viewport: vp, isMobile: t, hasTouch: t, deviceScaleFactor: t ? 2 : 1 });
				const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(`${view[0]} ${who}: ${e.message}`));
				if (base) for (const f of BASE_FILES) await p.route(f === 'index.html' ? `${url}/` : `${url}/${f}*`, (r) => r.fulfill({ contentType: f.endsWith('.css') ? 'text/css' : f.endsWith('.html') ? 'text/html' : 'text/javascript', body: base[f] }));
				await p.goto(url); await p.waitForFunction(() => window.__nh?.net.connected);
				await p.locator('#menu-name').fill(who); await p.locator('#menu-name').blur();
				return p;
			};
			const pages = [await open('Анна', view)];
			for (const who of ['Боб', 'Вера', 'Глеб', 'Дина']) pages.push(await open(who, VIEWS.at(-1)));
			const [A] = pages;
			await A.locator('#menu-create').click(); await A.waitForFunction(() => __nh.state.lobby?.code);
			const code = await A.evaluate(() => __nh.state.lobby.code);
			for (const p of pages.slice(1)) { await p.locator('#menu-code').fill(code); await p.locator('#menu-join').click(); }
			await A.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 5, null, { timeout: 8000 }).catch(() => {});
			await A.locator('#lobby-start').scrollIntoViewIfNeeded(); await A.locator('#lobby-start').click();
			for (const p of pages) await p.waitForFunction(() => __nh.game.running && __nh.game.latest(), null, { timeout: 20000 });
			await A.waitForFunction(() => __nh.game.finale()?.duel >= 2 && !document.getElementById('hud-boss').hidden, null, { timeout: 60000, polling: 50 });
			await A.evaluate(() => { document.getElementById('toasts').replaceChildren(); document.querySelectorAll('.banner').forEach((b) => { b.hidden = true; }); });
			await wait(400);
			const m = await A.evaluate((OFF) => {
				const bx = (n) => { if (!n || n.closest('[hidden]') || !n.getClientRects().length) return null; const b = n.getBoundingClientRect(); return b.width && b.height ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; };
				const text = (n) => { if (!bx(n)) return null; const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
				const name = document.getElementById('hud-boss-name'), phase = document.getElementById('hud-boss-phase');
				// What of the line the player sees: the name line's box clips its text at its right edge.
				const nb = bx(name), pb = phase ? bx(phase) : null;
				const r = document.createRange(); r.selectNodeContents(name);
				const lines = new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size;
				const off = {}; for (const [k, sel] of Object.entries(OFF)) { const b = k === 'sound' || k === 'pause' || k === 'allies' ? bx(document.querySelector(sel)) : text(document.querySelector(sel)); if (b) off[k] = b; }
				return { duel: __nh.game.finale()?.duel, text: name.textContent, name: nb, bar: bx(document.querySelector('.hud-boss-bar')), phase: pb,
					phaseWhole: !!pb && pb.x >= nb.x - 0.5 && pb.x + pb.w <= nb.x + nb.w + 0.5 && (phase.scrollWidth <= phase.clientWidth + 1),
					nameCut: (() => { const t = document.getElementById('hud-boss-title') ?? name; return t.scrollWidth > t.clientWidth + 1; })(), lines, off };
			}, OFF);
			await A.screenshot({ path: path.join(out, `${view[0]}.png`) });
			const covers = Object.entries(m.off).filter(([, b]) => [m.name, m.bar].some((x) => x && hit(x, b))).map(([k]) => k);
			const r = { view: view[0], duel: m.duel, text: m.text, phaseShown: !!m.phase, phaseWhole: m.phaseWhole, nameCut: m.nameCut, lines: m.lines, covers };
			results.push(r); console.log(JSON.stringify(r));
			for (const p of pages) await p.context().close();
		} finally { child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
	}
} finally { await browser?.close(); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', errors, results }, null, 1) + '\n');
if (!process.env.NO_ASSERT) {
	assert.deepEqual(errors, [], 'no page errors');
	for (const r of results) {
		assert.match(r.text, new RegExp(`фаза ${r.duel}$`), `${r.view}: the line names the phase`);
		assert.ok(r.phaseShown && r.phaseWhole, `${r.view}: «фаза ${r.duel}» whole inside the name line`);
		assert.equal(r.lines, 1, `${r.view}: the name line keeps one row`);
		assert.deepEqual(r.covers, [], `${r.view}: the name and the bar off the HUD`);
	}
	console.log('Boss phase: «фаза N» whole beside the Lord\'s bar on every phone, the name gives way, the bar off the slots: OK');
}
