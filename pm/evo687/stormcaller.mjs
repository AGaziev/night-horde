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
// #751. Keeps the pursuit close behind, sees how full the cloud is and dashes when a crowd is near.
const master = (o = {}) => { const run = kite(.9, 150); let last = -99, stood = -99; return v => {
	const [k, q, g] = v.extra ?? [], m = mass(v, 300), near = v.foes.filter(f => D(f) < 62).length, u = m ? unit(m) : null;
	let w = run(v), dash = near >= 4 && v.t - last > 3 && !(o.cloud && k && k[2] < 95);
	if (o.cloud && k && !k[3] && k[2] >= 95 && m?.n >= 6) { dash = true; w = { x: -u.x, y: -u.y }; }
	if (o.stand && m?.n >= 4 && near < 3 && (q || v.t - stood > 1)) { if (!q || q.length < (o.stand === true ? 9 : o.stand)) return { x: 0, y: 0 }; }
	if (q) stood = v.t;
	const s = o.stone && g && Array.from({ length: g.length / 6 }, (_, i) => g.slice(i * 6, i * 6 + 6)).find(a => !a[4]);
	if (s) { w = unit(rel(v, s[0], s[1])); for (const f of v.foes) if (D(f) < 50) w = add(w, unit(f), -.7); }
	if (dash) last = v.t;
	return { ...w, dash };
}; };
// #751. Long even legs away from the pursuit, then a stance until somebody is close. Leaves it by a step, next time by a dash.
const stroll = (leg = 2.8, rest = 3) => { let a = null, till = 0, stand = false, n = 0; return v => {
	const m = mass(v, 420), near = v.foes.filter(f => D(f) < 75).length;
	if (stand ? near >= 5 || v.t > till : v.t > till) {
		stand = !stand && a != null;
		till = v.t + (stand ? rest : leg);
		if (!stand) { const u = m ? unit({ x: -m.x, y: -m.y }) : { x: 1, y: 0 }, k = Math.round(Math.atan2(u.y, u.x) / (Math.PI / 4)) * Math.PI / 4; a = { x: Math.cos(k), y: Math.sin(k), dash: n++ % 2 === 0 && n > 1 }; }
	}
	if (stand) return { x: 0, y: 0 };
	const w = { ...a };
	a.dash = false;
	return w;
}; };
const scene = (cards, setup, think, o = {}) => ({ cards: ['teeth', 'special', ...cards], waves: true, hp: 900, setup, ...o,
	// The game loop swallows a drawing error and only writes it to the console: here it fails the scene.
	async play({ p, human, wait }) {
		const bad = [];
		p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) bad.push(m.text()); });
		await wait(500);
		await human(Number(process.env.MS) || (o.ms ?? 16000), think());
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
const K = 'stormcallerPet', F = 'stormcallerFarewell', L = 'stormcallerHold', S = 'stormcallerSnap', G = 'stormcallerArrow', T = 'stormcallerThird';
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
const of = o => () => master(o), whole = of({ cloud: true, stand: 6, stone: true });
export const scenes = {
	cloud: scene([K], night(230, 34), of({ cloud: true })), cloudLast: scene([K, F], night(230, 34), of({ cloud: true })), cloudCrowd: scene([K, F], night(290, 90, 1.4), of({ cloud: true })), cloudAway: scene([K, F], night(200, 26), away),
	cloudBoss: scene([K, F], boss, of({ cloud: true })), cloudAlone: scene([K], alone, duel, { waves: false, ms: 9000 }),
	hold: scene([L], night(260, 46, 1.2), of({ stand: true })), snap: scene([L, S], night(260, 46, 1.2), of({ stand: true })), snapAway: scene([L, S], night(200, 26), away),
	stroll: scene([L, S], night(230, 80, 2.5), stroll, { ally: 'witch', ms: 16500 }), strollCloud: scene([K, L, S], night(230, 80, 2.5), stroll, { ally: 'smith', ms: 16500 }),
	arrow: scene([G], night(200, 26), of({ stone: true })), third: scene([G, T], night(230, 34), of({ stone: true })), thirdAway: scene([G, T], night(200, 26), away),
	trio: scene([K, L, G, F], night(290, 46, 1.2), whole, { ally: 'witch', ms: 22000 }), trioSnap: scene([K, L, G, S], night(290, 46, 1.2), whole, { ally: 'stormcaller', ms: 20000 }),
	trioThird: scene([K, L, G, T], night(290, 46, 1.2), whole, { ally: 'witch', ms: 20000 }),
	boss: scene([K, L, G, F], boss, whole), shots: scene([K, L, G, F], spit, whole), none: scene([], night(200, 26), loop),
	// The server deals the hand itself: an evolution, then its development.
	offer: hand(['teeth', 'special', 'ratchet', 'teeth', 'special', 'ratchet', 'teeth'], K), offerNext: hand(['teeth', 'special', 'ratchet', 'teeth', 'special', 'ratchet', 'teeth', L, 'special', 'ratchet', 'teeth', 'special'], S),
	// A run saved with retired cards: its results still name them.
	old: { cards: ['teeth', 'special', 'stormcallerLeap', 'stormcallerRain', 'stormcallerTroika'], hp: 500, setup({ room }) { setTimeout(() => room.finish(false), 2500); }, async play({ wait, shot }) { await wait(7000); await shot('results'); } },
};

