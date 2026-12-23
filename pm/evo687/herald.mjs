// #687. The ringer: a butt, a ride, a stop. Every move has a player who read the card and one who just runs.
const len = p => Math.hypot(p.x, p.y) || 1;
const deck = ['teeth', 'spring', 'width', 'edge'];

// Where most of the visible crowd is, near bodies first.
const crowd = (v, r = 420) => {
	let x = 0, y = 0, n = 0;
	for (const f of v.foes) { const d = len(f); if (d > r) continue; x += f.x / d; y += f.y / d; n++; }
	return n ? { x: x / n, y: y / n, n } : null;
};
const at = (v, q) => ({ x: q[1] - v.me.x, y: q[2] - v.me.y });

const minds = {
	run: () => null,
	// Runs from the chase. The bell is at the shoulder and there is somebody to hit: turns to it.
	hat(v, m) {
		const q = v.extra?.[0];
		if (!q || q[0] === 2 || v.t - q[3] / 100 < .45) { m.go = 0; return null; }
		const p = at(v, q), c = crowd(v);
		if (len(p) > 190) return null;
		if (!c || (c.n < 3 && !m.go)) return null;
		m.go = 1;
		return p;
	},
	// Dashes into the crowd and steers through its middle, then on over the ice.
	ride(v, m) {
		const c = crowd(v, 560);
		if (v.extra?.[2]) return c && len(c) > .08 ? c : { x: Math.cos(v.t), y: Math.sin(v.t) };
		const ice = v.extra?.[3];
		if (ice && v.foes.filter(f => len(f) < 60).length < 4) {
			let best = null;
			for (let i = 0; i < ice.length; i += 3) { const p = { x: ice[i] - v.me.x, y: ice[i + 1] - v.me.y }, d = len(p); if (d > 70 && d < 260 && (!best || d < len(best))) best = p; }
			if (best) return best;
		}
		if (c && c.n > 5 && v.t - (m.dash ?? -9) > 12) { m.dash = v.t; return { ...c, dash: true }; }
		return null;
	},
	// Leads the queue, stops for a moment when it is long or the chase is close.
	tail(v, m) {
		const n = v.extra?.[4]?.length ?? 0;
		if (m.stop > v.t) return { x: 0, y: 0 };
		if (n >= 5 || (n >= 2 && v.foes.filter(f => len(f) < 70).length > 3)) { m.stop = v.t + .4; return { x: 0, y: 0 }; }
		return null;
	},
	all(v, m) {
		if (v.extra?.[2]) return minds.ride(v, m);
		return minds.tail(v, m) ?? minds.hat(v, m) ?? minds.ride(v, m);
	},
	// One big foe: a bell between us goes into him, an empty line of sleigh bells too.
	duel(v, m) {
		const b = v.foes.reduce((a, f) => (!a || f.id < a.id ? f : a), null), q = v.extra?.[0];
		if (!b) return null;
		if (m.stop > v.t) return { x: 0, y: 0 };
		if ((v.extra?.[5]?.length ?? 0) >= 6) { m.stop = v.t + .4; return { x: 0, y: 0 }; }
		if (q && q[0] !== 2 && v.t - q[3] / 100 > .4 && len(at(v, q)) < 260) return at(v, q);
		const d = len(b);
		if (v.extra?.[2]) return b;
		if (d < 260 && v.t - (m.dash ?? -9) > 9) { m.dash = v.t; return { ...b, dash: true }; }
		if (d > 200) return b;
		return d < 130 ? { x: -b.x, y: -b.y } : { x: -b.y, y: b.x };
	},
	hands: () => ({ x: 0, y: 0 }),
};
const scene = (cards, mind, at = 165, extra = {}) => ({
	cards: [...deck, ...cards], hp: 500, at, waves: true, ...extra,
	async play({ human }) { const m = {}; await human(extra.ms ?? 22000, v => minds[mind](v, m)); },
});
const H = ['heraldHat', 'heraldBrood'], R = ['heraldRide', 'heraldRink'], T = ['heraldTail', 'heraldPile'];
const thick = ({ spawn }) => {
	for (let i = 0; i < 44; i++) { const a = i / 44 * 12.566, r = 240 + (i % 4) * 55; spawn(r * Math.cos(a), r * Math.sin(a), i % 9 ? (i % 2 ? 'ghoul' : 'skel') : 'brute', 1.6); }
};
const boss = ({ room, h, spawn }) => { const b = room.spawnBoss('ram', [h]); b.x = h.x + 240; b.y = h.y - 30; for (let i = 0; i < 6; i++) spawn(-300 - 25 * i, -90 + i * 36, 'ghoul', 1.5); };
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
	hat1: scene([H[0]], 'hat', 90), hat: scene(H, 'hat', 165), hatLate: scene(H, 'hat', 300), hatRun: scene(H, 'run', 165),
	ride1: scene([R[0]], 'ride', 90), ride: scene(R, 'ride', 165), rideLate: scene(R, 'ride', 300), rideRun: scene(R, 'run', 165),
	tail1: scene([T[0]], 'tail', 90), tail: scene(T, 'tail', 165), tailLate: scene(T, 'tail', 300), tailRun: scene(T, 'run', 165),
	// The server deals the hand itself: eighth choice for an evolution, thirteenth for its development.
	offer: hand(['width', 'edge', 'reach', 'grip', 'teeth', 'spring', 'width'], 'heraldHat'),
	offerNext: hand(['width', 'edge', 'reach', 'grip', 'teeth', 'spring', 'width', 'heraldHat', 'edge', 'reach', 'grip', 'width'], 'heraldBrood'),
	trio: scene([H[0], R[0], ...T], 'all', 240, { ally: 'witch', setup: thick, hp: 1500 }),
	boss: scene([H[0], R[0], ...T], 'duel', 175, { setup: boss, waves: false, ms: 20000, hp: 900 }),
	bare: scene([], 'run', 165), fork: scene(['special'], 'run', 165, { ms: 8000 }),
};
// The friend walks along the same way a second later, so he crosses the ice on foot.
const pal = ({ room, ally }) => {
	const tick = room.tick, path = [];
	ally.maxHp = ally.hp = 5000;
	room.tick = function (dt) {
		const h = this.heroes.get(1), to = (path.push([h.x, h.y]) > 30 ? path.shift() : null), d = to && Math.hypot(to[0] - ally.x, to[1] - ally.y);
		if (d > 12) {
			const v = Math.min(d, ally.speed * (ally.mount?.until > this.time ? ally.mount.speed : 1) * dt), fx = (to[0] - ally.x) / d, fy = (to[1] - ally.y) / d;
			this.onPos(2, { x: ally.x + fx * v, y: ally.y + fy * v, fx, fy, epoch: ally.moveEpoch ?? 0 });
		}
		return tick.call(this, dt);
	};
};
Object.assign(scenes, {
	rinkPal: scene(R, 'ride', 200, { ally: 'knight', setup: pal, ms: 14000 }),
	// A steep ride: up the field and back down along the track.
	rinkUp: { cards: [...deck, ...R], hp: 700, at: 200, waves: true, async play({ down, up, press, dash, wait }) { await wait(600); await down('W'); await dash('', 1900); await up('W'); await press('D', 420); await press('SA', 420); await press('S', 1700); await wait(400); } },
});
// A bad line: one packet of nine comes 200 ms late, one of forty 350 ms late, the rest wait behind it.
const lag = ({ room }) => {
	const take = room.onPos;
	let k = 0, last = 0;
	room.onPos = function (pid, msg) {
		k++;
		last = Math.max(last, Date.now() + (k % 40 === 25 ? 350 : k % 9 === 5 ? 200 : 0));
		setTimeout(() => take.call(this, pid, msg), last - Date.now());
	};
};
const straight = v => ({ x: 1, y: Math.sin(v.t * .35) * .5 });
Object.assign(minds, {
	straight,
	// Runs straight and stops only twice, on the eighth and the fifteenth second.
	twice: (v, m) => { const t = v.t - (m.from ??= v.t); return (t > 8 && t < 8.8) || (t > 15 && t < 15.8) ? { x: 0, y: 0 } : straight(v); },
});
Object.assign(scenes, {
	lagTailRun: scene([T[0]], 'straight', 180, { setup: lag, hp: 900, ms: 18000 }),
	lagPileRun: scene(T, 'straight', 240, { setup: lag, hp: 900, ms: 18000 }),
	lagPileStop: scene(T, 'twice', 240, { setup: lag, hp: 900, ms: 18000 }),
	lagRink: scene(R, 'ride', 200, { setup: lag, hp: 900, ms: 16000 }),
});
// Nobody but bats around: the bell has wings from the first head to the last roll.
const bats = ({ spawn }) => { for (let i = 0; i < 40; i++) { const a = i * 2.4, r = 150 + (i % 5) * 45; spawn(r * Math.cos(a), r * Math.sin(a), 'bat', 2.5); } };
Object.assign(scenes, { hatBats: scene([H[0]], 'hat', 90, { setup: bats, waves: false, hp: 900, ms: 10000 }) });
