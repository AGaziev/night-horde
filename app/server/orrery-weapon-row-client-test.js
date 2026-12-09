// #334: with «Планетарий» the HUD weapon row is not rebuilt on every snapshot (its spark mask is renderer state, not
// row content), and the duo flash class leaves the row once its animation is over. Real Room snapshots -> production UI.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { Room } from './game.js';
import { ENEMIES } from '../public/shared/content.js';

const uiSource = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
const gameSource = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const gameUrl = 'data:text/javascript;base64,' + Buffer.from(gameSource).toString('base64');
const uiModule = uiSource
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href)
	.replace("import { drawHeroPreview } from './render.js';", '')
	.replace("import { sprites } from './sprites.js';", '')
	.replace("import { renderResults } from './results.js';", '')
	.replace("'./game.js'", JSON.stringify(gameUrl));
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

async function harness() {
	const classes = new Set(), box = { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) }, offsetWidth: 0 };
	const saved = { document: globalThis.document, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout };
	let clock = 0, timers = [];
	globalThis.document = { getElementById: (id) => (id === 'hud-weapons' ? box : null), createElement: () => ({}), querySelectorAll: () => [] };
	globalThis.setTimeout = (fn, ms) => { const t = { fn, at: clock + ms }; timers.push(t); return t; };
	globalThis.clearTimeout = (t) => { timers = timers.filter((x) => x !== t); };
	const mod = await import('data:text/javascript;base64,' + Buffer.from(uiModule).toString('base64'));
	const advance = (ms) => { clock += ms; for (const t of timers.filter((x) => x.at <= clock)) { timers = timers.filter((x) => x !== t); t.fn(); } };
	const restore = () => Object.assign(globalThis, saved);
	return { mod, box, advance, restore, pending: () => timers.length };
}

function orreryRoom() {
	const r = new Room('ORRERY-334', () => {});
	r.addPlayer(1, 'One', 'knight'); r.start();
	const h = r.heroes.get(1);
	h.weapons = new Map([['orrery', { lvl: 3, t: 0.3 }], ['knives', { lvl: 5, t: 0.3 }], ['frost', { lvl: 5, t: 0.3 }]]);
	r.recalcMods(h); r.updateCombos(h);
	return { r, h };
}

test('the row key ignores the «Планетарий» spark mask that changes with every shot', async () => {
	const { mod, restore } = await harness();
	try {
		const { r, h } = orreryRoom();
		const masks = new Set(), keys = new Set();
		const type = Object.keys(ENEMIES).find((id) => !ENEMIES[id].boss);
		for (let i = 0; i < 300; i++) {
			if (i % 15 === 0) for (let j = 0; j < 3; j++) r.spawnEnemy(type, r.enemies.length, 20, [h.x + 70 + 20 * j, h.y + 30 * j]);
			h.hp = h.maxHp;
			r.step(1 / 30);
			const row = r.snapshot().p.find((p) => p[0] === 1)[12];
			const orr = row.find(([id]) => id === 'orrery');
			masks.add(orr[3]);
			keys.add(mod.weaponRowKey(row, false));
		}
		assert.ok(masks.size > 2, `the spark mask changes in the fight (${masks.size} masks)`);
		assert.equal(keys.size, 1, 'one row key for the whole fight: the row is not rebuilt');
		const [key] = keys;
		h.weapons.get('orrery').lvl = 4;
		const after = r.snapshot().p.find((p) => p[0] === 1)[12];
		assert.notEqual(mod.weaponRowKey(after, false), key, 'a level change still rebuilds the row');
		assert.notEqual(mod.weaponRowKey(after, true), mod.weaponRowKey(after, false), 'and the freed slot hint');
	} finally { restore(); }
});

test('the row key still follows the set, levels, overclock, forge and duo parts', async () => {
	const { mod, restore } = await harness();
	try {
		const k = (w) => mod.weaponRowKey(w, false);
		const base = [['orrery', 3, 0, 0x1f, 0, [['bolt', 5], ['orbit', 3]]], ['knives', 5], ['frost', 5, 0, 1]];
		assert.equal(k(base), k([['orrery', 3, 0, 0x3, 0, [['bolt', 5], ['orbit', 3]]], ['knives', 5], ['frost', 5, 0, 1]]), 'mask only: same key');
		for (const [what, w] of [
			['set', [base[0], ['whip', 5], base[2]]],
			['level', [base[0], ['knives', 6], base[2]]],
			['duo level', [['orrery', 4, 0, 0x1f, 0, base[0][5]], base[1], base[2]]],
			['duo parts', [['orrery', 3, 0, 0x1f, 0, [['bolt', 6], ['orbit', 3]]], base[1], base[2]]],
			['amount', [['orrery', 3, 1, 0x1f, 0, base[0][5]], base[1], base[2]]],
			['overclock', [base[0], base[1], ['frost', 5, 0, 2]]],
			['forge', [base[0], base[1], ['frost', 5, 0, 1, 'whip']]],
		]) assert.notEqual(k(w), k(base), `${what} changes the key`);
		assert.match(uiSource, /const wKey = weaponRowKey\(w, freed\);/, 'updateHud keys the row with weaponRowKey');
	} finally { restore(); }
});

test('the duo flash leaves the weapon row after its animation; a second flash restarts the timer', async () => {
	const { mod, box, advance, restore, pending } = await harness();
	try {
		const anim = css.match(/\.duo-flash \.hud-icon \{ animation: duo-flash ([\d.]+)s/);
		assert.ok(anim, 'the duo-flash animation rule');
		assert.ok(+anim[1] * 1000 <= mod.WEAPON_FLASH_MS, 'the class stays for the whole animation');
		assert.ok(mod.WEAPON_FLASH_MS < 1500, 'and is gone 1.5 s after the flash');
		const ui = Object.create(mod.UI.prototype);
		ui.flashWeapons();
		assert.ok(box.classList.contains('duo-flash'));
		advance(mod.WEAPON_FLASH_MS - 100);
		ui.flashWeapons();
		assert.equal(pending(), 1, 'one removal timer');
		advance(200);
		assert.ok(box.classList.contains('duo-flash'), 'the second flash runs its full time');
		advance(mod.WEAPON_FLASH_MS);
		assert.ok(!box.classList.contains('duo-flash'), 'gone after the animation: rebuilt icons do not start at ×1.5');
	} finally { restore(); }
});
