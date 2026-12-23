// Fights of the ranger for #687. Cards are given, a natural draft is not proved here.
const near = (v, r = 120) => v.foes.filter(f => Math.hypot(f.x, f.y) < r).length;
const base = ['teeth', 'spring', 'width', 'edge', 'reach', 'grip'];
// Reads «Головы долой»: lets a pack gather, dashes away from it and keeps running. With the pile he turns aside.
const heads = turn => {
	let ready = 0, side = 1, until = 0;
	return v => {
		const w = v.walk(), knives = v.extra?.[1], pile = v.extra?.[4];
		if (turn && pile && v.t < until) return { x: -w.y * side, y: w.x * side };
		if (!pile && !knives) until = v.t + 9;
		if (near(v, 230) >= 4 && v.t > ready) { ready = v.t + 12.2; side = -side; return { ...away(v), dash: true }; }
		return { ...w, dash: false };
	};
};
const away = v => {
	let x = 0, y = 0;
	for (const f of v.foes) { const d = Math.hypot(f.x, f.y) || 1; if (d < 260) { x -= f.x / d; y -= f.y / d; } }
	const l = Math.hypot(x, y) || 1;
	return { x: x / l, y: y / l };
};
// Reads «Сноп»: picks a pack and runs one full circle around that place. On the line he sways to swing the load.
const loop = tow => {
	let c = null;
	return v => {
		const w = v.walk(), on = v.extra?.[6], me = v.me ?? { x: 0, y: 0 };
		if (on) {
			c = null;
			if (!tow) return w;
			const s = Math.sin(v.t * 2.6) > 0 ? 1 : -1;
			return { x: w.x - w.y * s * .9, y: w.y + w.x * s * .9 };
		}
		if (!c || v.t > c.until) {
			const pack = v.foes.filter(f => Math.hypot(f.x, f.y) < 300);
			if (pack.length < 3) { c = null; return w; }
			c = { x: me.x + pack.reduce((a, f) => a + f.x, 0) / pack.length, y: me.y + pack.reduce((a, f) => a + f.y, 0) / pack.length, until: v.t + 6.5 };
		}
		const cx = c.x - me.x, cy = c.y - me.y, d = Math.hypot(cx, cy) || 1, pull = Math.max(-1.6, Math.min(1.2, (d - 140) / 45));
		let x = -cy / d + cx / d * pull, y = cx / d + cy / d * pull;
		for (const f of v.foes) { const r = Math.hypot(f.x, f.y) || 1; if (r < 60) { x -= f.x / r * 1.2; y -= f.y / r * 1.2; } }
		return { x, y };
	};
};
// Has not read a card: runs from whoever is near, dashes when somebody gets close.
const flee = v => ({ ...v.walk(), dash: near(v, 85) >= 2 });
const wave = (cards, think, at = 165, sec = 40, more = {}) => ({
	cards: [...base, ...cards], waves: true, hp: 600, at, seed: 4303 + at,
	async play({ human }) { await human(sec * 1000, think()); }, ...more,
});
const boss = ({ room, h, spawn }) => {
	room.time = 180;
	const b = spawn(320, 0, 'ram', 3);
	b.boss = true;
	for (let i = 0; i < 9; i++) spawn(260 + (i % 3) * 40, -60 + 40 * Math.floor(i / 3), i % 2 ? 'ghoul' : 'skel', 1.4);
};
const ring = ({ spawn }) => { for (let i = 0; i < 26; i++) spawn(150 + 45 * (i % 5) + 9 * (i % 3), -130 + 48 * Math.floor(i / 5), ['ghoul', 'skel', 'bat', 'ghoul', 'wisp', 'bloater', 'spitter', 'brute'][i % 8], 1.4); };
export const scenes = {
	// The smallest loads: two bodies, then one beside a boss.
	towFew: {
		cards: ['teeth', 'rangerSheaf', 'rangerTow'], hp: 900, setup({ spawn }) { spawn(130, -10, 'ghoul', 9); spawn(130, 20, 'skel', 9); },
		async play({ wait, press }) { for (const k of ['W', 'WD', 'D', 'D', 'SD', 'S', 'S', 'SA', 'A', 'A', 'WA', 'W', 'W', 'WD', 'D', 'S', 'SA', 'A']) await press(k, 450); await wait(600); },
	},
	focus: {
		cards: ['teeth', 'focus', 'pierce'], hp: 400, setup: ring,
		async play({ wait, press, shot }) { await press('A', 380); await wait(700); await shot('focus'); await press('A', 700); await shot('fan'); },
	},
	// A still pack of every kind: the plainest picture of a move.
	focusHold: { cards: ['focus', 'pierce'], hp: 900, setup: ring, async play({ wait, press }) { await press('A', 700); await wait(4500); } },
	headsShow: {
		cards: ['teeth', 'rangerHeads', 'rangerWhoseHead'], hp: 900, setup: ring,
		async play({ wait, down, up, p }) { await wait(700); await down('A'); await wait(60); await p.keyboard.press('Space'); await wait(1700); await up('A'); await down('W'); await wait(3500); await up('W'); },
	},
	headsUp: {
		cards: ['teeth', 'rangerHeads'], hp: 900, setup({ spawn }) { for (let i = 0; i < 26; i++) spawn(-130 + 48 * Math.floor(i / 5), 90 + 40 * (i % 5), ['ghoul', 'skel', 'bat'][i % 3], 1.4); },
		async play({ wait, down, up, p }) { await wait(500); await down('W'); await wait(60); await p.keyboard.press('Space'); await wait(2500); await up('W'); },
	},
	sheafShow: {
		cards: ['teeth', 'rangerSheaf'], hp: 900, setup: ring,
		async play({ wait, press }) { for (const k of ['W', 'WD', 'D', 'D', 'SD', 'S', 'S', 'SA', 'A', 'A', 'WA', 'W']) await press(k, 480); await press('A', 900); await wait(3500); },
	},
	towShow: {
		cards: ['teeth', 'rangerSheaf', 'rangerTow'], hp: 900, waves: true, at: 200, setup: ring,
		async play({ wait, press }) { for (const k of ['W', 'WD', 'D', 'D', 'SD', 'S', 'S', 'SA', 'A', 'A', 'WA', 'W']) await press(k, 480); for (const k of ['WA', 'SA', 'A', 'W', 'WD', 'D', 'S']) await press(k, 750); await wait(1200); },
	},
	heads: wave(['rangerHeads'], () => heads(false)),
	headsFlee: wave(['rangerHeads', 'rangerWhoseHead'], () => flee),
	whose: wave(['rangerHeads', 'rangerWhoseHead'], () => heads(true)),
	whoseEarly: wave(['rangerHeads', 'rangerWhoseHead'], () => heads(true), 95),
	sheaf: wave(['rangerSheaf'], () => loop(false)),
	sheafEarly: wave(['rangerSheaf'], () => loop(false), 90),
	sheafFlee: wave(['rangerSheaf', 'rangerTow'], () => flee),
	tow: wave(['rangerSheaf', 'rangerTow'], () => loop(true)),
	towLate: wave(['rangerSheaf', 'rangerTow'], () => loop(true), 290),
	trio: wave(['focus', 'rangerHeads', 'rangerSheaf', 'rangerTow'], () => {
		const a = heads(false), b = loop(true);
		return v => { const w = a(v); return w.dash ? w : v.extra?.[1] ? w : b(v); };
	}, 280, 30, { ally: 'witch' }),
	boss: { cards: [...base, 'rangerHeads', 'rangerWhoseHead', 'rangerSheaf', 'rangerTow'], hp: 1500, setup: boss, async play({ human }) {
		const a = heads(false), b = loop(true);
		await human(22000, v => { const w = a(v); return w.dash ? w : v.extra?.[1] ? w : b(v); });
	} },
	bossSheaf: { cards: [...base, 'rangerSheaf'], hp: 1500, setup: boss, async play({ human }) { await human(16000, loop(false)); } },
};
