// #759 «Улица» and «Площадь». A dash rings the bell, and the sound cuts a passage through the crowd, farther than
// the ringer himself gets. The same stroke throws back those at his heels. For five seconds nobody enters it from the sides or from behind. The far end stays open.
// With the second card every stroke of the bell moves the walls apart.
import { takeDashMove } from './mobility.js';
import { point, position, round } from './smithy-native.js';
import { castLamp, count, effectSource, lampPower } from './arsenal-effects.js';
import { hush, pushable, shove } from './evo-herald-push.js';

const LONG = 420, BACK = 46, HALF = 62, WIDER = 38, MOST = 3;
const LIFE = 5, SPEED = 1500, SPREAD = 260;
const STEP = 36;                       // a body slides out, it never jumps
const OPEN = 2, TOUCH = .4, BEAT = .5, SQUARE = .8, AGAIN = .6, OVER = 34;
const REAR = 110, SLAM = 70;            // one dashes away from a crowd: its first rows at his heels are thrown back
const KNOCK = 40, SWAY = .15;          // a stroke of the bell moves those at the wall that far, in that time

export function dash(room, h, v, cast) {
	if (!h.dash || !takeDashMove(room, h)) return;
	const a = Math.atan2(h.dash.y, h.dash.x), from = point(h, a, -BACK);
	const rank = h.smithy?.paths?.heraldStreet ?? 0, base = rank ? 120 : HALF;
	v.street = { base, cast, lamp: lampPower(h), ...position(from), a, start: room.time, until: room.time + (rank >= 2 ? 8 : LIFE), steps: 0, was: base, beat: room.time, rung: 0, hit: new Map(), guests: new Set(), opened: new Set(), heels: new Map() };
	if (rank === 3) {
		const middle = point(from, a, LONG / 2);
		v.street.towers = [-1, 1].map(side => ({ ...point(middle, a + side * Math.PI / 2, base), born: room.time, strike: room.time }));
		v.street.next = room.time;
	}
	count(h, 'heraldStreet');
	room.fx.push(['forgefx', h.pid, 54, round(h.x), round(h.y), round(a * 100)]);
}

const target = q => (q.base ?? HALF) + WIDER * q.steps;
export const half = (q, now) => Math.min(target(q), q.was + SPREAD * Math.max(0, now - q.beat));

function local(q, p) {
	const x = p.x - q.x, y = p.y - q.y, cx = Math.cos(q.a), cy = Math.sin(q.a);
	return { u: x * cx + y * cy, w: y * cx - x * cy };
}
const inside = (q, p, now) => { const { u, w } = local(q, p); return u > 0 && u < LONG && Math.abs(w) < half(q, now); };

// The bell has struck. It counts while the ringer is in his street.
export function rang({ room, h, b }, v, n = 1) {
	const q = v.street, now = room.time;
	if (!q || now >= q.until || now - q.start < .35 || !inside(q, h, now)) return;
	const was = half(q, now);
	if (b.heraldSquare && q.steps < MOST) {
		q.steps = Math.min(MOST, q.steps + n);
		count(h, 'heraldSquare');
	}
	q.was = was;
	q.beat = now;
	q.rung++;
	room.fx.push(['forgefx', h.pid, 55, round(h.x), round(h.y), q.steps]);
}

export function step(c, v, dt, ringAt) {
	const { room, h } = c, now = room.time, q = v.street;
	if (!q) return;
	if (now >= q.until) { v.street = null; return; }
	c = q.cast ?? castLamp(c, q.lamp);
	if (q.towers && now >= q.next) {
		q.next = now + 1;
		for (const tower of q.towers) { tower.strike = now; ringAt(tower, c); }
	}
	const wide = half(q, now), far = Math.min(LONG, BACK + (now - q.start) * SPEED), young = now - q.start < .4;
	const mid = point(q, q.a, LONG / 2), src = effectSource(c.src, 'heraldStreet');
	const nx = Math.cos(q.a), ny = Math.sin(q.a);
	hush(room, h, p => { // a wall stops them from both sides, the open end does not
		const { u, w } = local(q, p);
		return u > -14 && u < far && Math.abs(w) < wide + 14 && (u < 14 || Math.abs(w) > wide - 14);
	});
	for (const e of room.grid.query(mid.x, mid.y, Math.hypot(LONG / 2, wide + OVER) + room.maxEnemyR + (young ? REAR + SLAM : 24), [])) {
		if (e.dead) continue;
		const { u, w } = local(q, e), side = w < 0 ? -1 : 1, deep = wide + e.r - Math.abs(w), pad = e.r * .6;
		if (young && u < -pad + 2 && u > -REAR && deep > 0) {
			if (!q.opened.has(e.id)) {
				q.opened.add(e.id);
				q.heels.set(e.id, now + SWAY);
				q.hit.set(e.id, now);
				room.hurtEnemy(e, c.power * OPEN, h, src);
			}
		}
		if (now < (q.heels.get(e.id) ?? 0) && !e.dead && pushable(e, now)) shove(room, e, e.x - nx * SLAM * dt / SWAY, e.y - ny * SLAM * dt / SWAY);
		if (u < -pad || u > far + pad || deep < -OVER) { if (u > LONG) q.guests.delete(e.id); continue; }
		const free = pushable(e, now);
		// The front of the opening strikes everybody in its way once, the big ones too.
		if (young && deep > 0 && !q.opened.has(e.id)) {
			q.opened.add(e.id);
			q.hit.set(e.id, now);
			room.hurtEnemy(e, c.power * OPEN, h, src);
			if (e.dead) continue;
		}
		if (q.guests.has(e.id)) { if (deep <= 0) q.guests.delete(e.id); else continue; }
		// The stroke is felt by everybody who leans on the wall, and by the big ones inside.
		if (q.rung && now - q.beat < .12 && (q.hit.get(e.id) ?? -9) < q.beat) {
			q.hit.set(e.id, now);
			room.hurtEnemy(e, c.power * (c.b.heraldSquare ? SQUARE : BEAT), h, src);
			if (e.dead) continue;
		}
		const sway = q.rung && now - q.beat < SWAY && free && u > 0 ? KNOCK * dt / SWAY : 0;
		if (deep <= 0) {
			if (sway) shove(room, e, e.x - ny * side * sway, e.y + nx * side * sway);
			continue;
		}
		if (!young && u > LONG - 30 && deep > 24) { q.guests.add(e.id); continue; }
		if (now - (q.hit.get(e.id) ?? -9) > AGAIN) {
			q.hit.set(e.id, now);
			room.hurtEnemy(e, c.power * TOUCH, h, src);
			if (e.dead) continue;
		}
		if (!free) continue;
		// Out by the shortest way: through the nearer wall or back where he came from. He stops right at the wall and
		// leans on it: thrown any farther he would walk in and be thrown out again, and the whole crowd would tremble.
		if (u < deep && u < 40) shove(room, e, e.x - nx * Math.min(STEP, u + pad), e.y - ny * Math.min(STEP, u + pad));
		else { const d = Math.min(STEP, deep + sway) * side; shove(room, e, e.x - ny * d, e.y + nx * d); }
	}
}

// Everything the client needs to draw the walls by itself until the next stroke.
export const row = v => {
	const q = v.street;
	return q ? [round(q.x), round(q.y), round(q.a * 1000), round(q.start * 100), round(q.until * 100), LONG, round(q.was), target(q), round(q.beat * 100), q.rung] : 0;
};
