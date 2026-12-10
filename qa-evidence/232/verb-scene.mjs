// #232 local stand (not for prod): a solo hero mid-run; at 1 s a level-up with an own weapon card, the Guard stands still
// so his stance bar is visible, at 9 s the run ends so the results show the verb line. No damage taken.
// APP=<app dir> PORT=... HORDE_RUNS_DIR=... node verb-scene.mjs
const APP = process.env.APP.replace(/\/?$/, '/');
const { Room } = await import(APP + 'server/game.js');
const { isNativeCard } = await import(APP + 'server/hero-verbs.js');
const grant = Room.prototype.grantOffer, start = Room.prototype.start, step = Room.prototype.step, choices = Room.prototype.makeChoices;
Room.prototype.start = function startScene() {
	start.call(this);
	this.time = Math.round(0.3 * this.runLength); this.t0 = this.time; this.phase = 0;
};
Room.prototype.makeChoices = function ownCard(h) {
	let out = choices.call(this, h);
	for (let i = 0; i < 80 && !out.some((c) => c.kind === 'weapon' && isNativeCard(h.hero, c.id) && !h.weapons.has(c.id)); i++) out = choices.call(this, h);
	return out;
};
Room.prototype.step = function stepScene(dt) {
	const h = [...this.heroes.values()][0];
	if (this.state === 'play' && h) {
		if (this.phase === 0 && this.time - this.t0 >= 1) { this.phase = 1; grant.call(this, h); }
		if (this.phase === 1 && this.time - this.t0 >= 9) { this.phase = 2; this.finish(false); }
	}
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
