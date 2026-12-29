// Forge levels only. All paths are advanced by the room clock, including delayed
// cuts. No timer owns the hero after his arsenal state has been discarded.
import { takeDashMove } from './mobility.js';
import { BLADE_MEND } from '../public/shared/content.js';
import { angle, distance, point, position, round } from './smithy-native.js';
import { KNIGHT_CUT } from '../public/shared/weapon-paths.js';
import { wavePose, crestPoints, cutDuration, openPhase } from '../public/shared/knight-wave.js';
import { waveContact } from './knight-wave.js';
import { canShoveOrdinary } from './evo-common.js';
import { count, effectSource, usable } from './arsenal-effects.js';
import { releaseAll } from './evo-puppet.js';
import { bodyRow } from './evo-knight-body.js';
import { gateRow, gateShot, gateStep, kickAhead } from './evo-knight-gate.js';
import { capeRow, capeStep } from './evo-knight-cape.js';
import { boardRow, boardStep, layAt } from './evo-knight-board.js';

const BASH = .28, TRAVEL = 188, SWING = .2;
function state({ s, h }) {
	if (!s.evo) {
		// Death and reconnect replace the arsenal but keep the hero verb.
		// No charge from a previous life can predate this arsenal's first tick.
		h.verb.riposte = false;
		s.evo = { swings: [], turn: 1, ready: false };
	}
	return s.evo;
}
const forward = h => Math.atan2(h.mvy || 0, h.mvx || 0);
const onMove = (c, kind) => kind === 'main' && c.room.time - c.h.movedT < .14;
const valid = c => c.room.forgeLevels && c.h.hero === 'knight' && c.h.arsenal && c.id === 'whip';

function bladeReach(c, range) {
	return range + KNIGHT_CUT.extension[(c.knightPaths ?? c.h.smithy?.paths)?.longBlade ?? 0] * (c.lamp ?? 1) + 7 * (c.area - 1);
}

export function targetReach(c, range) {
	const cleave = c.h?.smithy?.paths?.cleave;
	if (cleave) return bladeReach(c, range) + KNIGHT_CUT.travel[cleave];
	if (c.h?.smithy?.paths?.longBlade) return bladeReach(c, range) + (c.b.special ? 155 + 17 * c.area : 0);
	return range + (c.b.special ? 155 + 17 * c.area : 7 * (c.area - 1));
}

export function aim(c, p, kind, range) {
	if (!valid(c)) return;
	const { room, h } = c;
	const reach = targetReach(c, range);
	const moving = onMove(c, kind), dir = forward(h);
	let best = Infinity, target = null;
	for (const e of room.grid.query(p.x, p.y, reach + room.maxEnemyR, [])) {
		const d = distance(p, e);
		if (e.dead || d > reach + e.r) continue;
		const behind = moving && d > 48 && Math.cos(angle(p, e) - dir) < .28;
		const score = d + (behind ? 130 : 0) - (e.boss ? 30 : 0);
		if (score < best) { best = score; target = e; }
	}
	return target;
}

export function fire(c, src, api) {
	if (!valid(c)) return false;
	const { room, h, b, kind, p, a, power, mul, area, s } = c;
	if (s !== h.arsenalState || !usable(room, h)) return true;
	const v = state(c), main = kind === 'main';
	const hand = main || kind === 'spring', riposte = main && !!h.verb.riposte;
	if (riposte) h.verb.riposte = false;
	const dir = forward(h);
	// A distant target is reachable only by the narrow wave, not the broad cut.
	const { cleave = 0, longBlade = 0 } = c.knightPaths ?? h.smithy?.paths ?? {};
	const path = !!(longBlade || cleave);
	const swordRange = bladeReach(c, c.range);
	const ranged = (b.special || cleave) && distance(p, c.target) > swordRange + c.target.r;
	const facing = !ranged && onMove(c, kind) && Math.cos(dir - a) > .38 ? dir : a;
	const reach = swordRange * (riposte ? 1.22 : 1);
	const sign = v.turn;
	v.turn = -sign;
	// Shared src means one first-contact callback per cast, even with Волчок.
	for (const back of b.teeth ? [false, true] : [false]) {
		const at = room.time + (back ? SWING : 0);
		const q = {
			at, origin: hand ? h : p, a: back ? facing + Math.PI : facing,
			sign: back ? -sign : sign, half: back ? 1.04 : 1.38, reach, src,
			damage: power * mul * (back ? .68 : (riposte ? 1.55 : 1.07) * (b.teeth ? .88 : 1)),
			main: main && !back, hits: 0, seen: new Set(), progress: 0,
		};
		if (path) {
			q.path = true;
			q.shove = longBlade === 3 && !back;
			if (cleave && !back) {
				q.cleave = cleave;
				q.crestHits = new Set();
				q.previousHand = position(q.origin);
				q.waveSrc = effectSource(src, 'cleave');
			}
		}
		if (!back && b.special && !cleave) q.wave = { width: 17 * area, src: api.sourceFor(c) };
		v.swings.push(q);
		// 1: clock, axis, reach, handedness, bit flags, fixed origin for remote casts.
		const flags = +back | (+hand << 1) | (+riposte << 2) | (+main << 3);
		room.fx.push(['forgefx', h.pid, 1, round(at * 100), round(q.a * 100), round(reach), q.sign, flags, round(p.x), round(p.y), ...(path ? [1] : [])]);
	}
	return true;
}

function contact(c, q, e, spot) {
	q.seen.add(e.id);
	const { room, h } = c;
	const free = (q.shove || q.waveData) && canShoveOrdinary(e, room.time);
	let damage = q.damage;
	if (q.shove && free) damage *= 1.3;
	if (q.waveData && !e.boss) damage = q.packDamage;
	const hp = e.hp;
	const glassDebt = e.glass?.owed.length;
	const dealt = room.hurtEnemy(e, damage, h, q.src, q.dx, q.dy, spot?.at);
	// Принятый в долг удар тоже будет оплачен один раз. Иммунитет долга не создаёт.
	const accepted = dealt > 0 || e.glass?.owed.length > glassDebt;
	// Крылья делят один удар. Только у босса сталь и гребень делят его между собой.
	if (accepted && (q.waveData || e.boss)) q.crestHits?.add(e.id);
	if (!(dealt > 0)) return false;
	// Засчитываем клинку принятый удар для лечения. Искра появится только при потере здоровья.
	if (q.path && !e.dead && e.hp >= hp) return !q.waveData;
	if (q.path) {
		const entry = q.waveData
			? [e.id, round(spot.x * 10) / 10, round(spot.y * 10) / 10, spot.angle, spot.at]
			: [e.id, round(spot.x), round(spot.y)];
		(q.contacts ??= []).push(entry);
		// Сам удар может разбить лёд или закрепить до того свободную цель.
		if (free && canShoveOrdinary(e, room.time)) {
			if (q.waveData) room.knock(e, e.x - q.dx, e.y - q.dy, 15);
			else room.knock(e, q.origin.x, q.origin.y, KNIGHT_CUT.shove);
		}
		return true;
	}
	// One visible spark per short beat even if the wave contains hundreds of bats.
	const v = c.s.evo;
	if (!(room.time < v.sparkAt)) {
		room.fx.push(['forgefx', h.pid, 2, round(e.x), round(e.y)]);
		v.sparkAt = room.time + .085;
	}
	return true;
}

function segment(c, q, from, to, width, api, onHit) {
	for (const e of api.nearLine(c.room, from, to, width)) {
		if (e.dead || q.seen.has(e.id) || api.edge(from, to, e) > e.r + width) continue;
		if (contact(c, q, e) && !e.dead && !e.boss) onHit?.(e);
	}
}

function showContacts({ room, h }, q) {
	if (!q.contacts?.length) return;
	const contacts = q.contacts;
	q.contacts = null;
	const [, x, y] = contacts[0];
	const spark = ['forgefx', h.pid, 2, x, y, contacts];
	// Число урона Личины приходит с точным временем и играет до границы снимка.
	const at = q.waveData ? Math.min(...contacts.map(hit => hit[4])) : room.time;
	if (q.src.bossItem || q.waveData) spark.push(at);
	room.fx.push(spark,
		['pathContact', h.pid, 2, round(at * 1000), contacts.map(([id]) => id)]);
}

function releaseWaves({ room, h }, q, origin) {
	const angles = q.cleave === 3 ? [0, -KNIGHT_CUT.spread, KNIGHT_CUT.spread] : [0];
	q.waves = angles.map(offset => {
		const a = q.a + offset, len = KNIGHT_CUT.travel[q.cleave], at = q.at + SWING / 2;
		const waveData = [3, round(at * 100), round(origin.x), round(origin.y),
			round(a * 100), round(q.reach), KNIGHT_CUT.width, len, round(q.a * 100), q.sign];
		room.fx.push(['forgefx', h.pid, ...waveData]);
		return { waveData, at: waveData[1]/100, dx: Math.cos(a), dy: Math.sin(a), last: 0,
			seen: new Set(), crestHits: q.crestHits, path: true, src: q.waveSrc,
			damage: q.damage * .72 * (offset ? .6 : 1),
			packDamage: q.damage * (1.2 + .25 * q.cleave) * (offset ? .6 : 1) };
	});
}

function sweepWave(c, w, api) {
	const part = Math.max(0, Math.min(1, (c.room.time - w.at) / cutDuration));
	// В точке раскрытия меняется скорость кончиков. Между ключами
	// любая точка гребня движется по прямой, как на экране.
	if (w.waveData[4] !== w.waveData[8]) {
		if (part <= openPhase) return true;
		w.last = Math.max(openPhase, w.last);
	}
	const ends = w.last < openPhase && part > openPhase ? [openPhase, part] : [part];
	for (const end of ends) {
		const before = wavePose(w.waveData, w.last), after = wavePose(w.waveData, end);
		const from = crestPoints(before), to = crestPoints(after);
		for (const e of api.nearLine(c.room, before, after, Math.max(90, w.waveData[5] / 2 + 8))) {
			if (e.dead || w.seen.has(e.id) || w.crestHits.has(e.id)) continue;
			const spot = waveContact(from, to, e);
			if (!spot) continue;
			spot.at = round(1000 * (w.at + cutDuration * (w.last + (end-w.last)*spot.t))) / 1000;
			spot.angle = round(Math.atan2(-(before.tx + (after.tx-before.tx)*spot.t),
				before.ty + (after.ty-before.ty)*spot.t) * 100);
			contact(c, w, e, spot);
		}
		w.last = end;
	}
	showContacts(c, w);
	return part < 1;
}

function swing(c, q, api) {
	const { h, room } = c, t = room.time - q.at;
	if (t < 0) return true;
	const p = q.origin, f = Math.min(1, t / SWING);
	if (q.progress < 1) {
		const edge = u => q.half * (2 * u * u * (3 - 2 * u) - 1);
		const from = edge(q.progress), to = edge(f);
		for (const e of room.grid.query(p.x, p.y, q.reach + room.maxEnemyR, [])) {
			if (e.dead || q.seen.has(e.id) || (e.boss && q.crestHits?.has(e.id))) continue;
			const d = distance(p, e);
			if (d > q.reach + e.r) continue;
			const da = angle(p, e) - q.a;
			const delta = q.sign * Math.atan2(Math.sin(da), Math.cos(da));
			const pad = Math.asin(Math.min(1, (e.r + 6) / Math.max(1, d)));
			if (delta < from - pad || delta > to + pad) continue;
			let spot;
			if (q.path) {
				const phase = Math.max(from, Math.min(to, delta));
				spot = point(p, q.a + q.sign * phase, Math.max(0, Math.min(q.reach, d * Math.cos(delta - phase))));
				if (distance(spot, e) > e.r + 6) continue;
			}
			if (!contact(c, q, e, spot)) continue;
			if (q.main) mend(h, room, ++q.hits);
		}
		if (q.progress < .5 && f >= .5) {
			const mid = point(p, q.a, q.reach / 2);
			room.breakAround(mid.x, mid.y, q.reach / 2, h);
			if (q.cleave) {
				const u = (.5 - q.progress) / (f - q.progress), old = q.previousHand;
				releaseWaves(c, q, { x: old.x + u * (p.x - old.x), y: old.y + u * (p.y - old.y) });
			}
			if (q.wave) {
				Object.assign(q.wave, { origin: position(p), last: position(p), seen: new Set(), damage: q.damage * .56 });
				room.fx.push(['forgefx', h.pid, 3, round(room.time * 100), round(p.x), round(p.y), round(q.a * 100), round(q.reach), round(q.wave.width)]);
				count(h, 'special');
			}
		}
		if (q.cleave && f < .5) q.previousHand = position(p);
		showContacts(c, q);
		q.progress = f;
	}
	if (q.waves) {
		let flying = false;
		for (const w of q.waves) if (sweepWave(c, w, api)) flying = true;
		return flying || f < 1;
	}
	if (!q.wave?.origin) return f < 1;
	// The leading edge leaves the tip when the sword crosses the centre line.
	const w = q.wave, part = Math.min(1, (t - SWING / 2) / .18);
	const end = point(w.origin, q.a, q.reach + 155 * part);
	segment(c, w, w.last, end, w.width, api);
	w.last = end;
	return part < 1;
}

function bash(c, old, api) {
	const { room, s, h, power } = c;
	const a = angle(old, h), origin = position(h);
	s.evo.shield = { at: room.time, a, origin, last: origin, src: api.sourceFor(c), damage: power * 1.03, seen: new Set() };
	count(h, 'bash');
}

function shieldStep(c, q, api) {
	const { room } = c, age = room.time - q.at;
	const r = TRAVEL * Math.min(1, age / BASH), tip = point(q.origin, q.a, r);
	segment(c, q, q.last, tip, 35 + r * .205, api, e => {
		room.knock(e, q.origin.x, q.origin.y, 76);
		room.stun(e, .46);
	});
	q.last = tip;
	return age < BASH;
}

export function step(c, dt, old, api) {
	if (!valid(c)) return;
	const { h, room, s } = c, v = state(c);
	const len = distance(old, h);
	if (!usable(room, h) || len > 120 || (v.finale != null && v.finale !== !!room.fin)) {
		releaseAll(h);
		s.evo = null;
		h.verb.riposte = false;
		return;
	}
	v.finale = !!room.fin;
	// The first step into the own gate is a kick, not a shield bash.
	if (len > .01 && v.ready && !h.dash && !h.dashPath && !kickAhead(c, v, old)) bash(c, old, api);
	v.ready = !h.dash && !h.dashPath && s.still >= .5 - 1e-8;
	if (v.shield && !shieldStep(c, v.shield, api)) v.shield = null;
	gateStep(c, v, old, len);
	capeStep(c, v, old, len);
	boardStep(c, v, dt);
	if (v.swings.length) v.swings = v.swings.filter(q => swing(c, q, api));
}

export function dash(room, h) {
	const v = h.arsenalState?.evo;
	if (!v) return;
	v.ready = false;
	v.dashAt = room.time;
	if (h.arsenal.knightSpringboard && takeDashMove(room, h)) v.lay = layAt(h);
}

export const shot = (room, h, q, radius, start, step, ox, oy) => gateShot(room, h, q, radius, start, step, ox, oy);

// [flags, start, x, y, angle]: the native bash, stable while it flies.
export function row(h, room) {
	const v = h.arsenalState?.evo;
	if (!v || !room?.forgeLevels || !usable(room, h)) return null;
	const flags = +!!v.ready | (+!!h.verb.riposte << 1), q = v.shield;
	if (!q) return flags ? [flags] : null;
	return [flags, round(q.at * 100), round(q.origin.x), round(q.origin.y), round(q.a * 100)];
}

// [gate, cape, board, bodies]. Zero instead of a thing that is not on the field.
export function extraRow(h, room) {
	const v = h.arsenalState?.evo;
	if (!v || !room?.forgeLevels || !usable(room, h)) return null;
	const gate = gateRow(v), cape = capeRow(v, h), board = boardRow(v), bodies = bodyRow(h);
	return gate || cape || board || bodies.length ? [gate, cape, board, bodies] : null;
}

function mend(h, room, hits) {
	if (hits !== BLADE_MEND.hits || room.time < (h.mendT ?? 0)) return;
	h.mendT = room.time + BLADE_MEND.every;
	h.hp = Math.min(h.maxHp, h.hp + BLADE_MEND.hp);
}
