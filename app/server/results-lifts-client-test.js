// #734: the squad's lifts never exceed its downs, however many helpers lifted together; each helper keeps the credit.
// A real room and card, the production results.js with an adapted DOM. node server/results-lifts-client-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { Room } from './game.js';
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
		assert.match(page, /помог поднять/);
	});
}

const player = (pid, o) => ({ pid, name: 'P' + pid, hero: 'witch', heroName: 'Ведьма', level: 1, kills: 0, dmg: 0, lord: 0, weapons: [], dpm: [], hpm: [], state: 'alive', downs: 0, lifted: 0, revives: 0, ...o });
const saved = (players, group) => ({ id: 'OLD', mode: 'night', players, group, win: true, grade: 1, time: 900, kills: 0, awards: [] });

test('a saved card of an earlier version opens with the honest total', () => {
	const { tile, copied, image } = shown(saved([player(1, { downs: 8, lifted: 8 }), player(2, { revives: 9 }), player(3, { revives: 9 })], { downs: 8, lifted: 8, revives: 18 }));
	assert.deepEqual({ tile, copied, image }, { tile: 8, copied: 8, image: 8 });
});

test('a lift after a dropped connection, which is not a fall, does not push the total over the falls', () => {
	const { tile, copied, image } = shown(saved([player(1, { downs: 1, lifted: 3, drops: 2 }), player(2, { downs: 1, revives: 3 })], { downs: 2, lifted: 3, revives: 3 }));
	assert.deepEqual({ tile, copied, image }, { tile: 1, copied: 1, image: 1 });
});
