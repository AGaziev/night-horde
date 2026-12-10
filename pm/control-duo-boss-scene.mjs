// Local stand for #168 frames (not for prod): the real server of APP; every hero holds the control duo DUO at level LVL
// (parts at 5) from the start, a boss BOSS (default «Рогач») walks in 260 px away and a thin crowd keeps coming, so the
// frame shows the duo's strike landing on the boss among ordinary enemies. The boss stands 170 px to the right of the
// first hero and never dies; heroes take no damage.
// DUO=spectral LVL=3 PORT=3168 HORDE_RUNS_DIR=/tmp/horde-168 node pm/control-duo-boss-scene.mjs
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const { DUOS, enemyHpScale } = await import(APP + '/public/shared/content.js');
const DUO = process.env.DUO ?? 'spectral', LVL = +(process.env.LVL ?? 3), BOSS = process.env.BOSS ?? 'ram';
if (!DUOS[DUO]) throw new Error(`no duo ${DUO}`);

const start = Room.prototype.start;
Room.prototype.start = function startWithDuo() {
	start.call(this);
	this.time = 300;
	this.events.next = Infinity;
	this.nextEliteT = this.nextInvasionT = Infinity;
	this.bossAt = [];
	for (const h of this.heroes.values()) {
		h.weapons = new Map([[DUO, { lvl: LVL, t: 0.3, parts: DUOS[DUO].parts.map((id) => ({ id, lvl: 5, t: 0 })) }]]);
		this.recalcMods(h);
	}
	const a = this.heroes.get(1) ?? [...this.heroes.values()][0];
	const b = this.spawnBoss(BOSS, [a]);
	b.x = a.x + 260; b.y = a.y;
	b.maxHp = b.hp = 1e9;
	this.sceneBoss = b;
};
const step = Room.prototype.step;
Room.prototype.step = function stepScripted(dt) {
	const a = [...this.heroes.values()][0];
	if (a && this.state === 'play' && this.tickNo % 30 === 0 && this.enemies.length < 40) {
		for (let k = 0; k < 3; k++) {
			const e = this.spawnEnemy('ghoul', [a], enemyHpScale(this.nt, this.heroes.size)), ang = Math.random() * Math.PI * 2;
			e.x = a.x + Math.cos(ang) * 280; e.y = a.y + Math.sin(ang) * 280;
		}
	}
	if (this.sceneBoss && a) { this.sceneBoss.x = a.x + 170; this.sceneBoss.y = a.y - 10; this.sceneBoss.speed = 0; }
	if (this.sceneBoss) this.sceneBoss.hp = Math.max(this.sceneBoss.hp, this.sceneBoss.maxHp * 0.6);
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + '/server/server.js');
