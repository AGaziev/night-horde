// Local stand for Issue #192 (not for prod): the real server; at the start the host stays in place and every other hero
// stands far to the east (EAST px, a few px apart in y), off the host's screen; no damage, no level-up cards.
// PORT=3192 HORDE_RUNS_DIR=/tmp/h192 [EAST=1600] [SPREAD=8] node pm/edge-labels-scene.mjs
const APP = new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + 'server/game.js');
const EAST = +(process.env.EAST ?? 1600), SPREAD = +(process.env.SPREAD ?? 8);
const start = Room.prototype.start;
Room.prototype.start = function startApart() {
	start.call(this);
	const [host, ...rest] = this.heroes.values();
	rest.forEach((h, i) => { h.x = host.x + EAST; h.y = host.y + i * SPREAD; h.moveEpoch = (h.moveEpoch ?? 0) + 1; h.lastPosT = this.time; });
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
