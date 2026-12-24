// #750 A smith who plays his cards on purpose, for both code variants of a comparison. A preload for run-sim.mjs:
//   APP=<app> node --import ./pm/smith-hand.mjs --random-seed=<seed> pm/run-sim.mjs 1 1 human 600 smith
// It takes the steps of the first seat, a smith, over the ordinary bot and touches nothing else, no random number either.
// He sees only what the screen shows. The attention is the same for every variant: one try, then a pause of
// SIM_SMITH_EVERY seconds. A shot nearby or low health always comes first.
//   turn   «Раскрутка», both variants: half a circle by the keys, then straight on
//   stop   «По уши» before #750, «Сплеча» since: stands for a moment with somebody close
//   iron   «Наковальня»: comes back to the anvil he has left, keeps it between himself and the pack and strikes through it
// «Гармошка» asks for no steering: its anvil hops after him by itself. Both dash into the calm when six are close.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const APP = path.resolve(process.env.APP ?? new URL('../app', import.meta.url).pathname);
const load = file => import(pathToFileURL(path.join(APP, file)).href);
const { Room } = await load('server/game.js');
const { TICK_HZ } = await load('public/shared/content.js');
const { mapSpeedAt } = await load('public/shared/maps.js');
const { DASH } = await load('public/shared/mobility.js');
const EVERY = +(process.env.SIM_SMITH_EVERY ?? 4), human = process.argv.includes('human');
const REACT = human ? 8 : 1, dt = 1 / TICK_HZ;
const CARDS = ['whirl', 'smithTop', 'smithNails', 'smithTurnip', 'smithAccordion', 'smithDance', 'smithTwin', 'smithBlow', 'smithCrack', 'smithAnvil', 'smithHeat'];
const hands = new WeakMap();
const unit = (x, y) => { const l = Math.hypot(x, y); return l > .01 ? [x / l, y / l] : [0, 0]; };
const near = (r, p, reach) => r.enemies.filter(e => !e.dead && Math.hypot(e.x - p.x, e.y - p.y) < reach + (e.boss ? e.r : 0));

function calm(r, h) {
	let best = Infinity, dir = null;
	for (let k = 0; k < 16; k++) {
		const x = Math.cos(k * Math.PI / 8), y = Math.sin(k * Math.PI / 8), n = near(r, { x: h.x + x * DASH.distance, y: h.y + y * DASH.distance }, 130).length;
		if (n < best) { best = n; dir = [x, y]; }
	}
	return dir;
}

// The one to strike through the iron: the boss, else the middle of the pack around it.
function prey(r, q) {
	const all = near(r, q, 260), boss = all.find(e => e.boss);
	if (boss) return boss;
	if (all.length < 3) return null;
	return { x: all.reduce((a, e) => a + e.x, 0) / all.length, y: all.reduce((a, e) => a + e.y, 0) / all.length };
}
const iron = h => (h.arsenal?.smithAnvil && h.arsenalState?.smithAnvil?.born !== undefined ? h.arsenalState.smithAnvil : null);

function offer(r, h, s) {
	const b = h.arsenal ?? {}, close = near(r, h, 170), can = [];
	const q = iron(h);
	if (q && Math.hypot(q.x - h.x, q.y - h.y) < 300 && prey(r, q)) can.push('iron');
	if (b.whirl && (near(r, h, 260).length >= 2 || close.some(e => e.boss))) can.push('turn');
	if ((b.smithNails || b.smithBlow) && (close.length >= 3 || close.some(e => e.boss))) can.push('stop');
	// In turn, so no card takes all of his attention.
	return can.sort((a, c) => (s.tries[a] ?? 0) - (s.tries[c] ?? 0))[0] ?? null;
}

const lead = {
	turn(r, h, a) {
		const t = r.time - a.from;
		if (t > 1.6) return null;
		return [Math.cos(a.a + a.side * Math.min(4, Math.floor(t / .25) + 1) * Math.PI / 4), Math.sin(a.a + a.side * Math.min(4, Math.floor(t / .25) + 1) * Math.PI / 4)];
	},
	stop: (r, h, a) => (r.time - a.from > .5 ? null : [0, 0]),
	iron(r, h, a) {
		const q = iron(h), p = q && prey(r, q), t = r.time - a.from;
		if (!p || t > 3) return null;
		const [x, y] = unit(q.x - p.x, q.y - p.y), side = 60 * Math.sin(t * 2.2);
		const gx = q.x + x * 70 - y * side - h.x, gy = q.y + y * 70 + x * side - h.y;
		// With the blow from above he stands still as soon as the iron is at hand.
		if (h.arsenal.smithBlow && Math.hypot(q.x - h.x, q.y - h.y) < 110 && t % 1.2 < .5) return [0, 0];
		return Math.hypot(gx, gy) < 8 ? [0, 0] : unit(gx, gy);
	},
};

function steer(r, h, s, vx, vy) {
	const low = h.hp < h.maxHp * .35, danger = low || r.hostile.some(q => (q.x - h.x) ** 2 + (q.y - h.y) ** 2 < 90 * 90);
	if (!s.act) {
		if (danger || r.time < s.next) return [vx, vy];
		const kind = offer(r, h, s);
		if (!kind) return [vx, vy];
		s.tries[kind] = (s.tries[kind] ?? 0) + 1;
		const a = Math.round(Math.atan2(vy || h.fy, vx || h.fx) / (Math.PI / 4)) * Math.PI / 4;
		s.act = { kind, from: r.time, a, side: s.tries[kind] % 2 ? 1 : -1 };
	}
	const dir = low ? null : lead[s.act.kind](r, h, s.act);
	if (!dir) { s.act = null; s.next = r.time + EVERY; return [vx, vy]; }
	return danger ? [vx, vy] : dir;
}

const { handle, tick, hurtEnemy, finish } = Room.prototype;
const mine = (r, pid) => pid === 1 && r.heroes.get(1)?.hero === 'smith' && r.forgeLevels;
const hand = r => { let s = hands.get(r); if (!s) hands.set(r, s = { next: 0, act: null, tries: {}, got: {}, boss: {}, lord: null, dashes: 0 }); return s; };

Room.prototype.handle = function (pid, m) {
	if (m.t !== 'pos' || !mine(this, pid)) return handle.call(this, pid, m);
	const h = this.heroes.get(pid), s = hand(this);
	if (h.st !== 0) return handle.call(this, pid, m);
	const i = this.tickNo;
	if (!s.dir || i % REACT === 0) s.dir = steer(this, h, s, ...unit(m.x - h.x, m.y - h.y));
	// Between two reactions the hands keep what they do. Without a try the ordinary bot leads.
	if (!s.act) return handle.call(this, pid, m);
	const [x, y] = s.dir, sp = h.speed * h.mods.speedMul * mapSpeedAt(this.runMap, h.x, h.y) * dt;
	return handle.call(this, pid, { ...m, x: h.x + x * sp, y: h.y + y * sp, fx: x || y ? x : h.fx, fy: x || y ? y : h.fy });
};

Room.prototype.tick = function (step) {
	const h = this.heroes.get(1);
	if (this.state === 'play' && mine(this, 1) && h.st === 0) {
		const s = hand(this);
		if (this.tickNo % (human ? 15 : 1) === 0 && !h.dash && this.time >= (h.dashReadyAt ?? 0) && near(this, h, 200).length >= 6) {
			const [x, y] = calm(this, h);
			h.simDash = (h.simDash ?? 0) + 1;
			s.dashes++;
			handle.call(this, 1, { t: 'dash', run: this.runLog?.id, request: h.simDash, expiresAt: Date.now() + 1000, x, y });
		}
		for (const id of CARDS) if (h.arsenal?.[id] && s.got[id] === undefined) s.got[id] = Math.round(this.time);
		if (!s.lord && this.fin?.lord) s.lord = { at: this.time, stats: { ...h.arsenalStats } };
	}
	return tick.call(this, step);
};

// Reads only: what the smith deals to every boss and by which move.
Room.prototype.hurtEnemy = function (e, dmg, h, src, ...rest) {
	const was = e.boss && h?.pid === 1 && mine(this, 1) ? e.hp : null, out = hurtEnemy.call(this, e, dmg, h, src, ...rest);
	if (was !== null) {
		const by = hand(this).boss, id = src?.arsenalEffect === 'smithAnvil' ? 'anvil' : 'other';
		by[id] = (by[id] ?? 0) + Math.max(0, was - Math.max(0, e.hp));
	}
	return out;
};

Room.prototype.finish = function (...a) {
	const out = finish.apply(this, a), s = hands.get(this), h = this.heroes.get(1);
	// The report of run-sim.mjs stays as it is, this one goes to a file of its own.
	if (s && process.env.SIM_HAND_OUT) fs.writeFileSync(process.env.SIM_HAND_OUT, JSON.stringify({ ...s, act: undefined, dir: undefined, stats: { ...h?.arsenalStats } }));
	return out;
};
