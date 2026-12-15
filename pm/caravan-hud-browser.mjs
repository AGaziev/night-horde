// #335. PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/caravan node pm/caravan-hud-browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = process.env.REVIEW_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), 'caravan-hud-'));
fs.mkdirSync(out, { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'caravan-runs-'));
const port = process.env.PORT || '34335', url = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath, ['pm/hud-lines-scene.mjs'], {
	cwd: new URL('../', import.meta.url), stdio: 'ignore',
	env: { ...process.env, PORT: port, HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '', FULL: '1', SCENE: '' },
});
const exited = once(server, 'exit'), errors = [], results = [];
let browser, ready = false;
try {
	for (let i = 0; i < 100; i++) {
		if (await fetch(url + '/health').then(r => r.ok, () => false)) { ready = true; break; }
		await wait(50);
	}
	assert.ok(ready && server.exitCode === null);
	browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
	for (const touch of [false, true]) {
		const ctx = await browser.newContext({ isMobile: touch, hasTouch: touch });
		const p = await ctx.newPage();
		p.on('pageerror', e => errors.push(e.message));
		await p.goto(url);
		await p.waitForFunction(() => window.__nh?.net.connected);
		await p.locator('#menu-create').click();
		await p.waitForFunction(() => __nh.state.lobby?.code);
		if (touch) {
			const peer = await ctx.newPage();
			await peer.goto(url);
			await peer.waitForFunction(() => window.__nh?.net.connected);
			await peer.locator('#menu-code').fill(await p.evaluate(() => __nh.state.lobby.code));
			await peer.locator('#menu-join').click();
			await p.waitForFunction(() => document.querySelectorAll('#lobby-players li').length >= 2);
			await p.bringToFront();
		}
		await p.locator('#lobby-start').click();
		await p.waitForFunction(() => __nh.game.running && __nh.game.latest());
		// Freeze the objective countdown and add two evolutions to the full HUD fixture.
		await p.evaluate(async () => {
			const { P } = await import('/js/game.js'), { EVOS } = await import('/shared/content.js');
			const { ui } = __nh, update = ui.updateHud;
			ui.toast = () => {}; // ignore queued starting bonuses during the geometry checks
			window.status335 = 'guarded';
			ui.updateHud = function(game) {
				const snap = game.latest();
				if (!snap) return update.call(this, game);
				const row = snap.pMap.get(game.me), saved = row[P.w];
				row[P.w] = saved.map((w, i) => i < 2 ? [Object.keys(EVOS)[i], 1] : w);
				const cv = snap.cv;
				snap.cv = window.status335 && { status: window.status335, killed: 10, total: 14, expires: snap.tm + 120, x: 0, y: 0 };
				update.call(this, game);
				row[P.w] = saved;
				snap.cv = cv;
			};
		});
		const card = p.locator('#hud-caravan'), summary = card.locator('summary');
		for (const selector of ['#hud-evo', '#hud-embers', '#hud-syn', '#hud-item', '#hud-support', '#hud-caravan', touch ? '#hud-marks button' : '#hud-pause'])
			await p.locator(selector).first().waitFor({ state: 'visible', timeout: 5000 });
		for (const row of ['weapons', 'passives']) assert.equal(await p.locator('#hud-' + row + ' .hud-icon').count(), 6);
		assert.match(await p.locator('#hud-support').textContent(), /Контроль/);
		await p.evaluate(() => { __nh.ui.bannerUntil = 0; document.querySelector('#banner').hidden = true; document.querySelector('#toasts').replaceChildren(); });
		for (const [width, height] of touch ? [[390, 844], [320, 568], [844, 390], [568, 320]] : [[1280, 800]]) {
			await p.setViewportSize({ width, height });
			const toggle = () => touch ? summary.tap() : summary.click();
			for (const open of [false, true]) {
				if (open) await toggle();
				await wait(250);
				const tag = width + 'x' + height + (open ? '-open' : '');
				const m = await card.evaluate(c => {
					const b = c.getBoundingClientRect(), rows = {}, hits = [];
					const keep = '.hud-left > *, #hud-support, #hud-dash, #hud-item, #hud-pause, #hud-marks button, #snd button, .chat-toggle, .fx-minimap, #hud-allies, .hud-center > *';
					for (const n of document.querySelectorAll(keep)) {
						const r = n.getBoundingClientRect();
						if (!r.width || !r.height) continue;
						const name = n.id || n.className;
						rows[name] = [r.left, r.top, r.right, r.bottom].map(Math.round);
						if (b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top) hits.push(name);
					}
					const summary = c.querySelector('summary').getBoundingClientRect();
					if (summary.height < 44 || summary.bottom > b.bottom) hits.push('clipped summary');
					if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight) hits.push('edge');
					return { open: c.open, rect: [b.left, b.top, b.right, b.bottom].map(Math.round), rows, hits };
				});
				assert.equal(m.open, open);
				console.log(tag, m.rect, m.hits);
				results.push({ tag, ...m });
				await p.screenshot({ path: path.join(out, tag + '.jpg'), quality: 88 });
			}
			assert.ok(await card.evaluate(c => {
				c.scrollTop = c.scrollHeight;
				const visible = c.lastElementChild.getBoundingClientRect().bottom <= c.getBoundingClientRect().bottom;
				c.scrollTop = 0;
				return visible && c.scrollWidth === c.clientWidth;
			}), 'last line reachable within the card');
			await toggle();
			assert.equal(await card.evaluate(c => c.open), false);
		}
		// The placement observer reads the column on resize only, never on a stable HUD update.
		assert.equal(await p.evaluate(() => {
			const column = document.querySelector('.hud-left'), rect = column.getBoundingClientRect;
			let reads = 0;
			column.getBoundingClientRect = function() { reads++; return rect.call(this); };
			try {
				for (let i = 0; i < 60; i++) __nh.ui.updateHud(__nh.game);
			} finally { delete column.getBoundingClientRect; }
			return reads;
		}), 0, 'column layout reads in 60 stable updates');
		await p.locator('#hud-support').focus();
		await p.keyboard.press('Tab');
		assert.ok(await summary.evaluate(s => document.activeElement === s && s.matches(':focus-visible') && getComputedStyle(s).outlineStyle !== 'none'));
		await p.keyboard.press('Enter');
		assert.equal(await card.evaluate(c => c.open), true);
		if (touch) {
			await p.keyboard.press('End');
			await p.waitForFunction(() => document.querySelector('#hud-caravan').scrollTop > 0, null, { timeout: 2000 });
			await p.keyboard.press('Home');
		}
		await p.keyboard.press('Enter'); // Space is the dash shortcut
		assert.equal(await card.evaluate(c => c.open), false);
		if (touch) {
			await p.setViewportSize({ width: 320, height: 568 });
			await summary.tap();
			await card.evaluate(c => { c.scrollTop = c.scrollHeight; });
			await p.setViewportSize({ width: 568, height: 320 });
			await p.evaluate(() => { window.status335 = 'open'; });
			await p.waitForFunction(() => document.querySelector('#hud-caravan-status').textContent.includes('заберите груз'));
			await card.evaluate(c => { c.scrollTop = 0; });
			assert.equal(await card.evaluate(c => c.open), true);
			assert.deepEqual(await card.evaluate(() => [...document.querySelectorAll('#hud-marks button, #hud-dash, #hud-item, .chat-toggle, #snd-toggle, #snd-more')].flatMap(n => {
				const r = n.getBoundingClientRect();
				if (!r.width || !r.height) return [];
				const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
				return n.contains(hit) ? [] : [[n.id || n.className, hit?.id || hit?.className]];
			})), [], 'controls after rotation');
			await summary.tap();
			assert.equal(await card.evaluate(c => c.open), false);
		}
		await summary.focus();
		await p.keyboard.press('Enter');
		await p.evaluate(() => { window.status335 = null; });
		await card.waitFor({ state: 'hidden' });
		assert.ok(await card.evaluate(c => !c.open && document.activeElement.id === 'game'));
		await ctx.close();
	}
} finally {
	await browser?.close();
	server.kill(); await exited;
	fs.rmSync(dir, { recursive: true, force: true });
	fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ results, errors }, null, 2));
}
assert.deepEqual(errors, []);
assert.deepEqual(results.filter(r => r.hits.length).map(r => [r.tag, r.hits]), []);
