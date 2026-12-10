// #125 local stand (not for prod): a solo hero 0.5 s into the run stands among one pinned enemy of each of the 16
// types (bosses included); no spawns, events, damage or level-ups. APP=<app dir> PORT=... HORDE_RUNS_DIR=... node battle-scene.mjs
const APP = process.env.APP.replace(/\/?$/, '/');
const { Room } = await import(APP + 'server/game.js');
const start = Room.prototype.start, step = Room.prototype.step;
// Rows relative to the hero: bosses on top, the horde below; x steps of 110 world units.
const ROWS = [
	[-200, ['boss', 'brood', 'ram', 'gunner']],
	[-70, ['twin', 'twinhalf', 'brute', 'shield']],
	[75, ['sniper', 'goldshade', 'bat', 'ghoul']],
	[185, ['wisp', 'skel', 'spitter', 'bloater']],
];
Room.prototype.start = function startScene() {
	const v = start.call(this);
	this.scene = { at: this.time, pins: null };
	this.spawn = () => {};
	this.nextEliteT = this.nextInvasionT = Infinity;
	this.peaks = [];
	this.bossIdx = this.bossAt?.length ?? 0;
	this.nextCaravanTry = Infinity;
	return v;
};
Room.prototype.step = function stepScene(dt) {
	const s = this.scene;
	if (s && this.state === 'play') {
		const alive = [...this.heroes.values()].filter((h) => h.st === 0), h = alive[0];
		if (!s.pins && h && this.time - s.at >= 0.5) {
			this.enemies = [];
			s.pins = [];
			for (const [dy, types] of ROWS) types.forEach((t, i) => {
				const x = h.x + (i - 1.5) * 110, y = h.y + dy;
				const e = this.spawnEnemy(t, alive, 1, [x, y]);
				e.hp = e.maxHp = 1e7; e.speed = 0;
				s.pins.push({ e, x, y });
			});
		}
		for (const p of s.pins ?? []) { p.e.x = p.x; p.e.y = p.y; p.e.shotT = 1e9; }
		for (const hh of this.heroes.values()) hh.offer = null;
	}
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
