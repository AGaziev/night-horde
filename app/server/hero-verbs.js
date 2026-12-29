// #232 hero verbs: one mechanic per hero that changes where to stand and how to move (content.js HERO_VERBS).
// A verb charges only from hits of the hero's own weapons; its own hits carry `perk: true` and charge nothing.
import { HERO_VERBS, WEAPONS, DUOS, EVOS, PLAYER_IFRAMES } from '../public/shared/content.js';
import { bellBonus } from './forge-vitals.js';

const V = HERO_VERBS;
const hordeSpear = { ...V.spearmaiden, dmg: 44, perLevel: 1.5, refund: .7, floor: 4, pierceRefund: 1.5 };
const spearRules = room => room.isHorde ? hordeSpear : V.spearmaiden;
const TAU = Math.PI * 2;
const dist2 = (ax, ay, bx, by) => (ax - bx) ** 2 + (ay - by) ** 2;
const verbSource = (hero, tags) => ({ weapon: 'verb_' + hero, tags, perk: true });
export const VERB_SRC = {
	knight: verbSource('knight', ['phys', 'aoe']),
	ranger: verbSource('ranger', ['phys', 'proj']),
	spearmaiden: verbSource('spearmaiden', ['phys', 'proj']),
	stormcaller: verbSource('stormcaller', ['shock']),
	herald: verbSource('herald', ['aoe']),
	smith: verbSource('smith', ['phys', 'aoe']),
	alchemist: verbSource('alchemist', ['aoe']),
};
// The double re-casts every own weapon timed by `w.t`, except Планетарий (a ring with its own blade clocks) and the
// confluence duos (they time their casts by `castT`).
const NO_ECHO = new Set(['orrery']);

// #386: `family` — three weapons (cards «★ родное»); `items` — item attacks that charge the verb too (Оберег, Фонарь,
// Камертон). Duos and evolutions of either are own.
const FAMILY = Object.fromEntries(Object.entries(V).map(([id, v]) => [id, new Set([...v.family, ...(v.items ?? [])])]));

// Own weapon of `hero`: a family weapon or item, a duo with an own part, an evolution of an own weapon.
export function isNative(hero, id) {
	const fam = FAMILY[hero];
	if (!fam || !id) return false;
	if (fam.has(id)) return true;
	if (DUOS[id]?.parts.some((p) => fam.has(p))) return true;
	return !!EVOS[id] && fam.has(EVOS[id].from);
}

// Own weapon card (weight ×2, rarity floor, badge): items are not weapon cards.
export const isNativeCard = (hero, id) => !V[hero]?.items?.includes(id) && isNative(hero, id);

export const nativeSrc = (h, src) => isNative(h.hero, src.weapon) || (!!src.component && isNative(h.hero, src.component));

export function newVerb(hero) {
	return {
		hero, stats: {},
		// knight
		stance: false, leaveAt: 0, firm: 0, shield: 0, // the shield is ready after its first charge, as before #232
		// witch
		trail: [], hold: null,
		// ranger
		gauge: 0, knifeAt: 0, trailTraps: [],
		// spearmaiden
		dashAt: -Infinity, clusters: new Map(),
		// stormcaller
		net: new Map(), arcAt: 0,
		// herald
		bell: 0, fullAt: 0,
		// smith
		heat: 0, reforge: 0,
		// alchemist
		labs: [],
	};
}

const stat = (h, key, add = 1) => { h.verb.stats[key] = (h.verb.stats[key] ?? 0) + add; };
const ring = (room, x, y, r, color) => room.fx.push(['buildring', Math.round(x), Math.round(y), Math.round(r), color]);
// In level-choice games the level counts decisions only. Native verbs keep their initial power.
const verbRanks = h => h.arsenal ? 0 : h.level - 1;
const levelPower = (h, base, perLevel) => (base + perLevel * verbRanks(h)) * h.mods.dmgMul;
// `off` switches the verb off (tests that isolate other mechanics).
const alive = (h) => h.st === 0 && !h.offline && !h.verb?.off;

// ---- Страж «Рубеж» ----

export const inStance = (h) => h.hero === 'knight' && h.verb.stance && alive(h);

export function heroShieldReady(h) {
	return h.hero === 'knight' && alive(h) && h.verb.shield >= 1;
}

export function blockHeroHit(room, h) {
	if (!heroShieldReady(h)) return false;
	h.verb.shield = 0;
	h.iframes = PLAYER_IFRAMES;
	stat(h, 'blocked');
	ring(room, h.x, h.y, 34, 2);
	return true;
}

// Damage share a hero takes: allies inside a standing Guard's ring take −20% (a second ring does not stack).
export function coverMul(room, target) {
	const K = V.knight;
	for (const o of room.heroes.values()) {
		if (!inStance(o) || dist2(o.x, o.y, target.x, target.y) > K.radius ** 2) continue;
		return 1 - K.allyDr;
	}
	return 1;
}

function knightTick(room, h, dt) {
	const K = V.knight, v = h.verb, still = room.time - h.movedT >= K.stanceAfter && !h.dash;
	if (still) {
		if (!v.stance) ring(room, h.x, h.y, K.radius, 2);
		v.stance = true;
		v.leaveAt = 0;
	} else if (v.stance) {
		if (!v.leaveAt) v.leaveAt = room.time + K.stanceHold;
		else if (room.time >= v.leaveAt) { v.stance = false; v.leaveAt = 0; v.firm = 0; }
	}
	v.shield = Math.min(1, v.shield + dt / (v.stance ? K.shieldStance : K.shield));
	if (!v.stance) return;
	stat(h, 'stance', dt);
	if (h.arsenal) return; // #685 The first step after a stance now directs the shield.
	for (const e of room.grid.query(h.x, h.y, K.radius, [])) {
		if (e.dead || e.boss || (e.ringAt ?? -Infinity) > room.time - K.knockCd) continue;
		if (dist2(e.x, e.y, h.x, h.y) > K.radius ** 2) continue;
		e.ringAt = room.time;
		room.knock(e, h.x, h.y, K.knock);
	}
}

function knightHit(room, h) {
	const v = h.verb, K = V.knight;
	if (!v.stance || ++v.firm < K.firm) return;
	v.firm = 0;
	stat(h, 'gates');
	if (h.arsenal) {
		v.riposte = true;
		return;
	}
	ring(room, h.x, h.y, K.wave.r, 2);
	const dmg = levelPower(h, K.wave.dmg, K.wave.perLevel);
	for (const e of room.grid.query(h.x, h.y, K.wave.r + room.maxEnemyR, [])) {
		if (e.dead || dist2(e.x, e.y, h.x, h.y) >= (K.wave.r + e.r * 0.5) ** 2) continue;
		room.hurtEnemy(e, dmg, h, VERB_SRC.knight);
		if (!e.dead && !e.boss) room.knock(e, h.x, h.y, K.wave.kb);
	}
}

// Клинок of a standing Guard also cuts behind him, as from level 4.
export const stanceBack = (h, back) => (back || !inStance(h) ? back : V.knight.stanceBack);

// ---- Ведьма «Отзвук» ----

export function doublePos(room, h) {
	const v = h.verb;
	if (v.hold && v.hold.until > room.time) return v.hold;
	const at = room.time - V.witch.delay;
	for (let i = v.trail.length - 1; i >= 0; i--) if (v.trail[i][0] <= at) return { x: v.trail[i][1], y: v.trail[i][2] };
	return v.trail.length ? { x: v.trail[0][1], y: v.trail[0][2] } : { x: h.x, y: h.y };
}

function witchTick(room, h) {
	const v = h.verb;
	v.trail.push([room.time, h.x, h.y]);
	const keep = room.time - V.witch.delay - 0.2;
	let drop = 0;
	while (drop < v.trail.length - 1 && v.trail[drop + 1][0] < keep) drop++;
	if (drop) v.trail.splice(0, drop);
}

export const echoes = (h, id) => h.hero === 'witch' && alive(h) && !NO_ECHO.has(id) && !DUOS[id]?.effect && isNative('witch', id);

// ---- Следопыт «Гон» ----

export const fullChase = (h) => h.hero === 'ranger' && h.verb.gauge >= V.ranger.full;

function rangerTick(room, h, dt) {
	const R = V.ranger, v = h.verb, idle = room.time - h.movedT;
	if (idle < R.still) v.gauge = Math.min(R.full, v.gauge + R.gain * dt);
	else v.gauge = Math.max(0, v.gauge - R.decay * dt);
	if (v.gauge < R.full) return;
	stat(h, 'full', dt);
	if (room.time < v.knifeAt) return;
	// Fan of knives at the pursuers (enemies behind the run), else at the nearest one.
	let pursuer = null, closest = null, pd = 380 ** 2, cd = pd;
	for (const e of room.grid.query(h.x, h.y, 380, [])) {
		if (e.dead || e.immuneT > room.time) continue;
		const d = dist2(e.x, e.y, h.x, h.y);
		if (d < cd) [closest, cd] = [e, d];
		if ((e.x - h.x) * h.mvx + (e.y - h.y) * h.mvy < 0 && d < pd) [pursuer, pd] = [e, d];
	}
	const target = pursuer ?? closest;
	if (!target) return;
	v.knifeAt = room.time + R.knifeCd;
	const aim = Math.atan2(target.y - h.y, target.x - h.x), dmg = levelPower(h, 6, 0.65);
	for (let k = 0; k < R.fan; k++) {
		room.addProjectile(h, 'knife', aim + (k - (R.fan - 1) / 2) * 0.18, 630, dmg, 1, 0.85, k === (R.fan - 1) / 2 ? target : null, 0, { src: VERB_SRC.ranger });
	}
}

// A trap of an own weapon laid at full chase goes onto the hero's track (at most trailTraps per trailWindow s).
export function trailSpot(room, h, o) {
	if (!fullChase(h) || (o.kind ?? 0) !== 0 || !o.src || !nativeSrc(h, o.src)) return null;
	const R = V.ranger, v = h.verb;
	v.trailTraps = v.trailTraps.filter((t) => t > room.time - R.trailWindow);
	if (v.trailTraps.length >= R.trailTraps) return null;
	v.trailTraps.push(room.time);
	stat(h, 'trailTraps');
	return { x: h.x - h.mvx * 36, y: h.y - h.mvy * 36 };
}

function rangerDash(room, h) {
	if (!fullChase(h)) return;
	const w = h.weapons.get('traps');
	const L = w ? room.levelOf(h, 'traps', w) : WEAPONS.traps.levels[0];
	room.layTrap(h, { x: h.x, y: h.y, r: L.radius * h.mods.areaMul, dmg: L.dmg * h.mods.dmgMul, root: L.root * h.mods.ctrlMul,
		splash: L.splash * h.mods.areaMul, uses: room.isHorde ? 2 : 1, rearm: 1.8, rootTargets: 2, src: VERB_SRC.ranger, life: 8 });
	stat(h, 'dashTraps');
}

// ---- Копейщица «Таранный рывок» ----

function spearDash(room, h) {
	const S = spearRules(room), v = h.verb, ux = h.dash.x, uy = h.dash.y;
	v.dashAt = room.time;
	const x1 = h.x, y1 = h.y, x2 = h.x + ux * S.reach, y2 = h.y + uy * S.reach;
	// В PROTO 65 старая вкладка читает четыре координаты, новая узнаёт таран по владельцу.
	room.fx.push(['buildbeam', x1, y1, x2, y2, h.pid]);
	const hits = [];
	for (const e of room.grid.query((x1 + x2) / 2, (y1 + y2) / 2, S.reach / 2 + room.maxEnemyR, [])) {
		if (e.dead) continue;
		const along = (e.x - x1) * ux + (e.y - y1) * uy;
		if (along < 0 || along > S.reach || Math.abs((e.x - x1) * uy - (e.y - y1) * ux) > S.width + e.r) continue;
		hits.push([along, e]);
	}
	hits.sort((a, b) => a[0] - b[0]);
	const base = levelPower(h, S.dmg, S.perLevel);
	hits.forEach(([, e], i) => {
		const side = (e.x - x1) * uy - (e.y - y1) * ux >= 0 ? 1 : -1;
		room.hurtEnemy(e, base * (1 + S.ram * Math.min(i, S.maxRam)), h, VERB_SRC.spearmaiden);
		if (!e.dead && !e.boss && (e.elite || !h.bossItems?.ids.includes('horns'))) room.knock(e, e.x - uy * side, e.y + ux * side, S.kb);
	});
	stat(h, 'dashes');
	stat(h, 'pierced', hits.length);
	h.verb.stats.best = Math.max(h.verb.stats.best ?? 0, hits.length);
	refundDash(room, h, hits.length * S.refund);
}

// Take `s` seconds off the dash cooldown, never below S.floor after the dash. readyAt and cooldown move together so the
// client keeps the same dash end (it derives the end as readyAt − cooldown + duration).
function refundDash(room, h, s) {
	if (s <= 0 || !(h.dashReadyAt > room.time)) return;
	const cut = Math.min(s, h.dashReadyAt - Math.max(room.time, h.verb.dashAt + spearRules(room).floor));
	if (cut <= 0) return;
	h.dashReadyAt -= cut;
	h.dashCooldown = (h.dashCooldown ?? 0) - cut;
	stat(h, 'refund', cut);
}

function spearHit(room, h, src) {
	const S = spearRules(room), key = src.component ?? src.weapon;
	let c = h.verb.clusters.get(key);
	if (!c || room.time - c.t > 0.4) h.verb.clusters.set(key, c = { t: room.time, n: 0, done: false });
	if (++c.n >= S.pierceHits && !c.done) {
		c.done = true;
		refundDash(room, h, S.pierceRefund);
	}
}

// ---- Заклинательница «Сеть» ----

export const netCharged = (e, time) => e.netUntil > time;

function stormHit(room, h, e) {
	const N = V.stormcaller, net = h.verb.net;
	if (e.dead) return;
	net.delete(e);
	net.set(e, room.time + N.dur);
	e.netUntil = Math.max(e.netUntil ?? 0, room.time + N.dur);
	while (net.size > N.max) {
		const [old] = net.keys();
		net.delete(old);
		old.netUntil = 0;
	}
}

function liveNet(room, h) {
	const out = [];
	for (const [e, until] of h.verb.net) {
		if (e.dead || until <= room.time) { h.verb.net.delete(e); continue; }
		out.push(e);
	}
	return out;
}

function stormTick(room, h) {
	const N = V.stormcaller, v = h.verb;
	if (room.time < v.arcAt) return;
	v.arcAt = room.time + N.tick;
	const net = liveNet(room, h);
	if (net.length < 2) return;
	const dmg = levelPower(h, N.arc, N.arcPerLevel), linked = new Set();
	for (const a of net) {
		let best = null, bd = N.link ** 2;
		for (const b of net) {
			if (a === b) continue;
			const d = dist2(a.x, a.y, b.x, b.y);
			if (d < bd) [best, bd] = [b, d];
		}
		if (!best) continue;
		const key = a.id < best.id ? `${a.id}:${best.id}` : `${best.id}:${a.id}`;
		if (linked.has(key)) continue;
		linked.add(key);
		room.fx.push(['zap', Math.round(a.x), Math.round(a.y), Math.round(best.x), Math.round(best.y)]);
		room.hurtEnemy(a, dmg, h, VERB_SRC.stormcaller);
		room.hurtEnemy(best, dmg, h, VERB_SRC.stormcaller);
	}
	if (linked.size) stat(h, 'arcs', linked.size);
}

function stormDash(room, h) {
	const N = V.stormcaller, net = liveNet(room, h);
	if (net.length < 2) return;
	const dmg = (N.burst + N.burstPer * net.length + N.burstPerLevel * verbRanks(h)) * h.mods.dmgMul;
	for (const e of net) {
		room.fx.push(['zap', Math.round(h.x), Math.round(h.y), Math.round(e.x), Math.round(e.y)]);
		e.netUntil = 0;
		room.hurtEnemy(e, dmg, h, VERB_SRC.stormcaller);
	}
	h.verb.net.clear();
	stat(h, 'closes');
	h.verb.stats.bestNet = Math.max(h.verb.stats.bestNet ?? 0, net.length);
}

// ---- Звонарь «Колокол» ----

function bellHit(room, h, e) {
	const B = V.herald, v = h.verb;
	if (v.bell >= B.max) return;
	const by = (e.bellBy ??= new Map());
	if ((by.get(h.pid) ?? -Infinity) > room.time - B.enemyCd) return;
	by.set(h.pid, room.time);
	if (++v.bell >= B.max) v.fullAt = room.time;
}

function toll(room, h, power) {
	const B = V.herald, v = h.verb;
	v.bell = 0;
	ring(room, h.x, h.y, B.allyR, 4);
	const heal = (B.heal + B.healPerLevel * verbRanks(h) + bellBonus(h)) * power;
	for (const o of room.heroes.values()) {
		if (!alive(o) || dist2(o.x, o.y, h.x, h.y) > B.allyR ** 2) continue;
		const before = o.hp;
		room.healSupport(h, o, heal);
		stat(h, 'healed', o.hp - before);
		o.verbHasteT = Math.max(o.verbHasteT ?? 0, room.time + B.hasteDur * power);
	}
	for (const e of room.grid.query(h.x, h.y, B.stunR + room.maxEnemyR, [])) {
		if (!e.dead && dist2(e.x, e.y, h.x, h.y) < (B.stunR + e.r * 0.5) ** 2) room.stun(e, B.stun * power);
	}
	stat(h, power < 1 ? 'autoTolls' : 'tolls');
}

function heraldTick(room, h) {
	const B = V.herald, v = h.verb;
	if (v.bell >= B.max && room.time - v.fullAt >= B.auto) toll(room, h, B.autoMul);
}

function heraldDash(room, h) {
	if (h.verb.bell >= V.herald.max) toll(room, h, 1);
}

// ---- Кузнец «Горн» ----

function smithHit(room, h, e) {
	(e.forgeBy ??= new Map()).set(h.pid, room.time);
}

function smithTick(room, h, dt) {
	const F = V.smith, v = h.verb;
	let n = 0;
	for (const e of room.grid.query(h.x, h.y, F.heatR, [])) {
		if (e.dead || dist2(e.x, e.y, h.x, h.y) > F.heatR ** 2) continue;
		if ((e.forgeBy?.get(h.pid) ?? -Infinity) > room.time - F.recent) n++;
	}
	addHeat(room, h, Math.min(F.cap, F.perEnemy * n) * dt);
}

function addHeat(room, h, amount) {
	const F = V.smith, v = h.verb;
	v.heat = Math.min(F.full, v.heat + amount);
	if (v.heat < F.full) return;
	v.heat = 0;
	v.reforge = 1;
	stat(h, 'anvils');
	ring(room, h.x, h.y, F.anvil.r, 1);
	const dmg = levelPower(h, F.anvil.dmg, F.anvil.perLevel);
	for (const e of room.grid.query(h.x, h.y, F.anvil.r + room.maxEnemyR, [])) {
		if (e.dead || dist2(e.x, e.y, h.x, h.y) >= (F.anvil.r + e.r * 0.5) ** 2) continue;
		room.hurtEnemy(e, dmg, h, VERB_SRC.smith);
		if (!e.dead) room.stun(e, F.anvil.stun);
	}
}

// Перековка: the next own weapon card comes one rarity step higher. Returns the new rarity.
export function reforgeCard(h, c, rar, maxRar) {
	if (h.hero !== 'smith' || !h.verb.reforge || c.kind !== 'weapon' || !isNativeCard('smith', c.id)) return rar;
	h.verb.reforge = 0;
	stat(h, 'reforged');
	c.forged = 1;
	return Math.min(maxRar, rar + 1);
}

// ---- Алхимик «Полевая лаборатория» ----

const ELEMENTS = ['fire', 'cold', 'shock'];

function alchemistTick(room, h) {
	const A = V.alchemist, v = h.verb;
	for (const z of room.puddles) {
		if (z.owner !== h || z.lab !== undefined) continue;
		// #395: trail tiles and Кадило clouds are a moving field with their own count; as labs they ate the cap of 8.
		const censer = z.src?.weapon === 'censer', field = z.trail || censer;
		z.lab = !field && !!z.src && (z.src === VERB_SRC.alchemist || nativeSrc(h, z.src));
		if (censer && !(z.slow >= A.slow)) { // as the v53 «лужи замедляют» trait did: the slow only, no lab, no cap
			if (!(z.slow > 0)) room.fx.push(['slowz', z.id]);
			z.slow = A.slow;
		}
		if (!z.lab) continue;
		// У путей срок уже включает лабораторию. От него же клиент отсчитывает пузыри.
		if (!z.brew && z.src !== VERB_SRC.alchemist) z.life *= A.life;
		if (!(z.slow > 0)) room.fx.push(['slowz', z.id]);
		z.slow = Math.max(z.slow ?? 0, A.slow); // the old «лужи замедляют» trait lives on in the lab
		v.labs.push(z);
		room.labs = (room.labs ?? 0) + 1;
	}
	v.labs = v.labs.filter((z) => z.life > 0 && room.puddles.includes(z));
	while (v.labs.length > A.cap) v.labs.shift().life = 0;
}

// Any ally's fire, cold or shock hit on an enemy standing in a lab puddle colours the puddle for the rest of its life.
export function colourLabs(room, e, src) {
	const element = ELEMENTS.find((t) => src.tags?.includes(t));
	if (!element) return;
	for (const h of room.heroes.values()) {
		if (h.hero !== 'alchemist' || !h.verb.labs.length) continue;
		for (const z of h.verb.labs) {
			if (z.elem || z.life <= 0 || dist2(z.x, z.y, e.x, e.y) > z.r * z.r) continue;
			z.elem = element;
			stat(h, 'coloured');
			if (element === 'fire') { z.burn = Math.max(z.burn ?? 0, z.dmg); z.burnDur = 1.5; }
			else if (element === 'cold') { z.slow = Math.max(z.slow ?? 0, V.alchemist.coldSlow); room.fx.push(['slowz', z.id]); }
			else z.charged = true;
			ring(room, z.x, z.y, z.r, element === 'fire' ? 3 : 2);
		}
	}
}

function alchemistDash(room, h) {
	const A = V.alchemist, w = h.weapons.get('flask');
	const L = w ? room.levelOf(h, 'flask', w) : WEAPONS.flask.levels[0];
	const steps = Math.max(1, Math.round(180 / A.dashStep));
	for (let i = 0; i < steps; i++) {
		const z = { id: room.nextId++, owner: h, x: h.x + h.dash.x * A.dashStep * i, y: h.y + h.dash.y * A.dashStep * i, r: A.dashR * h.mods.areaMul,
			life: (room.isHorde ? 1.8 : A.dashLife) * h.mods.durMul, dmg: L.dmg * h.mods.dmgMul, tick: L.tick, t: 0, slow: 0, wet: true, src: VERB_SRC.alchemist };
		room.puddles.push(z);
	}
	stat(h, 'spills');
}

// ---- Hooks called by the room ----

// Every weapon hit by a hero (`h` is the attacker); verbs charge only from own weapons.
export function onVerbHit(room, h, e, dmg, src) {
	if (room.labs) colourLabs(room, e, src);
	if (!nativeSrc(h, src)) return;
	switch (h.hero) {
		case 'knight': knightHit(room, h); break;
		case 'spearmaiden': spearHit(room, h, src); break;
		case 'stormcaller': stormHit(room, h, e); break;
		case 'herald': bellHit(room, h, e); break;
		case 'smith': smithHit(room, h, e); break;
	}
}

export function heroVerbTick(room, h, dt) {
	if (!alive(h)) return;
	switch (h.hero) {
		case 'knight': knightTick(room, h, dt); break;
		case 'witch': witchTick(room, h); break;
		case 'ranger': rangerTick(room, h, dt); break;
		case 'stormcaller': stormTick(room, h); break;
		case 'herald': heraldTick(room, h); break;
		case 'smith': smithTick(room, h, dt); break;
		case 'alchemist': alchemistTick(room, h); break;
	}
}

export function verbDash(room, h) {
	if (!h.dash) return;
	switch (h.hero) {
		case 'witch': {
			if (h.arsenal?.sabbath && room.time < (h.dashMoveReadyAt ?? 0)) break;
			const hold = room.isHorde || h.arsenal?.sabbath ? V.witch.sabbathHold : V.witch.dashHold;
			h.verb.hold = { x: h.x, y: h.y, until: room.time + hold };
			stat(h, 'holds');
			break;
		}
		case 'ranger': rangerDash(room, h); break;
		case 'spearmaiden': spearDash(room, h); break;
		case 'stormcaller': stormDash(room, h); break;
		case 'herald': heraldDash(room, h); break;
		case 'alchemist': alchemistDash(room, h); break;
	}
}

// Smith: a hit taken heats the forge.
export function onHeroHurt(room, h) {
	if (h.hero === 'smith' && alive(h)) addHeat(room, h, V.smith.perHit);
}

// Cooldown factor of a cast that just started: full chase (own weapons) and the bell's haste (every weapon).
export function castCdMul(room, h, id) {
	let k = 1;
	if (fullChase(h) && isNative('ranger', id)) k *= V.ranger.cdMul;
	if (h.verbHasteT > room.time) k *= V.herald.haste;
	return k;
}

// Snapshot field: [a, b] — knight [stance 0/1, firmness, stand-still build-up 0..1 to the stance (#387)], witch [double x, y], ranger [gauge, 0], stormcaller
// [charges, 0], herald [bell, 0], smith [heat, reforge], alchemist [lab puddles, 0], spearmaiden [0, 0].
// Witch and spearmaiden gauges are the dash readiness from snapshot `mob` (shared/verb-gauge.js).
export function verbRow(room, h) {
	const v = h.verb;
	switch (h.hero) {
		case 'knight': {
			const still = h.dash ? 0 : Math.min(1, Math.max(0, room.time - h.movedT) / V.knight.stanceAfter);
			return [v.stance ? 1 : 0, v.firm, v.stance ? 1 : Math.round(still * 100) / 100];
		}
		case 'witch': { const d = doublePos(room, h); return [Math.round(d.x), Math.round(d.y)]; }
		case 'ranger': return [Math.round(v.gauge), 0];
		case 'stormcaller': return [liveNet(room, h).length, 0];
		case 'herald': return [v.bell, 0];
		case 'smith': return [Math.round(v.heat), v.reforge];
		case 'alchemist': return [v.labs.length, 0];
		default: return [0, 0];
	}
}

const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

// One results line per hero: the verb in numbers (design «Видно» → «Итоги»).
export function verbReport(room, h) {
	const s = h.verb.stats, name = V[h.hero]?.name;
	if (!name) return null;
	const share = pct(h.dmgBy['verb_' + h.hero] ?? 0, h.dmg);
	const time = Math.max(1, room.time);
	const parts = {
		knight: () => [`${pct(s.stance ?? 0, time)}% забега в стойке`, `принято на щит ${s.blocked ?? 0}`, `«Удар у ворот» ${s.gates ?? 0}`],
		witch: () => [`${share}% урона — двойник`, `рывков-засад ${s.holds ?? 0}`],
		ranger: () => [`${pct(s.full ?? 0, time)}% забега на полном`, `ловушек следа ${(s.trailTraps ?? 0) + (s.dashTraps ?? 0)}`, `${share}% урона`],
		spearmaiden: () => [`${s.dashes ?? 0} рывков`, `пронзено ${s.pierced ?? 0}`, `рекорд ${s.best ?? 0} за раз`],
		stormcaller: () => [`замыканий ${s.closes ?? 0}`, `лучшее — ${s.bestNet ?? 0} зарядов`, `${share}% урона`],
		herald: () => [`сполохов ${(s.tolls ?? 0) + (s.autoTolls ?? 0)}`, `вылечено ${Math.round(s.healed ?? 0)}`],
		smith: () => [`наковален ${s.anvils ?? 0}`, `${h.arsenal ? 'усиленных бросков' : h.smithy ? 'усиленных оборотов' : 'перековок'} ${s.reforged ?? 0}`, `${share}% урона`],
		alchemist: () => [`окрашено луж ${s.coloured ?? 0}`, `разливов ${s.spills ?? 0}`, `${share}% урона`],
	}[h.hero]?.() ?? [];
	return { name, line: `${name}: ${parts.join(', ')}`, share };
}
