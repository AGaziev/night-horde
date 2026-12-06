import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Room } from './game.js';
import { FINALE } from '../public/shared/content.js';

// #292 with #290: one updateHud writes the Lord's name, his phase (a part of its own, #301) and my «Рассветная метка»
// line under his bar. A real Room brings the finale to phase 2 and gives the hero a mark; its snapshot goes through the
// real Game into the real UI.updateHud. All three come out together, in step with the phase and the mark; a narrow bar
// shortens the mark's name and never the phase; the phase changes and the mark runs out without touching each other.
// The browser check is pm/finale-dawn-browser.mjs (568×320 and 390×844 among its views).
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
// Any other element: takes every write, answers reads with harmless values.
const any = () => new Proxy({ style: {}, dataset: {}, children: [], classList: { add() {}, remove() {}, toggle() {}, contains: () => false } }, {
	get: (t, k) => (k in t ? t[k] : k === 'getBoundingClientRect' ? () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 })
		: k === 'getClientRects' || k === 'querySelectorAll' ? () => [] : k === 'contains' || k === 'closest' || k === 'querySelector' ? () => null
			: /^(scroll|client|offset)(Width|Height|Top|Left)$/.test(k) ? 0 : typeof k === 'string' && /^[a-z]/.test(k) ? () => any() : undefined),
	set: (t, k, v) => { t[k] = v; return true; },
});
// The mark's line as wide as the bar lets it be: `room` px, its text measured at 6.5 px a character.
let room = 1000;
const line = { text: '', hidden: false, style: {}, get scrollWidth() { return Math.round(this.text.length * 6.5); }, get clientWidth() { return room; } };
const els = new Map();
Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: (id) => (id === 'hud-boss-dawn' ? line : els.get(id) ?? els.set(id, any()).get(id)), createElement: () => any(), createTextNode: () => any(), querySelector: () => null, querySelectorAll: () => [], documentElement: any(), body: any(), activeElement: null } });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hud-boss-dawn-'));
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
		fs.writeFileSync(path.join(tmp, name), fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, f) => JSON.stringify(new URL('../public/shared/' + f, import.meta.url).href)));
	}
	const { Game } = await import(pathToFileURL(path.join(tmp, 'game.js')));
	const { UI } = await import(pathToFileURL(path.join(tmp, 'ui.js')));

	// The finale on the real server: the Lord out, phase 2, the hero with two stacks.
	const r = new Room('DAWN', () => {});
	r.addPlayer(1, 'Анна', 'knight');
	r.start();
	r.time = r.finPlan.pre - 1; r.bossIdx = r.bossAt.length - 1; r.events.next = Infinity;
	r.hurtPlayer = () => {};
	r.grantOffer = () => {}; // a level-up offer stops the solo clock, and the Lord would never come out
	for (let i = 0; i < 60 * 20 && !(r.fin?.lord && r.time >= r.fin.lord.immuneT); i++) r.tick(1 / 20);
	const L = r.fin.lord, h = r.heroes.get(1);
	assert.ok(L, 'the Lord is out');
	r.lordPhase(L, 2);
	r.dawnMark(h); r.dawnMark(h);

	const g = new Game({ send() {} }); g.me = 1;
	g.begin({ players: [{ pid: 1, hero: 'knight', name: 'Анна', x: 0, y: 0 }] });
	const written = new Map(), ui = Object.create(UI.prototype);
	ui.cache = { passives: '{}', embers: '{}', allies: '' };
	ui.set = (id, prop, value) => { written.set(`${id}.${prop}`, value); if (id === 'hud-boss-dawn' && prop === 'text') line.text = value; };
	for (const k of ['placeSound', 'placeBoss', 'placeToasts', 'placeOffer', 'placeRail']) ui[k] = () => {};
	const hud = (snap) => { g.onSnapshot({ ...snap, tm: r.time }); ui.updateHud(g); r.time += 0.05; return (k) => written.get(k); }; // each snapshot a little later, as they come

	let w = hud(r.snapshot());
	assert.equal(w('hud-boss.hidden'), false, 'the Lord\'s bar is up');
	assert.equal(w('hud-boss-title.text'), 'Владыка ночи', 'his name');
	assert.ok(w('hud-boss-phase.text') === ' · фаза 2' && w('hud-boss-phase.hidden') === false, 'his phase, a part of its own');
	assert.ok(w('hud-boss-dawn.hidden') === false && /^☀ Рассветная метка ×2 · \+16% · [56] с$/.test(w('hud-boss-dawn.text')), `my mark: ${w('hud-boss-dawn.text')}`);
	assert.ok(/\bph2\b/.test(w('hud-boss.class')) && /\bdawn\b/.test(w('hud-boss.class')), `one class line for both: ${w('hud-boss.class')}`);

	// A narrow bar (390×844 beside the slot column, 568×320 between the column and the allies): the mark's name gives way,
	// the numbers and the Lord's phase stay as they are.
	room = 200;
	r.dawnMark(h);
	w = hud(r.snapshot());
	assert.match(w('hud-boss-dawn.text'), /^☀ Рассв\. метка ×3 · \+24% · [56] с$/, 'the mark shortened on a narrow bar');
	assert.ok(line.scrollWidth <= room, 'and it fits');
	assert.equal(w('hud-boss-phase.text'), ' · фаза 2', 'the phase untouched');
	room = 120;
	w = hud(r.snapshot());
	assert.match(w('hud-boss-dawn.text'), /^☀ ×3 · \+24% · [56] с$/, 'narrower still: the numbers only');

	// The phase changes under the mark: the phase follows, the mark's line stays.
	r.lordPhase(L, 3);
	w = hud(r.snapshot());
	assert.ok(w('hud-boss-phase.text') === ' · фаза 3' && /\brage\b/.test(w('hud-boss.class')) && /\bdawn\b/.test(w('hud-boss.class')), 'phase 3 with the mark on');
	assert.match(w('hud-boss-dawn.text'), /×3 · \+24%/, 'the mark kept');

	// The mark runs out: its line goes, the phase stays; a new mark starts from the full name again.
	room = 1000;
	h.dawnT = r.time - 0.01;
	w = hud(r.snapshot());
	assert.ok(w('hud-boss-dawn.hidden') === true && !/\bdawn\b/.test(w('hud-boss.class')), 'the line gone with the mark');
	assert.equal(w('hud-boss-phase.text'), ' · фаза 3', 'the phase stays');
	r.dawnMark(h);
	w = hud(r.snapshot());
	assert.match(w('hud-boss-dawn.text'), /^☀ Рассветная метка ×1 · \+8% · [56] с$/, 'a new mark, full name on a wide bar');
	assert.equal(FINALE.dawnMark.max, 3);
	console.log('HUD boss line with the dawn mark: name, phase and the mark together through phases, narrow bars and expiry: OK');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument); else delete globalThis.document; }
