// Local stand for Issue #200 (not for prod): the real server; every hero starts with a support record (marks, healing,
// block, control) and the party with «Слаженность» +8%, so both HUD lines show; no damage, no level-up cards.
// SCENE=boss starts 1 s before the first boss. PORT=3200 HORDE_RUNS_DIR=/tmp/h200 node pm/hud-hints-scene.mjs
const APP = new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + 'server/game.js');
const start = Room.prototype.start;
Room.prototype.start = function startSupported() {
	start.call(this);
	if (process.env.SCENE === 'boss') { this.time = this.bossAt[0] - 1; this.events.next = Infinity; this.nextEliteT = this.nextInvasionT = Infinity; }
	for (const h of this.heroes.values()) Object.assign(h.support, { healing: 420, blocked: 1250, control: 37, allyDamage: 980 });
	this.synergy = 0.08;
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
