// #208: a bot that dances with the finale Lord — it reads his telegraphs the way a player does (what is drawn: pending
// circles of `blasts`, the waltz's pending hits with their honest shapes, the darkness pools, his charge lane, flying
// needles, his body) and picks the step that keeps it out of them, then a place to stand: a ranged distance, the gold
// ring of his open heart (greed), a fallen ally. Works on the v43 duel (blasts, lanes, needles) and on the waltz.
//
// Skill (an assumption, not measured on people): `perfect` reads a telegraph 0.2 s after it is drawn and re-plans every
// tick; `strong` needs 0.3 s, re-plans every 0.1 s and misreads 7% of strikes; `human` 0.45 s, every 0.2 s, 15%.
// #208 wave 2: caught in «Капкан» it tugs `tug` changes of side a second; it runs to a caught ally with chance `help`;
// it closes up on its «Цепь» partner and runs away from the others with a «Метка» (or away from a marked ally).
// dance(room, hero, skill, state) → [vx, vy] (a unit direction or [0, 0] to stand).
import { PLAYER_RADIUS } from '../app/public/shared/content.js';

export const SKILLS = {
	perfect: { react: 0.2, miss: 0, every: 0, greed: 1, tug: 12, help: 1 },
	strong: { react: 0.3, miss: 0.07, every: 0.1, greed: 0.8, tug: 10, help: 0.8 },
	human: { react: 0.45, miss: 0.15, every: 0.2, greed: 0.5, tug: 6, help: 0.5 },
};
const DIRS = Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * Math.PI * 2), Math.sin((i / 16) * Math.PI * 2)]);
const segDist2 = (px, py, ax, ay, bx, by) => {
	const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1;
	const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
	return (px - ax - dx * t) ** 2 + (py - ay - dy * t) ** 2;
};

export function dance(r, h, skillName = 'strong', state = new Map(), FINALE = null, speedAt = () => 1) {
	const S = typeof skillName === 'object' ? skillName : SKILLS[skillName] ?? SKILLS.strong;
	const f = r.fin, L = f?.lord, now = r.time;
	if (!L || L.dead) return null;
	let st = state.get(h.pid);
	if (!st) state.set(h.pid, st = { next: 0, dir: [0, 0], missed: new Set(), seen: new Set() });
	// Caught: stand and tug (a change of side every 1/tug s, as a player hammering A⇄D).
	if (h.trap) {
		if (now >= (st.tugAt ?? 0)) {
			st.tugAt = now + 1 / (S.tug ?? 6);
			st.side = st.side === 1 ? -1 : 1;
			r.handle(h.pid, { t: 'tug', d: st.side });
		}
		return [0, 0];
	}
	if (now < st.next) return st.dir;
	st.next = now + S.every;
	const speed = h.speed * (h.mods?.speedMul ?? 1) * speedAt(h.x, h.y);
	const warnOf = (kind) => FINALE?.atk?.[kind]?.warn ?? FINALE?.atk?.wave?.warn ?? 1.2;
	// A misread is decided once per strike.
	const misread = (key) => {
		if (!S.miss) return false;
		if (!st.seen.has(key)) {
			st.seen.add(key);
			if (Math.random() < S.miss) st.missed.add(key);
		}
		return st.missed.has(key);
	};
	// Threats this bot has noticed: [landing time, test(x, y) → hit?, weight].
	const threats = [];
	for (const b of r.blasts ?? []) {
		if (!(b.pdmg > 0)) continue;
		const left = b.t - now, age = 1.2 - left;
		if (age < S.react || misread(b)) continue;
		const rr = (b.r + PLAYER_RADIUS + 6) ** 2;
		threats.push([left, (x, y) => (x - b.x) ** 2 + (y - b.y) ** 2 < rr, 3]);
	}
	const pulls = []; // #208 wave 2: places to be (a chain partner) or to avoid (a marked ally, the own mark's allies)
	for (const p of f.hits ?? []) {
		const left = p.t - now, age = warnOf(p.kind) - left;
		if (age < S.react || misread(p)) continue;
		if (p.pair) {
			if (p.pair.includes(h)) {
				const o = p.pair[0] === h ? p.pair[1] : p.pair[0], keep = p.max - 60;
				pulls.push((x, y) => (Math.hypot(x - o.x, y - o.y) > keep ? 3 : 0));
			}
			continue;
		}
		if (p.marked) {
			const rr = p.r + PLAYER_RADIUS + 20;
			if (p.marked.includes(h)) {
				const others = [...r.heroes.values()].filter((o) => o !== h && o.st === 0);
				pulls.push((x, y) => (others.some((o) => Math.hypot(x - o.x, y - o.y) < rr) ? 3 : 0));
			} else pulls.push((x, y) => (p.marked.some((m) => Math.hypot(x - m.x, y - m.y) < rr) ? 3 : 0));
			continue;
		}
		const probe = { x: 0, y: 0, st: 0, pid: h.pid };
		threats.push([left, (x, y) => { probe.x = x; probe.y = y; return p.test(probe); }, p.kind === 'midnight' ? 6 : 3]);
	}
	const pools = f.pools ?? [];
	const lane = (L.bs === 'aim' || L.bs === 'dash') && L.bvx !== undefined
		? (() => {
			const len = L.dashLen ?? (L.def.dashSpeed * L.def.dashTime);
			const ax = L.x, ay = L.y, bx = L.x + L.bvx * len, by = L.y + L.bvy * len, w = (L.r + PLAYER_RADIUS + 14) ** 2;
			const age = L.bs === 'aim' ? (L.windT ? (FINALE?.atk?.steps?.warn ?? 1.2) - L.bt : 1) : 9;
			return age >= S.react ? (x, y) => segDist2(x, y, ax, ay, bx, by) < w : null;
		})()
		: null;
	const shots = (r.hostile ?? []).filter((s) => s.life > 0 && (s.x - h.x) ** 2 + (s.y - h.y) ** 2 < 420 * 420);
	const R = Math.max(0, f.r - PLAYER_RADIUS - 2);
	const inRing = (x, y) => {
		const dx = x - f.cx, dy = y - f.cy, d = Math.hypot(dx, dy);
		return d <= R ? [x, y] : [f.cx + (dx / d) * R, f.cy + (dy / d) * R];
	};
	// Where to stand when nothing threatens: ranged at 230–360 from him; inside his open heart's gold ring (greed);
	// next to a fallen ally (to lift him); never in his body.
	if (L.bonusT > now && st.greedT !== L.bonusT) {
		st.greedT = L.bonusT;
		st.greedy = Math.random() < S.greed;
	}
	const heart = L.bonusT > now && L.bonusR > 0 && st.greedy ? L.bonusR - 40 : 0;
	const caught = [...r.heroes.values()].find((o) => o !== h && o.st === 0 && o.trap);
	if (caught && st.helpFor !== caught.trap.at) { st.helpFor = caught.trap.at; st.helps = Math.random() < (S.help ?? 0.5); }
	const down = [...r.heroes.values()].find((o) => o !== h && o.st === 1 && !o.offline) ?? (caught && st.helps ? caught : null);
	const want = (x, y) => {
		const d = Math.hypot(x - L.x, y - L.y);
		let c = 0;
		if (down) c += Math.hypot(x - down.x, y - down.y) / 200;
		else if (heart) c += Math.max(0, d - heart) / 60;
		else c += d < 230 ? (230 - d) / 60 : d > 360 ? (d - 360) / 120 : 0;
		if (d < L.r + PLAYER_RADIUS + 25) c += 6;
		const wall = Math.hypot(x - f.cx, y - f.cy);
		if (wall > R - 30) c += (wall - (R - 30)) / 40; // the wall pins a runner
		return c;
	};
	let best = null, bc = Infinity;
	for (const dir of [[0, 0], ...DIRS]) {
		let c = 0;
		for (const [left, hit, wgt] of threats) {
			const t = Math.max(0, left);
			const [x, y] = inRing(h.x + dir[0] * speed * t, h.y + dir[1] * speed * t);
			if (hit(x, y)) c += wgt;
		}
		// Pools: out of them within a second (one is as wide as 0.6–0.8 s of running).
		for (const tt of [0.3, 0.6, 0.9]) {
			const [x, y] = inRing(h.x + dir[0] * speed * tt, h.y + dir[1] * speed * tt);
			for (const z of pools) if ((x - z.x) ** 2 + (y - z.y) ** 2 < ((FINALE?.atk?.pincer?.r ?? 100) + PLAYER_RADIUS + 4) ** 2) c += 1.5;
		}
		for (const tt of [0.15, 0.3, 0.45]) {
			const [x, y] = inRing(h.x + dir[0] * speed * tt, h.y + dir[1] * speed * tt);
			if (lane?.(x, y)) c += 3;
			for (const s of shots) if ((x - s.x - s.vx * tt) ** 2 + (y - s.y - s.vy * tt) ** 2 < (PLAYER_RADIUS + 10) ** 2) c += 1;
		}
		const [x, y] = inRing(h.x + dir[0] * speed * 0.4, h.y + dir[1] * speed * 0.4);
		for (const pull of pulls) c += pull(x, y);
		c += want(x, y) * 0.25;
		if (c < bc - 1e-9) [bc, best] = [c, dir];
	}
	st.dir = best;
	return best;
}
