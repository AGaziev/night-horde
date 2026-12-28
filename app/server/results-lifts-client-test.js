// #734: the squad's lifts never exceed its downs, however many helpers lifted together; each helper keeps the credit.
// A real room and card, the production results.js with an adapted DOM. node server/results-lifts-client-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { Room } from './game.js';
import { RunStore } from './runlog.js';
import { TICK_HZ, REVIVE_SECONDS } from '../public/shared/content.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'results-lifts-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
const dir = new URL('../public/js/', import.meta.url);
for (const name of fs.readdirSync(dir).filter((name) => name.endsWith('.js'))) {
	fs.writeFileSync(path.join(tmp, name), fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
		(_, file) => JSON.stringify(new URL('../public/shared/' + file, import.meta.url).href)));
}
let drawn = [];
const pen = new Proxy({}, {
	get: (o, k) => k in o ? o[k] : k === 'fillText' ? (s) => drawn.push(String(s)) : k === 'measureText' ? () => ({ width: 10 })
		: () => ({ addColorStop() {} }),
	set: (o, k, v) => { o[k] = v; return true; },
});
class Node {
	constructor() { this.children = []; this.style = { setProperty() {} }; this.dataset = {}; this.classList = { add() {}, toggle() {} }; }
	set textContent(value) { this.text = value; this.children = []; }
	get textContent() { return (this.text ?? '') + this.children.map((n) => n.textContent).join(' '); }
	appendChild(child) { this.children.push(child); return child; }
	append(...children) { this.children.push(...children); }
	replaceChildren(...children) { this.text = ''; this.children = children; }
	setAttribute() {}
	addEventListener() {}
	getContext() { return pen; }
}
globalThis.document = { getElementById: () => new Node(), createElement: () => new Node(), createTextNode: (text) => Object.assign(new Node(), { text }) };
globalThis.ResizeObserver = class { observe() {} disconnect() {} };
globalThis.window = { devicePixelRatio: 1, addEventListener() {} };
const { renderResults, resultsText, resultsCanvas } = await import(pathToFileURL(path.join(tmp, 'results.js')));

function shown(card) {
	const root = new Node();
	renderResults(root, card, 1);
	drawn = [];
	resultsCanvas(card, () => '#fff');
	const page = root.textContent, text = resultsText(card);
	const image = Number(drawn[drawn.indexOf('подъёмов') - 1]);
	const tile = Number(page.match(/(\d+) (?:раз|раза) подняли упавших/)?.[1]);
	const copied = Number(text.match(/упавших подняли (\d+) раза?/)?.[1]);
	return { page, text, tile, copied, image };
}

function fight(helpers, falls) {
	const r = new Room('LIFT', () => {});
	r.setMode('night');
	for (let i = 0; i <= helpers; i++) r.addPlayer(i + 1, 'P' + (i + 1), 'knight');
	r.start();
	const [fallen, ...others] = r.heroes.values();
	for (let k = 0; k < falls; k++) {
		fallen.iframes = 0;
		r.hurtPlayer(fallen, 1e6, 'skel');
		others.forEach((o, i) => { o.x = fallen.x + 10 + i * 5; o.y = fallen.y; });
		for (let i = 0; i < (REVIVE_SECONDS + .5) * TICK_HZ && fallen.st; i++) { r.time += 1 / TICK_HZ; r.updateRevive(1 / TICK_HZ); }
		assert.equal(fallen.st, 0);
	}
	r.finish(true);
	return r.overMsg.card;
}

for (const helpers of [1, 2, 3]) {
	test(`${helpers} helper(s), two falls: the squad shows two lifts, every helper keeps two`, () => {
		const card = fight(helpers, 2), { tile, copied, image, text, page } = shown(card);
		assert.equal(card.group.downs, 2);
		assert.deepEqual({ tile, copied, image }, { tile: 2, copied: 2, image: 2 });
		assert.deepEqual(card.players.slice(1).map((p) => p.revives), Array(helpers).fill(2), 'personal credit');
		assert.equal(text.match(/помог поднять 2/g).length, helpers);
		const rescuer = card.awards.find(a => a.id === 'rescuer');
		assert.equal(rescuer?.pid, helpers === 1 ? card.players[1].pid : undefined);
		assert.match(page, /помог поднять/);
	});
}

const player = (pid, o) => ({ pid, name: 'P' + pid, hero: 'witch', heroName: 'Ведьма', level: 1, kills: 0, dmg: 0, lord: 0, weapons: [], dpm: [], hpm: [], state: 'alive', downs: 0, lifted: 0, revives: 0, ...o });
const saved = (players, group) => ({ id: 'OLD', mode: 'night', players, group, win: true, grade: 1, time: 900, kills: 0, awards: [] });

test('a saved card of an earlier version opens with the honest total', () => {
	const { tile, copied, image } = shown(saved([player(1, { downs: 8, lifted: 8 }), player(2, { revives: 9 }), player(3, { revives: 9 })], { downs: 8, lifted: 8, revives: 18 }));
	assert.deepEqual({ tile, copied, image }, { tile: 8, copied: 8, image: 8 });
});

test('старая карточка без журнала ограничивает общее число известными падениями', () => {
	const { tile, copied, image } = shown(saved([player(1, { downs: 1, lifted: 3, drops: 2 }), player(2, { downs: 1, revives: 3 })], { downs: 2, lifted: 3, revives: 3 }));
	assert.deepEqual({ tile, copied, image }, { tile: 1, copied: 1, image: 1 });
});

test('после обрыва связь восстановилась: один подъём в отряде, один у героя и одна помощь', () => {
	const r = new Room('LIFT', () => {});
	r.addPlayer(1, 'P1', 'knight');
	r.addPlayer(2, 'P2', 'witch');
	r.start();
	const [fallen, helper] = r.heroes.values();
	r.setOffline(fallen.pid, true);
	r.setOffline(fallen.pid, false);
	helper.x = fallen.x;
	helper.y = fallen.y;
	for (let i = 0; i < (REVIVE_SECONDS + .5) * TICK_HZ && fallen.st; i++) {
		r.time += 1 / TICK_HZ;
		r.updateRevive(1 / TICK_HZ);
	}
	assert.equal(fallen.st, 0);
	r.finish(true);
	const card = r.overMsg.card;
	const { tile, copied, image, page, text } = shown(card);
	assert.deepEqual({ tile, copied, image }, { tile: 1, copied: 1, image: 1 });
	assert.equal(card.group.downs, 1);
	assert.match(page, /1 раз падал 1 раз подняли/);
	assert.match(text, /падал 0, поднимали 0, помог поднять 1/);
	const rescuer = card.awards.find(a => a.id === 'rescuer');
	assert.equal(rescuer.pid, helper.pid);
	assert.equal(rescuer.text, 'помог поднять союзника 1 раз');
});

test('обрыв у лежащего, рассветный луч и повторный обрыв у стоящего', () => {
	const r = new Room('RAYS', () => {});
	r.addPlayer(1, 'P1', 'knight');
	r.addPlayer(2, 'P2', 'witch');
	r.start();
	const fallen = r.heroes.get(1);
	r.hurtPlayer(fallen, 1e6, 'skel');
	assert.equal(fallen.st, 1);
	for (let i = 0; i < 2; i++) {
		r.setOffline(1, true);
		r.setOffline(1, false);
		assert.equal(r.dawnRevive(), 1);
	}
	r.finish(true);
	const card = r.overMsg.card;
	assert.equal(card.players[0].drops, 2);
	assert.deepEqual(card.group, { downs: 2, lifted: 2, revives: 0 });
	assert.deepEqual(card.players.map(p => p.revives), [0, 0]);
	assert.ok(!card.awards.some(a => a.id === 'rescuer' || a.id === 'phoenix'));
	const { tile, copied, image } = shown(card);
	assert.deepEqual({ tile, copied, image }, { tile: 2, copied: 2, image: 2 });
});

test('история восстанавливает падения по журналу и сохраняет получателя награды', () => {
	const players = [player(7, { downs: 1, downsAt: [3], drops: 3, lifted: 2 }), player(3, { revives: 2 })];
	const card = saved(players, { downs: 1, lifted: 2, revives: 2 });
	card.id = 'OLD740';
	card.awards = [{ id: 'rescuer', pid: 3, title: 'Спасатель', text: 'поднял союзников 2 раза' }];
	const original = structuredClone(card);
	const store = new RunStore();
	store.add({ id: card.id, at: '2026-12-01', team: [
		{ pid: 3, downs: [] }, { pid: 7, downs: [[3, 'skel'], [9, 'offline']] }
	] }, [], card);
	const restored = store.getCard(card.id);
	assert.deepEqual(restored.group, { downs: 2, lifted: 2, revives: 2 });
	assert.deepEqual(restored.players[0].downsAt, [3, 9]);
	assert.deepEqual(restored.awards, [{ ...card.awards[0], text: 'помог поднять союзника 2 раза' }]);
	assert.equal(shown(restored).tile, 2);
	assert.deepEqual(card, original);
});
