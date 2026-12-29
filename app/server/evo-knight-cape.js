// #687 «Оле!» and «Фокус». A sharp turn leaves the red cape hanging where it began. The pack lowers its
// heads and runs through the cloth, into each other or into the grass. The next turn whisks the cape off
// the fallen: there are hares under it.
import { brute, ordinary } from './evo-common.js';
import { held, heldBy } from './evo-puppet.js';
import { castLamp, count } from './arsenal-effects.js';
import { angle, distance, point, round } from './smithy-native.js';
import { CHARGE, HARE, TENT, free, hit, light, spark, take, tumble, wrap } from './evo-knight-body.js';
import { gateHit } from './evo-knight-gate.js';

const TURN = 70 * Math.PI / 180, RUNUP = 45, REACH = 320, MANY = 24;
const CLOSE = 230, AHEAD = 26;
// Somebody at his nose, a pack ahead or a whole tail on his heels, else only a flick of the cape.
const FACE = 130, NOSE = 85, FRONT = 200, PACK = 6, HEELS = 220, TAIL = 8, FLICK = 3;
// After a flick the cape is back on the shoulders at once, only the next flick waits.
const REGROW = 4, REFLICK = 2;
const SPEED = 430, CROUCH = .12, BEYOND = 125;
const TENT_R = 220, COVER = 12, TENT_TIME = 1.8, BACK = .3;
const HARES = 2.7;

// Compares the walk with the one a third of a second ago. A half turn of 45° is an ordinary correction on keys.
function turned(v, h, old, len, now) {
	const w = v.walk ??= [];
	while (w.length && now - w[0].t > .75) w.shift();
	if (len <= .01) return null;
	const a = angle(old, h);
	let base = null, run = 0;
	for (let i = w.length - 1; i >= 0; i--) if (now - w[i].t >= .09 && (!base || now - w[i].t <= .32) && Math.abs(wrap(w[i].a - a)) >= TURN) { base = w[i]; if (now - w[i].t >= .28) break; }
	if (base) for (const q of w) if (q.t <= base.t && Math.abs(wrap(q.a - base.a)) < .55) run += q.len;
	w.push({ t: now, a, len, x: old.x, y: old.y });
	if (!base || run < RUNUP) return null;
	const first = w.find(q => q.t > base.t && Math.abs(wrap(q.a - base.a)) >= .4);
	v.walk = [];
	return { x: first.x, y: first.y, a: base.a };
}

// The whole cape is for a turn made against the pack: right in front of it or with a dense tail on his heels.
// Any other turn near enemies is a flight, it only teases the nearest ones.
function daring({ room, h }, turn) {
	const now = room.time;
	let face = 0, pack = 0, tail = 0;
	for (const e of room.grid.query(h.x, h.y, FRONT + 60 + room.maxEnemyR, [])) {
		if (e.dead || e.oleUntil > now || e.hold && !free(e, now) && !heldBy(e, h, 'charge') && !heldBy(e, h, 'run') && !heldBy(e, h, 'rush')) continue;
		const d = distance(turn, e), k = Math.cos(angle(turn, e) - turn.a);
		if (k > .5) {
			if (d < FACE + (e.boss ? e.r : 0)) face += e.boss || d < NOSE + e.r ? 2 : 1;
			pack += d < FRONT;
		} else if (k < 0) tail += distance(h, e) < HEELS;
	}
	return face >= 2 || pack >= PACK || tail >= TAIL;
}

// It hangs where he was running to, so the tail behind him flies into it as well as the pack in front.
function throwCape(c, v, turn, full) {
	const { room, h } = c, now = room.time, near = [], big = [], at = { ...point(turn, turn.a, AHEAD), a: turn.a };
	let boss = null, close = 0;
	for (const e of room.grid.query(at.x, at.y, REACH + room.maxEnemyR, [])) {
		const d = distance(at, e);
		if (e.dead || d > REACH) continue;
		if (e.boss && d < CLOSE + e.r) boss = e;
		if (e.oleUntil > now) continue;
		if (free(e, now) || heldBy(e, h, 'charge') || heldBy(e, h, 'run') || heldBy(e, h, 'rush')) { near.push([d, e]); close += d < CLOSE; }
		else if (!e.hold && brute(e) && ordinary(e, now)) big.push(e);
	}
	if (close < 2 && !boss) return false;
	if (full) for (const e of big) take(c, e, 'lure', .7, [0], { calm: false, debt: false, ghost: false, move: b => ({ x: at.x - b.x, y: at.y - b.y, speed: b.speed }) });
	near.sort((p, q) => p[0] - q[0]);
	const o = v.ole = { lamp: c.lamp, at: now, x: at.x, y: at.y, a: at.a, run: new Set(v.ole?.run), boss, blows: 0, full, flapAt: now, until: now + .55, last: now };
	v.capeAt = Infinity;
	for (const [d, e] of near.slice(0, full ? MANY : FLICK)) {
		// A small own offset keeps the pack from running in one line.
		const side = (e.id * 37 % 41) - 20, a = d > 1 ? angle(e, at) : at.a;
		const tx = at.x - Math.sin(a) * side, ty = at.y + Math.cos(a) * side, dir = Math.atan2(ty - e.y, tx - e.x);
		const q = take(c, e, 'charge', 3, [CHARGE], { data: { dir, left: distance(e, { x: tx, y: ty }) + BEYOND + side, wait: CROUCH + e.id % 4 * .03, bowled: 0 }, move: charge });
		if (q) o.run.add(e);
	}
	count(h, 'knightOle');
	if (boss) {
		hit(c, boss, 1.5, 'knightOle');
		o.blows = 1.5;
		// Nobody else to tease: the cape lands on his face and stays there for a moment.
		if (o.run.size) spark(c, 20, boss);
		else { o.mask = boss; o.until = now + 1.2; }
	}
	return true;
}

function charge(b, dt, q) {
	const d = q.data;
	if ((d.wait -= dt) > 0) return;
	const step = Math.min(SPEED * dt, d.left);
	d.px = b.x; d.py = b.y;
	b.x += Math.cos(d.dir) * step;
	b.y += Math.sin(d.dir) * step;
	d.left -= step;
}

// `after` keeps the fallen down until the cape is over them.
const nose = (c, e, len, a, more) => tumble(c, e, { x: e.x + Math.cos(a) * len, y: e.y + Math.sin(a) * len },
	{ air: .24, lie: 1.05, harm: .8, from: 'knightOle', ...more });

function clash(c, v, o) {
	const { room } = c, now = room.time, run = [...o.run].filter(e => {
		if (e.dead || e.hold?.key !== 'charge') { o.run.delete(e); return false; }
		return true;
	});
	const fall = (e, len, a, more) => { o.run.delete(e); e.oleUntil = now + 3.2; nose(c, e, len, a, more); };
	const crowd = run.length ? room.grid.query(o.x, o.y, REACH + 40, []).filter(e => !e.hold && !e.dead) : [];
	for (const e of run) {
		if (!o.run.has(e)) continue;
		const d = e.hold.data;
		if (d.wait > 0) continue;
		if (Math.hypot(e.x - o.x, e.y - o.y) < 34 && !d.through) {
			d.through = true;
			o.flap = Math.cos(d.dir) >= 0 ? 1 : 2;
			o.flapAt = now;
		}
		const wall = d.px === undefined ? null : gateHit(v, { x: d.px, y: d.py }, e);
		if (wall) {
			e.x = wall.x; e.y = wall.y;
			spark(c, 20, e);
			fall(e, -16, d.dir, { lie: 1.5 });
			continue;
		}
		const p = v.board;
		if (p && !p.back && Math.hypot(e.x - p.x, e.y - p.y) < 44) {
			p.boingAt = now;
			fall(e, 170, d.dir, { air: .5, high: true });
			continue;
		}
		if (o.boss && !o.boss.dead && distance(e, o.boss) < e.r + o.boss.r) {
			if (o.blows < 4) { o.blows += .5; hit(c, o.boss, .5, 'knightOle'); }
			spark(c, 20, e);
			fall(e, -30, d.dir);
			continue;
		}
		let hitOne = false;
		for (const f of run) {
			if (f === e || !o.run.has(f) || f.hold.data.wait > 0) continue;
			if (Math.cos(f.hold.data.dir - d.dir) > 0 || distance(e, f) > (e.r + f.r) * 1.05) continue;
			spark(c, 20, { x: (e.x + f.x) / 2, y: (e.y + f.y) / 2 });
			count(c.h, 'knightBonk');
			fall(f, -20, f.hold.data.dir, { air: .2 });
			fall(e, -20, d.dir, { air: .2 });
			hitOne = true;
			break;
		}
		if (hitOne) continue;
		for (const f of crowd) {
			if (f.hold || f.dead || distance(e, f) > (e.r + f.r) * .95) continue;
			if (brute(f) || f.elite || f.def.special) {
				hit(c, f, .8, 'knightOle');
				spark(c, 20, e);
				fall(e, -24, d.dir);
				break;
			}
			if (!light(f, now) || f.oleUntil > now) continue;
			spark(c, 20, f);
			f.oleUntil = now + 3.2;
			nose(c, f, 50, d.dir);
			if (++d.bowled >= 2) fall(e, 18, d.dir);
			break;
		}
		if (o.run.has(e) && d.left <= 0) fall(e, 34, d.dir);
	}
	if (o.mask && !o.mask.dead) { o.x = o.mask.x; o.y = o.mask.y; }
	if (o.run.size) o.last = now;
}

// The middle of the thickest heap of this throw.
function heap(c, o) {
	const down = held(c.h, 'fall').filter(e => e.oleUntil > c.room.time && Math.hypot(e.x - o.x, e.y - o.y) < 260);
	let best = null, most = 0;
	for (const e of down) {
		const near = down.filter(f => distance(e, f) < 120);
		if (near.length > most) { most = near.length; best = near; }
	}
	if (!best) return null;
	const at = { x: 0, y: 0 };
	for (const e of best) { at.x += e.x / best.length; at.y += e.y / best.length; }
	return { at, list: down.filter(e => distance(at, e) < TENT_R).sort((p, q) => distance(at, p) - distance(at, q)).slice(0, COVER) };
}

function cover(c, v, o) {
	const now = c.room.time, h = heap(c, o);
	if (!h) return false;
	const tent = v.tent = { lamp: o.lamp, at: now, fx: o.x, fy: o.y, full: o.full, ...h.at, until: now + TENT_TIME + .25 };
	for (const e of h.list) {
		const x = e.x, y = e.y;
		let t = 0;
		// Still in sight while the cape lands on them.
		take(c, e, 'tent', TENT_TIME + 1, [TENT], { move(b, dt) {
			t = Math.min(1, t + dt / .3);
			b.x = x + (tent.x - x) * t * .7;
			b.y = y + (tent.y - y) * t * .7;
		} });
	}
	return true;
}

function whisk(c, v, own) {
	const { room, h } = c, now = room.time, q = v.tent;
	v.tent = null;
	v.back = { at: now, x: q.x, y: q.y };
	v.capeAt = now + BACK;
	if (own) count(h, 'knightWhisk');
	spark(c, 21, q);
	const list = held(h, 'tent');
	count(h, 'knightHares', list.length);
	list.forEach((e, i) => {
		const spread = list.length > 1 ? (i / (list.length - 1) - .5) * 3.6 : .5;
		let near = h;
		for (const o of room.heroes.values()) if (o.st === 0 && !o.offline && distance(o, q) < distance(near, q)) near = o;
		// Past the knight on both sides, so that the escape stays on the screen.
		const dir = angle(q, near) + spread;
		let t = -(i % 4) * .05;
		take(c, e, 'hare', HARES, [HARE, round(HARES * 100)], {
			data: { x: q.x, y: q.y },
			end(b, why) {
				if (why !== 'time') return;
				spark(c, 22, b);
				hit(c, b, .8, 'knightHares');
			},
			move(b, dt) {
				t += dt;
				if (t < 0 || t > HARES - .32) return;
				// One hop takes .3 s, faster in the air. The heading sways like a real hare's.
				const hop = t % .3 / .3, speed = 215 * (hop < .75 ? 1.2 : .4) * Math.max(.45, 1 - t / 4);
				let a = dir + Math.sin(t * 5 + i) * .55;
				for (const o of room.heroes.values()) if (o.st === 0 && distance(o, b) < 44) a = angle(o, b);
				b.x += Math.cos(a) * speed * dt;
				b.y += Math.sin(a) * speed * dt;
			},
		});
	});
}

export function capeStep(c, v, old, len) {
	const { room, h, b } = c, now = room.time;
	if (!b.knightOle) return;
	v.capeAt ??= now;
	if (v.back && now >= v.back.at + BACK) v.back = null;
	const at = turned(v, h, old, len, now);
	if (v.ole) {
		const o = v.ole;
		const strike = castLamp(c, o.lamp);
		clash(strike, v, o);
		// The cape waits until the last one lies down, then drops or swells over the heap.
		if (!o.run.size && now >= o.until && now > o.last + .22) {
			v.ole = null;
			v.capeAt = now + (o.full ? REGROW : BACK);
			v.flickAt = now + REFLICK;
			if (b.knightHares) {
				if (cover(strike, v, o)) v.capeAt = Infinity;
				else if (o.boss && !o.boss.dead) {
					// Nobody to cover next to a boss: three stray hares kick him instead.
					for (let i = 0; i < 3; i++) hit(strike, o.boss, .4, 'knightHares');
					spark(c, 23, o, round(o.boss.x), round(o.boss.y));
					count(h, 'knightHares', 3);
				}
			}
			if (!v.tent) v.drop = { at: now, x: o.x, y: o.y };
		}
	}
	if (v.drop && now > v.drop.at + .6) v.drop = null;
	if (v.tent) {
		// A turn made while the cape is still landing counts too, the hares only wait for it to land.
		if (at) v.tent.turned = true;
		if (now >= v.tent.until || (v.tent.turned && now > v.tent.at + .5)) whisk(castLamp(c, v.tent.lamp), v, now < v.tent.until);
		return;
	}
	if (!at || v.ole?.full) return;
	// A flick never costs him the real throw, even while it still hangs.
	const full = daring(c, at);
	if (full ? v.ole || now >= v.capeAt : !v.ole && now >= Math.max(v.capeAt, v.flickAt ?? 0)) throwCape(c, v, at, full);
}

// [mode, start, x, y, a, b]: 1 on the shoulders, 2 hangs (last flap, its side, whole or a flick, the boss
// under it), 3 a tent (from where, then whole or not),
// 4 flies back, 5 falls to the ground.
export function capeRow(v, h) {
	if (!h.arsenal.knightOle || v.capeAt === undefined) return 0;
	if (v.ole) return [2, round(v.ole.at * 100), round(v.ole.x), round(v.ole.y), round(v.ole.flapAt * 100), v.ole.flap ?? 0, +v.ole.full, v.ole.mask?.id ?? 0];
	if (v.tent) return [3, round(v.tent.at * 100), round(v.tent.x), round(v.tent.y), round(v.tent.fx), round(v.tent.fy), +v.tent.full];
	if (v.back) return [4, round(v.back.at * 100), round(v.back.x), round(v.back.y)];
	if (v.drop) return [5, round(v.drop.at * 100), round(v.drop.x), round(v.drop.y)];
	return Number.isFinite(v.capeAt) ? [1, round(v.capeAt * 100)] : 0;
}
