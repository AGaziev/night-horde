// Issue #150: local visual check of «Уголёк» (not for prod) — the real server, every run starts at START s with a fixed build.
// APP=<app dir, default ../app> PORT=4650 HORDE_RUNS_DIR=/tmp/ember START=600 WEAPONS=whip:5 PASSIVES=ember:5 node pm/ember-visual.mjs
// OFFER=ember: a level-up offer with that artifact right at the start (the card text); without it no experience is
// granted, so no level-up window covers the fight. Heroes cannot die.
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const list = (v) => (v ?? '').split(',').filter(Boolean).map((s) => s.split(':')).map(([id, l]) => [id, +l || 1]);
const WEAPONS = list(process.env.WEAPONS ?? 'whip:5'), PASSIVES = list(process.env.PASSIVES ?? 'ember:5');

const start = Room.prototype.start;
Room.prototype.start = function startLate() {
	start.call(this);
	this.time = +(process.env.START ?? 600);
	this.events.next = Infinity;
	this.nextEliteT = this.nextInvasionT = Infinity;
	this.bossAt = [];
	if (!process.env.OFFER) this.addXp = () => {}; // no level-up windows over the fight frame
	for (const h of this.heroes.values()) {
		h.weapons = new Map(WEAPONS.map(([id, lvl]) => [id, { lvl, t: 0.3 }]));
		h.passives = new Map(PASSIVES.filter(([id]) => id !== process.env.OFFER));
		this.recalcMods(h);
		this.updateCombos?.(h);
		if (process.env.OFFER) {
			const lvl = PASSIVES.find(([id]) => id === process.env.OFFER)?.[1] ?? 1;
			h.passives.set(process.env.OFFER, lvl - 1);
			if (lvl === 1) h.passives.delete(process.env.OFFER);
			this.recalcMods(h);
			// Re-roll the offer until it shows the artifact (a fixed card for the screenshot).
			for (let i = 0; i < 400; i++) {
				h.offer = this.makeChoices(h);
				if (h.offer.choices?.some((c) => c.id === process.env.OFFER) || h.offer.some?.((c) => c.id === process.env.OFFER)) break;
			}
			this.sendOffer(h);
		}
	}
};
const step = Room.prototype.step;
Room.prototype.step = function stepImmortal(dt) {
	for (const h of this.heroes?.values() ?? []) if (h.st === 0) h.hp = h.maxHp;
	return step.call(this, dt);
};
await import(APP + '/server/server.js');
