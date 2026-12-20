// The Horde 2.0 Lord uses the same telegraphs, countdowns and reconnect stream
// as the waltz. Build the visible shapes first. Hit tests use those exact rows.
import { FINALE, PLAYER_RADIUS } from '../public/shared/content.js';
import { circleOverlapsArc, circleOverlapsRect } from '../public/shared/combat-geometry.js';

const { round, cos, sin, PI } = Math;
const disc = (x, y, r) => ['warn', round(x), round(y), r];
const ring = (x, y, r0, r1) => ['lring', round(x), round(y), round(r0), round(r1)];
const blade = (x, y, angle, arc, r) => ['lcone', round(x), round(y), round(angle * 1000) / 1000, arc, r];

function lane(x, y, angle, half, width) {
	const dx = cos(angle) * half, dy = sin(angle) * half;
	return ['bline', round(x - dx), round(y - dy), round(x + dx), round(y + dy), width];
}

function overlaps(h, [type, x, y, a, b, c]) {
	const dx = h.x - x, dy = h.y - y, r = PLAYER_RADIUS;
	switch (type) {
		case 'warn': return dx * dx + dy * dy < (a + r) ** 2;
		case 'lring': return dx * dx + dy * dy > (a - r) ** 2 && dx * dx + dy * dy < (b + r) ** 2;
		case 'lcone': return circleOverlapsArc(h.x, h.y, r, x, y, a, b * PI / 360, c);
		case 'bline': {
			// Project into the rectangular lane's own axes, including its flat ends.
			const len = Math.hypot(a - x, b - y);
			const ux = (a - x) / len, uy = (b - y) / len;
			return circleOverlapsRect(dx * ux + dy * uy, dy * ux - dx * uy, r,
				{ x: 0, y: -c / 2, width: len, height: c });
		}
	}
}

// One row of the score per attack. Staggered impacts are all visible from
// the first tick, each with its own deadline. Never more than five shapes.
const attacks = {
	// Diagonal escape from the cross centred on the farthest player.
	crosscut: {
		cue: 'guards', pct: .30, times: [1.2], far: true,
		shapes: ({ x, y, a, span }) => [lane(x, y, a, span, 58), lane(x, y, a + PI / 2, span, 58)],
	},
	// Meteors follow the direction the target was running when warned.
	comet: {
		cue: 'pincer', pct: .27, times: [1.2, 1.5, 1.8],
		shapes: ({ x, y, heading }, i) => [disc(x + i * 112 * cos(heading), y + i * 112 * sin(heading), 60)],
	},
	// The cleave also catches players directly behind the Lord.
	shears: {
		cue: 'bow', pct: .31, times: [1.2],
		shapes: ({ lord, a }) => [a, a + PI].map(dir => blade(lord.x, lord.y, dir, 32, 305)),
	},
	// Two inward breaks. Step outside the first, or stop between the two.
	undertow: {
		cue: 'flood', pct: .29, times: [1.4, 1.8], far: true,
		shapes: ({ lord, d }, i) => {
			const radius = Math.max(180, d) - i * 115;
			return [ring(lord.x, lord.y, radius - 35, radius + 35)];
		},
	},
	// Slip into one of the two alleys between three parallel cuts.
	trident: {
		cue: 'guards', pct: .30, times: [1.2], far: true,
		shapes: ({ x, y, a, span }) => [-146, 0, 146].map(k => lane(x - k * sin(a), y + k * cos(a), a, span, 54)),
	},
	// An exploding core and a separate rim leave a safe band.
	eclipse: {
		cue: 'pincer', pct: .30, times: [1.4],
		shapes: ({ x, y }) => [disc(x, y, 52), ring(x, y, 145, 210)],
	},
	// Three narrow blades turn in succession. Go against the sweep.
	clock: {
		cue: 'whirl', pct: .26, times: [1.2, 1.5, 1.8],
		shapes: ({ lord, a }, i) => [blade(lord.x, lord.y, a + i * PI / 5, 22, 425)],
	},
	// A straight cut stops at the target, then its tip explodes.
	hammer: {
		cue: 'guards', pct: .32, times: [1.2, 1.6], far: true,
		shapes: ({ lord, x, y, a, d }, i) => i ? [disc(x, y, 80)]
			: [lane((lord.x + x) / 2, (lord.y + y) / 2, a, Math.max(1, d / 2), 64)],
	},
	// Five separate blasts at the distance of the nearest player.
	crown: {
		cue: 'pincer', pct: .28, times: [1.2],
		shapes: ({ lord, a, d }) => Array.from({ length: 5 }, (_, i) => {
			const dir = a + i * 2 * PI / 5, radius = Math.max(115, d);
			return disc(lord.x + radius * cos(dir), lord.y + radius * sin(dir), 58);
		}),
	},
	// Three bars descend from the farthest hero towards the Lord.
	guillotine: {
		cue: 'steps', pct: .28, times: [1.2, 1.5, 1.8], far: true,
		shapes: ({ x, y, a, span }, i) => [lane(x - i * 122 * cos(a), y - i * 122 * sin(a), a + PI / 2, span, 66)],
	},
};
const rotation = Object.keys(attacks);

// Vary the opener even for short fights. Advance only when a strike actually
// starts, so a phase change or Last Waltz cannot burn unseen attacks.
export function livingCombo(fin, beats) {
	if (beats[0][0] === 'midnight') return beats;
	fin.livingOffset ??= Math.floor(Math.random() * rotation.length);
	fin.livingIndex ??= fin.livingOffset;
	const count = fin.phase === 1 ? 2 : 1;
	const extra = Array.from({ length: count }, (_, i) => [rotation[(fin.livingIndex + i) % rotation.length]]);
	const opener = ['guards', 'chain', 'mark'].includes(beats[0][0]) ? 1 : 0;
	// Only a few endings fit per phase. Rotate the single-beat closers and
	// rage combos across runs. Keep phase two's guards / chain sequence.
	const list = FINALE.waltz.combos[fin.phase - 1];
	const ending = fin.phase === 2 ? beats.slice(opener) : list[(fin.lord.atkI + fin.livingOffset) % list.length];
	return [...beats.slice(0, opener), ...extra, ...ending];
}

export function livingStrikeTime(kind) {
	return attacks[kind]?.times.at(-1);
}

export function livingStrike(room, lord, kind, alive) {
	const attack = attacks[kind];
	const range = h => Math.hypot(h.x - lord.x, h.y - lord.y);
	const targets = alive.slice().sort((a, b) => range(a) - range(b));
	const target = targets.at(attack.far ? -1 : 0) ?? lord;
	const { x, y } = target;
	const a = Math.atan2(y - lord.y, x - lord.x);
	const heading = room.time - target.movedT < .3 ? Math.atan2(target.mvy, target.mvx) : a + PI;
	const aim = { x, y, lord, a, heading, d: range(target), span: 2 * room.fin.r };
	const spent = new Set();
	let exposed = alive;
	room.fin.livingIndex = ((room.fin.livingIndex ?? 0) + 1) % rotation.length;
	room.fx.push(['lcue', attack.cue, round(lord.x), round(lord.y)]);
	for (const [i, warn] of attack.times.entries()) {
		const rows = attack.shapes(aim, i);
		for (const row of rows) room.finFx([...row, warn]);
		const inside = h => !spent.has(h) && rows.some(row => overlaps(h, row));
		const last = i === attack.times.length - 1;
		// At most one hit and one dodge opportunity per player across the whole pattern.
		room.waltzHit(room.time + warn, kind, 'boss:zone', attack.pct, exposed.filter(inside), inside,
			last ? () => room.waltzBeat(lord, kind) : null, { onHit: h => spent.add(h) });
		exposed = exposed.filter(h => !inside(h));
	}
	return room.time + livingStrikeTime(kind);
}
