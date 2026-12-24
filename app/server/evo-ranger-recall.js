// #762 «Все ко мне» and «Второй бросок». A thrown knife stays in the ground where its flight ended. A dash
// calls them all: they come to the hero through whoever is between. A caught bunch may leave again at once.
import { distance, position, round } from './smithy-native.js';
import { count, effectSource } from './arsenal-effects.js';

export const RECALL = 'rangerRecall', VOLLEY = 'rangerVolley';
const MOST = 24, FAR = 700, PULL = .1, HALF = 10, CATCH = 26, LONGEST = 1.6;
const HIT = .6, TIMES = 3, AGAIN = .7, REACH = 380, FAN = .55;
const power = c => c.power * (c.b.teeth ? .78 : 1);
const store = s => (s.rangerKnives ??= { ground: [], casts: [], id: 0 });

export function reset(s) {
	s.rangerKnives = null;
}

export function land(s, p, a) {
	if (!s?.gear?.rangerRecall) return;
	const v = store(s);
	v.id = v.id % 9999 + 1;
	v.ground.push({ id: v.id, x: p.x, y: p.y, a });
	if (v.ground.length > MOST) v.ground.shift();
}

// Every knife of the hero ends here. One that lodged for the second card of the hero lands when that card lets it go.
export function thrown(c, shot, a, lodged) {
	if (!c.b.rangerRecall || lodged) return;
	const { onHit, onEnd } = shot;
	let done = false;
	const rest = q => {
		if (!done) land(c.s, q, a);
		done = true;
	};
	shot.onEnd = q => { onEnd?.(q); rest(q); };
	shot.onHit = (q, e) => { onHit?.(q, e); if (q.pierce <= 1) rest(q); };
}

// The dash is accepted, the hero still stands at its start. Knives on their way home keep going: every dash has its own.
export function call(room, h) {
	if (h.dash) store(h.arsenalState).casts.push({ dir: { x: h.dash.x, y: h.dash.y }, at: room.time, knives: null });
}

// The end of the dash. If all the knives are ahead of it, nothing comes and nothing is spent.
function start(c, q, v) {
	const { room, h } = c, near = v.ground.filter(k => distance(k, h) < FAR);
	if (!near.some(k => (k.x - h.x) * q.dir.x + (k.y - h.y) * q.dir.y < 0)) return false;
	v.ground = v.ground.filter(k => !near.includes(k));
	q.knives = near.map(k => ({ ...k, hit: new Set() }));
	q.at = room.time;
	q.total = near.length;
	q.hits = new Map();
	count(h, RECALL);
	room.fx.push(['forgefx', h.pid, 30, round(h.x), round(h.y), q.total]);
	return true;
}

function fly(c, q, dt) {
	const { room, h, api } = c, age = room.time - q.at - PULL, src = effectSource(c.src, RECALL);
	if (age <= 0) return;
	const go = Math.min(1150, 350 + 2600 * age) * dt, before = q.knives.length;
	q.knives = q.knives.filter(k => {
		const from = position(k), d = distance(k, h), u = Math.min(1, go / (d || 1));
		k.x += (h.x - k.x) * u;
		k.y += (h.y - k.y) * u;
		for (const e of api.nearLine(room, from, k, HALF)) {
			const n = q.hits.get(e) ?? 0;
			if (e.dead || n >= TIMES || k.hit.has(e) || api.edge(from, k, e) >= e.r + HALF) continue;
			k.hit.add(e);
			q.hits.set(e, n + 1);
			room.hurtEnemy(e, power(c) * HIT, h, src);
			count(h, 'rangerThrough');
		}
		return distance(k, h) >= CATCH && age < LONGEST;
	});
	const caught = before - q.knives.length;
	if (caught) room.fx.push(['forgefx', h.pid, 31, round(h.x), round(h.y), caught]);
}

function volley(c, q) {
	const { room, h, api } = c, a = Math.atan2(q.dir.y, q.dir.x), shot = { ...c, kind: 'volley', range: REACH, target: null, L: c.L };
	for (let i = 0; i < q.total; i++) {
		// Terminal damage: two dozen knives at once must not set off every card two dozen times.
		api.missile(shot, position(h), a + FAN * ((i + .5) / q.total - .5), AGAIN * (c.b.teeth ? .78 : 1), false).src = effectSource(c.src, VOLLEY);
	}
	count(h, VOLLEY);
	room.fx.push(['forgefx', h.pid, 32, round(h.x), round(h.y), round(a * 100)]);
}

export function tick(c, dt) {
	const { h, s, b } = c, v = s.rangerKnives;
	if (!v?.casts.length) return;
	v.casts = v.casts.filter(q => {
		if (!q.knives) return h.dash || h.dashPath ? true : start(c, q, v);
		fly(c, q, dt);
		if (q.knives.length) return true;
		if (b.rangerVolley) volley(c, q);
		return false;
	});
}

// Knives in the ground: [id, x, y, lean] each. On their way home: [id, x, y] each.
export const groundRow = s => {
	const v = s.rangerKnives;
	return v?.ground.length ? v.ground.flatMap(k => [k.id, round(k.x), round(k.y), round(k.a * 100)]) : 0;
};
export const flightRow = s => {
	const all = s.rangerKnives?.casts.flatMap(q => q.knives ?? []) ?? [];
	return all.length ? all.flatMap(k => [k.id, round(k.x), round(k.y)]) : 0;
};
