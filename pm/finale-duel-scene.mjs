// Local stand for Issue #42 wave 1 (not for prod): the real server of APP (default ../app; pass the baseline's app dir to
// see the old finale), every run starts 1 s before the prelude with a mid build (lvl 3 of WEAPONS) and no level-up cards.
// The Lord's hp is pushed by script so both versions show the same moments: to PH2_HP of his hp at PH2 s of the fight and
// to PH3_HP at PH3 s (the duel then turns its phases once he has shown them). HURT=1: heroes take damage.
// APP=/path/to/app PORT=3042 HORDE_RUNS_DIR=/tmp/horde-42 node pm/finale-duel-scene.mjs
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const LIST = (process.env.WEAPONS ?? 'whip,bolt,knives,aura').split(',');
const PH2 = +(process.env.PH2 ?? 6), PH3 = +(process.env.PH3 ?? 24), PH2_HP = 0.6, PH3_HP = 0.3;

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
	const L = this.fin?.lord;
	if (L && !L.dead && this.state === 'play' && this.time >= L.immuneT) {
		const t = this.time - this.fin.fightAt, h = [...this.heroes.values()][0];
		for (const [at, k] of [[PH2, PH2_HP], [PH3, PH3_HP]]) if (t >= at && L.hp > L.maxHp * k + 1) {
			L.openT = L.bonusT = 0;
			this.hurtEnemy(L, L.hp - L.maxHp * k, h);
		}
	}
	return step.call(this, dt);
};
if (!process.env.HURT) Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + '/server/server.js');
