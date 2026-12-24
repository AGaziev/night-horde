// #486: every icon of the lobby at 1280×720 — frames of the states (host, guest, chat, portrait, menus, countdown)
// and the caption of each icon on hover and on keyboard focus. Real server and clients, Chromium headless, --mute-audio.
// The same script runs on a revision without captions (SHOTS_ONLY=1): frames only, no assertions.
// PLAYWRIGHT_MODULE=<…/index.mjs> REVIEW_OUTPUT=<dir> [ROOT=<checkout>] [CHROME=<binary>] [SHOTS_ONLY=1] node pm/lobby-icons-browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process'; import { once } from 'node:events'; import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(process.env.ROOT || new URL('../', import.meta.url).pathname) + '/';
assert.ok(process.env.REVIEW_OUTPUT, 'Set REVIEW_OUTPUT');
const out = path.resolve(process.env.REVIEW_OUTPUT);
fs.mkdirSync(out, { recursive: true });
const shotsOnly = !!process.env.SHOTS_ONLY;
const port = +(process.env.PORT || 34486), url = 'http://127.0.0.1:' + port;
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'lobby-icons-'));
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(root, 'app/server/server.js')], {
	cwd: root + 'app', env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log],
});
const exit = once(child, 'exit');
const errors = [], captions = {};
let browser;

async function open(name, query = '') {
	const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
	const p = await ctx.newPage();
	p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
	await p.goto(url + '/' + query);
	await p.waitForFunction(() => window.__nh?.net.connected);
	await p.locator('#menu-name').fill(name);
	return p;
}
async function shot(p, name) {
	await wait(250);
	await p.screenshot({ path: path.join(out, name + '.png') });
	console.log('shot', name);
}

// Everything the player sees as a picture without its own words. A new icon of the lobby must be found by this list.
const ICONS = '[data-ui-icon], .snd-btn, .chat-toggle, .chat-close, .chat-send, .camp-socket';

// What the caption says and covers now. `k` — the icon, or null for the focused element.
const readTip = (p, k) => p.evaluate((i) => {
	const e = i === null ? document.activeElement : document.querySelector(`[data-check="${i}"]`);
	const tip = document.getElementById('camp-tip'), open = !!tip?.matches(':popover-open');
	const r = tip?.getBoundingClientRect(), o = e.getBoundingClientRect();
	const cross = (q) => q.width && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top;
	// A place at the fire is a button too: its block is mostly empty, the player sees and presses the figure, ring and plate.
	const covers = !open ? [] : [...document.querySelectorAll('button, input, a, .camp-seat[data-pid] *')].filter((x) => !x.contains(e) && !e.contains(x)
		&& !x.matches('.camp-seat, .camp-body') && x.checkVisibility({ visibilityProperty: true }) && cross(x.getBoundingClientRect()));
	return {
		node: [...document.querySelectorAll('*')].indexOf(e), icon: e.dataset.uiIcon ?? e.dataset.slot ?? (e.id || e.className), text: open ? tip.textContent : '',
		name: e.getAttribute('aria-label') ?? e.closest('button')?.getAttribute('aria-label') ?? '', control: e.matches('button:not(.hero-card)'), // a card is named by its visible words
		title: e.closest('[title]')?.title ?? '', covers: covers.map((x) => x.id || x.getAttribute('aria-label') || `${x.closest('.camp-seat')?.dataset.name ?? ''} ${x.className}`),
		inside: open && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, own: open && cross(o),
		at: open ? [r.left, r.top, r.right, r.bottom].map(Math.round) : null, away: open ? Math.round(Math.hypot(Math.max(o.left - r.right, r.left - o.right, 0), Math.max(o.top - r.bottom, r.top - o.bottom, 0))) : 0,
		cut: open && tip.scrollWidth > tip.clientWidth,
	};
}, k);
function checkRow(where, r) {
	assert.ok(r.text, `${where}: no caption`);
	assert.equal(r.title, '', `${where}: the browser's own caption stays`);
	const words = (t) => t.replace(/[·:\s]+/g, ' '); // the settings are a list on the note and one line for the screen reader
	if (r.control) assert.equal(words(r.name), words(r.text), `${where}: the accessible name is the caption`);
	assert.ok(r.inside && !r.cut, `${where}: cut`);
	assert.ok(!r.own, `${where}: the icon is under its own caption`);
	assert.deepEqual(r.covers, [], `${where}: covers a neighbour`);
	assert.ok(r.away <= 64, `${where}: ${r.away} px away`);
}

async function checkCaptions(p, state, icons = ICONS) {
	const n = await p.evaluate((sel) => {
		document.querySelectorAll('[data-check]').forEach((e) => e.removeAttribute('data-check'));
		const seen = [...document.querySelectorAll(sel)].filter((e) => {
			const r = e.getBoundingClientRect();
			if (r.width < 8 || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
			const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
			return at && (at === e || e.contains(at) || at.contains(e));
		});
		seen.forEach((e, i) => { e.dataset.check = i; });
		return seen.length;
	}, icons);
	const rows = [];
	for (let i = 0; i < n; i++) {
		const b = await p.locator(`[data-check="${i}"]`).boundingBox();
		await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
		await wait(i ? 60 : 480);
		rows.push(await readTip(p, i));
		if (process.env.TIP_SHOTS) await p.screenshot({ path: path.join(out, `tip-${state}-${i}.png`) });
	}
	await p.mouse.move(640, 60);
	captions[state] = rows;
	console.log(state, rows.map((r) => `${r.icon}: ${r.text || '—'}`).join(' | '));
	if (!shotsOnly) for (const r of rows) checkRow(`${state} ${r.icon}`, r);
}

// Tab through the whole lobby: every stop that has a caption shows it at once; Esc puts it away.
async function checkKeyboard(p) {
	const rows = [];
	await p.evaluate(() => document.activeElement.blur());
	for (let i = 0; i < 60; i++) {
		await p.keyboard.press('Tab');
		const r = await readTip(p, null);
		if (rows.length && r.node === rows[0].node) break;
		rows.push(r);
	}
	captions.keyboard = rows;
	const said = rows.filter((r) => r.text);
	console.log('keyboard', rows.length, 'stops,', said.length, 'captions');
	for (const r of rows) {
		assert.equal(r.title, '', `keyboard ${r.icon}: a title without a caption`);
		if (r.text) checkRow(`keyboard ${r.icon}`, { ...r, control: false });
	}
	for (const id of ['snd-toggle', 'snd-more', 'chat-toggle', 'hat', 'plate']) assert.ok(said.some((r) => r.icon === id), `keyboard: ${id}`);
	await p.locator('#chat-toggle').focus();
	await p.keyboard.press('Escape');
	assert.ok(!await p.evaluate(() => document.querySelector('#camp-tip').matches(':popover-open')));
	await p.click('#lobby-hero-change'); // #608: the same Esc folds the row of heroes
	await p.evaluate(() => document.activeElement.blur());
}

// The column on the left: beside the open settings of the room, and its own sound panel opens inside the window.
async function checkColumn(p) {
	const box = (sel) => p.locator(sel).boundingBox();
	const room = await box('#lobby-settings');
	for (const sel of ['#snd-toggle', '#snd-more', '#chat-toggle']) { const b = await box(sel); assert.ok(b.x + b.width <= room.x, `${sel} lies on the settings of the room`); }
	await p.click('#snd-more');
	for (const [width, height] of [[1280, 720], [1440, 900], [1920, 1080]]) {
		await p.setViewportSize({ width, height });
		await wait(100);
		const b = await box('#snd-panel');
		assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height, `the sound panel at ${width}×${height}: ${JSON.stringify(b)}`);
	}
	await p.setViewportSize({ width: 1280, height: 720 });
	await shot(p, '02-host-sound');
	await p.click('#snd-more');
	if (!await p.locator('#lobby-settings').isVisible()) await p.click('.camp-conds-row'); // a press outside has closed them
	console.log('column ok');
}

// Every place at the fire is taken, everyone wears a sign and a two-line plate: the least free ground there can be.
async function fullCamp(p) {
	await p.evaluate(async () => {
		const { PLAYER_COLORS } = await import('/shared/content.js');
		const lobby = structuredClone(__nh.state.lobby), me = __nh.state.me;
		const heroes = ['knight', 'witch', 'ranger', 'herald', 'smith', 'stormcaller', 'alchemist', 'spearmaiden'];
		const pids = [me, ...Array.from({ length: 8 }, (_, i) => 101 + i)].slice(0, 8);
		lobby.players = pids.map((pid, seat) => ({ ...lobby.players[0], pid, seat, hero: heroes[seat], name: 'Игрок ' + (seat + 1), color: PLAYER_COLORS[seat],
			ready: !!(seat % 2), hat: 'crown', wear: { title: 't_dawnfive', sign: 's_inkwell' } }));
		__nh.net.emit('lobby', { ...lobby, t: 'lobby' });
	});
	await wait(900);
	assert.equal(await p.locator('.camp-seat[data-pid]').count(), 8);
}
// The settings hold the keyboard focus and speak; every other player is still seen and chosen with one press.
async function checkChoice(p) {
	const pids = await p.locator('.camp-seat[data-pid]').evaluateAll((all) => all.map((n) => n.dataset.pid));
	for (const pid of pids) {
		await p.locator('#camp-menu').focus();
		await p.keyboard.press('Shift+Tab');
		for (let i = 0; i < 12 && !await p.evaluate(() => document.activeElement.matches('.camp-conds-row')); i++) await p.keyboard.press('Shift+Tab');
		const r = await readTip(p, null);
		checkRow(`choice ${pid}`, { ...r, control: false });
		assert.match(r.text, /^Настройки комнаты\n/);
		await p.locator(`.camp-seat[data-pid="${pid}"] .camp-plate`).click();
		assert.equal(await p.locator(`.camp-seat[data-pid="${pid}"]`).getAttribute('aria-pressed'), 'true', `choice ${pid}`);
	}
	console.log('choice', pids.length, 'players');
}

try {
	for (let i = 0; i < 300; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined, args: ['--mute-audio'] });
	const host = await open('Анна');
	await host.click('#menu-create');
	await host.waitForFunction(() => __nh.state.lobby?.code);
	const code = await host.evaluate(() => __nh.state.lobby.code);
	await shot(host, '01-host');
	await checkCaptions(host, 'host');

	const guest = await open('Боб');
	await guest.fill('#menu-code', code);
	await guest.click('#menu-join');
	await guest.waitForFunction(() => __nh.state.lobby?.players?.length === 2);
	// Every condition that has an icon: another map, the daily, the closed room.
	await host.click('.camp-conds-row');
	await host.locator('#lobby-map button').nth(1).click();
	await host.locator('#lobby-daily').check();
	await host.locator('#lobby-open').uncheck();
	await shot(host, '02-host-settings');
	await checkColumn(host);
	await host.keyboard.press('Escape');
	await shot(host, '03-host-conditions');
	await checkCaptions(host, 'host-conditions');
	await shot(guest, '04-guest');
	await checkCaptions(guest, 'guest');
	if (!shotsOnly) await checkKeyboard(guest);

	await guest.click('.camp-conds-row');
	await shot(guest, '05-guest-note');
	await checkCaptions(guest, 'guest-note');
	await guest.keyboard.press('Escape');

	await host.click('#camp-menu');
	await shot(host, '06-host-menu');
	await host.keyboard.press('Escape');

	await host.click('.camp-socket[data-slot="hat"]');
	await shot(host, '07-host-signs');
	await checkCaptions(host, 'host-signs');
	await host.keyboard.press('Escape');

	await host.click('#chat-toggle');
	await shot(host, '08-host-chat');
	await checkCaptions(host, 'host-chat');
	await host.click('#chat-close');

	await host.click('#evolutions-open');
	await shot(host, '09-host-evolutions');
	await checkCaptions(host, 'host-evolutions');
	await host.keyboard.press('Escape');

	// The countdown belongs to a night planned from the chat; here only its look and its captions are needed.
	await host.evaluate(() => {
		document.getElementById('lobby-countdown').hidden = document.getElementById('lobby-cancel-start').hidden = false;
		document.getElementById('lobby-countdown-time').textContent = '4:59';
	});
	await shot(host, '10-host-countdown');
	await checkCaptions(host, 'host-countdown');
	await host.evaluate(() => { document.getElementById('lobby-countdown').hidden = document.getElementById('lobby-cancel-start').hidden = true; });

	await fullCamp(host);
	await shot(host, '11-host-full');
	await checkCaptions(host, 'host-full', ICONS + ', .camp-conds-row, .hero-card, .camp-seat[data-pid]');
	assert.equal(captions['host-full'].length, 27, 'the settings and 2 icons, 8 players, 5 sockets, 8 heroes, 3 buttons');
	if (!shotsOnly) {
		await checkChoice(host);
		await checkKeyboard(host);
	}
	assert.deepEqual(errors, []);
} finally {
	fs.writeFileSync(path.join(out, 'captions.json'), JSON.stringify({ root, errors, captions }, null, '\t'));
	await browser?.close();
	child.kill();
	await exit;
	fs.rmSync(runs, { recursive: true, force: true });
}
