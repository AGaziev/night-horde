// #181. From the repository root, set REVIEW_OUTPUT and optionally PLAYWRIGHT_MODULE.
// BASELINE=1 exercises the original app (before the atlas extension).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.cwd() + '/',
	out = process.env.REVIEW_OUTPUT;
assert.ok(out, 'Set persistent REVIEW_OUTPUT');
fs.mkdirSync(out, { recursive: true });
const port = +(process.env.PORT || 46183),
	url = 'http://127.0.0.1:' + port,
	runs = fs.mkdtempSync(path.join(os.tmpdir(), 'items181-'));
// Keep the room quiet and control the offers. The swap, totem consumption and results use Room.
const wrapper = `
const { Room } = await import(${JSON.stringify(root + 'app/server/game.js')});
const { PASSIVES } = await import(${JSON.stringify(root + 'app/public/shared/content.js')});
const rooms = new Map(),
	start = Room.prototype.start;
Room.prototype.start = function () {
	const v = start.call(this);
	rooms.set(this.code, this);
	this.spawn = () => {};
	this.events.next = Infinity;
	this.enemies = [];
	return v;
};
process.on('message', (m) => {
	const r = rooms.get(m.code);
	if (!r) return process.send({ request: m.request });
	const h = [...r.heroes.values()][0];
	if (m.cmd === 'give') {
		for (const id of [...h.relics]) if (!m.ids.includes(id)) r.removeRelic(h, id);
		for (const id of m.ids) if (!h.relics.has(id)) r.takeRelic(h, id);
		r.sendRelics(h);
	}

	if (m.cmd === 'offer') {
		h.queue = 0;
		h.offerSpin = m.ids.includes('might');
		h.offer = m.ids.map((id) =>
			id === 'might'
				? { kind: 'passive', id, icon: PASSIVES[id].icon, name: PASSIVES[id].name, desc: PASSIVES[id].desc, level: 1 }
				: r.relicCard(h, id),
		);
		r.sendOffer(h);
	}
	if (m.cmd === 'drop') for (const g of r.relicDrops) g.x = h.x + 75;
	if (m.cmd === 'save') r.tryTotem(h, 'test');
	if (m.cmd === 'end') {
		h.relicUses.horn = 2;
		r.finish(false);
	}
	process.send({
		request: m.request,
		relics: [...h.relics],
		drops: r.relicDrops.map((d) => d.relic),
		saved: h.totemUsed,
		items: r.overMsg?.card?.players[0]?.items,
	});
});
await import(${JSON.stringify(root + 'app/server/server.js')});
`;
fs.writeFileSync(path.join(out, 'server-wrapper.mjs'), wrapper);
const log = fs.openSync(path.join(out, 'server.log'), 'w');
const child = spawn(process.execPath, [path.join(out, 'server-wrapper.mjs')], {
	cwd: root,
	env: { ...process.env, PORT: String(port), VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs },
	stdio: ['ignore', log, log, 'ipc'],
});
const exit = once(child, 'exit');
let request = 0,
	browser;
function ipc(cmd, code, extra = {}) {
	const id = ++request;
	return new Promise((resolve) => {
		const listener = (m) => {
			if (m.request === id) {
				child.off('message', listener);
				resolve(m);
			}
		};
		child.on('message', listener);
		child.send({ request: id, cmd, code, ...extra });
	});
}
const { RELICS } = await import(root + 'app/public/shared/content.js');
const ids = ['tuning', 'anchor', 'smoke', 'horn', 'cloak', 'totem'];
const before = process.env.BASELINE === '1',
	errors = [];
try {
	for (let i = 0; i < 200; i++) {
		if (
			await fetch(url + '/health').then(
				(r) => r.ok,
				() => false,
			)
		)
			break;
		await wait(50);
	}
	browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
	for (const [width, height] of [
		[1280, 800],
		[390, 844],
		[320, 568],
		[844, 390],
	])
		for (const fail of before ? [false] : [false, true]) {
			const touch = width !== 1280,
				tag = width + 'x' + height + (fail ? '-fallback' : '');
			const ctx = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch });
			const p = await ctx.newPage();
			p.setDefaultTimeout(20000);
			p.on('pageerror', (e) => errors.push(e.message));
			if (fail) await p.route('**/sprites/icons.png*', (r) => r.abort());
			const shot = async (scene) => {
				await p.waitForTimeout(scene === 'drop' ? 1200 : 240);
				await p.screenshot({ path: path.join(out, tag + '-' + scene + '.png') });
				assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
				console.log(tag, scene);
			};
			await p.goto(url);
			await p.waitForFunction(() => window.__nh?.net.connected);
			await p.locator('#menu-create').click();
			await p.waitForFunction(() => __nh.state.lobby?.code);
			const code = await p.evaluate(() => __nh.state.lobby.code);
			const command = (cmd, ids) => ipc(cmd, code, { ids });
			await p.locator('#lobby-start').click();
			await p.waitForFunction(() => __nh.game.latest());
			if (!fail) await p.waitForSelector('html.icons-ready');
			assert.equal(await p.locator('html.icons-ready').count(), fail ? 0 : 1);
			async function check(loc, list, size) {
				const cells = await loc.locator('.px-atlas').evaluateAll((ns) =>
					ns.map((n) => {
						const s = getComputedStyle(n);
						return {
							symbol: n.textContent,
							cell: Math.round(parseFloat(s.backgroundPositionX) * 45 / 100),
							dimension: n.offsetWidth,
							height: n.offsetHeight,
							bg: s.backgroundImage,
							visibleText: parseFloat(s.fontSize) > 0,
						};
					}),
				);
				if (before) return assert.equal(cells.length, 0);
				assert.equal(cells.length, list.length);
				for (const [i, c] of cells.entries()) {
					assert.equal(c.symbol, RELICS[list[i]].icon);
					assert.equal(c.visibleText, fail);
					if (!fail) {
						assert.equal(c.dimension, size);
						assert.equal(c.height, size);
						assert.equal(c.cell, 40 + ids.indexOf(list[i]));
						assert.match(c.bg, /icons\.png/);
					} else assert.equal(c.bg, 'none');
				}
			}
			const belt = async (list) => {
				await p.waitForFunction((x) => JSON.stringify(__nh.game.relics) === JSON.stringify(x), list);
				await p.waitForFunction((n) => document.querySelectorAll('#hud-relics .hud-icon').length === n, list.length);
				await p.waitForFunction(
					(names) => [...document.querySelectorAll('#hud-relics .hud-icon')].every((n, i) => n.title.startsWith(names[i])),
					list.map((id) => RELICS[id].name),
				);
				await check(p.locator('#hud-relics'), list, 16);
				const titles = await p.locator('#hud-relics .hud-icon').evaluateAll((ns) => ns.map((n) => n.title));
				assert.ok(titles.every((t, i) => t.startsWith(RELICS[list[i]].name)));
			};
			const offer = async (list) => {
				await command('offer', list);
				const cards = p.locator('#levelup-cards .card-relic');
				await cards.first().waitFor({ state: 'visible' });
				await p.waitForTimeout(list.includes('might') ? 2450 : 450);
				await check(
					cards,
					list.filter((id) => id !== 'might'),
					32,
				);
				return cards;
			};
			let cards = await offer(['might', 'anchor', 'tuning']);
			await cards.first().scrollIntoViewIfNeeded();
			assert.match(await p.locator('#levelup-title-text').textContent(), /Сундук босса/);
			await shot('chest');
			if (touch) await cards.first().tap();
			else await p.keyboard.press('2');
			await belt(['anchor']);
			await command('give', ['anchor', 'tuning']);
			await belt(['anchor', 'tuning']);
			await shot('belt');
			await command('give', []);
			await belt([]);
			cards = await offer(['smoke', 'horn', 'cloak']);
			await shot('choice');
			if (touch) await cards.nth(1).tap();
			else await cards.nth(1).click();
			await belt(['horn']);
			await command('give', ['smoke', 'cloak']);
			await belt(['smoke', 'cloak']);
			await command('give', ['cloak', 'tuning']);
			await belt(['cloak', 'tuning']);
			cards = await offer(['totem']);
			const swap = cards.locator('button');
			assert.equal(await swap.count(), 2);
			await swap.first().focus();
			assert.ok(await swap.first().evaluate((b) => b === document.activeElement));
			await shot('swap');
			if (touch) await swap.first().tap();
			else await p.keyboard.press('Enter');
			await belt(['tuning', 'totem']);
			assert.deepEqual((await command('drop')).drops, ['cloak']);
			await shot('drop');
			const draws = await p.evaluate(async (ids) => {
				const { Renderer } = await import('/js/render.js');
				const calls = [];
				const ctx = {
					drawImage: (img, ...a) => calls.push(a),
					fillText: (s) => calls.push(s),
					beginPath() {},
					arc() {},
					fill() {},
				};
				for (const id of ids) Renderer.prototype.drawRelicDrop(ctx, id, 12, 12);
				return calls;
			}, ids);
			assert.deepEqual(
				draws,
				ids.map((id, i) => (before || fail ? RELICS[id].icon : [(40 + i) * 32, 0, 32, 32, 0, 0, 24, 24])),
			);
			assert.ok((await command('save')).saved);
			await belt(['tuning']);
			await p.waitForTimeout(3600); // Let the swap toast expire before capturing the results.
			const { items } = await command('end');
			await p.waitForFunction(() => __nh.ui.screen === 'over');
			const line = p.locator('.res-player .res-sec').filter({ hasText: 'Предметы' }).locator('.res-note');
			await line.waitFor({ state: 'visible' });
			await line.evaluate((n) => n.scrollIntoView({ block: 'center' }));
			assert.deepEqual(new Set(items.map((x) => x[1])), new Set(ids.map((id) => RELICS[id].name)));
			assert.equal(await line.textContent(), items.map(([sym, n, k]) => sym + ' ' + n + (k ? ' ×' + k : '')).join(' · '));
			assert.match(await line.textContent(), /Боевой рог ×2/);
			await check(
				line,
				items.map(([, n]) => ids.find((id) => RELICS[id].name === n)),
				16,
			);
			await shot('results');
			assert.deepEqual(errors, []);
			await ctx.close();
		}
} finally {
	await browser?.close();
	child.kill();
	await exit;
	fs.closeSync(log);
	fs.rmSync(runs, { recursive: true, force: true });
}
