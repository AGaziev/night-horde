// #708. The sandbox of the lobby in a real Chrome at 1280×720: a host and a guest, both ways and the start of the run.
//   PLAYWRIGHT=/path/to/playwright/index.mjs node pm/sandbox-browser.mjs <out dir>
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const app = path.join(path.dirname(fileURLToPath(import.meta.url)), '../app');
const out = process.argv[2] ?? fs.mkdtempSync(path.join(os.tmpdir(), 'sandbox-'));
fs.mkdirSync(out, { recursive: true });
const port = 21000 + Math.floor(Math.random() * 9000), url = 'http://127.0.0.1:' + port + '/';
const server = spawn(process.execPath, ['server/server.js'], { cwd: app, stdio: ['ignore', 'pipe', 'pipe'],
	env: { ...process.env, PORT: port, HORDE_RUNS_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'sandbox-runs-')), VIBE_APP_KEY: '' } });
let log = '';
for (const s of [server.stdout, server.stderr]) s.on('data', d => { log += d; });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--mute-audio'] });
const errors = [];
try {
	for (let i = 0; ; i++) {
		try { if ((await fetch(url)).ok) break; } catch { if (i > 50) throw Error('no server: ' + log); }
		await new Promise(r => setTimeout(r, 100));
	}
	const player = async name => {
		const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
		page.on('pageerror', e => errors.push(name + ': ' + e.message));
		page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(name + ': ' + m.text()); });
		await page.goto(url);
		await page.waitForFunction(() => window.__nh?.state.me);
		await page.evaluate(n => __nh.net.send({ t: 'name', name: n }), name);
		return page;
	};
	const shot = (page, name) => page.screenshot({ path: path.join(out, name + '.png') });
	const until = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 15000 });
	const screen = (page, name) => until(page, n => __nh.ui.screen === n, name);

	const host = await player('Хост'), guest = await player('Гость');
	await host.evaluate(() => __nh.net.send({ t: 'create', mode: 'lunch', hero: 'witch' }));
	await screen(host, 'lobby');
	const code = await host.evaluate(() => __nh.state.lobby.code);
	await guest.evaluate(c => __nh.net.send({ t: 'join', code: c, hero: 'knight' }), code);
	await screen(guest, 'lobby');

	await guest.click('#evolutions-open');
	await guest.waitForSelector('#evolutions-try:visible');
	await guest.waitForTimeout(700);
	await shot(guest, '1-window');
	const pick = guest.locator('#evolutions-list button').nth(2);
	const want = await pick.getAttribute('data-reel');
	await pick.click();
	await guest.click('#evolutions-try');
	await until(guest, id => __nh.ui.screen === 'game' && __nh.game.running && document.querySelector('.sandbox-tab[aria-pressed="true"]')?.dataset.evo === id, want);
	await guest.waitForTimeout(400);
	assert.equal(await guest.locator('#evolutions').isVisible(), false);
	assert.ok(await host.locator('#lobby-players').textContent().then(t => t.includes('пробует героя')));
	await shot(host, '2-squad');

	// The keys of the panel and the news of the lobby do not take him away.
	await guest.keyboard.press('Digit1');
	await until(guest, id => document.querySelector('.sandbox-tab[aria-pressed="true"]')?.dataset.evo !== id, want);
	await guest.waitForTimeout(300);
	await guest.keyboard.press('Digit4');
	await until(guest, () => document.querySelectorAll('.sandbox-move').length === 2);
	await host.click('#lobby-ready');
	await until(guest, () => __nh.state.lobby.players.some(p => p.ready));
	assert.equal(await guest.evaluate(() => __nh.ui.screen), 'game');
	await until(guest, () => __nh.game.latest()?.e.length > 0);
	await guest.waitForTimeout(4000);
	await shot(guest, '3-meadow');
	const visible = await guest.evaluate(() => ['.hud-xp', '.hud-center', '#hud-smithy', '#hud-pause', '#hud-allies'].filter(s => document.querySelector(s)?.checkVisibility()));
	assert.deepEqual(visible, [], 'no clock, experience or kills');
	const frame = await guest.evaluate(() => [...document.querySelectorAll('#sandbox button, .sandbox-move')].map(n => n.getBoundingClientRect()).every(r => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight));
	assert.ok(frame, 'the panel is inside the frame');
	const clash = await guest.evaluate(() => { const hp = document.querySelector('.hud-hp').getBoundingClientRect(); return [...document.querySelectorAll('.sandbox-move')].some(n => n.getBoundingClientRect().left < hp.right); });
	assert.ok(!clash, 'the hint does not cover the health');
	assert.notEqual(await guest.evaluate(() => getComputedStyle(document.querySelector('#game')).filter), 'none');

	// A reload is a reconnect: back on the meadow.
	await guest.reload();
	await until(guest, () => window.__nh?.ui.screen === 'game' && !document.querySelector('#sandbox').hidden && __nh.game.latest()?.p.length);
	// Esc is the way out, the room and the hero are the same.
	await guest.keyboard.press('Escape');
	await screen(guest, 'lobby');
	assert.deepEqual(await guest.evaluate(() => [__nh.state.lobby.code, __nh.state.hero, __nh.state.lobby.players.length]), [code, 'knight', 2]);
	assert.ok(!(await host.locator('#lobby-players').textContent()).includes('пробует героя'));

	// The start of the host takes him from the meadow.
	await guest.click('#evolutions-open');
	await guest.click('#evolutions-try');
	await until(guest, () => !document.querySelector('#sandbox').hidden && __nh.game.latest()?.p.length);
	await host.click('#lobby-start');
	await screen(host, 'game');
	await until(guest, () => document.querySelector('#sandbox').hidden && __nh.ui.screen === 'game' && __nh.game.latest()?.p.length === 2);
	await guest.keyboard.down('KeyD');
	await guest.waitForTimeout(1200);
	await guest.keyboard.up('KeyD');
	await shot(guest, '4-run');
	const both = await Promise.all([host, guest].map(p => p.evaluate(() => { const g = __nh.game, me = g.latest().p.find(r => r[0] === g.me); return { x: me[1], n: g.latest().p.length, clock: document.querySelector('#hud-time').checkVisibility() }; })));
	assert.ok(both.every(b => b.n === 2 && b.clock));
	assert.equal(await guest.evaluate(() => getComputedStyle(document.querySelector('#game')).filter), 'none', 'the run is as dark as ever');
	assert.ok(both[1].x > 60 && both[1].x < 400, 'he runs from the start point of the run: ' + both[1].x);
	assert.deepEqual(errors, []);
	console.log('PASS sandbox-browser', out);
} catch (e) {
	console.error(errors, log.slice(-1500));
	throw e;
} finally {
	await browser.close();
	server.kill();
}
