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
// Runs through clumps and stops when the shaft is full or the run has been long enough.
const full = () => { let until = 0, dir, still = 0; return v => { const n = v.state?.[2]?.filter(Boolean).length ?? 0;
	if (v.t < still) return { x: 0, y: 0 };
	if (n >= 7 || n >= 3 && v.t > until) { still = v.t + .3; until = 0; return { x: 0, y: 0 }; }
	if (v.t < until) return dir; const b = lane(v, 260, 45); if (b.n >= 3) { dir = { x: b.x, y: b.y }; until = v.t + 1.6; return dir; } return calm(v); }; };
// Leads a chase and dashes away from it, then runs round the crowd.
const fence = () => { let away = 0, side = 1; return v => { const m = mass(v, 280);
	if (v.extra?.[1]) { if (v.t > away + 3) { away = v.t; side = -side; } return { x: -m.x * .5 - m.y * side, y: -m.y * .5 + m.x * side }; }
	return { x: -m.x || 1, y: -m.y, dash: m.n >= 5 }; }; };
// Runs from the horde and turns back when it is a spear away and the point is hot.
const sweep = () => { let back = 0, dir, cut = 0; return v => { const m = mass(v, 230), hot = v.state?.[4] ?? 0;
	if (hot < 0) { cut = -cut || 1; return { x: -m.y * cut, y: m.x * cut }; }
	if (v.t < back) return dir;
	if (hot > 45 && near(v, 130) >= 2) { dir = { x: m.x, y: m.y }; back = v.t + .3; return dir; }
	return m.n ? { x: -m.x, y: -m.y } : v.walk(); }; };
const all = () => { const a = full(), b = fence(), c = sweep(); return v => { const m = mass(v, 260); return v.extra?.[1] || (v.state?.[4] ?? 0) ? c(v) : m.n >= 9 ? b(v) : a(v); }; };
// A room starts empty. The ring stands for the horde that has gathered by this minute.
const gathered = (n = 44) => ({ spawn }) => { for (let i = 0; i < n; i++) { const a = i * 2.4, r = 210 + (i * 37) % 230; spawn(Math.cos(a) * r, Math.sin(a) * r, i % 9 === 8 ? 'bat' : i % 3 ? 'ghoul' : 'skel', 1); } };
const live = (cards, make, more = {}, ms = 18000) => ({ waves: true, hp: 900, at: 165, setup: gathered(), cards: [...deck, ...cards], ...more, async play({ human, wait }) { await wait(300); await human(ms, make()); } });
const crowd = (hp = 1) => ({ spawn, room }) => { room.time = 200; room.bossAt = []; for (let i = 0; i < 7; i++) for (let j = -3; j <= 3; j++) spawn(150 + i * 40, j * 44 + (i % 2) * 18, i === 3 && !j ? 'brute' : i % 3 ? 'ghoul' : 'skel', hp); };
// A pack right behind her back and on both sides of the way, and a dash that is always ready.
const chase = ({ spawn, room, h }) => { room.time = 200; room.bossAt = []; for (let i = 0; i < 2; i++) for (let j = -3; j <= 3; j++) spawn(60 + i * 26, j * 30 + (i % 2) * 14, i % 2 ? 'ghoul' : 'skel', 4); for (let i = 0; i < 18; i++) spawn(20 - i * 14, (i & 1 ? 1 : -1) * (62 + i * 13 % 50), i % 3 ? 'ghoul' : 'skel', 4); const tick = room.tick; room.tick = function (dt) { if (!h.dash) h.dashReadyAt = 0; return tick.call(this, dt); }; };
const film = (cards, play, more = {}) => ({ hp: 1500, setup: crowd(), cards: ['teeth', ...cards], play, ...more });
const F = 'spearmaidenFence', H = 'spearmaidenHedge', S = 'spearmaidenSweep', T = 'spearmaidenSecond', L = 'spearmaidenFull';
export const scenes = {
	// One gesture at a time, filmed at full speed.
	ranksFilm: film(['ranks'], async ({ press, wait }) => { await press('D', 1300); await press('DS', 600); await press('D', 900); await wait(900); }, { setup: crowd(4) }),
	fullFilm: film(['ranks', L], async ({ press, wait }) => { await press('D', 1500); await wait(1400); await press('A', 1300); await wait(1200); }, { setup: crowd(4) }),
	fenceFilm: film([F], async ({ press, dash, wait }) => { await wait(500); await press('A', 300); await dash('A', 260); await press('A', 500); await wait(1500); await press('W', 900); await wait(2000); }),
	hedgeFilm: film([F, H], async ({ press, dash, wait }) => { await wait(500); await press('A', 300); await dash('A', 260); await press('A', 300); await press('W', 900); await press('WD', 600); await press('D', 1200); await wait(2500); }),
	sweepFilm: film([S], async ({ press, wait }) => { await press('A', 1100); await press('D', 600); await press('A', 1500); await press('D', 600); await wait(900); }, { setup: chase }),
	secondFilm: film([S, T], async ({ press, wait }) => { await press('A', 1900); await press('D', 420); await press('W', 420); await press('S', 420); await press('A', 420); await press('D', 420); await wait(900); }, { setup: chase }),
	// Zigzag in front of a chase: nothing may be swung.
	zigzagFilm: film([S, T], async ({ press }) => { for (let i = 0; i < 8; i++) await press(i & 1 ? 'WA' : 'SA', 330); for (let i = 0; i < 4; i++) await press(i & 1 ? 'W' : 'A', 380); }, { setup: chase }),
	// All together: dash, wall, turn, sweep, run through the rest, stop.
	comboFilm: film(['ranks', L, F, S], async ({ press, dash, wait }) => { await press('A', 700); await dash('A', 260); await press('A', 250); await press('D', 1500); await wait(1300); await press('A', 900); await wait(600); }, { setup: chase }),
	// Real waves.
	ranksPlay: live(['ranks'], ram), fullPlay: live(['ranks', L], full), fencePlay: live([F], fence), hedgePlay: live([F, H], fence), sweepPlay: live([S], sweep), secondPlay: live([S, T], sweep, { at: 285, hp: 2500, setup: gathered(90) }, 12000),
	bareFlee: live([], flee),
	allParty: live(['ranks', L, F, S], all, { at: 270, hp: 2500, ally: 'knight', setup: x => { crowd()(x); x.room.time = 270; } }, 14000),
	boss: { hp: 4000, cards: [...deck, 'ranks', L, F, S], setup: ({ spawn, room }) => { room.time = 300; spawn(260, 0, 'boss', 3); }, async play({ human, wait }) { await wait(300);
		await human(16000, v => { const f = v.foes[0], d = f ? D(f) : 999, k = Math.floor(v.t / 1.4) % 4; if (!f) return { x: 1, y: 0 }; return k === 0 ? { x: f.x, y: f.y } : k === 1 ? { x: 0, y: 0 } : { x: -f.x, y: -f.y, dash: d < 160 }; }); } },
};
