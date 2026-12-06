// Server tick cost of #231 wave 1: 8 heroes, each holding all four wave-1 duos at level III (on a revision without them —
// the same eight parts at level 5), T s into the night, SECS s of play, fixed Math.random. Prints one JSON line:
// tick avg / p50 / p95 / p99 / max in ms and the run parameters.
// APP=<app dir> SEED=7 T=700 SECS=60 node pm/duo-wave1-perf.mjs
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const SEED = +(process.env.SEED ?? 7), T = +(process.env.T ?? 700), SECS = +(process.env.SECS ?? 60);
const { Room } = await import(APP + '/server/game.js');
const { TICK_HZ, DUOS } = await import(APP + '/public/shared/content.js');
let seed = SEED;
Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const PARTS = { thundermarks: ['spear', 'lightning'], nighthunter: ['sickle', 'traps'], icefortress: ['orbit', 'frost'], firestep: ['whip', 'trail'] };
const HEROES = ['knight', 'witch', 'ranger'];
const r = new Room('PERF', () => {});
for (let p = 1; p <= 8; p++) r.addPlayer(p, 'P' + p, HEROES[p % HEROES.length]);
r.start();
r.time = T;
r.grantOffer = () => {};
r.hurtPlayer = () => {};
for (const h of r.heroes.values()) {
	h.weapons = new Map();
	for (const [id, parts] of Object.entries(PARTS)) {
		if (DUOS[id]) h.weapons.set(id, { lvl: 3, t: Math.random(), parts: parts.map((x) => ({ id: x, lvl: 5, t: 0 })) });
		else for (const x of parts) h.weapons.set(x, { lvl: 5, t: Math.random() });
	}
	r.recalcMods(h);
}
const dt = 1 / TICK_HZ, times = [];
for (let i = 0; i < SECS * TICK_HZ; i++) {
	let k = 0;
	for (const h of r.heroes.values()) { const a = r.time * 0.4 + k++; h.input = { x: Math.cos(a), y: Math.sin(a) }; h.mx = Math.cos(a); h.my = Math.sin(a); }
	const t0 = performance.now();
	r.tick(dt);
	times.push(performance.now() - t0);
}
times.sort((a, b) => a - b);
const at = (q) => +times[Math.min(times.length - 1, Math.floor(times.length * q))].toFixed(3);
console.log(JSON.stringify({ duos: !!DUOS.thundermarks, heroes: 8, seed: SEED, t: T, secs: SECS, ticks: times.length, enemies: r.enemies.length,
	tick: { avg: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(3), p50: at(0.5), p95: at(0.95), p99: at(0.99), max: +times.at(-1).toFixed(3) } }));
