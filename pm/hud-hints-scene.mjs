// Local stand for Issue #200 (not for prod): the real server; every hero starts with a support record (marks, healing,
// block, control), the «Теневой якорь» item and the party with «Слаженность» +8%, so both HUD lines and the item
// button show; no damage, no level-up cards.
// SCENE=boss starts 1 s before the first boss. PORT=3200 HORDE_RUNS_DIR=/tmp/h200 node pm/hud-hints-scene.mjs
const APP = new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + 'server/game.js');
const start = Room.prototype.start;
Room.prototype.start = function startSupported() {
	start.call(this);
	if (process.env.SCENE === 'boss') { this.time = this.bossAt[0] - 1; this.events.next = Infinity; this.nextEliteT = this.nextInvasionT = Infinity; }
	for (const h of this.heroes.values()) {
		Object.assign(h.support, { healing: 420, blocked: 1250, control: 37, allyDamage: 980 });
		// #267: an active item, so its button stands over the dash like in a run.
		h.relics.add('anchor');
		// FULL=1: a long left column (6 weapons, 6 artifacts), so the support line stands low like in a late run.
		if (process.env.FULL) {
			h.weapons = new Map(['whip', 'bolt', 'knives', 'aura', 'orbit', 'frost'].map((id) => [id, { lvl: 3, t: 0.3, oc: 0 }]));
			h.passives = new Map(['might', 'haste', 'vigor', 'swift', 'magnet', 'area'].map((id) => [id, 3]));
			this.updateCombos(h); this.sendPassives(h);
		}
		this.recalcMods(h); this.sendRelics(h);
	}
	this.synergy = 0.08;
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
