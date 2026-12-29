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
	appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
	append(...c) { this.children.push(...c); }
	setAttribute() {}
	removeAttribute() {}
	addEventListener() {}
	contains(node) { return node === this || this.children.some(child => child.contains(node)); }
	closest(selector) {
		if (selector === '[hidden]') return this.hidden ? this : this.parentNode?.closest(selector);
		return null;
	}
	getClientRects() { return this.closest('[hidden]') ? [] : [{}]; }
	focus() { if (this.getClientRects().length) document.activeElement = this; }
	blur() { if (document.activeElement === this) document.activeElement = document.body; }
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
function fixture(count, options) {
	let now = 0;
	const old = globalThis.performance, snaps = [], sent = [];
	globalThis.performance = { now: () => now * 1000 };
	const room = new Room('WATCH', (pid, msg) => { if (pid === 1 && msg?.t === 's') snaps.push(msg); }, options);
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

// Issue #129: a downed hero can bring the camera back to the own body at any moment, by key F or the «К себе» button.
test('downed hero returns the camera to the own body from any watched ally, then can watch again', () => {
	const f = fixture(4);
	try {
		assert.equal(f.game.returnToBody(), false, 'alive hero: nothing to return');
		f.room.downHero(f.hero(1), 'offline'); f.push();
		assert.equal(f.game.returnToBody(), false, 'camera is already at the body');
		const body = anchor(f.game);
		for (const steps of [1, 2, 3]) {
			for (let i = 0; i < steps; i++) f.game.spectateStep(1);
			assert.notEqual(f.game.spectate, null);
			assert.notDeepEqual(anchor(f.game), body);
			assert.equal(f.game.returnToBody(), true, `return from ally #${steps}`);
			assert.equal(f.game.spectate, null);
			assert.deepEqual(anchor(f.game), body, 'camera is back at the fallen hero');
			assert.equal(f.game.canSpectate(), true, 'allies can still be watched');
		}
		f.game.spectateStep(1); assert.equal(f.game.spectate, 2, 'next step from the body starts from the first ally again');
		f.game.returnToBody(); f.push(); f.push();
		assert.equal(f.game.spectate, null, 'snapshots keep the camera at the body');
		f.room.downHero(f.hero(2), 'offline'); f.push();
		assert.equal(f.game.spectate, null, 'an ally falling does not pull the camera away from the body');
		f.game.spectateStep(1); assert.equal(f.game.spectate, 3);
		f.room.downHero(f.hero(3), 'offline'); f.push();
		assert.equal(f.game.spectate, 4, 'a watched ally falling still passes the camera on');
		assert.equal(f.game.returnToBody(), true);
		assert.deepEqual(anchor(f.game), body);
	} finally { f.restore(); }
});

test('returning to the body sends nothing and moves no hero; getting up and no allies behave as before', () => {
	const f = fixture(2);
	try {
		f.room.downHero(f.hero(1), 'offline'); f.push(); f.game.spectateStep(1);
		const before = [f.game.local.x, f.game.local.y], input = { vector: () => ({ x: 1, y: 0 }) };
		f.sent.length = 0;
		assert.equal(f.game.returnToBody(), true);
		for (let i = 0; i < 60; i++) f.game.update(1 / 60, input);
		assert.deepEqual(f.sent, [], 'camera return is client-only');
		assert.deepEqual([f.game.local.x, f.game.local.y], before);
		assert.deepEqual([f.hero(2).x, f.hero(2).y], [500, 0]);
		f.game.spectateStep(1);
		const h = f.hero(1); h.st = 0; h.hp = h.maxHp; f.push();
		assert.equal(f.game.spectate, null, 'getting up still returns the camera home');
		assert.equal(f.game.returnToBody(), false);
	} finally { f.restore(); }
	const g = fixture(2);
	try {
		g.room.downHero(g.hero(1), 'offline'); g.push(); g.game.spectateStep(1);
		g.room.downHero(g.hero(2), 'offline'); g.push();
		assert.equal(g.game.spectate, null, 'no living allies: camera at the body');
		assert.equal(g.game.returnToBody(), false);
	} finally { g.restore(); }
});

// Issue #182: while an ally lifts the downed hero (revive progress grows), the camera goes to the own body and stays.
test('revive progress pulls the camera to the own body and holds it; a new revive pulls it again', () => {
	const f = fixture(3);
	try {
		const me = f.hero(1), body = () => [f.game.local.x, f.game.local.y];
		f.room.downHero(me, 'offline'); f.push();
		f.game.spectateStep(1); assert.equal(f.game.spectate, 2);
		const glide = f.game.cameraGlide;
		me.rev = 6; f.push();
		assert.equal(f.game.beingRevived, true, 'growing progress means someone is lifting');
		assert.equal(f.game.spectate, null, 'camera jumps to the fallen hero');
		assert.deepEqual(anchor(f.game), body());
		assert.equal(f.game.cameraGlide, glide + 1, 'renderer is told to glide, not cut');
		assert.equal(f.game.canSpectate(), false, 'no ally switching while being lifted');
		assert.equal(f.game.spectateStep(1), false);
		assert.equal(f.game.returnToBody(), false);
		assert.equal(f.game.spectate, null);
		me.rev = 6; f.push();
		assert.equal(f.game.beingRevived, true, 'an unchanged value (rounding, fast snapshots) keeps the hold');
		me.rev = 12; f.push();
		assert.equal(f.game.spectate, null);
		assert.equal(f.game.cameraGlide, glide + 1, 'no repeated glide while the camera is already home');
		me.rev = 10; f.push();
		assert.equal(f.game.beingRevived, false, 'progress decays: the lift was interrupted');
		assert.equal(f.game.spectate, 2, '#226: the camera goes back to the ally watched before the lift');
		assert.equal(f.game.cameraGlide, glide + 2, '#226: it glides back');
		assert.equal(f.game.canSpectate(), true, 'arrows and «К себе» work again');
		f.game.spectateStep(1); assert.equal(f.game.spectate, 3, 'player may switch away again');
		me.rev = 0; f.push();
		assert.equal(f.game.spectate, 3, 'progress running out is not a revive');
		me.rev = 4; f.push();
		assert.equal(f.game.spectate, null, 'a new revive pulls the camera back');
		assert.equal(f.game.cameraGlide, glide + 3);
		me.st = 0; me.hp = me.maxHp; me.rev = 0; f.push();
		assert.equal(f.game.beingRevived, false, 'standing hero is not being revived');
		assert.equal(f.game.spectate, null);
	} finally { f.restore(); }
});

// Issue #226: a lift that breaks off returns the camera to the ally watched before it, if that ally is still there.
test('#226: a broken lift returns the camera to the watched ally, who it follows again', () => {
	const f = fixture(4);
	try {
		const me = f.hero(1), body = () => [f.game.local.x, f.game.local.y];
		f.room.downHero(me, 'offline'); f.push();
		f.game.spectateStep(1); f.game.spectateStep(1); assert.equal(f.game.spectate, 3, 'not the first ally');
		me.rev = 6; f.push();
		assert.deepEqual(anchor(f.game), body());
		assert.equal(f.game.spectateStep(1), false, 'arrows wait while being lifted');
		assert.equal(f.game.returnToBody(), false);
		me.rev = 3; f.push();
		assert.equal(f.game.spectate, 3, 'the same ally, not the next one');
		f.hero(3).x += 120; f.push();
		const a = anchor(f.game);
		assert.ok(Math.hypot(a[0] - f.hero(3).x, a[1] - f.hero(3).y) < 1, 'the camera follows that ally');
		assert.equal(f.game.canSpectate(), true);
		f.room.downHero(f.hero(3), 'offline'); f.push();
		assert.equal(f.game.spectate, 4, 'afterwards the usual rule: a lost ally passes to the next living one');
	} finally { f.restore(); }
});

test('#226: if the watched ally fell or left during the lift, the camera stays on the body', () => {
	for (const gone of ['down', 'leave']) {
		const f = fixture(3);
		try {
			const me = f.hero(1), body = () => [f.game.local.x, f.game.local.y];
			f.room.downHero(me, 'offline'); f.push();
			f.game.spectateStep(1); assert.equal(f.game.spectate, 2);
			me.rev = 6; f.push();
			if (gone === 'down') f.room.downHero(f.hero(2), 'offline'); else f.room.removePlayer(2);
			f.push();
			me.rev = 3; f.push();
			assert.equal(f.game.beingRevived, false);
			assert.equal(f.game.spectate, null, `${gone}: as before, on the body`);
			assert.deepEqual(anchor(f.game), body());
			assert.equal(f.game.canSpectate(), true, `${gone}: another living ally can still be watched`);
		} finally { f.restore(); }
	}
});

test('#226: getting up forgets the watched ally; a lift from the own body breaks off on the body', () => {
	const f = fixture(3);
	try {
		const me = f.hero(1);
		f.room.downHero(me, 'offline'); f.push();
		f.game.spectateStep(1); assert.equal(f.game.spectate, 2);
		me.rev = 6; f.push();
		me.st = 0; me.hp = me.maxHp; me.rev = 0; f.push();
		assert.equal(f.game.spectate, null); assert.equal(f.game.spectateBack, null, 'forgotten on getting up');
		f.room.downHero(me, 'offline'); f.push();
		assert.equal(f.game.spectate, null);
		me.rev = 6; f.push(); me.rev = 3; f.push();
		assert.equal(f.game.spectate, null, 'nobody was watched before this lift: the camera stays home');
		f.game.spectateStep(1); f.game.reset?.();
		assert.equal(f.game.spectateBack, null, 'a new run starts without it');
	} finally { f.restore(); }
});

test('revive progress of another hero does not move the camera; HUD says the hero is being lifted', () => {
	const f = fixture(3);
	try {
		const written = new Map(), ui = Object.create(UI.prototype);
		ui.cache = { passives: '{}', embers: '{}', allies: '' };
		ui.set = (id, prop, value) => written.set(`${id}.${prop}`, value);
		f.room.downHero(f.hero(1), 'offline'); f.room.downHero(f.hero(3), 'offline'); f.push();
		f.game.spectateStep(1); assert.equal(f.game.spectate, 2);
		f.hero(3).rev = 20; f.push();
		assert.equal(f.game.beingRevived, false);
		assert.equal(f.game.spectate, 2, 'an ally being lifted is not our revive');
		ui.updateHud(f.game);
		assert.equal(written.get('hud-down-text.text'), 'Вы повержены — ждите, пока союзник поднимет вас');
		f.hero(1).rev = 20; f.push(); ui.updateHud(f.game);
		assert.equal(written.get('hud-spectate.hidden'), true, 'arrows hide while being lifted');
		assert.equal(written.get('hud-down-text.text'), 'Вас поднимают…');
		f.hero(1).rev = 15; f.push(); ui.updateHud(f.game);
		assert.equal(written.get('hud-spectate.hidden'), false);
		assert.equal(written.get('hud-down-text.text'), 'Вы повержены — ждите, пока союзник поднимет вас');
		assert.equal(written.get('spectate-name.text'), 'Смотрим: Hero2', '#226: back to the ally watched before the lift');
		assert.equal(written.get('spectate-self.hidden'), false, '«К себе» is back');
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
		assert.equal(written.get('spectate-self.hidden'), true, 'camera at the body: no return button');
		f.game.spectateStep(1); ui.updateHud(f.game);
		assert.equal(written.get('spectate-name.text'), 'Смотрим: Hero2');
		assert.equal(written.get('spectate-self.hidden'), false, '#129: watching an ally shows «К себе»');
		f.game.returnToBody(); ui.updateHud(f.game);
		assert.equal(written.get('spectate-name.text'), 'Смотреть за союзником');
		assert.equal(written.get('spectate-self.hidden'), true);
		f.game.spectateStep(1); ui.updateHud(f.game);
		f.room.downHero(f.hero(2), 'offline'); f.push(); ui.updateHud(f.game);
		assert.equal(written.get('hud-spectate.hidden'), true, 'no living allies');
		assert.equal(written.get('spectate-self.hidden'), true);
		const h = f.hero(1); h.st = 0; h.hp = h.maxHp; f.push(); ui.updateHud(f.game);
		assert.equal(written.get('hud-down.hidden'), true);
		assert.equal(written.get('hud-spectate.hidden'), true);
		assert.equal(P.st, 8);
	} finally { f.restore(); }
});

for (const [scenario, players, lifting, inOffer, target] of [
	['живой союзник', 2, false, true, 'spectate-prev'],
	['уже идёт подъём, пауза скрыта', 2, true, true, 'body'],
	['в соло доступна пауза', 1, false, true, 'hud-pause'],
	['фокус был вне карточек', 2, false, false, 'outside'],
]) {
	test(`#273: фокус при первом падении — ${scenario}`, () => {
		const f = fixture(players);
		try {
			nodes.clear();
			const byId = id => document.getElementById(id);
			document.body = new FakeNode();
			byId('hud-down').appendChild(byId('hud-spectate')).appendChild(byId('spectate-prev'));
			const ui = Object.create(UI.prototype);
			ui.cache = {};
			ui.levelup = byId('levelup');
			const card = ui.levelup.appendChild(new FakeNode());
			ui.updateHud(f.game);
			assert.equal(byId('hud-spectate').hidden, true);
			(inOffer ? card : byId('outside')).focus();

			f.room.downHero(f.hero(1), 'offline');
			if (lifting) f.hero(1).rev = 6;
			f.push();
			ui.updateHud(f.game);
			assert.equal(ui.offerDeferred(), true);
			assert.equal(document.activeElement, target === 'body' ? document.body : byId(target), target);
		} finally {
			nodes.clear();
			delete document.activeElement;
			delete document.body;
			f.restore();
		}
	});
}

process.on('exit', () => { if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument); else delete globalThis.document; });

test('Свеча ведёт духа клавишами, держит камеру и возвращает наблюдение после двенадцати секунд', async () => {
	const f = fixture(2, {smithy:true, forgeItems:true, forgeLevels:true});
	const { Input } = await import('../public/js/input.js');
	const listeners = {}, old = globalThis.addEventListener;
	try {
		globalThis.addEventListener = (type, fn) => { listeners[type] = fn; };
		const input = new Input(new EventTarget(), {});
		input.setEnabled(true);
		input.onSpectate = dir => f.game.spectateStep(dir);
		const key = code => listeners.keydown({code, preventDefault() {}});
		const written = new Map(), ui = Object.create(UI.prototype);
		ui.cache = {passives:'{}', embers:'{}', allies:''};
		ui.set = (id,prop,value) => written.set(id + '.' + prop, value);
		const hud = () => {
			ui.updateHud(f.game);
			return ['hud-down-text.text','hud-spirit-time.text','hud-spectate.hidden'].map(id => written.get(id));
		};
		const h = f.hero(1), normal = ['Вы повержены — ждите, пока союзник поднимет вас','',false];
		h.bossItems.ids.push('candle');
		f.room.hurtPlayer(h, 10000);
		const { start } = h.bossItems.spirit;
		f.push();
		assert.deepEqual(hud(), ['Беги к своим!','12 с',true]);
		key('KeyQ'); key('KeyE'); assert.equal(f.game.spectate, null);
		key('KeyD'); key('ArrowUp');
		f.game.update(1/30,input);
		const move = f.sent.findLast(msg => msg.t === 'spirit');
		assert.equal(move.start,start); assert.ok(move.x > 0 && move.y < 0);
		f.room.handle(1,move); f.room.step(1/30); f.push();
		assert.ok(anchor(f.game)[0] > 0 && anchor(f.game)[1] < 0);
		assert.deepEqual([h.x,h.y],[0,0]);
		f.room.time = start + 11.8; f.push();
		assert.deepEqual(hud(), ['Беги к своим!','1 с',true]);
		f.room.time = start + 12; f.room.step(1/30); f.push();
		assert.deepEqual(hud(), normal);
		key('KeyE'); assert.equal(f.game.spectate,2);
		f.room.manualRevive(h,[]); f.push();
		h.iframes=0; f.room.hurtPlayer(h,10000); f.push();
		assert.equal(h.st,1); assert.deepEqual(hud(),normal);
		assert.equal(f.game.spectate,null);
	} finally {
		if (old) globalThis.addEventListener=old; else delete globalThis.addEventListener;
		f.restore();
	}
});
