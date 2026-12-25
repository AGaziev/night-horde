// #752. The witch: a steered flight and a toad out of a circle. human() sees only the screen.
const crowd = (n = 40, hp = 2) => ({ spawn }) => {
	for (let i = 0; i < n; i++) { const a = i * 2.4, r = 150 + (i % 8) * 34; spawn(Math.cos(a) * r, Math.sin(a) * r * .7, i % 5 ? 'ghoul' : 'skel', hp); }
};
const plain = ['blast', 'edge'];
const dir = (x, y) => { const l = Math.hypot(x, y) || 1; return { x: x / l, y: y / l }; };
const heap = (v, r = 330) => { const c = v.foes.filter(f => Math.hypot(f.x, f.y) < r); return c.length ? { x: c.reduce((a, f) => a + f.x, 0) / c.length, y: c.reduce((a, f) => a + f.y, 0) / c.length, n: c.length } : null; };
const tight = v => v.foes.filter(f => Math.hypot(f.x, f.y) < 75).length;

// Reads the card: turns in the air towards the thickest side, dashes when it gets tight.
const flier = v => {
	const q = v.extra?.[0], h = heap(v, 260);
	if (q && h && Math.hypot(h.x, h.y) > 24) return dir(h.x, h.y);
	const w = v.walk();
	return { x: w.x, y: w.y, dash: tight(v) >= 2 };
};
// Runs round the pack that follows her and goes for the lit place when the circle is nearly closed.
const ringer = v => {
	const g = v.extra?.[1], s = ringer;
	if (g?.length > 1 && (g[3] > 0 || v.extra[2])) return { ...dir(g[4] - v.me.x, g[5] - v.me.y), dash: tight(v) >= 4 };
	const h = heap(v, 420);
	if (!h) return v.walk();
	const d = Math.hypot(h.x, h.y) || 1, want = s.wide ?? 125, pull = Math.max(-.8, Math.min(.8, (d - want) / 60));
	return { ...dir(h.x / d * pull - h.y / d, h.y / d * pull + h.x / d), dash: tight(v) >= 3 };
};
const both = v => (v.extra?.[0] && !(v.extra?.[1]?.length > 1) ? flier(v) : ringer(v));
// Runs one circle after another, each round the place where the pack was when it began.
const lapper = () => { let a = null, seen = 0; return v => {
	if (v.extra?.[0]) { a = null; return flier(v); }
	const g = v.extra?.[1], toad = v.extra?.[2]?.[5] ?? 0;
	if (toad !== seen || a && v.t > a.till) { seen = toad; a = null; }
	if (g?.length > 1) return { ...dir(g[4] - v.me.x, g[5] - v.me.y), dash: false };
	if (!a) { const h = heap(v, 260); if (!h) return v.walk(); const d = dir(h.x, h.y); a = { x: v.me.x + d.x * 100, y: v.me.y + d.y * 100, till: v.t + 5.5 }; }
	const x = a.x - v.me.x, y = a.y - v.me.y, d = Math.hypot(x, y) || 1, pull = Math.max(-.8, Math.min(.8, (d - 100) / 60));
	return { ...dir(x / d * pull - y / d, y / d * pull + x / d), dash: tight(v) >= 3 };
}; };
// One calm, even circle straight through a standing crowd, then a walk away to watch the toad (#752, the mushrooms part the crowd).
const lane = () => { let c = null; return v => {
	c ??= { x: v.me.x, y: v.me.y + 125 };
	if (v.extra?.[2]) { const h = heap(v, 200); return h ? { ...dir(-h.x, -h.y), dash: false } : { x: 0, y: 0 }; }
	const x = c.x - v.me.x, y = c.y - v.me.y, d = Math.hypot(x, y) || 1, pull = Math.max(-.8, Math.min(.8, (d - 125) / 50));
	return { ...dir(x / d * pull + y / d, y / d * pull - x / d), dash: false };
}; };
const start = at => ({ room }) => { room.time = at; room.bossAt = []; room.events.next = room.nextEliteT = Infinity; };
const wave = (cards, think, at, more = {}) => ({ cards, waves: true, hp: 600, async play({ human }) { await human(more.ms ?? 20000, think); }, ...more, setup(x) { start(at)(x); more.pre?.(x); } });

// One and the same fight before and after #752: the place, the seed, the health, the crowd, the partner and the elite.
// The first dash goes straight at the elite in both, then every version plays its own cards.
const pairStart = ({ room, h, spawn }) => {
	for (let i = 0; i < 46; i++) { const a = i * 2.4, r = 170 + (i % 8) * 34; spawn(Math.cos(a) * r, Math.sin(a) * r * .7, i % 5 ? 'ghoul' : 'skel', 2); }
	const e = room.spawnEnemy('brute', [h], 8, [h.x + 215, h.y + 25]);
	room.setElite(e, 'armored');
};
const pairPlay = think => { let t0 = null; return v => {
	t0 ??= v.t;
	const e = v.foes.filter(f => f.type === 4).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0], age = v.t - t0;
	return age < 1.6 && e ? { ...dir(e.x, e.y), dash: age > .5 && age < 1 } : think(v);
}; };

export const scenes = {
	pair: wave(['blast', 'edge', 'sabbath', 'witchFlight', 'witchVirage', 'witchCircle', 'witchTsar'], pairPlay(lapper()), 280, { ms: 25000, hp: 1500, ally: 'ranger', allyAt: [-120, 60], pre: pairStart }),
	lane: { cards: ['witchCircle'], hp: 1500, setup({ room, h, spawn }) {
		start(200)({ room });
		for (let i = 0; i < 74; i++) { const a = i * 2.4, r = 30 + (i % 10) * 26; if (Math.hypot(Math.cos(a) * r, Math.sin(a) * r + 125) > 70) spawn(Math.cos(a) * r, 125 + Math.sin(a) * r, i % 5 ? 'ghoul' : 'skel', 6); }
	}, async play({ human }) { await human(11000, lane()); } },
	flight: wave([...plain, 'witchFlight'], flier, 200, { pre: crowd(44, 2) }),
	virage: wave([...plain, 'witchFlight', 'witchVirage'], flier, 280, { ms: 5000, pre: crowd(64, 2) }),
	circle: wave([...plain, 'witchCircle'], ringer, 200, { pre: crowd(44, 2) }),
	tsar: wave([...plain, 'witchCircle', 'witchTsar'], ringer, 280, { ms: 16000, hp: 2000, pre: crowd(70, 3) }),
	sabbathFlight: wave([...plain, 'sabbath', 'cackle', 'witchFlight'], flier, 240, { pre: crowd(50, 3) }),
	together: wave([...plain, 'sabbath', 'witchFlight', 'witchCircle', 'witchTsar'], both, 280, { ms: 16000, hp: 2000, pre: crowd(70, 3) }),
	idle: wave([...plain, 'witchFlight', 'witchCircle'], null, 200, { pre: crowd(44, 2) }),
	early: wave(['witchCircle'], ringer, 75, { pre: crowd(16, 1) }),
	ally: wave([...plain, 'sabbath', 'witchFlight', 'witchCircle', 'witchTsar'], both, 280, { hp: 900, ally: 'ranger', allyAt: [-120, 60], pre: crowd(50, 2) }),
	boss: wave([...plain, 'witchFlight', 'witchVirage', 'witchCircle', 'witchTsar'], both, 240, { hp: 1500, pre({ room, h }) { room.spawnEnemy('ram', [h], 3, [h.x + 260, h.y + 40]); } }),
};
