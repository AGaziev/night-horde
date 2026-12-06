// Local stand for #324 (not for prod): «Капкан» on a phone, pm/tug-zones-scene.mjs (the fullest HUD: full left column,
// «Слаженность», every support line); COLUMN=plain keeps one weapon and one artifact, no items or embers (an ordinary
// column). APP=/path/to/app PORT=3324 HORDE_RUNS_DIR=/tmp/horde-trap-hint [COLUMN=plain] node pm/trap-hint-scene.mjs
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
await import('./tug-zones-scene.mjs');
if (process.env.COLUMN === 'plain') {
	const start = Room.prototype.start;
	Room.prototype.start = function startPlain() {
		start.call(this);
		for (const h of this.heroes.values()) {
			h.weapons = new Map([['whip', { lvl: 3, t: 0.3, oc: 0 }]]);
			h.passives = new Map([['might', 3]]);
			h.relics.clear();
			h.embers = {};
			h.victoryBanner = false;
			this.recalcMods(h); this.updateCombos(h); this.sendPassives(h); this.sendRelics(h); this.sendEmbers(h);
		}
	};
}
