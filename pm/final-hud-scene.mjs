// Local stand for Issue #189 (not for prod): the real server, a full build (6 weapons, 6 passives, 2 items) and no
// level-up cards. SCENE=lord starts 1 s before the finale prelude (pm/finale-duel-scene.mjs, the Lord reaches his rage);
// SCENE=boss starts 1 s before the first boss; FULL=1 adds embers and «Слаженность» (the fullest left column). PORT=3189 HORDE_RUNS_DIR=/tmp/h189 SCENE=lord node pm/final-hud-scene.mjs
const APP = new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + 'server/game.js');
const PASSIVES = ['might', 'haste', 'vigor', 'swift', 'magnet', 'area'], ITEMS = ['tuning', 'anchor'];
const start = Room.prototype.start;
Room.prototype.start = function startBuilt() {
	start.call(this);
	for (const h of this.heroes.values()) {
		h.passives = new Map(PASSIVES.map((id) => [id, 3]));
		for (const id of ITEMS) h.relics.add(id);
		// FULL=1 (#266): the fullest left column — embers of three kinds; «Слаженность» comes from the step below.
		if (process.env.FULL) { h.embers = { ember_dmg: 2, ember_cd: 2, ember_hp: 1 }; this.sendEmbers(h); }
		this.recalcMods(h);
		this.sendPassives(h);
		this.sendRelics(h);
	}
	if (process.env.FULL) {
	const step = Room.prototype.step;
	Room.prototype.step = function stepSynergy(dt) { const r = step.call(this, dt); this.synergy = 0.12; return r; };
}
if (process.env.SCENE === 'boss') {
		this.time = this.bossAt[0] - 1;
		this.events.next = Infinity;
		this.nextEliteT = this.nextInvasionT = Infinity;
	}
};
if (process.env.SCENE === 'boss') {
	process.env.WEAPONS ??= 'whip,bolt,knives,aura,orbit,frost';
	const { Room: R } = await import(APP + 'server/game.js');
	const late = R.prototype.start;
	R.prototype.start = function bossBuild() {
		late.call(this);
		for (const h of this.heroes.values()) {
			h.weapons = new Map(process.env.WEAPONS.split(',').map((id) => [id, { lvl: 3, t: 0.3, oc: 0 }]));
			this.recalcMods(h);
			this.updateCombos(h);
		}
	};
	Room.prototype.hurtPlayer = function noHurt() {};
	Room.prototype.grantOffer = function noOffer() {};
	await import(APP + 'server/server.js');
} else {
	process.env.WEAPONS ??= 'whip,bolt,knives,aura,orbit,frost';
	await import('./finale-duel-scene.mjs');
}
