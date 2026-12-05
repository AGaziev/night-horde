// Local stand for Issue #190 (not for prod): the real server, a full build (6 weapons, 6 passives, 2 items), and one
// level-up offer (with two more queued) to every hero once the boss is on the field. SCENE=boss starts 1 s before the
// first boss and offers 1.5 s after it; SCENE=lord starts before the finale (pm/finale-duel-scene.mjs) and offers 2 s
// into the duel. PORT=3190 HORDE_RUNS_DIR=/tmp/h190 SCENE=boss node pm/levelup-fit-scene.mjs
const APP = new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + 'server/game.js');
const SCENE = process.env.SCENE ?? 'boss', grant = Room.prototype.grantOffer;
const WEAPONS = ['whip', 'bolt', 'knives', 'aura', 'orbit', 'frost'], PASSIVES = ['might', 'haste', 'vigor', 'swift', 'magnet', 'area'];
const start = Room.prototype.start;
Room.prototype.start = function startBuilt() {
	start.call(this);
	if (SCENE === 'boss') { this.time = this.bossAt[0] - 1; this.events.next = Infinity; this.nextEliteT = this.nextInvasionT = Infinity; }
	for (const h of this.heroes.values()) {
		h.weapons = new Map(WEAPONS.map((id) => [id, { lvl: 3, t: 0.3, oc: 0 }]));
		h.passives = new Map(PASSIVES.map((id) => [id, 3]));
		for (const id of ['tuning', 'anchor']) h.relics.add(id);
		this.recalcMods(h); this.updateCombos(h); this.sendPassives(h); this.sendRelics(h);
	}
	this.offered = false;
};
const step = Room.prototype.step;
Room.prototype.step = function stepOffer(dt) {
	const at = SCENE === 'lord' ? (this.fin?.fightAt ?? Infinity) + 2 : this.bossAt[0] + 1.5;
	if (!this.offered && this.state === 'play' && this.time >= at) {
		this.offered = true;
		for (const h of this.heroes.values()) for (let i = 0; i < 3; i++) grant.call(this, h);
	}
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
if (SCENE === 'lord') { process.env.WEAPONS ??= WEAPONS.join(','); await import('./finale-duel-scene.mjs'); }
else await import(APP + 'server/server.js');
