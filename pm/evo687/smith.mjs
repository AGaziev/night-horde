// Fights of the smith for #687. The player sees only the screen and decides every 180 ms.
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
// "Остановись. Вбей первый ряд и беги."
const stopper = () => {
	let run = 0, stand = 0;
	return v => {
		if (v.t < stand) return { x: 0, y: 0 };
		if (v.t > run && near(v, 160).length >= 3) { stand = v.t + .36; run = v.t + 2.4; return { x: 0, y: 0 }; }
		return v.walk();
	};
};
// "Рвись прямо из толпы. Веди погоню за собой": a dash out, then a wide circle in front of the chase.
const dasher = (every = 12.2) => {
	let next = 0, until = 0, way = null;
	return v => {
		const l = near(v, 170), crowd = near(v, 320);
		if (v.t > next && l.length >= 4) { next = v.t + every; until = v.t + .5; way = turn(unit(mass(l)), Math.PI); return { ...way, dash: true }; }
		if (v.t < until) return way;
		if (v.t < next - 4 && crowd.length) return unit(turn(mass(crowd), Math.PI * .62));
		const w = v.walk();
		return { x: w.x, y: w.y };
	};
};
const all = () => {
	const a = stopper(), b = dasher(12.2), c = round();
	let k = 0;
	return v => {
		const d = b(v);
		if (d.dash) return d;
		k = Math.floor(v.t / 4) % 2;
		return k ? a(v) : c(v);
	};
};
const crowd = (n = 34, hp = 1.2) => ({ spawn, h }) => {
	h.dashT = 0;
	for (let i = 0; i < n; i++) { const a = i * 2.4, d = 210 + (i * 37) % 220; spawn(Math.cos(a) * d * 1.2, Math.sin(a) * d, ['ghoul', 'ghoul', 'skel', 'bat', 'ghoul', 'wisp'][i % 6], hp); }
};
const wall = ({ spawn }) => { for (let i = 0; i < 6; i++) for (let j = -3; j <= 3; j++) spawn(170 + i * 40, j * 42 + i % 2 * 16, ['ghoul', 'skel', 'ghoul'][i % 3], 1.2); };
const live = (cards, think, at = 150, extra = {}) => ({ cards, hp: 900, waves: true, at, setup: crowd(), ...extra, play: ({ human }) => human((extra.seconds ?? 16) * 1000, think()) });
const boss = (cards, think) => ({ cards, hp: 1500, at: 200, setup: ({ spawn }) => { spawn(240, -40, 'ram', 40); }, play: ({ human }) => human(14000, think()) });

const W = ['whirl'], T = ['whirl', 'smithTop'], N = ['smithNails'], P = ['smithNails', 'smithTurnip'], A = ['smithAccordion'], D = ['smithAccordion', 'smithDance'];
const plain = ['edge', 'width'];
// #699. Somebody else's fed cloud next to a plain smith.
export const scenes = {
	cloudAlly: { cards: ['whirl'], hp: 3000, waves: true, ally: 'stormcaller', setup: guest, async play({ human, wait }) { await wait(500); await human(12000, kite(.5, 120)); } },
	// Short shots with fixed keys, to look at one move closely.
	whirl1: { cards: W, hp: 900, at: 150, setup: wall, async play({ press, wait }) { await press('W', 420); await press('WD', 330); await press('D', 280); await press('SD', 300); await press('S', 900); await press('WA', 500); await press('A', 900); await wait(300); } },
	top1: { cards: T, hp: 900, at: 150, setup: wall, async play({ press, wait }) { await press('W', 420); await press('WD', 330); await press('W', 900); await press('A', 700); await press('WA', 900); await press('W', 900); await press('A', 900); await wait(400); } },
	nails1: { cards: N, hp: 900, at: 150, setup: wall, async play({ press, wait }) { await press('D', 480); await wait(380); await press('A', 1900); await wait(420); await press('A', 1600); await wait(2500); } },
	turnip1: { cards: P, hp: 900, at: 150, setup: wall, async play({ press, wait }) { await press('D', 480); await wait(360); await press('A', 2300); await wait(420); await press('WA', 2500); } },
	anvil1: { cards: A, hp: 900, at: 150, setup: wall, async play({ press, dash }) { await press('D', 650); await dash('A', 300); await press('A', 2600); await press('WA', 2500); } },
	// The chase is below, so the anvil jumps over the smith.
	anvilUp: { cards: A, hp: 900, at: 150, setup: wall, async play({ press, dash }) { await press('D', 650); await press('SD', 300); await dash('WA', 300); await press('W', 4200); } },
	dance1: { cards: D, hp: 900, at: 150, setup: wall, async play({ press, dash }) { await press('D', 650); await dash('A', 300); await press('A', 1300); await press('W', 1000); await press('D', 1500); await press('S', 1500); } },
	whirlPlay: live([...plain, ...W], round), whirlFlee: live([...plain, ...W], () => flee, 90),
	rivetPlay: live(['width', 'special', ...W], round), rivetFlee: live(['width', 'special', ...W], () => flee, 140),
	topPlay: live([...plain, ...T], round), topFlee: live([...plain, ...T], () => flee, 260),
	nailsPlay: live([...plain, ...N], stopper), nailsFlee: live([...plain, ...N], () => flee, 90),
	turnipPlay: live([...plain, ...P], stopper), turnipFlee: live([...plain, ...P], () => flee, 260),
	anvilPlay: live([...plain, ...A], dasher), anvilFlee: live([...plain, ...A], () => flee, 90),
	dancePlay: live([...plain, ...D], dasher), danceFlee: live([...plain, ...D], () => flee, 260),
	none: live(plain, round),
	party: live(['whirl', 'smithNails', 'smithAccordion', 'smithDance', 'width'], all, 280, { ally: 'herald', allyAt: [-120, 60], setup: crowd(70, 1), seconds: 20 }),
	partyNone: live(plain, all, 280, { ally: 'herald', allyAt: [-120, 60], setup: crowd(70, 1), seconds: 20 }),
	party2: live(['whirl', 'smithTop', 'smithNails', 'smithTurnip'], all, 200, { ally: 'smith', allyAt: [-90, 90], setup: crowd(50, 1), seconds: 16 }),
	bossAll: boss(['whirl', 'smithTop', 'smithNails', 'smithAccordion'], all),
	bossDance: { cards: D, hp: 1500, at: 200, setup: ({ spawn }) => { spawn(200, 0, 'ram', 40); for (let i = 0; i < 9; i++) spawn(120 + i % 3 * 26, -40 + Math.floor(i / 3) * 34, 'ghoul', 5); }, async play({ press, dash, human }) { await press('D', 200); await dash('A', 300); await human(9000, flee); } },
};
