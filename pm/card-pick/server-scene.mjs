// Loaded by pm/card-pick/run.mjs into a real server: one fight with an open hand of the wanted kind.
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const src = p => pathToFileURL(path.join(process.cwd(), p)).href;
const { Room } = await import(src('server/game.js'));
const { gearOf, generator, bagOf = cards => cards } = await import(src('public/shared/arsenal.js'));
const { EVOLUTION_HANDS = [] } = await import(src('public/shared/evolutions.js'));
const { smithyReward } = await import(src('server/smithy.js'));
const { HERO, CARDS, QUEUE = '0', DOWN, ALLY, SEED = '51', HP, EVO } = process.env;
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (port, cb) {
	return listen.call(this, 0, '127.0.0.1', () => { process.send({ ready: this.address().port }); cb?.(); });
};
const { start, tick } = Room.prototype;
Room.prototype.start = function (...args) {
	Math.random = generator(4303);
	if (ALLY) this.addPlayer(2, 'Напарник', ALLY);
	if (!start.apply(this, args)) return false;
	const h = this.heroes.get(1), ally = this.heroes.get(2), picks = CARDS ? CARDS.split(',') : [], items = bagOf(picks);
	h.forgeSeed = Number(SEED);
	h.smithy.items = items;
	h.smithy.stage = picks.length;
	if (h.smithy.picks) h.smithy.picks = picks; // #693: taken cards apart from their ranks
	h.evoTurns = EVOLUTION_HANDS.filter(hand => hand <= picks.length).length - (EVO ? 1 : 0);
	h.arsenal = gearOf(items);
	this.recalcMods(h);
	h.maxHp = h.hp = 900;
	if (ally) { ally.x = h.x - 170; ally.y = h.y - 90; ally.maxHp = ally.hp = 9000; }
	this.time = 150;
	this.events.next = this.nextEliteT = this.nextInvasionT = Infinity;
	this.bossAt = [];
	this.peaks = [];
	if (HP) h.hp = h.maxHp * Number(HP);
	h.level = picks.length + 1;
	for (let i = 0; i <= Number(QUEUE); i++) { h.level++; smithyReward(this, h, 'level'); }
	for (let i = 0; i < 26; i++) {
		const a = i * 2.4, d = 210 + (i % 5) * 34;
		this.spawnEnemy('ghoul', [h], 60, [h.x + Math.cos(a) * d, h.y + Math.sin(a) * d]);
	}
	if (DOWN) { h.hp = 0; this.downHero(h, 'swarm'); }
	this.rebuildGrid();
	return true;
};
Room.prototype.tick = function (dt) {
	const out = tick.call(this, dt);
	const h = this.heroes?.get(1);
	if (h?.smithy && this.tickNo % 5 === 0) process.send({ f: { t: this.time, st: h.st, items: [...h.smithy.items], hand: h.smithyChoice?.options ?? null } });
	return out;
};
