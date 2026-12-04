// Issue #127: the dash button names no keyboard key on a touch phone; desktop keeps «Рывок · пробел». Real server and
// client, desktop and phone emulation (portrait and landscape), a run started from the menu.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/dash-label [UI_BASE=origin/main] node pm/dash-label-browser.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT || path.join(os.tmpdir(), 'dash-label');
fs.mkdirSync(out, { recursive: true });
// UI_BASE=<rev>: serve main.js of that revision (the "before" run on the same server).
const base = process.env.UI_BASE ? execFileSync('git', ['show', `${process.env.UI_BASE}:app/public/js/main.js`], { cwd: root, encoding: 'utf8' }) : null;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dash-label-')), port = +(process.env.PORT || 34627), game = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ['app/server/server.js'], { cwd: root, env: { ...process.env, PORT: String(port), HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '' }, stdio: 'ignore' });
const exited = once(child, 'exit'); let browser; const results = [];
try {
	let ready = false; for (let i = 0; i < 100 && !ready; i++) { ready = await fetch(game + '/health').then(r => r.ok, () => false); if (!ready) await wait(50); }
	assert.ok(ready, 'server up');
	browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
	for (const [name, viewport, touch] of [['desktop-1280x800', { width: 1280, height: 800 }, false], ['390x844', { width: 390, height: 844 }, true], ['844x390', { width: 844, height: 390 }, true]]) {
		const context = await browser.newContext({ viewport, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
		const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
		await page.route('**/js/main.js', async route => {
			const body = base ?? await (await route.fetch()).text();
			return route.fulfill({ contentType: 'text/javascript', body: body + '\nwindow.__dl={game,net};' });
		});
		await page.goto(game + '/');
		await page.waitForFunction(() => window.__dl?.net.connected, null, { timeout: 15000 });
		const tap = sel => touch ? page.locator(sel).tap() : page.locator(sel).click();
		await tap('#menu-create'); await page.waitForSelector('#screen-lobby:not([hidden])');
		await page.locator('#lobby-start').scrollIntoViewIfNeeded(); await tap('#lobby-start');
		await page.waitForFunction(() => window.__dl.game.running && !document.getElementById('hud-dash').disabled, null, { timeout: 15000 });
		const ready = await page.locator('#hud-dash').textContent();
		await page.screenshot({ path: path.join(out, `${name}.png`) });
		await tap('#hud-dash');
		await page.waitForFunction(() => window.__dl.game.dashRemaining() > 0, null, { timeout: 3000 });
		await wait(200);
		const cooldown = await page.locator('#hud-dash').textContent();
		results.push({ viewport: name, touch, ready, cooldown, errors });
		await context.close();
	}
} finally { await browser?.close(); child.kill(); await exited; fs.rmSync(dir, { recursive: true, force: true }); }
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ base: process.env.UI_BASE || 'worktree', results }, null, 1) + '\n');
for (const r of results) console.log(JSON.stringify(r));
for (const r of results) {
	assert.deepEqual(r.errors, [], r.viewport);
	assert.equal(r.ready, r.touch ? 'Рывок' : 'Рывок · пробел', `${r.viewport} ready label`);
	assert.match(r.cooldown, /^Рывок · \d+$/, `${r.viewport} cooldown label`);
}
console.log('Dash label: «Рывок» on touch phones, «Рывок · пробел» on desktop, cooldown «Рывок · N» everywhere: OK');
