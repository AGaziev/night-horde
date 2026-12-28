// Fights of the ranger for #687. Cards are given, a natural draft is not proved here.
const near = (v, r = 120) => v.foes.filter(f => Math.hypot(f.x, f.y) < r).length;
const base = ['teeth', 'spring', 'width', 'edge', 'reach', 'grip'];
// Reads «Все ко мне»: kites as usual, and once the pack stands between him and the knives in the ground, dashes away from them.
const recall = () => {
	let ready = 0;
	return v => {
		const w = v.walk(), k = v.extra?.[1] || [], me = v.me;
		if (v.t < ready || k.length < 20) return { ...w, dash: false };
		let x = 0, y = 0;
		for (let i = 0; i < k.length; i += 4) { x += k[i + 1] - me.x; y += k[i + 2] - me.y; }
		const l = Math.hypot(x, y) || 1, between = v.foes.filter(f => { const d = f.x * x / l + f.y * y / l; return d > 0 && d < 260 && Math.abs(f.x * y - f.y * x) / l < 70; }).length;
		if (l / (k.length / 4) < 60 || between < 3) return { ...w, dash: false };
		ready = v.t + 12.2;
		return { x: -x / l, y: -y / l, dash: true };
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
		const w = v.walk(), q = v.extra?.[0], me = v.me;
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
const both = () => { const a = recall(), b = loop(); return v => { const w = a(v); return w.dash ? w : b(v); }; };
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
// Two elites and a boss in the middle of a pack that gets tied.
const elites = s => {
	ring(s);
	for (const [x, y] of [[190, -40], [215, 60]]) s.spawn(x, y, 'ghoul', 4).elite = true;
	s.spawn(260, 0, 'ram', 3).boss = true;
};
const ring = ({ spawn }) => { for (let i = 0; i < 26; i++) spawn(150 + 45 * (i % 5) + 9 * (i % 3), -130 + 48 * Math.floor(i / 5), ['ghoul', 'skel', 'bat', 'ghoul', 'wisp', 'bloater', 'spitter', 'brute'][i % 8], 1.4); };
// A thick crowd from every side on top of the usual wave.
const crowd = ({ spawn }) => {
	const kinds = ['ghoul', 'skel', 'ghoul', 'bat', 'skel', 'wisp', 'ghoul', 'brute', 'skel', 'bloater'];
	for (let i = 0; i < 150; i++) { const a = i * 2.4, r = 170 + 38 * Math.sqrt(i); spawn(Math.cos(a) * r, Math.sin(a) * r, kinds[i % 10], 1.3); }
};
export const scenes = {
	// Один и тот же обход и отход в обеих версиях «Снопа».
	sheafCompare: {
		cards: ['teeth', 'rangerSheaf'], hp: 1000, setup: ring, seed: 762,
		async play({ press }) {
			for (let lap = 0; lap < 2; lap++) {
				for (const key of ['W', 'WD', 'D', 'SD', 'S', 'SA', 'A', 'WA']) await press(key, 550);
			}
			await press('A', 3300);
		},
	},
	sheafCrowd: wave(['rangerSheaf'], () => loop(), 290, 16, { setup: crowd, hp: 1500 }),
	nooseCrowd: wave(['rangerSheaf', 'rangerNoose'], () => loop(), 290, 16, { setup: crowd, hp: 1500 }),
	focus: {
		cards: ['teeth', 'focus', 'pierce'], hp: 400, setup: ring,
		async play({ wait, press, shot }) { await press('A', 380); await wait(700); await shot('focus'); await press('A', 700); await shot('fan'); },
	},
	// A still pack of every kind: the plainest picture of a move.
	focusHold: { cards: ['focus', 'pierce'], hp: 900, setup: ring, async play({ wait, press }) { await press('A', 700); await wait(4500); } },
	recallShow: {
		cards: ['teeth', 'rangerRecall', 'rangerVolley'], hp: 900, setup: ring,
		async play({ wait, down, up, p }) { await wait(1800); await down('A'); await wait(60); await p.keyboard.press('Space'); await wait(1700); await up('A'); },
	},
	recallCrowd: wave(['rangerRecall'], () => recall(), 290, 16, { setup: crowd, hp: 1500 }),
	volleyCrowd: wave(['rangerRecall', 'rangerVolley'], () => recall(), 290, 16, { setup: crowd, hp: 1500 }),
	sheafShow: {
		cards: ['teeth', 'rangerSheaf'], hp: 900, setup: ring,
		async play({ human }) { await human(9000, loop()); },
	},
	nooseShow: {
		cards: ['teeth', 'rangerSheaf', 'rangerNoose'], hp: 900, setup: ring,
		async play({ human }) { await human(9000, loop()); },
	},
	recall: wave(['rangerRecall'], () => recall()),
	recallFlee: wave(['rangerRecall', 'rangerVolley'], () => flee),
	volley: wave(['rangerRecall', 'rangerVolley'], () => recall()),
	volleyEarly: wave(['rangerRecall', 'rangerVolley'], () => recall(), 95),
	sheaf: wave(['rangerSheaf'], () => loop(), 165, 14),
	sheafLate: wave(['rangerSheaf'], () => loop(), 290, 14),
	sheafEarly: wave(['rangerSheaf'], () => loop(), 90),
	sheafFlee: wave(['rangerSheaf', 'rangerNoose'], () => flee),
	noose: wave(['rangerSheaf', 'rangerNoose'], () => loop()),
	nooseLate: wave(['rangerSheaf', 'rangerNoose'], () => loop(), 290, 14),
	trio: wave(['focus', 'rangerRecall', 'rangerSheaf', 'rangerNoose'], () => both(), 280, 30, { ally: 'witch' }),
	boss: { cards: [...base, 'rangerRecall', 'rangerVolley', 'rangerSheaf', 'rangerNoose'], hp: 1500, setup: boss, async play({ human }) { await human(22000, both()); } },
	elite: { cards: [...base, 'rangerSheaf', 'rangerNoose'], hp: 1500, setup: elites, async play({ human }) { await human(12000, loop()); } },
	bossSheaf: { cards: [...base, 'rangerSheaf'], hp: 1500, setup: boss, async play({ human }) { await human(16000, loop()); } },
};
