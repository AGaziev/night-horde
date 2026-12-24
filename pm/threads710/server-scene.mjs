// Loaded by run.mjs into a real server: one hero with cords and a flag string, the same waves on any revision.
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const src = p => pathToFileURL(path.join(process.cwd(), p)).href;
const { Room } = await import(src('server/game.js'));
const { gearOf, generator } = await import(src('public/shared/arsenal.js'));
const { sendSmithy } = await import(src('server/smithy.js'));
if (process.env.VIBE_APP_KEY !== '') throw new Error('VIBE_APP_KEY must be empty');
const squad = +process.env.SQUAD || 1;
const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (port, cb) {
	return listen.call(this, 0, '127.0.0.1', () => { process.send({ ready: this.address().port }); cb?.(); });
};
const cards = ['cord', 'cord', 'flag', 'two', 'width', 'cordWeight'];
const start = Room.prototype.start, tick = Room.prototype.tick;
let active, born, bots = [];
Room.prototype.start = function (...args) {
	Math.random = generator(710);
	for (let i = 2; i <= squad; i++) this.addPlayer(i + 100, 'Напарник ' + i, ['ranger', 'knight', 'witch', 'herald'][i % 4]);
	const ok = start.apply(this, args);
	if (!ok) return ok;
	active = this;
	this.enemies.length = 0;
	this.spawn = () => {};
	this.events.next = this.nextEliteT = this.nextInvasionT = Infinity;
	this.peaks = [];
	this.bossAt = [];
	for (const h of this.heroes.values()) {
		h.smithy.items = cards.slice();
		h.smithy.stage = cards.length;
		h.arsenal = gearOf(cards);
		this.recalcMods(h);
		h.maxHp = h.hp = 1e5;
		sendSmithy(this, h);
	}
	bots = [...this.heroes.values()].filter(h => h.pid > 100);
	born = this.time;
	this.snapshot();
	return ok;
};
Room.prototype.tick = function (dt) {
	if (active === this && this.state === 'play') {
		const h = [...this.heroes.values()].find(q => q.pid < 100), t = this.time - born;
		h.hp = h.maxHp;
		h.xp = 0;
		bots.forEach((b, i) => {
			b.hp = b.maxHp;
			b.xp = 0;
			const a = t * .9 + i * 1.6;
			b.x = h.x + Math.cos(a) * (150 + 30 * i);
			b.y = h.y + Math.sin(a) * (120 + 20 * i);
		});
		if (this.tickNo % 6 === 0 && this.enemies.length < 34 * squad) {
			const a = this.tickNo * 2.4;
			this.spawnEnemy(['ghoul', 'skel', 'bat'][this.tickNo / 6 % 3], [h], 3, [h.x + Math.cos(a) * 360, h.y + Math.sin(a) * 300]);
		}
	}
	return tick.call(this, dt);
};
