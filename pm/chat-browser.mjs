// Issue #13: room text chat on real WS clients — A (desktop) and B (mobile) share a room, C (desktop) has its own.
// Usage: PLAYWRIGHT_MODULE=/path/to/playwright REVIEW_OUTPUT=/tmp/out [REVIEW_PORT=34641] node pm/chat-browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../', import.meta.url).pathname, out = process.env.REVIEW_OUTPUT;
assert.ok(out, 'Set persistent REVIEW_OUTPUT');
fs.mkdirSync(out, { recursive: true });
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-browser-')), port = +(process.env.REVIEW_PORT || 34641), url = 'http://127.0.0.1:' + port;
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(root, 'app/server/server.js')], { cwd: path.join(root, 'app'), env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log] });
const exit = once(child, 'exit');
const XSS = '<img src=x onerror="window.__xss=1"><b>жирный?</b>';
const errors = [], checks = {};
let browser;

async function client(name, width, height, mobile) {
	const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
	const p = await ctx.newPage();
	p.on('pageerror', (e) => errors.push({ name, error: String(e) }));
	p.on('console', (m) => { if (m.type() === 'error') errors.push({ name, console: m.text() }); });
	await p.goto(url);
	await p.waitForFunction(() => window.__nh?.net.connected && window.__nh.state.me);
	return { name, p, ctx, mobile, tap: (sel) => mobile ? p.locator(sel).tap() : p.locator(sel).click() };
}
const shot = (c, label) => c.p.screenshot({ path: path.join(out, `${c.name}-${label}.png`) });
const logText = (c) => c.p.evaluate(() => [...document.querySelectorAll('#chat-log .chat-msg')].map((li) => li.textContent));
const waitText = (c, text) => c.p.waitForFunction((t) => [...document.querySelectorAll('#chat-log .chat-text')].some((n) => n.textContent === t), text, { timeout: 5000 });
async function say(c, text) {
	if (!(await c.p.evaluate(() => __nh.chat.isOpen()))) await c.tap('#chat-toggle');
	await c.p.locator('#chat-input').fill(text);
	await c.p.locator('#chat-input').press('Enter');
}

try {
	for (let i = 0; i < 100; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	const A = await client('A-desktop', 1280, 800, false), B = await client('B-mobile', 390, 844, true), C = await client('C-desktop', 1280, 800, false);
	checks.menuHidden = await A.p.locator('#chat').isHidden();
	await A.p.locator('#menu-create').click();
	await A.p.waitForFunction(() => __nh.state.lobby?.code);
	const code = await A.p.evaluate(() => __nh.state.lobby.code);
	await B.p.locator('#menu-code').fill(code);
	await B.p.locator('#menu-code').press('Enter');
	await B.p.waitForFunction((c) => __nh.state.lobby?.code === c, code);
	await C.p.locator('#menu-create').click();
	await C.p.waitForFunction(() => __nh.state.lobby?.code);
	checks.rooms = { ab: code, c: await C.p.evaluate(() => __nh.state.lobby.code) };
	assert.notEqual(checks.rooms.ab, checks.rooms.c);

	// Lobby: Enter opens the chat on desktop, markup arrives as text, other room sees nothing.
	checks.enterOnButton = await A.p.evaluate(() => document.activeElement?.tagName);
	await A.p.keyboard.press('Enter'); // focus is on a lobby button: Enter keeps its meaning
	checks.enterOnButtonOpens = await A.p.evaluate(() => __nh.chat.isOpen());
	await A.p.evaluate(() => document.activeElement?.blur());
	await A.p.keyboard.press('Enter');
	checks.enterOpens = await A.p.evaluate(() => __nh.chat.isOpen() && document.activeElement?.id === 'chat-input');
	await A.p.locator('#chat-input').fill(XSS);
	await A.p.locator('#chat-input').press('Enter');
	await waitText(B, XSS);
	await waitText(A, XSS);
	checks.lobbyB = { unread: await B.p.locator('#chat-unread').textContent(), aria: await B.p.locator('#chat-toggle').getAttribute('aria-label') };
	await shot(B, 'lobby-unread');
	await B.p.locator('#chat-toggle').tap();
	checks.xss = await B.p.evaluate(() => ({ imgs: document.querySelectorAll('#chat-log img, #chat-log b').length, flag: window.__xss ?? null }));
	await say(B, 'Готов, иду рыцарем');
	await waitText(A, 'Готов, иду рыцарем');
	await shot(A, 'lobby-open');
	await shot(B, 'lobby-open');
	await wait(300);
	checks.otherRoom = await logText(C);
	await shot(C, 'lobby-other-room');

	// Lobby -> run: the chat keeps its history and works during the run.
	await A.p.locator('#chat-close').click();
	await A.p.locator('#lobby-start').click();
	await A.p.waitForFunction(() => __nh.ui.screen === 'game' && __nh.game.running);
	await B.p.waitForFunction(() => __nh.ui.screen === 'game' && __nh.game.running);
	checks.runKeepsHistory = (await logText(A)).length;
	checks.closedOnStart = await B.p.evaluate(() => __nh.chat.isOpen()) === false;
	await A.p.locator('#game').click({ position: { x: 640, y: 400 } }).catch(() => {});
	await A.p.evaluate(() => document.activeElement?.blur());
	await A.p.keyboard.press('Enter');
	await A.p.waitForFunction(() => document.activeElement?.id === 'chat-input');
	// Typing movement, digits and Space in the field: the hero gets no input and no dash request.
	await A.p.evaluate(() => { window.__dash = 0; const d = __nh.input.onDash; __nh.input.onDash = () => { window.__dash++; d(); }; });
	await A.p.keyboard.down('KeyW');
	const typingVector = await A.p.evaluate(() => ({ ...__nh.input.vector() }));
	await A.p.keyboard.up('KeyW');
	await A.p.keyboard.type('asd 123 ');
	checks.typing = { vector: typingVector, dash: await A.p.evaluate(() => window.__dash), field: await A.p.locator('#chat-input').inputValue() };
	await A.p.locator('#chat-input').fill('Держимся вместе');
	await A.p.locator('#chat-input').press('Enter');
	await waitText(B, 'Держимся вместе');
	await shot(A, 'run-open');
	// Escape closes the chat, does not pause, and keys go back to the hero.
	await A.p.keyboard.press('Escape');
	checks.escape = await A.p.evaluate(() => ({ open: __nh.chat.isOpen(), pause: !document.querySelector('#pause').hidden, focus: document.activeElement?.id || document.activeElement?.tagName }));
	await A.p.keyboard.down('KeyD');
	checks.afterEscVector = await A.p.evaluate(() => ({ ...__nh.input.vector() }));
	await A.p.keyboard.up('KeyD');

	// Mobile run: the chat button is tappable without starting the joystick; the panel fits the screen.
	await B.p.locator('#chat-toggle').tap();
	checks.mobileRun = await B.p.evaluate(() => {
		const r = document.querySelector('#chat-panel').getBoundingClientRect(), t = document.querySelector('#chat-toggle').getBoundingClientRect();
		const d = document.querySelector('#hud-dash').getBoundingClientRect();
		return { dash: d.toJSON(), dashFree: r.right <= d.left || r.bottom <= d.top, open: __nh.chat.isOpen(), joystick: !document.querySelector('#joystick').hidden, panel: r.toJSON(), toggle: t.toJSON(), fits: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight };
	});
	await say(B, 'Вижу караван слева');
	await waitText(A, 'Вижу караван слева');
	await shot(B, 'run-open');
	await B.p.locator('#chat-close').tap();
	checks.mobileClosed = await B.p.evaluate(() => ({ open: __nh.chat.isOpen(), focus: document.activeElement?.id || document.activeElement?.tagName }));

	// Flood: messages over the burst are refused and shown as "not sent" with a retry.
	for (let i = 1; i <= 6; i++) await say(A, 'спам ' + i);
	await A.p.waitForFunction(() => document.querySelector('#chat-log .chat-msg.failed'), null, { timeout: 5000 });
	checks.flood = (await logText(A)).filter((t) => t.includes('спам'));
	await shot(A, 'run-flood');
	await wait(1500);
	const failed = await A.p.locator('#chat-log .chat-msg.failed').count();
	await A.p.locator('#chat-log .chat-retry').first().click();
	await A.p.waitForFunction((n) => document.querySelectorAll('#chat-log .chat-msg.failed').length < n, failed, { timeout: 5000 });
	await wait(500);
	checks.afterRetryB = (await logText(B)).filter((t) => t.includes('спам'));
	checks.cOtherRoomFinal = await logText(C);
	checks.runs = fs.readdirSync(runs).filter((f) => fs.readFileSync(path.join(runs, f), 'utf8').includes('Держимся')).length;

	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ node: process.version, head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), checks, errors }, null, 2));
	assert.equal(checks.menuHidden, true);
	assert.equal(checks.enterOnButtonOpens, false, 'Enter on a focused button is not taken by the chat');
	assert.equal(checks.enterOpens, true);
	assert.equal(checks.lobbyB.unread, '1');
	assert.deepEqual(checks.xss, { imgs: 0, flag: null }, 'markup is text, no element created and no script run');
	assert.deepEqual(checks.otherRoom, [], 'another room sees nothing');
	assert.ok(checks.runKeepsHistory >= 2, 'history survives lobby -> run');
	assert.equal(checks.closedOnStart, true, 'an open panel collapses when the run starts');
	assert.deepEqual(checks.typing.vector, { x: 0, y: 0 });
	assert.equal(checks.typing.dash, 0);
	assert.equal(checks.typing.field, 'wasd 123 ', 'the keys went to the field');
	assert.deepEqual(checks.escape, { open: false, pause: false, focus: 'BODY' });
	assert.equal(checks.afterEscVector.x, 1, 'keys return to the hero after Escape');
	assert.equal(checks.mobileRun.open, true);
	assert.equal(checks.mobileRun.joystick, false, 'tap on the chat button does not start the joystick');
	assert.equal(checks.mobileRun.fits, true);
	assert.equal(checks.mobileRun.dashFree, true, 'the open chat does not cover the dash button');
	assert.equal(checks.mobileClosed.open, false);
	assert.ok(checks.flood.some((t) => t.includes('не отправлено: Слишком часто')), 'flood is refused visibly');
	assert.equal(new Set(checks.afterRetryB).size, checks.afterRetryB.length, 'retry does not duplicate');
	assert.deepEqual(checks.cOtherRoomFinal, []);
	assert.equal(checks.runs, 0, 'chat text is not written to run logs');
	assert.deepEqual(errors, []);
	console.log('PASS chat: A desktop + B mobile share room, C isolated; Enter/Escape, text-only markup, typing does not move/dash, lobby->run, flood refused, retry without duplicates');
} finally {
	await browser?.close(); child.kill(); await exit; fs.closeSync(log); fs.rmSync(runs, { recursive: true, force: true });
}
