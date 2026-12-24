// #761 «Щитом вперёд» and «Напролом». The dash gathers the horde before the shield into one heap across
// the way. The heap falls and the sword comes down on it.
import { ordinary } from './evo-common.js';
import { held, heldBy } from './evo-puppet.js';
import { angle, point, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { PILE, free, hit, light, spark, take, tumble, wrap } from './evo-knight-body.js';

const WIDE = 82, NOSE = 60, MANY = 24;
const ROW = 7, STEP = 18, NEAR = 58, DEEP = 18;
const CARRY = .25; // the shield slides on for a moment after the dash, or nobody would see the heap
const PUSH = 2, STRAIGHT = 40 * Math.PI / 180, STOP = .12;
const FALL = 44, LIE = 1.3, OPEN = 1.6;
const WINDUP = .16, REACH = 1.5, HARM = 1.9, EACH = .05;
export const DOUBLE = 2;

export function ramStart(room, h, v) {
	if (!h.arsenal.knightRam || !h.dash) return;
	const a = Math.atan2(h.dash.y, h.dash.x);
	v.shield = null;
	v.swings = v.swings.filter(q => q.push);
	const w = h.weapons.get(h.startWeapon);
	if (w) w.a = Math.max(w.a, .7); // the sword waits for the heap
	v.ram = { at: room.time, a, last: { x: h.x, y: h.y }, push: 0, still: 0, big: new Set(), slots: new Set(), stop: false, n: 0 };
	count(h, 'knightRam');
}

const place = (h, q, slot) => {
	const row = Math.floor(slot / ROW), u = (slot % ROW - (ROW - 1) / 2) * STEP + (row & 1 ? STEP / 2 : 0), s = NEAR + row * DEEP - Math.abs(u) * .12;
	return { x: h.x + Math.cos(q.a) * s - Math.sin(q.a) * u, y: h.y + Math.sin(q.a) * s + Math.cos(q.a) * u };
};

// The free place nearest to where the body has met the shield, front row first.
function slotFor(q, u) {
	for (let row = 0; row * ROW < MANY; row++) {
		let best = -1, near = STEP * 2.2;
		for (let i = 0; i < ROW; i++) {
			const d = Math.abs((i - (ROW - 1) / 2) * STEP - u);
			if (d < near && !q.slots.has(row * ROW + i)) { near = d; best = row * ROW + i; }
		}
		if (best >= 0) return best;
	}
	for (let i = 0; i < MANY; i++) if (!q.slots.has(i)) return i;
	return -1;
}

function scoop(c, q) {
	const { room, h } = c, now = room.time, from = q.last, nx = Math.cos(q.a), ny = Math.sin(q.a);
	const long = Math.max(0, (h.x - from.x) * nx + (h.y - from.y) * ny);
	for (const e of room.grid.query(from.x + nx * long / 2, from.y + ny * long / 2, long / 2 + NOSE + WIDE + room.maxEnemyR, [])) {
		if (e.dead || e.outpost || e.caravan || heldBy(e, h, 'pile')) continue;
		const s = (e.x - from.x) * nx + (e.y - from.y) * ny, u = (e.y - from.y) * nx - (e.x - from.x) * ny;
		if (s < -6 || s > long + NOSE + e.r || Math.abs(u) > WIDE + e.r * .5) continue;
		if (free(e, now)) {
			const slot = q.slots.size < MANY ? slotFor(q, u * .7) : -1;
			if (slot < 0) { room.knock(e, h.x, h.y, 60); continue; }
			const got = take(c, e, 'pile', 4, [PILE, slot], { data: { slot }, end: () => q.slots.delete(slot), move(b, dt) {
				const to = place(h, q, slot), k = Math.min(1, dt * 22);
				b.x += (to.x - b.x) * k;
				b.y += (to.y - b.y) * k;
			} });
			if (got) { q.slots.add(slot); q.n++; count(h, 'knightRamBody'); }
			continue;
		}
		if (e.hold || q.big.has(e)) continue;
		if (!e.boss && ordinary(e, now) && light(e, now)) continue;
		q.big.add(e);
		hit(c, e, 1.4, 'knightRam');
		spark(c, 11, e);
		if (e.dead) continue;
		const side = u < 0 ? -10 : 10;
		if (!e.boss) { room.knock(e, e.x + ny * side, e.y - nx * side, 60); room.stun(e, .6); }
		// A brute is shoved off the way: half of a late crowd are brutes, and the push would never begin.
		if (e.boss || e.elite || e.champion || e.bk) q.stop = true;
	}
	q.last = { x: h.x, y: h.y };
}

function heave(c, v, q, api) {
	const { room, h, area, power, b } = c, now = room.time, list = held(h, 'pile'), a = q.a;
	v.ram = null;
	for (const e of list) {
		const u = (e.y - h.y) * Math.cos(a) - (e.x - h.x) * Math.sin(a), to = point(e, a + u * .004, FALL + e.id % 5 * 5);
		e.ramUntil = now + OPEN;
		tumble(c, e, to, { air: .2, lie: LIE });
	}
	const range = (c.k.range + 7 * (area - 1)) * REACH;
	const at = now + WINDUP;
	v.swings.push({ at, span: .22, origin: h, a, sign: v.turn, half: 1.35, reach: range, src: api.sourceFor(c),
		damage: power * HARM * (1 + (b.knightOnrush ? EACH * list.length : 0)), push: 40, fell: true, hits: 0, seen: new Set(), progress: 0 });
	v.turn = -v.turn;
	const w = h.weapons.get(c.id);
	if (w) w.a = Math.max(w.a, .42);
	room.fx.push(['forgefx', h.pid, 42, round(at * 100), round(a * 100), round(range), -v.turn, list.length, round(h.x), round(h.y)]);
	if (list.length) count(h, 'knightRamHit');
}

export function ramStep(c, v, old, len, api) {
	const q = v.ram, { room, h, b } = c, now = room.time;
	if (!q) return;
	scoop(c, q);
	if (h.dash) return;
	if (!q.push) q.push = now;
	if (now - q.push < CARRY && !q.stop) return;
	if (!b.knightOnrush || q.stop) return heave(c, v, q, api);
	q.still = len > .01 ? 0 : q.still + 1;
	const dt = room.time - (q.tick ?? room.time);
	q.tick = now;
	const off = len > .01 ? Math.abs(wrap(angle(old, h) - q.a)) : 0;
	if (now - q.push > PUSH || q.still * Math.max(dt, 1 / 30) > STOP || off > STRAIGHT) return heave(c, v, q, api);
}

// [start, 1 in the dash or 2 behind it, direction, end of the push]
export function ramRow(v) {
	const q = v.ram;
	return q ? [round(q.at * 100), q.push ? 2 : 1, round(q.a * 100), q.push ? round((q.push + PUSH) * 100) : 0] : 0;
}
