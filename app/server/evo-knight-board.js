// #687 «Трамплин» and «Акробаты». A dash leaves the shield on a log. The pursuit hurries onto it and is
// thrown back over the heads, the last one together with the shield. With the development the jumpers build
// a tower that topples after the hero.
import { brute, ordinary } from './evo-common.js';
import { held, release } from './evo-puppet.js';
import { castLamp, count } from './arsenal-effects.js';
import { angle, distance, point, round } from './smithy-native.js';
import { RUN, SKY, STACK, bowl, free, hit, light, spark, take, tumble, wrap } from './evo-knight-body.js';

const LIFE = 4.5, LIFE_TOWER = 6, BACK = .45, FAST = .12, MOST = 16, PROPER = 4;
const GRAND = .6, TOSS = .62, FACE = .26; // the return with the last jumper, the return by way of the boss
const CALL = 240, CROWD = 14, TOUCH = 34, GRIP = 72;
const FLY = 210, AIR = .62, CLEAR = 120, REST = 3;
const TALL = 5, TIER = 290, STEP = 38, TEETER = .22, TOPPLE = .36, IDLE = .9, PAUSE = .8;

// The screen is much lower than it is wide: a shield left above or below is lost from sight first.
const upright = d => Math.abs(d.y);
const seen = (h, p, x = 640, y = 360) => Math.abs(h.x - p.x) < x && Math.abs(h.y - p.y) < y;
const shown = (h, p) => Math.abs(h.x - p.x) < 600 && p.y - h.y < 330 && p.y - h.y > -TIER;
// The tower grows upwards: a shield left above the hero has less screen over it, so its tower is lower.
const tallest = (h, p) => Math.min(TALL, Math.floor((375 - Math.max(0, h.y - p.y)) / STEP));
export const layAt = h => (h.dash ? point(h, Math.atan2(h.dash.y, h.dash.x), 90 * upright(h.dash)) : { x: h.x, y: h.y });

const heroes = room => [...room.heroes.values()].filter(h => h.st === 0 && !h.offline);

function lay(c, v) {
	const { room, h } = c, now = room.time, at = v.lay;
	v.lay = null;
	if (v.board && !v.board.back) end(c, v);
	const p = v.board = { lamp: c.lamp, at: now, x: at.x, y: at.y, until: now + (c.b.knightAcrobats ? LIFE_TOWER : LIFE), next: now + .15, scan: 0, jumps: 0,
		boingAt: 0, hits: new Map(), tower: [], towerAt: 0, topAt: 0, falls: 0, fall: null, idle: 0, seenAt: now, back: 0, home: BACK, toss: null };
	count(h, 'knightSpringboard');
	// Whoever was already holding him goes first.
	for (const e of room.grid.query(p.x, p.y, GRIP + room.maxEnemyR, [])) if (free(e, now) && distance(p, e) < GRIP) call(c, v, p, e, true);
}

function call(c, v, p, e, close = false) {
	take(c, e, 'run', 1.6, [RUN, 1], { ghost: false, debt: false, calm: true, data: { close }, move(b) {
		if (v.board !== p || p.back) return release(b);
		// The hero has come closer than the shield: back to the usual pursuit.
		if (!b.hold.data.close && distance(b, c.h) < distance(b, p) * .8) return release(b);
		if (distance(b, p) < 8) return;
		return { x: p.x - b.x, y: p.y - b.y, speed: Math.min(240, Math.max(150, b.speed * 1.8)) };
	} });
}

// Back over the crowd, towards its thickest part, never next to a living hero.
function landing(c, p, e, clear = CLEAR) {
	const { room, h } = c, back = angle(h, p), all = heroes(room), pack = [];
	for (const o of room.grid.query(p.x, p.y, 270, [])) if (o !== e && !o.dead && !o.hold && distance(p, o) > 120) pack.push(angle(p, o));
	let best = null, most = -Infinity;
	for (let i = -3; i <= 3; i++) {
		const a = back + i * Math.PI / 9, at = point(p, a, FLY * (1 - .4 * Math.abs(Math.sin(a))) + (e.id % 5 - 2) * 12);
		if (all.some(o => distance(o, at) < clear)) continue;
		let k = -Math.abs(i) * .4 + (e.id * 13 % 7) * .12;
		for (const b of pack) if (Math.abs(wrap(b - a)) < .35) k++;
		if (k > most) { most = k; best = at; }
	}
	return best ?? point(p, back, FLY);
}

function jump(c, p, e) {
	const now = c.room.time;
	p.boingAt = now;
	p.jumps++;
	e.boingUntil = now + REST;
	count(c.h, 'knightBoing');
	const last = p.jumps >= MOST;
	// A long flight: the knight may walk half a screen under it.
	tumble(c, e, landing(c, p, e, last ? CLEAR + 90 : CLEAR), { air: last ? .9 : AIR, lie: 1, harm: last ? 2 : 1.2, from: 'knightSpringboard', high: last ? SKY : true,
		land: b => { spark(c, last ? 34 : 32, b); bowl(c, b, last ? 70 : 40, last ? 6 : 2, 'knightSpringboard'); } });
	return last;
}

function climb(c, p, e) {
	const now = c.room.time, i = p.tower.length, x = e.x, y = e.y;
	let t = 0;
	const q = take(c, e, 'tower', 9, [STACK, i], { data: { i }, move(b, dt) {
		if (p.fall) {
			const k = lean(p, c.room.time), r = Math.sin(k * Math.PI / 2) * (i + .6) * STEP;
			b.x = p.x + Math.cos(p.fall.a) * r;
			b.y = p.y + Math.sin(p.fall.a) * r;
			return;
		}
		t = Math.min(1, t + dt / .16);
		b.x = x + (p.x - x) * t;
		b.y = y + (p.y - y) * t;
	} });
	if (!q) return;
	p.boingAt = p.topAt = now;
	p.tower.push(e);
	p.idle = now + IDLE;
	e.boingUntil = now + REST;
}

const lean = (p, now) => { const u = Math.max(0, Math.min(1, (now - p.fall.at - TEETER) / TOPPLE)); return u * u; };

function topple(c, p) {
	const { h, room } = c, now = room.time;
	const aim = { x: h.x + h.mvx * h.speed * .3 * +(now - h.movedT < .2), y: h.y + h.mvy * h.speed * .3 * +(now - h.movedT < .2) };
	let a = angle(p, aim);
	// A friend on the way: beside him, not on him.
	for (const o of heroes(room)) {
		if (o === h) continue;
		const d = wrap(angle(p, o) - a);
		if (distance(p, o) < p.tower.length * STEP + 50 && Math.abs(d) < .5) a -= Math.sign(d || 1) * (.7 - Math.abs(d));
	}
	p.fall = { at: now, a };
	count(h, 'knightAcrobats');
}

function crash(c, p) {
	const { room, h } = c, now = room.time, n = p.tower.length, a = p.fall.a;
	for (const e of p.tower) {
		if (e.dead || e.hold?.key !== 'tower') continue;
		tumble(c, e, { x: e.x + Math.cos(a) * 10, y: e.y + Math.sin(a) * 10 }, { air: .1, lie: 1, harm: 1.3, from: 'knightAcrobats' });
	}
	const far = Math.max(80, n * STEP + 24);
	let got = 0;
	for (const e of room.grid.query(p.x + Math.cos(a) * far / 2, p.y + Math.sin(a) * far / 2, far / 2 + 50 + room.maxEnemyR, [])) {
		const x = e.x - p.x, y = e.y - p.y, k = x * Math.cos(a) + y * Math.sin(a), side = y * Math.cos(a) - x * Math.sin(a);
		if (e.dead || k < 0 || k > far + e.r || Math.abs(side) > 42 + e.r || e.hold?.key === 'fall') continue;
		if (light(e, now) && (!e.hold || e.hold.h === h)) {
			const out = Math.sign(side || 1) * 26;
			if (tumble(c, e, { x: e.x - Math.sin(a) * out, y: e.y + Math.cos(a) * out }, { air: .2, lie: 1, harm: 1.5, from: 'knightAcrobats' })) got++;
		} else if (!e.hold && !e.outpost && !e.caravan) {
			hit(c, e, e.boss || e.elite ? 1.1 + .2 * n : 1.5, 'knightAcrobats');
			if (!e.dead && brute(e)) room.stun(e, .5);
			got++;
		}
	}
	count(h, 'knightTimber', got);
	c.room.fx.push(['forgefx', h.pid, 31, round(p.x), round(p.y), round(a * 100), n]);
	p.tower = [];
	p.fall = null;
	p.towerAt = now + PAUSE;
	p.boingAt = now;
}

function tower(c, v, p) {
	const now = c.room.time;
	if (p.fall) {
		if (now < p.fall.at + TEETER + TOPPLE) return;
		const n = p.tower.length;
		crash(c, p);
		// A proper tower is the end of the show, a stub deserves one more try while there is time and it can be seen.
		if (n >= PROPER || ++p.falls > 1 || now + PAUSE + 1 > p.until || !shown(c.h, p)) end(c, v);
		return;
	}
	const n = p.tower.length;
	if (!n) return;
	if (n > 1 && (n >= tallest(c.h, p) && now > p.topAt + .3 || now >= p.idle || !shown(c.h, p) && now > p.topAt + .2 || now >= p.until - .1 || c.h.dash)) return topple(c, p);
	if (n === 1 && now >= p.idle) {
		const [e] = p.tower;
		p.tower = [];
		p.towerAt = now + PAUSE;
		if (e.hold?.key === 'tower') tumble(c, e, { x: e.x + 24, y: e.y + 10 }, { air: .2, lie: .6 });
	}
}

function end(c, v, home = BACK) {
	const p = v.board;
	c = castLamp(c, p.lamp);
	if (p.fall || p.tower.length > 1) {
		if (!p.fall) topple(c, p);
		crash(c, p);
	}
	for (const e of held(c.h, 'tower')) release(e);
	for (const e of held(c.h, 'run')) release(e);
	p.back = c.room.time;
	p.home = home;
}

export function boardStep(c, v) {
	const { room, h, b } = c, now = room.time;
	if (!b.knightSpringboard) return;
	if (v.lay) lay(c, v);
	const p = v.board;
	if (!p) return;
	c = castLamp(c, p.lamp);
	if (p.back) {
		if (p.toss && !p.toss.done && now >= p.back + FACE) {
			p.toss.done = true;
			spark(c, 33, p.toss);
			if (!p.toss.e.dead) hit(c, p.toss.e, 2, 'knightSpringboard');
		}
		if (now >= p.back + p.home) v.board = null;
		return;
	}
	if (seen(h, p)) p.seenAt = now;
	if ((now >= p.until || now > p.seenAt + .8) && !p.fall) return end(c, v);
	const near = room.grid.query(p.x, p.y, CALL + room.maxEnemyR, []), waiting = held(h, 'run');
	if (now >= p.scan) {
		p.scan = now + .1;
		const all = heroes(room);
		let n = waiting.length;
		for (const e of near) {
			if (n >= CROWD) break;
			const d = distance(p, e);
			if (d > CALL || !free(e, now) || e.boingUntil > now) continue;
			let hero = null, hd = Infinity;
			for (const o of all) { const k = distance(e, o); if (k < hd) { hd = k; hero = o; } }
			if (!hero || d > hd || Math.abs(wrap(angle(e, p) - angle(e, hero))) > 1.31) continue;
			call(c, v, p, e);
			n++;
		}
	}
	if (b.knightAcrobats) tower(c, v, p);
	if (p.back) return;
	// One body at a time: each jump is seen and heard.
	if (now >= p.next && !p.fall) {
		let first = null, best = TOUCH;
		for (const e of waiting) {
			const d = distance(p, e) - e.r;
			if (e.hold && d < best) { best = d; first = e; }
		}
		if (first) {
			p.next = now + FAST;
			// A tower beyond the edge of the screen is of no use: there they simply jump.
			if (b.knightAcrobats && now >= p.towerAt && p.tower.length < tallest(h, p) && shown(h, p)) {
				p.next = now + .16;
				climb(c, p, first);
			} else if (!p.tower.length && jump(c, p, first)) return end(c, v, GRAND);
		}
	}
	for (const e of near) {
		if (e.dead || e.hold || e.outpost || e.caravan) continue;
		const d = distance(p, e), big = brute(e) && ordinary(e, now);
		if (!(e.boss ? d < (waiting.length ? 110 : 190) + e.r : (big || e.elite || e.champion || e.def.special) && d < 40 + e.r)) continue;
		if (e.boss && !waiting.length && !p.tower.length) {
			if (now < p.at + .4) continue;
			// Nobody to jump: the shield springs into the boss's forehead by itself.
			end(c, v, TOSS);
			p.toss = { x: e.x, y: e.y - e.r * .6, e, done: false };
			return;
		}
		if (p.hits.get(e.id) > now) continue;
		p.hits.set(e.id, big ? Infinity : now + .8);
		p.boingAt = now;
		spark(c, 33, e);
		hit(c, e, e.boss ? 1 : big ? .8 : 1.2, 'knightSpringboard');
		if (e.dead || !big) continue;
		room.knock(e, p.x, p.y, 30);
		room.stun(e, .6);
	}
}

// [start, x, y, end, last boing, tower height, fall start, fall angle, return start, its length, the boss on the way]
export function boardRow(v) {
	const p = v.board;
	if (!p) return 0;
	return [round(p.at * 100), round(p.x), round(p.y), round(p.until * 100), round(p.boingAt * 100), p.tower.length,
		p.fall ? round(p.fall.at * 100) : 0, p.fall ? round(p.fall.a * 100) : 0, p.back ? round(p.back * 100) : 0,
		...(p.back ? [round(p.home * 100), ...(p.toss ? [round(p.toss.x), round(p.toss.y)] : [])] : [])];
}
