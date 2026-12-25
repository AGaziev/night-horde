// #761 A knight who plays his cards on purpose, for both code variants of a comparison. A preload for run-sim.mjs:
//   APP=<app> node --import ./pm/knight-hand.mjs --random-seed=<seed> pm/run-sim.mjs 1 1 human 900 knight
// It takes the steps of the first seat, a knight, over the ordinary bot and touches no random number.
// He sees only what the screen shows. The attention is the same for every variant: one try, then a pause of
// SIM_KNIGHT_EVERY seconds. A shot nearby or health under a third always comes first. 0: he never plays on purpose.
//   stop   «Застава», both variants: stands for a moment with a few of them close, then runs through his wall or gate. With «Обвал» he puts up two
//   face   «Оле!» before #761, «Ответный удар» since: walks at the pack in front, turns before its nose or with a light blade
// The dash is an escape in both variants, pressed by a ring of six. Only the shield of #761 lets him leave through the pack.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const APP = path.resolve(process.env.APP ?? new URL('../app', import.meta.url).pathname);
const load = file => import(pathToFileURL(path.join(APP, file)).href);
const { Room } = await load('server/game.js');
const { TICK_HZ } = await load('public/shared/content.js');
const { mapSpeedAt } = await load('public/shared/maps.js');
const { DASH } = await load('public/shared/mobility.js');
const EVERY = +(process.env.SIM_KNIGHT_EVERY ?? 4), human = process.argv.includes('human');
const REACT = human ? 8 : 1, dt = 1 / TICK_HZ;
const CARDS = ['outpost', 'knightAvalanche', 'knightDoor', 'knightAnswer', 'knightRepay', 'knightOle', 'knightHares',
	'knightRam', 'knightOnrush', 'knightSpringboard', 'knightAcrobats'];
const hands = new WeakMap();
const unit = (x, y) => { const l = Math.hypot(x, y); return l > .01 ? [x / l, y / l] : [0, 0]; };
const near = (r, p, reach) => r.enemies.filter(e => !e.dead && Math.hypot(e.x - p.x, e.y - p.y) < reach + (e.boss ? e.r : 0));
const key = (x, y) => { const a = Math.round(Math.atan2(y, x) / (Math.PI / 4)) * Math.PI / 4; return [Math.cos(a), Math.sin(a)]; };

function best(score) {
	let top = -Infinity, dir = null;
	for (let k = 0; k < 16; k++) {
		const x = Math.cos(k * Math.PI / 8), y = Math.sin(k * Math.PI / 8), n = score(x, y);
		if (n > top) { top = n; dir = [x, y]; }
	}
	return dir;
}
const ahead = (r, h, x, y, reach, half) => near(r, h, reach).filter(e => (e.x - h.x) * x + (e.y - h.y) * y > 0 &&
	Math.abs((e.x - h.x) * y - (e.y - h.y) * x) < half).length;
const calm = (r, h) => best((x, y) => -near(r, { x: h.x + x * DASH.distance, y: h.y + y * DASH.distance }, 130).length);
// Behind the shield: out of the ring, through as many as the shield can take, never towards a thicker crowd.
const through = (r, h) => best((x, y) => ahead(r, h, x, y, DASH.distance, 65) - 2 * near(r, { x: h.x + x * 260, y: h.y + y * 260 }, 110).length);

const wall = h => { const v = h.arsenalState?.evo; return v?.walls?.findLast(g => !g.fly) ?? v?.gate ?? null; };
const pack = (r, h) => { const l = near(r, h, 240).filter(e => !e.boss); return l.length < 4 ? null : l.reduce((a, e) => [a[0] + (e.x - h.x) / l.length, a[1] + (e.y - h.y) / l.length], [0, 0]); };

function offer(r, h, s) {
	const b = h.arsenal ?? {}, can = [];
	if (b.outpost && near(r, h, 200).length >= 3) can.push('stop');
	if ((b.knightAnswer || b.knightOle) && h.hp > h.maxHp * .5 && pack(r, h)) can.push('face');
	return can.sort((a, c) => (s.tries[a] ?? 0) - (s.tries[c] ?? 0))[0] ?? null;
}

const row = h => { const n = h.arsenalState.evo.answer.blows, at = globalThis.KNIGHT_STAGE ?? [1, 2, 4]; return at.filter(k => n >= k).length; };

const lead = {
	stop(r, h, a) {
		const t = r.time - a.from;
		if (t < .4) return [0, 0];
		const g = wall(h) ?? a.wall;
		if (!g) return null;
		a.wall = g;
		// «Обвал»: a second wall a few steps back, then through both.
		if (h.arsenal.knightAvalanche && t < 1.6) return t < 1.15 ? key(-g.nx, -g.ny) : [0, 0];
		return t > (h.arsenal.knightAvalanche ? 2.9 : 1.5) ? null : key(g.nx, g.ny);
	},
	face(r, h, a) {
		const t = r.time - a.from;
		if (a.turned) return r.time - a.turned > .8 ? null : a.dir;
		a.dir ??= key(...pack(r, h));
		// He turns with a white blade, a little later with a light one, and does not wait longer than two seconds.
		const heat = h.arsenalState?.evo?.answer ? row(h) : 0, nose = !h.arsenal.knightAnswer && ahead(r, h, ...a.dir, 75, 60) >= 1;
		if (heat === 3 || heat === 2 && t > 1.2 || nose && t > .35 || t > 2) {
			const [x, y] = a.dir, left = ahead(r, h, y, -x, 160, 90), right = ahead(r, h, -y, x, 160, 90);
			a.dir = left < right ? [y, -x] : [-y, x]; // aside, to where fewer of them are
			a.turned = r.time;
		}
		return a.dir;
	},
};

function steer(r, h, s, vx, vy) {
	const low = h.hp < h.maxHp * .35, danger = low || r.hostile.some(q => (q.x - h.x) ** 2 + (q.y - h.y) ** 2 < 90 * 90);
	if (!s.act) {
		if (!EVERY || danger || r.time < s.next) return [vx, vy];
		const kind = offer(r, h, s);
		if (!kind) return [vx, vy];
		s.tries[kind] = (s.tries[kind] ?? 0) + 1;
		s.act = { kind, from: r.time };
	}
	const dir = low ? null : lead[s.act.kind](r, h, s.act);
	if (!dir) { s.act = null; s.next = r.time + EVERY; return [vx, vy]; }
	// The shield is made for a shot in front, everything else he dodges as usual.
	return danger && s.act.kind !== 'face' ? [vx, vy] : dir;
}

const { handle, tick, finish } = Room.prototype;
const mine = (r, pid) => pid === 1 && r.heroes.get(1)?.hero === 'knight' && r.forgeLevels;
const hand = r => { let s = hands.get(r); if (!s) hands.set(r, s = { next: 0, act: null, tries: {}, got: {}, lord: null, dashes: 0, taken: {}, spent: {} }); return s; };

Room.prototype.handle = function (pid, m) {
	if (m.t !== 'pos' || !mine(this, pid)) return handle.call(this, pid, m);
	const h = this.heroes.get(pid), s = hand(this);
	if (h.st !== 0) return handle.call(this, pid, m);
	if (!s.dir || this.tickNo % REACT === 0) s.dir = steer(this, h, s, ...unit(m.x - h.x, m.y - h.y));
	// Behind the shield of «Напролом» he keeps his way for a moment, as the card says.
	if (this.time < s.push) s.dir = s.pushDir;
	else if (!s.act) return handle.call(this, pid, m);
	const [x, y] = s.dir, sp = h.speed * h.mods.speedMul * mapSpeedAt(this.runMap, h.x, h.y) * dt;
	return handle.call(this, pid, { ...m, x: h.x + x * sp, y: h.y + y * sp, fx: x || y ? x : h.fx, fy: x || y ? y : h.fy });
};

Room.prototype.tick = function (step) {
	const h = this.heroes.get(1);
	if (this.state !== 'play' || !mine(this, 1) || h.st !== 0) return tick.call(this, step);
	const s = hand(this);
	if (this.tickNo % (human ? 15 : 1) === 0 && !h.dash && this.time >= (h.dashReadyAt ?? 0) && near(this, h, 200).length >= 6) {
		const [x, y] = h.arsenal?.knightRam ? through(this, h) : calm(this, h);
		h.simDash = (h.simDash ?? 0) + 1;
		s.dashes++;
		if (h.arsenal?.knightOnrush) { s.push = this.time + 1.2; s.pushDir = [x, y]; }
		handle.call(this, 1, { t: 'dash', run: this.runLog?.id, request: h.simDash, expiresAt: Date.now() + 1000, x, y });
	}
	for (const id of CARDS) if (h.arsenal?.[id] && s.got[id] === undefined) s.got[id] = Math.round(this.time);
	if (!s.lord && this.fin?.lord) s.lord = { at: this.time, stats: { ...h.arsenalStats } };
	// Where the damage is taken: during a try on purpose, behind the shield of the dash or in the ordinary walk.
	const what = this.time < s.push ? 'push' : s.act?.kind ?? 'walk', hp = h.hp + (h.shield ?? 0), out = tick.call(this, step);
	s.spent[what] = (s.spent[what] ?? 0) + step;
	if (!this.fin?.lord) s.taken[what] = (s.taken[what] ?? 0) + Math.max(0, hp - h.hp - (h.shield ?? 0));
	return out;
};

Room.prototype.finish = function (...a) {
	const out = finish.apply(this, a), s = hands.get(this), h = this.heroes.get(1);
	// The report of run-sim.mjs stays as it is, this one goes to a file of its own.
	if (s && process.env.SIM_HAND_OUT) fs.writeFileSync(process.env.SIM_HAND_OUT, JSON.stringify({ ...s, act: undefined, dir: undefined, pushDir: undefined, push: undefined, stats: { ...h?.arsenalStats } }));
	return out;
};
