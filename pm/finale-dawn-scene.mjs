// Local stand for #292 frames (not for prod): «Рассветная метка» on the real server of APP. A solo hero in the finale's
// duel, pushed to its second phase PH2 s into the fight (the HUD shows «· фаза 2» beside the mark's line); from T0 s into that phase the server gives him a mark every GAP s (as a clean step out of a strike would), three
// times, then lets it run out. The hero takes no damage and no offers.
// APP=/path/to/app PORT=3042 HORDE_RUNS_DIR=/tmp/horde-dawn node pm/finale-dawn-scene.mjs
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const LIST = (process.env.WEAPONS ?? 'whip,bolt,knives,aura').split(',');
const T0 = +(process.env.T0 ?? 3.5), GAP = +(process.env.GAP ?? 2.5), PH2 = +(process.env.PH2 ?? 1);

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
const step = Room.prototype.step;
Room.prototype.step = function stepScripted(dt) {
	const f = this.fin, h = this.heroes.values().next().value; // the only hero (pids are not always 1)
	this.dawnGiven ??= 0;
	const L = f?.lord;
	if (L && !L.dead && this.state === 'play' && this.time >= L.immuneT && this.time - f.fightAt >= PH2 && L.hp > L.maxHp * 0.6 + 1) {
		L.openT = L.bonusT = 0;
		this.hurtEnemy(L, L.hp - L.maxHp * 0.6, h);
	}
	if (f?.phase >= 2) this.ph2At ??= this.time;
	if (f?.lord && !f.lord.dead && h && this.state === 'play' && this.dawnGiven < 3 && this.ph2At !== undefined && this.time - this.ph2At >= T0 + this.dawnGiven * GAP) {
		this.dawnMark(h);
		this.dawnGiven++;
	}
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + '/server/server.js');
