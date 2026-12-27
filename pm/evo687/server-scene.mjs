// Loaded by pm/evo687/run.mjs into a real server. Prepares one fight for one hero.
import http from 'node:http';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const app = process.cwd(), slow = Number(process.env.SLOW ?? 1);
if (slow !== 1) {
	const now = performance.now.bind(performance), date = Date.now.bind(Date), d0 = date();
	performance.now = () => now() / slow;
	Date.now = () => Math.round(d0 + (date() - d0) / slow);
}
const src = p => pathToFileURL(path.join(app, p)).href;
const { Room } = await import(src('server/game.js'));
const { gearOf, generator } = await import(src('public/shared/arsenal.js'));
const { sendSmithy, smithyReward } = await import(src('server/smithy.js'));
const { HERO, SCENE } = process.env;
assert.equal(process.env.VIBE_APP_KEY, '');
const { scenes } = await import(pathToFileURL(path.join(app, '../pm/evo687', HERO + '.mjs')).href);
const scene = scenes[SCENE];
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (port, cb) {
	return listen.call(this, 0, '127.0.0.1', () => { process.send({ ready: this.address().port }); cb?.(); });
};
const start = Room.prototype.start, tick = Room.prototype.tick;
let active, origin;
Room.prototype.start = function (...args) {
	Math.random = generator(scene.seed ?? 4303);
	if (scene.ally) this.addPlayer(2, 'Напарник', scene.ally);
	(scene.squad ?? []).forEach((hero, i) => this.addPlayer(2 + i, 'Напарник ' + (i + 1), hero));
	const ok = start.apply(this, args);
	if (!ok) return ok;
	const h = this.heroes.get(1), ally = this.heroes.get(2);
	assert.equal(h.hero, HERO);
	active = this;
	origin = { x: h.x, y: h.y };
	if (ally) { ally.x = h.x + (scene.allyAt?.[0] ?? -90); ally.y = h.y + (scene.allyAt?.[1] ?? -90); }
	this.enemies.length = 0;
	if (!scene.waves) {
		this.spawn = () => {};
		this.events.next = this.nextEliteT = this.nextInvasionT = Infinity;
		this.peaks = [];
		this.bossAt = [];
	}
	h.smithy.items = scene.cards.slice();
	if (h.smithy.picks) h.smithy.picks = scene.cards.slice();
	h.smithy.stage = scene.cards.length;
	h.arsenal = gearOf(scene.cards);
	this.recalcMods(h);
	h.mods.critChance = 0;
	if (scene.hp) h.maxHp = h.hp = scene.hp;
	const spawn = (x, y, type = 'ghoul', hp = 1) => this.spawnEnemy(type, [h], hp, [h.x + x, h.y + y]);
	const gem = (x, y, xp = 1) => this.gems.push({ id: this.nextId++, x: h.x + x, y: h.y + y, xp, born: 0, cool: false, base: xp });
	if (scene.at) { this.time = scene.at; this.bossAt = []; }
	scene.setup?.({ room: this, h, ally, spawn, gem, smithyReward, gearOf });
	this.rebuildGrid();
	sendSmithy(this, h);
	this.snapshot();
	return ok;
};
Room.prototype.tick = function (dt) {
	const out = tick.call(this, dt);
	if (active === this && this.state === 'play' && this.tickNo % 3 === 0) {
		const h = this.heroes.get(1);
		process.send({ f: { t: +this.time.toFixed(2), x: Math.round(h.x - origin.x), y: Math.round(h.y - origin.y), hp: Math.round(h.hp), st: h.st, kills: this.kills, alive: this.enemies.filter(e => !e.dead).length, stats: { ...h.arsenalStats } } });
	}
	return out;
};
