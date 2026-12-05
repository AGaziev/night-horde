// Local stand for Issue #250 (not for prod): the real server; every hero starts with the fullest left HUD column:
// 6 weapons, 6 artifacts, 2 items, embers of all three kinds, the victory banner and «Слаженность»; no damage, no cards.
// PORT=3250 HORDE_RUNS_DIR=/tmp/h250 node pm/left-column-scene.mjs
const APP = new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + 'server/game.js');
const WEAPONS = ['whip', 'bolt', 'knives', 'aura', 'orbit', 'frost'], PASSIVES = ['might', 'haste', 'vigor', 'swift', 'magnet', 'area'];
const start = Room.prototype.start;
Room.prototype.start = function startFull() {
	start.call(this);
	for (const h of this.heroes.values()) {
		h.weapons = new Map(WEAPONS.map((id) => [id, { lvl: 3, t: 0.3, oc: 0 }]));
		h.passives = new Map(PASSIVES.map((id) => [id, 3]));
		for (const id of ['tuning', 'anchor']) h.relics.add(id);
		h.embers = { ember_dmg: 2, ember_cd: 2, ember_hp: 1 };
		h.victoryBanner = true;
		this.recalcMods(h); this.updateCombos(h); this.sendPassives(h); this.sendRelics(h); this.sendEmbers(h);
	}
};
const step = Room.prototype.step;
Room.prototype.step = function stepSynergy(dt) { const r = step.call(this, dt); this.synergy = 0.12; return r; };
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
