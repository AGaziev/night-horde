// #9. Run from the repo root after npm ci in app/. Optional UI_BASE=origin/main for the regression.
// PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/late-exit node pm/late-exit-browser.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = process.env.REVIEW_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), 'late-exit-'));
fs.mkdirSync(out, { recursive: true });
const base = process.env.UI_BASE;
const originals = base && ['index.html', 'js/ui.js', 'style.css', 'camp.css'].map(file =>
	[file, execFileSync('git', ['show', base + ':app/public/' + file])]);
async function useBaseline(page) {
	if (!originals) return;
	for (const [file, body] of originals) {
		const routePath = '/' + (file === 'index.html' ? '' : file);
		const contentType = file === 'index.html' ? 'text/html' : file.endsWith('.js') ? 'text/javascript' : 'text/css';
		await page.route(u => u.pathname === routePath, route => route.fulfill({ contentType, body }));
	}
}
const views = [[390, 844], [320, 568], [568, 320], [844, 390], [560, 500], [561, 501], [768, 1024], [1280, 800]];
const port = process.env.REVIEW_PORT || '37416';
const url = 'http://127.0.0.1:' + port;
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'late-exit-runs-'));
// The host starts at level 6 so the guest has three picks. Keep the host alive across viewport checks.
const server = spawn(process.execPath, ['--input-type=module', '-e', `
	import { Room } from './app/server/game.js';
	const start = Room.prototype.start;
	Room.prototype.start = function (...args) {
		const result = start.apply(this, args);
		this.spawn = this.spawnSpecials = () => {};
		for (const h of this.heroes.values()) { h.level = 6; h.iframes = 900; }
		return result;
	};
	// Keep the initial offer comparable across before/after screenshots.
	const join = Room.prototype.beginLateJoin;
	Room.prototype.beginLateJoin = function (...args) {
		const random = Math.random;
		let seed = 9;
		Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
		try { return join.apply(this, args); } finally { Math.random = random; }
	};
	await import('./app/server/server.js');
`], { env: { ...process.env, PORT: port, HORDE_RUNS_DIR: runs, VIBE_APP_KEY: '' }, stdio: ['ignore', 'pipe', 'inherit'] });
const exited = once(server, 'exit');
let browser;
const results = [], errors = [], hints = [];
// The room settings and the catch-up summary each have their own scroll area.
// Check the actual lines on the smallest portrait screen, not just textContent.
async function readHint(page, selector, shot) {
	const hint = page.locator(selector);
	await hint.evaluate(async el => {
		await document.fonts.ready;
		const panel = el.closest('#lobby-settings, .late-panel');
		panel.scrollTop = panel.scrollHeight;
	});
	const data = await hint.evaluate(el => {
		const range = document.createRange();
		range.selectNodeContents(el);
		const lines = [...range.getClientRects()];
		const visible = lines.length > 0 && lines.every(r =>
			[r.left + 1, r.right - 1].every(x => el.contains(document.elementFromPoint(x, r.top + r.height / 2))));
		return { text: el.innerText, visible };
	});
	hints.push({ shot, ...data });
	await page.screenshot({ path: path.join(out, shot + '.png') });
}
const screen = (p, name) => p.waitForFunction(s => window.__nh?.ui.screen === s && window.__nh.net.connected, name);
const exitVisible = p => p.evaluate(() => {
	const btn = document.getElementById('late-leave');
	const r = btn.getBoundingClientRect();
	const cards = document.getElementById('levelup').getBoundingClientRect();
	return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth
		&& (r.bottom <= cards.top || r.top >= cards.bottom || r.left >= cards.right || r.right <= cards.left)
		&& document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === btn;
});
try {
	const listening = new Promise(resolve => server.stdout.on('data', data => {
		if (data.toString().includes('http://localhost:' + port)) resolve();
	}));
	await Promise.race([listening, exited.then(() => { throw Error('Server failed to start'); })]);
	browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL, args: ['--mute-audio'] });
	const host = await browser.newPage({ viewport: { width: 320, height: 568 }, hasTouch: true });
	host.on('pageerror', e => errors.push('lobby ' + e.message));
	await useBaseline(host);
	await host.goto(url);
	await screen(host, 'menu');
	await host.evaluate(() => window.__nh.net.send({ t: 'create', mode: 'night', hero: 'witch' }));
	await screen(host, 'lobby');
	const settings = host.locator('[aria-controls="lobby-settings"]');
	for (const [width, height] of [[320, 568], [568, 320], [844, 390]]) {
		await host.setViewportSize({ width, height });
		await settings.tap();
		await readHint(host, '#lobby-late-hint', 'lobby-' + width + 'x' + height);
		await settings.tap();
		// With the settings dismissed, the sticky hero bar and its actions must receive taps again.
		for (const selector of ['.hero-card.selected', '#lobby-ready', '#lobby-start']) {
			await host.locator(selector).tap({ trial: true });
		}
	}
	await host.setViewportSize({ width: 1280, height: 800 });
	await settings.click();
	await readHint(host, '#lobby-late-hint', 'lobby-1280x800');
	await settings.click();
	const code = await host.evaluate(() => window.__nh.state.lobby.code);
	await host.evaluate(() => window.__nh.net.send({ t: 'start' }));
	await screen(host, 'game');
	for (const [width, height] of views) {
		const size = width + 'x' + height, touch = width < 1000;
		const p = await browser.newPage({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
		p.on('pageerror', e => errors.push(size + ' ' + e.message));
		await useBaseline(p);
		await p.goto(url + '/?room=' + code);
		await screen(p, 'late');
		await p.waitForFunction(() => window.__nh.game.offer?.pending === 2);
		await p.evaluate(() => Promise.all(document.getElementById('levelup').getAnimations().map(a => a.finished)));
		await p.screenshot({ path: path.join(out, size + '.png') });
		if (size === '320x568' || !touch) await readHint(p, '.late-panel > p:last-of-type', 'draft-' + size);
		const visible = await exitVisible(p);
		const first = p.locator('#levelup-cards button.card').first();
		if (touch) await first.tap(); else await p.keyboard.press('Enter');
		await p.waitForFunction(() => window.__nh.game.offer?.pending === 1);
		if (size === '320x568') await readHint(p, '.late-panel > p:last-of-type', 'picked-' + size);
		const afterPick = await exitVisible(p);
		const result = { size, visible, afterPick, left: false };
		if (visible && afterPick) {
			const leave = p.getByRole('button', { name: 'Выйти из комнаты', exact: true });
			if (touch) await leave.tap(); else await leave.click();
			await screen(p, 'menu');
			await p.fill('#menu-code', code);
			await p.click('#menu-join');
			await p.getByText('В этот забег вернуться нельзя', { exact: true }).waitFor();
			result.left = true;
		} else {
			// Release the seat even on the failing baseline so all sizes are measured.
			await p.evaluate(() => window.__nh.net.send({ t: 'leave' }));
		}
		results.push(result);
		console.log(result);
		await p.close();
	}
	const guest = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
	guest.on('pageerror', e => errors.push('rotation ' + e.message));
	await useBaseline(guest);
	await guest.goto(url + '/?room=' + code);
	await screen(guest, 'late');
	for (let pending = 2; pending >= 0; pending--) {
		await guest.waitForFunction(n => window.__nh.game.offer?.pending === n, pending);
		if (pending === 1) await guest.setViewportSize({ width: 568, height: 320 });
		if (pending === 0) await guest.setViewportSize({ width: 320, height: 568 });
		if (pending === 0) await readHint(guest, '.late-panel > p:last-of-type', 'rotated-320x568');
		if (!base) assert.ok(await exitVisible(guest), 'exit after rotation');
		await guest.locator('#levelup-cards button.card').first().tap();
	}
	await screen(guest, 'game');
	assert.equal(await guest.locator('#late-leave').isVisible(), false);
	console.log('All three cards selected, admitted to the arena');
	assert.deepEqual(errors, []);
	for (const { shot, visible, text } of hints) {
		assert.match(text, /Огарки считаются с выхода на поле.*хотя бы минуту/, shot);
		assert.match(text, /Достижения и рекорды недели не засчитываются/, shot);
		assert.doesNotMatch(text, /без наград|награды за этот забег не начисляются/i, shot);
		assert.ok(visible, shot + ': hint obscured');
	}
	assert.deepEqual(results.filter(r => !r.left).map(r => r.size), [], 'unreachable exit');
} finally {
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ results, hints, errors }, null, 2));
	await browser?.close();
	server.kill();
	await exited;
	fs.rmSync(runs, { recursive: true, force: true });
}
