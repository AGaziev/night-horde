// Local stand for #268 (not for prod): «Капкан» on the real server of APP with the fullest HUD — 6 weapons, 6 artifacts,
// 2 items, embers of all kinds, the victory banner, «Слаженность» and every support line. The finale's second phase
// starts PH2 s into the fight, every combo there is «Капкан» on the first hero, and the trap rusts after RUST s (not 3)
// so the frames and the taps have time; the taps themselves are counted by the real onTug.
// APP=/path/to/app PORT=3268 HORDE_RUNS_DIR=/tmp/horde-tug node pm/tug-zones-scene.mjs
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const WEAPONS = ['whip', 'bolt', 'knives', 'aura', 'orbit', 'frost'], PASSIVES = ['might', 'haste', 'vigor', 'swift', 'magnet', 'area'];
const PH2 = +(process.env.PH2 ?? 2), RUST = +(process.env.RUST ?? 30);
const SUPPORT = { healing: 12345, blocked: 6789, control: 123, allyDamage: 4567 };

const start = Room.prototype.start;
Room.prototype.start = function startLateFull() {
	start.call(this);
	this.time = this.finPlan.pre - 1;
	this.bossIdx = this.bossAt.length - 1;
	this.events.next = Infinity;
	this.nextEliteT = this.nextInvasionT = Infinity;
	for (const h of this.heroes.values()) {
		h.weapons = new Map(WEAPONS.map((id) => [id, { lvl: 3, t: 0.3, oc: 0 }]));
		h.passives = new Map(PASSIVES.map((id) => [id, 3]));
		for (const id of ['tuning', 'anchor']) h.relics.add(id);
		h.embers = { ember_dmg: 2, ember_cd: 2, ember_hp: 1 };
		h.victoryBanner = true;
		this.recalcMods(h); this.updateCombos(h); this.sendPassives(h); this.sendRelics(h); this.sendEmbers(h);
	}
};
const startCombo = Room.prototype.startCombo;
Room.prototype.startCombo = function trapOnly(e, beats, last = false) {
	return startCombo.call(this, e, last || this.fin?.phase < 2 ? beats : [['trap']], last);
};
const lordTrap = Room.prototype.lordTrap;
Room.prototype.lordTrap = function trapTheFirst(e, at) {
	const all = this.waltzAlive;
	this.waltzAlive = () => all.call(this).filter((h) => h.pid === 1);
	try { return lordTrap.call(this, e, at); } finally { delete this.waltzAlive; }
};
const trapHero = Room.prototype.trapHero;
Room.prototype.trapHero = function longTrap(h) {
	const r = trapHero.call(this, h);
	if (h.trap) h.trap.until = this.time + RUST;
	return r;
};
const step = Room.prototype.step;
Room.prototype.step = function stepScripted(dt) {
	const L = this.fin?.lord;
	if (L && !L.dead && this.state === 'play' && this.time >= L.immuneT && this.time - this.fin.fightAt >= PH2 && L.hp > L.maxHp * 0.6 + 1) {
		L.openT = L.bonusT = 0;
		this.hurtEnemy(L, L.hp - L.maxHp * 0.6, this.heroes.get(1));
	}
	const r = step.call(this, dt);
	this.synergy = 0.12;
	for (const h of this.heroes.values()) Object.assign(h.support, SUPPORT);
	return r;
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + '/server/server.js');
