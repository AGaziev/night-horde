import { elements, crossing } from '../public/shared/living-geometry.js';
import { segmentDistance } from './living-combat-paths.js';
import { pos, distance2, available, near, contact, fx, areaScale, deal, splash } from './living-effects.js';

function touches(z, p) {
	const r = z.r + (p.r || 0);
	if (!z.arc) return segmentDistance(z.a, z.b, p) <= r ** 2;
	if (distance2(z.mid, p) > (z.extent + (p.r || 0)) ** 2) return false;
	for (const segment of z.arc) if (segmentDistance(segment.a, segment.b, p) <= r * r) return true;
	return false;
}
const active = (room, z) => z.until > room.time && !(z.pin && z.pin.done);
// Pool geometry is stable during a tick until a pull moves enemies. Cache
// the ordered intersections, not damage or hit eligibility.
function wetAt(room, e) {
	let water = room.liveWaterCache;
	if (water?.at !== room.time)
		water = room.liveWaterCache = { at: room.time, enemies: new Map(), pools: new Map() };
	const cached = water.enemies.get(e);
	if (cached) return cached;
	const wet = [];
	for (const ally of room.heroes.values()) {
		for (const z of ally.liveWater || []) if (active(room, z) && touches(z, e)) wet.push(z);
	}
	water.enemies.set(e, wet);
	return wet;
}

function connected(x, y) {
	if (distance2(x.mid, y.mid) > (x.extent + y.extent) ** 2) return false;
	if (x.arc) {
		for (const leg of x.arc) if (connected(leg, y)) return true;
		return false;
	}
	if (y.arc) return connected(y, x);
	const r2 = (x.r + y.r) ** 2;
	return segmentDistance(x.a, x.b, y.a) <= r2 || segmentDistance(x.a, x.b, y.b) <= r2 ||
		segmentDistance(y.a, y.b, x.a) <= r2 || segmentDistance(y.a, y.b, x.b) <= r2 ||
		!!crossing(x.a, x.b, y.a, y.b);
}

function collect(room, zones) {
	if (zones.targets) return zones.targets;
	const { pools } = room.liveWaterCache;
	const targets = new Set();
	for (const z of zones) {
		let hits = pools.get(z);
		if (!hits) {
			hits = near(room, z.mid, z.extent).filter(e => available(room, e) && touches(z, e));
			pools.set(z, hits);
		}
		for (const e of hits) targets.add(e);
	}
	zones.targets = targets;
	return targets;
}

function join(cache, group, other) {
	if (group.lines.length < other.lines.length) [group, other] = [other, group];
	for (const wire of other.lines) {
		wire.component = group;
		group.lines.push(wire);
	}
	for (const target of other.targets) group.targets.add(target);
	cache.groups.delete(other);
	return group;
}

// A wide or returning weapon often reuses a complete rail of its earlier path.
// Index each component by cell, merging components as soon as a new bridge lands.
function addWire(cache, z, room) {
	const x0 = Math.floor(z.minX / 128), x1 = Math.floor(z.maxX / 128);
	const y0 = Math.floor(z.minY / 128), y1 = Math.floor(z.maxY / 128);
	let group;
	const cells = [];
	for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
		const key = x * 65536 + y;
		let bin = cache.cells.get(key);
		if (!bin) cache.cells.set(key, bin = { items: [], uniform: true });
		cells.push(bin);
		if (group && (cache.groups.size === 1 || (bin.uniform && bin.items[0]?.component === group))) continue;
		for (const other of bin.items) {
			if (group === other.component || !connected(z, other)) continue;
			group = group ? join(cache, group, other.component) : other.component;
			if (cache.groups.size === 1 || bin.uniform) break;
		}
	}
	if (!group) {
		group = { targets: new Set(), lines: [] };
		cache.groups.add(group);
	}
	group.lines.push(z);
	z.component = group;
	for (const bin of cells) {
		if (bin.items.length && bin.items[0].component !== group) bin.uniform = false;
		bin.items.push(z);
	}
	for (const e of near(room, z.mid, z.extent)) if (available(room, e) && !group.targets.has(e) && touches(z, e)) group.targets.add(e);
}

function network(root, e) {
	const { h, room } = root;
	const seeds = wetAt(room, e);
	if (!root.b.conductor) return collect(room, seeds);
	const lines = h.liveZones || [];
	if (h.wires?.at !== room.time || h.wires.length > lines.length)
		h.wires = { cells: new Map(), groups: new Set(), at: room.time, length: 0, revision: 0 };
	const cache = h.wires;
	if (cache.length < lines.length) cache.revision++;
	for (; cache.length < lines.length; cache.length++) {
		const z = lines[cache.length];
		if (active(room, z)) addWire(cache, z, room);
	}
	// Repeated discharges share this target's wet zones until the next
	// pull, new pool or tick. Adding a wire can bridge two groups.
	if (seeds.wires === cache && seeds.revision === cache.revision) return seeds.network;
	const targets = new Set(collect(room, seeds));
	seeds.wires = cache;
	seeds.revision = cache.revision;
	seeds.network = targets;
	const x0 = Math.floor((e.x - e.r) / 128), x1 = Math.floor((e.x + e.r) / 128);
	const y0 = Math.floor((e.y - e.r) / 128), y1 = Math.floor((e.y + e.r) / 128);
	const used = new Set();
	for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
		const cell = cache.cells.get(x * 65536 + y);
		if (!cell) continue;
		for (const z of cell.items) {
			const group = z.component;
			if (used.has(group) || !touches(z, e)) continue;
			used.add(group);
			for (const o of group.targets) targets.add(o);
			if (used.size === cache.groups.size) return targets;
			if (cell.uniform) break;
		}
	}
	if (seeds.length) for (const group of cache.groups) {
		if (used.has(group)) continue;
		// An intersection only matters if it would extend the target set.
		let missing = false;
		for (const o of group.targets) if (!targets.has(o)) { missing = true; break; }
		if (!missing) continue;
		if (seeds.some(s => group.lines.some(o => connected(o, s))))
			for (const o of group.targets) targets.add(o);
	}
	return targets;
}

function slow(room, e, amount, duration) {
	e.slow = e.slowT > room.time ? Math.max(e.slow, amount) : amount;
	e.slowT = Math.max(e.slowT || 0, room.time + duration);
}

function react(path, e, critical) {
	const { root } = path, { b, room, g } = root;
	const shares = elements(g.element, b, path.power * (1 + critical * (1 + (b.ferocity || 0) * 0.30)));
	if (shares.cold) slow(room, e, 0.32, 0.6 + 0.25 * b.permafrost);
	if (!shares.fire && !shares.cold && !shares.shock && !b.heat && !b.frost) return;
	const pools = wetAt(room, e);
	if (!pools.length) return;
	slow(room, e, 0.24, 0.25);
	if (shares.fire || b.heat) splash(path, e, 70, (shares.fire || 0) * 0.35 + path.power * 0.07 * (b.heat || 0), 'steam');
	if (shares.cold || b.frost) {
		if (e.boss) deal(root, e, (shares.cold || 0) * 0.30 + path.power * 0.07 * (b.frost || 0), 'chill');
		else e.rootT = Math.max(e.rootT || 0, room.time + 0.35);
	}
	if (shares.shock && room.enemies.length > 1) for (const o of collect(room, pools)) {
		if (o !== e) deal(root, o, shares.shock * 0.50, 'water');
	}
}

function addZone(path, kind, a, b, r, life, factor) {
	const { root } = path, { h, room } = root;
	const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
	const hits = (root.zoneHits ??= Object.create(null))[kind] ??= new Map();
	const z = { kind, a, b, r, mid, root, extent: Math.sqrt(distance2(a, b)) * 0.5 + r, next: room.time,
		minX: Math.min(a.x, b.x) - r, maxX: Math.max(a.x, b.x) + r,
		minY: Math.min(a.y, b.y) - r, maxY: Math.max(a.y, b.y) + r,
		power: factor * path.power, until: room.time + life, hits };
	if ((kind === 'thread' || kind === 'barb') && root.g.hold && path.back) z.pin = path;
	(h.liveZones ??= []).push(z);
	if (root.b.cross && (kind === 'barb' || kind === 'thread')) {
		if (path.finalLeg) {
			path.finalLeg.anchor = z;
			if (!root.b.trail && !root.b.rift) path.finalLeg.until = room.time;
		}
		if (kind === 'thread' && (!path.finalLeg || distance2(path.finalLeg.a, a) > 1))
			indexSegment(path, a, b, 0, z);
	}
	if (kind === 'pool') {
		room.liveWaterCache?.enemies.clear();
		(h.liveWater ??= []).push(z);
		z.lab = h.hero === 'alchemist';
	}
	return z;
}

function pool(path, p) {
	if (path.shard) return;
	const { root } = path, { h, b } = root;
	const rain = b.rain || 0, lab = h.hero === 'alchemist';
	const r = (lab ? 55 : 42) * areaScale(root) + 10 * rain, life = (lab ? 2.4 : 1.5) + 0.5 * rain;
	addZone(path, 'pool', p, p, r, life, lab ? 0.20 : 0);
	fx(root, 'pool', p, p, r, life);
}

function visit(z) {
	const { root } = z, { room } = root;
	z.next = room.time + 0.32;
	for (const e of near(room, z.mid, z.extent)) {
		if (!available(room, e) || !touches(z, e)) continue;
		if (z.kind === 'pool') slow(room, e, 0.30, 0.45);
		if (!z.power) continue;
		// Overlapping segments of the same kind from one volley share a
		// tick. Separate volleys and different zone kinds can still overlap.
		const next = z.hits.get(e);
		if (next > room.time) continue;
		z.hits.set(e, z.next);
		if (next === undefined || z.lab) contact({ root, limited: true, kind: z.kind, power: z.power }, e);
		else deal(root, e, z.power, z.kind, true);
	}
}

function flash(path, p) {
	const { root } = path, { room, b } = root;
	const r = areaScale(root) * (22 + b.cross * 8);
	for (const e of near(room, p, r)) {
		if (!available(room, e) || distance2(p, e) > (r + e.r) ** 2) continue;
		contact({ root, limited: true, cross: true, kind: 'cross', power: path.power * 0.16 * b.cross }, e);
		fx(root, 'cross', p, p, r);
	}
}

function trace(path, a, b, orbitRadius = 0) {
	if (path.shard || !distance2(a, b)) return;
	const { root } = path, { room, h } = root;
	const { trail = 0, rift = 0 } = root.b;
	const life = (trail || rift) ? 0.48 + 0.3 * (trail + rift) : 0.20;
	if (trail || rift) {
		const r = areaScale(root) * (8 + rift * 3);
		if (orbitRadius) {
			const z = path.ring ??= addZone(path, 'trail', a, b, r, life, 0.085 * (trail + rift));
			if (!z.arc) { z.arc = []; z.mid = pos(h); z.extent = orbitRadius + r; }
			const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
			// A ring grows in place, without changing liveZones.length.
			if (h.wires?.at === room.time) h.wires.revision++;
			z.arc.push({ a, b, r, mid, extent: 0.5 * Math.sqrt(distance2(a, b)) + r });
			z.extent = Math.max(z.extent, Math.sqrt(distance2(z.mid, b)) + r);
			z.minX = z.mid.x - z.extent; z.maxX = z.mid.x + z.extent;
			z.minY = z.mid.y - z.extent; z.maxY = z.mid.y + z.extent;
			z.until = room.time + life;
		} else {
			addZone(path, 'trail', a, b, r, life, 0.085 * (trail + rift));
			fx(root, 'trail', a, b, r, life);
		}
	}
	const leg = indexSegment(path, a, b, life);
	if (path.final && !path.returning) path.finalLeg = leg;
}

function visibleLeg(room, leg) {
	return leg.until > room.time || (leg.anchor && active(room, leg.anchor));
}

function indexSegment(path, a, b, life, anchor = null) {
	const { root } = path, { room, h } = root, { cross } = root.b;
	const lines = h.liveLines ??= new Map();
	path.lineId ||= h.liveLineId = (h.liveLineId || 0) + 1;
	const leg = { visit: 0, path, a, b, anchor, until: room.time + life,
		minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
	const x0 = Math.floor(leg.minX / 72), x1 = Math.floor(leg.maxX / 72);
	const y0 = Math.floor(leg.minY / 72), y1 = Math.floor(leg.maxY / 72);
	const seen = path.crossed ??= new Set();
	// Long paths occupy several cells. A visit number avoids both extra
	// intersection tests and references from old segments to newer volleys.
	const visit = h.liveVisit = (h.liveVisit || 0) + 1;
	for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
		const key = x * 65536 + y;
		let bin = lines.get(key);
		if (!bin) lines.set(key, bin = []);
		if (cross) for (const prev of bin) {
			// Most orbit segments share a bin without touching. Reject them
			// before inspecting their lifetime or writing a visit marker.
			if (prev.maxX < leg.minX || prev.minX > leg.maxX || prev.maxY < leg.minY || prev.minY > leg.maxY) continue;
			if (prev.visit === visit || !visibleLeg(room, prev)) continue;
			prev.visit = visit;
			if (prev.path === path || seen.has(prev.path.lineId)) continue;
			if (prev.path.root === root && a.x === prev.a.x && a.y === prev.a.y) continue;
			const p = crossing(a, b, prev.a, prev.b);
			if (!p) continue;
			seen.add(prev.path.lineId);
			flash(path, p);
		}
		bin.push(leg);
	}
	if (cross) {
		if (!path.bar && path.group.size === 1 && path.last) {
			path.bar = true;
			const p = pos(path.last);
			const dx = 22 * Math.sin(path.angle), dy = 22 * Math.cos(path.angle);
			fx(root, 'trail', { x: p.x - dx, y: p.y + dy }, { x: p.x + dx, y: p.y - dy }, 7, life);
			flash(path, p);
		}
	}
	return leg;
}

export function tickZones(room, h) {
	if (h.liveZones) {
		let kept = 0;
		for (const z of h.liveZones) {
			if (!active(room, z)) continue;
			if (z.next <= room.time) visit(z);
			h.liveZones[kept++] = z;
		}
		h.liveZones.length = kept;
	}
	if (h.liveWater) h.liveWater = h.liveWater.filter(z => active(room, z));
	if (h.liveLines && !(h.linesExpiry > room.time)) {
		h.linesExpiry = room.time + 0.25;
		for (const [key, bin] of h.liveLines) {
			let n = 0;
			for (const leg of bin) if (visibleLeg(room, leg)) bin[n++] = leg;
			if (!n) h.liveLines.delete(key);
			else bin.length = n;
		}
	}
}

export function bindZones(root) {
	const { b, h } = root;
	root.zone = addZone;
	if (h.hero === 'alchemist' || b.rain) root.pool = pool;
	if (b.cross || b.trail || b.rift) root.trace = trace;
	root.network = e => network(root, e);
	root.react = react;
}
