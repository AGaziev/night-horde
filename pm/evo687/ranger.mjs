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
// Reads «Сноп»: once the knife holds somebody, runs round him, then straight away. With «Удавка» keeps running.
const loop = () => {
	let side = 0, last = 0, turned = 0, flee = 0;
	return v => {
		const w = v.walk(), q = v.extra?.[6], me = v.me;
		if (!q || q[0] === 0) { side = 0; turned = 0; return { ...w, dash: false }; }
		const cx = q[4] - me.x, cy = q[5] - me.y, d = Math.hypot(cx, cy) || 1;
		if (q[0] === 2) return q[7] >= 0 ? { x: -cx / d, y: -cy / d } : { ...w, dash: false };
		if (!side) { side = w.x * -cy + w.y * cx >= 0 ? 1 : -1; last = Math.atan2(-cy, -cx); flee = 0; }
		const a = Math.atan2(-cy, -cx);
		turned += Math.abs(Math.atan2(Math.sin(a - last), Math.cos(a - last)));
		last = a;
		if (turned > 5.2 || flee || near(v, 45) >= 5) { flee = 1; return { x: -cx / d, y: -cy / d }; }
		const pull = Math.max(-1.4, Math.min(1.2, (d - 125) / 40));
		let x = -cy / d * side + cx / d * pull, y = cx / d * side + cy / d * pull;
		for (const f of v.foes) { const r = Math.hypot(f.x, f.y) || 1; if (r < 46) { x -= f.x / r * .5; y -= f.y / r * .5; } }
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
// A thick crowd from every side on top of the usual wave.
const crowd = ({ spawn }) => {
	const kinds = ['ghoul', 'skel', 'ghoul', 'bat', 'skel', 'wisp', 'ghoul', 'brute', 'skel', 'bloater'];
	for (let i = 0; i < 150; i++) { const a = i * 2.4, r = 170 + 38 * Math.sqrt(i); spawn(Math.cos(a) * r, Math.sin(a) * r, kinds[i % 10], 1.3); }
};
export const scenes = {
	sheafCrowd: wave(['rangerSheaf'], () => loop(), 290, 16, { setup: crowd, hp: 1500 }),
	nooseCrowd: wave(['rangerSheaf', 'rangerTow'], () => loop(), 290, 16, { setup: crowd, hp: 1500 }),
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
		async play({ human }) { await human(9000, loop()); },
	},
	nooseShow: {
		cards: ['teeth', 'rangerSheaf', 'rangerTow'], hp: 900, setup: ring,
		async play({ human }) { await human(9000, loop()); },
	},
	heads: wave(['rangerHeads'], () => heads(false)),
	headsFlee: wave(['rangerHeads', 'rangerWhoseHead'], () => flee),
	whose: wave(['rangerHeads', 'rangerWhoseHead'], () => heads(true)),
	whoseEarly: wave(['rangerHeads', 'rangerWhoseHead'], () => heads(true), 95),
	sheaf: wave(['rangerSheaf'], () => loop(), 165, 14),
	sheafLate: wave(['rangerSheaf'], () => loop(), 290, 14),
	sheafEarly: wave(['rangerSheaf'], () => loop(), 90),
	sheafFlee: wave(['rangerSheaf', 'rangerTow'], () => flee),
	tow: wave(['rangerSheaf', 'rangerTow'], () => loop()),
	nooseLate: wave(['rangerSheaf', 'rangerTow'], () => loop(), 290, 14),
	trio: wave(['focus', 'rangerHeads', 'rangerSheaf', 'rangerTow'], () => {
		const a = heads(false), b = loop();
		return v => { const w = a(v); return w.dash ? w : v.extra?.[1] ? w : b(v); };
	}, 280, 30, { ally: 'witch' }),
	boss: { cards: [...base, 'rangerHeads', 'rangerWhoseHead', 'rangerSheaf', 'rangerTow'], hp: 1500, setup: boss, async play({ human }) {
		const a = heads(false), b = loop();
		await human(22000, v => { const w = a(v); return w.dash ? w : v.extra?.[1] ? w : b(v); });
	} },
	bossSheaf: { cards: [...base, 'rangerSheaf'], hp: 1500, setup: boss, async play({ human }) { await human(16000, loop()); } },
};
