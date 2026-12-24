// #687. «Гуськом» and «Куча-мала»: the wave puts the chase to sleep, it wanders after the hero nose to back.
// Only a stop (or a bell, or the ride) knocks one over, and the rest follow like dominoes. The fallen stay as a snoring heap.
import { distance, angle, point, position, round } from './smithy-native.js';
import { count, effectSource } from './arsenal-effects.js';
import { brute, ordinary } from './evo-common.js';
import { hold, held, heldBy, release, clearOfHeroes } from './evo-puppet.js';
import { BURIED, DOMINO, DUCK, LIE, SNORE, TRIP, YAWN, debtOf, free, lie, near, sleepOff, stopped, tumble } from './evo-herald-body.js';

const KEY = 'heraldTail';
const MOST = 10, WAVE = 3, SLEEP = 5, FIRST = 74, STEP = 31, BEAT = .1, STOP = .15, REST = .85, AIR = .22;
const HEAP = { life: 3.2, top: 6, most: 6, merge: 90, r: [34, 42, 52] };

const line = v => v.tail ??= [];

// A blow of the main wave. True: the body has fallen asleep instead of taking it now.
export function doze(c, v, wave, e) {
	const { room, h } = c, now = room.time;
	if (!c.b.heraldTail || now - v.moved > .3) return;
	if (e.boss) return jingle(c, v, e);
	const tail = line(v);
	if ((wave.slept ?? 0) >= WAVE || tail.length >= MOST || e.hold || e.awake > now || !ordinary(e, now)) return;
	const s = { e, born: now, x: e.x, y: e.y };
	if (!hold(room, h, e, KEY, SLEEP + 3, { ghost: true, move: (b, dt) => march(c, v, s, dt), end: b => {
		b.awake = room.time + 1.5;
		v.tail = line(v).filter(o => o !== s);
	} })) return;
	wave.slept = (wave.slept ?? 0) + 1;
	tail.push(s);
	count(h, 'heraldTail');
}

// The boss never sleeps, but he drops his empty sleigh bell into the line.
function jingle(c, v, boss) {
	const tail = line(v);
	if (tail.filter(s => !s.e).length >= 5 || tail.length >= MOST) return;
	tail.push({ e: null, born: c.room.time, x: boss.x, y: boss.y, boss });
	count(c.h, 'heraldJingle');
}

// The place in the queue is a point of the hero's own path, so the line repeats every turn.
function place(v, h, s) {
	let need = FIRST;
	for (const o of line(v)) {
		if (o === s) break;
		need += o.e && brute(o.e) ? 46 : STEP;
	}
	const path = v.path ?? [];
	let from = position(h);
	for (let i = path.length - 1; i >= 0; i--) {
		const d = distance(from, path[i]);
		if (d >= need) return point(from, angle(from, path[i]), need);
		need -= d;
		from = path[i];
	}
	return from;
}

function march(c, v, s, dt) {
	// Whoever waits for his turn to fall stands where he was, so the row goes down as a row.
	if (v.falls?.some(f => f.list.includes(s))) return;
	const { room, h } = c, b = s.e ?? s, now = room.time, to = place(v, h, s), d = distance(b, to);
	const late = now - s.born;
	// Nobody stopped: the one who has slept enough falls behind alone, sits down, yawns and gets all he slept through.
	if (late > SLEEP || (late > 1.5 && d > 190)) {
		if (!s.e) return void (v.tail = line(v).filter(o => o !== s));
		const owed = debtOf(b);
		release(b);
		sleepOff(c, b, YAWN, angle(b, h), .9, owed);
		count(h, 'heraldYawn');
		return;
	}
	const len = Math.min(d, (v.ride ? 460 : 250) * dt);
	if (d > .5) Object.assign(b, point(b, angle(b, to), len));
	s.x = b.x;
	s.y = b.y;
}

function collapse(c, v, from = 0, a = null) {
	const tail = line(v);
	if (!tail.length || from < 0) return;
	const part = tail.slice(from);
	(v.falls ??= []).push({ at: c.room.time, a, i: 0, list: part, seen: new Set(part.map(s => s.e?.id)), prev: position(c.h), n: part.length });
	// Whoever is already falling keeps his place until his turn.
	count(c.h, 'heraldCollapse');
	const s = c.h.arsenalStats;
	s.heraldLongest = Math.max(s.heraldLongest ?? 0, part.length);
}

// A rolling bell or the rider ran into a sleeper: the line falls from there to its end.
export function wake(c, v, e, a) {
	if (!heldBy(e, c.h, KEY)) return false;
	const i = line(v).findIndex(s => s.e === e);
	if (i >= 0 && !v.falls?.some(f => f.list.some(s => s.e === e))) collapse(c, v, i, a);
	return true;
}

function topple(c, v, f, s) {
	const { room, h } = c, src = effectSource(c.src, 'heraldTail');
	if (!s.e) {
		v.tail = line(v).filter(o => o !== s);
		if (s.boss.dead || distance(s, s.boss) > 420) return;
		room.fx.push(['forgefx', h.pid, 32, round(s.x), round(s.y), s.boss.id]);
		room.after(.3, () => { if (!s.boss.dead && h.st === 0 && c.s === h.arsenalState) room.hurtEnemy(s.boss, c.power, h, src); });
		return;
	}
	const e = s.e;
	if (e.dead || !heldBy(e, h, KEY)) return;
	const a = distance(f.prev, e) > 4 ? angle(f.prev, e) : f.a ?? v.course + Math.PI;
	f.prev = position(e);
	count(h, 'heraldFell');
	const owed = debtOf(e), pile = c.b.heraldPile ? heapAt(c, v, point(e, a, 24)) : null;
	release(e);
	const to = pile ?? point(e, a, 24), fall = (o, blow) => tumble(c, o, { src, owed: [], down: REST, ...blow,
		...(pile ? { a: angle(o, pile), dist: distance(o, pile), rest: brute(o) ? SNORE : BURIED, land: () => grow(c, pile) } : null) });
	room.fx.push(['forgefx', h.pid, 30, round(to.x), round(to.y), f.i]);
	if (!fall(e, { a, dist: 24, air: AIR, kind: DOMINO, rest: SNORE, dmg: c.power, owed })) {
		for (const d of owed) if (!e.dead) room.hurtEnemy(e, d.dmg, d.h, d.src);
		if (!e.dead) room.hurtEnemy(e, c.power, h, src);
	}
	for (const o of near(room, e, 54)) {
		if (o.dead || f.seen.has(o.id) || distance(e, o) > 40 + o.r || (o.hold && !free(o, room.time))) continue;
		f.seen.add(o.id);
		const side = angle(e, o);
		if (free(o, room.time)) fall(o, { a: side, dist: 46, air: AIR, rest: LIE, dmg: c.power * .6 });
		else room.hurtEnemy(o, c.power, h, src);
	}
}

// The heap a body falls on: the one at hand or a new one, never under a hero.
function heapAt(c, v, p) {
	const now = c.room.time, list = v.heaps ??= [], spot = clearOfHeroes(c.room, p, 64);
	let best = null, min = HEAP.merge;
	for (const q of list) {
		const d = distance(q, spot);
		if (q.until > now + .4 && d < min) {
			best = q;
			min = d;
		}
	}
	if (best) return best;
	if (list.length >= HEAP.most) list.splice(list.reduce((k, q, i) => (q.until < list[k].until ? i : k), 0), 1);
	list.push(best = { ...spot, born: now, grown: now, until: now + HEAP.life + .3, bodies: 0, seen: new Set() });
	return best;
}

function grow(c, q) {
	q.bodies++;
	q.grown = c.room.time;
}
const level = q => (q.bodies < 3 ? 1 : q.bodies < 6 ? 2 : 3);

function trip(c, v) {
	const { room, h } = c, src = effectSource(c.src, 'heraldPile'), now = room.time;
	v.heaps = v.heaps.filter(q => q.until > now);
	for (const q of v.heaps) {
		if (!q.bodies) continue;
		const r = HEAP.r[level(q) - 1];
		for (const e of near(room, q, r)) {
			if (e.dead || q.seen.has(e.id) || e.hold || distance(q, e) > r + e.r * .6) continue;
			q.seen.add(e.id);
			count(h, 'heraldPile');
			room.fx.push(['forgefx', h.pid, 31, round(q.x), round(q.y), level(q)]);
			if (!free(e, now)) {
				room.hurtEnemy(e, c.power * .5, h, src);
				continue;
			}
			if (brute(e)) {
				lie(c, e, DUCK, 0, .5);
				continue;
			}
			// Head over heels onto the top of the heap. A heap that has just caught somebody stays a little longer.
			const over = angle(e, q), to = point(q, over, 6 + 10 * Math.random());
			tumble(c, e, { a: angle(e, to), dist: distance(e, to), air: .3, kind: TRIP, rest: SNORE, down: .9, dmg: c.power * .6, src, owed: [], land: () => grow(c, q) });
			q.until = Math.max(q.until, Math.min(now + 1.6, q.born + HEAP.top));
		}
	}
}

export function stepTail(c, v, dt) {
	const { room, h } = c, now = room.time;
	if (v.tail?.length) {
		for (const s of v.tail) if (!s.e) march(c, v, s, dt);
		if (c.s.still >= STOP && !v.halted && stopped(h, v, now)) {
			v.halted = true;
			// Bodies that are already on their way down belong to the older fall.
			const at = v.tail.findIndex(s => !v.falls?.some(f => f.list.includes(s)));
			collapse(c, v, at);
		}
	}
	if (c.s.still < .01) v.halted = false;
	if (v.falls) {
		for (const f of v.falls) while (f.i < f.list.length && now >= f.at + BEAT * f.i) topple(c, v, f, f.list[f.i++]);
		v.falls = v.falls.filter(f => f.i < f.list.length);
		if (!v.falls.length) v.falls = null;
	}
	if (v.heaps?.length) trip(c, v);
	const path = v.path ??= [];
	if (!path.length || distance(path.at(-1), h) >= 6) path.push(position(h));
	if (path.length > 110) path.splice(0, path.length - 110);
}

export function dropTail(h, v) {
	for (const e of held(h, KEY)) release(e);
	v.tail = v.falls = v.heaps = v.path = null;
}

export const tailRow = v => v.tail?.length ? v.tail.filter(s => s.e).map(s => s.e.id) : 0;
export const jingleRow = v => v.tail?.some(s => !s.e) ? v.tail.filter(s => !s.e).flatMap(s => [round(s.x), round(s.y)]) : 0;
// [x, y, height, end, last body] for each heap, flat
export function heapRow(v) {
	const list = v.heaps?.filter(q => q.bodies);
	return list?.length ? list.flatMap(q => [round(q.x), round(q.y), level(q), round(q.until * 100), round(q.grown * 100)]) : 0;
}
