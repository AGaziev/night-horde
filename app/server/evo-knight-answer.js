// #761 «Ответный удар» and «Сполна». The shield looks where the knight runs and takes the blows from
// there. Every one of them makes the blade lighter, a sharp turn gives all of it back.
import { angle, distance, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { spark, wrap } from './evo-knight-body.js';

const TURN = 70 * Math.PI / 180, RUNUP = 45;
const FACE = Math.cos(70 * Math.PI / 180), SOFT = .4;
// The blade is grey, light and white after so many blows. Between two blows on the shield at least EVERY.
const STAGE = [1, 3, 5], FULL = STAGE.at(-1), EVERY = .28;
const PLATE = 46, SHOVE = 34, CROWD = 3;
const stage = n => STAGE.filter(k => n >= k).length;
const KEEP = 6, LOWER = .3;
const REACH = [1.25, 1.4, 1.55], HARM = [1.4, 2.1, 3], PUSH = [60, 85, 110];
const HALF = 2 * Math.PI / 3;

// Compares the walk with the one a third of a second ago. A half turn of 45° is an ordinary correction on keys.
// Returns how far he has turned, with the sign, and where he was running.
export function turned(v, h, old, len, now) {
	const w = v.walk ??= [];
	while (w.length && now - w[0].t > .75) w.shift();
	if (len <= .01) return null;
	const a = angle(old, h);
	let base = null, run = 0;
	for (let i = w.length - 1; i >= 0; i--) if (now - w[i].t >= .09 && (!base || now - w[i].t <= .32) && Math.abs(wrap(w[i].a - a)) >= TURN) { base = w[i]; if (now - w[i].t >= .28) break; }
	if (base) for (const q of w) if (q.t <= base.t && Math.abs(wrap(q.a - base.a)) < .55) run += q.len;
	w.push({ t: now, a, len });
	if (!base || run < RUNUP) return null;
	v.walk = [];
	return { from: base.a, by: wrap(a - base.a) };
}

const state = v => v.answer ??= { blows: 0, at: -9, a: 0, seen: -9 };

function take(room, h, q) {
	if (room.time - q.at < EVERY) return false;
	q.blows = Math.min(FULL, q.blows + 1);
	q.at = room.time;
	count(h, 'knightAnswer');
	spark({ room, h }, 40, { x: h.x + Math.cos(q.a) * 32, y: h.y + Math.sin(q.a) * 32 }, stage(q.blows));
	return true;
}

// Whoever runs into the plate is thrown back a step and does not reach the knight.
function parry({ room, h }, q) {
	const now = room.time;
	if (now - q.at < EVERY) return;
	const met = [];
	for (const e of room.grid.query(h.x, h.y, PLATE + room.maxEnemyR, [])) {
		if (e.dead || e.hold || e.boss || e.outpost || e.caravan || distance(h, e) > PLATE + e.r) continue;
		if (Math.cos(angle(h, e) - q.a) >= FACE) met.push(e);
	}
	if (!met.length || !take(room, h, q)) return;
	met.sort((a, b) => distance(h, a) - distance(h, b));
	for (const e of met.slice(0, CROWD)) {
		e.knockT = 0;
		room.knock(e, h.x, h.y, SHOVE);
		room.stun(e, .2);
	}
}

// Room.hurtPlayer asks before anything else: which share of this blow comes through.
export function guard(room, h, e) {
	const v = h.arsenalState?.evo;
	if (!h.arsenal.knightAnswer || !v || !e) return 1;
	const q = state(v), now = room.time;
	if (now - q.seen > LOWER || Math.cos(angle(h, e) - q.a) < FACE) return 1;
	take(room, h, q);
	return SOFT;
}

export function answerStep(c, v, old, len, api) {
	const { room, h, b } = c, now = room.time;
	if (!b.knightAnswer) return;
	const q = state(v), turn = turned(v, h, old, len, now);
	if (q.blows && now - q.at > KEEP) q.blows = 0;
	// The blow leaves before the shield turns with him.
	if (turn && q.blows) strike(c, v, q, turn, api);
	if (len > .01) { q.a = angle(old, h); q.seen = now; }
	if (now - q.seen < .1 && !h.dash && !v.ram) parry(c, q);
}

function strike(c, v, q, turn, api) {
	const { room, h, b, area, power } = c, n = stage(q.blows), i = n - 1, full = b.knightRepay && n === STAGE.length;
	const range = (c.k.range + 7 * (area - 1)) * REACH[i], sign = Math.sign(turn.by) || 1, half = full ? Math.PI : HALF;
	const a = turn.from + turn.by / 2, now = room.time;
	v.swings = v.swings.filter(o => o.push); // the cut under way gives place to this one
	v.swings.push({ at: now, span: .26, origin: h, a, sign, half, reach: range, src: api.sourceFor(c), damage: power * HARM[i],
		push: PUSH[i], hits: 0, seen: new Set(), progress: 0 });
	const w = h.weapons.get(c.id);
	if (w) w.a = Math.max(w.a, .3); // the usual cut does not blur this one
	room.fx.push(['forgefx', h.pid, 41, round(now * 100), round(a * 100), round(range), sign, round(half * 100), n]);
	count(h, 'knightAnswerBlow');
	count(h, 'knightAnswerHeat' + n);
	q.blows = 0;
}

// [stage, time of the last blow, where the shield looks in sixteenths of a turn]
export function answerRow(v, h) {
	const q = v.answer;
	if (!h.arsenal.knightAnswer || !q) return 0;
	return [stage(q.blows), q.blows ? round(q.at * 100) : 0, ((Math.round(q.a * 8 / Math.PI) % 16) + 16) % 16];
}
