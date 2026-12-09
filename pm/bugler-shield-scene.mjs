// Local stand for #122 frames (not for prod): the real server of APP, mid-night crowd with Snipers («Трубач») and
// Shieldbearers («Щитоносец») mixed into skeletons and ghouls around the first hero of each room. Heroes take no
// damage, get no level offers and have no weapons, so the crowd stays put for the camera. Specials have huge HP and
// keep their own AI.
// SNIPERS=3 SHIELDS=3 CROWD=90 T=420 PORT=3043 HORDE_RUNS_DIR=/tmp/horde-122 node pm/bugler-shield-scene.mjs
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const { enemyHpScale } = await import(APP + '/public/shared/content.js');
const SNIPERS = +(process.env.SNIPERS ?? 3), SHIELDS = +(process.env.SHIELDS ?? 3), CROWD = +(process.env.CROWD ?? 90);
const T = +(process.env.T ?? 420);

const start = Room.prototype.start;
Room.prototype.start = function startCrowd() {
	start.call(this);
	this.time = T;
	this.spawn = () => {};
	this.events.next = Infinity;
	this.nextEliteT = this.nextInvasionT = this.nextCaravanTry = Infinity;
	this.bossAt = [];
	for (const h of this.heroes.values()) { h.weapons = new Map(); this.recalcMods(h); }
};
const ring = (room, a, type, min, max, hp) => {
	const e = room.spawnEnemy(type, [a], hp), ang = Math.random() * Math.PI * 2, d = min + Math.random() * (max - min);
	e.x = a.x + Math.cos(ang) * d; e.y = a.y + Math.sin(ang) * d;
	return e;
};
const step = Room.prototype.step;
Room.prototype.step = function stepScripted(dt) {
	const a = this.heroes.values().next().value;
	if (a && this.state === 'play' && this.tickNo % 15 === 0) {
		const live = (ai) => this.enemies.filter((e) => !e.dead && e.def?.ai === ai).length;
		for (let k = live('sniper'); k < SNIPERS; k++) Object.assign(ring(this, a, 'sniper', 330, 420, 1), { hp: 1e7, maxHp: 1e7 });
		for (let k = live('shield'); k < SHIELDS; k++) Object.assign(ring(this, a, 'shield', 140, 260, 1), { hp: 1e7, maxHp: 1e7 });
		const hp = enemyHpScale(this.nt, this.heroes.size);
		for (let k = 0; k < 8 && this.enemies.length < CROWD + SNIPERS + SHIELDS; k++) ring(this, a, k % 2 ? 'skel' : 'ghoul', 120, 320, hp);
	}
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + '/server/server.js');
