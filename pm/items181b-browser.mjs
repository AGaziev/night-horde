// Run from the checkout under test. MODE=zones|cross|video|hud|fallback|perf|clock, BASELINE=1 for pre-#181b.
// Set REVIEW_OUTPUT, PORT and optionally PLAYWRIGHT_MODULE. Keep the two perf runs serial.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { MODE: mode, REVIEW_OUTPUT: out, PORT: port, BASELINE: before } = process.env;
assert.ok(port && out && ['zones', 'cross', 'video', 'hud', 'fallback', 'perf', 'clock'].includes(mode));
fs.mkdirSync(out, { recursive: true });
const runs = fs.mkdtempSync(path.join(os.tmpdir(), 'nh181b-'));
const url = 'http://127.0.0.1:' + port;
const server = `
import { Room } from './app/server/game.js';
const start = Room.prototype.start;
let room;
Room.prototype.start = function () {
	const result = start.call(this);
	room = this;
	this.events.next = Infinity;
	this.spawn = () => {};
	if (process.env.MODE === 'clock') {
		this.nextEliteT = this.nextInvasionT = Infinity;
		this.grantOffer = () => {};
	}
	this.enemies = [];
	const h = [...this.heroes.values()][0];
	h.iframes = 999;
	for (let i = 0; i < 72; i++) {
		const a = i * 2.4, r = 76 + 4 * i;
		const e = this.spawnEnemy('ghoul', [h], 1);
		Object.assign(e, { x: h.x + r * Math.cos(a), y: h.y + r * Math.sin(a), hp: 1e6, maxHp: 1e6, dmg: 0, speed: 0 });
	}
	this.rebuildGrid();
	return result;
};
process.on('message', ({ ids, ready }) => {
	const h = [...room.heroes.values()][0];
	if (ids) {
		for (const id of [...h.relics]) room.removeRelic(h, id);
		for (const id of ids) room.takeRelic(h, id);
		// The fixture equips between casts, without opening a chest or queuing its pickup banner.
		room.fx = room.fx.filter(e => e[0] !== 'relic');
		for (const id of ids) if (id in h.relicReady) h.relicReady[id] = 0;
	}
	if (ready) h.relicReady[ready] = room.time;
	room.sendRelics(h);
	process.send({ ids: [...h.relics], uses: h.relicUses });
});
await import('./app/server/server.js');`;
const child = spawn(process.execPath, ['--input-type=module', '-e', server], {
	env: { ...process.env, VIBE_APP_KEY: '', HORDE_RUNS_DIR: runs }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
});
const exit = once(child, 'exit');
async function ipc(data) {
	const reply = once(child, 'message');
	child.send(data);
	return (await reply)[0];
}
const errors = [];
let browser;
async function run(width, height) {
	const touch = width !== 1280, viewport = { width, height }, tag = width + 'x' + height;
	const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch,
		deviceScaleFactor: touch ? 2 : 1, recordVideo: mode === 'video' ? { dir: out, size: viewport } : undefined });
	const p = await ctx.newPage();
	p.setDefaultTimeout(10000);
	p.on('pageerror', e => errors.push(e.message));
	if (mode === 'fallback') await p.route('**/sprites/icons.png', r => r.abort());
	await p.goto(url);
	await p.waitForFunction(() => window.__nh?.renderer.sprites.ready);
	const loaded = await p.evaluate(() => performance.now());
	await p.locator('#menu-create').click();
	await p.waitForFunction(() => __nh.state.lobby?.code);
	await p.locator('#lobby-start').click();
	await p.waitForFunction(() => __nh.game.view.b?.e?.length >= 72 * 6);
	const button = p.locator('#hud-item');
	const snap = name => p.screenshot({ path: path.join(out, tag + '-' + name + '.png') });
	async function give(id) {
		assert.deepEqual((await ipc({ ids: [id] })).ids, [id]);
		await p.waitForFunction(id => {
			const b = document.querySelector('#hud-item');
			return b.dataset.item === id && !b.hidden && !b.disabled && __nh.game.activeRelic() === id;
		}, id);
	}
	async function use(id) {
		if (touch) await button.tap();
		else await p.keyboard.press('f');
		await p.waitForFunction(id => __nh.game.relicRemaining(id) > 0 && document.querySelector('#hud-item').disabled, id);
	}
	if (mode === 'clock') {
		for (const id of ['anchor', 'smoke', 'horn']) {
			await give(id);
			const start = await p.evaluate(() => __nh.game.latest().tm);
			await use(id);
			const name = await button.evaluate(b => b.ariaLabel.split(',')[0]);
			await p.waitForFunction(name => {
				const b = document.querySelector('#hud-item');
				return !b.disabled && b.ariaLabel.includes('можно применить') &&
					document.querySelector('#toasts').textContent.includes(name + ': можно применить');
			}, name, { timeout: 45000 });
			const elapsed = await p.evaluate(() => __nh.game.latest().tm) - start;
			const cd = await p.evaluate(async id => (await import('/shared/content.js')).RELICS[id].cd, id);
			console.log(tag, id, elapsed, cd, 'ready + toast');
			assert.ok(elapsed >= cd - 0.1 && elapsed < cd + 2);
		}
	} else if (mode === 'video') {
		for (const [id, key] of [['smoke', 'd'], ['horn', 's'], ['smoke', 'a'], ['horn', 'w'], ['smoke', 'd'], ['horn', 'a']]) {
			await give(id);
			await wait(550);
			await use(id);
			await p.keyboard.down(key);
			await wait(950);
			await p.keyboard.up(key);
			await wait(1900);
		}
	} else if (mode === 'zones' || mode === 'cross' || mode === 'perf') {
		await give('smoke');
		await wait(500);
		// Hold a real snapshot to compare the same 72-enemy load at exact phases on both builds.
		const memory = await p.evaluate(() => {
			const { game: g, renderer: r } = __nh;
			g.update = () => {};
			const textures = new Set();
			for (const name of ['item_smoke', 'item_horn']) {
				const s = r.sprites.get(name);
				if (s) { textures.add(s.img); textures.add(s.flip); }
			}
			window.cast = (kind, age, effects, crossing) => {
				g.visual.effects = effects;
				g.rings.length = 0;
				if (g.itemFx) g.itemFx.length = 0;
				const { x, y } = g.local;
				const [angle, distance] = crossing || [0, 55];
				const dx = Math.cos(angle), dy = Math.sin(angle);
				if (kind !== 'horn' && kind !== 'edge') {
					g.effect(['smoke', Math.round(x - distance * dx), Math.round(y - distance * dy), 140, 3]);
				}
				if (kind !== 'smoke') {
					// Keep the horn in phase 2 next to the crossing, without obscuring the hero.
					const offset = kind === 'edge' ? 450 : crossing ? 210 : 0;
					g.effect(['horn', g.me, Math.round(x + offset * dx), Math.round(y + offset * dy), 340, 5]);
					if (crossing) (g.itemFx || g.rings).at(-1).t = 0.165 - age;
				}
				g.updateEffects(age);
			};
			return { sheets: textures.size, bytes: [...textures].reduce((n, t) => n + t.width * t.height * 4, 0), dpr: r.dpr };
		});
		console.log(tag, { loaded, ...memory });
		assert.equal(memory.sheets, before ? 0 : 2);
		for (const fx of ['full', 'lite']) {
			if (mode === 'cross') {
				// Weakest 31-degree arcs of the initial strip, clockwise from the right.
				for (const [phase, degrees] of [196, 104, 207, 25].entries()) {
					for (const kind of ['smoke', 'both']) {
						for (const distance of [110, 140, 170]) {
							await p.evaluate(args => window.cast(...args),
								[kind, (phase + 0.5) / 12, fx, [degrees * Math.PI / 180, distance]]);
							await p.evaluate(() => new Promise(requestAnimationFrame));
							await snap([fx, kind, phase, distance].join('-'));
						}
					}
				}
			} else if (mode === 'perf') {
				const data = await p.evaluate(async fx => {
					const frames = [];
					for (let i = 0; i <= 180; i++) {
						const now = await new Promise(requestAnimationFrame);
						if (i >= 30) frames.push(now);
						window.cast('both', (i % 20) / 60, fx);
					}
					const times = frames.slice(1).map((v, i) => v - frames[i]).sort((a, b) => a - b);
					return { fps: 150000 / (frames.at(-1) - frames[0]), p95: times[142], dpr: __nh.renderer.dpr };
				}, fx);
				const cdp = await ctx.newCDPSession(p);
				await cdp.send('HeapProfiler.collectGarbage');
				console.log(tag, fx, JSON.stringify({ ...data, heap: (await cdp.send('Runtime.getHeapUsage')).usedSize }));
				await cdp.detach();
			} else {
				for (const [kind, ms] of [['smoke', 205], ['horn', 55], ['horn', 165], ['horn', 275], ['both', 165], ['edge', 275]]) {
					if (kind === 'edge' && !touch) continue;
					await give(kind === 'smoke' ? 'smoke' : 'horn');
					await p.evaluate(args => window.cast(...args), [kind, ms / 1000, fx]);
					await p.evaluate(() => new Promise(requestAnimationFrame));
					await snap([fx, kind, ms].join('-'));
				}
			}
		}
	} else {
		await hud({ p, button, give, use, tag, touch, snap });
	}
	const video = p.video();
	await ctx.close();
	if (video) fs.renameSync(await video.path(), path.join(out, 'play.webm'));
	assert.deepEqual(errors, []);
}
try {
	for (let i = 0; i < 100; i++) {
		if (await fetch(url + '/health').then(r => r.ok, () => false)) break;
		await wait(50);
	}
	browser = await chromium.launch({ args: ['--mute-audio', '--disable-features=LocalNetworkAccessChecks'] });
	await run(1280, 800);
	if (mode !== 'video') await run(390, 844);
	if (['hud', 'fallback'].includes(mode)) {
		await run(320, 568);
		await run(568, 320);
	}
} finally {
	await browser?.close();
	child.kill();
	await exit;
	fs.rmSync(runs, { recursive: true, force: true });
}

async function hud({ p, button, give, use, tag, touch, snap }) {
	const compact = tag === '320x568' || tag === '568x320';
	const failed = mode === 'fallback';
	const check = async (id, cooling) => {
		const state = await button.evaluate(async (b, id) => {
			const { RELICS } = await import('/shared/content.js');
			const { itemButtonState } = await import('/js/item-button.js');
			// Read after the HUD frame, never between receipt of a snapshot and that frame.
			await new Promise(requestAnimationFrame);
			const def = RELICS[id], left = Math.ceil(__nh.game.relicRemaining(id));
			const a = b.getBoundingClientRect(), d = document.querySelector('#hud-dash').getBoundingClientRect();
			const belt = document.querySelector('#hud-relics .px-atlas');
			const pic = b.querySelector('.px-atlas');
			return {
				aria: b.ariaLabel, expected: itemButtonState(def.name, left, {}, matchMedia('(hover: none)').matches).aria,
				title: b.title === def.desc, disabled: b.disabled, left, label: b.textContent, symbol: def.icon, name: def.name,
				ready: document.documentElement.classList.contains('icons-ready'), count: b.querySelectorAll('.px-atlas').length,
				same: pic?.style.backgroundPosition === belt?.style.backgroundPosition && !!belt?.style.backgroundPosition,
				size: pic?.offsetWidth, font: pic && getComputedStyle(pic).fontSize, width: a.width,
				fits: b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight && a.left >= 0 && a.right <= innerWidth &&
					a.bottom <= innerHeight && (a.right <= d.left || a.bottom <= d.top),
			};
		}, id);
		console.log(tag, id, state.label, state.aria, state.width, state.fits);
		assert.equal(state.aria, state.expected);
		assert.equal(state.title, true);
		assert.equal(state.disabled, cooling);
		assert.equal(state.ready, !failed);
		assert.equal(state.count, before ? 0 : 1);
		if (!before) {
			assert.ok(state.same);
			if (!failed) assert.equal(state.size, 16);
			assert.equal(state.font === '0px', !failed);
		}
		assert.equal(state.label.split(state.symbol).length, 2);
		assert.equal(state.label.includes(state.name), !compact);
		assert.equal(state.label.includes('· F'), !touch && !cooling);
		if (cooling) assert.ok(state.left > 0 && state.label.endsWith(String(state.left)));
		if (compact) assert.equal(state.width, 48);
		assert.ok(state.fits);
	};
	for (const id of ['lantern', 'salt', 'camp', 'beacon', 'anchor', 'smoke', 'horn']) {
		await give(id);
		await check(id, false);
		if (id === 'camp' || id === 'smoke') await snap(id);
		if (!touch) {
			await button.focus();
			assert.ok(await button.evaluate(b => b === document.activeElement));
		}
		await use(id);
		await check(id, true);
		if (id === 'horn') await snap('cooldown');
		if (['anchor', 'smoke', 'horn'].includes(id)) {
			// Shorten only the server wait, preserving the real rel message and the readiness transition.
			const state = await ipc({ ready: id });
			assert.equal(state.uses[id], 1);
			await p.waitForFunction(() => !document.querySelector('#hud-item').disabled);
			await check(id, false);
		}
	}
	await ipc({ ids: ['tuning', 'cloak'] });
	await button.waitFor({ state: 'hidden' });
}
