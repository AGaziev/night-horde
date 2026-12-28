// #759. The ringer: a run between two bells, a stop, a dash. Every move has a player who read the card and one who just runs.
const len = p => Math.hypot(p.x, p.y) || 1;
const deck = ['spring', 'width', 'edge'];
const crowd = (v, r = 420) => {
	let x = 0, y = 0, n = 0;
	for (const f of v.foes) { const d = len(f); if (d > r) continue; x += f.x / d; y += f.y / d; n++; }
	return n ? { x: x / n, y: y / n, n } : null;
};
const away = (v, turn = 0) => {
	const c = crowd(v, 300) ?? { x: Math.cos(v.t), y: Math.sin(v.t) }, a = Math.atan2(-c.y, -c.x) + turn;
	return { x: Math.cos(a), y: Math.sin(a) };
};
const minds = {
	run: () => null,
	// Goes away from the big bell, then around it at the end of the line, so that the chase stays between.
	call(v) {
		const b = v.state?.[0];
		if (!b) return away(v);
		const p = { x: v.me.x - b[0], y: v.me.y - b[1] }, d = len(p), out = { x: p.x / d, y: p.y / d };
		if (d < 190) return v.foes.some(f => len(f) < 90) || d < 40 ? away(v, .3) : out;
		const k = d > 260 ? -.6 : .1;
		return { x: -out.y + out.x * k, y: out.x + out.y * k };
	},
	// Runs until the bell swings its widest and the chase is close, then stands.
	toll(v, m) {
		const swing = v.extra?.[1] ?? 0, close = v.foes.filter(f => len(f) < 110).length;
		if (m.stop > v.t) return { x: 0, y: 0 };
		if ((swing === 3 && v.foes.some(f => len(f) < 170)) || (swing >= 1 && close > 7)) { m.stop = v.t + (m.long ? 1.7 : .45); return { x: 0, y: 0 }; }
		return away(v, .95);
	},
	// Surrounded: dashes through the crowd, then stands in the street and lets the bell work.
	street(v, m) {
		const q = v.extra?.[2], close = v.foes.filter(f => len(f) < 160).length;
		if (q && v.t < q[4] / 100) return v.t - q[3] / 100 < .5 ? null : { x: 0, y: 0 };
		if (close > 4 && v.t - (m.dash ?? -9) > 12.2) { m.dash = v.t; const c = crowd(v, 200); return { x: c.x, y: c.y, dash: true }; }
		return away(v, .6);
	},
	all(v, m) {
		const w = minds.street(v, m);
		if (w?.dash || (v.extra?.[2] && v.t < v.extra[2][4] / 100)) return w;
		const swing = v.extra?.[1] ?? 0;
		return m.stop > v.t || (swing === 3 && v.foes.some(f => len(f) < 100)) ? minds.toll(v, m) : minds.call(v, m);
	},
	// A living player: looks where it is free, keeps his way for a while, turns by one key at a time and dashes away from the
	// pack. He stands only when the bell has swung wide, the pack is close and nobody bites yet.
	live(v, m) {
		const bites = v.foes.filter(f => len(f) < 48).length, close = v.foes.filter(f => len(f) < 150).length, swing = v.extra?.[1] ?? 0;
		if (m.stop > v.t && bites < 5) return { x: 0, y: 0 };
		if (m.stop > 0 && m.stop <= v.t) { m.stop = 0; m.rest = v.t + 2.2; }
		if (v.t > (m.rest ?? 0) && (swing === 3 && close >= 4 || swing === 2 && close >= 9) && bites < 3 && (!m.solo || m.solo === 'toll')) { m.stop = v.t + (m.long ? 1.5 : .45); return { x: 0, y: 0 }; }
		const free = a => {
			let n = 0;
			for (const f of v.foes) {
				const d = len(f), along = (f.x * Math.cos(a) + f.y * Math.sin(a)), side = Math.abs(f.y * Math.cos(a) - f.x * Math.sin(a));
				if (d < 60) n += along > 0 ? 3 : 0;
				if (along > 0 && along < 300 && side < 60) n += 1.6 - along / 260;
			}
			// The run bends all the time, so that the pack stays in sight.
			return n + (m.a === undefined ? 0 : .5 * Math.abs(Math.atan2(Math.sin(a - m.a - .5 * m.bend), Math.cos(a - m.a - .5 * m.bend))));
		};
		m.bend ??= 1;
		if (m.a === undefined || v.t >= m.next) {
			let best = Infinity, to = 0;
			for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, n = free(a); if (n < best) { best = n; to = a; } }
			// One key at a time: never straight back.
			const turn = m.a === undefined ? 0 : Math.atan2(Math.sin(to - m.a), Math.cos(to - m.a));
			m.a = m.a === undefined ? to : m.a + Math.sign(Math.round(turn / (Math.PI / 4))) * Math.PI / 4;
			m.next = v.t + (Math.abs(turn) > 1.2 ? .16 : .42);
			if ((!m.solo || m.solo === 'street') && v.foes.filter(f => len(f) < 140).length >= 4 && v.t - (m.dash ?? -9) > 12.2) {
				m.dash = v.t;
				return { x: Math.cos(to), y: Math.sin(to), dash: true, a: m.a = to };
			}
		}
		return { x: Math.cos(m.a), y: Math.sin(m.a) };
	},
	// One big foe: keeps him on the line between the bells.
	duel(v) {
		const b = v.foes.reduce((a, f) => (!a || f.id < a.id ? f : a), null), q = v.state?.[0];
		if (!b) return null;
		if (!q || len(b) > 260) return len(b) > 200 ? b : { x: -b.y, y: b.x };
		if (len(b) < 120) return { x: -b.x, y: -b.y };
		return { x: -b.y, y: b.x };
	},
};
const scene = (cards, mind, at = 165, extra = {}) => ({
	cards: [...deck, ...cards], hp: 700, at, waves: true, ...extra,
	async play({ human }) { const m = { long: cards.includes('heraldStrikes'), solo: extra.solo }; await human(extra.ms ?? 20000, v => minds[mind](v, m)); },
});
const C = ['heraldCall', 'heraldPeal'], T = ['heraldAlarm', 'heraldStrikes'], S = ['heraldStreet', 'heraldSquare'];
const thick = ({ spawn }) => {
	for (let i = 0; i < 44; i++) { const a = i / 44 * 12.566, r = 240 + (i % 4) * 55; spawn(r * Math.cos(a), r * Math.sin(a), i % 9 ? (i % 2 ? 'ghoul' : 'skel') : 'brute', 1.6); }
};
// An endless ordinary crowd and nothing else on the field: what the bells do is all there is to see.
const flood = ({ room, h, spawn }) => {
	const tick = room.tick;
	let n = 0;
	const more = r => { const a = n * 2.4, far = r + n % 5 * 34; n++; spawn(far * Math.cos(a), far * Math.sin(a), n % 13 ? (n % 2 ? 'ghoul' : 'skel') : 'brute', 2.2); };
	for (let i = 0; i < 60; i++) more(230);
	room.tick = function (dt) {
		if (this.tickNo % 3 === 0 && this.enemies.filter(e => !e.dead && Math.hypot(e.x - h.x, e.y - h.y) < 900).length < 95) more(620);
		return tick.call(this, dt);
	};
};
// A dense chase from one side that lives long enough to be seen.
const chase = ({ spawn, room }) => { room.events.next = room.nextEliteT = room.nextInvasionT = Infinity; for (let i = 0; i < 60; i++) spawn(-150 - 26 * (i % 10), -110 + 44 * Math.floor(i / 10), i % 11 ? (i % 2 ? 'ghoul' : 'skel') : 'brute', 4); };
const boss = ({ room, h, spawn }) => { const b = room.spawnBoss('ram', [h]); b.x = h.x + 240; b.y = h.y - 30; for (let i = 0; i < 6; i++) spawn(-300 - 25 * i, -90 + i * 36, 'ghoul', 1.5); };
// The friend walks the same way a second later: he needs the street more than the ringer.
const pal = ({ room, ally, spawn }) => {
	const tick = room.tick, path = [];
	ally.maxHp = ally.hp = 5000;
	thick({ spawn });
	room.tick = function (dt) {
		const h = this.heroes.get(1), to = (path.push([h.x, h.y]) > 24 ? path.shift() : null), d = to && Math.hypot(to[0] - ally.x, to[1] - ally.y);
		if (d > 12) {
			const v = Math.min(d, ally.speed * dt), fx = (to[0] - ally.x) / d, fy = (to[1] - ally.y) / d;
			this.onPos(2, { x: ally.x + fx * v, y: ally.y + fy * v, fx, fy, epoch: ally.moveEpoch ?? 0 });
		}
		return tick.call(this, dt);
	};
};
const hand = (cards, wanted) => ({ cards, hp: 500, setup({ room, h, spawn, smithyReward }) {
	for (let i = 0; i < 14; i++) spawn(220 + 34 * (i % 5), -120 + 60 * Math.floor(i / 5), i % 2 ? 'ghoul' : 'skel', 3);
	h.level = cards.length + 2;
	for (let seed = 1; seed < 500; seed++) {
		h.forgeSeed = seed;
		h.forgeRejects = 0;
		h.smithyChoice = null;
		smithyReward(room, h, 'level');
		if (h.smithyChoice.options.includes(wanted)) return;
	}
	throw Error('no hand with ' + wanted);
}, async play({ p, wait, shot }) { await wait(900); await p.keyboard.press('KeyR'); await wait(1200); await shot('hand'); } });
export const scenes = {
	callDeparture: {
		cards: ['heraldCall'], setup({ spawn }) {
			for (const [x, y] of [[65, 8], [96, -16], [130, 20]]) {
				const e = spawn(x, y, 'skel', 8);
				e.speed = 0;
			}
		},
		async play({ p, down, up, shot, wait }) {
			// Пороги в координатах игры: все три кадра относятся к одному оставленному колоколу.
			const ready = (phase, born) => p.waitForFunction(([phase, born]) => {
				const g = __nh.game, gear = g.myRow()?.[16], b = gear?.[8]?.[0];
				if (!b?.[6] || (born != null && b[2] !== born)) return false;
				const h = g.playerPos(g.me, {}), d = Math.hypot(h.x - b[0], h.y - b[1]);
				const call = gear[9]?.[0], u = call && (g.view.tm * 100 - call[1]) / call[2];
				if (phase === 'bell') return b[2];
				if (phase === 'ring') return call && call[0] === 0 && u > .22 && u < .72;
				if (call) return false;
				if (phase === 'approach') return d < 76;
				if (phase === 'turn') return d < 50;
				return d >= (phase === 'start' ? 96 : 87);
			}, [phase, born]);
			const born = await (await ready('bell')).jsonValue();
			await down('D');
			await ready('start', born);
			await up('D');
			await down('A');
			await ready('approach', born);
			await shot('01-approach');
			await ready('turn', born);
			await up('A');
			await down('D');
			await ready('departure', born);
			await shot('02-departure');
			await ready('ring', born);
			await shot('03-ring');
			await up('D');
			await wait(600);
		},
	},
	call1: scene([C[0]], 'call', 240, { setup: chase, ms: 14000 }), call: scene(C, 'call', 240, { setup: chase, ms: 14000 }), callLate: scene(C, 'call', 300, { hp: 1500 }), callRun: scene(C, 'run', 165),
	toll1: scene([T[0]], 'toll', 165, { setup: thick }), toll: scene(T, 'toll', 240, { setup: chase, ms: 14000 }), tollLate: scene(T, 'toll', 300, { hp: 1500 }),
	street1: scene([S[0]], 'street', 165, { setup: thick }), street: scene(S, 'street', 240, { setup: chase, hp: 1500, ms: 14000 }), streetPal: scene(S, 'street', 240, { ally: 'witch', setup: pal, hp: 1500 }),
	// The very scene `trio` of the retired moves: the same crowd, friend, health and time.
	trio: scene([C[0], T[0], ...S], 'all', 240, { ally: 'witch', setup: thick, hp: 1500 }),
	live: scene([...C, ...T, ...S], 'live', 240, { hp: 900, ms: 26000, setup: thick }),
	film: scene([...C, ...T, ...S], 'live', 240, { hp: 900, ms: 26000, setup: flood, waves: false }),
	liveCall: scene(C, 'live', 240, { hp: 900, ms: 14000, solo: 'call', setup: thick }), liveToll: scene(T, 'live', 240, { hp: 900, ms: 14000, solo: 'toll', setup: thick }), liveStreet: scene(S, 'live', 240, { hp: 900, ms: 16000, solo: 'street', setup: thick }),
	all: scene([C[0], T[0], ...S], 'all', 240, { ally: 'witch', setup: pal, hp: 1500 }), boss: scene([C[0], T[0], S[0]], 'duel', 175, { setup: boss, waves: false, hp: 900 }),
	bare: scene([], 'run', 165),
	offer: hand(['width', 'edge', 'reach', 'grip', 'teeth', 'spring', 'width'], 'heraldCall'),
	offerNext: hand(['width', 'edge', 'reach', 'grip', 'teeth', 'spring', 'width', 'heraldCall', 'edge', 'reach', 'grip', 'width'], 'heraldPeal'),
};
