// Fights of the spearmaiden for #687. "Play" reads the card, "flee" never did: she only runs from the horde.
// Every decision comes from human(): the visible field once in 180 ms.
const deck = ['spring', 'width', 'edge'];
const D = f => Math.hypot(f.x, f.y);
const unit = a => ({ x: Math.cos(a), y: Math.sin(a) });
const near = (v, r) => v.foes.filter(f => D(f) < r).length;
const mass = (v, r) => { let x = 0, y = 0, n = 0; for (const f of v.foes) if (D(f) < r) { x += f.x; y += f.y; n++; } const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l, d: n ? l / n : 0, n }; };
// The thickest of the eight keyboard directions.
const lane = (v, len, half) => { let b = null, s = -1; for (let i = 0; i < 8; i++) { const u = unit(i * Math.PI / 4); let n = 0; for (const f of v.foes) { const a = f.x * u.x + f.y * u.y; if (a > 0 && a < len && Math.abs(f.x * u.y - f.y * u.x) < half) n++; } if (n > s) { s = n; b = { ...u, n }; } } return b; };
const calm = v => ({ ...v.walk(), dash: false });
const flee = () => v => v.walk();
// Runs at a clump, passes through it.
const ram = () => { let until = 0, dir; return v => { if (v.t < until) return dir; const b = lane(v, 230, 45); if (b.n >= 3) { dir = { x: b.x, y: b.y }; until = v.t + 1.2; return dir; } return calm(v); }; };
// Runs at a clump and turns away at the last moment.
const skewer = () => { let until = 0, away = 0, dir, side = 1; return v => {
	if (v.t < away) return dir;
	if (v.t < until) { if ((v.state?.[2]?.length ?? 0) >= 3 || until - v.t < .2) { side = -side; dir = { x: -dir.y * side, y: dir.x * side }; until = 0; away = v.t + .9; } return dir; }
	const b = lane(v, 250, 45); if (b.n >= 3) { dir = { x: b.x, y: b.y }; until = v.t + 1.3; return dir; } return calm(v); }; };
// Leads a chase, dashes away from it, looks back; with the harness turns when the gang is at her heels.
const fence = () => { let away = 0, dir; return v => { const m = mass(v, 260), f = v.extra?.[2];
	if (v.t < away) return dir;
	if (!f) return { x: -m.x || 1, y: -m.y, dash: m.n >= 5 };
	if (f[6] === 1 && Math.hypot(f[0] - v.me.x, f[1] - v.me.y) < 130) { const u = unit(f[2] / 1000 + Math.PI), s = near(v, 90) % 2 ? 1 : -1; dir = { x: -u.y * s, y: u.x * s }; away = v.t + .8; return dir; }
	return near(v, 80) ? calm(v) : { x: -m.x || 1, y: -m.y }; }; };
// Cornered: stands still for a moment, then walks away; with the transfer stops again farther off.
const pole = far => { let still = 0; return v => { const p = v.extra?.[3], d = p ? Math.hypot(p[0] - v.me.x, p[1] - v.me.y) : 999, m = mass(v, 230);
	if (v.t < still) return { x: 0, y: 0 };
	if (far && p && d > 210 && d < 480 && p.slice(5).some(Boolean)) { still = v.t + .6; return { x: 0, y: 0 }; }
	if ((!p || d > 190) && near(v, 125) >= 3) { still = v.t + .5; return { x: 0, y: 0 }; }
	return { ...(m.n ? { x: -m.x, y: -m.y } : v.walk()), dash: false }; }; };
const all = () => { const a = skewer(), b = fence(), c = pole(); return v => (v.extra?.[2] ? near(v, 110) >= 5 ? c(v) : b(v) : near(v, 80) >= 3 ? c(v) : mass(v, 260).n >= 9 ? b(v) : a(v)); };
// A room starts empty. The ring stands for the horde that has gathered by this minute.
const gathered = (n = 44) => ({ spawn }) => { for (let i = 0; i < n; i++) { const a = i * 2.4, r = 210 + (i * 37) % 230; spawn(Math.cos(a) * r, Math.sin(a) * r, i % 9 === 8 ? 'bat' : i % 3 ? 'ghoul' : 'skel', 1); } };
const live = (cards, make, more = {}, ms = 18000) => ({ waves: true, hp: 900, at: 165, setup: gathered(), cards: [...deck, ...cards], ...more, async play({ human, wait }) { await wait(300); await human(ms, make()); } });
const crowd = (hp = 1) => ({ spawn, room }) => { room.time = 200; room.bossAt = []; for (let i = 0; i < 7; i++) for (let j = -3; j <= 3; j++) spawn(150 + i * 40, j * 44 + (i % 2) * 18, i === 3 && !j ? 'brute' : i % 3 ? 'ghoul' : 'skel', hp); };
// A pack right behind her back, and a dash that is always ready.
const chase = ({ spawn, room, h }) => { room.time = 200; room.bossAt = []; for (let i = 0; i < 4; i++) for (let j = -3; j <= 3; j++) spawn(60 + i * 26, j * 30 + (i % 2) * 14, i % 2 ? 'ghoul' : 'skel', 4); const tick = room.tick; room.tick = function (dt) { if (!h.dash) h.dashReadyAt = 0; return tick.call(this, dt); }; };
const film = (cards, play, more = {}) => ({ hp: 1500, setup: crowd(), cards: ['teeth', ...cards], play, ...more });
const F = 'spearmaidenFence', H = 'spearmaidenHarness', M = 'spearmaidenMaypole', T = 'spearmaidenTransfer', K = 'spearmaidenSkewer';
export const scenes = {
	// One gesture at a time, filmed at full speed.
	wedgeFilm: film(['ranks'], async ({ press, wait }) => { await press('D', 1100); await press('WD', 700); await press('D', 900); await press('DS', 700); await wait(400); }),
	skewerFilm: film(['ranks', K], async ({ press, wait }) => { await press('D', 800); await press('W', 900); await press('D', 700); await press('S', 1000); await press('A', 900); await wait(700); }),
	// Three gentle bends must keep the load, one right angle must throw it.
	bendFilm: film(['ranks', K], async ({ press, wait }) => { await press('D', 700); await press('DS', 350); await press('D', 350); await press('WD', 350); await press('D', 350); await press('W', 700); await wait(700); }),
	fenceFilm: film([F], async ({ press, dash, wait }) => { await wait(900); await press('A', 300); await dash('A', 260); await press('A', 500); await wait(1200); await press('W', 900); await wait(2500); }),
	harnessFilm: film([F, H], async ({ press, dash, wait }) => { await wait(900); await press('A', 300); await dash('A', 260); await press('A', 1700); await press('W', 1300); await press('A', 1200); await press('S', 1300); await wait(1500); }),
	// The second dash calls the gang over from the old fence.
	recallFilm: film([F, H], async ({ press, dash, wait }) => { await press('A', 200); await dash('A', 260); await press('A', 2300); await dash('W', 260); await press('W', 2400); await wait(600); }, { setup: chase }),
	recallFence: film([F], async ({ press, dash, wait }) => { await press('A', 200); await dash('A', 260); await wait(1300); await dash('W', 260); await press('W', 700); await wait(2600); }, { setup: chase }),
	poleFilm: film([M], async ({ press, wait }) => { await press('D', 700); await wait(1500); await press('A', 900); await wait(3200); }),
	transferFilm: film([M, T], async ({ press, wait }) => { await press('D', 700); await wait(1300); await press('A', 1500); await wait(1500); await press('W', 1500); await wait(2200); }),
	propellerFilm: film([F, H, M], async ({ press, dash, wait }) => { await wait(900); await press('A', 300); await dash('A', 260); await press('A', 1800); await wait(5000); }),
	// Real waves.
	ranksPlay: live(['ranks'], ram), ranksFlee: live(['ranks'], flee),
	skewerPlay: live(['ranks', K], skewer), skewerFlee: live(['ranks', K], flee), skewerEarly: live(['ranks', K], skewer, { at: 95 }), skewerLate: live(['ranks', K], skewer, { at: 290, hp: 2000 }),
	fencePlay: live([F], fence), fenceFlee: live([F], flee), fenceEarly: live([F], fence, { at: 95 }),
	harnessPlay: live([F, H], fence), harnessFlee: live([F, H], flee), harnessLate: live([F, H], fence, { at: 290, hp: 2000 }),
	polePlay: live([M], pole), poleFlee: live([M], flee),
	transferPlay: live([M, T], () => pole(true)), transferFlee: live([M, T], flee), transferLate: live([M, T], () => pole(true), { at: 290, hp: 2000 }),
	bareFlee: live([], flee),
	// Everything a run can hold, a friend and a thick crowd.
	allParty: live(['ranks', F, M, K], all, { at: 270, hp: 2500, ally: 'knight', setup: x => { crowd()(x); x.room.time = 270; } }, 26000),
	allHarness: live(['ranks', F, M, H], all, { at: 270, hp: 2500, ally: 'witch', setup: x => { crowd()(x); x.room.time = 270; } }, 26000),
	// A friend with the same cards runs, dashes and stops nearby: her things must stay paler than the own ones.
	foreign: film(['ranks', F, M, K], async ({ p, press, wait }) => { await p.evaluate(() => { const g = __nh.game, was = g.meta.bind(g); g.meta = pid => ({ ...was(pid), hero: 'spearmaiden' }); }); await press('S', 300); await wait(6500); }, { ally: 'spearmaiden', allyAt: [-60, -120], setup: x => { crowd(3)(x); const { room, h, ally } = x, tick = room.tick;
		// The room never gives the same hero twice, so the friend is changed after the start.
		ally.hero = 'spearmaiden'; ally.startWeapon = h.startWeapon; ally.weapons = new Map([...h.weapons].map(([id, w]) => [id, { ...w }])); ally.smithy.items = h.smithy.items.slice(); ally.arsenal = structuredClone(h.arsenal); room.recalcMods(ally); ally.hp = ally.maxHp = 1500;
		const way = [[1, 0, 1], [0, -1, .3], [-1, 0, .3, 1], [-1, 0, .5], [0, 0, 9]]; let n = 0, t = 0, seq = 0, i = 0;
		room.tick = function (dt) { const [X, Y, long, dash] = way[Math.min(n, way.length - 1)];
			if (room.time > 201) { if (dash && !t) room.handle(2, { t: 'dash', x: X, y: Y, run: room.runLog.id, request: 1, expiresAt: Date.now() + 1400 });
				if (i++ % 2 === 0 && !(dash && t < .27)) room.handle(2, { t: 'pos', seq: ++seq, epoch: ally.moveEpoch ?? 0, x: ally.x + X * 10, y: ally.y + Y * 10, fx: X || 1, fy: Y });
				if ((t += dt) > long) { n++; t = 0; } }
			return tick.call(this, dt); }; } }),
	boss: { hp: 4000, cards: [...deck, 'ranks', F, M, K], setup: ({ spawn, room }) => { room.time = 300; spawn(260, 0, 'boss', 3); }, async play({ human, wait }) { await wait(300);
		await human(16000, v => { const f = v.foes[0], d = f ? D(f) : 999, k = Math.floor(v.t / 1.4) % 4; if (!f) return { x: 1, y: 0 }; return k === 0 ? { x: f.x, y: f.y } : k === 1 ? { x: -f.y, y: f.x } : k === 2 ? { x: -f.x, y: -f.y, dash: d < 160 } : { x: 0, y: 0 }; }); } },
};
