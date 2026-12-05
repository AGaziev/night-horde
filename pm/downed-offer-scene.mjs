// Local stand for Issue #225 (not for prod): the real server; the host's allies stand far to the east (they do not
// lift him by themselves). DOWN_AT s into the run the host gets a level-up (and one more queued), a second later he is
// down; UP_AT s an ally comes to him and lifts him. No damage otherwise, no other level-up cards.
// PORT=3225 HORDE_RUNS_DIR=/tmp/h225 [DOWN_AT=2] [UP_AT=14] node pm/downed-offer-scene.mjs
const APP = new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + 'server/game.js');
const DOWN_AT = +(process.env.DOWN_AT ?? 2), UP_AT = +(process.env.UP_AT ?? 14);
const grant = Room.prototype.grantOffer, start = Room.prototype.start, step = Room.prototype.step;
Room.prototype.start = function startApart() {
	start.call(this);
	this.t0 = this.time; this.phase = 0;
	const [host, ...rest] = this.heroes.values();
	rest.forEach((h, i) => { h.x = host.x + 1600; h.y = host.y + i * 40; h.moveEpoch = (h.moveEpoch ?? 0) + 1; h.lastPosT = this.time; });
};
Room.prototype.step = function stepScripted(dt) {
	const t = this.time - (this.t0 ?? this.time), [host, ally] = this.heroes.values();
	if (this.state === 'play' && host) {
		if (this.phase === 0 && t >= DOWN_AT) { this.phase = 1; grant.call(this, host); grant.call(this, host); }
		else if (this.phase === 1 && t >= DOWN_AT + 1) { this.phase = 2; this.downHero(host); }
		else if (this.phase === 2 && t >= UP_AT && ally) { this.phase = 3; ally.x = host.x + 20; ally.y = host.y; ally.moveEpoch = (ally.moveEpoch ?? 0) + 1; ally.lastPosT = this.time; }
	}
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
