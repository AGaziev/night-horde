// Issue #143 evidence: the lobby of the host and of a guest with the real server and client, Chromium headless,
// --mute-audio. Two pairs: host on desktop 1280×800 + guest on a phone 390×844, and host on the phone + guest on
// desktop. The host changes the mode and the map (with the keyboard, through «Настройки сессии» when it exists),
// then the Daily; the guest's screen is captured after each change. Works on a revision without the panel (baseline).
// APP_DIR=<app dir, default ../app> REVIEW_OUTPUT=/tmp/out REVIEW_PORT=34751 [CHROME=<binary>] PLAYWRIGHT_MODULE=<…/index.mjs>
//   node pm/lobby-settings-browser.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const app = process.env.APP_DIR || new URL('../app/', import.meta.url).pathname;
const out = process.env.REVIEW_OUTPUT;
assert.ok(out, 'Set REVIEW_OUTPUT');
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.REVIEW_PORT || 34751), url = `http://127.0.0.1:${port}/`;
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'lobby-settings-'));
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(app, 'server/server.js')], {
	cwd: app, env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log],
});
const record = { app, node: process.version, pairs: [], errors: [] };
const desk = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
let browser;

async function open(opts, name) {
	const ctx = await browser.newContext(opts);
	const p = await ctx.newPage();
	p.on('pageerror', (e) => record.errors.push(`${name}: ${e.message}`));
	p.on('console', (m) => { if (m.type() === 'error') record.errors.push(`${name}: ${m.text()}`); });
	await p.goto(url);
	await p.fill('#menu-name', name);
	return p;
}

// Where the lobby parts land on the first screen, and how many setting pickers the player can see and press.
const measure = (p) => p.evaluate(() => {
	const box = (id) => { const e = document.getElementById(id); if (!e) return null; const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), visible: !!(r.width && r.height) }; };
	const panel = document.querySelector('#screen-lobby .lobby-panel');
	const pickers = [...document.querySelectorAll('#lobby-ruleset button, #lobby-mode button, #lobby-map button, #lobby-daily')]
		.filter((b) => b.checkVisibility());
	const first = document.getElementById('lobby-ruleset')?.closest('details') ?? document.getElementById('lobby-ruleset');
	const settingsTop = (document.getElementById('lobby-conditions-box')?.hidden === false ? document.getElementById('lobby-conditions-box') : first).getBoundingClientRect().top;
	const heroesBox = document.getElementById('lobby-hero-box').getBoundingClientRect();
	return {
		viewport: [innerWidth, innerHeight],
		settingsHeight: Math.round(heroesBox.top - settingsTop),
		heroes: box('lobby-heroes'), players: box('lobby-players'), ready: box('lobby-ready'), start: box('lobby-start'),
		visiblePickers: pickers.length, enabledPickers: pickers.filter((b) => !b.disabled).length,
		conditions: document.getElementById('lobby-conditions')?.closest('[hidden]') ? null : document.getElementById('lobby-conditions')?.textContent ?? null,
		note: document.getElementById('lobby-conditions-note')?.checkVisibility() ? document.getElementById('lobby-conditions-note').textContent : null,
		progressWarningVisible: [...document.querySelectorAll('#screen-lobby p')].some((e) => e.checkVisibility() && /обычный прогресс не начисляется/.test(e.textContent)),
		settings: document.getElementById('lobby-settings') ? { hidden: document.getElementById('lobby-settings').hidden, open: document.getElementById('lobby-settings').open } : null,
		hScroll: document.documentElement.scrollWidth > innerWidth || (panel && panel.scrollWidth > panel.clientWidth),
	};
});
const shot = (p, name) => p.screenshot({ path: path.join(out, name + '.png'), fullPage: false });

// Click a setting the way a host does: open «Настройки сессии» with the keyboard first when the revision has it.
async function pick(host, selector) {
	const hasPanel = await host.locator('#lobby-settings').count();
	if (hasPanel && !(await host.evaluate(() => document.getElementById('lobby-settings').open))) {
		await host.locator('#lobby-settings > summary').focus();
		await host.keyboard.press('Enter');
	}
	await host.locator(selector).scrollIntoViewIfNeeded();
	await host.locator(selector).focus();
	await host.keyboard.press(selector === '#lobby-daily' ? 'Space' : 'Enter');
}

try {
	for (let i = 0; i < 200; i++) { if (await fetch(url + 'health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio'], executablePath: process.env.CHROME || undefined });
	for (const [hostOpts, guestOpts, tag] of [[desk, phone, 'host-desktop+guest-phone'], [phone, desk, 'host-phone+guest-desktop']]) {
		const hostDev = hostOpts === desk ? 'desktop' : 'phone', guestDev = guestOpts === desk ? 'desktop' : 'phone';
		const host = await open(hostOpts, 'Хост'), guest = await open(guestOpts, 'Гость');
		await host.click('#menu-create');
		await host.waitForFunction(() => /^[A-Z0-9]{3,}$/.test(document.getElementById('lobby-code').textContent.trim()));
		const code = (await host.textContent('#lobby-code')).trim();
		await guest.fill('#menu-code', code);
		await guest.click('#menu-join');
		await guest.waitForFunction(() => __nh.state.lobby?.players?.length === 2);
		await host.waitForFunction(() => __nh.state.lobby?.players?.length === 2);
		const pair = { tag, before: { host: await measure(host), guest: await measure(guest) } };
		await shot(host, `host-${hostDev}-1-start`);
		await shot(guest, `guest-${guestDev}-1-start`);
		// The host sets the night: lunch on the mire.
		await pick(host, '#lobby-mode [data-mode="lunch"]');
		await pick(host, '#lobby-map [data-map="mire"]');
		await guest.waitForFunction(() => __nh.state.lobby?.mode === 'lunch' && __nh.state.lobby?.map === 'mire');
		await wait(250);
		pair.hostOpen = await measure(host);
		await host.evaluate(() => scrollTo(0, 0));
		await shot(host, `host-${hostDev}-2-open`);
		if (await host.locator('#lobby-settings').count()) {
			await host.locator('#lobby-settings > summary').focus();
			await host.keyboard.press('Enter');
			await wait(250);
			pair.hostFolded = await measure(host);
			pair.focusAfterFold = await host.evaluate(() => document.activeElement?.tagName);
			await shot(host, `host-${hostDev}-3-folded`);
		}
		pair.guestAfterChange = await measure(guest);
		await shot(guest, `guest-${guestDev}-2-after-change`);
		// The Daily: its name and its rule reach the guest.
		await pick(host, '#lobby-daily');
		await guest.waitForFunction(() => __nh.state.lobby?.dailySelected === true);
		await wait(250);
		pair.guestDaily = await measure(guest);
		await shot(guest, `guest-${guestDev}-3-daily`);
		record.pairs.push(pair);
		await host.context().close();
		await guest.context().close();
	}
} finally {
	await browser?.close();
	child.kill();
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(record, null, 2) + '\n');
	fs.rmSync(runs, { recursive: true, force: true });
}
console.log(JSON.stringify(record.pairs.map((p) => ({ tag: p.tag, before: p.before, guestAfterChange: p.guestAfterChange })), null, 1));
console.log('errors:', JSON.stringify(record.errors));
