// #208 «Полночный вальс»: the finale alone, many times — how a fight with the Lord goes for a given team strength and
// dodging skill, on the real server code of APP (default ../app; pass the v43 baseline's app to compare).
// Every run starts 0.5 s before the prelude with weaponless heroes (hp ×HP_MUL for the artifacts of a late run); the
// team's damage is scripted: the Lord takes DPS per second from every living hero through hurtEnemy (his windows and
// phase floors apply), DPS = his hp / KILL s split among the heroes. The heroes move with pm/finale-dancer.mjs.
//   APP=.. MODE=lunch|night node pm/finale-waltz-bench.mjs <players> <runs> <strong|human> <KILL seconds> [K0]
// Prints one JSON line per run and a summary line (prefixed «#»).
const APP = process.env.APP ?? new URL('../app/', import.meta.url).pathname;
const { Room } = await import(APP + '/server/game.js');
const C = await import(APP + '/public/shared/content.js');
const { mapSpeedAt } = await import(APP + '/public/shared/maps.js').catch(() => ({ mapSpeedAt: () => 1 }));
const { dance } = await import('./finale-dancer.mjs');
const { TICK_HZ, FINALE } = C;
const MODE = process.env.MODE ?? 'lunch', HP_MUL = +(process.env.HP_MUL ?? 1.6);
// Calibration knobs (this process only): PCT=k scales every strike's share; REST=k the darkness pools' bite.
if (process.env.PCT && FINALE.atk) for (const a of Object.values(FINALE.atk)) if (a.pct) a.pct *= +process.env.PCT;
if (process.env.REST && FINALE.atk?.pincer) FINALE.atk.pincer.restPct *= +process.env.REST;
const [nS = '1', runsS = '20', skillName = 'strong', killS = '29', k0S = '0'] = process.argv.slice(2);
// MISS / REACT / EVERY override the skill's misread share, reaction and re-plan period (a sweep over players' skill).
const { SKILLS } = await import('./finale-dancer.mjs');
const skill = { ...SKILLS[skillName], ...(process.env.MISS ? { miss: +process.env.MISS } : {}), ...(process.env.REACT ? { react: +process.env.REACT } : {}),
	...(process.env.EVERY ? { every: +process.env.EVERY } : {}) };
const N = +nS, RUNS = +runsS, KILL = +killS, K0 = +k0S;
const HEROES = ['ranger', 'witch', 'knight', 'herald', 'smith', 'stormcaller', 'alchemist', 'spearmaiden'];
const dt = 1 / TICK_HZ;
const med = (v) => (v.length ? v.slice().sort((a, b) => a - b)[v.length >> 1] : null);
const out = [];
for (let k = K0; k < K0 + RUNS; k++) {
	const r = new Room('BEN' + k, () => {});
	r.setMode(MODE);
	for (let i = 0; i < N; i++) r.addPlayer(i + 1, 'P' + (i + 1), HEROES[(k + i) % HEROES.length]);
	r.start();
	r.events.next = Infinity;
	for (const h of r.heroes.values()) { h.weapons = new Map(); h.maxHp = h.hp = Math.round(h.maxHp * HP_MUL); }
	r.bossIdx = r.bossAt.length - 1;
	r.time = r.finPlan.pre - 0.5;
	r.nextEliteT = r.nextInvasionT = Infinity;
	const state = new Map();
	let dps = 0, minHp = Infinity;
	const hitsBy = {};
	const hurt = r.hurtPlayer.bind(r);
	r.hurtPlayer = (h, dmg, from, ...rest) => {
		const L = r.fin?.lord;
		if (L) {
			hitsBy[from] = (hitsBy[from] ?? 0) + 1;
			// TRACE=1: every hit with the hero's distance to him and to the wall (stderr).
			if (process.env.TRACE) console.error(k, (r.time - r.fin.fightAt).toFixed(1), from, Math.round(dmg), 'hp', Math.round(h.hp), '/', h.maxHp,
				'toLord', Math.round(Math.hypot(h.x - L.x, h.y - L.y)), 'toWall', Math.round(r.fin.r - Math.hypot(h.x - r.fin.cx, h.y - r.fin.cy)));
		}
		return hurt(h, dmg, from, ...rest);
	};
	for (let i = 0; i < 200 * TICK_HZ && r.state === 'play'; i++) {
		for (const h of r.heroes.values()) while (h.offer) r.handle(h.pid, { t: 'skip' });
		const L = r.fin?.lord;
		if (L && !L.dead) {
			if (!dps) dps = L.maxHp / KILL;
			const alive = [...r.heroes.values()].filter((h) => h.st === 0);
			if (r.time >= L.immuneT) for (const h of alive) r.hurtEnemy(L, (dps / N) * dt, h);
			for (const h of alive) {
				minHp = Math.min(minHp, h.hp / h.maxHp);
				const v = dance(r, h, skill, state, FINALE, (x, y) => mapSpeedAt(r.runMap, x, y));
				if (!v) continue;
				const sp = h.speed * h.mods.speedMul * mapSpeedAt(r.runMap, h.x, h.y) * dt;
				r.handle(h.pid, { t: 'pos', x: h.x + v[0] * sp, y: h.y + v[1] * sp, fx: v[0] || 1, fy: v[1] });
			}
		} else {
			// Prelude: walk to the middle of the closing ring with the group; the fight starts at full hp.
			for (const h of r.heroes.values()) {
				h.hp = h.maxHp;
				h.iframes = 1;
				if (h.st !== 0 || !r.fin) continue;
				const dx = r.fin.cx - h.x, dy = r.fin.cy - h.y, d = Math.hypot(dx, dy);
				if (d < 60) continue;
				const sp = h.speed * h.mods.speedMul * dt;
				r.handle(h.pid, { t: 'pos', x: h.x + (dx / d) * sp, y: h.y + (dy / d) * sp, fx: dx / d, fy: dy / d });
			}
		}
		r.tick(dt);
	}
	const F = r.lastLog?.finale ?? r.runLog?.fin;
	const taken = Object.values(F?.taken ?? {}).reduce((a, b) => a + b, 0);
	const downs = Object.values(F?.downs ?? {}).reduce((a, b) => a + b, 0);
	const hits = Object.values(hitsBy).reduce((a, b) => a + b, 0);
	const row = { k, n: N, grade: r.grade ?? 0, sec: F?.sec ?? null, hpLeft: F?.hpLeft ?? null, hits, hitsBy, downs, minHp: Math.round(minHp * 100) / 100,
		takenPerHero: Math.round(taken / N), combos: F?.combos ?? null, crash: F?.crash ?? null, midnight: F?.midnight ?? null, phases: F?.phases ?? [],
		window: F?.window?.sec ?? null, near: F?.window?.near ? Object.values(F.window.near).reduce((a, b) => a + b, 0) / N : null,
		trap: F?.trap ?? null, dawn: F?.dawn ?? null, atk: F?.atk ?? null };
	out.push(row);
	console.log(JSON.stringify(row));
}
const pct = (a) => Math.round((a / out.length) * 100) + '%';
const killed = out.filter((o) => o.grade === 2), fell = out.filter((o) => o.grade === 0), dawn = out.filter((o) => o.grade === 1);
const perHero = out.map((o) => o.hits / N);
console.log(`# ${MODE} n=${N} ${skillName}${process.env.MISS ? ' miss ' + process.env.MISS : ''} kill=${KILL}s runs=${out.length}: killed ${pct(killed.length)}, dawn ${pct(dawn.length)}, fell ${pct(fell.length)}; `
	+ `fight sec med ${med(killed.map((o) => o.sec))} (p25 ${killed.length ? killed.map((o) => o.sec).sort((a, b) => a - b)[Math.floor(killed.length / 4)] : '—'}); `
	+ `hits per hero med ${med(perHero)} (mean ${(perHero.reduce((a, b) => a + b, 0) / out.length).toFixed(1)}); downs per run ${(out.reduce((a, o) => a + o.downs, 0) / out.length).toFixed(2)}; `
	+ `runs with a down ${pct(out.filter((o) => o.downs > 0).length)}; min hp med ${med(out.map((o) => o.minHp))}`);
