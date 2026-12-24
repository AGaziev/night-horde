// #687 «По уши» and «Репка». A stop drives the nearest into the ground up to the ears.
// The chase trips over the heads, then lines up to pull one out like the turnip of the tale.
import { angle, distance, point, position, round } from './smithy-native.js';
import { count } from './arsenal-effects.js';
import { heavy } from './evo-common.js';
import { release } from './evo-puppet.js';
import { POSE, fling, free, heap, held, lay, pose, small, splash } from './evo-smith-folk.js';

const WHOLE = 2.8; // too big to be nailed: takes the whole blow, a stop must not cost damage
const STOP = .12, LIFT = .2, NEAR = 178, R = 84, WIDE = 76, LIVES = 4.5, GAP = 36, EACH = 6, ALL = 12;
const LOOSE = [POSE.back, POSE.face, POSE.sit, POSE.pull, POSE.flat, POSE.band, POSE.dance];
const WALK = [POSE.dance, POSE.band];

const danger = (room, h) => {
	for (const e of room.grid.query(h.x, h.y, NEAR + room.maxEnemyR, []))
		if (!e.dead && !(e.hold && e.hold.data?.code) && distance(h, e) <= NEAR + e.r) return true;
	return false;
};

// Heads that have already served: a stop right after the blow must not undo it.
const ripe = (h, now) => held(h, 'nail').filter(e => now - e.hold.data.at > 1);

// Standing: the usual throw gives way to the blow from above.
export const busy = ({ room, h, s, b }) => !!b.smithNails && (!!s.smithSlam || s.still >= STOP && danger(room, h));

function begin(c) {
	const { room, h, s } = c, now = room.time;
	const chase = s.smithRun?.a ?? null;
	const look = { near: 66, lean: chase === null ? null : chase + Math.PI, fits: e => !e.dead && !(e.hold?.data?.code === POSE.nail) };
	// Whoever made him stop is within reach of the blow, even when nobody stands closer.
	const goal = heap(room, h, 130, look) ?? heap(room, h, NEAR + room.maxEnemyR, look);
	// The hammer is torn back from wherever it is.
	const i = s.evo?.findIndex(q => q.main && !(q.flags & 2)) ?? -1, w = s.smithWhirl;
	const from = i >= 0 ? s.evo.splice(i, 1)[0].head : w ? w.head : position(h);
	s.smithWhirl = null;
	const at = goal ? position(goal) : point(h, (chase ?? 0) + Math.PI, 50);
	s.smithSlam = { at: now, hit: now + LIFT, x: at.x, y: at.y, from: { x: from.x - h.x, y: from.y - h.y } };
}

function blow(c, api) {
	const { room, h, s, b } = c, now = room.time, q = s.smithSlam;
	const hot = h.weapons.get('orbit')?.anvilT > now, power = c.power * (hot ? 1.6 : 1);
	const r = R * Math.sqrt(c.area), src = api.sourceFor(c), list = [];
	s.smithSlam = null;
	s.smithNext = now + Math.max(.6, c.k.tempo * h.mods.cdMul / c.k.rate - LIFT);
	const w = h.weapons.get('orbit');
	if (w) w.t = Math.max(w.t, .3);
	if (b.smithTurnip) {
		// Every head jumps out at once: the pulled ones over their queues, the rest away from the smith.
		for (const row of s.smithRows ?? []) pop(c, row);
		for (const e of ripe(h, now)) pop(c, { head: e, a: angle(h, e), team: [] });
	}
	for (const e of room.grid.query(q.x, q.y, r + room.maxEnemyR, [])) {
		if (!e.dead && distance(e, q) <= r + e.r * .5) list.push(e);
	}
	list.sort((a, e) => distance(a, q) - distance(e, q));
	let n = 0;
	for (const e of list) {
		if (n < EACH && free(e, h, now, LOOSE) && nail(c, e)) {
			n++;
			room.hurtEnemy(e, power, h, src);
			continue;
		}
		if (free(e, h, now, LOOSE)) {
			if (lay(c, e, POSE.sit, .5)) room.hurtEnemy(e, power, h, src);
			continue;
		}
		if (e.hold) { room.hurtEnemy(e, power * .5, h, src); continue; }
		const dealt = room.hurtEnemy(e, power * (e.boss || heavy(e) ? WHOLE : 1), h, src);
		if (dealt > 0 && !e.dead && !e.boss && heavy(e)) room.slowEnemy(e, .55, 2, h);
	}
	// The tremor takes the neighbours too, so a thin crowd still leaves a bed of heads.
	if (n < EACH) for (const e of room.grid.query(q.x, q.y, r + WIDE + room.maxEnemyR, []).sort((a, e) => distance(a, q) - distance(e, q))) {
		if (n >= EACH || distance(e, q) > r + WIDE) break;
		if (list.includes(e) || !free(e, h, now, LOOSE) || !nail(c, e)) continue;
		n++;
		room.hurtEnemy(e, power * .65, h, src);
	}
	room.breakAround(q.x, q.y, r, h);
	count(h, 'smithSlam');
	if (n) count(h, 'smithNails', n);
	room.fx.push(['forgefx', h.pid, 20, round(q.x), round(q.y), round(r), n]);
	if (b.special) {
		const wide = splash(c, 'special');
		for (const e of room.grid.query(q.x, q.y, r + 60 + room.maxEnemyR, []))
			if (!e.dead && !list.includes(e) && distance(e, q) < r + 50) room.hurtEnemy(e, power * .65, h, wide);
		count(h, 'special');
	}
}

function nail(c, e) {
	const { h, room } = c, now = room.time;
	const old = held(h, 'nail');
	if (old.length >= ALL) out(c, old.sort((a, o) => a.hold.data.at - o.hold.data.at)[0]);
	const q = pose(c, e, 'nail', POSE.nail, LIVES + 2, { data: { until: now + LIVES } });
	// A tight pack opens into a bed of separate heads.
	if (q) for (let turn = 0; turn < 2; turn++) for (const o of old) {
		const d = distance(o, e) || 1;
		if (o.dead || d >= GAP) continue;
		e.x += (e.x - o.x) / d * (GAP - d);
		e.y += (e.y - o.y) / d * (GAP - d);
	}
	return q;
}

// The end of a head: the saved blow lands and it bursts, a sturdy one climbs out.
function out(c, e) {
	const { room, h } = c, at = position(e);
	release(e);
	if (e.dead) room.fx.push(['forgefx', h.pid, 22, round(at.x), round(at.y)]);
	else lay(c, e, POSE.sit, .5);
}

// Heads catch feet. One grid query covers the whole bed of heads, every other tick.
function trip(c, heads) {
	const { room, h, s } = c, now = room.time;
	const pulled = new Set((s.smithRows ?? []).map(r => r.head));
	const posts = heads.filter(e => !pulled.has(e));
	for (const e of held(h, 'trip')) if (now - e.hold.data.at < .5 && !e.hold.data.second) posts.push(e);
	if (!posts.length) return;
	let x = 0, y = 0;
	for (const e of posts) { x += e.x; y += e.y; }
	x /= posts.length;
	y /= posts.length;
	let wide = 0;
	for (const e of posts) wide = Math.max(wide, Math.hypot(e.x - x, e.y - y));
	const list = wide < 420 ? room.grid.query(x, y, wide + 44 + room.maxEnemyR, []) : posts.flatMap(e => room.grid.query(e.x, e.y, 44 + room.maxEnemyR, []));
	for (const e of list) {
		if (e.dead || (e.tripUntil ?? 0) > now || !(small(e, now) || free(e, h, now, WALK))) continue;
		const post = posts.find(p => p !== e && distance(p, e) < 30 + e.r);
		if (!post) continue;
		// Always over the head, never backwards, and not onto a live hero.
		const a = angle(e, post);
		e.tripUntil = now + 1.7;
		if (!fling(c, e, a, 30, .2, .75, { code: POSE.face, after: POSE.face, key: 'trip', gap: 46 })) continue;
		e.hold.data.second = post.hold?.key === 'trip';
		count(h, 'smithTrip');
		room.fx.push(['forgefx', h.pid, 23, round(post.x), round(post.y)]);
	}
}

// --- The turnip ---
const REST = 26, STEP = 23, ROWS = 3, TEAM = 4;

function gather(c, heads) {
	const { room, h, s } = c, now = room.time, rows = s.smithRows ??= [];
	for (let i = rows.length - 1; i >= 0; i--) {
		const row = rows[i], q = row.head.hold;
		row.team = row.team.filter(e => !e.dead && e.hold?.key === 'pull' && e.hold.data.row === row);
		if (row.head.dead || q?.key !== 'nail') { let go; while ((go = row.team.pop())) release(go); rows.splice(i, 1); continue; }
		q.data.until = Math.max(q.data.until, now + .3);
		if (row.team.length >= TEAM) row.full ??= now;
		if (row.full && now - row.full >= .4 || now - row.at >= 1.5) pop(c, row);
	}
	if (now < (s.smithPullAt ?? 0)) return;
	s.smithPullAt = now + .1;
	let sum = rows.reduce((n, r) => n + r.team.length, 0);
	if (sum >= 12) return;
	const far = (a, e) => distance(e, h) - distance(a, h); // towards the chase
	const open = [...rows.filter(r => !r.full).map(r => r.head)];
	for (const e of heads.filter(e => !rows.some(r => r.head === e) && now - e.hold.data.at > .2).sort(far)) if (open.length + rows.filter(r => r.full).length < ROWS) open.push(e);
	for (const head of open) {
		let row = rows.find(r => r.head === head), best = null, near = 120;
		for (const e of room.grid.query(head.x, head.y, 120 + room.maxEnemyR, [])) {
			if ((e.noPull ?? 0) > now || !(small(e, now) && !e.hold || free(e, h, now, [POSE.face])) || distance(e, h) < distance(head, h) - 30) continue;
			const d = distance(e, head);
			if (d < near) { near = d; best = e; }
		}
		if (!best) continue;
		if (!row) {
			rows.push(row = { head, at: now, a: angle(h, head), team: [], full: 0 });
			head.hold.data.dir = Math.PI; // the client stretches a head that is being pulled
		}
		const place = row.team.length, own = row;
		if (!pose(c, best, 'pull', POSE.pull, 6, { data: { row, dir: row.a }, move(e, dt) {
			const to = point(own.head, own.a, REST + STEP * place), d = distance(e, to), k = Math.min(d, 230 * dt);
			if (d > .5) { e.x += (to.x - e.x) / d * k; e.y += (to.y - e.y) / d * k; }
		} })) continue;
		row.team.push(best);
		if (++sum >= 12) return;
	}
}

// Pop! The head flies over the queue, the queue sits down one after another.
export function pop(c, row) {
	const { room, h, s } = c, now = room.time, head = row.head;
	s.smithRows = s.smithRows?.filter(r => r !== row) ?? [];
	if (head.dead || head.hold?.key !== 'nail') return;
	const team = row.team.filter(e => !e.dead && e.hold?.key === 'pull');
	head.noPull = now + 3;
	room.fx.push(['forgefx', h.pid, 30, round(head.x), round(head.y)]);
	fling(c, head, row.a, 74 + 26 * Math.max(1, team.length), .5, .35, { code: POSE.pop, onLand(body) {
		room.fx.push(['forgefx', h.pid, 31, round(body.x), round(body.y)]);
		for (const e of room.grid.query(body.x, body.y, 46 + room.maxEnemyR, [])) {
			if (e === body || e.dead || distance(e, body) > 46 + e.r) continue;
			if (free(e, h, room.time, [POSE.face, POSE.dance])) lay(c, e, POSE.back, .6);
			room.hurtEnemy(e, c.power * .4, h, splash(c, 'smithTurnip'));
		}
	} });
	count(h, 'smithTurnip');
	team.forEach((e, i) => {
		e.noPull = now + 2.5;
		if (!fling(c, e, row.a + (i % 2 ? .35 : -.35), 34 + i * 5, .2 + i * .07, 1)) return;
		room.hurtEnemy(e, c.power * .6, h, splash(c, 'smithTurnip'));
		count(h, 'smithPull');
	});
}

export function step(c, api) {
	const { room, h, s, b } = c, now = room.time;
	if (!b.smithNails) return;
	const q = s.smithSlam;
	if (q) { if (now + 1e-6 >= q.hit) blow(c, api); }
	else if (s.still >= STOP && h.lastPosStill && now >= (s.smithNext ?? 0) && !(s.smithWhirl?.out && !s.smithWhirl.landed) &&
		(danger(room, h) || b.smithTurnip && (s.smithRows?.length || ripe(h, now).length))) begin(c);
	const heads = held(h, 'nail');
	for (const e of heads) if (now >= e.hold.data.until) out(c, e);
	if (b.smithTurnip) gather(c, heads.filter(e => e.hold?.key === 'nail'));
	if (heads.length && room.tickNo % 2) trip(c, heads.filter(e => e.hold?.key === 'nail'));
}

export function row(s) {
	const q = s.smithSlam ?? null;
	return q ? [round(q.at * 100), round(q.hit * 100), round(q.x), round(q.y), round(q.from.x), round(q.from.y)] : 0;
}
