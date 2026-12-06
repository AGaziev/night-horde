// Local stand for #292 frames (not for prod): «Рассветная метка» on the real server of APP. A solo hero in the finale's
// duel; from T0 s into the fight the server gives him a mark every GAP s (as a clean step out of a strike would), three
// times, then lets it run out. The hero takes no damage and no offers.
// APP=/path/to/app PORT=3042 HORDE_RUNS_DIR=/tmp/horde-dawn node pm/finale-dawn-scene.mjs
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const LIST = (process.env.WEAPONS ?? 'whip,bolt,knives,aura').split(',');
const T0 = +(process.env.T0 ?? 3), GAP = +(process.env.GAP ?? 2.5);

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
	if (f?.lord && !f.lord.dead && h && this.state === 'play' && this.dawnGiven < 3 && this.time - f.fightAt >= T0 + this.dawnGiven * GAP) {
		this.dawnMark(h);
		this.dawnGiven++;
	}
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + '/server/server.js');
