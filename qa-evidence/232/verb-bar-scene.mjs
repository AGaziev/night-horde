// #232 local stand (not for prod): an empty arena, the verb of SCENE_HERO driven through its states for the screenshots:
// 3 s — half charged, 10 s — full, 17 s — fired by the real mechanic (Страж: an enemy steps up and the 12th own hit
// strikes «Удар у ворот»; Звонарь: the full bell tolls by itself). Ведьма: the shots script walks her, the double trails behind.
// APP=<app dir> PORT=... HORDE_RUNS_DIR=... SCENE_HERO=knight|herald|witch node verb-bar-scene.mjs
const APP = process.env.APP.replace(/\/?$/, '/'), HERO = process.env.SCENE_HERO;
const { Room } = await import(APP + 'server/game.js');
const { HERO_VERBS } = await import(APP + 'public/shared/content.js');
const add = Room.prototype.addPlayer, start = Room.prototype.start, step = Room.prototype.step;
Room.prototype.addPlayer = function forceHero(pid, name, hero, unlocked, ...rest) { return add.call(this, pid, name, HERO, null, ...rest); }; // the stand: any hero
Room.prototype.start = function startScene() {
	start.call(this);
	this.spawn = () => {};
	this.enemies.length = 0;
	this.nextEliteT = this.nextInvasionT = Infinity;
	this.peaks = [];
	this.t0 = this.time; this.phase = 0;
};
Room.prototype.step = function stepScene(dt) {
	const h = [...this.heroes.values()][0];
	if (this.state === 'play' && h) {
		const t = this.time - this.t0, v = h.verb, K = HERO_VERBS.knight, B = HERO_VERBS.herald;
		if (HERO === 'knight') {
			h.movedT = Math.min(h.movedT, this.time - 1); // stands: the stance holds
			if (this.phase === 0 && t >= 3) { this.phase = 1; v.firm = Math.round((K.firm - 1) / 2); }
			if (this.phase === 1 && t >= 10) { this.phase = 2; v.firm = K.firm - 1; }
			if (this.phase === 2 && t >= 17) {
				this.phase = 3;
				const e = this.spawnEnemy('brute', [h], 50);
				Object.assign(e, { x: h.x + 45, y: h.y, speed: 0, dmg: 0 });
				h.weapons.get('whip').t = 0;
			}
		} else if (process.env.SCENE_BELL) { // CEO check: 30 at 3 s, 39 at 10 s, 40 at 17 s (held until the dash tolls it)
			if (this.phase === 0 && t >= 3) { this.phase = 1; v.bell = 30; }
			if (this.phase === 1 && t >= 10) { this.phase = 2; v.bell = 39; }
			if (this.phase === 2 && t >= 17) { this.phase = 3; v.bell = B.max; h.hp = h.maxHp - 30; }
			if (this.phase === 3 && v.bell >= B.max) v.fullAt = this.time;
		} else if (HERO === 'herald') {
			if (this.phase === 0 && t >= 3) { this.phase = 1; v.bell = B.max / 2; }
			if (this.phase === 1 && t >= 10) { this.phase = 2; v.bell = B.max; v.fullAt = this.time; }
			if (this.phase === 2 && t >= 17) { this.phase = 3; v.fullAt = this.time - B.auto; } // tolls on the next tick
			if (this.phase < 3) v.fullAt = Math.max(v.fullAt, this.time - 1);
		}
	}
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + 'server/server.js');
