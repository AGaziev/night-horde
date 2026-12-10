// Issue #395 evidence (not for prod): the real server, every run starts at 5:00 with Огненная тропа + Кадило III,
// Размах 3 and Песочные часы 5, the hero forced to HERO, no enemies, immortal heroes. APP_DIR picks another checkout.
// PORT=4695 HORDE_RUNS_DIR=/tmp/horde-395 HERO=alchemist node pm/lab-trail-scene.mjs
const APP = (process.env.APP_DIR ?? new URL('../app/', import.meta.url).pathname).replace(/\/?$/, '/');
const { Room } = await import(APP + 'server/game.js');
const HERO = process.env.HERO ?? 'alchemist';

const add = Room.prototype.addPlayer;
Room.prototype.addPlayer = function forceHero(pid, name, hero, unlocked, ...rest) {
	return add.call(this, pid, name, HERO, null, ...rest);
};
const start = Room.prototype.start;
Room.prototype.start = function startLate() {
	start.call(this);
	this.time = 300;
	this.events.next = Infinity;
	this.nextEliteT = this.nextInvasionT = Infinity;
	this.spawn = () => {};
	for (const h of this.heroes.values()) {
		h.weapons = new Map([['firepath', { lvl: 1, t: 0.3 }], ['censer', { lvl: 3, t: 0.3 }]]);
		h.passives = new Map([['area', 3], ['hourglass', 5]]);
		this.recalcMods(h);
		this.updateCombos?.(h);
	}
};
const step = Room.prototype.step;
Room.prototype.step = function stepQuiet(dt) {
	for (const h of this.heroes?.values() ?? []) if (h.st === 0) h.hp = h.maxHp;
	if (this.enemies) this.enemies.length = 0;
	return step.call(this, dt);
};
await import(APP + 'server/server.js');
