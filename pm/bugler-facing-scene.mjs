// Local stand for #360 frames (not for prod): the real server of APP, four Snipers («Трубач») pinned around the first
// hero of each room at 0°, 90°, 180° and 270° (right, below, left, above), DIST px away. The hero takes no damage,
// gets no level offers and has no weapons; nothing else spawns. The Snipers keep their own AI (aim, windup, volley)
// but are put back on their spots after every step, so their facing comes only from the aim, not from walking.
// DIST=200 PORT=3043 HORDE_RUNS_DIR=/tmp/horde-360 node pm/bugler-facing-scene.mjs
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const DIST = +(process.env.DIST ?? 200);
const ANGLES = [0, 90, 180, 270];

const start = Room.prototype.start;
Room.prototype.start = function startPinned() {
	start.call(this);
	this.time = 420;
	this.spawn = () => {};
	this.events.next = Infinity;
	this.nextEliteT = this.nextInvasionT = this.nextCaravanTry = Infinity;
	this.bossAt = [];
	for (const h of this.heroes.values()) { h.weapons = new Map(); this.recalcMods(h); }
};
const step = Room.prototype.step;
Room.prototype.step = function stepPinned(dt) {
	const a = this.heroes.values().next().value;
	if (a && this.state === 'play') {
		this.pinned ??= [];
		ANGLES.forEach((deg, i) => {
			let e = this.pinned[i];
			if (!e || e.dead) {
				e = this.pinned[i] = Object.assign(this.spawnEnemy('sniper', [a], 1), { hp: 1e7, maxHp: 1e7 });
				// Staggered first shots so the four windups do not all fall on one frame.
				e.shotT = 0.4 + i * 0.7;
			}
			e.spot = [a.x + Math.round(Math.cos(deg * Math.PI / 180) * DIST), a.y + Math.round(Math.sin(deg * Math.PI / 180) * DIST)];
			[e.x, e.y] = e.spot;
		});
	}
	const r = step.call(this, dt);
	for (const e of this.pinned ?? []) if (!e.dead && e.spot) [e.x, e.y] = e.spot;
	return r;
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + '/server/server.js');
