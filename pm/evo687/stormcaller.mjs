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
export const kite = (k = .8, near = 190) => { let side = 1, till = 0; return v => {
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
// #694. Runs from the pursuit, then turns around it for a while, then runs straight again. Knows nothing of the cards,
// so the same person can play the old move and the new one.
const loop = (straight = 2.4, round = 1.9) => { let side = 1, till = 0, bend = false, a = 0; return v => {
	const m = mass(v, 320), near = v.foes.filter(f => D(f) < 60);
	if (!m) return { x: Math.cos(v.t * .8), y: Math.sin(v.t * .8) };
	const u = unit(m);
	if (v.t > till) { bend = !bend; till = v.t + (bend ? round : straight); if (bend) side = -side; else a = Math.atan2(-u.y, -u.x) + side * .5; }
	let g = bend ? add({ x: -u.y * side, y: u.x * side }, u, D(m) > 150 ? .35 : -.45) : { x: Math.cos(a), y: Math.sin(a) };
	for (const f of near) g = add(g, unit(f), -.8);
	return { ...g, dash: near.length >= 4 };
}; };
const skip = loop;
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
// #699. Nobody but the boss: the whole shot goes into it.
const alone = x => { x.room.time = 300; const b = x.room.spawnEnemy('ram', [x.h], .5, [x.h.x + 330, x.h.y]); b.hp = b.maxHp = 9000; };
// #699. The cloud belongs to the companion, who walks round her own place: how much of it the other one has to see.
export const guest = x => {
	const { room, ally } = x, tick = room.tick, at = { x: x.h.x + 170, y: x.h.y - 40 };
	night(230, 34)(x);
	ally.arsenal = x.gearOf(['teeth', 'special', K]);
	ally.maxHp = ally.hp = 5000;
	room.tick = function (dt) {
		const a = room.time * 1.1;
		ally.x = at.x + Math.cos(a) * 145; ally.y = at.y + Math.sin(a) * 145; ally.movedT = room.time;
		return tick.call(this, dt);
	};
};
const duel = () => v => { const m = mass(v, 900); if (!m) return { x: 0, y: 0 }; const u = unit(m); return add({ x: -u.y, y: u.x }, u, D(m) > 190 ? 1.2 : -.9); };
const spit = x => { night(240, 14)(x); for (let i = 0; i < 6; i++) x.spawn(300, -200 + i * 80, 'spitter', 3); };
const B = 'stormcallerLeap', S = 'stormcallerRelay', K = 'stormcallerCloud', R = 'stormcallerRain', T = 'stormcallerTroika', Q = 'stormcallerQueue';
const hand = (cards, wanted) => ({ cards, hp: 500, setup({ room, h, spawn, smithyReward }) {
	for (let i = 0; i < 14; i++) spawn(220 + 34 * (i % 5), -120 + 60 * Math.floor(i / 5), i % 2 ? 'ghoul' : 'skel', 3);
	h.level = cards.length + 2;
	for (let seed = 1; seed < 500; seed++) {
		h.forgeSeed = seed;
		h.forgeRejects = 0;
		h.smithyChoice = null;
		smithyReward(room, h, 'level');
		if (h.smithyChoice.options.includes(wanted)) return;
	}
	throw Error('no hand with ' + wanted);
}, async play({ p, wait, shot }) { await wait(900); await p.keyboard.press('KeyR'); await wait(1200); await shot('hand'); } });
export const scenes = {
	leap: scene([B], night(200, 26), loop), leapAway: scene([B], night(200, 26), away), leapEarly: scene([B], night(95, 14), kite), leapShots: scene([B], spit, loop),
	relay: scene([B, S], night(230, 30), loop), relayAway: scene([B, S], night(230, 30), away),
	cloud: scene([K], night(200, 26), shade), cloudAway: scene([K], night(200, 26), away), cloudEarly: scene([K], night(95, 14), kite),
	// #699. Feeds it to the full and lingers, so the shots of every fatness get on the record.
	cloudWalk: scene([K], night(230, 34), () => shade(13)), cloudBoss: scene([K], boss, () => shade(13)),
	cloudAlone: scene([K], alone, duel, { waves: false, ms: 9000 }),
	rain: scene([K, R], night(230, 30), shade), rainAway: scene([K, R], night(230, 30), away),
	troika: scene([T], night(200, 26), gates), troikaAway: scene([T], night(200, 26), away), troikaEarly: scene([T], night(95, 14), gates),
	queue: scene([T, Q], night(230, 30), gates), queueAway: scene([T, Q], night(230, 30), away),
	trio: scene([B, K, T, Q], night(290, 46, 1.2), all, { ally: 'witch', ms: 22000 }), trioRelay: scene([B, S, K, T], night(290, 46, 1.2), all, { ally: 'stormcaller', ms: 20000 }),
	trioRain: scene([B, K, R, T], night(290, 46, 1.2), all, { ally: 'witch', ms: 20000 }),
	boss: scene([B, K, T, Q], boss, all), none: scene([], night(200, 26), skip),
	// The server deals the hand itself: an evolution, then its development.
	offer: hand(['teeth', 'special', 'ratchet', 'teeth', 'special', 'ratchet', 'teeth'], B), offerNext: hand(['teeth', 'special', 'ratchet', 'teeth', 'special', 'ratchet', 'teeth', B, 'special', 'ratchet', 'teeth', 'special'], S),
	// A run saved with the retired pair: its results still name both cards.
	old: { cards: ['teeth', 'special', 'stormcallerBow', 'stormcallerSparrows'], hp: 500, setup({ room }) { setTimeout(() => room.finish(false), 2500); }, async play({ wait, shot }) { await wait(7000); await shot('results'); } },
};

