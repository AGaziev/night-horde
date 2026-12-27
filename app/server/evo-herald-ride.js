// #687. «С ветерком» and «Каток»: a dash throws the hero into his own bell and it carries him through the crowd.
// The client moves its hero, so the server only follows the path and decides who has been hit.
import { distance, angle, point, position, round } from './smithy-native.js';
import { count, effectSource } from './arsenal-effects.js';
import { brute, ordinary } from './evo-common.js';
import { carried, mount, mounted, release } from './evo-puppet.js';
import { DUCK, LIE, SLIP, free, lie, near, stopped, tumble } from './evo-herald-body.js';
import { DASH } from '../public/shared/mobility.js';
import { wake } from './evo-herald-tail.js';

const RIDE = 1.6, MORE = .2, CAP = 4, FAST = 2.2, TURN = 480, HULL = 46;
const ICE = { step: 40, life: 6, most: 34, r: 42, hold: 62, grip: .8 };
// One ride never outlasts LONGEST, however he circles. A ride begun on the ice is short, and the next one waits a little.
const LONGEST = 6, AGAIN = { pause: 1, ride: 2.5 };

function board(room, h, v, seconds, laid) {
	const now = room.time;
	// The bell is under him now, not on the grass.
	v.bell = null;
	v.ride = { born: now, cap: now + CAP + DASH.duration, hits: 0, laid, hit: new Map(), last: 0 };
	mount(room, h, seconds, { speed: FAST, glide: true, turn: TURN });
	h.vaultUntil = h.mount.until;
}

export function startRide(room, h, v) {
	board(room, h, v, DASH.duration + RIDE, false);
	count(h, 'heraldRide');
}

function more({ h }, v, seconds) {
	if (v.ride.laid) return;
	h.mount.until = h.vaultUntil = Math.max(h.mount.until, Math.min(v.ride.cap, h.mount.until + seconds));
}

// The bell rebounds from a body it cannot throw, like a bumper car. The room moves the hero by a short dash step.
function rebound({ room, h }, e) {
	const a = angle(e, h);
	h.bumpId = e.id;
	h.bumpUntil = room.time + .5;
	if (h.dash || h.trap) return;
	h.moveEpoch = (h.moveEpoch ?? 0) + 1;
	h.dash = { x: Math.cos(a), y: Math.sin(a), left: .07 };
	h.fx = h.mvx = h.dash.x;
	h.fy = h.mvy = h.dash.y;
	h.movedT = room.time;
}

function plough(c, v, old, api) {
	const { room, h } = c, q = v.ride, now = room.time, len = distance(old, h);
	const mid = { x: (old.x + h.x) / 2, y: (old.y + h.y) / 2 }, src = effectSource(c.src, 'heraldRide');
	for (const e of near(room, mid, HULL + len / 2 + 6)) {
		// A late packet makes one long step: only what lies on the way counts then.
		if (e.dead || (len > 60 ? api.edge(old, h, e) : distance(mid, e) - len / 2) > HULL + e.r || (q.hit.get(e.id) ?? 0) > now) continue;
		if (e.hold && e.hold.h !== h || e.hold?.key === 'heraldHat') continue;
		const side = Math.sin(angle(h, e) - v.course) >= 0 ? 1 : -1, a = v.course + side * (.45 + .5 * Math.random());
		q.hit.set(e.id, now + .8);
		if (wake(c, v, e, v.course)) { bang(c, v, e); continue; }
		if (e.hold?.key === 'heraldBody') release(e);
		if (e.dead || e.hold) continue;
		bang(c, v, e);
		if (tumble(c, e, { a, dist: 135, dmg: c.power, src, down: .8 })) {
			more(c, v, MORE);
			continue;
		}
		room.hurtEnemy(e, c.power * 1.5, h, src);
		if (!(e.boss || e.bk || e.elite || e.champion || e.def.special || e.def.body)) continue;
		q.hit.set(e.id, now + .3);
		more(c, v, MORE);
		count(h, 'heraldBumper');
		rebound(c, e);
		break;
	}
}

function bang({ room, h }, v, e) {
	v.ride.hits++;
	v.ride.last = room.time;
	count(h, 'heraldRammed');
	room.fx.push(['forgefx', h.pid, 20, round((e.x + h.x) / 2), round((e.y + h.y) / 2), v.ride.hits]);
}

function finish(c, v) {
	const { room, h } = c, now = room.time;
	v.ride = null;
	v.rode = now;
	h.mount = null;
	h.vaultUntil = now + .25;
	room.fx.push(['forgefx', h.pid, 21, round(h.x), round(h.y), round(v.course * 100)]);
	for (const e of near(room, h, 104)) {
		const d = distance(h, e);
		if (e.dead || d > 104 + e.r || !free(e, now) || !ordinary(e, now)) continue;
		if (brute(e)) lie(c, e, DUCK, 0, .5);
		else tumble(c, e, { a: angle(h, e), dist: 62, air: .26, rest: LIE, down: .5, dmg: 0 });
	}
}

const on = (ice, p, now, from = 0, r = ICE.r) => ice.some(q => now - q.at >= from && distance(q, p) < r);

function rink(c, v, old) {
	const { room, h } = c, now = room.time, ice = v.ice ??= [], q = v.ride;
	if (ice.length && ice[0].at + ICE.life < now) v.ice = ice.filter(s => s.at + ICE.life >= now);
	if (q && !q.laid) {
		if (!h.dash) {
			// Packets come in lumps: every point of the way since the last one gets its ice, or the track has holes.
			let last = v.ice.at(-1);
			if (!last || last.ride !== q) v.ice.push(last = { ...position(old), at: now, ride: q });
			while (distance(last, h) >= ICE.step) v.ice.push(last = { ...point(last, angle(last, h), ICE.step), at: now, ride: q });
			if (v.ice.length > ICE.most) v.ice.splice(0, v.ice.length - ICE.most);
		}
		if (on(v.ice, h, now, .8) && !(q.crossed > now)) {
			q.crossed = now + .6;
			q.cap = Math.min(q.cap + 1, q.born + LONGEST);
			more(c, v, .5);
		}
	} else if (v.ice.length) {
		const here = on(v.ice, h, now, 0, q ? ICE.hold : ICE.r);
		if (q) {
			if (here && now < q.born + AGAIN.ride) h.mount.until = h.vaultUntil = now + ICE.grip;
		} else if (!here) v.off = true;
		else if (v.off && !(now - v.rode < AGAIN.pause) && now - v.moved < .1 && !carried(h, now) && !h.dash) {
			v.off = false;
			board(room, h, v, ICE.grip, true);
			count(h, 'heraldAgain');
			room.fx.push(['forgefx', h.pid, 22, round(h.x), round(h.y)]);
		}
	}
	if (!v.ice.length) return;
	for (const o of room.heroes.values()) {
		if (o !== h && o.st === 0 && !o.offline && !mounted(o, now + .15) && on(v.ice, o, now)) mount(room, o, .4, { speed: 1.35 });
	}
	if (room.tickNo % 2) return;
	const box = v.ice.reduce((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
	const mid = { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 };
	for (const e of near(room, mid, Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 + ICE.r)) {
		if (e.dead || e.hold || e.slipAt > now || !on(v.ice, e, now, .25) || !free(e, now) || !ordinary(e, now)) continue;
		e.slipAt = now + 3;
		count(h, 'heraldRink');
		if (brute(e)) { lie(c, e, DUCK, 0, .5); continue; }
		room.fx.push(['forgefx', h.pid, 23, round(e.x), round(e.y)]);
		tumble(c, e, { a: angle(e, h), dist: 64, air: .55, kind: SLIP, rest: LIE, down: .5, dmg: 0 });
	}
}

export function stepRide(c, v, old, api) {
	const { room, h } = c, now = room.time, q = v.ride;
	if (q) {
		if (!h.mount || now >= h.mount.until || (now > q.born + .4 && now - v.moved > .24 && stopped(h, v, now))) finish(c, v);
		else plough(c, v, old, api);
	}
	if (c.b.heraldRink) rink(c, v, old);
}

export function dropRide(h, v) {
	if (v.ride) h.mount = null;
	v.ride = v.ice = null;
}

// [since, hits, last hit]; the end of the ride is in p[16][10]
export const rideRow = ({ ride: q }) => (q ? [round(q.born * 100), q.hits, round(q.last * 100)] : 0);
export const iceRow = v => v.ice?.length ? v.ice.flatMap(q => [round(q.x), round(q.y), round(q.at * 100)]) : 0;
