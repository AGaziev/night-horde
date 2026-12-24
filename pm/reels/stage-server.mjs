// #709. Loaded by film.mjs into the real server. Puts one hero and a handful of enemies on an empty meadow,
// then hands the clock over: the game moves only when film.mjs asks for the next tick.
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const app = process.cwd();
const src = p => pathToFileURL(path.join(app, p)).href;

// One clock for the simulation. Real until the run starts, then whole ticks, after "freeze" only by hand.
// Any part of a tick left over would change the reel.
const TICK = 1000 / 30;
let held = false;
const realNow = performance.now.bind(performance), realDate = Date.now, every = globalThis.setInterval;
let frozen = null, dateBase = 0, loop = null;
performance.now = () => frozen ?? realNow();
Date.now = () => (frozen === null ? realDate() : Math.round(dateBase + frozen));
globalThis.setInterval = (fn, ms, ...rest) => {
	if (loop || Math.abs(ms - 1000 / 30) > .01) return every(fn, ms, ...rest);
	loop = fn;
	return every(() => {
		if (frozen === null) return fn();
		if (held) return;
		if (!room.time) {
			// The server sums up its own time: step finely up to the edge of a tick, then stay a little past it.
			for (let i = 0; !room.time && i < 200; i++) { frozen += .5; fn(); }
			frozen += 5;
		} else { frozen += TICK; fn(); }
	}, ms);
};

// Both sides count messages, so a frame is drawn only after everything sent for it has arrived.
let sent = 0, got = 0;
const { WebSocket } = createRequire(path.join(app, 'package.json'))('ws');
const send = WebSocket.prototype.send, emit = WebSocket.prototype.emit;
WebSocket.prototype.send = function (...a) { sent++; return send.apply(this, a); };
WebSocket.prototype.emit = function (type, ...a) { const r = emit.call(this, type, ...a); if (type === 'message') got++; return r; };

const { Room } = await import(src('server/game.js'));
const { gearOf, generator } = await import(src('public/shared/arsenal.js'));
const { sendSmithy } = await import(src('server/smithy.js'));
const { arsenalRow } = await import(src('server/arsenal-combat.js'));
const { scenes } = await import(new URL('./scenes.mjs', import.meta.url).href);
const scene = scenes[process.env.SCENE];
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (port, cb) {
	return listen.call(this, 0, '127.0.0.1', () => { process.send({ ready: this.address().port }); cb?.(); });
};
const start = Room.prototype.start;
let room, ticks = 0, origin; // origin: the centre of the frame
Room.prototype.start = function (...args) {
	Math.random = generator(scene.seed ?? 709);
	const ok = start.apply(this, args);
	if (!ok) return ok;
	room = this;
	frozen = realNow();
	dateBase = realDate() - frozen;
	const h = this.heroes.get(1);
	[h.x, h.y] = [scene.place[0] + scene.from[0], scene.place[1] + scene.from[1]];
	this.enemies.length = 0;
	this.spawn = () => {};
	this.events.next = this.nextEliteT = this.nextInvasionT = Infinity;
	this.peaks = [];
	this.bossAt = [];
	return ok;
};

// The meadow itself. Everything after this line is the ordinary game.
function stage() {
	const h = room.heroes.get(1);
	Math.random = generator(scene.seed ?? 709);
	origin = { x: scene.place[0], y: scene.place[1] };
	[h.x, h.y] = [origin.x + scene.from[0], origin.y + scene.from[1]];
	h.arsenalState = null;
	h.mods.critChance = 0;
	h.dashReadyAt = 0;
	room.enemies.length = room.gems.length = 0;
	for (const [x, y, type = 'ghoul', hp = 1] of scene.foes) room.spawnEnemy(type, [h], hp, [origin.x + x, origin.y + y]);
	scene.setup?.({ room, h });
	room.rebuildGrid();
}
// The cards come a few ticks later: the jump onto the meadow must not look like a run to them.
function deal() {
	const h = room.heroes.get(1), cards = scene.cards;
	h.smithy.items = cards.slice();
	h.smithy.stage = cards.length;
	h.arsenal = gearOf(cards);
	room.recalcMods(h);
	h.mods.critChance = 0;
	sendSmithy(room, h);
}
const state = () => {
	const h = room?.heroes.get(1);
	return h && { x: Math.round(h.x - origin.x), y: Math.round(h.y - origin.y), hp: Math.round(h.hp), kills: room.kills,
		alive: room.enemies.filter(e => !e.dead).length, stats: { ...h.arsenalStats },
		time: Math.round(room.time * 100), row: arsenalRow(h, room)?.slice(8),
		foes: room.enemies.filter(e => !e.dead).map(e => [Math.round(e.x - origin.x), Math.round(e.y - origin.y)]) };
};
process.on('message', m => {
	if (m.freeze) { held = true; stage(); }
	if (m.tick) {
		frozen += m.tick;
		if (++ticks === 4) deal();
		// One move at a time: the everyday attack waits unless the scene needs it, for good or for the first seconds.
		const t = ticks / 30 - (scene.warm ?? 1), blow = scene.attack;
		if (!(blow === true || (Array.isArray(blow) ? t >= blow[0] && t < blow[1] : ticks < blow * 30))) for (const w of room.heroes.get(1).weapons.values()) w.t = blow?.[0] > t ? .05 : 1;
		room.gems.length = 0; // crystals and the level they give are another story
		loop();
		scene.each?.({ room, h: room.heroes.get(1) });
	}
	process.send({ id: m.id, sent, got, state: m.freeze || m.tick ? state() : null, origin });
});
