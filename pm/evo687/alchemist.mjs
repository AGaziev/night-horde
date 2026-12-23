// Fights of the alchemist for #687. human() sees only the screen and decides every 180 ms.
const base = ['edge', 'ratchet', 'width'];
const D = (x, y) => Math.hypot(x, y);
// Only the ordinary horde: no elite, no event. A pack is already on the way.
const crowd = (n = 18) => ({ room, spawn }) => {
	room.events.next = room.nextEliteT = room.nextInvasionT = Infinity;
	for (let i = 0; i < n; i++) { const a = i * 2.4, r = 230 + 9 * i; spawn(Math.cos(a) * r, Math.sin(a) * r * .8, i % 4 === 0 ? 'skel' : i % 9 === 4 ? 'brute' : 'ghoul', 2); }
};
const boss = ({ spawn }) => { spawn(260, -40, 'ram', 1); for (let i = 0; i < 6; i++) spawn(-260 - 20 * i, -90 + i * 36, 'ghoul', 1.5); };
const away = v => {
	let x = 0, y = 0;
	for (const f of v.foes) { const d = D(f.x, f.y) || 1; if (d < 300) { x -= f.x / d / d; y -= f.y / d / d; } }
	const l = D(x, y);
	return l ? { x: x / l, y: y / l } : { x: 1, y: 0 };
};
// Never read the card: straight away from whoever is near, a dash when somebody is close.
const flee = (human, ms) => human(ms, v => ({ ...away(v), dash: v.foes.filter(f => D(f.x, f.y) < 70).length >= 2 }));
const curls = [1, 0, .7, .7, 0, 1, -.7, .7, -1, 0, -.7, -.7, 0, -1, .7, -.7];
// "Make a small loop in front of the chase": runs, sees followers and a long line, turns one way until it burns.
const looper = () => {
	let turn = -1, left = 0;
	return v => {
		const chase = v.foes.filter(f => D(f.x, f.y) < 250), near = v.foes.some(f => D(f.x, f.y) < 46), fires = v.state?.[4]?.length || 0;
		if (left > 0 && !near) {
			left--; turn = (turn + 1) % 8;
			if (fires && left < 6) left = 0;
			return { x: curls[turn * 2], y: curls[turn * 2 + 1] };
		}
		const go = v.walk(), oil = (v.state?.[3]?.length || 0) / 2;
		if (chase.length >= 3 && oil > 10 && !near) { left = 9; turn = (Math.round(Math.atan2(go.y, go.x) / (Math.PI / 4)) + 8) % 8; }
		return go;
	};
};
// "Run right over them": lets the small ones catch up, then turns into the nearest file. A giant goes for the crowd.
const stomper = () => v => {
	const small = new Set(), ex = v.extra;
	for (let i = 0; i < (ex?.[3]?.length || 0); i += 4) small.add(ex[3][i]);
	const minis = v.foes.filter(f => small.has(f.id)).concat((ex?.[4] || []).map(k => ({ x: k[1] - v.me.x, y: k[2] - v.me.y }))), big = v.foes.filter(f => !small.has(f.id));
	const nearest = list => list.slice().sort((a, b) => D(a.x, a.y) - D(b.x, b.y))[0];
	if (ex?.[5]?.[0]) { const f = nearest(v.foes.filter(f => D(f.x, f.y) < 330)); return f ? { x: f.x, y: f.y } : null; }
	const m = nearest(minis);
	if (m && D(m.x, m.y) < 120 && !big.some(f => D(f.x, f.y) < 44)) return { x: m.x, y: m.y };
	v.foes = big;
	return v.walk();
};
const mix = () => { const a = looper(), b = stomper(); return v => (v.extra?.[3]?.length || v.extra?.[4]?.length || v.extra?.[5]?.[0] ? b(v) : a(v)); };
const live = (cards, at, think, more = {}) => ({ cards: [...base, ...cards], waves: true, hp: 700, at, setup: crowd(more.n), ...more, play: ({ human }) => (think ? human(more.ms ?? 20000, think()) : flee(human, more.ms ?? 20000)) });
// A prepared chase of eight for a close look: run, curl, run.
const chase = (type, n = 8) => ({ spawn }) => { for (let i = 0; i < n; i++) spawn(-200 - (i % 4) * 34, (i - n / 2) * 24, i % 3 ? type : 'skel', 1.6); };
const curl = async ({ down, up, press, wait }) => { await press('D', 1000); for (const k of ['WD', 'W', 'WA', 'A', 'SA', 'S', 'SD']) await press(k, 165); await press('D', 2600); await wait(200); };
export const scenes = {
	fuelLoop: { cards: ['teeth', 'fuel'], hp: 700, setup: chase('ghoul'), play: curl },
	lizardLoop: { cards: ['teeth', 'fuel', 'alchemistSalamander'], hp: 700, setup: chase('ghoul', 14), async play(x) { await curl(x); await curl(x); } },
	fuelDash: { cards: ['teeth', 'fuel'], hp: 700, setup: chase('ghoul'), async play({ press, dash }) { await press('D', 1500); await dash('D', 300); await press('D', 1800); } },
	tinyTurn: { cards: ['alchemistTiny'], hp: 700, setup: chase('ghoul', 10), async play({ press }) { await press('D', 2300); await press('S', 900); await press('D', 900); await press('W', 900); await press('D', 1200); } },
	giantTurn: { cards: ['alchemistTiny', 'alchemistGiant'], hp: 700, setup: chase('ghoul', 16), async play({ press }) { await press('D', 2300); await press('S', 700); await press('A', 2400); await press('S', 600); await press('D', 1500); } },
	// The same small loop three times: every one must light.
	fuelThrice: { cards: [...base, 'teeth', 'fuel'], hp: 900, setup: ({ spawn }) => { for (let i = 0; i < 26; i++) spawn(-190 - (i % 6) * 34, (i - 13) * 18, i % 3 ? 'ghoul' : 'skel', 2); }, async play({ press }) { for (let i = 0; i < 3; i++) { await press('D', 1500); await press('W', 260); await press('A', 420); await press('S', 420); } await press('D', 1200); } },
	// A row of shieldbearers in the way of a giant.
	giantShields: { cards: ['alchemistTiny', 'alchemistGiant'], hp: 700, setup: ({ spawn }) => { for (let i = 0; i < 6; i++) spawn(-200 - (i % 3) * 30, (i - 3) * 24, 'ghoul', 1.2); for (let i = 0; i < 9; i++) spawn(290 + (i % 3) * 60, (i - 4) * 34, 'shield', i % 2 ? 1 : 6); }, play: ({ human }) => human(9000, stomper()) },
	fuelPlay: live(['teeth', 'fuel'], 120, looper),
	fuelFlee: live(['teeth', 'fuel'], 120, null),
	lizardPlay: live(['teeth', 'fuel', 'alchemistSalamander'], 200, looper, { n: 26 }),
	lizardFlee: live(['teeth', 'fuel', 'alchemistSalamander'], 200, null, { n: 26 }),
	tinyPlay: live(['alchemistTiny'], 120, stomper),
	tinyFlee: live(['alchemistTiny'], 120, null),
	giantPlay: live(['alchemistTiny', 'alchemistGiant'], 200, stomper, { n: 26 }),
	giantFlee: live(['alchemistTiny', 'alchemistGiant'], 200, null, { n: 26 }),
	early: live(['fuel', 'alchemistTiny'], 60, mix, { n: 10 }),
	allThree: live(['teeth', 'special', 'quicksilver', 'fuel', 'alchemistTiny', 'alchemistGiant'], 300, mix, { n: 46, ally: 'witch', hp: 900 }),
	allLizard: live(['teeth', 'special', 'quicksilver', 'fuel', 'alchemistTiny', 'alchemistSalamander'], 300, mix, { n: 46, ally: 'witch', hp: 900 }),
	bossDuel: { cards: [...base, 'fuel', 'alchemistTiny', 'alchemistSalamander', 'alchemistGiant'], hp: 900, setup: boss, play: ({ human }) => human(16000, mix()) },
};
