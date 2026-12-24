// #670. A cast snapshots its modifiers. The branches of one pass share status contacts,
// while an echo and the trip back have their own. Only direct hits can plant anchors.
const round = Math.round;
const CONTACT_DELAY = .2;
const MAX_ANCHORS = 3;
const MAX_CORDS = 12;
const MAX_FIELDS = 15;

export function makeVolley(src, items, power, area, tempo) {
	const mods = Object.fromEntries(items.map(id => [id, true]));
	const marks = mods.tar || mods.venom || mods.lock || mods.spark || mods.frost;
	return {
		mods, marks, power, area, tempo, anchors: new Set(),
		// All item damage still belongs to the weapon. It never makes a new weapon hit.
		effect: { weapon: src.weapon, tags: [], smithy: src.smithy, echo: src.echo, perk: true },
	};
}

export function forgePass(volley, contacts) {
	return { volley, contacts };
}

export function forgePath(src, pass, path = {}) {
	return { ...src, forgeHit: { pass, path } };
}

function queue(room, h, kind, e, volley, depth = 0) {
	const pending = room.forgeQueue ??= [];
	// Per-hero budget. One crowded target cannot eat an ally's whole tick.
	if (h.forgeTick !== room.tickNo) {
		h.forgeTick = room.tickNo;
		h.forgeEvents = 0;
	}
	if (kind !== 'anchor' && ++h.forgeEvents > 20) return;
	pending.push({ h, kind, e, volley, depth });
}

function stack(times, now, lifetime) {
	while (times.length && times[0] <= now) times.shift();
	times.push(now + lifetime);
	if (times.length < 3) return false;
	times.length = 0;
	return true;
}

function applyMarks(room, h, e, volley, stream) {
	const { mods: b } = volley;
	const marks = e.forgeMarks ??= new Map();
	const now = room.time;
	let s = marks.get(h.pid);
	if (!s) marks.set(h.pid, s = {});
	if (stream && now + 1e-8 < s.next) return;
	s.next = now + CONTACT_DELAY;
	if (b.chain) s.detonate = volley;
	if (b.tar) {
		if (s.tar > now) {
			s.tar = 0;
			s.activated = now;
			queue(room, h, 'tar', e, volley);
		} else s.tar = now + 2.8;
	}
	if (b.frost) {
		s.frost = now + 1.7;
		if (!e.dead) room.slowEnemy(e, .65, 1.7, h);
	}
	if (b.spark && stack(s.spark ??= [], now, 3)) {
		s.activated = now;
		queue(room, h, 'spark', e, volley);
	}
	if (b.lock && !e.dead && !e.boss && !(e.rootT > now) && !(e.shackleReady > now) && stack(s.lock ??= [], now, 1.5)) {
		// Freeze shatters on the very next physical strike, often in this same volley.
		// A root lasts its full duration, followed by a shared break in control for the party.
		room.root(e, 1.6, h);
		s.bound = e.rootT;
		e.shackleReady = s.bound + 1.5;
	}
	if (b.venom) {
		s.poisonUntil = now + 3;
		if (e.dead) return;
		const doses = s.poison ??= [];
		const period = .6 / volley.tempo;
		// At three stacks preserve the next tick, even under continuous fire.
		const prev = doses.length === 3 ? doses.shift() : null;
		doses.push({ volley, period, until: s.poisonUntil, next: prev && prev.until > now ? Math.min(prev.next, now + period) : now + period });
		(h.forgePoison ??= new Set()).add(e);
	}
}

// Called after the real damage gate, including invulnerability and the Lord's phase thresholds.
export function onForgeHit(room, h, e, hit) {
	const { pass, path } = hit;
	const { volley, contacts } = pass;
	if (path && !path.started && (volley.mods.field || volley.mods.cord)) {
		path.started = true;
		if (volley.anchors.size < MAX_ANCHORS && !volley.anchors.has(e.id)) {
			volley.anchors.add(e.id);
			queue(room, h, 'anchor', { id: e.id, x: e.x, y: e.y }, volley);
		}
	}
	// A repeated branch still does damage. It can't advance the counter a second time.
	if (contacts) {
		if (contacts.has(e.id)) return false;
		contacts.add(e.id);
	}
	if (volley.marks) applyMarks(room, h, e, volley, !contacts);
	return true;
}

export function onForgeDeath(room, e, src) {
	const t = room.time;
	const depth = src.forgeDepth ?? 0;
	if (depth >= 2 || e.forgeExploded) return;
	e.forgeExploded = true;
	for (const [pid, s] of e.forgeMarks) {
		const h = room.heroes.get(pid);
		if (!h || !s.detonate) continue;
		if (s.tar > t || s.frost > t || s.activated === t || s.poisonUntil > t || s.bound > t || s.spark?.at(-1) > t) {
			queue(room, h, 'chain', e, s.detonate, depth + 1);
		}
	}
}

function seed(room, h, e, volley) {
	const { power, mods, area, tempo, effect } = volley;
	const src = { ...effect, forgeHit: { pass: { volley } } };
	if (mods.field) {
		const tick = .5 / tempo;
		// This runs after the puddle pass, never while it compacts the same array.
		const field = room.addPatch(h, e.x, e.y, 48 * area, 2.6, power * .2, tick, src, 0,
			'imprint', MAX_FIELDS, { zk: mods.frost ? 2 : 3, lab: false });
		field.t = tick;
	}
	if (mods.cord) {
		const cords = h.forgeCords ??= [];
		if (cords.length >= MAX_CORDS) cords.shift();
		cords.push({ x: e.x, y: e.y, src, seen: new Set([e.id]), power: power * .54, width: 5 * area, until: room.time + 2.6, show: 0 });
	}
}

function cords(room, h) {
	const list = h.forgeCords;
	let n = 0;
	for (const line of list) {
		if (line.until <= room.time || h.st !== 0 || h.offline) continue;
		list[n++] = line;
		const { x, y, width, seen } = line;
		const dx = h.x - x, dy = h.y - y, d2 = dx * dx + dy * dy;
		if (d2 < 1) continue;
		const range = Math.sqrt(d2) / 2 + width + room.maxEnemyR;
		let cut = false;
		for (const e of room.grid.query(x + dx / 2, y + dy / 2, range, [])) {
			if (e.dead || seen.has(e.id)) continue;
			const u = Math.max(0, Math.min(1, ((e.x - x) * dx + (e.y - y) * dy) / d2));
			if ((e.x - x - dx * u) ** 2 + (e.y - y - dy * u) ** 2 > (width + e.r) ** 2) continue;
			if (room.hurtEnemy(e, line.power, h, line.src) > 0) {
				seen.add(e.id);
				cut = true;
			}
		}
		if (cut || room.time >= line.show) {
			room.fx.push(['wire', round(x), round(y), round(h.x), round(h.y), cut ? 1 : 0]);
			line.show = room.time + (cut ? .16 : .25);
		}
	}
	list.length = n;
}

function poison(room, h) {
	const now = room.time + 1e-8;
	for (const e of h.forgePoison) {
		const doses = e.forgeMarks.get(h.pid).poison;
		let n = 0;
		for (const dose of doses) {
			if (e.dead) break;
			// A 30 Hz tick can cross the last scheduled dose and expiry together.
			if (dose.next <= now && dose.next <= dose.until + 1e-8) {
				dose.next += dose.period;
				room.hurtEnemy(e, dose.volley.power * .13, h, dose.volley.effect);
			}
			if (dose.until > now) doses[n++] = dose;
		}
		doses.length = n;
		if (e.dead || !n) h.forgePoison.delete(e);
	}
}

function spark(room, h, e, volley) {
	const seen = [e];
	let from = e;
	room.fx.push(['buildring', round(e.x), round(e.y), 27, 0]);
	if (!e.dead) room.hurtEnemy(e, volley.power * 1.1, h, volley.effect);
	for (let j = 0; j < 2; j++) {
		const target = room.nearestFrom(from, seen, 142);
		if (!target) break;
		seen.push(target);
		room.fx.push(['zap', round(from.x), round(from.y), round(target.x), round(target.y)]);
		room.hurtEnemy(target, volley.power * .8, h, volley.effect);
		from = target;
	}
}

function blast(room, h, e, volley, depth) {
	const r = (depth ? 63 : 62) * volley.area, dmg = (depth ? 1 : 1.35) * volley.power;
	const src = depth ? { ...volley.effect, forgeDepth: depth } : volley.effect;
	room.fx.push(['buildring', round(e.x), round(e.y), round(r), depth ? 1 : 3]);
	for (const target of room.grid.query(e.x, e.y, r + room.maxEnemyR, [])) {
		if (target.dead || (target.x - e.x) ** 2 + (target.y - e.y) ** 2 > (r + target.r * .5) ** 2) continue;
		// Expanding a chain should reach more bodies. Nine deaths on one tile are not nine
		// simultaneous hits on the same boss. Preserve the marked target's own tar burst.
		if (target !== e) {
			const seen = target.forgeSplash ??= new Map();
			if (seen.get(h.pid) === room.tickNo) continue;
			seen.set(h.pid, room.tickNo);
		}
		room.hurtEnemy(target, dmg, h, src);
	}
}

// More patches extend coverage. A victim on three overlapping fields takes one tick per owner
// and kind. The initial flask impacts still deal their own direct damage.
export function allowFieldTick(room, e, z) {
	const periods = z.tag === 'embers' ? (e.emberTicks ??= new Map())
		: z.tag === 'imprint' ? (e.imprintTicks ??= new Map()) : (e.mixtureTicks ??= new Map());
	const pid = z.owner.pid;
	if (periods.get(pid) > room.time + 1e-8) return false;
	periods.set(pid, room.time + z.tick);
	return true;
}

export function tickForgeEffects(room) {
	for (const h of room.heroes.values()) {
		if (h.forgePoison?.size) poison(room, h);
		if (h.forgeCords?.length) cords(room, h);
	}
	if (!room.forgeQueue?.length) return;
	// Never recurse through hurtEnemy. Detonation only sees already marked foes, up to two generations.
	for (const { h, kind, e, volley, depth } of room.forgeQueue) {
		if (room.heroes.get(h.pid) !== h) continue;
		if (kind === 'anchor') seed(room, h, e, volley);
		else if (kind === 'spark') spark(room, h, e, volley);
		else blast(room, h, e, volley, depth);
	}
	room.forgeQueue.length = 0;
}
