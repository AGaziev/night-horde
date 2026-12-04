// Browser check of run maps (Issue #34): real server and client, Chromium headless with --mute-audio.
// Host on desktop picks «Гиблая топь», a phone guest sees it, both start; battle frames, the guest reloads and gets the
// map back, and renderer.draw time is compared on the field and on the mire with the same scene.
// Usage: PLAYWRIGHT_MODULE=/abs/node_modules/playwright/index.mjs REVIEW_OUTPUT=/tmp/out [REVIEW_PORT=34741] node pm/map-browser.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname;
const out = process.env.REVIEW_OUTPUT;
assert.ok(out, 'Set REVIEW_OUTPUT');
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.REVIEW_PORT || 34741), url = `http://127.0.0.1:${port}/`;
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'map-browser-'));
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(root, 'app/server/server.js')], {
	cwd: path.join(root, 'app'), env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log],
});
const exit = once(child, 'exit');
const record = { sha: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), node: process.version, checks: [], frames: {}, errors: [] };
const ok = (name, value) => { assert.ok(value, name); record.checks.push(name); console.log('OK', name); };
let browser;

async function page(ctxOpts, name) {
	const ctx = await browser.newContext(ctxOpts);
	const p = await ctx.newPage();
	p.on('pageerror', (e) => record.errors.push(`${name}: ${e.message}`));
	await p.goto(url + '?unlockall=1');
	await p.fill('#menu-name', name);
	return p;
}
const shot = (p, name, opts = {}) => p.screenshot({ path: path.join(out, name + '.png'), ...opts });
async function frameTime(p, ms) {
	return p.evaluate(async (ms) => {
		const r = __nh.renderer, draw = r.draw.bind(r), t = [];
		r.draw = (...a) => { const s = performance.now(); const v = draw(...a); t.push(performance.now() - s); return v; };
		await new Promise((ok) => setTimeout(ok, ms));
		r.draw = draw;
		t.sort((a, b) => a - b);
		return { n: t.length, p50: t[Math.floor(t.length * 0.5)], p95: t[Math.floor(t.length * 0.95)], dpr: r.dpr };
	}, ms);
}

try {
	for (let i = 0; i < 200; i++) { if (await fetch(url + 'health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
	const desk = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 };
	const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
	const host = await page(desk, 'Хост'), guest = await page(phone, 'Телефон');

	// Lobby: the host picks the mire with the keyboard, the phone guest sees it and cannot change it.
	await host.click('#menu-create');
	await host.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
	const code = (await host.textContent('#lobby-code')).trim();
	await host.locator('#lobby-map [data-map="mire"]').focus();
	await host.keyboard.press('Enter');
	await host.waitForFunction(() => __nh.state.lobby?.map === 'mire');
	await guest.fill('#menu-code', code);
	await guest.click('#menu-join');
	await guest.waitForFunction(() => __nh.state.lobby?.map === 'mire');
	ok('guest lobby shows the host map checked', await guest.locator('#lobby-map [data-map="mire"]').getAttribute('aria-checked') === 'true');
	ok('guest map buttons are disabled', await guest.locator('#lobby-map button').evaluateAll((b) => b.every((x) => x.disabled)));
	ok('guest hint names the map', /Карту выбирает хост: Гиблая топь/.test(await guest.textContent('#lobby-map-hint')));
	ok('host buttons have accessible radio names', await host.locator('#lobby-map').getAttribute('role') === 'radiogroup'
		&& await host.getByRole('radio', { name: /Гиблая топь/ }).count() === 1);
	await host.locator('#lobby-map').scrollIntoViewIfNeeded();
	await shot(host, 'lobby-host-desktop');
	await guest.locator('#lobby-map').scrollIntoViewIfNeeded();
	await shot(guest, 'lobby-guest-mobile');
	const startVisible = await host.locator('#lobby-start').isVisible();
	ok('host start button stays visible', startVisible);

	// Run: both on the mire; HUD text, pools on screen, client prediction slows in a pool.
	await guest.click('#lobby-ready');
	await host.click('#lobby-start');
	for (const p of [host, guest]) await p.waitForFunction(() => !document.getElementById('hud').hidden && __nh.renderer.sprites.ready, null, { timeout: 20000 });
	for (const p of [host, guest]) ok('game.map is mire', await p.evaluate(() => __nh.game.map) === 'mire');
	ok('HUD names the map', /Топь/.test(await host.textContent('#hud-mode')));
	const pool = await host.evaluate(async () => {
		const { mirePoolAt } = await import('/shared/maps.js');
		let best = null;
		for (let tx = -2; tx <= 1; tx++) for (let ty = -2; ty <= 1; ty++) { const p = mirePoolAt(tx, ty); if (p && (!best || Math.hypot(p.x, p.y) < Math.hypot(best.x, best.y))) best = p; }
		return { x: best.x, y: best.y, mul: __nh.game.moveMulAt(best.x, best.y), dry: __nh.game.moveMulAt(0, 0) };
	});
	ok('prediction in the nearest pool is x0.85, dry start x1', pool.mul === 0.85 && pool.dry === 1);
	// Walk the host towards the nearest pool so it is on screen, then shoot both pages.
	const dirX = pool.x > 0 ? 'KeyD' : 'KeyA', dirY = pool.y > 0 ? 'KeyS' : 'KeyW';
	await host.keyboard.down(dirX); await host.keyboard.down(dirY); await wait(1800); await host.keyboard.up(dirX); await host.keyboard.up(dirY);
	await wait(2500);
	await shot(host, 'battle-mire-desktop');
	await shot(guest, 'battle-mire-mobile');

	// Reconnect: the guest reloads and comes back into the running mire.
	await guest.reload();
	await guest.waitForFunction(() => __nh?.game?.running && !document.getElementById('hud').hidden, null, { timeout: 20000 }).catch(() => {});
	ok('guest after reload is back on the mire', await guest.evaluate(() => window.__nh?.game?.map) === 'mire');
	record.frames.mireCoop = await frameTime(host, 4000);
	await host.context().close(); await guest.context().close();

	// Frame time: the same solo scene on the field and on the mire (DPR locked to 2, host standing at the start).
	for (const map of ['field', 'mire']) {
		const p = await page(desk, 'Замер');
		await p.click('#menu-create');
		await p.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
		await p.locator(`#lobby-map [data-map="${map}"]`).click();
		await p.waitForFunction((m) => __nh.state.lobby?.map === m, map);
		await p.click('#lobby-start');
		await p.waitForFunction(() => !document.getElementById('hud').hidden && __nh.renderer.sprites.ready, null, { timeout: 20000 });
		await p.evaluate(() => __nh.renderer.dprCtl.lock(2));
		await wait(1500);
		record.frames[map] = await frameTime(p, 5000);
		if (map === 'field') await shot(p, 'battle-field-desktop');
		await p.context().close();
	}
	console.log('frames', JSON.stringify(record.frames));
	assert.deepEqual(record.errors, [], 'page errors');
	console.log('PASS', record.checks.length, 'checks');
} finally {
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(record, null, 1) + '\n');
	await browser?.close();
	child.kill();
	await exit;
	fs.closeSync(log);
	fs.rmSync(runs, { recursive: true, force: true });
}
