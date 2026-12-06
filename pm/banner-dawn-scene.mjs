// Local stand for #313 (not for prod): pm/finale-trap-scene.mjs (the finale, «Капкан» on the first hero) where the first
// hero carries «Рассветная метка» ×3. DAWN=after (default): the mark comes DAWN_DELAY s after he is caught, while the
// «Капкан!» banner is up; DAWN=before: he has it from the start of the Lord's fight. The trap rusts after RUST s.
// PORT=3313 HORDE_RUNS_DIR=/tmp/h313 [DAWN=after|before] [DAWN_DELAY=0.4] node pm/banner-dawn-scene.mjs
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const MODE = process.env.DAWN ?? 'after', DELAY = +(process.env.DAWN_DELAY ?? 0.4), RUST = +(process.env.RUST ?? 8);
const trapHero = Room.prototype.trapHero;
Room.prototype.trapHero = function longTrap(h) {
	const r = trapHero.call(this, h);
	if (h.trap) { h.trap.until = this.time + RUST; this.caughtAt ??= this.time; }
	return r;
};
const step = Room.prototype.step;
Room.prototype.step = function stepDawn(dt) {
	const h = this.heroes.get(1), f = this.fin;
	const on = MODE === 'before' ? f?.fightAt > 0 && this.time >= f.fightAt : this.caughtAt !== undefined && this.time >= this.caughtAt + DELAY;
	if (h && on && this.state === 'play') for (let i = 0; i < 3 && (!(h.dawnT > this.time + 2) || h.dawnN < 3); i++) this.dawnMark(h);
	return step.call(this, dt);
};
await import('./finale-trap-scene.mjs');
