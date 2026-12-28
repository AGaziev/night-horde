// #758 An alchemist who plays his cards on purpose, for both code variants of a comparison. A preload for run-sim.mjs:
//   APP=<app> node --import ./pm/alchemist-hand.mjs --random-seed=<seed> pm/run-sim.mjs 1 1 human 900 alchemist
// It takes the steps of the first seat over the ordinary bot and touches nothing else, no random number either.
// He sees only what the screen shows and lives as a player does: runs from the pack, stops when there is room.
// The attention is the same for every variant: one try, then a pause of SIM_HAND_EVERY seconds. A shot nearby, somebody
// at arm's length or low health always comes first.
//   stand  «Стекло»: stands until the flask is ripe or the pack is near, then runs on and the flask flies
//   stomp  «Мелюзга» before #758: runs over the small ones, as a giant over everybody
// Both dash into the calm when six are close.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const APP = path.resolve(process.env.APP ?? new URL('../app', import.meta.url).pathname);
const load = file => import(pathToFileURL(path.join(APP, file)).href);
const { Room } = await load('server/game.js');
const { TICK_HZ } = await load('public/shared/content.js');
const { mapSpeedAt } = await load('public/shared/maps.js');
const { DASH } = await load('public/shared/mobility.js');
const EVERY = +(process.env.SIM_HAND_EVERY ?? 4), human = process.argv.includes('human');
const REACT = human ? 8 : 1, dt = 1 / TICK_HZ;
const CARDS = ['quicksilver', 'gild', 'fuel', 'alchemistSalamander', 'alchemistTiny', 'alchemistGiant', 'alchemistGlass', 'alchemistShatter'];
const hands = new WeakMap();
const unit = (x, y) => { const l = Math.hypot(x, y); return l > .01 ? [x / l, y / l] : [0, 0]; };
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const near = (r, p, reach) => r.enemies.filter(e => !e.dead && far(e, p) < reach + (e.boss ? e.r : 0));
const gap = (r, h) => Math.min(999, ...near(r, h, 400).map(e => far(e, h) - e.r));

function calm(r, h) {
	let best = Infinity, dir = null;
	for (let k = 0; k < 16; k++) {
		const x = Math.cos(k * Math.PI / 8), y = Math.sin(k * Math.PI / 8), n = near(r, { x: h.x + x * DASH.distance, y: h.y + y * DASH.distance }, 130).length;
		if (n < best) { best = n; dir = [x, y]; }
	}
	return dir;
}
function small(r, h) {
	const t = h.arsenalState?.evo?.tiny;
	if (!t) return null;
	const all = t.giant ? near(r, h, 200).filter(e => !e.boss) : [...(t.list ?? []).map(q => q.e), ...(t.kids ?? [])].filter(e => !e.dead);
	const e = all.sort((a, b) => far(a, h) - far(b, h))[0];
	return e && far(e, h) < 160 ? e : null;
}
function offer(r, h) {
	const b = h.arsenal ?? {};
	if (b.alchemistGlass && gap(r, h) > 130 && (near(r, h, 380).length >= 4 || near(r, h, 380).some(e => e.boss))) return 'stand';
	if (b.alchemistTiny && small(r, h)) return 'stomp';
	return null;
}
const lead = {
	stand: (r, h, a) => (r.time - a.from > 1.95 || gap(r, h) < 60 ? null : [0, 0]),
	stomp(r, h, a) { const e = r.time - a.from > 2.5 ? null : small(r, h); return e ? unit(e.x - h.x, e.y - h.y) : null; },
};

function steer(r, h, s, vx, vy) {
	const low = h.hp < h.maxHp * .35, danger = low || r.hostile.some(q => (q.x - h.x) ** 2 + (q.y - h.y) ** 2 < 90 * 90);
	if (!s.act) {
		if (danger || r.time < s.next) return [vx, vy];
		const kind = offer(r, h);
		if (!kind) return [vx, vy];
		s.tries[kind] = (s.tries[kind] ?? 0) + 1;
		s.act = { kind, from: r.time };
	}
	const dir = danger ? null : lead[s.act.kind](r, h, s.act);
	if (!dir) { s.act = null; s.next = r.time + EVERY; return [vx, vy]; }
	return dir;
}

const { handle, tick, finish } = Room.prototype;
const mine = (r, pid) => pid === 1 && r.heroes.get(1)?.hero === 'alchemist' && r.forgeLevels;
const hand = r => { let s = hands.get(r); if (!s) hands.set(r, s = { next: 0, act: null, tries: {}, got: {}, stood: 0, lord: null, dashes: 0, by: {} }); return s; };

Room.prototype.handle = function (pid, m) {
	if (m.t !== 'pos' || !mine(this, pid)) return handle.call(this, pid, m);
	const h = this.heroes.get(pid), s = hand(this);
	if (h.st !== 0) return handle.call(this, pid, m);
	if (!s.dir || this.tickNo % REACT === 0) s.dir = steer(this, h, s, ...unit(m.x - h.x, m.y - h.y));
	// Between two reactions the hands keep what they do. Without a try the ordinary bot leads.
	if (!s.act) return handle.call(this, pid, m);
	const [x, y] = s.dir, sp = h.speed * h.mods.speedMul * mapSpeedAt(this.runMap, h.x, h.y) * dt;
	if (s.act.kind === 'stand') s.stood += dt;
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

// Reads only: what hurt him while he stood for the flask and while he did not.
const { hurtPlayer } = Room.prototype;
Room.prototype.hurtPlayer = function (h, dmg, from, ...rest) {
	const was = h?.taken ?? 0, out = hurtPlayer.call(this, h, dmg, from, ...rest);
	if (h?.pid === 1 && mine(this, 1) && h.taken > was) {
		const s = hand(this), k = (s.act?.kind ?? 'walk') + (/:(shot|blast|aoe)$/.test(from) ? 'Shot' : 'Touch');
		s.by[k] = (s.by[k] ?? 0) + h.taken - was;
	}
	return out;
};

Room.prototype.finish = function (...a) {
	const out = finish.apply(this, a), s = hands.get(this), h = this.heroes.get(1);
	// The report of run-sim.mjs stays as it is, this one goes to a file of its own.
	if (s && process.env.SIM_HAND_OUT) fs.writeFileSync(process.env.SIM_HAND_OUT, JSON.stringify({ ...s, act: undefined, dir: undefined, stats: { ...h?.arsenalStats } }));
	return out;
};
