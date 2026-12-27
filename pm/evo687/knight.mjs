// Fights of the knight for #687. A plausible deck, real waves, eight keys and eyes that open every 180 ms.
const D = Math.hypot;
const crowd = (v, r = 280) => {
	let x = 0, y = 0, d0 = 999, close = 0, n = 0;
	for (const f of v.foes) { const d = D(f.x, f.y) || 1; d0 = Math.min(d0, d); close += d < 65; if (d > r) continue; const w = 1 / (d + 40); x += f.x / d * w; y += f.y / d * w; n++; }
	const l = D(x, y) || 1; return { x: x / l, y: y / l, d0, close, n };
};
const cardinal = (x, y) => (Math.abs(x) > Math.abs(y) ? { x: Math.sign(x), y: 0 } : { x: 0, y: Math.sign(y) });
// Never read a card: just runs, dashes when touched, now and then stops to look round.
export const run = () => { let i = 0; return v => (++i % 31 < 2 ? { x: 0, y: 0 } : null); };
// «Застава»: let them come, freeze for a moment, run on. With the kick: shoulder into the leaves first.
export const gate = kick => { let ph = 'lead', t = 0, dir; return v => {
	const c = crowd(v), go = p => { ph = p; t = v.t; s = 0; }, g = v.extra?.[0];
	let s = v.t - t;
	if (ph === 'lead') { if (s > 1.5 && c.n >= 3 && c.d0 > 70 && c.d0 < 170) { go('stop'); return { x: 0, y: 0 }; } return null; }
	if (ph === 'stop') { if (g && g[6] === 0 && s > (kick ? .75 : .3) || s > 1) { dir = g ? { x: Math.cos(g[3] / 100), y: Math.sin(g[3] / 100) } : c; go(kick && g ? 'kick' : 'away'); } else return { x: 0, y: 0 }; }
	if (ph === 'kick') { if (s < .42) return dir; go('away'); }
	if (s > (kick ? 1 : 1.6)) { go('lead'); return null; }
	return { x: -dir.x, y: -dir.y };
}; };
// «Оле!»: straight at the pack and a sharp turn before its nose. The next turn comes by itself or on purpose.
export const ole = () => { let ph = 'lead', t = 0, dir = { x: 1, y: 0 }; return v => {
	const c = crowd(v, 380), s = v.t - t, go = p => { ph = p; t = v.t; }, m = v.extra?.[1]?.[0];
	if (ph === 'lead') { if (m === 1 && s > .8 && c.n >= 4 && c.d0 > 80) { dir = cardinal(c.x, c.y); go('in'); return dir; } return null; }
	if (ph === 'in') { if (c.d0 > 75 && s < 1.6 || s < .5) return dir; dir = Math.abs(c.x * -dir.y + c.y * dir.x) < .01 || c.x * -dir.y + c.y * dir.x < 0 ? { x: -dir.y, y: dir.x } : { x: dir.y, y: -dir.x }; go('past'); return dir; }
	if (ph === 'past') { if (s < 1.9) return dir; dir = { x: -dir.y, y: dir.x }; go('look'); return dir; }
	if (s > .9) go('lead');
	return dir;
}; };
// «Трамплин»: dash out of the pack, run on the same way, look back.
export const board = () => { let ph = 'lead', t = 0, dir; return v => {
	const c = crowd(v), s = v.t - t, go = p => { ph = p; t = v.t; };
	if (ph === 'lead') { if (s > 1 && c.n >= 3 && c.d0 < 100) { dir = { x: -c.x, y: -c.y }; go('off'); return { ...dir, dash: true }; } return null; }
	const p = v.extra?.[2], x = p ? p[1] - v.me.x : 0, y = p ? p[2] - v.me.y : 0, d = D(x, y);
	if (s > 1.2 && !p || s > 6) { go('lead'); return null; }
	if (s < .55 || !p) return dir;
	// Stays in sight of the shield so that the pursuit is between them.
	if (c.d0 < 60 || d < 170) return { x: -x / d, y: -y / d };
	return d > 250 ? { x: x / d, y: y / d } : { x: 0, y: 0 };
}; };
export const all = () => { const list = [gate(true), ole(), board()]; let i = 0, t = 0; return v => { if (v.t - t > 5) { i = (i + 1) % 3; t = v.t; } return list[i](v); }; };
// #730 «Шпора»: a deep crowd comes from one side, dash into it and keep running the same way. Twice, there and back.
const legs = [[1.8, 1], [14.6, -1]];
export const spur = () => { let t0 = 0, sent = 0; return v => {
	t0 ||= v.t;
	const s = v.t - t0, i = legs.findLastIndex(q => s >= q[0]);
	if (i < 0) return { x: 0, y: 0 };
	const [at, x] = legs[i];
	if (sent === i) { sent++; return { x, y: 0, dash: true }; }
	if (s < at + 4.2) return { x, y: 0 };
	return { x: 0, y: Math.floor(s * 1.2) % 2 ? .1 : 0 };
}; };
const herd = ({ room, h }) => {
	const from = room.time, done = new Set();
	room.spawn = () => legs.forEach(([at, side], n) => {
		if (done.has(n) || room.time < from + at - 1.7) return;
		done.add(n);
		for (let i = 0; i < 84; i++) room.spawnEnemy(['ghoul', 'skel', 'ghoul', 'bat'][i % 4], [h], 14, [h.x + side * (240 + Math.floor(i / 7) * 62), h.y + (i % 7 - 3) * 46 + (i * 37 % 23) - 11]);
		room.rebuildGrid();
	});
};
// #730: a squad of other heroes rides beside the player, again and again, so every hero is seen in the saddle.
const riders = ({ room, h }, own = []) => {
	const pals = [...room.heroes.values()].filter(o => o !== h);
	let request = 0;
	pals.forEach((o, i) => { o.x = h.x - 40; o.y = h.y + [-150, 150, 260][i]; o.maxHp = o.hp = 5000; });
	room.spawn = () => {
		pals.forEach((o, i) => {
			o.arsenal = Object.assign(o.arsenal ?? {}, { dash: 5 }, Object.fromEntries((own[i] ?? []).map(id => [id, 1])));
			const tiny = own[i]?.includes('alchemistGiant') && h.mount?.gallop && o.arsenalState?.evo?.tiny;
			if (tiny && !tiny.giant) tiny.giant = { from: room.time, until: room.time + 2, hits: new Map(), fear: new Map() };
			if (o.mount?.gallop) { o.x = h.x + [-70, 60, -30][i]; o.y = h.y + [-150, 150, 260][i]; }
			o.fx = h.fx; o.fy = h.fy; o.mvx = h.mvx; o.mvy = h.mvy;
			if (h.dash && !o.dash && !(o.mount?.until > room.time)) { o.dashReadyAt = 0; room.handle(o.pid, { t: 'dash', x: h.fx, y: h.fy, run: room.runLog.id, request: ++request, expiresAt: Date.now() + 1400 }); }
		});
		if (room.enemies.length < 70) for (let i = 0; i < 6; i++) room.spawnEnemy(['ghoul', 'skel', 'bat'][i % 3], [h], 5, [h.x + 420 * (h.fx || 1) + i * 30, h.y - 250 + i * 95]);
	};
};
const parade = { cards: ['teeth', ...Array(5).fill('dash')], hp: 5000, async play({ dash, wait, shot, down, up }) {
	await wait(1200); await dash('D', 260); await down('D'); await wait(700); await shot('1'); await wait(500); await shot('2'); await up('D'); await down('A'); await wait(500); await shot('3'); await up('A'); await down('S'); await wait(350); await shot('4'); await up('S'); await wait(900);
} };
const base = ['teeth', 'spring', 'width', 'edge'];
const film = (cards, mk, ms = 24000, more = {}) => ({ cards: [...base, ...cards], waves: true, hp: 500, at: 165, ...more, async play({ human }) { await human(ms, mk()); } });
// A dense evening ring for the scenes that ask whether anything can still be read.
const pack = (n = 46, hp = 2) => ({ spawn }) => { let q = 77; const r = () => ((q = q * 16807 % 2147483647) / 2147483647); for (let i = 0; i < n; i++) { const a = (r() - .5) * 2.6, d = 190 + 320 * r(); spawn(Math.cos(a) * d, Math.sin(a) * d, ['ghoul', 'skel', 'bat', 'ghoul', 'wisp'][i % 5], hp); } };
const boss = ({ spawn, room }) => { spawn(230, 0, 'ram', 60); for (let i = 0; i < 10; i++) spawn(200 + i % 3 * 40, -160 + i * 36, i % 2 ? 'ghoul' : 'skel', 2); };
export const scenes = {
	spur: film(['spur', 'dash'], spur, 23000, { waves: false, setup: herd }), spurTop: film(['spur', ...Array(5).fill('dash')], spur, 23000, { waves: false, setup: herd }),
	// The same with the looks of their own moves: a cape, the big hat, a giant, the hammers in full swing.
	ridersOwn: { ...parade, cards: ['teeth', 'knightOle', ...Array(5).fill('dash')], squad: ['witch', 'alchemist', 'smith'], setup: s => riders(s, [['witchHat'], ['alchemistTiny', 'alchemistGiant'], ['whirl', 'smithTwin']]) },
	riders: { ...parade, squad: ['witch', 'ranger', 'alchemist'], setup: riders }, riders2: { ...parade, squad: ['smith', 'stormcaller', 'spearmaiden'], setup: riders }, riders3: { ...parade, squad: ['herald'], setup: riders },
	// The only wall there is, the ring of the final fight, then a fall in the middle of a ride and a lift at once.
	spurWall: { cards: ['teeth', 'spur', ...Array(5).fill('dash')], hp: 5000, setup({ room, h, spawn }) {
		room.startFinale([h]);
		h.x = room.fin.cx - room.fin.r + 260; h.y = room.fin.cy;
		for (let i = 0; i < 24; i++) spawn(-150 + i % 6 * 40, -120 + Math.floor(i / 6) * 80, i % 2 ? 'ghoul' : 'skel', 4);
	}, async play({ dash, wait, shot, down, up }) { await wait(900); await dash('A', 260); await down('A'); await wait(500); await shot('1'); await wait(700); await shot('2'); await up('A'); await down('W'); await wait(500); await shot('3'); await up('W'); await wait(1200); } },
	spurFall: { cards: ['teeth', 'spur', ...Array(5).fill('dash')], hp: 300, ally: 'witch', allyAt: [60, 60], setup({ room, h, ally, spawn }) {
		for (let i = 0; i < 20; i++) spawn(200 + i % 5 * 50, -120 + Math.floor(i / 5) * 80, 'ghoul', 4);
		ally.maxHp = ally.hp = 5000;
		let fell = 0;
		room.spawn = () => {
			ally.x = h.x + 50; ally.y = h.y + 30;
			if (!fell && h.mount?.gallop && h.mount.until - room.time < 1.6) { fell = room.time; h.hp = 1; room.hurtPlayer(h, 999, 'test', room.time, h); }
		};
	}, async play({ dash, wait, shot, down, up }) { await wait(900); await dash('D', 260); await down('D'); await wait(450); await shot('1'); await wait(500); await shot('2'); await up('D'); await wait(600); await shot('3'); await wait(6500); await shot('4'); } },
	gate: film(['outpost'], () => gate(false)), gateRun: film(['outpost'], run),
	door: film(['outpost', 'knightDoor'], () => gate(true)), doorRun: film(['outpost', 'knightDoor'], run),
	ole: film(['knightOle'], ole), oleRun: film(['knightOle'], run),
	hares: film(['knightOle', 'knightHares'], ole), haresRun: film(['knightOle', 'knightHares'], run),
	board: film(['knightSpringboard'], board, 30000), boardRun: film(['knightSpringboard'], run),
	tower: film(['knightSpringboard', 'knightAcrobats'], board, 36000), towerRun: film(['knightSpringboard', 'knightAcrobats'], run, 30000),
	siege: film(['outpost', 'knightDoor'], () => gate(true), 20000, { at: 280, hp: 1500 }), bulls: film(['knightOle', 'knightHares'], ole, 20000, { at: 280, hp: 1500 }),
	early: film(['outpost', 'knightOle', 'knightSpringboard'], all, 24000, { at: 90, cards: ['teeth', 'outpost', 'knightOle', 'knightSpringboard'] }),
	crowd: film(['outpost', 'knightOle', 'knightSpringboard', 'knightDoor'], all, 30000, { at: 300, hp: 1500, ally: 'witch', setup: pack() }),
	crowd2: film(['outpost', 'knightOle', 'knightSpringboard', 'knightHares'], all, 30000, { at: 300, hp: 1500, ally: 'knight', setup: pack() }),
	boss: film(['outpost', 'knightDoor', 'knightOle', 'knightSpringboard'], all, 24000, { waves: false, hp: 1500, setup: boss }),
	bare: film([], run, 14000),
	// Staged moments for the close look at the pictures.
	still: { cards: ['teeth', 'outpost', 'knightDoor'], hp: 900, setup: pack(30, 6), async play({ wait, press, down, up, shot }) { await wait(700); await shot('1'); await wait(900); await shot('2'); await down('D'); await wait(500); await shot('3'); await wait(180); await shot('4'); await up('D'); await press('A', 900); await wait(1500); } },
	turn: { cards: ['teeth', 'knightOle', 'knightHares'], hp: 900, setup: pack(30, 6), async play({ wait, press }) { await press('D', 900); await press('W', 1900); await press('A', 700); await press('W', 1800); await wait(900); } },
	jump: { cards: ['teeth', 'knightSpringboard', 'knightAcrobats'], hp: 900, setup: pack(34, 6), async play({ wait, dash, press }) { await wait(1300); await dash('A', 300); await press('A', 900); await press('W', 2500); await wait(1200); } },
	jumpDown: { cards: ['teeth', 'knightSpringboard', 'knightAcrobats'], hp: 900, setup: pack(34, 6), async play({ wait, dash, press }) { await wait(1300); await dash('S', 300); await press('S', 900); await wait(2500); await wait(1200); } },
};
Object.assign(scenes, (await import('./knight-fix.mjs')).scenes);
