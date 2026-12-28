// #759. Одна манера для двух наборов карт. Только наблюдатель читает карты и их счётчики.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { observe, dashField } from './herald-trace.mjs';

const load = name => import(pathToFileURL(path.resolve(process.env.APP, name)).href);
const { Room } = await load('server/game.js');
const { PLAYER_RADIUS } = await load('public/shared/content.js');
const mobility = await load('public/shared/mobility.js');
const human = process.argv.includes('human');
const reaction = human ? 8 : 1;
const hands = new WeakMap();
function hand(room) {
	if (!hands.has(room)) hands.set(room, { got: {}, next: 0, distance: 0, dashes: 0 });
	return hands.get(room);
}
const dangerous = e => !e.dead && !e.hold?.calm;
const close = (e, h, radius) => Math.hypot(e.x - h.x, e.y - h.y) < radius;

function direction(room, h, s, dx, dy) {
	const bodies = room.enemies.filter(e => dangerous(e) && close(e, h, 170 + e.r));
	const pack = bodies.filter(e => close(e, h, 170 + (e.boss ? e.r : 0)));
	const safe = h.hp >= h.maxHp * .35 && !bodies.some(e => close(e, h, 65 + e.r)) &&
		!room.hostile.some(q => close(q, h, 90)) && !h.dash;
	if (s.act && (!safe || room.time >= s.until)) {
		s.act = null;
		s.next = room.time + 4;
	}
	if (!s.act && safe && room.time >= s.next && s.distance >= 255 &&
		(pack.length >= 3 || pack.some(e => e.boss))) {
		s.act = { kind: 'pause' };
		s.until = room.time + 1.45;
		s.distance = 0;
	}
	if (s.act) return [0, 0];
	const near = bodies.filter(e => close(e, h, 95 + e.r));
	let best = Infinity, dir = [dx, dy];
	for (const angle of [0, 20, -20, 40, -40, 60, -60]) {
		const a = angle * Math.PI / 180;
		const x = dx * Math.cos(a) - dy * Math.sin(a), y = dx * Math.sin(a) + dy * Math.cos(a);
		const blockers = near.filter(e => (e.x - h.x) * x + (e.y - h.y) * y > 0 &&
			Math.abs((e.x - h.x) * y - (e.y - h.y) * x) < e.r + PLAYER_RADIUS).length;
		if (blockers < best) { best = blockers; dir = [x, y]; }
		if (!best) break;
	}
	return dir;
}

function escape(room, h) {
	const choices = [];
	for (let k = 0; k < 16; k++) {
		const x = Math.cos(k * Math.PI / 8), y = Math.sin(k * Math.PI / 8);
		choices.push({ x, y, ...dashField(room, h, x, y, mobility, PLAYER_RADIUS) });
	}
	// В кольце сравниваем направления, в которые можно действительно переместиться.
	const full = choices.filter(d => d.distance >= mobility.DASH.distance - .01);
	return (full.length ? full : choices).sort((a, b) => a.crossing - b.crossing || a.after - b.after || b.distance - a.distance)[0];
}

const { handle, tick, finish, hurtEnemy } = Room.prototype;
Room.prototype.handle = function (pid, m) {
	const h = this.heroes.get(pid);
	if (pid !== 1 || h?.hero !== 'herald' || h.st !== 0) return handle.call(this, pid, m);
	const s = hand(this);
	if (m.t === 'dash') {
		const d = escape(this, h);
		return handle.call(this, pid, { ...m, x: d.x, y: d.y });
	}
	if (m.t !== 'pos') return handle.call(this, pid, m);
	const dx = m.x - h.x, dy = m.y - h.y, step = Math.hypot(dx, dy);
	if (!s.dir || this.tickNo % reaction === pid % reaction) {
		s.dir = direction(this, h, s, dx / (step || 1), dy / (step || 1));
	}
	const [x, y] = s.dir;
	return handle.call(this, pid, { ...m, x: h.x + x * step, y: h.y + y * step,
		fx: x || y ? x : h.fx, fy: x || y ? y : h.fy });
};
Room.prototype.tick = function (dt) {
	const h = this.heroes.get(1);
	if (this.state === 'play' && h?.st === 0 && !this.frozen && !this.paused) {
		const s = hand(this);
		if (s.at && !h.dash && !h.dashPath && s.at.finale === !!this.fin) s.distance += Math.hypot(h.x - s.at.x, h.y - s.at.y);
		s.at = { x: h.x, y: h.y, finale: !!this.fin };
		if ((!human || this.tickNo % 15 === 0) && !h.dash && this.time >= (h.dashReadyAt ?? 0) &&
			this.enemies.filter(e => dangerous(e) && close(e, h, 200 + (e.boss ? e.r : 0))).length >= 6) {
			h.simDash = (h.simDash ?? 0) + 1;
			this.handle(1, { t: 'dash', run: this.runLog.id, request: h.simDash, expiresAt: Date.now() + 1000 });
		}
		for (const id of Object.keys(h.arsenal ?? {})) {
			if (id.startsWith('herald') && h.arsenal[id]) s.got[id] ??= Math.round(this.time);
		}
	}
	return tick.call(this, dt);
};
Room.prototype.hurtEnemy = function (e, dmg, h, src, ...rest) {
	if (h?.pid === 1 && src?.arsenalEffect === 'heraldStreet') {
		const s = hand(this);
		s.street = (s.street ?? 0) + 1;
	}
	return hurtEnemy.call(this, e, dmg, h, src, ...rest);
};
Room.prototype.finish = function (...args) {
	const out = finish.apply(this, args), s = hand(this);
	s.stats = this.heroes.get(1).arsenalStats;
	s.dashes = s.dashPaths?.length ?? 0;
	fs.writeFileSync(process.env.SIM_HAND_OUT, JSON.stringify(s));
	return out;
};
observe(Room, hand, mobility, PLAYER_RADIUS);
