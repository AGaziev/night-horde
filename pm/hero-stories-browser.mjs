// Issue #43 browser check: lobby story buttons and the story window on desktop and mobile.
// Usage: PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs OUT=/tmp/out [PORT=34643] node pm/hero-stories-browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const repo = process.env.REPO || new URL('../', import.meta.url).pathname, out = process.env.OUT;
assert.ok(out, 'Set OUT');
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.PORT || 34643), url = `http://127.0.0.1:${port}`;
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'hero-stories-runs-'));
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, ['server/server.js'], { cwd: path.join(repo, 'app'), env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', log, log] });
const rows = [], errors = [];
let browser;

const focused = (p) => p.evaluate(() => {
	const a = document.activeElement;
	return a ? (a.getAttribute('aria-label') || a.textContent.trim().slice(0, 40)) : null;
});
const dialogState = (p) => p.evaluate(() => {
	const d = document.getElementById('hero-story'), r = d.getBoundingClientRect();
	return {
		open: d.open, title: document.getElementById('hero-story-title').textContent,
		paragraphs: document.querySelectorAll('#hero-story-text p').length,
		facts: [...document.querySelectorAll('#hero-story-facts li')].map((li) => li.textContent),
		inViewport: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
		hScroll: document.documentElement.scrollWidth > innerWidth,
	};
});
const lobbyState = (p) => p.evaluate(() => {
	const btns = [...document.querySelectorAll('.hero-story-btn')];
	return {
		buttons: btns.length,
		names: btns.map((b) => b.getAttribute('aria-label')),
		minHeight: Math.min(...btns.map((b) => b.getBoundingClientRect().height)),
		nested: btns.some((b) => b.closest('.hero-card')),
		hero: __nh.state.hero, ready: __nh.state.myReady,
		hScroll: document.documentElement.scrollWidth > innerWidth,
	};
});

async function enterLobby(ctx, name, query = '') {
	const p = await ctx.newPage();
	p.on('pageerror', (e) => errors.push(`${name}: ${e}`));
	p.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
	await p.goto(url + query);
	return p;
}

try {
	for (let i = 0; i < 100; i++) { if (await fetch(url + '/health').then((r) => r.ok, () => false)) break; await wait(50); }
	browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });

	// Desktop: mouse + keyboard; a guest reads a story while the host starts the match.
	{
		const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
		const host = await enterLobby(ctx, 'desktop-host');
		await host.locator('#menu-create').click();
		await host.locator('#screen-lobby').waitFor({ state: 'visible' });
		const lobby = await lobbyState(host);
		assert.equal(lobby.buttons, 8); assert.equal(lobby.nested, false); assert.equal(lobby.hScroll, false);
		await host.locator('#lobby-heroes .hero-slot').nth(5).scrollIntoViewIfNeeded();
		await host.screenshot({ path: path.join(out, 'desktop-lobby.png') });
		const heroBefore = lobby.hero;
		// Keyboard: Tab from the first card reaches its story button; Enter opens; Escape closes and returns focus.
		await host.locator('.hero-card').first().focus();
		await host.keyboard.press('Tab');
		const tabTarget = await focused(host);
		assert.equal(tabTarget, 'История героя: Страж');
		await host.keyboard.press('Enter');
		let d = await dialogState(host);
		assert.equal(d.open, true); assert.equal(d.title, 'Страж'); assert.equal(d.paragraphs, 2); assert.ok(d.inViewport);
		const focusInDialog = await focused(host);
		await host.screenshot({ path: path.join(out, 'desktop-story-knight.png') });
		await host.keyboard.press('Escape');
		d = await dialogState(host);
		assert.equal(d.open, false);
		const focusBack = await focused(host);
		assert.equal(focusBack, 'История героя: Страж');
		await host.screenshot({ path: path.join(out, 'desktop-focus-back.png') });
		// Mouse on a locked hero; «Закрыть» button.
		await host.getByRole('button', { name: 'История героя: Кузнец' }).click();
		d = await dialogState(host);
		assert.equal(d.title, 'Кузнец'); assert.ok(d.facts.some((f) => f.includes('Хоровод')));
		await host.screenshot({ path: path.join(out, 'desktop-story-smith-locked.png') });
		await host.getByRole('button', { name: 'Закрыть' }).filter({ visible: true }).click();
		assert.equal((await dialogState(host)).open, false);
		const after = await lobbyState(host);
		assert.equal(after.hero, heroBefore, 'story does not change the hero');
		await host.locator('#lobby-ready').click();
		await host.waitForFunction(() => __nh.state.myReady === true);
		rows.push({ scenario: 'desktop 1280x800', lobby, tabTarget, focusInDialog, focusBack, heroAfter: after.hero, ready: true });

		// Guest joins by link, opens a story; the host starts: the window closes, the game screen shows.
		const code = await host.evaluate(() => __nh.state.lobby.code);
		const guest = await enterLobby(ctx, 'desktop-guest', `/?room=${code}`);
		await guest.locator('#screen-lobby').waitFor({ state: 'visible' });
		await guest.getByRole('button', { name: 'История героя: Ведьма' }).click();
		assert.equal((await dialogState(guest)).open, true);
		await host.locator('#lobby-start').click();
		await guest.waitForFunction(() => __nh.ui.screen === 'game');
		await wait(300);
		const guestAfterStart = await dialogState(guest);
		assert.equal(guestAfterStart.open, false, 'story closes when the match starts');
		await guest.screenshot({ path: path.join(out, 'desktop-guest-after-start.png') });
		rows.push({ scenario: 'guest reading a story while host starts', closedOnStart: !guestAfterStart.open });
		await ctx.close();
	}

	// Phones: touch, portrait and landscape.
	for (const [width, height] of [[390, 844], [320, 568], [844, 390]]) {
		const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true });
		const p = await enterLobby(ctx, `mobile-${width}x${height}`);
		await p.locator('#menu-create').tap();
		await p.locator('#screen-lobby').waitFor({ state: 'visible' });
		const lobby = await lobbyState(p);
		assert.equal(lobby.buttons, 8); assert.equal(lobby.hScroll, false); assert.ok(lobby.minHeight >= 40, `touch target ${lobby.minHeight}`);
		await p.locator('#lobby-hero-box').scrollIntoViewIfNeeded();
		await p.locator('#lobby-heroes .hero-slot').nth(2).scrollIntoViewIfNeeded();
		await p.screenshot({ path: path.join(out, `mobile-${width}x${height}-lobby.png`) });
		await p.getByRole('button', { name: 'История героя: Алхимик' }).tap();
		const d = await dialogState(p);
		assert.equal(d.open, true); assert.equal(d.title, 'Алхимик'); assert.equal(d.hScroll, false);
		await p.screenshot({ path: path.join(out, `mobile-${width}x${height}-story.png`) });
		// Long content scrolls inside the window: the last note becomes fully visible.
		const scroll = await p.evaluate(() => {
			const dlg = document.getElementById('hero-story'), note = dlg.lastElementChild;
			dlg.scrollTop = dlg.scrollHeight;
			const a = dlg.getBoundingClientRect(), b = note.getBoundingClientRect();
			return { scrollable: dlg.scrollHeight > dlg.clientHeight, noteVisible: b.top >= a.top && b.bottom <= a.bottom + 1, overflowY: getComputedStyle(dlg).overflowY };
		});
		assert.ok(scroll.noteVisible, JSON.stringify(scroll));
		if (scroll.scrollable) await p.screenshot({ path: path.join(out, `mobile-${width}x${height}-story-scrolled.png`) });
		await p.getByRole('button', { name: 'Закрыть' }).filter({ visible: true }).tap();
		assert.equal((await dialogState(p)).open, false);
		const after = await lobbyState(p);
		assert.equal(after.hero, lobby.hero);
		await p.locator('#lobby-ready').tap();
		await p.waitForFunction(() => __nh.state.myReady === true);
		rows.push({ scenario: `mobile ${width}x${height}`, buttons: lobby.buttons, minTouch: lobby.minHeight, dialogInViewport: d.inViewport, hScroll: d.hScroll, scroll, heroKept: after.hero === lobby.hero, ready: true });
		await ctx.close();
	}
	assert.deepEqual(errors, []);
	fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify({ rows, errors }, null, '\t'));
	console.log(JSON.stringify(rows, null, 1));
	console.log('PASS');
} finally {
	await browser?.close();
	child.kill();
}
