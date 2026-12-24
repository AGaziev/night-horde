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
// "Dash through your puddles": kites as usual, and when some pools lie in one line with a crowd around them, dashes along it.
const brewer = () => v => {
	const walk = v.walk(), pools = [], ex = v.extra?.[3] || [];
	walk.dash = false;
	for (let i = 0; i + 4 <= ex.length; i += 4) pools.push({ x: ex[i] - v.me.x, y: ex[i + 1] - v.me.y, r: ex[i + 2] });
	let best = null, top = 2.5;
	for (let k = 0; k < 8; k++) {
		const a = k * Math.PI / 4, x = Math.cos(a), y = Math.sin(a);
		let n = 0;
		for (const p of pools) {
			const u = Math.max(0, Math.min(180, p.x * x + p.y * y));
			if (D(p.x - x * u, p.y - y * u) > 60 + p.r) continue;
			n++;
			for (const f of v.foes) if (D(f.x - p.x, f.y - p.y) < p.r * 1.2 + 20) n += .6;
		}
		for (const f of v.foes) if (D(f.x - x * 180, f.y - y * 180) < 60) n -= 1.2;
		if (n > top) { top = n; best = { x, y, dash: true }; }
	}
	return best ?? walk;
};
const mix = () => { const a = looper(), b = brewer(); return v => { const w = b(v); return w.dash ? w : a(v); }; };
const live = (cards, at, think, more = {}) => ({ cards: [...base, ...cards], waves: true, hp: 700, at, setup: crowd(more.n), ...more, play: ({ human }) => (think ? human(more.ms ?? 20000, think()) : flee(human, more.ms ?? 20000)) });
// A prepared chase of eight for a close look: run, curl, run.
const chase = (type, n = 8) => ({ spawn }) => { for (let i = 0; i < n; i++) spawn(-200 - (i % 4) * 34, (i - n / 2) * 24, i % 3 ? type : 'skel', 1.6); };
const curl = async ({ down, up, press, wait }) => { await press('D', 1000); for (const k of ['WD', 'W', 'WA', 'A', 'SA', 'S', 'SD']) await press(k, 165); await press('D', 2600); await wait(200); };
const pourOut = async ({ press, dash, wait, shot }) => { await press('D', 900); await press('A', 500); await press('D', 900); await press('A', 300); await dash('A', 200); await shot('dash'); await wait(500); await shot('steam'); await press('D', 1200); await press('S', 700); await shot('after'); await wait(2500); };
export const scenes = {
	fuelLoop: { cards: ['teeth', 'fuel'], hp: 700, setup: chase('ghoul'), play: curl },
	lizardLoop: { cards: ['teeth', 'fuel', 'alchemistSalamander'], hp: 700, setup: chase('ghoul', 14), async play(x) { await curl(x); await curl(x); } },
	fuelDash: { cards: ['teeth', 'fuel'], hp: 700, setup: chase('ghoul'), async play({ press, dash }) { await press('D', 1500); await dash('D', 300); await press('D', 1800); } },
	// A cooled bed of pools and a chase behind: one dash along it, then a look back. `far` is a dash where nothing is spilled.
	brewDash: { cards: [...base, 'alchemistReaction'], hp: 900, setup: chase('ghoul', 12), play: pourOut },
	chainDash: { cards: [...base, 'alchemistReaction', 'alchemistChain'], hp: 900, setup: chase('ghoul', 16), play: pourOut },
	// F5 in the middle of the vapour: the clouds and the stains come back with the snapshot. A lone fight waits for the page on a pause.
	brewReload: { cards: [...base, 'alchemistReaction', 'alchemistChain'], hp: 900, setup: ({ spawn }) => { for (let i = 0; i < 12; i++) spawn(-150 - (i % 4) * 34, (i - 6) * 20, 'brute', 9); }, async play({ p, press, dash, wait, shot }) {
		await press('D', 900); await press('A', 500); await press('D', 900); await press('A', 300); await dash('A', 200); await wait(300); await shot('before');
		await p.reload();
		await p.waitForFunction(() => window.__nh?.game?.running && __nh.renderer.sprites.ready && __nh.game.latest()?.p.length, null, { timeout: 40000 }).catch(() => {});
		await p.getByText('Продолжить', { exact: true }).click(); await wait(120); await shot('reloaded'); await wait(700); await shot('later');
	} },
	brewFar: { cards: ['alchemistReaction'], hp: 900, setup: () => {}, async play({ press, dash, wait }) { await wait(600); await dash('D', 500); await press('D', 900); await wait(2500); } },
	// The same small loop three times: every one must light.
	fuelThrice: { cards: [...base, 'teeth', 'fuel'], hp: 900, setup: ({ spawn }) => { for (let i = 0; i < 26; i++) spawn(-190 - (i % 6) * 34, (i - 13) * 18, i % 3 ? 'ghoul' : 'skel', 2); }, async play({ press }) { for (let i = 0; i < 3; i++) { await press('D', 1500); await press('W', 260); await press('A', 420); await press('S', 420); } await press('D', 1200); } },
	fuelPlay: live(['teeth', 'fuel'], 120, looper),
	fuelFlee: live(['teeth', 'fuel'], 120, null),
	lizardPlay: live(['teeth', 'fuel', 'alchemistSalamander'], 200, looper, { n: 26 }),
	lizardFlee: live(['teeth', 'fuel', 'alchemistSalamander'], 200, null, { n: 26 }),
	reactionPlay: live(['alchemistReaction'], 120, brewer),
	reactionFlee: live(['alchemistReaction'], 120, null),
	chainPlay: live(['alchemistReaction', 'alchemistChain'], 200, brewer, { n: 26 }),
	chainFlee: live(['alchemistReaction', 'alchemistChain'], 200, null, { n: 26 }),
	early: live(['fuel', 'alchemistReaction'], 60, mix, { n: 10 }),
	allThree: live(['teeth', 'special', 'quicksilver', 'fuel', 'alchemistReaction', 'alchemistChain'], 300, mix, { n: 46, ally: 'witch', hp: 900 }),
	allLizard: live(['teeth', 'special', 'quicksilver', 'fuel', 'alchemistReaction', 'alchemistSalamander'], 300, mix, { n: 46, ally: 'witch', hp: 900 }),
	bossDuel: { cards: [...base, 'fuel', 'alchemistReaction', 'alchemistSalamander', 'alchemistChain'], hp: 900, setup: boss, play: ({ human }) => human(16000, mix()) },
};
