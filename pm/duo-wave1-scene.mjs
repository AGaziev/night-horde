// Local stand for #231 wave 1 frames (not for prod): the real server of APP; every hero holds DUO at level LVL from the
// start, mid-night crowd from T s. ALLY=1 adds a scripted ally standing ALLY_X px to the right (arcs of «Громовые вешки»
// reach allies). SNIPERS=1 keeps two Snipers in the crowd («Ночной ловчий» hooks them first).
// DUO=thundermarks LVL=3 PORT=3043 HORDE_RUNS_DIR=/tmp/horde-duo node pm/duo-wave1-scene.mjs
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const { DUOS, ENEMIES, enemyHpScale } = await import(APP + '/public/shared/content.js');
const DUO = process.env.DUO ?? 'thundermarks', LVL = +(process.env.LVL ?? 3), T = +(process.env.T ?? 300);
const ALLY = process.env.ALLY === '1', ALLY_X = +(process.env.ALLY_X ?? 200), SNIPERS = process.env.SNIPERS === '1';
const CROWD = process.env.CROWD === '1'; // CROWD=1: six ghouls a second walk in from 260 px (an encirclement)
// BRUTES=1 (#436): three Громилы walk in from 220 px and two Плевуны keep their line — the hook pins the first, drags the others.
const BRUTES = process.env.BRUTES === '1';
if (!DUOS[DUO]) throw new Error(`no duo ${DUO}`);

const start = Room.prototype.start;
Room.prototype.start = function startWithDuo() {
	if (ALLY && !this.heroes.has(99)) this.addPlayer(99, 'Союзник', 'witch');
	start.call(this);
	this.time = T;
	this.events.next = Infinity;
	this.nextEliteT = this.nextInvasionT = Infinity;
	this.bossAt = [];
	for (const h of this.heroes.values()) {
		h.weapons = new Map([[DUO, { lvl: LVL, t: 0.3, parts: DUOS[DUO].parts.map((id) => ({ id, lvl: 5, t: 0 })) }]]);
		this.recalcMods(h);
	}
};
const step = Room.prototype.step;
Room.prototype.step = function stepScripted(dt) {
	const a = this.heroes.get(1), b = this.heroes.get(99);
	if (a && b && this.state === 'play') { b.x = a.x + ALLY_X; b.y = a.y + 40; b.lastPosT = this.time; b.offline = false; }
	if (a && SNIPERS && this.state === 'play' && this.tickNo % 60 === 0) {
		const snipers = this.enemies.filter((e) => !e.dead && e.def?.ai === 'sniper');
		for (let k = snipers.length; k < 2; k++) {
			const e = this.spawnEnemy('sniper', [a], 1);
			const ang = Math.random() * Math.PI * 2;
			e.x = a.x + Math.cos(ang) * 300; e.y = a.y + Math.sin(ang) * 300;
		}
	}
	if (a && BRUTES && this.state === 'play' && this.tickNo % 45 === 0) {
		for (const [type, n, d] of [['brute', 3, 220], ['spitter', 2, 300]]) {
			for (let k = this.enemies.filter((e) => !e.dead && e.def === ENEMIES[type]).length; k < n; k++) {
				const e = this.spawnEnemy(type, [a], 1), ang = Math.random() * Math.PI * 2;
				e.x = a.x + Math.cos(ang) * d; e.y = a.y + Math.sin(ang) * d;
			}
		}
	}
	if (a && CROWD && this.state === 'play' && this.tickNo % 30 === 0 && this.enemies.length < 120) {
		for (let k = 0; k < 6; k++) {
			const e = this.spawnEnemy('ghoul', [a], enemyHpScale(this.nt, this.heroes.size)), ang = Math.random() * Math.PI * 2;
			e.x = a.x + Math.cos(ang) * 260; e.y = a.y + Math.sin(ang) * 260;
		}
	}
	return step.call(this, dt);
};
Room.prototype.hurtPlayer = function noHurt() {};
Room.prototype.grantOffer = function noOffer() {};
await import(APP + '/server/server.js');
