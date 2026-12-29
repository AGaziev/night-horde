// Issue #231, wave 1: four duos whose effect changes how a hero plays.
// «Громовые вешки» (rods and arcs between rods and heroes), «Ночной ловчий» (a hook drags the most dangerous enemy
// into a trap), «Ледяная крепость» (blades turn enemies into ice statues — a wall), «Огненный рывок» (the dash cuts).
import { poleArcs } from '../public/shared/content.js';
import { segmentDistance2 } from '../public/shared/mobility.js';

const dist2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2;
const r1 = v => Math.round(v * 10) / 10;

// ---------- «Громовые вешки» ----------

// A spear that ends its flight becomes a rod; the newest one replaces the oldest above the limit.
export function plantPole(room, h, x, y, L) {
	const poles = room.poles ??= [];
	poles.push({ id: room.nextId++, owner: h, pid: h.pid, x, y, until: room.time + L.poleLife * h.mods.durMul });
	const mine = poles.filter(p => p.owner === h);
	if (mine.length > L.poles) poles.splice(poles.indexOf(mine[0]), 1);
	room.fx.push(['rodin', Math.round(x), Math.round(y)]);
}

// Nodes of one owner's net: his rods, himself and allies near him (an ally further than allyReach×1.5 never joins).
function netNodes(room, h, L) {
	const nodes = room.poles.filter(p => p.owner === h).map(p => ({ x: p.x, y: p.y, ref: p.id }));
	const far = (L.allyReach * 1.5) ** 2;
	const heroes = [...room.heroes.values()].filter(o => o.st === 0 && !o.offline && (o === h || dist2(o.x, o.y, h.x, h.y) < far))
		.sort((a, b) => a.pid - b.pid);
	for (const o of heroes) nodes.push({ x: o.x, y: o.y, ref: -o.pid, hero: true });
	return nodes;
}

export function thundermarksCast(room, h, w, L, dmg, src) {
	const t = room.toughest(h, L.reach + 120);
	if (!t) { w.t = 0.2; return; }
	const a = Math.atan2(t.y - h.y, t.x - h.x);
	const fly = Math.min(L.reach, Math.hypot(t.x - h.x, t.y - h.y) + 40) / L.speed;
	room.addProjectile(h, 'spear', a, L.speed, dmg, L.pierce, fly, null, 0, {
		src, kb: L.kb, r: L.width / 2, onEnd: p => { if (room.heroes.get(h.pid) === h) plantPole(room, h, p.x, p.y, L); },
	});
	w.t = L.cd * h.mods.cdMul;
}

// Every tick: drop dead rods, rebuild every owner's arcs; damage and stun on each arc tick, the net strike on its own clock.
export function updatePoles(room, dt) {
	room.poleArcs = null;
	if (!room.poles?.length) return;
	const now = room.time;
	room.poles = room.poles.filter(p => p.until > now && room.heroes.get(p.pid) === p.owner);
	if (!room.poles.length) return;
	const arcs = [];
	for (const h of new Set(room.poles.map(p => p.owner))) {
		const w = h.weapons.get('thundermarks');
		if (!w || h.st !== 0) continue;
		room.withDuo(h, 'thundermarks', () => netTick(room, h, w, dt, arcs));
	}
	room.poleArcs = arcs;
}

function netTick(room, h, w, dt, arcs) {
	const now = room.time;
	{
		const L = room.levelOf(h, 'thundermarks', w);
		const nodes = netNodes(room, h, L);
		const pairs = poleArcs(nodes, L.reach * h.mods.areaMul, L.allyReach, L.maxArcs);
		for (const [i, j] of pairs) arcs.push([h.pid, nodes[i].ref, nodes[j].ref]);
		const src = room.weaponSource(h, room.srcOf('thundermarks'));
		w.arcT = (w.arcT ?? 0) - dt;
		if (w.arcT <= 0 && pairs.length) {
			w.arcT = L.arcTick;
			const hw = L.arcW * h.mods.areaMul;
			const hitNow = new Set();
			for (const [i, j] of pairs) {
				const A = nodes[i], B = nodes[j];
				const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2, half = Math.hypot(B.x - A.x, B.y - A.y) / 2;
				for (const e of room.grid.query(mx, my, half + hw + room.maxEnemyR, room.q3)) {
					if (e.dead || hitNow.has(e) || segmentDistance2(e.x, e.y, A.x, A.y, B.x, B.y) > (hw + e.r) ** 2) continue;
					hitNow.add(e);
					room.hurtEnemy(e, L.arcDmg * h.mods.dmgMul, h, src);
					if (!e.dead && !(e.stunCdT > now) && room.stun(e, L.stun * h.mods.ctrlMul)) e.stunCdT = now + L.stunCd;
				}
			}
		}
		// The net strike: a bolt into a rod runs along every arc and strikes the enemy nearest to each rod.
		w.netT = (w.netT ?? L.strikeCd) - dt;
		if (w.netT <= 0) {
			w.netT = L.strikeCd * h.mods.cdMul;
			const rods = nodes.filter(n => !n.hero);
			if (!rods.length) return;
			const rod = rods[Math.floor(Math.random() * rods.length)];
			room.fx.push(['zap', Math.round(rod.x), Math.round(rod.y - 320), Math.round(rod.x), Math.round(rod.y - 30)]);
			room.fx.push(['rodnet', h.pid]);
			for (const n of rods) {
				const e = room.nearestEnemies(n.x, n.y, 1, 120)[0];
				if (!e) continue;
				room.fx.push(['zap', Math.round(n.x), Math.round(n.y - 30), Math.round(e.x), Math.round(e.y)]);
				room.hurtEnemy(e, L.strikeDmg * h.mods.dmgMul, h, src);
			}
		}
	}
}

export const polesSnapshot = room => room.poles?.length
	? room.poles.map(p => [p.id, p.pid, Math.round(p.x), Math.round(p.y), r1(p.until)]) : null;

// ---------- «Ночной ловчий» ----------

// The most dangerous enemy in range: Sniper, then a shooter, then elite, then the sturdiest one. Bosses only if nothing else.
export function huntTarget(room, h, range, skip = null) {
	let best = null, score = -1;
	for (const e of room.grid.query(h.x, h.y, range + room.maxEnemyR, room.q3)) {
		if (e.dead || e === skip || e.chain || e.hookT > room.time || dist2(e.x, e.y, h.x, h.y) > range * range) continue;
		const ai = e.def?.ai;
		const s = (e.boss ? 0 : 1e10) + (ai === 'sniper' ? 4e9 : ai === 'ranged' ? 3e9 : 0) + (e.elite ? 1e9 : 0) + e.hp;
		if (s > score) { score = s; best = e; }
	}
	return best;
}

export function nighthunterCast(room, h, w, L, dmg, src) {
	const range = L.range * h.mods.areaMul;
	let target = null, cast = 0;
	for (let k = 0; k < L.count + h.mods.amount; k++) {
		target = huntTarget(room, h, range, target);
		if (!target) break;
		throwHook(room, h, target, L, dmg, src);
		cast++;
	}
	w.t = cast ? L.cd * h.mods.cdMul : 0.2;
	// Between throws an ordinary trap goes under the nearest enemy, as Капканы did (design: traps stay).
	if (cast) room.after(w.t / 2, () => {
		if (h.st !== 0 || !h.weapons.has('nighthunter')) return;
		const e = room.nearestEnemies(h.x, h.y, 1, 220)[0];
		const d = e ? Math.hypot(e.x - h.x, e.y - h.y) || 1 : 1, reach = Math.min(110, d * 0.7);
		room.layTrap(h, { r: L.trapR * h.mods.areaMul, dmg: L.trapDmg * h.mods.dmgMul, root: L.trapRoot * h.mods.ctrlMul * h.mods.durMul,
			splash: L.trapSplash * h.mods.areaMul, max: L.trapMax, src, uses: 2, rearm: 1.8, rootTargets: 2,
			...(e ? { x: h.x + (e.x - h.x) / d * reach, y: h.y + (e.y - h.y) / d * reach } : {}) });
	});
}

function throwHook(room, h, e, L, dmg, src) {
	const d = Math.hypot(e.x - h.x, e.y - h.y) || 1;
	const fly = d / L.speed;
	room.fx.push(['hook', h.pid, e.id, round2(fly), round2(L.pullTime)]);
	e.hookT = room.time + fly + L.pullTime + 0.05; // nobody else hooks it on the way
	const x0 = h.x, y0 = h.y;
	room.after(fly, () => {
		if (e.dead || h.st !== 0 || !room.heroes.has(h.pid)) return;
		// The sickle-hook cuts everyone on its way, then bites the target.
		const half = Math.hypot(e.x - x0, e.y - y0) / 2;
		for (const o of room.grid.query((x0 + e.x) / 2, (y0 + e.y) / 2, half + 14 + room.maxEnemyR, room.q3)) {
			if (o !== e && !o.dead && segmentDistance2(o.x, o.y, x0, y0, e.x, e.y) < (14 + o.r) ** 2) room.hurtEnemy(o, dmg, h, src);
		}
		room.hurtEnemy(e, dmg, h, src);
		if (e.dead) return;
		if (e.markT <= room.time || L.mark >= e.markMul) {
			e.markMul = L.mark;
			e.markT = room.time + L.markDur * h.mods.durMul;
			e.markOwner = h;
		}
		e.hookedT = room.time + L.markDur * h.mods.durMul;
		if (e.boss) {
			room.layTrap(h, { x: e.x, y: e.y, r: L.trapR * h.mods.areaMul, dmg: L.trapDmg * h.mods.dmgMul, root: L.trapRoot * h.mods.ctrlMul * h.mods.durMul,
				splash: L.trapSplash * h.mods.areaMul, max: L.trapMax, src, uses: 1, rootTargets: 1 });
			room.slowEnemy(e, L.bossSlow, L.bossSlowDur, h);
			return;
		}
		// #436: only a plain shooter is dragged out of the line, and never closer than `stop` to the hero; a melee enemy, an
		// elite or a Трубач whose fan is already shown (#318) is pinned where it stands. Either way the trap snaps on the
		// hooked enemy itself (#319) — dragging a Громила to the owner's feet and letting it go killed the owner.
		const ai = e.ai ?? e.def?.ai;
		const dist = Math.hypot(e.x - h.x, e.y - h.y) || 1;
		const drags = !e.elite && (ai === 'ranged' || (ai === 'sniper' && !(e.windT > 0)));
		const pull = drags ? Math.min(L.pull * h.mods.areaMul, Math.max(0, dist - L.stop)) : 0;
		const x1 = e.x + (h.x - e.x) / dist * pull, y1 = e.y + (h.y - e.y) / dist * pull;
		if (pull > 4) {
			e.chain = { x0: e.x, y0: e.y, x1, y1, t0: room.time, t1: room.time + L.pullTime };
			// The chain holds it on the way; the trap takes over at the landing point.
			room.root(e, L.pullTime, h);
			room.after(L.pullTime, () => { if (!e.dead) snapTrap(room, h, e, L, src); });
		} else snapTrap(room, h, e, L, src);
	});
}

// The hunter's trap closes on the hooked enemy at once (no arming): its damage and root on it, splash damage around.
function snapTrap(room, h, e, L, src) {
	room.fx.push(['snap', Math.round(e.x), Math.round(e.y)]);
	room.root(e, e.elite ? L.eliteRoot * h.mods.ctrlMul : L.trapRoot * h.mods.ctrlMul * h.mods.durMul, h);
	const dmg = L.trapDmg * h.mods.dmgMul, splash = L.trapSplash * h.mods.areaMul;
	room.hurtEnemy(e, dmg, h, src);
	for (const o of room.grid.query(e.x, e.y, splash + room.maxEnemyR, room.q3)) {
		if (o !== e && !o.dead && dist2(o.x, o.y, e.x, e.y) < (splash + o.r * 0.5) ** 2) {
			room.hurtEnemy(o, dmg * TRAP_SPLASH_FRAC * (o.boss ? 1.5 : 1), h, src);
		}
	}
}
const TRAP_SPLASH_FRAC = 0.5; // as an ordinary trap's splash (game.js SPLASH_FRAC)

const round2 = v => Math.round(v * 100) / 100;

// ---------- «Ледяная крепость» ----------

export function icefortressTick(room, h, w, L) {
	const statues = h.statues ??= [];
	const dur = L.statue * h.mods.ctrlMul * h.mods.durMul;
	const src = room.srcOf('icefortress');
	// A plain enemy the blade can turn to ice: the freezing touch is light (freezeHit), so the enemy stays as a statue —
	// otherwise the blades would kill it outright for most of the night and there would be no wall.
	const canFreeze = e => !e.boss && !e.elite && e.def?.ai !== 'shield' && statues.length < L.maxStatues
		&& !(e.thawT > room.time) && !(e.frozenT > room.time);
	room.orbitHits(h, L, h.mods.dmgMul, h.mods.areaMul, h.mods.amount, src, {
		// Own blades never hit a statue: a physical hit would shatter it at once and there would be no wall.
		skip: e => e.statueOwner === h && e.statueUntil > room.time,
		mul: e => canFreeze(e) ? L.freezeHit : 1,
		onHit: e => {
			if (e.dead || e.boss) return;
			if (e.elite || e.def?.ai === 'shield') { room.slowEnemy(e, L.eliteSlow, L.eliteSlowDur, h); return; }
			if (statues.length >= L.maxStatues) return;
			if (!room.freeze(e, dur, h, Math.max(2.5, dur))) return;
			e.statueUntil = e.frozenT;
			e.statueOwner = h;
			statues.push(e);
			room.fx.push(['statue', e.id]);
		},
	});
	// Statues that ran out crumble into a cold cloud; shattered and dead ones simply leave the list.
	if (!statues.length) return;
	const now = room.time;
	h.statues = statues.filter(e => {
		if (e.dead || e.statueOwner !== h) return false;
		if (e.statueUntil > now) return true;
		if (e.statueUntil > 0) thaw(room, h, e, L);
		return false;
	});
}

function thaw(room, h, e, L) {
	e.statueUntil = 0;
	e.statueOwner = null;
	const R = L.thawR * h.mods.areaMul;
	room.fx.push(['icesh', Math.round(e.x), Math.round(e.y), e.r > 18 ? 1 : 0]);
	room.hurtEnemy(e, L.crumble * h.mods.dmgMul, h, room.weaponSource(h, room.srcOf('icefortress'))); // the ice bursts
	for (const o of room.grid.query(e.x, e.y, R + room.maxEnemyR, room.q3)) {
		if (!o.dead && dist2(o.x, o.y, e.x, e.y) < (R + o.r * 0.5) ** 2) room.slowEnemy(o, L.thawSlow, L.thawSlowDur, h);
	}
}

// A physical hit by anyone (or a kill) ends the statue with a shatter of shards.
export function breakStatue(room, e) {
	if (!(e.statueUntil > 0)) return;
	e.statueUntil = 0;
	e.statueOwner = null;
	const shards = ['icesh', Math.round(e.x), Math.round(e.y), e.r > 18 ? 1 : 0];
	room.fx.push(shards);
	return shards;
}

// ---------- «Огненный рывок» ----------

export function firestepCast(room, h, w, L, dmg, src) {
	const range = L.range * h.mods.areaMul;
	const ang = room.bladeAim(h, range);
	const struck = L.back > 0 ? new Set() : null;
	room.bladeArc(h, ang, L.arc, range, dmg, src, 0, null, null, h, struck);
	room.bladeArc(h, ang + Math.PI, L.back, range, dmg, src, 0, null, null, h, struck);
	w.t = L.cd * h.mods.cdMul;
}

// Кукловод играет с исходной силой огненной борозды и редким рывком.
const hordeFirestep = [
	{ dashCd: 6, pathDmg: 60, trailDmg: 8, burn: 10, landDmg: 40 },
	{ dashCd: 5, pathDmg: 80, trailDmg: 10, burn: 14, landDmg: 55 },
	{ dashCd: 4, pathDmg: 105, trailDmg: 12, burn: 18, landDmg: 70 },
];

export function firestepCooldown(room, h) {
	const w = h.weapons.get('firestep');
	if (!w) return null;
	return room.isHorde ? hordeFirestep[w.lvl - 1].dashCd : room.levelOf(h, 'firestep', w).dashCd;
}

export function startFireDash(room, h) {
	const w = h.weapons.get('firestep');
	if (!w) return;
	const level = room.levelOf(h, 'firestep', w);
	const L = room.isHorde ? { ...level, ...hordeFirestep[w.lvl - 1] } : level;
	h.fireDash = { L, x0: h.x, y0: h.y, hit: new Set(), acc: 0, lx: h.x, ly: h.y };
}

// After stepMobility: the corridor of the dash hurts everyone once, burning patches stay along the path, the landing swings.
export function updateFireDashes(room) {
	for (const h of room.heroes.values()) {
		const f = h.fireDash;
		if (!f) continue;
		if (h.st !== 0 || !h.weapons.has('firestep')) { h.fireDash = null; continue; }
		room.withDuo(h, 'firestep', () => fireDashTick(room, h, f));
	}
}

function fireDashTick(room, h, f) {
	{
		const L = f.L, m = h.mods, src = room.weaponSource(h, room.srcOf('firestep'));
		const p = h.dashPath;
		if (p && (p.moveX || p.moveY)) {
			const ax = p.x, ay = p.y, bx = h.x, by = h.y, hw = L.pathW * m.areaMul / 2;
			const mx = (ax + bx) / 2, my = (ay + by) / 2, half = Math.hypot(bx - ax, by - ay) / 2;
			for (const e of room.grid.query(mx, my, half + hw + room.maxEnemyR, room.q3)) {
				if (e.dead || f.hit.has(e) || segmentDistance2(e.x, e.y, ax, ay, bx, by) > (hw + e.r) ** 2) continue;
				f.hit.add(e);
				room.hurtEnemy(e, L.pathDmg * m.dmgMul, h, src);
				if (!e.dead) room.burn(e, h, L.burn * m.dmgMul, 2);
			}
			f.acc += Math.hypot(bx - f.lx, by - f.ly);
			f.lx = bx; f.ly = by;
			while (f.acc >= L.trailEvery) {
				f.acc -= L.trailEvery;
				const k = f.acc / Math.max(1, Math.hypot(bx - ax, by - ay));
				room.addPatch(h, bx - (bx - ax) * k, by - (by - ay) * k, L.trailR * m.areaMul, L.trailLife * m.durMul, L.trailDmg * m.dmgMul,
					L.trailTick, room.srcOf('firestep'), L.burn * m.dmgMul * 0.5, 'furrow', 24, { zk: 4 });
			}
		}
		if (h.dash) return;
		// Landed: the cut is drawn once along the whole path, then a full-circle swing.
		room.fx.push(['dashcut', h.pid, Math.round(f.x0), Math.round(f.y0), Math.round(h.x), Math.round(h.y)]);
		room.explode({ x: h.x, y: h.y, r: L.landR * m.areaMul, pdmg: 0, edmg: L.landDmg * m.dmgMul, owner: h, kind: 6, src }); // a ring of fire
		h.fireDash = null;
	}
}
