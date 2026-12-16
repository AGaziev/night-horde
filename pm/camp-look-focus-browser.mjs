// #579. From repo root after npm ci in app/:
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/camp node pm/camp-look-focus-browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const port = process.env.REVIEW_PORT || '34579';
const url = 'http://127.0.0.1:' + port;
const runs = mkdtempSync(join(tmpdir(), 'camp-look-'));
const server = spawn(process.execPath, ['app/server/server.js'], {
	env: { ...process.env, PORT: port, HORDE_RUNS_DIR: runs, VIBE_APP_KEY: '' },
	stdio: ['ignore', 'pipe', 'inherit'],
});
const exited = once(server, 'exit');
const failures = [];
let browser;

async function check(width, height, count = 2) {
	const mobile = width <= 560 || height <= 500;
	const id = width + 'x' + height + '-' + count;
	const host = await browser.newPage();
	await host.goto(url);
	await host.click('#menu-create');
	await host.waitForFunction(() => __nh.state.lobby?.code);
	const room = url + '/?room=' + await host.evaluate(() => __nh.state.lobby.code);
	const guest = await browser.newPage({ viewport: { width, height }, hasTouch: mobile, isMobile: mobile });
	guest.setDefaultTimeout(8000);
	await guest.addInitScript(full => {
		localStorage.setItem('nh.ach', JSON.stringify({ lordDmg: 1000000 }));
		localStorage.setItem('nh.signsSeen', '1');
		if (full) localStorage.setItem('nh.name', 'Александра Длиннофамильная');
	}, count === 8);
	await guest.goto(room);
	await guest.waitForSelector('.camp-seat.mine');
	const others = [];
	for (let i = 2; i < count; ++i) {
		const p = await browser.newPage();
		others.push(p);
		await p.goto(room);
	}
	await guest.waitForFunction(n => __nh.state.lobby.players.length === n, count);
	const press = key => guest.keyboard.press(key);
	const activate = selector => mobile ? guest.tap(selector) : guest.click(selector);
	const look = '.camp-socket[data-slot="look"]';
	const pick = '#camp-pick';
	const locked = '[data-hat="crown"]';
	if (mobile) await activate('.camp-seat.mine');
	await guest.waitForSelector(look);
	await guest.evaluate(() => document.fonts.ready);
	await guest.waitForSelector('#toasts .toast', { state: 'hidden' });
	if (count === 8) assert.match(await guest.innerText('.camp-plate-big .camp-name'), /Александра/i);
	// In landscape, scroll to the shelf once to open it. No scrolling on return from the picker.
	if (mobile && height > 500) {
		const r = await guest.locator(look).boundingBox();
		await guest.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
	} else await activate(look);

	async function measure(scene) {
		const box = await guest.locator(look).evaluate(el => {
			const root = document.querySelector('#screen-lobby').getBoundingClientRect();
			const bar = document.querySelector('.camp-bottom').getBoundingClientRect();
			const r = el.getBoundingClientRect();
			const x = r.x + r.width / 2, y = r.y + r.height / 2;
			const style = getComputedStyle(el);
			const ring = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
			const target = document.elementFromPoint(x, y);
			return { x, y, top: r.top, bottom: r.bottom, bar: bar.top, ring,
				focus: el.matches(':focus-visible'), hit: el.contains(target), ready: __nh.state.myReady,
				fits: r.top - ring >= root.top && r.bottom + ring <= Math.min(root.bottom, bar.top)
					&& r.left - ring >= root.left && r.right + ring <= root.right };
		});
		console.log(id, scene, JSON.stringify(box));
		if (process.env.REVIEW_OUTPUT && scene === 'horns') {
			await guest.screenshot({ path: join(process.env.REVIEW_OUTPUT, id + '.png') });
		}
		if (!(box.focus && box.ring > 0 && box.fits && box.hit && !box.ready)) failures.push(id + ' ' + scene);
		return box;
	}

	for (const note of [false, true]) {
		for (const hat of ['horns', '']) {
			const option = '[data-hat="' + hat + '"]';
			await activate(option);
			await guest.waitForSelector(option + '[aria-checked=true]');
			await guest.waitForFunction(on => document.querySelector('#camp-closeup').classList.contains('has-float') === on, !!hat);
			if (note) {
				await guest.locator(locked).press('Enter');
				await guest.waitForSelector('.camp-rule:focus');
				await press('Escape');
				assert.ok(await guest.isVisible(locked + ':focus') && await guest.isVisible(pick));
			}
			await press('Escape');
			await guest.waitForSelector(pick, { state: 'hidden' });
			const scene = (note ? 'note-' : '') + (hat || 'none');
			const box = await measure(scene);
			// Locator.tap would scroll a covered button into view and hide the regression.
			if (note && box.hit) {
				if (mobile) await guest.touchscreen.tap(box.x, box.y);
				else await guest.mouse.click(box.x, box.y);
			} else {
				await press('Tab');
				await press('Shift+Tab');
				await measure(scene + '-back');
				await press('Enter');
			}
			await guest.waitForSelector(pick);
			assert.equal(await guest.getAttribute('#lobby-ready', 'aria-pressed'), 'false');
		}
	}
	await host.evaluate(() => __nh.net.send({ t: 'start' }));
	await guest.waitForFunction(() => __nh.ui.screen === 'game');
	await guest.waitForSelector('#chat-toggle');
	await press('Enter');
	await guest.waitForSelector('#chat-input:focus');
	await press('Escape');
	assert.equal(await guest.evaluate(() => __nh.chat.isOpen() || __nh.game.menuPause), false);
	console.log(id, 'chat Escape OK');
	await Promise.all([guest, host, ...others].map(p => p.close()));
}

try {
	const listening = new Promise(resolve => server.stdout.on('data', data => {
		if (data.toString().includes('http://localhost:' + port)) resolve();
	}));
	await Promise.race([listening, exited.then(() => { throw Error('Server failed to start'); })]);
	browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
	console.log(browser.version(), process.version);
	for (const size of [[320, 568], [568, 320], [390, 844], [1280, 800], [320, 568, 8]]) await check(...size);
	assert.deepEqual(failures, []);
} finally {
	await browser?.close();
	server.kill();
	await exited;
	rmSync(runs, { recursive: true, force: true });
}
