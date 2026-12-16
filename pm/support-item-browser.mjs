// #535. PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs REVIEW_OUTPUT=/tmp/support node pm/support-item-browser.mjs
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = process.env.REVIEW_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), 'support-item-'));
fs.mkdirSync(out, { recursive: true });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'support-runs-'));
const port = process.env.PORT || '35535', url = 'http://127.0.0.1:' + port;
const server = spawn(process.execPath, ['pm/hud-lines-scene.mjs'], {
	cwd: new URL('../', import.meta.url), stdio: 'ignore',
	env: { ...process.env, PORT: port, HORDE_RUNS_DIR: dir, VIBE_APP_KEY: '', FULL: '1', SCENE: '' },
});
const exited = once(server, 'exit'), failures = [];
let browser;
try {
	let ready = false;
	for (let i = 0; i < 100 && !ready; i++) {
		ready = await fetch(url + '/health').then(r => r.ok, () => false);
		if (!ready) await wait(50);
	}
	assert.ok(ready && server.exitCode === null);
	browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
	const p = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 568 } });
	const peer = await browser.newPage();
	let uses = 0;
	p.on('websocket', socket => socket.on('framesent', ({ payload }) => {
		if (typeof payload === 'string' && JSON.parse(payload).t === 'use') uses++;
	}));
	for (const page of [p, peer]) {
		page.on('pageerror', e => failures.push(e.message));
		await page.goto(url);
		await page.waitForFunction(() => window.__nh?.net.connected);
	}
	await p.locator('#menu-create').click();
	await p.waitForFunction(() => __nh.state.lobby?.code);
	await peer.locator('#menu-code').fill(await p.evaluate(() => __nh.state.lobby.code));
	await peer.locator('#menu-join').click();
	await p.waitForFunction(() => document.querySelectorAll('#lobby-players li').length === 2);
	await p.bringToFront();
	await p.locator('#lobby-start').click();
	await p.waitForFunction(() => __nh.game.running && __nh.game.activeRelic() === 'anchor');
	// Match the two evolutions and guarded Caravan from #335 without changing the server.
	await p.evaluate(async () => {
		const { P } = await import('/js/game.js'), { EVOS } = await import('/shared/content.js');
		const { ui } = __nh, update = ui.updateHud;
		ui.bannerUntil = 0;
		document.querySelector('#banner').hidden = true;
		ui.toast = () => {};
		document.querySelector('#toasts').replaceChildren();
		window.caravan = true;
		ui.updateHud = function(game) {
			const snap = game.latest(), row = snap.pMap.get(game.me), saved = row[P.w], cv = snap.cv;
			row[P.w] = saved.map((w, i) => i < 2 ? [Object.keys(EVOS)[i], 1] : w);
			snap.cv = window.caravan && { status: 'guarded', killed: 10, total: 14, expires: snap.tm + 120, x: 0, y: 0 };
			update.call(this, game);
			row[P.w] = saved;
			snap.cv = cv;
		};
	});
	const card = p.locator('#hud-caravan'), support = p.locator('#hud-support');
	for (const id of ['caravan', 'embers', 'syn', 'evo', 'item', 'support', 'marks']) await p.locator('#hud-' + id).waitFor();
	for (const [id, count] of [['weapons', 6], ['passives', 6], ['relics', 2]])
		assert.equal(await p.locator('#hud-' + id + ' .hud-icon').count(), count);
	await card.locator('summary').tap();
	for (const [width, height, states] of [
		[320, 568, ['open']], [568, 320, ['open', 'closed', 'absent']], [320, 568, ['absent']],
	]) {
		await p.setViewportSize({ width, height });
		for (const state of states) {
			if (state === 'closed') await card.locator('summary').tap();
			if (state === 'absent') {
				await p.evaluate(() => { window.caravan = false; });
				await card.waitFor({ state: 'hidden' });
			}
			await wait(200);
			const tag = width + 'x' + height + '-' + state;
			assert.equal(await card.evaluate(c => c.hidden ? 'absent' : c.open ? 'open' : 'closed'), state);
			await p.screenshot({ path: path.join(out, tag + '.jpg'), quality: 92 });
			assert.match(await support.textContent(), /Контроль, с: 37/);
			const { taps, misses } = await support.evaluate(btn => {
				const taps = [], misses = [], range = document.createRange();
				for (const match of btn.textContent.matchAll(/\d[\d\u00a0]*/g)) {
					for (let i = match.index; i < match.index + match[0].length; i++) {
						range.setStart(btn.firstChild, i);
						range.setEnd(btn.firstChild, i + 1);
						const r = range.getBoundingClientRect(), y = r.top + r.height / 2;
						for (const x of [r.left + 1, r.right - 1])
							if (document.elementFromPoint(x, y) !== btn) misses.push([i, x, y]);
						if (i === match.index + match[0].length - 1) taps.push([r.left + r.width / 2, y]);
					}
				}
				for (const n of document.querySelectorAll('#hud-item, #hud-dash')) {
					const r = n.getBoundingClientRect();
					if (r.width < (n.id === 'hud-item' ? 48 : 104) || r.height < 44) misses.push(n.id);
					for (const x of [r.left + 6, r.left + r.width / 2, r.right - 6])
						for (const y of [r.top + 6, r.top + r.height / 2, r.bottom - 6])
							if (!n.contains(document.elementFromPoint(x, y))) misses.push([n.id, x, y]);
				}
				return { taps, misses };
			});
			assert.equal(taps.length, 4);
			if (misses.length) failures.push([tag, misses]);
			console.log(tag, await card.boundingBox(), taps, misses);
			for (const [x, y] of taps.reverse()) {
				await p.touchscreen.tap(x, y);
				if (!await p.locator('#hud-support-tip').isVisible() || await support.getAttribute('aria-expanded') !== 'true')
					failures.push([tag, x, y, 'no support tip']);
				else await p.touchscreen.tap(x, y);
			}
			if (await p.evaluate(() => __nh.game.relicRemaining('anchor'))) failures.push([tag, 'anchor cooldown']);
		}
	}
	assert.equal(uses, 0, 'support taps must not send an item request');
	assert.deepEqual(failures, []);
	await p.setViewportSize({ width: 568, height: 320 });
	// The server only starts the cooldown when an enemy is in range. Check the client request.
	await p.locator('#hud-item').tap();
	await p.locator('#hud-dash').tap();
	await p.waitForFunction(() => __nh.game.dashRemaining() > 0, null, { timeout: 3000 });
	assert.equal(uses, 1);
	assert.deepEqual(failures, []);
} finally {
	await browser?.close();
	server.kill(); await exited;
	fs.rmSync(dir, { recursive: true, force: true });
}
