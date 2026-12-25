// #759 A ringer who plays his cards on purpose, for both code variants of a comparison. A preload for run-sim.mjs:
//   APP=<app> node --import ./pm/herald-hand.mjs --random-seed=<seed> pm/run-sim.mjs 1 1 human 900 herald
// It takes the steps of the first seat over the ordinary bot and touches nothing else, no random number either. The
// attention is the same for every variant: one try, then a pause of 4 seconds. A shot nearby or low health comes first.
//   butt   «Нахлобучка» before #759: turns to the enemy under the bell and runs into him
//   tail   «Гуськом» before #759: leads the sleepers, then stands for a moment
//   line   «Перекличка» since #759: runs from the crowd as always and leans to keep 200..400 from the big bell
//   toll   «Набат» since #759: stands when the bell swings wide and the pack is close, with «Три удара» stays for two more
// The dash is the same for both: into the calm, away from the pack, when six are close. Nobody dives into a crowd for a card.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const APP = path.resolve(process.env.APP ?? new URL('../app', import.meta.url).pathname);
const load = file => import(pathToFileURL(path.join(APP, file)).href);
const { Room } = await load('server/game.js');
const { TICK_HZ } = await load('public/shared/content.js');
const { mapSpeedAt } = await load('public/shared/maps.js');
const { DASH } = await load('public/shared/mobility.js');
const EVERY = +(process.env.SIM_HERALD_EVERY ?? 4), human = process.argv.includes('human');
const REACT = human ? 8 : 1, dt = 1 / TICK_HZ;
const CARDS = ['heraldHat', 'heraldBrood', 'heraldRide', 'heraldRink', 'heraldTail', 'heraldPile', 'heraldCall', 'heraldPeal', 'heraldAlarm', 'heraldStrikes', 'heraldStreet', 'heraldSquare'];
const SKIP = (process.env.SIM_HERALD_SKIP ?? '').split(','); // a manner to leave out, `all` for every one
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

const evo = h => h.arsenalState?.evo ?? null;

function offer(r, h, s) {
	if (SKIP.includes('all')) return null;
	const b = h.arsenal ?? {}, v = evo(h), close = near(r, h, 170), can = [];
	if (!v) return null;
	if (b.heraldHat && v.hat?.e && Math.hypot(v.hat.x - h.x, v.hat.y - h.y) < 200) can.push('butt');
	if (b.heraldTail && (v.tail?.filter(q => q.e).length ?? 0) >= 3) can.push('tail');
	if (b.heraldCall && v.bell && close.length >= 2) can.push('line');
	if (b.heraldAlarm && v.run >= 255 && (close.length >= 3 || close.some(e => e.boss))) can.push('toll');
	return can.filter(k => !SKIP.includes(k)).sort((a, c) => (s.tries[a] ?? 0) - (s.tries[c] ?? 0))[0] ?? null;
}

const lead = {
	butt(r, h, a) {
		const q = evo(h)?.hat;
		return !q?.e || r.time - a.from > 1.2 ? null : unit(q.x - h.x, q.y - h.y);
	},
	tail: (r, h, a) => (r.time - a.from > .5 ? null : [0, 0]),
	line(r, h, a, vx, vy) {
		// The feet still go where it is free: he only leans away from the bell while it is close and back while it is far.
		const q = evo(h)?.bell;
		if (!q || r.time - a.from > 2.5) return null;
		const d = Math.hypot(h.x - q.x, h.y - q.y), [x, y] = unit(h.x - q.x, h.y - q.y), k = d < 200 ? .8 : d > 400 ? -.8 : 0;
		return unit(vx + x * k, vy + y * k);
	},
	toll(r, h, a) {
		const long = h.arsenal.heraldStrikes ? 1.45 : .3;
		return r.time - a.from > long || near(r, h, 45).length >= 2 ? null : [0, 0];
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
	const dir = low ? null : lead[s.act.kind](r, h, s.act, vx, vy);
	if (!dir) { s.act = null; s.next = r.time + EVERY; return [vx, vy]; }
	return danger ? [vx, vy] : dir;
}

const { handle, tick, hurtEnemy, finish } = Room.prototype;
const mine = (r, pid) => pid === 1 && r.heroes.get(1)?.hero === 'herald' && r.forgeLevels;
const hand = r => { let s = hands.get(r); if (!s) hands.set(r, s = { next: 0, act: null, tries: {}, got: {}, cost: {}, lord: null, dashes: 0 }); return s; };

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
	const was = h?.hp, out = tick.call(this, step);
	// Reads only: how long every manner lasted and what it cost.
	if (this.state === 'play' && mine(this, 1) && h.st === 0) {
		const s = hand(this), u = s.cost[s.act?.kind ?? 'walk'] ??= [0, 0];
		u[0] += step;
		u[1] += Math.max(0, was - h.hp);
		// How many shooters see him, how many bodies are close, how many shots are in the air, how fast he goes.
		if (this.tickNo % 10 === 0) {
			const m = s.field ??= { n: 0, shooters: 0, close: 0, shots: 0, way: 0 }, all = near(this, h, 520);
			m.n++;
			m.shooters += all.filter(e => (e.ai === 'sniper' || e.ai === 'ranged') && !e.hold).length;
			m.close += all.filter(e => !e.hold && Math.hypot(e.x - h.x, e.y - h.y) < 130).length;
			m.shots += this.hostile.filter(q => Math.hypot(q.x - h.x, q.y - h.y) < 400).length;
			if (s.at) m.way += Math.hypot(h.x - s.at.x, h.y - s.at.y);
			s.at = { x: h.x, y: h.y };
		}
	}
	return out;
};

// Reads only: how many bodies the street has struck, and what the ringer has lost in the five seconds after a dash.
Room.prototype.hurtEnemy = function (e, dmg, h, src, ...rest) {
	if (h?.pid === 1 && src?.arsenalEffect === 'heraldStreet' && mine(this, 1)) hand(this).street = (hand(this).street ?? 0) + 1;
	return hurtEnemy.call(this, e, dmg, h, src, ...rest);
};

Room.prototype.finish = function (...a) {
	const out = finish.apply(this, a), s = hands.get(this), h = this.heroes.get(1);
	// The report of run-sim.mjs stays as it is, this one goes to a file of its own.
	if (s && process.env.SIM_HAND_OUT) fs.writeFileSync(process.env.SIM_HAND_OUT, JSON.stringify({ ...s, act: undefined, dir: undefined, stats: { ...h?.arsenalStats } }));
	return out;
};
