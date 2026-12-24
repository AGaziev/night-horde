// #730. «Шпора»: the dash ends in the saddle. The hero keeps his usual steering and rides faster,
// a great sword on the side where the crowd is thicker cuts it on the way. The horse throws aside
// whoever stands right in front of its chest, without damage.
// Nobody is held (evo-puppet): the places there belong to the moves of the hero.
import { GALLOP } from '../public/shared/arsenal.js';
import { round } from './smithy-native.js';
import { count, effectSource } from './arsenal-effects.js';
import { brute } from './evo-common.js';
import { loose, mount, mounted } from './evo-puppet.js';

// The chest of the horse: how far ahead and half the width.
const AHEAD = 54, HALF = 26;
// A throw: its length, seconds in the air, and until he may bite the rider again.
const FAR = 74, AIR = .24, TAME = .7;
// The sword cuts from straight ahead to well behind the shoulder, in radians from the heading.
const FROM = -.15, TO = 2.5;
// The other side must be this much thicker, and the sword stays where it is for a while.
const THICKER = 1.35, KEEP = .35, WATCH = 190;
// A boss takes a share of a blow and not from every swing.
const BOSS = .5, AGAIN = .8;

// A new dash starts the count again: everyone may be struck and thrown once more.
export function saddle(h) {
	const s = h.arsenalState, seconds = GALLOP.seconds(h.arsenal.dash);
	if (s.gallop?.mount && s.gallop.mount === h.mount) h.mount = null;
	s.gallop = { left: seconds, struck: new Set(), thrown: new Set(), mount: null, told: false,
		side: 1, sideAt: -9, next: 0, blow: null, boss: 0 };
}

export function gallop(c, dt, api) {
	const { room, h, s } = c, now = room.time;
	fly(room, s, dt);
	const q = s.gallop;
	if (!q || h.dash || h.dashPath) return;
	if (!q.mount || q.mount !== h.mount) {
		// His own ride goes first: a bell or a broom carries him, the horse waits for the ground.
		const other = mounted(h, now);
		if (other && (other.glide || other.speed >= GALLOP.speed)) {
			q.at = now;
			return;
		}
		// The ice of an ally takes the saddle every tick: the horse comes back, but its time goes on.
		if (q.told) q.left -= now - q.at;
		if (q.left <= 0) {
			s.gallop = null;
			return;
		}
		q.mount = mount(room, h, q.left, { speed: GALLOP.speed, gallop: q.side });
		if (!q.told) {
			q.told = true;
			h.trampled = new Map();
			choose(room, h, q, now, true);
			count(h, 'gallop');
			room.fx.push(['forgefx', h.pid, 60, round(h.x), round(h.y)]);
		}
	}
	q.left = q.mount.until - now;
	q.at = now;
	if (q.left <= 0) {
		s.gallop = null;
		return;
	}
	choose(room, h, q, now);
	swing(c, q, api);
	if (s.still < .1 && room.tickNo % 2 === 0) breast(room, h, s, q);
}

function heading(h) {
	const l = Math.hypot(h.fx, h.fy);
	return l > .01 ? { x: h.fx / l, y: h.fy / l } : { x: 1, y: 0 };
}

// Right hand is +1. Near ones weigh more, so a far crowd does not pull the sword away from a fight.
function choose(room, h, q, now, first = false) {
	if (!first && (now - q.sideAt < KEEP || q.blow)) return;
	const u = heading(h);
	let left = 0, right = 0;
	for (const e of room.grid.query(h.x, h.y, WATCH, [])) {
		if (e.dead || e.immuneT > now) continue;
		const dx = e.x - h.x, dy = e.y - h.y, d = Math.hypot(dx, dy), across = u.x * dy - u.y * dx;
		if (d > WATCH || Math.abs(across) < 8 || q.struck.has(e.id)) continue;
		const w = d < GALLOP.reach ? 2 : 1;
		if (across > 0) right += w; else left += w;
	}
	const mine = q.side > 0 ? right : left, other = q.side > 0 ? left : right;
	if (first ? other > mine : other > mine * THICKER && other >= mine + 2) {
		q.side = -q.side;
		q.sideAt = now;
	}
	q.mount.gallop = q.side;
}

// Inside the arc of the sword? The angle grows from the heading towards the side of the sword.
function within(h, a, side, e) {
	const d = Math.hypot(e.x - h.x, e.y - h.y);
	if (d > GALLOP.reach + e.r * .5) return false;
	let turn = (Math.atan2(e.y - h.y, e.x - h.x) - a) * side;
	turn = Math.atan2(Math.sin(turn), Math.cos(turn));
	const body = Math.min(.6, e.r / Math.max(d, 1)); // an edge of the body is enough
	return d < e.r + 10 || turn > FROM - body && turn < TO + body;
}

function swing(c, q, api) {
	const { room, h, s, power } = c, now = room.time;
	const near = () => room.grid.query(h.x, h.y, GALLOP.reach + room.maxEnemyR, []);
	const wanted = e => !e.dead && !e.outpost && !e.caravan && !(e.immuneT > now) && (e.boss ? now >= q.boss : !q.struck.has(e.id));
	if (!q.blow) {
		if (now < q.next) return;
		const u = heading(h), a = Math.atan2(u.y, u.x);
		if (!near().some(e => wanted(e) && within(h, a, q.side, e))) return;
		q.blow = { at: now + GALLOP.wind, side: q.side };
		q.next = now + GALLOP.swing;
		room.fx.push(['forgefx', h.pid, 62, q.side]);
		return;
	}
	if (now < q.blow.at) return;
	const u = heading(h), a = Math.atan2(u.y, u.x), side = q.blow.side, cut = [], thrown = [];
	const src = effectSource(c.src, 'ride'), dmg = power * GALLOP.blow(h.arsenal.dash);
	q.blow = null;
	for (const e of near()) {
		if (!wanted(e) || !within(h, a, side, e)) continue;
		if (e.boss) q.boss = now + AGAIN; else q.struck.add(e.id);
		cut.push(round(e.x), round(e.y));
		room.hurtEnemy(e, dmg * (e.boss ? BOSS : 1), h, src);
		count(h, 'rode');
		if (e.dead) continue;
		// Away from the rider and along the swing, backwards.
		const d = Math.hypot(e.x - h.x, e.y - h.y) || 1;
		toss(room, h, s, q, e, (e.x - h.x) / d - u.x * .35, (e.y - h.y) / d - u.y * .35, thrown);
	}
	if (cut.length) {
		room.fx.push(['forgefx', h.pid, 63, ...cut.slice(0, 32)]);
		room.breakAround(h.x, h.y, GALLOP.reach, h);
	}
	tell(room, h, thrown);
}

function breast(room, h, s, q) {
	const l = Math.hypot(h.mvx ?? 0, h.mvy ?? 0);
	if (!l) return;
	const ux = h.mvx / l, uy = h.mvy / l, thrown = [];
	for (const e of room.grid.query(h.x, h.y, AHEAD + room.maxEnemyR, [])) {
		if (e.dead || q.thrown.has(e.id)) continue;
		const dx = e.x - h.x, dy = e.y - h.y, along = dx * ux + dy * uy, across = ux * dy - uy * dx;
		if (along < -6 || along > AHEAD + e.r || Math.abs(across) > HALF + e.r) continue;
		// Someone dead ahead goes left or right by his number, so a column splits evenly.
		const side = Math.abs(across) > 4 ? Math.sign(across) : e.id % 2 ? 1 : -1;
		toss(room, h, s, q, e, -uy * side * .87 + ux * .5, ux * side * .87 + uy * .5, thrown);
	}
	tell(room, h, thrown);
}

// Bosses, elites, guards and bodies led by another move stand where they are.
function toss(room, h, s, q, e, vx, vy, thrown) {
	const now = room.time;
	if (q.thrown.has(e.id) || e.hold || !loose(e, now)) return;
	const l = Math.hypot(vx, vy) || 1, far = FAR * (brute(e) ? .5 : 1) / l;
	q.thrown.add(e.id);
	(h.trampled ??= new Map()).set(e.id, now + TAME);
	(s.flung ??= []).push({ e, vx: vx * far, vy: vy * far, done: 0, from: now });
	count(h, 'shoved');
	thrown.push(e.id, round(e.x + vx * far), round(e.y + vy * far), vx < 0 ? -1 : 1);
}

const tell = (room, h, thrown) => { if (thrown.length) room.fx.push(['forgefx', h.pid, 61, ...thrown]); };

// The throw is added to his own steps, so it needs no hold. A move that takes the body ends it.
function fly(room, s) {
	if (!s.flung?.length) return;
	const now = room.time;
	s.flung = s.flung.filter(q => {
		const { e } = q;
		if (e.dead || e.hold || e.frozenT > now) return false;
		const k = Math.min(1, (now - q.from) / AIR), done = k * (2 - k);
		const x = e.x + q.vx * (done - q.done), y = e.y + q.vy * (done - q.done);
		// Never through a player: he stops short instead.
		for (const o of room.heroes.values()) if (o.st === 0 && !o.offline && Math.hypot(x - o.x, y - o.y) < Math.min(40, Math.hypot(e.x - o.x, e.y - o.y))) return false;
		e.x = x;
		e.y = y;
		q.done = done;
		return k < 1;
	});
}
