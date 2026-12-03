// Local stand for Issue #42 (not for prod): the real server, the solo run starts 6 s before the finale's warning and the
// fight keeps a dense mixed crowd (spitters, bloaters, ghouls, bats) standing around the Lord, so the boss sprite and his
// telegraphs compete with the horde. The Lord is pinned 230 px above the first hero (outside his shock wave, inside a
// phone screen) and the crowd does not move, so no bloater reaches the hero and the frame stays comparable. Heroes take
// no damage, have no weapons and get no level-up cards (nothing thins the crowd and no offer pauses the run).
// PORT=3042 HORDE_RUNS_DIR=/tmp/horde-42 node pm/finale-readability-scene.mjs
const APP = new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + 'server/game.js');
const CROWD = +(process.env.CROWD ?? 60);
const MIX = ['spitter', 'bloater', 'ghoul', 'spitter', 'bat', 'bloater'];

const start = Room.prototype.start;
Room.prototype.start = function startLate() {
	start.call(this);
	this.time = this.finPlan.warn - 6;
	this.bossIdx = this.bossAt.length - 1;
	this.events.next = Infinity;
	this.nextEliteT = this.nextInvasionT = Infinity;
	for (const h of this.heroes.values()) {
		h.weapons = new Map();
		this.recalcMods(h);
		this.updateCombos(h);
	}
};
const step = Room.prototype.step;
Room.prototype.step = function stepScripted(dt) {
	const L = this.fin?.lord;
	if (L && !L.dead && this.state === 'play' && this.time >= L.immuneT) {
		const alive = [...this.heroes.values()].filter((h) => h.st === 0);
		if (alive[0]) { L.x = alive[0].x; L.y = alive[0].y - 230; }
		let near = 0;
		for (const e of this.enemies) if (!e.dead && !e.boss && Math.hypot(e.x - L.x, e.y - L.y) < 160) near++;
		for (let i = near; i < CROWD; i++) {
			const a = Math.random() * Math.PI * 2, d = 20 + Math.random() * 120;
			this.spawnEnemy(MIX[i % MIX.length], alive, 1, [L.x + Math.cos(a) * d, L.y + Math.sin(a) * d]).speed = 0;
		}
	}
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
