// Local stand for #310 (not for prod): pm/final-hud-scene.mjs (SCENE=lord FULL=1 — the finale, the fullest left column)
// where the host goes down DOWN_AT s into the Lord's fight and stays down: nobody lifts him and the ray of dawn passes
// him by. OFFER=1 gives him a level-up and a queued one just before (the tallest downed panel).
// PORT=3310 HORDE_RUNS_DIR=/tmp/h310 [DOWN_AT=1] [OFFER=1] node pm/finale-down-scene.mjs
const APP = new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + 'server/game.js');
process.env.SCENE = 'lord';
process.env.FULL = '1';
const DOWN_AT = +(process.env.DOWN_AT ?? 1), grant = Room.prototype.grantOffer, step = Room.prototype.step;
Room.prototype.step = function stepDown(dt) {
	const f = this.fin, [host] = this.heroes.values();
	if (this.state === 'play' && host && !this.downDone && f?.fightAt > 0 && this.time - f.fightAt >= DOWN_AT) {
		this.downDone = true;
		if (process.env.OFFER) { grant.call(this, host); grant.call(this, host); }
		this.downHero(host);
	}
	return step.call(this, dt);
};
Room.prototype.updateRevive = function noLift() {};
Room.prototype.dawnRevive = function noRay() { return 0; };
await import('./final-hud-scene.mjs');
