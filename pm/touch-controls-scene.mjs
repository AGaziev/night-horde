// Local stand for Issue #193 (not for prod): the real server; every hero starts with the «Теневой якорь» item (its
// button shows next to «Рывок») and takes no damage, no level-up cards.
// PORT=3193 HORDE_RUNS_DIR=/tmp/h193 node pm/touch-controls-scene.mjs
const APP = new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + 'server/game.js');
const start = Room.prototype.start;
Room.prototype.start = function startWithItem() {
	start.call(this);
	for (const h of this.heroes.values()) { h.relics.add('anchor'); this.recalcMods(h); this.sendRelics(h); }
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
