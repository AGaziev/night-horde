// Fights of the storm caller for #687. human() sees only the screen and decides every 180 ms.
const D = a => Math.hypot(a.x, a.y);
const unit = a => { const l = D(a) || 1; return { x: a.x / l, y: a.y / l }; };
const add = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const rel = (v, x, y) => ({ x: x - v.me.x, y: y - v.me.y });
const mass = (v, r = 330) => { let x = 0, y = 0, n = 0; for (const f of v.foes) if (D(f) < r) { x += f.x; y += f.y; n++; } return n ? { x: x / n, y: y / n, n } : null; };
// The minute of the run comes with the crowd that is already on her heels by then.
const night = (at, n, hp = 1, extra) => x => {
	const { room, spawn } = x;
	room.bossAt = []; room.time = at; room.addXp = () => {};
	room.events.next = room.nextEliteT = room.nextInvasionT = Infinity;
	const kinds = at < 170 ? ['ghoul', 'bat', 'ghoul', 'bat', 'wisp'] : at < 270 ? ['ghoul', 'skel', 'ghoul', 'wisp', 'ghoul', 'skel', 'bat'] : ['skel', 'ghoul', 'skel', 'bat', 'skel', 'wisp', 'brute'];
	for (let i = 0; i < n; i++) { const a = i * 2.4, r = 230 + (i * 53) % 260; spawn(Math.cos(a) * r, Math.sin(a) * r, kinds[i % kinds.length], hp); }
	extra?.(x);
};
// Keeps the crowd behind and circles it, the way people run in this game.
const kite = (k = .8, near = 190) => { let side = 1, till = 0; return v => {
	const m = mass(v, 420);
	if (!m) return { x: Math.cos(v.t), y: Math.sin(v.t) };
	if (v.t > till) { till = v.t + 2.2; side = -side; }
	const u = unit(m), close = v.foes.filter(f => D(f) < 70);
	let g = add({ x: -u.y * side, y: u.x * side }, u, D(m) > near ? .25 : -k);
	for (const f of close) g = add(g, unit(f), -.9);
	return { ...g, dash: close.length >= 4 };
}; };
// Has never read the card: runs away from the crowd, dashes when it hurts.
const away = () => { let a = null; return v => {
	const m = mass(v, 300), c = v.foes.filter(f => D(f) < 80).length;
	if (!a || v.t > a.till || c > 2) { const u = m ? unit({ x: -m.x, y: -m.y }) : { x: 1, y: 0 }; a = { ...u, till: v.t + .9 }; }
	return { x: a.x, y: a.y, dash: c >= 3 };
}; };
// Lets the pursuit string out behind, then swerves across it.
const skip = () => { const run = kite(1.1, 130); let k = 1, till = 0, turn = 0; return v => {
	const q = v.extra?.[0], m = mass(v, 260);
	if (!q || !m || m.n < 2) return run(v);
	const u = unit(m), side = { x: -u.y, y: u.x };
	const behind = v.foes.filter(f => D(f) < 250 && (f.x * u.x + f.y * u.y) > 25).length;
	if (v.t > till && behind >= 3 && v.t > turn) { till = v.t + .7; turn = v.t + 1.6; k = -k; }
	const g = v.t < till ? add({ x: side.x * k, y: side.y * k }, u, -.25) : add({ x: -u.x, y: -u.y }, side, .2 * k);
	return { ...g, dash: v.foes.filter(f => D(f) < 60).length >= 4 };
}; };
// Hugs the near rim while they pour in, leaves when the belly looks good.
const shade = (want = 5) => { const run = kite(.9, 150); return v => {
	const q = v.extra?.[1]; if (!q) return run(v);
	const p = rel(v, q[0], q[1]), m = mass(v, 330), n = q[2], load = q[3];
	const out = m ? unit(add(unit(p), unit(m))) : unit(p);
	if ((load && m && m.n >= 2 && D(m) < 170) || n >= want) return { x: -out.x, y: -out.y };
	const rim = add(p, out, -78), g = D(rim) < 18 ? { x: 0, y: 0 } : unit(rim);
	const near = v.foes.filter(f => D(f) < 55);
	let w = g; for (const f of near) w = add(w, unit(f), -.8);
	return { ...w, dash: near.length >= 3 };
}; };
// Turns into every gate that stands clear.
const gates = () => { const run = kite(1, 150); return v => {
	const g = v.extra?.[2]?.[0]; if (!g || g[3]) return run(v);
	const p = rel(v, g[0], g[1]); let w = unit(p);
	for (const f of v.foes) if (D(f) < 60) w = add(w, unit(f), -.7);
	return w;
}; };
// All three: whatever is on offer first, a gate before the shade.
const all = () => { const s = shade(4), g = gates(), r = skip(); return v => (v.extra?.[2]?.[0] && !v.extra[2][0][3] ? g(v) : v.extra?.[1] && v.extra[1][2] >= 2 ? s(v) : r(v)); };
const scene = (cards, setup, think, o = {}) => ({ cards: ['teeth', 'special', ...cards], waves: true, hp: 900, setup, ...o,
	// The game loop swallows a drawing error and only writes it to the console: here it fails the scene.
	async play({ p, human, wait }) {
		const bad = [];
		p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) bad.push(m.text()); });
		await wait(500);
		await human(o.ms ?? 16000, think());
		if (bad.length) throw new Error(bad.length + ' x ' + bad[0]);
	} });
const boss = x => { night(300, 10)(x); const b = x.room.spawnEnemy('ram', [x.h], .5, [x.h.x + 330, x.h.y]); b.hp = b.maxHp = 9000; };
const spit = x => { night(240, 14)(x); for (let i = 0; i < 6; i++) x.spawn(300, -200 + i * 80, 'spitter', 3); };
const B = 'stormcallerBow', S = 'stormcallerSparrows', K = 'stormcallerCloud', R = 'stormcallerRain', T = 'stormcallerTroika', Q = 'stormcallerQueue';
export const scenes = {
	rope: scene([B], night(200, 26), skip), ropeAway: scene([B], night(200, 26), away), ropeEarly: scene([B], night(95, 14), kite), ropeShots: scene([B], spit, skip),
	birds: scene([B, S], night(230, 30), skip), birdsAway: scene([B, S], night(230, 30), away),
	cloud: scene([K], night(200, 26), shade), cloudAway: scene([K], night(200, 26), away), cloudEarly: scene([K], night(95, 14), kite),
	rain: scene([K, R], night(230, 30), shade), rainAway: scene([K, R], night(230, 30), away),
	troika: scene([T], night(200, 26), gates), troikaAway: scene([T], night(200, 26), away), troikaEarly: scene([T], night(95, 14), gates),
	queue: scene([T, Q], night(230, 30), gates), queueAway: scene([T, Q], night(230, 30), away),
	trio: scene([B, K, T, Q], night(290, 46, 1.2), all, { ally: 'witch', ms: 22000 }), trioBirds: scene([B, S, K, T], night(290, 46, 1.2), all, { ally: 'stormcaller', ms: 20000 }),
	trioRain: scene([B, K, R, T], night(290, 46, 1.2), all, { ally: 'witch', ms: 20000 }),
	boss: scene([B, K, T, Q], boss, all), none: scene([], night(200, 26), skip),
};

