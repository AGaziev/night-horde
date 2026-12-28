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
// "Stand, let the flask ripen, run on": stops when there is room and somebody to throw at, leaves when it is ripe or tight.
const stander = () => {
	let since = 0, rest = 0;
	return v => {
		const go = v.walk(), gap = Math.min(999, ...v.foes.map(f => D(f.x, f.y))), many = v.foes.filter(f => D(f.x, f.y) < 380).length;
		if (since) { if (gap < 80 || v.t - since > 1.95) { since = 0; rest = v.t + 1.5; return go; } return { x: 0, y: 0 }; }
		if (gap > 150 && many >= 4 && v.t > rest && !go.dash) { since = v.t; return { x: 0, y: 0 }; }
		return go;
	};
};
const mix = () => { const a = looper(), b = stander(); return v => { const w = b(v); return w.x || w.y ? a(v) : w; }; };
const live = (cards, at, think, more = {}) => ({ cards: [...base, ...cards], waves: true, hp: 700, at, setup: crowd(more.n), ...more, play: ({ human }) => (think ? human(more.ms ?? 20000, think()) : flee(human, more.ms ?? 20000)) });
// A prepared chase of eight for a close look: run, curl, run.
const chase = (type, n = 8) => ({ spawn }) => { for (let i = 0; i < n; i++) spawn(-200 - (i % 4) * 34, (i - n / 2) * 24, i % 3 ? type : 'skel', 1.6); };
const curl = async ({ down, up, press, wait }) => { await press('D', 1000); for (const k of ['WD', 'W', 'WA', 'A', 'SA', 'S', 'SD']) await press(k, 165); await press('D', 2600); await wait(200); };
const GLASS = [...base, 'alchemistGlass', 'alchemistShatter'];
const pack = (type, n, hp, x = -260) => ({ spawn }) => { for (let i = 0; i < n; i++) spawn(x - (i % 6) * 30, (Math.floor(i / 6) - n / 12) * 36, i % 5 ? type : 'skel', hp); };
const oneThrow = async ({ press, wait, shot }) => { await wait(1900); await shot('ripe'); await press('D', 420); await wait(120); await shot('glass'); await press('D', 500); await shot('ring'); await press('D', 900); await wait(900); };
export const scenes = {
	fuelLoop: { cards: ['teeth', 'fuel'], hp: 700, setup: chase('ghoul'), play: curl },
	lizardLoop: { cards: ['teeth', 'fuel', 'alchemistSalamander'], hp: 700, setup: chase('ghoul', 14), async play(x) { await curl(x); await curl(x); } },
	fuelDash: { cards: ['teeth', 'fuel'], hp: 700, setup: chase('ghoul'), async play({ press, dash }) { await press('D', 1500); await dash('D', 300); await press('D', 1800); } },
	glassThrow: { cards: GLASS, hp: 900, setup: pack('ghoul', 26, 8), play: oneThrow },
	// F5 while the crowd stands in glass: the state comes back with the snapshot. A lone fight waits for the page on a pause.
	glassReload: { cards: GLASS, hp: 900, setup: ({ h, spawn }) => { h.weapons.clear(); pack('ghoul', 18, 9)({ spawn }); spawn(-250, 100, 'brute', 9); }, async play({ p, press, wait, shot }) {
		await wait(1900); await press('D', 520); await wait(150); await shot('before');
		await p.reload();
		await p.waitForFunction(() => window.__nh?.game?.running && __nh.renderer.sprites.ready && __nh.game.latest()?.p.length, null, { timeout: 40000 }).catch(() => {});
		await p.getByText('Продолжить', { exact: true }).click(); await wait(120); await shot('reloaded'); await wait(700); await shot('later');
	} },
	// Among the glass the big ones only crack and keep walking.
	glassElite: { cards: GLASS, hp: 1500, setup: ({ spawn }) => { pack('ghoul', 16, 9)({ spawn }); spawn(-300, 60, 'ram', 3); const e = spawn(-270, -70, 'brute', 6); if (e) e.elite = true; }, async play({ press, wait, shot }) {
		await wait(1900); await press('D', 480); await wait(60); await shot('crack'); await press('D', 300); await shot('walk'); await press('D', 500); await shot('later'); await wait(600);
	} },
	// The partner throws, this page only watches.
	glassPartner: { hero: 'ranger', cards: ['width'], hp: 900, ally: 'alchemist', allyAt: [60, -70], setup: ({ room, ally, spawn, gearOf }) => {
		pack('ghoul', 22, 8)({ spawn });
		ally.arsenal = gearOf(GLASS);
		const own = room.tick, from = room.time;
		room.tick = function (dt) { if (this.time - from > 2.6 && this.time - from < 4) ally.x += 160 * dt; return own.call(this, dt); };
	}, async play({ wait, shot }) { await wait(1500); await shot('hand'); await wait(1450); await shot('glass'); await wait(700); await shot('ring'); await wait(1400); } },
	// The same small loop three times: every one must light.
	fuelThrice: { cards: [...base, 'teeth', 'fuel'], hp: 900, setup: ({ spawn }) => { for (let i = 0; i < 26; i++) spawn(-190 - (i % 6) * 34, (i - 13) * 18, i % 3 ? 'ghoul' : 'skel', 2); }, async play({ press }) { for (let i = 0; i < 3; i++) { await press('D', 1500); await press('W', 260); await press('A', 420); await press('S', 420); } await press('D', 1200); } },
	fuelPlay: live(['teeth', 'fuel'], 120, looper),
	fuelFlee: live(['teeth', 'fuel'], 120, null),
	lizardPlay: live(['teeth', 'fuel', 'alchemistSalamander'], 200, looper, { n: 26 }),
	lizardFlee: live(['teeth', 'fuel', 'alchemistSalamander'], 200, null, { n: 26 }),
	glassPlay: live(['alchemistGlass'], 120, stander),
	glassFlee: live(['alchemistGlass'], 120, null),
	shatterPlay: live(['alchemistGlass', 'alchemistShatter'], 200, stander, { n: 26 }),
	allThree: live(['teeth', 'special', 'quicksilver', 'fuel', 'alchemistGlass', 'alchemistShatter'], 300, mix, { n: 46, ally: 'witch', hp: 900 }),
	bossDuel: { cards: [...base, 'fuel', 'alchemistGlass', 'alchemistSalamander', 'alchemistShatter'], hp: 900, setup: boss, play: ({ human }) => human(16000, mix()) },
};
