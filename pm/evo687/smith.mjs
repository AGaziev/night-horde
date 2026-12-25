// Fights of the smith for #687 and #750. The player sees only the screen and decides every 180 ms.
// "Play" follows the card, "flee" has not read it and just runs. Real waves unless said otherwise.
import { guest, kite } from './stormcaller.mjs';
const near = (v, r) => v.foes.filter(f => Math.hypot(f.x, f.y) < r);
const mass = l => l.reduce((a, f) => ({ x: a.x + f.x / l.length, y: a.y + f.y / l.length }), { x: 0, y: 0 });
const unit = p => { const l = Math.hypot(p.x, p.y) || 1; return { x: p.x / l, y: p.y / l }; };
const turn = (p, a) => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
const flee = v => v.walk();
// "Обеги толпу полукругом, потом беги прямо."
const round = () => {
	let t0 = null, way = null, side = 1;
	return v => {
		const l = near(v, 260);
		if (!l.length) { t0 = null; return v.foes.length ? { ...unit(mass(v.foes)) } : v.walk(); }
		const m = unit(mass(l)), close = near(v, 62).length;
		if (t0 === null || v.t - t0 > 2.6) { t0 = v.t; side = -side; way = turn(m, side * Math.PI * .5); }
		const u = v.t - t0;
		if (u < 1.5) return turn(way, side * (close > 1 ? .9 : .35) * u * 1.9);
		return turn(way, side * .9 * 2.6);
	};
};
// "Подпусти погоню, встань на миг и сразу беги дальше."
const stopper = () => {
	let run = 0, stand = 0;
	return v => {
		if (v.t < stand) return { x: 0, y: 0 };
		if (v.t > run && near(v, 160).length >= 3) { stand = v.t + .36; run = v.t + 2.4; return { x: 0, y: 0 }; }
		return v.walk();
	};
};
// "Рванул и сразу свернул. Держись рядом и бей ещё": a dash out of the crowd, then circles around the anvil.
// `far` is the distance he keeps, `stop` makes him stand beside the iron for a blow from above.
const forger = ({ every = 12.2, far = 150, stop = 0, first = 0 } = {}) => {
	let next = first, until = 0, way = null, side = 1, stand = 0, again = 0;
	return v => {
		const l = near(v, 170);
		if (v.t > next && l.length >= 4) { next = v.t + every; until = v.t + .3; way = turn(unit(mass(l)), Math.PI); side = -side; return { ...way, dash: true }; }
		if (v.t < until) return way;
		const q = v.extra?.[2];
		if (!q) return v.walk();
		const to = { x: q[1] - v.me.x, y: q[2] - v.me.y }, d = Math.hypot(to.x, to.y);
		if (d > 420) return v.walk();
		if (stop && v.t < stand) return { x: 0, y: 0 };
		if (stop && v.t > again && d < 110) { stand = v.t + .36; again = v.t + stop; return { x: 0, y: 0 }; }
		const want = stop && v.t > again ? 60 : far, round = turn(unit(to), side * Math.PI / 2), pull = (d - want) / 70, u = unit(to);
		// Somebody right in front: step aside instead of running into him.
		const w = v.walk(), push = near(v, 60).length ? .9 : 0;
		return { x: round.x + u.x * pull + w.x * push, y: round.y + u.y * pull + w.y * push };
	};
};
const all = () => {
	const a = stopper(), b = forger(), c = round();
	let k = 0;
	return v => {
		const d = b(v);
		if (d.dash) return d;
		k = Math.floor(v.t / 4) % 3;
		return k === 0 ? d : k === 1 ? a(v) : c(v);
	};
};
const crowd = (n = 34, hp = 1.2) => ({ spawn, h }) => {
	h.dashT = 0;
	for (let i = 0; i < n; i++) { const a = i * 2.4, d = 210 + (i * 37) % 220; spawn(Math.cos(a) * d * 1.2, Math.sin(a) * d, ['ghoul', 'ghoul', 'skel', 'bat', 'ghoul', 'wisp'][i % 6], hp); }
};
const wall = ({ spawn }) => { for (let i = 0; i < 6; i++) for (let j = -3; j <= 3; j++) spawn(170 + i * 40, j * 42 + i % 2 * 16, ['ghoul', 'skel', 'ghoul'][i % 3], 1.2); };
const live = (cards, think, at = 150, extra = {}) => ({ cards, hp: 900, waves: true, at, setup: crowd(), ...extra, play: ({ human }) => human((extra.seconds ?? 16) * 1000, think()) });
const boss = (cards, think) => ({ cards, hp: 1500, at: 200, setup: ({ spawn }) => { spawn(240, -40, 'ram', 40); }, play: ({ human }) => human(14000, think()) });

const W = ['whirl'], T = ['whirl', 'smithTwin'], B = ['smithBlow'], C = ['smithBlow', 'smithCrack'], A = ['smithAnvil'], H = ['smithAnvil', 'smithHeat'];
const plain = ['edge', 'width'];
// #699. Somebody else's fed cloud next to a plain smith.
export const scenes = {
	cloudAlly: { cards: ['whirl'], hp: 3000, waves: true, ally: 'stormcaller', setup: guest, async play({ human, wait }) { await wait(500); await human(12000, kite(.5, 120)); } },
	// Short shots with fixed keys, to look at one move closely.
	whirl1: { cards: W, hp: 900, at: 150, setup: wall, async play({ press, wait }) { await press('W', 420); await press('WD', 330); await press('D', 280); await press('SD', 300); await press('S', 900); await press('WA', 500); await press('A', 900); await wait(300); } },
	twin1: { cards: T, hp: 900, at: 150, setup: wall, async play({ press, wait }) { await press('W', 420); await press('WD', 330); await press('D', 280); await press('SD', 300); await press('S', 900); await press('WA', 500); await press('A', 900); await wait(300); } },
	blow1: { cards: B, hp: 900, at: 150, setup: wall, async play({ press, wait }) { await press('D', 480); await wait(420); await press('A', 1500); await wait(420); await press('A', 1200); await wait(900); } },
	crack1: { cards: C, hp: 900, at: 150, setup: wall, async play({ press, wait }) { await press('D', 480); await press('A', 900); await wait(420); await press('A', 1700); await wait(420); await press('WA', 1500); } },
	// Rushed out, turned at once, came back for one more.
	anvil1: { cards: ['whirl', ...A], hp: 900, at: 150, setup: wall, async play({ press, dash }) { await press('D', 650); await dash('A', 200); await press('W', 500); await press('WD', 400); await press('D', 400); await press('SD', 400); await press('S', 700); await press('SA', 400); await press('A', 700); } },
	heat1: { cards: ['smithBlow', ...H], hp: 1500, at: 150, setup: wall, async play({ press, dash, wait }) { await press('D', 650); await dash('A', 200); await press('D', 420); await wait(6000); } },
	whirlPlay: live([...plain, ...W], round), whirlFlee: live([...plain, ...W], () => flee, 90),
	rivetPlay: live(['width', 'special', ...W], round), rivetFlee: live(['width', 'special', ...W], () => flee, 140),
	twinPlay: live([...plain, ...T], round), twinFlee: live([...plain, ...T], () => flee, 260),
	blowPlay: live([...plain, ...B], stopper), blowFlee: live([...plain, ...B], () => flee, 90),
	crackPlay: live([...plain, ...C], stopper), crackFlee: live([...plain, ...C], () => flee, 260),
	anvilPlay: live([...plain, 'whirl', ...A], forger), anvilFlee: live([...plain, ...A], () => flee, 90),
	heatPlay: live([...plain, 'whirl', ...H], forger), heatFlee: live([...plain, ...H], () => flee, 260),
	// The three moves together, the way the owner described them.
	forge: live([...plain, ...T, ...H], forger, 280, { setup: crowd(60, 1), seconds: 22, hp: 2500 }),
	forgeStop: live([...plain, ...C, ...H], () => forger({ stop: 1.6 }), 280, { setup: crowd(60, 1), seconds: 16, hp: 2500 }),
	none: live(plain, round),
	party: live(['whirl', 'smithBlow', 'smithAnvil', 'smithHeat', 'width'], all, 280, { ally: 'herald', allyAt: [-120, 60], setup: crowd(70, 1), seconds: 20 }),
	partyNone: live(plain, all, 280, { ally: 'herald', allyAt: [-120, 60], setup: crowd(70, 1), seconds: 20 }),
	party2: live(['whirl', 'smithTwin', 'smithBlow', 'smithCrack'], all, 200, { ally: 'smith', allyAt: [-90, 90], setup: crowd(50, 1), seconds: 16 }),
	// The iron rings and he rushes off at once: the ring still reaches everybody around the old spot.
	ringDash: { cards: ['edge', 'width', 'smithBlow', 'smithAnvil', 'smithHeat'], hp: 4000, waves: true, at: 200, ally: 'knight', allyAt: [-110, 80],
		setup: s => { crowd(44, 2)(s); s.spawn(260, -30, 'ram', 60); s.ally.maxHp = s.ally.hp = 4000; },
		async play({ human, press, dash, wait, look }) {
			await press('D', 500);
			await dash('A', 200);
			await human(12200, forger({ stop: 1.6, first: 1e9 }));
			for (let i = 0; i < 25; i++) {
				const v = await look(), q = v.extra?.[2];
				if (q && Math.hypot(q[1] - v.me.x, q[2] - v.me.y) < 70) break;
				await human(180, forger({ far: 40, first: 1e9 }));
			}
			await wait(400); // stands, the hammer falls on the iron
			await dash('A', 260);
			await human(2500, v => v.walk());
		} },
	bossAll: boss(['whirl', 'smithTwin', 'smithBlow', 'smithAnvil'], all),
};
