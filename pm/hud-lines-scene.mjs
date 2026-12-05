// Local stand for Issue #228 (not for prod): the real server; every hero starts with a support record (healing, block,
// control, ally damage) and the party keeps «Слаженность» +12%, so both rows under the slots show; FULL=1 adds the
// fullest left column of #250 (6 weapons, 6 artifacts, relics, embers of all kinds). No damage, no level-up cards.
// SCENE=boss starts 1 s before the first boss. FULL=1 PORT=3228 HORDE_RUNS_DIR=/tmp/h228 node pm/hud-lines-scene.mjs
const APP = new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + 'server/game.js');
const WEAPONS = ['whip', 'bolt', 'knives', 'aura', 'orbit', 'frost'], PASSIVES = ['might', 'haste', 'vigor', 'swift', 'magnet', 'area'];
const start = Room.prototype.start;
Room.prototype.start = function startLines() {
	start.call(this);
	if (process.env.SCENE === 'boss') { this.time = this.bossAt[0] - 1; this.events.next = Infinity; this.nextEliteT = this.nextInvasionT = Infinity; }
	for (const h of this.heroes.values()) {
		Object.assign(h.support, { healing: 420, blocked: 1250, control: 37, allyDamage: 980 });
		if (process.env.FULL !== '1') continue;
		h.weapons = new Map(WEAPONS.map((id) => [id, { lvl: 3, t: 0.3, oc: 0 }]));
		h.passives = new Map(PASSIVES.map((id) => [id, 3]));
		for (const id of ['tuning', 'anchor']) h.relics.add(id);
		h.embers = { ember_dmg: 2, ember_cd: 2, ember_hp: 1 };
		this.recalcMods(h); this.updateCombos(h); this.sendPassives(h); this.sendRelics(h); this.sendEmbers(h);
	}
};
const step = Room.prototype.step;
Room.prototype.step = function stepSynergy(dt) { const r = step.call(this, dt); this.synergy = 0.12; return r; };
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
