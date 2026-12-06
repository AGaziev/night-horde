// Local stand for #208 wave 2 frames (not for prod): «Капкан» and «Цепь» on the real server of APP. Two heroes, the
// finale's second phase from PH2 s; every combo is «Цепь» → «Капкан», and the teeth go under the first hero (pid 1).
// The second hero is scripted here: he keeps AWAY px to the right of the first; HELP s after the first is caught he walks
// to him at SPEED px/s and breaks the chain (the first may tear free himself before that).
// APP=/path/to/app PORT=3042 HORDE_RUNS_DIR=/tmp/horde-trap node pm/finale-trap-scene.mjs
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const LIST = (process.env.WEAPONS ?? 'whip,bolt,knives,aura').split(',');
const PH2 = +(process.env.PH2 ?? 2), AWAY = +(process.env.AWAY ?? 230), HELP = +(process.env.HELP ?? 1.2), SPEED = +(process.env.SPEED ?? 400);

const start = Room.prototype.start;
Room.prototype.start = function startLate() {
	start.call(this);
	this.time = this.finPlan.pre - 1;
	this.bossIdx = this.bossAt.length - 1;
	this.events.next = Infinity;
	this.nextEliteT = this.nextInvasionT = Infinity;
	for (const h of this.heroes.values()) {
		h.weapons = new Map(LIST.map((id) => [id, { lvl: 3, t: 0.3, oc: 0 }]));
		this.recalcMods(h);
		this.updateCombos(h);
	}
};
const startCombo = Room.prototype.startCombo;
Room.prototype.startCombo = function chainThenTrap(e, beats, last = false) {
	return startCombo.call(this, e, last || this.fin?.phase < 2 ? beats : [['chain'], ['trap']], last);
};
const lordTrap = Room.prototype.lordTrap;
Room.prototype.lordTrap = function trapTheFirst(e, at) {
	const all = this.waltzAlive;
	this.waltzAlive = () => all.call(this).filter((h) => h.pid === 1);
	try { return lordTrap.call(this, e, at); } finally { delete this.waltzAlive; }
};
const onPos = Room.prototype.onPos;
Room.prototype.onPos = function scriptedSecond(pid, msg) {
	if (pid !== 2) return onPos.call(this, pid, msg);
};
const releaseTrap = Room.prototype.releaseTrap;
Room.prototype.releaseTrap = function noted(h, how, by) { this.freedAt = this.time; return releaseTrap.call(this, h, how, by); };
const step = Room.prototype.step;
Room.prototype.step = function stepScripted(dt) {
	const L = this.fin?.lord, [a, b] = [this.heroes.get(1), this.heroes.get(2)];
	if (L && !L.dead && this.state === 'play' && this.time >= L.immuneT && this.time - this.fin.fightAt >= PH2 && L.hp > L.maxHp * 0.6 + 1) {
		L.openT = L.bonusT = 0;
		this.hurtEnemy(L, L.hp - L.maxHp * 0.6, a);
	}
	if (a && b && this.state === 'play') {
		const tx = a.x + AWAY, ty = a.y;
		if (a.trap && this.time - a.trap.at >= HELP) {
			const dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy), s = Math.min(d - 30, SPEED * dt);
			if (s > 0) { b.x += (dx / d) * s; b.y += (dy / d) * s; }
		} else if (a.trap || !(this.time - (this.freedAt ?? -9) < 2.5)) { b.x = tx; b.y = ty; } // stays beside him a while once freed
		b.lastPosT = this.time;
	}
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + '/server/server.js');
