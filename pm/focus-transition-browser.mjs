// #116 / #477. Run from the repository root after npm ci in app/.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/frames node pm/focus-transition-browser.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = process.env.REVIEW_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), 'focus-frames-'));
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'focus-runs-'));
const port = process.env.REVIEW_PORT || '34116';
const url = 'http://127.0.0.1:' + port;
// BASE_MAIN=<base SHA> for the failing regression and matching "before" frames.
const base = process.env.BASE_MAIN;
const original = base && execFileSync('git', ['show', base + ':app/public/js/main.js']);
const errors = [];
// Place the room just before its actual deadline. Room.tick, closeLate and the network run normally.
const server = spawn(process.execPath, ['--input-type=module', '-e', `
	import { Room } from './app/server/game.js';
	const join = Room.prototype.beginLateJoin;
	Room.prototype.beginLateJoin = function (...args) {
		for (const h of this.heroes.values()) { h.level = 6; h.iframes = 60; }
		this.spawn = this.spawnSpecials = () => {};
		this.time = this.lateUntil() - 6;
		return join.apply(this, args);
	};
	await import('./app/server/server.js');
`], { env: { ...process.env, PORT: port, HORDE_RUNS_DIR: runs, VIBE_APP_KEY: '' }, stdio: ['ignore', 'pipe', 'inherit'] });
const exited = once(server, 'exit');
let browser;
const screen = (p, name) => p.waitForFunction(s => window.__nh?.ui.screen === s && __nh.net.connected, name);
const focused = (p, selector) => p.locator(selector).evaluate(el => {
	const r = el.getBoundingClientRect();
	return el.matches(':focus-visible') && r.top >= 0 && r.bottom <= innerHeight &&
		el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
});

async function check(phone) {
	const viewport = phone ? { width: 390, height: 844 } : { width: 1280, height: 800 };
	const shot = (p, scene) => p.screenshot({ path: path.join(out, (base ? 'before' : 'after') + '-' + viewport.width + '-' + scene + '.png') });
	const page = async (mobile = false) => {
		const p = await browser.newPage({ viewport, hasTouch: mobile, isMobile: mobile });
		p.setDefaultTimeout(15000);
		if (base) await p.route(u => u.pathname === '/js/main.js', route => route.fulfill({ contentType: 'text/javascript', body: original }));
		p.on('pageerror', e => errors.push(e.message));
		await p.addInitScript(() => {
			localStorage.setItem('nh.ach', JSON.stringify({ lordDmg: 1000000 }));
			localStorage.setItem('nh.signsSeen', '1');
		});
		return p;
	};
	const host = await page();
	await host.goto(url);
	await screen(host, 'menu');
	await host.click('#menu-create');
	await screen(host, 'lobby');
	const code = await host.evaluate(() => __nh.state.lobby.code);
	const guest = await page(phone);
	await guest.goto(url + '/?room=' + code);
	await screen(guest, 'lobby');
	const look = '.camp-socket[data-slot="look"]';
	const locked = '[data-hat="crown"]';
	const press = key => guest.keyboard.press(key);
	const activate = sel => phone ? guest.tap(sel) : guest.click(sel);
	if (phone) await guest.tap('[data-camp-seat][data-pid="' + await guest.evaluate(() => __nh.state.me) + '"]');
	await activate(look);
	await activate('[data-hat="horns"]');
	await guest.waitForSelector('[data-hat="horns"][aria-checked="true"]');
	await guest.locator(locked).press('Enter');
	await guest.waitForSelector('.camp-rule:focus');
	await shot(guest, 'rule');
	await press('Escape');
	assert.ok(await focused(guest, locked), 'Esc returns to locked sign');
	assert.ok(await guest.isVisible('#camp-pick'));
	await press('Escape');
	assert.ok(await focused(guest, look), 'Esc returns to look');
	await press('Enter');
	assert.ok(await guest.isVisible('#camp-pick'));
	assert.equal(await guest.getAttribute(look, 'aria-expanded'), 'true');
	await host.evaluate(() => __nh.net.send({ t: 'start' }));
	await screen(host, 'game');
	await screen(guest, 'game');
	await guest.waitForSelector('#chat-toggle');
	// A pointer event would dismiss the picker and mask #477.
	await press('Enter');
	await guest.waitForSelector('#chat-input:focus');
	const overlays = guest.locator('#camp-pick:not([hidden]), .camp-rule:not([hidden])');
	const stale = await overlays.count();
	await press('Escape');
	await shot(guest, 'escape');
	const chat = await guest.evaluate(() => ({ open: __nh.chat.isOpen(), pause: __nh.game.menuPause,
		hat: __nh.state.hat, saved: localStorage.getItem('nh.hat') }));
	console.log(viewport.width, { stale, ...chat });
	if (stale || chat.open || chat.pause || chat.hat !== 'horns' || chat.saved !== 'horns') errors.push('#477 ' + viewport.width);

	// The guest becomes the sole player and can return to the same lobby. Repeat with a note open.
	if (chat.open) await press('Escape');
	await host.evaluate(() => __nh.net.send({ t: 'leave' }));
	await guest.waitForFunction(() => __nh.game.solo());
	await guest.evaluate(() => __nh.net.send({ t: 'quit' }));
	await screen(guest, 'lobby');
	await activate(look);
	await guest.locator(locked).press('Enter');
	await guest.waitForSelector('.camp-rule:focus');
	await guest.evaluate(() => __nh.net.send({ t: 'start' }));
	await screen(guest, 'game');
	await guest.evaluate(() => __nh.net.send({ t: 'quit' }));
	await screen(guest, 'lobby');
	if (await overlays.count() || await guest.getAttribute(look, 'aria-expanded') === 'true') errors.push('#477 return ' + viewport.width);
	assert.equal(await guest.getAttribute('[data-hat="horns"]', 'aria-checked'), 'true');
	await guest.evaluate(() => __nh.net.send({ t: 'start' }));
	await screen(guest, 'game');

	const late = await page(phone);
	await late.goto(url + '/?room=' + code);
	await screen(late, 'late');
	await late.waitForSelector('#levelup-cards button:focus');
	await late.evaluate(() => {
		__nh.net.on('late-closed', () => { window.expired = true; });
		__nh.net.on('rooms', () => { if (window.expired) window.refreshed = true; });
	});
	await screen(late, 'menu');
	await late.waitForFunction(() => window.refreshed);
	await late.getByText(/Время на подготовку вышло/).waitFor();
	await late.waitForFunction(() => [...document.querySelectorAll('.toast')].some(el =>
		el.textContent.includes('Время на подготовку вышло') && Number(getComputedStyle(el).opacity) > 0.95));
	assert.ok(await late.isHidden('#levelup'));
	await shot(late, 'menu');
	const active = await late.evaluate(() => document.activeElement.id || document.activeElement.tagName);
	console.log(viewport.width, 'expired', active);
	if (!await focused(late, '#menu-create')) errors.push('#116 ' + viewport.width);
	else if (phone) {
		await late.keyboard.press('Enter');
		await screen(late, 'lobby');
	} else {
		for (const selector of ['[data-open-shop]', '[data-open-run-history]', '[data-open-combinations]', '#menu-code']) {
			await late.keyboard.press('Tab');
			assert.ok(await focused(late, '.menu-actions ' + selector), selector);
		}
		await late.keyboard.type(code);
		assert.equal(await late.inputValue('#menu-code'), code);
	}
	await Promise.all([late.close(), guest.close(), host.close()]);
}

try {
	const listening = new Promise(resolve => server.stdout.on('data', data => {
		if (data.toString().includes('http://localhost:' + port)) resolve();
	}));
	await Promise.race([listening, exited.then(() => { throw Error('Server failed to start'); })]);
	browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
	await Promise.all([check(false), check(true)]);
	assert.deepEqual(errors, []);
} finally {
	await browser?.close();
	server.kill();
	await exited;
	fs.rmSync(runs, { recursive: true, force: true });
}
