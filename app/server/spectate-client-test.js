import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { Room } from './game.js';

// Issue #39: a downed hero watches living allies with the real Room snapshots, client Game and HUD.
class FakeNode {
	constructor() { this.children = []; this.style = {}; this.hidden = false; this.textContent = ''; this.className = ''; }
	appendChild(c) { this.children.push(c); return c; }
	append(...c) { this.children.push(...c); }
	setAttribute() {}
	removeAttribute() {}
	addEventListener() {}
	contains() { return false; }
	querySelectorAll() { return []; }
	querySelector() { return null; }
	get classList() { return { add() {}, remove() {}, toggle() {}, contains: () => false }; }
}
const nodes = new Map();
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
Object.defineProperty(globalThis, 'document', { configurable: true, value: {
	getElementById: id => { if (!nodes.has(id)) nodes.set(id, new FakeNode()); return nodes.get(id); },
	createElement: () => new FakeNode(),
	createElementNS: () => new FakeNode(),
	createTextNode: text => Object.assign(new FakeNode(), { textContent: text }),
} });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spectate-client-'));
let Game, UI, P;
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter(name => name.endsWith('.js'))) {
		const source = fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href));
		fs.writeFileSync(path.join(tmp, name), source);
	}
	({ Game, P } = await import(pathToFileURL(path.join(tmp, 'game.js'))));
	({ UI } = await import(pathToFileURL(path.join(tmp, 'ui.js'))));
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

const SPOTS = [[0, 0], [500, 0], [-300, 200], [0, -400]];
function fixture(count) {
	let now = 0;
	const old = globalThis.performance, snaps = [], sent = [];
	globalThis.performance = { now: () => now * 1000 };
	const room = new Room('WATCH', (pid, msg) => { if (pid === 1 && msg?.t === 's') snaps.push(msg); });
	for (let pid = 1; pid <= count; pid++) room.addPlayer(pid, 'Hero' + pid, 'knight');
	room.start(); room.spawn = () => {}; room.enemies = [];
	for (const h of room.heroes.values()) [h.x, h.y] = SPOTS[h.pid - 1];
	const game = new Game({ send: msg => sent.push(msg) }); game.me = 1;
	game.begin(room.startMsg());
	game.running = true;
	const push = () => {
		room.time += 0.1; now += 0.1;
		room.snapshot();
		game.onSnapshot(snaps.at(-1));
		game.view.a = game.view.b = game.latest(); game.view.et = 1;
	};
	push();
	return { room, game, sent, push, hero: pid => room.heroes.get(pid), restore: () => { globalThis.performance = old; } };
}
const anchor = game => { const a = game.cameraAnchor({ x: 0, y: 0 }); return [a.x, a.y]; };

test('alive hero has no spectate control; downed hero picks the only living ally and the camera follows it', () => {
	const f = fixture(2);
	try {
		assert.equal(f.game.canSpectate(), false);
		assert.equal(f.game.spectateStep(1), false);
		assert.deepEqual(anchor(f.game), [f.game.local.x, f.game.local.y]);
		f.room.downHero(f.hero(1), 'offline'); f.push();
		assert.equal(f.game.canSpectate(), true);
		assert.deepEqual(f.game.spectateTargets, [2]);
		assert.equal(f.game.spectate, null, 'falling does not move the camera by itself');
		assert.equal(f.game.spectateStep(1), true);
		assert.equal(f.game.spectate, 2);
		assert.deepEqual(anchor(f.game), [500, 0]);
		f.hero(2).x = 650; f.push();
		assert.deepEqual(anchor(f.game), [650, 0], 'camera keeps following the watched ally');
		assert.deepEqual([f.game.local.x, f.game.local.y], [0, 0], 'own hero stays where it fell');
	} finally { f.restore(); }
});

test('three heroes cycle forward and backward over living allies by pid', () => {
	const f = fixture(3);
	try {
		f.room.downHero(f.hero(1), 'offline'); f.push();
		assert.deepEqual(f.game.spectateTargets, [2, 3]);
		f.game.spectateStep(-1); assert.equal(f.game.spectate, 3, 'first step back picks the last ally');
		f.game.spectate = null;
		const seen = [];
		for (let i = 0; i < 3; i++) { f.game.spectateStep(1); seen.push(f.game.spectate); }
		assert.deepEqual(seen, [2, 3, 2]);
		f.game.spectateStep(-1); assert.equal(f.game.spectate, 3);
	} finally { f.restore(); }
});

test('watched ally falls or leaves: camera passes to the next living ally, none left hides control', () => {
	const f = fixture(4);
	try {
		f.room.downHero(f.hero(1), 'offline'); f.push();
		f.game.spectateStep(1); f.game.spectateStep(1); assert.equal(f.game.spectate, 3);
		f.room.downHero(f.hero(3), 'offline'); f.push();
		assert.equal(f.game.spectate, 4, 'next living ally after the fallen one');
		assert.deepEqual(f.game.spectateTargets, [2, 4]);
		f.room.removePlayer(4); f.push();
		assert.equal(f.game.latest().pMap.has(4), false);
		assert.equal(f.game.spectate, 2, 'wraps to the first living ally after the one who left');
		assert.deepEqual(anchor(f.game), [500, 0]);
		f.room.downHero(f.hero(2), 'offline'); f.push();
		assert.equal(f.game.spectate, null);
		assert.equal(f.game.canSpectate(), false);
		assert.equal(f.game.spectateStep(1), false);
		assert.deepEqual(anchor(f.game), [f.game.local.x, f.game.local.y]);
	} finally { f.restore(); }
});

test('getting up returns the camera to the own hero; a solo hero never spectates', () => {
	const f = fixture(2);
	try {
		f.room.downHero(f.hero(1), 'offline'); f.push(); f.game.spectateStep(1);
		assert.equal(f.game.spectate, 2);
		const h = f.hero(1); h.st = 0; h.hp = h.maxHp; f.push();
		assert.equal(f.game.spectate, null);
		assert.equal(f.game.canSpectate(), false);
		assert.deepEqual(anchor(f.game), [f.game.local.x, f.game.local.y]);
	} finally { f.restore(); }
	const solo = fixture(1);
	try {
		solo.room.downHero(solo.hero(1), 'offline'); solo.push();
		assert.deepEqual(solo.game.spectateTargets, []);
		assert.equal(solo.game.canSpectate(), false);
		assert.equal(solo.game.spectateStep(1), false);
	} finally { solo.restore(); }
});

test('watching moves no hero and sends nothing: input still cannot steer, dash or send positions', () => {
	const f = fixture(2);
	try {
		f.room.downHero(f.hero(1), 'offline'); f.push(); f.game.spectateStep(1);
		const before = [f.game.local.x, f.game.local.y], input = { vector: () => ({ x: 1, y: 0 }) };
		f.sent.length = 0;
		for (let i = 0; i < 120; i++) f.game.update(1 / 60, input);
		assert.deepEqual(f.sent.filter(m => m.t === 'pos' || m.t === 'dash'), []);
		assert.deepEqual([f.game.local.x, f.game.local.y], before);
		assert.equal(f.game.isAlive(), false);
		assert.equal(f.game.requestDash(input), false);
		assert.equal(f.game.spectate, 2);
		assert.deepEqual([f.hero(2).x, f.hero(2).y], [500, 0], 'ally hero is untouched');
	} finally { f.restore(); }
});

test('HUD shows the spectate control only while downed with a living ally', () => {
	const f = fixture(2);
	try {
		const written = new Map(), ui = Object.create(UI.prototype);
		ui.cache = { passives: '{}', embers: '{}', allies: '' };
		ui.set = (id, prop, value) => written.set(`${id}.${prop}`, value);
		ui.updateHud(f.game);
		assert.equal(written.get('hud-spectate.hidden'), true, 'alive hero: no spectate control');
		f.room.downHero(f.hero(1), 'offline'); f.push(); ui.updateHud(f.game);
		assert.equal(written.get('hud-down.hidden'), false);
		assert.equal(written.get('hud-spectate.hidden'), false);
		assert.equal(written.get('spectate-name.text'), 'Смотреть за союзником');
		f.game.spectateStep(1); ui.updateHud(f.game);
		assert.equal(written.get('spectate-name.text'), 'Смотрим: Hero2');
		f.room.downHero(f.hero(2), 'offline'); f.push(); ui.updateHud(f.game);
		assert.equal(written.get('hud-spectate.hidden'), true, 'no living allies');
		const h = f.hero(1); h.st = 0; h.hp = h.maxHp; f.push(); ui.updateHud(f.game);
		assert.equal(written.get('hud-down.hidden'), true);
		assert.equal(written.get('hud-spectate.hidden'), true);
		assert.equal(P.st, 8);
	} finally { f.restore(); }
});

process.on('exit', () => { if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument); else delete globalThis.document; });
