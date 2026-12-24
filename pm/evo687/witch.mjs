// #687. The witch: a living broom, a living hat, a toad. human() sees only the screen.
const crowd = (n = 26, hp = 2) => ({ spawn }) => {
	for (let i = 0; i < n; i++) { const a = i * 2.4, r = 190 + (i % 6) * 34; spawn(Math.cos(a) * r, Math.sin(a) * r, i % 5 ? 'ghoul' : 'skel', hp); }
};
const plain = ['blast', 'cord', 'edge'];
const all = ['blast', 'edge'];
const dir = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
const near = v => v.foes.reduce((a, f) => (!a || Math.hypot(f.x, f.y) < Math.hypot(a.x, a.y) ? f : a), null);
const heap = v => { const c = v.foes.filter(f => Math.hypot(f.x, f.y) < 330); return c.length ? { x: c.reduce((a, f) => a + f.x, 0) / c.length, y: c.reduce((a, f) => a + f.y, 0) / c.length, n: c.length } : null; };
// Reads the card: sees the broom, runs to it, then turns on the thickest pack and jumps off beyond it.
const rider = v => {
	const b = v.extra?.[0];
	if (b?.[0] === 1) {
		const x = b[1] - v.me.x, y = b[2] - v.me.y, w = v.walk();
		if (Math.hypot(x, y) < 320 && v.foes.some(f => Math.hypot(f.x, f.y) < 260)) return dir(x, y);
		return w;
	}
	// One decision at the take-off, one correction on the way: straight over the pack and beyond.
	if (b?.[0] === 2) {
		const h = heap(v), age = v.t - b[2] / 100;
		if (rider.at !== b[2] || age > .7 && age < .9) { rider.at = b[2]; if (h && Math.hypot(h.x, h.y) > 70) rider.last = dir(h.x, h.y); }
		return rider.last ?? v.walk();
	}
	return v.walk();
};
// Cuts the way of the first pursuer: passes a step beside him.
const cutter = v => {
	const q = v.extra?.[1], f = near(v);
	if (q?.[0] !== 0 || !f) return null;
	const d = Math.hypot(f.x, f.y);
	if (d > 230) return dir(f.x, f.y);
	const lean = d > 110 ? .2 : .62, side = Math.sign(f.x * Math.cos(v.t) + f.y * Math.sin(v.t)) || 1;
	return dir(f.x / d + side * -f.y / d * lean, f.y / d + side * f.x / d * lean);
};
const feeder = v => {
	const w = cutter(v), t = v.extra?.[2];
	if (t) { const x = t[0] - v.me.x, y = t[1] - v.me.y, d = Math.hypot(x, y); if (d > 150) return dir(x - y * .4, y + x * .4); }
	return w;
};
const scene = (cards, think, more = {}) => ({ cards, waves: true, hp: 400, at: 165, async play({ human }) { await human(more.ms ?? 22000, think); }, ...more });
const start = at => ({ room }) => { room.time = at; room.bossAt = []; room.events.next = room.nextEliteT = Infinity; };
const wave = (cards, think, at, more = {}) => scene(cards, think, { ...more, setup(x) { start(at)(x); more.pre?.(x); } });

export const scenes = {
	// Rough first look, prepared crowd and prescribed keys.
	broomDemo: { cards: ['witchBroom', 'witchThief', 'blast'], hp: 900, waves: true, setup(x) { start(120)(x); crowd(30, 1.5)(x); },
		async play({ human, wait }) { await wait(300); await human(14000, rider); } },
	hatDemo: { cards: ['witchHat', 'witchToad', 'blast'], hp: 900, waves: true, setup(x) { start(120)(x); crowd(30, 1.5)(x); },
		async play({ human, wait }) { await wait(300); await human(14000, feeder); } },
	// Nobody with arms and legs around: a wisp and a bat take the broom.
	thiefSmall: { cards: ['witchBroom', 'witchThief', 'blast'], hp: 900, setup(x) { start(120)(x); for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 200 + i % 6 * 40; x.spawn(Math.cos(a) * r, Math.sin(a) * r, i % 2 ? 'wisp' : 'bat', 6); } },
		async play({ human, wait }) { await wait(300); await human(16000, rider); } },
	// Surrounded on all sides from the first second, no dash: the broom has to drop inside the ring.
	broomTrap: wave([...plain, 'witchBroom', 'witchThief'], v => ({ ...rider(v), dash: false }), 180, { ms: 9000, pre: ({ spawn }) => { for (let i = 0; i < 34; i++) { const a = i / 34 * 18.85, r = 90 + i % 5 * 22; spawn(Math.cos(a) * r, Math.sin(a) * r, i % 4 ? 'ghoul' : 'skel', 3); } } }),
	broomPlay: wave([...plain, 'witchBroom'], rider, 150),
	broomEarly: wave(['witchBroom'], rider, 75),
	thiefPlay: wave([...plain, 'witchBroom', 'witchThief'], rider, 290),
	thiefIdle: wave([...plain, 'witchBroom', 'witchThief'], null, 290),
	hatPlay: wave([...plain, 'witchHat'], cutter, 150),
	hatEarly: wave(['witchHat'], cutter, 75),
	toadPlay: wave([...plain, 'witchHat', 'witchToad'], feeder, 290),
	toadIdle: wave([...plain, 'witchHat', 'witchToad'], null, 290),
	none: wave(plain, null, 290),
	together: wave([...all, 'sabbath', 'witchBroom', 'witchHat', 'witchToad'], v => { const b = v.extra?.[0]; return b?.[0] ? rider(v) : feeder(v); }, 280, { hp: 700, ally: 'ranger', allyAt: [-120, 60], pre: crowd(40, 2) }),
	boss: wave([...all, 'witchBroom', 'witchThief', 'witchHat', 'witchToad'], v => { const b = v.extra?.[0]; return b?.[0] ? rider(v) : feeder(v); }, 240, { hp: 1500, pre({ room, h }) { room.spawnEnemy('ram', [h], 3, [h.x + 260, h.y + 40]); } }),
};
