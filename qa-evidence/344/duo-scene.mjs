// #344 local stand (not for prod): a solo hero with two older duos («Шаровая молния», «Коктейль») and Серп 5 + Капканы 5,
// mid-run; 1 s after the start one level-up is granted. No damage, no other level-ups.
// APP=<app dir> PORT=... HORDE_RUNS_DIR=... node duo-scene.mjs
const APP = process.env.APP.replace(/\/?$/, '/');
const { Room } = await import(APP + 'server/game.js');
const { DUOS } = await import(APP + 'public/shared/content.js');
const grant = Room.prototype.grantOffer, start = Room.prototype.start, step = Room.prototype.step;
const duo = (id) => ({ lvl: 1, t: 0.3, parts: DUOS[id].parts.map((p) => ({ id: p, lvl: 5, t: 0.3 })) });
Room.prototype.start = function startScene() {
	start.call(this);
	this.t0 = this.time; this.phase = 0;
	this.time = Math.round(0.6 * this.runLength); this.t0 = this.time;
	const h = [...this.heroes.values()][0];
	h.weapons = new Map([['orb', duo('orb')], ['molotov', duo('molotov')], ['sickle', { lvl: 5, t: 0.3 }], ['traps', { lvl: 5, t: 0.3 }]]);
	for (const p of ['bolt', 'lightning', 'bomb', 'flask']) h.fused.add(p);
	this.recalcMods(h); this.updateCombos(h);
};
Room.prototype.step = function stepScene(dt) {
	const h = [...this.heroes.values()][0];
	if (this.state === 'play' && h && this.phase === 0 && this.time - this.t0 >= 1) { this.phase = 1; grant.call(this, h); }
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
