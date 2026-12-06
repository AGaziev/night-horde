// Local stand for Issue #308 (not for prod): the real server; every hero starts with 6 weapons and exactly two ready
// duos that do not share a slot — «Растяжка» (Ножи + Капканы, slots 1 and 5) and «Купол» (Ореол + Оберег, slots 2 and 6);
// Искра and Тропа form none. No damage, no cards.
// PORT=3308 HORDE_RUNS_DIR=/tmp/h308 node pm/duo-link-scene.mjs
const APP = new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + 'server/game.js');
const WEAPONS = [['knives', 3], ['aura', 3], ['bolt', 1], ['trail', 1], ['traps', 3], ['ward', 3]];
const start = Room.prototype.start;
Room.prototype.start = function startDuos() {
	start.call(this);
	for (const h of this.heroes.values()) {
		h.weapons = new Map(WEAPONS.map(([id, lvl]) => [id, { lvl, t: 0.3, oc: 0 }]));
		this.recalcMods(h); this.updateCombos(h);
	}
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
