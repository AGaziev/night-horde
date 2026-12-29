import { brewTiming, trialPathHeroes } from '/shared/weapon-paths.js';
import { poseLife } from '/shared/lord-motion.js';
import { shopItem } from '/shared/shop.js';
import { SHEETS } from '/shared/ogranka.js';
// Client-side game state: own hero prediction, snapshot buffer with interpolation, effect events.
import { HERO_VERBS, HEROES, WEAPONS, PASSIVES, PLAYER_COLORS, POS_HZ, TICK_HZ, SNAPSHOT_HZ, GEM_PULL_SPEED, ST, ENEMIES, ENEMY_TYPES, PROJECTILE_KINDS, ITEM_TYPES, ITEM_LIFE, DUOS, EVOS, REACTION_IDS, REACT, PEAKS, EVENTS, FINALE, clampToRing, PLAYER_RADIUS, DASH, clipDash, dashBounds, freeRingDashTime, RELICS, RELIC_IDS, RELIC_SMOKE, RELIC_HORN, RELIC_LANTERN } from '/shared/content.js';
import { mapSpeedAt } from '/shared/maps.js';
import { SHORT_ROUTES, SLOT_HUNTS, SLOT_NOTICE } from '/shared/event-slots.js';
import { ROUTES } from '/shared/living-routes.js';
import { HUNTS, WANDERER, HUNT_BY_BODY } from '/shared/living-encounters.js';
import { LIVING_STATS } from '/shared/living-stats.js';
import { HORDE_RULESET, HORDE_ARENA, HORDE_COMBAT, HORDE_BOSS_AT, HORDE_BOSS_TYPE, hordeDownText } from '/shared/horde-content.js';
import { MARKS } from '/shared/marks.js';
import { createSmithy, SMITHY_GEAR } from '/shared/smithy.js';
import { BLAST_RING, gearOf, specs } from '/shared/arsenal.js';
import { rideHeading } from '/shared/evo-mount.js';

const CHAIN_LIGHT_TIME = .48;

// Внутренний край замкнутого пути нужен, пока живы его десятисекундные штрихи.
function findEffectLive(ev, tm) {
	return tm-ev[1] < (ev[0] === 'findLoop' ? 10 : .55);
}

function fieldEvents(game, events, rt) {
	for (const ev of events) {
		const end = ev[0] === 'findDash' ? ev[1]+ev[8] : ev[1];
		if (ev[1] > rt || end <= game.findResumeAt) continue;
		if (['findLoop','findLift','findDash'].includes(ev[0])) {
			if (findEffectLive(ev,rt)) game.findEffects.push(ev);
		} else if (ev[0] === 'findBusy') {
			if (rt-ev[1] < 1.5) game.findNotices.push({ kind: ev[3], pid: ev[2], at: ev[1], busy: true });
		} else if (ev[0] === 'findClose') {
			for (const [id,s] of game.findField) if (!s[4]) game.findField.delete(id);
		} else {
			const [,at,s,pid,aid] = ev;
			game.findField.set(s[0], s);
			if (ev[0] === 'findTake' && at+1.5 > rt) {
				game.findNotices.push({ kind: s[3], at, pid, aid });
			}
		}
	}
	return events.filter(ev => ev[1] > rt);
}

// Cards that «Изгнать» accepts: plain weapons, artifacts and overclock variants (the server checks the same).
export const canBan = (c) => (c?.kind === 'living' && c.ban === true) || (c?.kind === 'weapon' && !!WEAPONS[c.id]) || c?.kind === 'passive' || c?.kind === 'ovr';

// Старый сервер округлял оба конца тарана до пикселя и не указывал владельца.
// Проверяем длину, направление и путь героя, включая остановку у границы.
function legacyRamBeam(fx, row, left) {
	const reach = HERO_VERBS.spearmaiden.reach, distance = DASH.distance * (1 - left / DASH.duration);
	let best = -1, bestError = Infinity;
	for (let i = 0; i < fx.length; i++) {
		const ev = fx[i];
		if (ev?.[0] !== 'buildbeam' || ev.length !== 5) continue;
		const [, x, y, endX, endY] = ev, dx = endX - x, dy = endY - y;
		const length = Math.hypot(dx, dy);
		// Разность двух округлённых координат даёт до 1 px ошибки по каждой оси.
		if (Math.abs(length - reach) > Math.SQRT2) continue;
		const ex = dx - reach * row[P.fx], ey = dy - reach * row[P.fy];
		// Направление в снимке округлено до сотых, а у стены путь может стать короче.
		if (Math.max(Math.abs(ex), Math.abs(ey)) > 1 + reach * .005) continue;
		const rx = row[P.x] - x, ry = row[P.y] - y;
		const along = (rx * dx + ry * dy) / length, side = (rx * dy - ry * dx) / length;
		if (Math.abs(side) > 3 || along < -2 || along > distance + 2) continue;
		// Если Призма одновременно ударила рядом, выбираем ближайшую к оси тарана линию.
		const error = ex * ex + ey * ey + side * side;
		if (error < bestError) { best = i; bestError = error; }
	}
	return best;
}

// Render clock. Snapshots arrive unevenly (tunnel bursts, server tick stalls), so the delay adapts:
// render time = now - p90(arrival - tm) over the last CLOCK_WINDOW snapshots - p90(snapshot gap) - margin.
const CLOCK_WINDOW = 40;
const CLOCK_PCT = 0.9;
const CLOCK_MARGIN = 0.02;
const CLOCK_SLEW = 0.12; // max playback speed deviation while catching up
const CLOCK_GAIN = 2;
const CLOCK_SNAP = 0.5; // jump instead of slewing when this far off
const MAX_EXTRAPOLATE = 0.2;
// An enemy that moved farther than this between two snapshots is placed, not slid across the map.
const TELEPORT_DIST = 200;
const TELEPORT_SPEED = 400;
const RECONCILE_DIST = 150;
const MAX_PREDICTION_AGE = 0.5;
// Normal delayed acknowledgements may trail input, but never grant an unlimited tail.
// 1.5 seconds also fits the server's capped one-second movement allowance.
const MAX_UNACKED_AGE = 1.5;
const MAX_PENDING_POSITIONS = 256;
const MAX_SNAPS = 8;
const MAX_PARTICLES = 700;
const MAX_NUMBERS = 90;
export const RAM_TURF_LIFE = .38;
export const COAL_LIFE = 0.25; // flight of a «Уголёк» coal, s
const HORDE_FX_KINDS = new Set(['venom', 'frost', 'storm', 'ember', 'reaper', 'arbalest', 'barrier', 'conductor', 'heal']);
const MAX_HORDE_FX = 80;
const FALL_LIMIT = { full: 24, lite: 8 };
const GEM_REVEAL_DELAY = .150;
export const GEM_EMERGE_TIME = .10;
export const GEM_FLASH_TIME = .22;
// Enemies are flat records of E_STRIDE: [id, type, x, y, hpPct, stateBits].
export const E_STRIDE = 6;
const LORD_TYPE = ENEMY_TYPES.indexOf('boss');
const SICKLE_CATCH = 24;
const ICEDISC = PROJECTILE_KINDS.indexOf('icedisc');
const ICE_TRAIL_LIFE = 2.5;
const REACT_LIFE = 0.5;
const REACT_LABEL_LIFE = 0.9;
const REACT_LABEL_EVERY = 0.5; // per reaction kind, so labels do not pile up
// Puddle looks announced by 'zk': 1 burning pool, 2 censer cloud, 3 lane of light (Солнечное копьё, v24).
export const ZK_FIRE = 1, ZK_CLOUD = 2, ZK_LIGHT = 3, ZK_FURROW = 4; // 4: furrow of «Огненный рывок» (#231)
// Trap records in snapshot `tr`: [id, x, y, kind, ownerPid, trigger radius]; kind 0 snare, 1 mine, 2 mine recharging,
// 3 spike, 4 wolf pit, 5 snare that went off and re-arms (#120).
export const TR_STRIDE = 6;
const TRAP_SNAP_LIFE = 0.3;

// Player row indexes in snapshot `p`.
// verb: [a, b] (server/hero-verbs.js), arsenal: [stored, guard, flag state, flag x, flag y] and an optional tail:
// lodged knives or 0, ready bits, server time of the next planting, weapon geometry (server/arsenal-combat.js arsenalRow).
export const P = { pid: 0, x: 1, y: 2, hp: 3, maxHp: 4, level: 5, xp: 6, xpNext: 7, st: 8, rev: 9, fx: 10, fy: 11, w: 12, ward: 13, heroShield: 14, verb: 15, arsenal: 16 };

// Own charges drive weapon behavior; a temporary Bastion gift is display-only support.
export const wardCharges = (row, snap, tm) => (row[P.ward] | 0) + (snap?.wardGift?.get(row[P.pid]) > tm ? 1 : 0);

const EMPTY = [];
const LIVING_EVENTS = [...EVENTS, ...HUNTS];

function atLord(snap, x, y) {
	if (!snap?.fin) return false;
	for (let i = 0; i < snap.e.length; i += E_STRIDE) {
		if (snap.e[i + 1] === LORD_TYPE && snap.e[i + 2] === x && snap.e[i + 3] === y) return true;
	}
	return false;
}

// Датированная гибель указывает точное тело. Для старого die ищем ближайшее выбывшее.
function matchEnemyFalls(previous, snap) {
	if (!previous || snap.tm <= previous.tm || snap.tm - previous.tm > .25 || !snap.fx.some(ev => ev?.[0] === 'die')) return;
	const e = previous.e, gone = [];
	for (let i = 0; i < e.length; i += E_STRIDE) {
		if (!snap.eIdx.has(e[i]) && !snap.deathTimes?.has(e[i])) gone.push(i);
	}
	const matches = new Map();
	for (const ev of snap.fx) {
		if (ev?.[0] !== 'die') continue;
		const [, x, y, ty] = ev;
		let i;
		if (Number.isFinite(ev[6])) {
			i = previous.eIdx.get(ev[7]);
			if (i === undefined || e[i + 1] !== ty || snap.eIdx.has(ev[7])) continue;
		} else {
			let best = -1, distance = 64 ** 2;
			for (let j = 0; j < gone.length; j++) {
				const row = gone[j];
				if (e[row + 1] !== ty) continue;
				const d2 = (e[row + 2] - x) ** 2 + (e[row + 3] - y) ** 2;
				if (d2 < distance) { best = j; distance = d2; }
			}
			if (best < 0) continue;
			i = gone[best];
			gone[best] = gone[gone.length - 1];
			gone.pop();
		}
		const type = ENEMY_TYPES[ty], def = ENEMIES[type], st = e[i + 5];
		if (!def || def.boss || def.special) continue;
		matches.set(ev, { id: e[i], type, x, y, fromX: e[i + 2], fromY: e[i + 3], st,
			special: !!(st & (WANDERER | ST.elite)), transformed: !!(st & (ST.glass | ST.gold | ST.statue)) });
	}
	return matches;
}

// В PROTO 68 взятые точки исчезают из route, а время касания остаётся во flashes.
// История принадлежит снимку, чтобы следующий пакет не менял уже показываемый кадр.
function prepareRouteArt(snap, last) {
	const end = snap.fx.find(ev => ev?.[0] === 'slotEnd' && Object.hasOwn(SHORT_ROUTES, ev[1]));
	const id = snap.route?.id ?? end?.[1];
	if (id) {
		const previous = last?.route?.id === id ? last : null;
		const lit = [...(previous?.routeArt?.lit ?? [])];
		const samePoint = (a, b) => Math.round(a.x) === Math.round(b.x) && Math.round(a.y) === Math.round(b.y);
		for (const point of snap.slotFlashes) {
			if (!lit.some(p => samePoint(p, point))) lit.push(point);
		}
		// После потери дельты прежняя статичная точка и новый счётчик
		// подтверждают касание даже когда короткая вспышка уже ушла из ключа.
		if (id !== 'wisp' && snap.route?.done > previous?.route.done) {
			for (const point of previous.route.points) {
				if (!snap.route.points.some(p => samePoint(p, point)) && !lit.some(p => samePoint(p, point)))
					lit.push({...point, at: snap.route.changed});
			}
		}
		const at = end && (end[2] ? lit.at(-1)?.at ?? snap.tm : snap.tm);
		snap.routeArt = {id, lit, at: at ?? null, won: !!end?.[2]};
	} else if (last?.routeArt?.won && snap.tm < last.routeArt.at + 1.2) snap.routeArt = last.routeArt;
}

// Победа кладёт сундук на землю. Полёт начинается с подтверждённого открытия.
function trackHuntChest(snap, previous) {
	let chest = previous?.huntChest;
	if (chest && snap.tm >= chest.end) chest = null;
	const win = snap.fx.findIndex(ev => ev?.[0] === 'slotEnd' && ev[2] && SLOT_HUNTS.some(h => h.id === ev[1]));
	if (win > 0) {
		// Ткач снимает свои стрелы между гибелью и завершением охоты.
		let i = win-1;
		while (snap.fx[i]?.[0] === 'epend') i--;
		const die = snap.fx[i];
		const hunt = HUNT_BY_BODY[ENEMY_TYPES[die?.[3]]];
		if (die?.[0] === 'die' && hunt?.id === snap.fx[win][1]) chest = {x:die[1], y:die[2], end:snap.tm+2*ITEM_LIFE};
	}
	if (chest && snap.fx.some(ev => ev?.[0] === 'open' && ev[2] === chest.x && ev[3] === chest.y)) {
		snap.huntGift = {...chest, at:snap.tm};
	} else {
		if (chest && !snap.fin) snap.huntChest = chest;
		if (previous?.huntGift && snap.tm < previous.huntGift.at+1.2) snap.huntGift = previous.huntGift;
	}
}

const MAGNET_ITEM = ITEM_TYPES.indexOf('magnet');

export function groundCallAt({ a, b, tm }) {
	if (tm >= b.tm || !a) return b.groundCall;
	if (tm >= b.callTakenAt) return null;
	return a.groundCall;
}

// Две соседние посылки могут содержать части одного полёта. Клиент выбирает
// отрезок по времени поля, в том числе когда за один пакет нож успел повернуть.
function readRicochet(snap, previous) {
	const before = previous?.tm ?? snap.tm;
	const rows = (previous?.knifeRows ?? []).filter(e => knifeEndTime(e) >= before - .01);
	let expanded;
	for (let i = 0; i < snap.fx.length; i++) {
		const e = snap.fx[i];
		const contact = e?.[0] === 'pathContact' && e[2] === 'ricochet';
		if (e?.[0] === 'knifeTravel' || e?.[0] === 'knifeRest' || contact) rows.push(e);
		// Старый сервер вкладывал переполнивший очередь die в подтверждение ножа.
		if (contact && e[9]) {
			expanded ??= snap.fx.slice(0, i);
			expanded.push(e[9]);
		}
		expanded?.push(e);
	}
	if (expanded) snap.fx = expanded;
	if (rows.length) snap.knifeRows = rows;
	for (const e of rows) {
		if (e[0] !== 'pathContact' || !e[8]) continue;
		const hits = snap.knifeFlinches ??= new Map();
		const id = e[4][0];
		if (!hits.has(id)) hits.set(id, []);
		hits.get(id).push(e[3] / 1000);
	}
}

function knifeEndTime(e) {
	if (e[0] === 'knifeTravel') return e[2] / 1000;
	if (e[0] === 'knifeRest') return e[2] / 1000 + .17;
	return e[3] / 1000 + .14;
}

// Оба края интервала хранят свои лужи. Досрочное вытеснение в середине
// пакета закрывает рисунок в момент вытеснения, даже если его уже нет в z.
function readBrews(snap, previous, restored) {
	const before = previous?.tm ?? snap.tm;
	const pools = new Map(), bursts = [], touches = [];
	for (const [id, row] of previous?.brews ?? []) if (row[5] > before) pools.set(id, row);
	for (const row of restored ?? []) pools.set(row[0], row);
	for (const fx of previous?.brewBursts ?? []) if (fx[7] + .32 > before) bursts.push(fx);
	for (const fx of previous?.brewTouches ?? []) if (fx[3] / 1000 + brewTiming.stain > before) touches.push(fx);
	for (const ev of snap.fx) {
		if (ev[0] === 'brewPool') pools.set(ev[1], ev.slice(1));
		if (ev[0] === 'brewEnd' && pools.has(ev[1])) {
			const row = pools.get(ev[1]).slice();
			row[5] = ev[2];
			pools.set(row[0], row);
		}
		if (ev[0] === 'buildring' && ev[6] === 'boiling') bursts.push(ev);
		if (ev[0] === 'pathContact' && ev[2] === 'potion') touches.push(ev);
	}
	if (pools.size) {
		const visible = new Set();
		for (let i=0; i<snap.z.length; i+=4) visible.add(snap.z[i]);
		for (const [id,row] of pools) if (!visible.has(id) && row[5] > snap.tm) {
			const ended = row.slice();
			ended[5] = snap.tm;
			pools.set(id, ended);
		}
		snap.brews = pools;
		const sites = new Map();
		for (const row of pools.values()) {
			const key = row[1] + ',' + row[2] + ',' + row[3];
			if (!sites.has(key)) sites.set(key, []);
			sites.get(key).push(row);
		}
		snap.brewSites = [...sites.values()];
	}
	if (bursts.length) snap.brewBursts = bursts;
	if (touches.length) snap.brewTouches = touches;
}

function prepareGroundPicks(snap, last) {
	for (let i = 0; i < snap.it.length; i += 4) {
		if (snap.it[i + 1] !== MAGNET_ITEM) continue;
		snap.groundCall = { id: snap.it[i], x: snap.it[i + 2], y: snap.it[i + 3] };
		break;
	}
	for (const ev of snap.fx) {
		if (ev?.[0] !== 'footgem') continue;
		const [, pid, x, y, ms, tier, cool, ids, kind] = ev;
		const start = ms / 1000;
		const call = kind === 2;
		if (call) snap.callTakenAt = start;
		const points = [];
		let best = { x, y, tier };
		for (const id of ids) {
			const j = last?.gIdx.get(id);
			if (j === undefined || snap.gIdx.has(id)) continue;
			const reveal = last.gemReveal?.get(id);
			if (reveal >= start) continue;
			(snap.gemTaken ??= new Map()).set(id, start);
			if (reveal !== undefined) (snap.gemReveal ??= new Map()).set(id, reveal);
			const row = last.g.slice(j, j + 4);
			(snap.groundBeforePickup ??= snap.g.slice()).push(...row);
			snap.beforeBreakGems?.push(...row);
			const point = { x: row[1], y: row[2], tier: row[3] & 3 };
			if (call) points.push(point);
			if (point.tier > best.tier) best = point;
		}
		if (!call || !points.some(p => p.x === best.x && p.y === best.y)) points.push(best);
		(snap.gemPicks ??= []).push({ pid, start, call, points, count: ids.length, tier, cool });
	}
}

// В паре снимков уже виден будущий дроп. Переносим время его показа по id,
// включая следующий интервал интерполяции и полёт притянутого кристалла.
function gemRevealTimes(previous, snap) {
	let times;
	for (const [id, until] of previous?.gemReveal ?? EMPTY) {
		if (until + GEM_EMERGE_TIME > previous.tm && snap.gIdx.has(id)) (times ??= new Map()).set(id, until);
	}
	if (!snap.g.length) return times;
	const deaths = snap.fx.filter(ev => {
		if (ev?.[0] !== 'die') return false;
		const def = ENEMIES[ENEMY_TYPES[ev[3]]];
		const body = snap.fallBodies?.get(ev);
		return def && !def.special && !def.boss && !body?.special && !body?.transformed && !snap.shatteredDeaths?.has(ev);
	});
	if (!deaths.length) return times;
	const reach = GEM_PULL_SPEED / SNAPSHOT_HZ + 2;
	for (let i = 0; i < snap.g.length; i += 4) {
		const id = snap.g[i];
		if (previous?.gIdx.has(id)) continue;
		// При движении к магниту новый кристалл уже мог сместиться от тела.
		if (deaths.some(([, x, y]) => (snap.g[i + 1] - x) ** 2 + (snap.g[i + 2] - y) ** 2 <= reach ** 2)) {
			(times ??= new Map()).set(id, snap.tm + GEM_REVEAL_DELAY);
		}
	}
	return times;
}

function indexFlat(arr, stride) {
	const m = new Map();
	if (!Array.isArray(arr)) return m;
	for (let i = 0; i + stride <= arr.length; i += stride) m.set(arr[i], i);
	return m;
}

const SHOT_STEP = 1 / 60;
const MIN_SHOT_VISIBLE = 0.08;

// Необязательные даты смертельного контакта в секундах (PROTO 74).
function deathEffectTime(ev) {
	if (ev?.[0] === 'die') return ev[6];
	if (ev?.[0] === 'icesh') return ev[4];
	if (ev?.[0] === 'forgefx' && ev[2] === 41) return ev[7];
}

const datedAnvilHit = ev => ev?.[0] === 'forgefx' && ev[2] === 30 && Number.isFinite(ev[7]);
const rescueEvent = ev => ev?.[0] === 'rhold' || (ev?.[0] === 'up' && ev[2] === 'rescue');
function rescueRow(rs, players) {
	if (!Array.isArray(rs) || !rs.every(n => Number.isSafeInteger(n) && n >= 0)) return null;
	const [kind, tick, left, start, pid, count] = rs;
	if (kind === 3 && rs.length === 1) return rs;
	const total = Math.round(FINALE.open.t * TICK_HZ), hold = Math.round(FINALE.open.rescue * TICK_HZ);
	if (!(left > 0 && left <= total)) return null;
	const down = id => players.get(id)?.[P.st] === 1;
	if (kind === 1 && left > hold && rs.length > 3 && rs.slice(3).every(down)) return rs;
	if (kind === 2 && rs.length === 6 && down(pid) && start >= tick && start - tick < total - hold
		&& count > 0 && count < hold && start - tick + count - 1 === total - left) return rs;
	return null;
}

// Allow one normal packet interval and a little jitter. Never wait on a
// lost packet, a down, or a pause to show the authoritative health.
const MAX_LORD_HIT_DELAY = 1 / SNAPSHOT_HZ + .05;

export function displayHealth(game, snap, row) {
	const origin = game.lordHitFrames?.get(row[P.pid]);
	if (!origin || snap.tm < origin.tm || game.frozen || game.awaitingSnapshot || game.teleTm === null) return row[P.hp];
	const hit = origin.lordHits.get(row[P.pid]);
	return !hit.played && game.teleTm < hit.at && performance.now() / 1000 - origin.at < MAX_LORD_HIT_DELAY ? hit.before : row[P.hp];
}

// A second packet can arrive just before the world draws a late hit in
// the first one. Keep only a reference to the original, never a new FX or deadline.
function trackLordHealth(pending, snap) {
	for (const [pid, origin] of pending) {
		const a = origin.pMap.get(pid), b = snap.pMap.get(pid);
		if (!snap.fin || !b || b[P.hp] !== a[P.hp] || b[P.maxHp] !== a[P.maxHp] || b[P.st] !== a[P.st]
			|| snap.at - origin.at >= MAX_LORD_HIT_DELAY || snap.tm - origin.tm > MAX_LORD_HIT_DELAY) pending.delete(pid);
	}
	if (snap.lordHits) for (const pid of snap.lordHits.keys()) pending.set(pid, snap);
}

// Room.hurtPlayer sends adjacent hurt + lcontact events. Split out only a
// single, unambiguous loss per hero. Never change a row used by game logic.
function splitLordHits(snap, last) {
	const rest = [];
	for (let i = 0; i < snap.fx.length; i++) {
		const hurt = snap.fx[i], contact = snap.fx[i + 1];
		if (hurt?.[0] === 'hurt' && contact?.[0] === 'lcontact' && Number.isFinite(contact[3])) {
			const pid = hurt[1], a = last.pMap.get(pid), b = snap.pMap.get(pid);
			// Snapshot times are rounded to 10 ms, contact times to 1 ms.
			const at = contact[3];
			if (a && b && !a[P.st] && !b[P.st] && a[P.hp] > b[P.hp] && b[P.hp] > 0
				&& a[P.maxHp] === b[P.maxHp] && at > last.tm && at <= snap.tm + .006
				&& !snap.fx.some((ev, j) => j !== i && ev?.[0] === 'hurt' && ev[1] === pid)) {
				(snap.lordHits ??= new Map()).set(pid, { hurt, contact, at: Math.min(snap.tm, at), before: a[P.hp] });
				i++;
				continue;
			}
		}
		rest.push(hurt);
	}
	if (snap.lordHits) snap.fx = rest;
}

export class Game {
	constructor(net) {
		this.net = net;
		this.resetMarks();
		this.me = null;
		this.running = false;
		this.ruleset = 'pve';
		this.liveAim = null;
		this.roundId = null;
		this.bossSchedule = null;
		this.directorPid = null;
		this.arena = null;
		this.directorCamera = { x: 0, y: 0, zoom: 0.65 };
		this.hordeState = null;
		this.hordeTarget = null;
		this.hordeSelected = null;
		this.hordeStatuses = new Map();
		this.hordeStatusTime = -Infinity;
		this.hordeStatusAt = 0;
		this.hordeResyncTime = -Infinity; this.hordeResyncAt = 0; this.hordeQueuedFx = null;
		this.hordeFx = [];
		this.forgeFx = new Map();
		this.looks = new Map();
		this.authors = new Map();
		this.players = new Map(); // pid -> {pid, name, hero, color}
		this.snaps = [];
		this.resetClock();
		this.local = { x: 0, y: 0, fx: 1, fy: 0 };
		// Issue #39: the ally a downed hero is watching (camera only, never control) and the living allies to pick from.
		this.spectate = null;
		this.spectateTargets = EMPTY;
		// #182: an ally is lifting this downed hero (revive progress grows); cameraGlide counts camera pulls home.
		this.beingRevived = false;
		this.revivePrev = 0;
		this.spectateBack = null; // #226: the ally watched before a lift began, to return to if it breaks off
		this.cameraGlide = 0;
		this.embers = {};
		this.passives = {};
		this.pvals = {};
		this.relics = [];
		this.relicReady = {};
		this.relicTime = 0;
		this.pendingReadyRelic = null;
		this.offer = null;
		this.posTimer = 0;
		this.lastSent = { x: NaN, y: NaN };
		// t: 0..1 between a and b; et: same, but may exceed 1 while extrapolating past the newest snapshot.
		this.view = { tm: 0, a: null, b: null, t: 0, et: 0 };

		this.shots = new Map(); // projectile id -> locally simulated projectile
		this.numbers = [];
		this.particles = [];
		this.enemyFalls = [];
		// Damage numbers 'all' | 'crits' | 'off' and effects 'full' | 'lite' (Issue #11); main.js loads them from visual.js.
		this.visual = { numbers: 'all', effects: 'full', bubbles: 'all' };
		this.zaps = [];
		this.spearRams = new Map(); // один подтверждённый таран на игрока
		this.spearRamEpochs = new Map(); // дубликат может прийти и после конца позы
		this.coals = []; // «Уголёк» heat jumping to a neighbour (Issue #150)
		this.arcs = []; // blade arcs (#149) {pid, a, half, range, x, y, kind, t}
		this.rings = [];
		this.gemFlashes = [];
		this.itemFx = []; // #181: stationary smoke and horn strips, timed like snapshot warnings
		// #151 wave 2: salt rings and campfires {x, y, r, end} (server time), lights pid -> {end, beacon}, awakened pid -> id.
		this.salts = [];
		this.saltSparks = [];
		this.camps = [];
		this.lights = new Map();
		this.awakened = new Map();
		this.duoFx = []; // #231 wave 1: hooks with chains, ice shards, fire cuts {kind, t, life, ...}
		this.wireFx = []; // Растяжка (#148): a thread just strung across a pack or cutting someone flashes on top of the crowd
		this.trapSnaps = []; // #120: snares that went off — the renderer closes their jaws where they stood {x, y, t, life}
		this.coldWaves = [];
		this.cancelledWaves = new Set();
		this.consumedAttacks = new Set();
		this.shake = 0;
		this.hurtFlash = 0;
		this.dawn = null; // {t, n}: the final burn at 15:00, drives the victory overlay
		this.hostile = new Map(); // enemy projectile id -> {x, y, vx, vy, st, end}
		this.lobs = new Map(); // petard id -> {x0, y0, x1, y1, st, fuse}
		this.warns = [];
		this.blines = []; // boss charge lanes {x1, y1, x2, y2, w, t, life}
		this.spokes = []; // #42 the finale Lord's needle spokes {x, y, a0, n, len, t, life}
		// #208 «Полночный вальс» telegraphs (names apart from the weapons' fans/cones/rings): «Прилив» bands {x, y, r0, r1},
		// «Поклон» sectors {x, y, a, half, r}, «Вихрь» spirals {x, y, a0, arms, spin, dur, speed}, darkness pools {x, y, r},
		// light islands {x, y, r, cap} and the Midnight dark {n}; all {t, life} on the telegraph clock.
		this.lordBands = [];
		this.lordCones = [];
		this.lordWhirls = [];
		this.lordDarks = [];
		this.lordLights = [];
		this.lordNight = [];
		this.lordPoses = [];
		this.lordCasts = [];
		this.lordRecovery = null;
		// #208 wave 2: «Капкан» teeth {x, y, r}, «Цепь» {a, b (pids), max}, «Метка» {pid, r}, «Двойник» puffs — on the
		// telegraph clock too; tugSide — the last side sent while caught.
		this.lordTraps = [];
		this.lordChains = [];
		this.lordMarks = [];
		this.tugSide = 0;
		this.tugDone = 0;
		this.teleWait = []; // telegraphs of a snapshot the telegraph clock has not reached yet: [list, item, snapshot time]
		this.teleTm = null; // telegraph clock this frame (teleClock)
		this.fxTm = null; // server time of the snapshot whose effects are being applied
		this.broken = new Set(); // broken prop tiles, key tx * 100003 + ty
		this.eliteAffix = new Map(); // enemy id -> index in ELITE_AFFIXES
		this.orbs = new Map(); // ball lightning id -> {x0, y0, x1, y1, speed, st, life, r}
		this.zk = new Map(); // puddle id -> look (ZK_*)
		this.iceTrail = []; // {x, y, t} points left by ice discs
		this.fans = []; // Thunder Slash fans {pid, r, t}
		this.syn = 0; // «Слаженность», %
		this.cones = []; // Lantern light {pid, a, range, half, t}
		this.crescents = []; // Crescent full-circle swings {pid, r, t}
		this.reacts = []; // reaction effects {kind, x, y, r, t, seed}
		this.labels = []; // reaction captions {kind, x, y, t}
		this.labelAt = {}; // kind -> last caption time
		this.steams = []; // steam clouds {x, y, r, t, life}
		this.banners = []; // planted banners {pid, x, y, r, t, life}
		this.evoFlash = null; // own evolution: {color, t}
		// v21 finale: threads of the absorbed horde {t, cx, cy, pts}, the Lord's death {t, x, y}, freeze-frame seconds left.
		this.absorb = null;
		this.lordDie = null;
		this.hold = 0;
		this.dawnPending = null;
		this.onEvent = () => {};
	}

	reset(sameRun = false) {
		this.liveAim = null;
		this.sentAim = null;
		this.lastHold = this.lastSave = this.rescueSuccess = null;
		this.looks.clear();
		this.authors.clear();
		this.cancelDash();
		this.heldDash = null;
		this.resetMarks();
		this.moveEpoch = 0;
		this.dashConfirmedEpoch = 0;
		this.dashReadyAt = 0;
		this.dashSyncAt = 0;
		this.dashTravel = null;
		this.dashWaiting = 0;
		this.daily = null;
		this.clearHordeCombat();
		this.downReport = null; // #155
		this.restoredDown = null;
		this.snaps.length = 0;
		this.spectate = null;
		this.spectateTargets = EMPTY;
		this.beingRevived = false;
		this.revivePrev = 0;
		this.spectateBack = null; // #226: the ally watched before a lift began, to return to if it breaks off
		this.resetClock();
		this.passives = {};
		this.pvals = {};
		this.relics = []; // #40: the relic slot (message `rel`), shown in the HUD
		this.salts.length = 0;
		this.saltSparks.length = 0;
		this.resumedRelics = null;
		this.camps.length = 0;
		this.lights.clear();
		this.awakened.clear();
		if (!sameRun) {
			this.lastGroundCallId = null;
			this.spearRamEpochs.clear();
			this.relicReady = {};
			this.pendingReadyRelic = null;
		}
		this.relicTime = 0;
		this.embers = {}; // v20: embers taken so far (message `emb`), shown in the HUD
		this.offer = null;
		this.smithy = null;
		this.forgeItems = false;
		this.forgeLevels = false;
		this.forgeFx.clear();
		this.arsenal = null;
		this.smithyOpen = false;
		this.shots.clear();
		this.numbers.length = 0;
		this.particles.length = 0;
		this.enemyFalls.length = 0;
		this.zaps.length = 0;
		this.spearRams.clear();
		this.coals.length = 0;
		this.arcs.length = 0;
		this.rings.length = 0;
		this.wireFx.length = 0;
		this.trapSnaps.length = 0;
		this.duoFx.length = 0;
		this.coldWaves.length = 0;
		this.cancelledWaves.clear();
		this.consumedAttacks.clear();
		this.shake = 0;
		this.hurtFlash = 0;
		this.dawn = null;
		this.dawnSeen = false;
		this.hasGroundPicks = false;
		this.coolSeen = false; // #156: the first cooled gem of the run gets a hint
		this.absorb = null;
		this.lordDie = null;
		this.hold = 0;
		this.dawnPending = null;
		this.hostile.clear();
		this.resumedFan = null;
		this.lobs.clear();
		this.clearTelegraphs();
		this.broken.clear();
		this.findField = null;
		this.findNotices = [];
		this.findEffects = [];
		this.findStartLive = null;
		this.findSeq = -1;
		this.findResumeAt = -Infinity;
		this.eliteAffix.clear();
		this.orbs.clear();
		this.zk.clear();
		this.iceTrail.length = 0;
		this.fans.length = 0;
		this.syn = 0;
		this.cones.length = 0;
		this.crescents.length = 0;
		this.reacts.length = 0;
		this.labels.length = 0;
		this.labelAt = {};
		this.steams.length = 0;
		this.banners.length = 0;
		this.evoFlash = null;
		this.view.a = this.view.b = null;
		this.view.tm = 0;
	}

	// В обычной записи только просмотренный ID. При миграции рядом может
	// остаться квитанция, которую герой ещё может открыть вручную.
	reforgeReceipt(key, eventId) {
		let value = this[key] ?? null;
		try { value ??= sessionStorage.getItem(key); } catch { /* память страницы */ }
		if (value?.startsWith('{')) {
			try {
				const receipt = JSON.parse(value);
				// После начала следующего забега старую кнопку больше не восстанавливаем.
				if (eventId && !receipt.manual.id.startsWith(eventId.slice(0, eventId.lastIndexOf(':') + 1))) {
					delete receipt.manual;
					this.saveReforgeReceipt(key, receipt);
				}
				return receipt;
			} catch { /* повреждённая запись */ }
		}
		return { seen: value };
	}

	saveReforgeReceipt(key, receipt) {
		const value = receipt.manual ? JSON.stringify(receipt) : receipt.seen;
		this[key] = value;
		try { sessionStorage.setItem(key, value); } catch { /* память страницы */ }
	}

	begin(msg) {
		this.reset(Boolean(this.running && msg.mobilityRun && msg.mobilityRun === this.mobilityRun));
		this.guard = null;
		this.resumedRelics = msg.relicResume;
		// #634: resume silently at the original start time. Only an unsent,
		// still live launch may play a sound when its snapshot arrives.
		if (Array.isArray(msg.fan?.live) && Array.isArray(msg.fan.pending)) {
			this.resumedFan = new Map();
			for (const ev of msg.fan.live) {
				if (!Array.isArray(ev) || ev[0] !== 'eshot') continue;
				this.enemyShot(ev);
				this.resumedFan.set(ev[1], false);
			}
			for (const id of msg.fan.pending) this.resumedFan.set(id, this.hostile.has(id));
		}
		this.mobilityRun = msg.mobilityRun;
		this.serverOffset = Number.isFinite(msg.serverNow) ? msg.serverNow - Date.now() : 0;
		this.dashRequest = 0;
		this.daily = msg.ruleset === HORDE_RULESET ? null : msg.daily ?? null;
		this.map = msg.ruleset === HORDE_RULESET ? null : msg.map ?? null; // Issue #34: ground and pools of the run
		this.players.clear();
		this.ruleset = msg.ruleset === 'living' ? 'living' : msg.ruleset === HORDE_RULESET ? HORDE_RULESET : 'pve';
		this.livingFx = [];
		this.living = null;
		this.roundId = this.ruleset === HORDE_RULESET && typeof msg.roundId === 'string' ? msg.roundId : null;
		this.bossSchedule = this.ruleset === HORDE_RULESET ? {
			type: msg.bossSchedule?.type || HORDE_BOSS_TYPE,
			at: Number.isFinite(msg.bossSchedule?.at) ? msg.bossSchedule.at : HORDE_BOSS_AT,
		} : null;
		this.directorPid = this.ruleset === HORDE_RULESET ? msg.directorPid : null;
		this.arena = this.ruleset === HORDE_RULESET ? (msg.arena || HORDE_ARENA) : null;
		this.running = true;
		this.frozen = this.ruleset !== HORDE_RULESET && msg.paused === true;
		this.menuPause = this.frozen && msg.menu === true;
		if (msg.smithy && !this.daily && this.ruleset === 'pve') {
			// The first private update follows start, including on reconnect.
			this.smithy = createSmithy();
			this.forgeItems = msg.forgeItems === true;
			this.forgeLevels = this.forgeItems && msg.forgeLevels === true;
			this.smithyOpen = this.frozen && msg.smithyOpen === true;
		}
		this.count = Array.isArray(msg.players) ? msg.players.length : 1;
		if (Array.isArray(msg.findField)) {
			this.findField = new Map(msg.findField.map(s => [s[0],s]));
			this.findStartLive = msg.findLive ?? null;
			this.findResumeAt = msg.findTime ?? -Infinity;
		}
		const br = Array.isArray(msg.broken) ? msg.broken : EMPTY;
		for (let i = 0; i + 1 < br.length; i += 2) this.broken.add((br[i] | 0) * 100003 + (br[i + 1] | 0));
		const list = Array.isArray(msg.players) ? msg.players : EMPTY;
		list.forEach((p, i) => {
			this.registerLook(p);
			this.players.set(p.pid, {
				pid: p.pid,
				name: p.name || 'Игрок',
				hero: HEROES[p.hero] ? p.hero : 'knight',
				color: p.color || PLAYER_COLORS[i % PLAYER_COLORS.length],
				cos: p.cos ?? null, hat: typeof p.hat === 'string' ? p.hat : null, // #138
			});
			if (p.pid === this.me) {
				if (this.smithy && msg.weaponPaths && trialPathHeroes.includes(p.hero)) this.smithy.paths = {};
				this.dashRequest = p.dashRequest ?? 0;
				this.local.x = +p.x || 0;
				this.local.y = +p.y || 0;
				this.local.fx = Number.isFinite(p.fx) ? p.fx : 1;
				this.local.fy = Number.isFinite(p.fy) ? p.fy : 0;
				this.clampLocal();
			}
		});
	}

	resetClock() {
		this.lordHitFrames = new Map();
		this.offs = [];
		this.gaps = [];
		this.clockRef = null;
		this.renderTm = null;
		this.lastNow = 0;
		this.teleTm = null;
		this.predictionAt = performance.now() / 1000;
		this.awaitingSnapshot = false;
		this.posSeq = 0;
		this.pendingPositions = new Map();
		this.ackAt = this.predictionAt;
		this.ackDelay = 0;
		this.ackSeq = 0;
	}

	stop() {
		if (this.ruleset === 'living') this.clearTelegraphs();
		this.clearLordPoses();
		this.cancelDash();
		this.heldDash = null;
		this.clearHordeCombat();
		this.running = false;
		this.liveAim = null;
		this.spectate = null;
		this.spectateTargets = EMPTY;
		this.beingRevived = false;
		this.revivePrev = 0;
		this.spectateBack = null; // #226: the ally watched before a lift began, to return to if it breaks off
		this.offer = null;
		this.frozen = false;
		this.menuPause = false;
		this.smithy = null;
		this.forgeItems = false;
		this.forgeLevels = false;
		this.forgeFx.clear();
		this.arsenal = null;
		this.smithyOpen = false;
	}

	// One hero in the run: Esc / ⏸ pause and level-up offers stop the server.
	solo() {
		if (!this.running || this.ruleset === HORDE_RULESET) return false;
		const s = this.latest();
		return (s ? s.p.length : this.count) === 1;
	}

	isDirector() { return this.ruleset === HORDE_RULESET && this.directorPid === this.me; }

	// Server pause state. After a pause the snapshot clock restarts, so the world does not jump.
	setPause(on, menu, smithy = false) {
		if (this.ruleset === HORDE_RULESET) return;
		const was = this.frozen;
		this.frozen = !!on;
		this.menuPause = !!on && !!menu;
		this.smithyOpen = !!on && !!smithy && !!this.smithy;
		if (on && !was) {
			this.lordHitFrames.clear();
			this.discardPrediction();
		}
		if (was && !on) {
			// Keep drawing the frozen frame until the first new snapshot re-anchors the clock.
			this.offs = [];
			this.gaps = [];
			this.awaitingSnapshot = true;
		}
	}

	// A paused server rejected the input tail. It must never be submitted on resume.
	discardPrediction(row = this.myRow()) {
		if (row) { this.local.x = +row[P.x]; this.local.y = +row[P.y]; }
		this.pendingPositions.clear();
		this.ackAt = performance.now() / 1000;
		this.posTimer = 0;
		this.net.discardPositions?.();
	}

	registerLook({ pid, weapon, facet, author }) {
		const it = shopItem(weapon);
		if (!it?.attack || !Number.isInteger(author) || author <= 0) return;
		const rows = SHEETS[it.sheet].rows;
		const key = it.facets.includes(facet) ? facet : 'native';
		this.authors.set(author, pid);
		this.looks.set(pid, { sheet: it.sheet, attack: it.attack, facet: key, row: rows.indexOf(key) });
	}

	setLobbyPlayers(list) {
		this.players.clear();
		for (const p of list || EMPTY) {
			if (p.role === 'director') continue;
			this.players.set(p.pid, { pid: p.pid, name: p.name, hero: p.hero, color: p.color, cos: p.cos ?? null, hat: p.hat ?? null });
		}
	}

	meta(pid) {
		let m = this.players.get(pid);
		if (!m) {
			m = { pid, name: 'Игрок', hero: 'knight', cos: null, color: PLAYER_COLORS[Math.abs(pid | 0) % PLAYER_COLORS.length] };
			this.players.set(pid, m);
		}
		return m;
	}

	passiveLevel(id) { return this.passives[id] || 0; }
	// Accumulated artifact value: card rarity makes it differ from perLevel × level (server recalcMods does the same).
	passiveVal(id) { return this.pvals[id] ?? PASSIVES[id].perLevel * this.passiveLevel(id); }
	// Each private update carries a fresh item list. Movement prediction runs every frame.
	arsenalBuild() {
		const items = this.smithy?.items ?? EMPTY;
		if (this.arsenal?.items !== items) {
			const hero = this.meta(this.me).hero, ranks = gearOf(items);
			this.arsenal = { items, ranks, stats: specs(hero, ranks) };
		}
		return this.arsenal;
	}

	fastHide() {
		const snap = this.latest(), hide = snap?.bossItems?.[this.me]?.hide;
		return hide?.kind === 'fast' && hide.end > snap.tm;
	}

	dashCooldown() {
		if (this.ruleset === HORDE_RULESET) return DASH.hordeCooldown;
		return this.forgeLevels ? this.arsenalBuild().stats.dash * (this.fastHide() ? .5 : 1) : DASH.cooldown;
	}

	speedMul() {
		if (this.ruleset === 'living') return 1 + .07 * (this.living?.build?.speed ?? 0);
		if (this.forgeLevels) return this.arsenalBuild().stats.speed * (this.fastHide() ? 1.25 : 1) / HEROES[this.meta(this.me).hero].speed;
		if (this.smithy) {
			const fast = this.forgeItems ? this.smithy.speedBonus : this.smithy.gear.includes('path');
			return fast ? SMITHY_GEAR.path.speed : 1;
		}
		const speed = 1 + this.passiveVal('swift') + (this.inBanner() ? EVOS.banner.levels[0].speedBuff : 0);
		return this.ruleset === HORDE_RULESET ? speed * (1 - (this.hordeStatus(this.me)?.slow || 0)) : speed * (this.daily?.mods.speed ?? 1);
	}

	// Prediction speed at a point: run modifiers times the map ground («Гиблая топь» pools), as the server simulates enemies.
	moveMulAt(x, y) {
		const ride = this.ride(); // off the ground: pools do not slow it
		return this.speedMul() * (ride ? ride.speed : mapSpeedAt(this.map, x, y));
	}

	// #687: something carries the own hero, p[16][10] = [speed %, until in hundredths, glides, degrees a second].
	ride() {
		if (!this.forgeLevels) return null;
		const q = this.myRow()?.[P.arsenal]?.[10];
		return q && this.teleNow() * 100 < q[1] ? { speed: q[0] / 100, glide: !!q[2], turn: q[3] } : null;
	}

	clearHordeCombat() {
		this.hordeStatuses.clear(); this.hordeFx.length = 0;
		this.hordeStatusTime = -Infinity; this.hordeStatusAt = 0;
		this.hordeResyncTime = -Infinity; this.hordeResyncAt = 0; this.hordeQueuedFx = null;
	}

	onHordeStatus(msg) {
		if (!this.running || this.ruleset !== HORDE_RULESET || !Number.isFinite(msg.time) || !Array.isArray(msg.effects)) return;
		if (msg.time < this.hordeStatusTime) return;
		this.hordeStatusTime = msg.time; this.hordeStatusAt = performance.now() / 1000;
		this.hordeStatuses.clear();
		for (const effect of msg.effects) {
			if (!effect || !this.players.has(effect.pid)) continue;
			this.hordeStatuses.set(effect.pid, {
				poisonUntil: Number.isFinite(effect.poisonUntil) ? effect.poisonUntil : 0,
				chillUntil: Number.isFinite(effect.chillUntil) ? effect.chillUntil : 0,
				slow: Number.isFinite(effect.slow) ? Math.max(0, Math.min(HORDE_COMBAT.slowCap, effect.slow)) : 0,
			});
		}
	}

	onHordeResync(msg) {
		if (!this.running || this.ruleset !== HORDE_RULESET || !this.roundId || msg.roundId !== this.roundId
			|| !Number.isFinite(msg.time) || msg.time <= this.hordeResyncTime) return;
		this.hordeResyncTime = msg.time; this.hordeResyncAt = performance.now() / 1000;
		this.hordeQueuedFx = new Map();
		for (const ev of msg.fxBefore || []) {
			const key = JSON.stringify(ev);
			this.hordeQueuedFx.set(key, (this.hordeQueuedFx.get(key) || 0) + 1);
		}
		const live = (row, fields) => row && Number.isFinite(row.remaining) && row.remaining > 0 && fields.every((key) => Number.isFinite(row[key]));
		const timing = (row) => ({ t: 0, life: row.remaining, serverStart: msg.time });
		this.warns = (msg.warnings || []).filter((row) => live(row, ['x', 'y', 'r']))
			.map((row) => ({ x: row.x, y: row.y, r: row.r, ...timing(row) }));
		this.blines = (msg.lanes || []).filter((row) => live(row, ['x1', 'y1', 'x2', 'y2', 'w']))
			.map((row) => ({ x1: row.x1, y1: row.y1, x2: row.x2, y2: row.y2, w: row.w, ...timing(row) }));
		this.hostile.clear();
		for (const row of msg.shots || []) {
			if (!live(row, ['id', 'x', 'y', 'vx', 'vy'])) continue;
			this.hostile.set(row.id, { x0: row.x, y0: row.y, x: row.x, y: row.y, vx: row.vx, vy: row.vy,
				st: msg.time, end: msg.time + row.remaining, r: row.r, show: true, authoritative: true });
		}
	}

	hordeTime() {
		const snap = this.latest(), now = performance.now() / 1000;
		return Math.max(this.view.tm,
			snap ? snap.tm + Math.max(0, now - snap.at) : -Infinity,
			this.hordeStatusTime + Math.max(0, now - this.hordeStatusAt),
			this.hordeResyncTime + Math.max(0, now - this.hordeResyncAt));
	}

	hordeStatus(pid) {
		if (!this.running || this.ruleset !== HORDE_RULESET) return null;
		const state = this.hordeStatuses.get(pid);
		if (!state || this.latest()?.pMap.get(pid)?.[P.st] === 1) return null;
		const time = this.hordeTime();
		const poisonLeft = Math.max(0, state.poisonUntil - time), chillLeft = Math.max(0, state.chillUntil - time);
		return poisonLeft || chillLeft ? { poisonLeft, chillLeft, slow: chillLeft > 0 ? state.slow : 0 } : null;
	}

	onHordeFx(msg) {
		if (!this.running || this.ruleset !== HORDE_RULESET || !HORDE_FX_KINDS.has(msg.kind)) return;
		if (!Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
		const paired = Number.isFinite(msg.x2) && Number.isFinite(msg.y2);
		if (this.hordeFx.length >= MAX_HORDE_FX) this.hordeFx.shift();
		this.hordeFx.push({
			kind: msg.kind, x: msg.x, y: msg.y, x2: paired ? msg.x2 : msg.x, y2: paired ? msg.y2 : msg.y,
			r: Number.isFinite(msg.r) ? Math.max(0, Math.min(500, msg.r)) : 24,
			life: Number.isFinite(msg.duration) ? Math.max(0.08, Math.min(3, msg.duration)) : 0.4, t: 0,
		});
	}
	// #155: what downed this hero in the Horde. True when the snapshot already showed the down (the report came late).
	onDownReport(msg) {
		if (msg?.pid !== this.me) return false;
		// A resync report follows start, before the first authoritative snapshot. A fresh fall supersedes it.
		if (msg.restored) {
			if (!this.latest() && this.roundId && msg.roundId === this.roundId && !this.downReport) {
				const report = hordeDownText(msg);
				if (report.cause) this.restoredDown = report;
			}
			return false;
		}
		this.restoredDown = null;
		this.downReport = { ...hordeDownText(msg), at: performance.now() };
		return this.latest()?.pMap.get(this.me)?.[P.st] === 1;
	}
	takeDownReport() {
		const r = this.downReport;
		this.downReport = null;
		return r && performance.now() - r.at < 5000 ? r : null;
	}
	inBanner() {
		for (const b of this.banners) if (b.t < b.life && Math.hypot(this.local.x - b.x, this.local.y - b.y) < b.r) return true;
		return false;
	}
	hasVictoryBanner(pid = this.me) { return this.latest()?.trophy?.includes(pid) ?? false; }
	areaMul(pid = this.me) { return (pid === this.me ? 1 + this.passiveVal('area') : 1) * (this.hasVictoryBanner(pid) ? 1.15 : 1); }

	pick(i, drop) {
		if (this.isDirector()) return false;
		const offer = this.offer;
		if (!offer || !offer.choices[i]) return false;
		const c = offer.choices[i];
		if (c.kind === 'swap' && !c.replace?.some(({ id }) => id === drop)) return false;
		if (c.kind === 'relic' && c.swap && !c.swap.some(({ id }) => id === drop)) return false; // #151 wave 2
		if (c.kind === 'passive' && PASSIVES[c.id]) {
			if (typeof c.val === 'number') this.pvals[c.id] = this.passiveVal(c.id) + c.val;
			this.passives[c.id] = c.level || this.passiveLevel(c.id) + 1;
		}
		this.net.send({ t: 'pick', i, drop, offerEpoch: offer.offerEpoch });
		this.offer = null;
		return true;
	}

	// v20 «Изгнать»: the card leaves the pool for the rest of the run; the server answers with a new offer.
	ban(i) {
		if (this.isDirector()) return false;
		const c = this.offer?.choices[i];
		if (!c || !(this.offer.bans > 0) || !canBan(c)) return false;
		this.net.send({ t: 'ban', i, offerEpoch: this.offer.offerEpoch });
		return true;
	}

	reroll() {
		if (this.isDirector()) return false;
		if (!this.offer || !(this.offer.rerolls > 0)) return false;
		this.net.send({ t: 'reroll', offerEpoch: this.offer.offerEpoch });
		return true;
	}

	skip() {
		if (this.isDirector()) return false;
		if (!this.offer) return false;
		this.net.send({ t: 'skip', offerEpoch: this.offer.offerEpoch });
		this.offer = null;
		return true;
	}

	onSnapshot(msg) {
		// Room.snapshot rounds its clock to centiseconds; resync carries the full simulation time.
		const resyncSnapshotTime = Math.round(this.hordeResyncTime * 100) / 100;
		if (this.ruleset === HORDE_RULESET && msg.tm < resyncSnapshotTime) return;
		if (this.resumedRelics && !msg.gap) {
			const { sq, fxCount } = this.resumedRelics;
			this.resumedRelics = null;
			if (msg.relicField) {
				this.restoreRelicField(msg.relicField.rows, msg.tm);
				const skipped = new Set(msg.relicField.pending);
				msg = { ...msg, fx: msg.fx.filter((ev, i) => !skipped.has(i)
					|| (ev[0] === 'use' && (msg.sq !== sq || i >= fxCount))) };
			}
		}
		if (this.hordeQueuedFx && msg.tm >= resyncSnapshotTime) {
			const queued = this.hordeQueuedFx;
			this.hordeQueuedFx = null;
			msg = { ...msg, fx: (msg.fx || []).filter((ev) => {
				const key = JSON.stringify(ev), count = queued.get(key) || 0;
				if (!count) return true;
				queued.set(key, count - 1); return false;
			}) };
		}
		if (msg.gap) {
			// gd is self-contained even when the row channels lost their base.
			this.setGuards(msg.gd);
			this.clearRescue();
			// Delta without its base (net.js asked for a key): only projectile events are usable.
			for (const ev of msg.fx) if (Array.isArray(ev)) this.shotEvent(ev);
			return;
		}
		const now = performance.now() / 1000;
		const tm = +msg.tm || 0;
		const last = this.snaps[this.snaps.length - 1];
		if (this.findField && Number.isInteger(msg.sq)) {
			if (msg.sq < this.findSeq && last && tm < last.tm) return;
			this.findSeq = Math.max(this.findSeq, msg.sq);
		}
		if (last && tm < last.tm - 1) {
			// Server time went backwards: a new run.
			this.snaps.length = 0;
			this.spearRams.clear();
			this.enemyFalls.length = 0;
			this.livingFx.length = 0;
			this.forgeFx.clear();
			this.resetClock();
			this.shots.clear();
			this.hostile.clear();
			this.resumedFan = null;
			this.lobs.clear();
			this.clearTelegraphs();
			this.resetMarks();
		}
		const prevTm = this.snaps.length ? this.snaps[this.snaps.length - 1].tm : null;
		if (prevTm !== null && tm <= prevTm) {
			// Duplicate or stale snapshot: keep projectile events and retirement recovery.
			if (Array.isArray(msg.fx)) for (const ev of msg.fx) if (Array.isArray(ev)) this.shotEvent(ev);
			for (const [kind, id] of msg.consumedAttacks ?? []) this.shotEvent(['cancel', kind, id]);
			return;
		}
		const snap = {
			tm,
			flights: msg.flights ?? EMPTY,
			mob: Array.isArray(msg.mob) ? msg.mob : EMPTY,
			at: now,
			fin: Array.isArray(msg.fin) && msg.fin.length >= 6 ? msg.fin : null,
			// #208 wave 2: the caught in «Капкан» and «Рассветная метка» stacks.
			trap: Array.isArray(msg.trap) ? msg.trap : null,
			dawn: Array.isArray(msg.dawn) ? msg.dawn : null,
			k: msg.k | 0,
			slotFlashes: this.ruleset === 'pve' && Array.isArray(msg.slotFlashes) ? msg.slotFlashes : EMPTY,
			slotSmall: this.ruleset === 'pve' && msg.slotSmall === true,
			slotHunt: this.ruleset === 'pve' && SLOT_HUNTS.some(h => h.id === msg.slotHunt?.id) ? msg.slotHunt : null,
			sealLink: this.ruleset === 'pve' && msg.sealLink?.points?.length === 2 ? msg.sealLink : null,
			route: this.ruleset === 'pve' && Object.hasOwn(SHORT_ROUTES,msg.slotRoute?.id) && Array.isArray(msg.slotRoute.points)
				? msg.slotRoute : this.ruleset==='living' && ROUTES[msg.route?.id] && Array.isArray(msg.route.points) ? msg.route : null,
			op: msg.op && Array.isArray(msg.op.posts) ? msg.op : null,
			cv: msg.cv && Number.isFinite(msg.cv.x) && Number.isFinite(msg.cv.y) ? msg.cv : null,
			trophy: Array.isArray(msg.trophy) ? msg.trophy : EMPTY,
			support: Array.isArray(msg.support) ? msg.support : EMPTY,
			wardGift: new Map(Array.isArray(msg.wardGift) ? msg.wardGift : EMPTY),
			p: Array.isArray(msg.p) ? msg.p : EMPTY,
			pMap: new Map(),
			e: Array.isArray(msg.e) ? msg.e : EMPTY,
			b: Array.isArray(msg.b) ? msg.b : EMPTY,
			g: Array.isArray(msg.g) ? msg.g : EMPTY,
			z: Array.isArray(msg.z) ? msg.z : EMPTY,
			tr: Array.isArray(msg.tr) ? msg.tr : EMPTY,
			it: Array.isArray(msg.it) ? msg.it : EMPTY,
			fx: Array.isArray(msg.fx) ? msg.fx : EMPTY,
			bossItems: msg.bossItems, bossFields: msg.bossFields,
			boss: Array.isArray(msg.boss) ? msg.boss : null,
			swarm: msg.swarm ?? null,
			swarmResult: msg.swarmResult ?? null,
			pk: Array.isArray(msg.pk) && PEAKS[msg.pk[0]] ? msg.pk : null,
			ev: Array.isArray(msg.ev) && this.eventDefs[msg.ev[0]] ? msg.ev : null,
			mk: Array.isArray(msg.mk) ? msg.mk : EMPTY,
			pol: Array.isArray(msg.pol) ? msg.pol : EMPTY, // #231 «Громовые вешки»: [id, pid, x, y, until]
			pla: Array.isArray(msg.pla) ? msg.pla : EMPTY, // their arcs [ownerPid, a, b]: a/b > 0 a rod id, < 0 minus a hero pid
			applied: false,
		};
		if (snap.fx.some(ev => ev?.[0] === 'pathFalls')) {
			snap.fx = snap.fx.flatMap(ev => ev?.[0] === 'pathFalls' ? ev.slice(1) : [ev]);
		}
		// Wave 4: a phase step of the event (the cursed chest opened) gets its own banner.
		const pe = this.snaps.length ? this.snaps[this.snaps.length - 1].ev : null;
		if (snap.ev && pe && pe[0] === snap.ev[0] && pe[2] !== snap.ev[2]) this.onEvent('evphase', this.eventDefs[snap.ev[0]], snap.ev[2]);
		for (const row of snap.p) if (Array.isArray(row)) snap.pMap.set(row[P.pid], row);
		if (last?.knifeRows || snap.fx.some(e => e?.[0] === 'knifeTravel' || e?.[0] === 'knifeRest' || e?.[2] === 'ricochet')) readRicochet(snap, last);
		if (last?.brews || last?.brewBursts || last?.brewTouches || msg.brews || snap.fx.some(ev =>
			ev?.[0] === 'brewPool' || ev?.[6] === 'boiling' || ev?.[2] === 'potion')) readBrews(snap, last, msg.brews);
		for (const [i, ev] of snap.fx.entries()) {
			if (ev?.[0] !== 'pathContact') continue;
			const source = snap.fx[i - 1];
			if (source?.[0] === 'forgefx' && source[1] === ev[1] && source[2] === ev[2]) {
				(snap.pathTimes ??= new Map()).set(source, ev[3] / 1000);
			}
		}
		// Взмах и отрыв волны начинаются внутри интервала снимков.
		// Искры подтверждения остаются в пакете вместе с числами урона.
		if (this.forgeLevels) {
			const timedKnight = ev => ev?.[0] === 'forgefx' && this.players.get(ev[1])?.hero === 'knight' &&
				((ev[2] === 1 && ev.length === 11) || (ev[2] === 3 && ev.length >= 10) ||
				(ev[2] === 2 && Array.isArray(ev[5]) && Number.isFinite(ev[6])));
			if (snap.fx.some(timedKnight)) {
				snap.knightEffects = snap.fx.filter(timedKnight);
				snap.fx = snap.fx.filter(ev => !timedKnight(ev));
			}
		}
		if (this.findField) {
			snap.findLive = msg.findLive ?? null;
			snap.findField = msg.findField;
			snap.findEvents = snap.fx.filter(ev => ['findStake','findTake','findClose','findBusy','findLoop','findLift','findDash'].includes(ev?.[0]));
			for (const hit of snap.findEvents) if (hit[0] === 'findLift') {
				// Координаты до толчка нужны и до наступления даты события.
				const bodies = snap.findBodyHits ??= new Map(), wheels = snap.findRollHits ??= new Map();
				if (!bodies.has(hit[2])) bodies.set(hit[2], []);
				if (!wheels.has(hit[4])) wheels.set(hit[4], []);
				bodies.get(hit[2]).push(hit);
				wheels.get(hit[4]).push(hit);
			}
			snap.findWheelBirth = new Map(snap.findEvents.filter(ev => ev[0] === 'findTake' && ev[2][3] === 'wheel').map(ev => [ev[2][0], ev[1]]));
			snap.fx = snap.fx.filter(ev => !snap.findEvents.includes(ev));
		}
		if (msg.hornContacts?.length) {
			snap.hornContacts = new Map();
			for (const change of msg.hornContacts) for (const id of change.slice(2)) {
				const history = snap.hornContacts.get(id) ?? [];
				history.push(change);
				snap.hornContacts.set(id, history);
			}
		}
		if (msg.landingPushes?.length || snap.knifeRows) {
			const pushes = [...(msg.landingPushes ?? [])];
			for (const ev of snap.fx) {
				if (ev?.[0] === 'pathContact' && ev[2] === 'ricochet' && ev[8]) {
					pushes.push([ev[4][0], ev[3] / 1000, ...ev[8]]);
				}
			}
			for (const jump of pushes.sort((a,b) => a[1] - b[1])) {
				snap.landingPaths ??= new Map();
				const path = snap.landingPaths.get(jump[0]) ?? [];
				path.push(jump);
				snap.landingPaths.set(jump[0], path);
			}
		}
		this.trackSpearRams(snap, prevTm === null ? null : last);
		if (this.ruleset === 'living' && snap.fin && prevTm !== null && !this.frozen && !this.awaitingSnapshot
			&& tm - prevTm <= MAX_LORD_HIT_DELAY && snap.fx.some(ev => ev?.[0] === 'lcontact')) splitLordHits(snap, last);
		// Молот может попасть между снимками, а к концу снимка железо уже стоит в другом месте.
		if (this.forgeLevels && snap.fx.some(datedAnvilHit)) {
			snap.anvilHits = snap.fx.filter(datedAnvilHit);
			snap.fx = snap.fx.filter(ev => !datedAnvilHit(ev));
		}
		if (this.lordHitFrames.size || snap.lordHits) trackLordHealth(this.lordHitFrames, snap);
		this.setGuards(msg.gd);
		snap.rs = rescueRow(msg.rs, snap.pMap);
		const priorFire = prevTm !== null ? last.fireGround : null;
		let emberTimes;
		if (msg.emberTimes) for (let i = 0; i + 2 < msg.emberTimes.length; i += 3) {
			const id = msg.emberTimes[i], born = msg.emberTimes[i + 1], end = msg.emberTimes[i + 2];
			const heat = priorFire?.get(id) ?? { born, end };
			heat.end = end;
			this.zk.set(id, ZK_FIRE);
			(emberTimes ??= new Map()).set(id, heat);
		}
		if (snap.fx.some(ev => ev[0] === 'hit' && Number.isFinite(ev[6]))) {
			snap.bossHits = snap.fx.filter(ev => ev[0] === 'hit' && Number.isFinite(ev[6]));
			snap.bossTouches = snap.bossHits.filter(hit => ['lantern','horns','pipes','face','duo-chain'].includes(hit[7]));
			snap.fx = snap.fx.filter(ev => !(ev[0] === 'hit' && Number.isFinite(ev[6])));
		}
		// Привязываем подтверждённые удары к самому взрыву до того, как очередь чисел их погасит.
		if (snap.bossFields?.some(f => f.id === 'ward')) snap.bossFields = snap.bossFields.map(field => {
			if (field.id !== 'ward') return field;
			const contacts = last?.bossFields?.find(f => f.key === field.key && f.start === field.start)?.contacts
				?? snap.bossHits?.filter(hit => hit[5] === field.pid && hit[6] === field.start && (hit[7] ?? 'ward') === 'ward');
			return contacts?.length ? { ...field, contacts } : field;
		});
		// Ключ чинит и знакомый выстрел: пакет с остановкой мог потеряться. После остановки
		// строка несёт текущее место, поэтому полёт продолжается отсюда.
		for (const [id,x,y,vx,vy,r,until,life,since] of msg.sandShots ?? []) {
			const known = this.hostile.get(id);
			if (known?.sand?.at === since) continue;
			const stopped = until > tm, at = stopped ? since : tm;
			const sand = { x, y, at, until: stopped ? until : tm };
			if (known) Object.assign(known, { sand, end: sand.until + life });
			else this.hostile.set(id, { x0:x, y0:y, vx, vy, r, x, y, show:true, st:at, end:sand.until + life, sand });
		}
		snap.eIdx = indexFlat(snap.e, E_STRIDE);
		// Внутри пакета число урона и падение выходят по одним часам.
		for (const ev of snap.fx) {
			const at = deathEffectTime(ev);
			if (!Number.isFinite(at)) continue;
			(snap.timedDeaths ??= []).push(ev);
			if (ev[0] === 'die') {
				(snap.deathTimes ??= new Map()).set(ev[7], at);
				if (ev[8]) (snap.shatteredDeaths ??= new Set()).add(ev);
			}
		}
		snap.fallBodies = matchEnemyFalls(last, snap);
		let statues;
		for (let i = 0; i < snap.fx.length; i++) {
			const ev = snap.fx[i];
			if (!Array.isArray(ev)) continue;
			if (ev[0] === 'statue') (statues ??= new Set()).add(ev[1]);
			if (ev[0] === 'icesh' && ev[4] === undefined) {
				// Раскол и гибель приходят с одними координатами. Если между ними
				// есть другие удары, сверяем id статуи, чтобы сохранить падение соседа.
				for (let j = i + 1; j < snap.fx.length; j++) {
					const death = snap.fx[j];
					if (death?.[0] !== 'die' || death[1] !== ev[1] || death[2] !== ev[2]) continue;
					if (j === i + 1 || statues?.has(snap.fallBodies?.get(death)?.id)) {
						(snap.shatteredDeaths ??= new Set()).add(death);
						break;
					}
				}
			}
			if (ev[0] === 'buildring' && ev[5] === BLAST_RING && this.forgeLevels && snap.p.length > 4) snap.firecrackerVolley = true;
			this.shotEvent(ev);
			// Круг и касание могут начаться между снимками. Рисуем по часам поля.
			if (ev[0] === 'salt') {
				const born = ev[5] ?? tm;
				this.salts.push({ x: ev[1], y: ev[2], r: ev[3], born, end: born + ev[4] });
			} else if (ev[0] === 'saltTouch') {
				this.saltSparks.push({ x: ev[1], y: ev[2], born: ev[3], end: Math.min(ev[4], ev[3] + 0.24) });
			}
			// The first segment can finish before the snapshot itself. Queue on
			// receipt, then interpolate on the same display clock as the enemies.
			if (ev[0] === 'living' && this.ruleset === 'living' && Number.isFinite(ev[10])) {
				const start = ev[10] / 1000;
				if (ev[2] === 'recall') {
					for (const item of this.livingFx) {
						if (item.ev[1] === ev[1] && item.ev[2] === 'orbit' && item.start < start) item.until = start;
					}
				} else this.livingFx.push({ ev, start });
			}
			if (ev[0] === 'dawn') this.dawnSeen = true;
		}
		// Restore still active flasks without replaying impacts or sounds.
		if (msg.zLooks) {
			for (let i = 0; i + 1 < msg.zLooks.length; i += 2) this.zk.set(msg.zLooks[i], msg.zLooks[i + 1]);
		}
		// Старые записи и другие огненные зоны используют границы снимков.
		for (let i = 0; i + 4 <= snap.z.length; i += 4) {
			const id = snap.z[i];
			const heat = emberTimes?.get(id) ?? priorFire?.get(id);
			if (!heat && this.zk.get(id) !== ZK_FIRE) continue;
			if (heat && prevTm !== null && heat.born > prevTm && heat.born < tm) snap.earlyFire = true;
			(snap.fireGround ??= new Map()).set(id, heat ?? { born: tm, end: Infinity });
		}
		if (priorFire) for (const [id, heat] of priorFire) {
			if (!snap.fireGround?.has(id)) heat.end = Math.min(heat.end, tm);
		}
		// Keys replay the run-scoped fusion retirement ledger after a missed cancel delta.
		for (const [kind, id] of msg.consumedAttacks ?? []) this.shotEvent(['cancel', kind, id]);
		this.syn = msg.syn | 0;
		snap.bIdx = indexFlat(snap.b, 5);
		snap.gIdx = indexFlat(snap.g, 4);
		snap.gemReveal = gemRevealTimes(prevTm === null ? null : last, snap);
		if (!this.coolSeen) {
			for (let i = 3; i < snap.g.length; i += 4) if (snap.g[i] >= 4) {
				this.coolSeen = true;
				this.onEvent('gemcool');
				break;
			}
		}
		if (this.forgeLevels && prevTm !== null) prepareStormBreak(last, snap, msg.stormDrops, this.players);
		if (this.forgeLevels) {
			prepareGroundPicks(snap, prevTm === null ? null : last);
			if (snap.gemPicks) {
				this.hasGroundPicks = true;
				snap.fx = snap.fx.filter(ev => ev?.[0] !== 'footgem');
			}
		}

		if (prevTm === null && snap.fin) this.resumeLordPose(snap);
		if (this.ruleset === 'pve') {
			const previous = prevTm === null ? null : last;
			if (previous?.slotHunt || previous?.huntChest || previous?.huntGift || snap.fx.some(ev => ev?.[0] === 'slotEnd')) trackHuntChest(snap, previous);
			if (snap.slotHunt) snap.slotHunt = {...snap.slotHunt, at: previous?.slotHunt?.id === snap.slotHunt.id
				? previous.slotHunt.at : snap.slotHunt.end - SLOT_HUNTS.find(h => h.id === snap.slotHunt.id).dur};
			if (snap.route || snap.slotFlashes.length || previous?.routeArt) prepareRouteArt(snap, previous);
		}
		if (snap.timedDeaths) snap.fx = snap.fx.filter(ev => !Number.isFinite(deathEffectTime(ev)));
		this.snaps.push(snap);
		this.trackMarks(snap);
		this.syncSpectate(snap);
		if (this.snaps.length > MAX_SNAPS) {
			// Frames stopped (a hidden tab): a snapshot leaves unplayed, but its warnings may still be under way.
			const old = this.snaps.shift();
			if (!old.applied) {
				this.fxTm = old.tm;
				for (const ev of old.fx) if (Array.isArray(ev)) {
					this.telegraphEvent(ev);
					this.lordPoseEvent(ev, old);
				}
				this.fxTm = null;
			}
		}
		// Warnings over by the render clock are never shown: without frames they would pile up.
		if (this.teleWait.length) {
			const over = this.teleNow();
			// Before trackClock the first snapshot is ahead of the first frame. Even the last
			// few milliseconds of a resumed fan can still be visible on that frame.
			compact(this.teleWait, ([list, item]) => (list === this.spokes && this.clockRef === null) || item.born + item.life > over);
		}

		const reanchor = this.awaitingSnapshot || this.frozen;
		this.awaitingSnapshot = false;
		this.trackClock(now - tm, prevTm === null ? null : tm - prevTm);

		const mine = snap.pMap.get(this.me);
		const mobility = snap.mob.find(r => r[0] === this.me);
		const staleDash = mobility && mobility[1] < (this.moveEpoch ?? 0);
		if (mobility && !staleDash) {
			this.dashReadyAt = mobility[2];
			const cooldown = mobility[4] ?? this.dashCooldown(); // #231: «Огненный рывок» shortens the cooldown
			const end = cooldown === 0 ? tm + (mobility[3] ?? 0) : (mobility[6] ?? (mobility[2] - cooldown)) + DASH.duration;
			const completed = mobility[1] > this.dashConfirmedEpoch && (mobility[3] === 0 || mobility[3] === undefined && tm >= end);
			if (mine && (completed || mobility[1] > (this.moveEpoch ?? 0) || this.dashTravel && mobility[1] === this.moveEpoch)) {
				this.moveEpoch = mobility[1];
				this.cancelDash();
				this.local.x = mine[P.x]; this.local.y = mine[P.y];
				this.dashSyncAt = end;
				const left = Math.min(DASH.duration, Math.max(0, mobility[3] ?? this.dashSyncAt - tm));
				this.dashTravel = left > 1e-8 ? { x: mine[P.fx] ?? this.local.fx, y: mine[P.fy] ?? this.local.fy, left } : null;
				if (!this.dashTravel) { this.dashConfirmedEpoch = mobility[1]; this.discardPrediction(mine); }
			}
		}
		if (mine && !staleDash && (mine[P.st] === 1 || snap.tm >= this.dashSyncAt)) {
			if (mine[P.st] === 1) { this.dashTravel = null; this.cancelDash(); }
			const sx = +mine[P.x], sy = +mine[P.y];
			const ack = Array.isArray(msg.pa) ? msg.pa.find((row) => row[0] === this.me) : null;
			const authored = ack && this.pendingPositions.get(ack[1]);
			const epoch = this.moveEpoch ?? 0;
			const matching = authored && (ack[2] ?? 0) === epoch && authored.epoch === epoch;
			if (matching && ack[1] > this.ackSeq && Number.isFinite(authored.at)) {
				this.ackSeq = ack[1];
				this.ackAt = authored.at;
				this.ackDelay = Math.min(MAX_UNACKED_AGE - MAX_PREDICTION_AGE, Math.max(this.ackDelay, now - authored.at));
			}
			// Snapshots describe an earlier authored position. Comparing them with the current
			// predicted hero made a healthy, delayed connection repeatedly pull the hero backwards.
			if (reanchor || snap.flights.some(f => f[0] === this.me && f[2] === null)) {
				this.discardPrediction(mine);
			} else if (mine[P.st] === 1) {
				this.local.x = sx; this.local.y = sy; this.pendingPositions.clear();
			} else if (matching && Math.hypot(sx - authored.x, sy - authored.y) > RECONCILE_DIST) {
				this.local.x += sx - authored.x; this.local.y += sy - authored.y;
				this.pendingPositions.clear();
			} else if (!Array.isArray(msg.pa) && Math.hypot(sx - this.local.x, sy - this.local.y) > RECONCILE_DIST) {
				this.local.x = sx; this.local.y = sy;
			}
			if (ack) for (const seq of this.pendingPositions.keys()) if (seq <= ack[1]) this.pendingPositions.delete(seq);
		}
	}

	trackClock(off, gap) {
		pushWindow(this.offs, off);
		if (gap !== null) pushWindow(this.gaps, gap);
		const gapRef = this.gaps.length ? percentile(this.gaps, CLOCK_PCT) : 0.1;
		this.clockRef = percentile(this.offs, CLOCK_PCT) + gapRef + CLOCK_MARGIN;
	}

	latest() { return this.snaps[this.snaps.length - 1] || null; }

	// #22 team marks. Rows: [pid, kind, x, y, until, ready]; the server keeps a row while the mark or its cooldown lasts.
	resetMarks() {
		this.markSeen = new Set();
		this.markNews = [];
		this.markPrimed = false;
		this.markSentTm = null;
		this.markReply = null; // #144: the latest teammate mark one can answer, {id, pid, def, until}
		this.markRepliedId = null;
	}

	// #135: in the Horde heroes mark too (two or more of them); the director neither marks nor sees marks.
	canMark() {
		if (!this.running || this.isDirector()) return false;
		if (this.ruleset !== HORDE_RULESET) return !this.solo();
		const s = this.latest();
		return (s ? s.p.length : this.count) >= 2;
	}

	// Marks alive at render time `tm` (server clock), for the arena, edge arrows and the radar.
	liveMarks(tm = this.view.tm) {
		const s = this.view.b || this.latest();
		const out = [];
		if (this.isDirector()) return out;
		for (const row of s?.mk ?? EMPTY) {
			if (!Array.isArray(row) || row.length < 6) continue;
			const def = MARKS.list[row[1]];
			const until = +row[4];
			if (!def || !Number.isFinite(until) || until <= tm || !Number.isFinite(+row[2]) || !Number.isFinite(+row[3])) continue;
			out.push({ pid: row[0], kind: row[1], def, x: +row[2], y: +row[3], until, left: until - tm });
		}
		return out;
	}

	// Seconds until the own next command; a sent request locks the buttons until the server answers (≤ 1 s).
	markCooldown() {
		const s = this.latest();
		if (!s) return 0;
		const own = s.mk.find((row) => Array.isArray(row) && row[0] === this.me);
		const left = own ? Math.max(0, +own[5] - s.tm) || 0 : 0;
		if (this.markSentTm !== null) {
			if ((own && +own[4] > this.markSentTm) || s.tm >= this.markSentTm + 1) this.markSentTm = null;
			else return Math.max(left, MARKS.cooldown);
		}
		return left;
	}

	markSent() {
		this.markSentTm = this.latest()?.tm ?? 0;
	}

	// New teammate marks since the last call (announced to screen readers); the first snapshot of a run only primes.
	trackMarks(snap) {
		for (const row of snap.mk) {
			if (!Array.isArray(row) || !MARKS.list[row[1]]) continue;
			const id = row[0] + ':' + row[4];
			if (this.markSeen.has(id)) continue;
			this.markSeen.add(id);
			if (this.markPrimed && row[0] !== this.me && +row[4] > snap.tm) {
				this.markNews.push({ pid: row[0], def: MARKS.list[row[1]] });
				this.markReply = { id, pid: row[0], def: MARKS.list[row[1]], until: +row[4] };
			}
		}
		this.markPrimed = true;
		if (this.markSeen.size > 64) this.markSeen = new Set(snap.mk.filter(Array.isArray).map((row) => row[0] + ':' + row[4]));
	}

	// #144 wave 2b: the teammate mark to answer now — the latest one, while it lives and until answered; never for the
	// director, the dead or the own marks.
	replyTarget() {
		const r = this.markReply, s = this.latest();
		if (!r || !s || r.id === this.markRepliedId || s.tm >= r.until || !this.canMark() || !this.isAlive()) return null;
		return r;
	}

	markReplied(id) {
		this.markRepliedId = id;
	}

	takeMarkNews() {
		const out = this.markNews;
		this.markNews = [];
		return this.isDirector() ? [] : out;
	}

	// Active peak at the render clock: {def, left} or null.
	peak() {
		const s = this.view.b || this.latest();
		return s && s.pk ? { def: PEAKS[s.pk[0]], left: +s.pk[1] || 0, dur: +s.pk[2] || PEAKS[s.pk[0]].dur || 1 } : null;
	}

	get eventDefs() { return this.ruleset === 'living' ? LIVING_EVENTS : EVENTS; }

	// Active Wave 4 event at the render clock: {def, left, phase, x, y, r, a, b} or null (snapshot `ev`).
	event() {
		const s = this.view.b || this.latest();
		const v = s && s.ev;
		return v ? { def: this.eventDefs[v[0]], left: +v[1] || 0, phase: v[2] | 0, x: +v[3], y: +v[4], r: +v[5] || 0, a: +v[6] || 0, b: +v[7] || 0 } : null;
	}

	// v21 finale at this moment: {phase, left, cx, cy, r, r1} or null. The ring is run forward from the newest snapshot
	// (the prelude shrinks it between snapshots), so the own hero's prediction and the drawn wall agree with the server.
	finale() {
		const s = this.latest();
		const f = s && s.fin;
		if (!f) return null;
		const age = this.frozen || this.hold > 0 ? 0 : Math.max(0, Math.min(1, performance.now() / 1000 - s.at));
		// #42: duel phase 1..3 and the window after the Lord's hit (seconds left), when the server sends them.
		return { phase: f[0] | 0, left: Math.max(0, (+f[1] || 0) - age), cx: +f[2], cy: +f[3], r: Math.max(+f[5], +f[4] - FINALE.ring.shrink * age), r1: +f[5],
			duel: f[6] | 0, open: Math.max(0, (+f[7] || 0) - age), openR: +f[8] || 0 };
	}

	// #42: one clock for both shields. A key after a gap carries the current
	// pose, never an instruction to replay the appearance or the sound.
	setGuards(row) {
		if (!Array.isArray(row) || row.length !== 8 || !row.every(Number.isFinite)) {
			this.guard = null;
			return;
		}
		const [id, ep, ax, ay, bx, by, r, left] = row;
		const tick = 36 - left;
		const prev = this.guard;
		const floor = prev?.id === id && prev.ep === ep ? prev.tick : 0;
		this.guard = { id, ep, ax, ay, bx, by, r, tick: Math.max(tick, floor), base: tick, at: performance.now() };
	}

	// Never infer a rescue from the shorter damage bonus or from ordinary revive progress.
	rescueState(now = performance.now() / 1000) {
		const s = this.latest(), rs = s?.rs;
		if (!rs) return null;
		const [kind, , left, start, pid, count] = rs;
		const age = Math.max(0, now - s.at);
		if (kind === 3) return this.rescueSuccess?.until > now ? this.rescueSuccess : null;
		if (age > 0.35) return null; // stalled delivery
		const ticks = age * TICK_HZ, hold = Math.round(FINALE.open.rescue * TICK_HZ);
		if (kind === 1) return left - ticks > hold ? { kind, pids: rs.slice(3) } : null;
		if (left <= ticks) return null;
		return { kind, start, pid, progress: Math.min(0.99, (count + ticks) / hold) };
	}

	clearRescue() {
		this.rescueSuccess = null;
		for (const snap of this.snaps) {
			snap.rs = null;
			if (!snap.applied) snap.fx = snap.fx.filter(e => !rescueEvent(e));
		}
	}

	rescueEffect(ev, s) {
		if (performance.now() / 1000 - s.at > 0.35) return;
		const success = ev[0] === 'up', start = success ? ev[3] : ev[2], pid = ev[1];
		if (success) {
			if (this.latest()?.rs?.[0] !== 3 || start === this.lastSave) return;
			this.lastSave = start;
			this.rescueSuccess = { kind: 3, pid, until: performance.now() / 1000 + 0.16 };
		} else {
			const state = this.rescueState();
			if (state?.kind !== 2 || state.start !== start || state.pid !== pid || start === this.lastHold) return;
			this.lastHold = start;
		}
		this.effect(ev);
	}

	myRow() {
		const s = this.latest();
		return s ? s.pMap.get(this.me) || null : null;
	}

	isAlive() {
		if (this.isDirector()) return false;
		const r = this.myRow();
		return !r || r[P.st] !== 1;
	}

	// #731: whoever lies, directs or has no hero yet cannot lift anybody.
	canLift() {
		return !this.isDirector() && this.myRow()?.[P.st] === 0;
	}

	// Living allies by pid; a lost target passes to the next living one, getting up returns the camera home.
	// #182: a lift takes the camera to the body. #226: if it breaks off, the camera glides back to the ally watched
	// before it, when that ally is still there (otherwise it stays on the body); getting up forgets that ally.
	syncSpectate(snap) {
		const targets = [];
		for (const [pid, row] of snap.pMap) if (pid !== this.me && row[P.st] !== 1) targets.push(pid);
		targets.sort((a, b) => a - b);
		this.spectateTargets = targets;
		const mine = snap.pMap.get(this.me);
		const down = !!mine && mine[P.st] === 1 && !this.isDirector();
		// #182: progress grows only while an ally stands close (it decays otherwise); an equal value keeps the state,
		// since the server rounds it and snapshots can come faster than it changes.
		const rev = down ? mine[P.rev] || 0 : 0, lifting = this.beingRevived;
		this.beingRevived = down && (rev > this.revivePrev || (this.beingRevived && rev === this.revivePrev && rev > 0));
		this.revivePrev = rev;
		if (!down || snap.bossItems?.[this.me]?.spirit) { this.spectate = null; this.spectateBack = null; }
		else if (this.beingRevived) {
			if (!lifting) this.spectateBack = this.spectate;
			if (this.spectate !== null) this.cameraGlide++;
			this.spectate = null;
		} else if (lifting) {
			const back = this.spectateBack;
			this.spectateBack = null;
			if (back !== null && targets.includes(back)) { this.spectate = back; this.cameraGlide++; }
		} else if (this.spectate !== null && !targets.includes(this.spectate)) {
			const lost = this.spectate;
			this.spectate = targets.find(pid => pid > lost) ?? targets[0] ?? null;
		}
	}

	canSpectate() {
		return this.running && !this.isDirector() && !this.beingRevived && !this.latest()?.bossItems?.[this.me]?.spirit && this.myRow()?.[P.st] === 1 && this.spectateTargets.length > 0;
	}

	// Cycles the watched ally; the first step from the own body picks the first (or last) living ally.
	spectateStep(dir) {
		if (!this.canSpectate()) return false;
		const t = this.spectateTargets, i = t.indexOf(this.spectate);
		this.spectate = i < 0 ? (dir < 0 ? t[t.length - 1] : t[0]) : t[(i + (dir < 0 ? -1 : 1) + t.length) % t.length];
		return true;
	}

	// #129: a downed hero brings the camera back to the own body; Q/E keep cycling only living allies.
	returnToBody() {
		if (!this.canSpectate() || this.spectate === null) return false;
		this.spectate = null;
		return true;
	}

	// The point the camera follows: the watched ally, otherwise the own hero.
	cameraAnchor(out) {
		if (this.spectate !== null && this.running && this.playerPos(this.spectate, out)) return out;
		return this.latest()?.bossItems?.[this.me]?.spirit ?? this.local;
	}

	// #151: the active item and its cooldown left (s), from the message `rel` and the snapshot clock.
	activeRelic() {
		return this.relics.find((id) => RELICS[id]?.type === 'active') ?? null;
	}

	relicRemaining(id) {
		// При возврате пояс приходит до первого снимка. Время в rel округлено до миллисекунд.
		const ready = Math.round((this.relicReady[id] ?? 0) * 1000) / 1000;
		return Math.max(0, ready - Math.max(this.relicTime, this.latest()?.tm ?? 0));
	}

	useRelic() {
		const id = this.activeRelic();
		if (!id || !this.running || this.frozen || this.offer || !this.isAlive() || this.relicRemaining(id) > 0) return false;
		this.net.send({ t: 'use' });
		return true;
	}

	dashRemaining() {
		return Math.max(0, (this.dashReadyAt ?? 0) - (this.latest()?.tm ?? 0));
	}

	canBorrowDash() {
		const snap = this.latest(), kit = snap?.bossItems?.[this.me];
		if (!kit?.ids.includes('debt') || kit.ready.debt > snap.tm) return false;
		const row = this.myRow();
		return !!row && row[P.hp] >= 10 && row[P.hp] > row[P.maxHp] * .06;
	}

	requestDash(input) {
		if (this.myTrap() || this.smithy?.flight) return false; // #208: no dash out of «Капкан»
		// #398: an open offer does not block the dash — in solo it pauses the run (frozen), in a group the run goes on.
		if (!this.running || !this.mobilityRun || this.frozen || !this.isAlive() || this.dashWaiting || this.dashTravel || (this.dashRemaining() > 0 && !this.canBorrowDash())) return false;
		const v = input.vector(this.ruleset === 'living'), len = Math.hypot(v.x, v.y);
		const x = len ? v.x / len : this.local.fx, y = len ? v.y / len : this.local.fy;
		this.dashWaiting = performance.now() + 1500;
		this.pendingDash = ++this.dashRequest;
		const held = input.dashSource != null && this.forgeLevels;
		if (held) this.heldDash = { run: this.mobilityRun, request: this.pendingDash };
		this.net.send({ t: 'dash', ...(held ? { checkHold: true } : {}), x, y, run: this.mobilityRun, request: this.pendingDash, expiresAt: Date.now() + this.serverOffset + 1500 });
		return true;
	}

	confirmDashHold(msg) {
		const held = this.heldDash;
		if (this.running && held && held.run === msg.run && held.request === msg.request) {
			this.net.send({t:'dash-hold', ...held});
		}
	}

	releaseDash() {
		if (this.heldDash) this.net.send({ t: 'dash-release', ...this.heldDash });
		this.heldDash = null;
	}

	cancelDash() {
		if (this.pendingDash) this.net.cancelDash?.(this.mobilityRun, this.pendingDash);
		this.pendingDash = 0;
		this.dashWaiting = 0;
	}

	acceptDash(msg) {
		if (!this.running || !this.pendingDash || msg.run !== this.mobilityRun || msg.request !== this.pendingDash) return;
		if (performance.now() > this.dashWaiting) { this.cancelDash(); return; }
		this.cancelDash();
		if (!Number.isInteger(msg.epoch) || msg.epoch < (this.moveEpoch ?? 0)) return;
		this.moveEpoch = msg.epoch;
		if (!msg.ok) return;
		if (![msg.x, msg.y, msg.dx, msg.dy, msg.readyAt].every(Number.isFinite)) return;
		const elapsed = Number.isFinite(msg.serverNow) ? Math.max(0, Math.min(DASH.duration, (Date.now() + this.serverOffset - msg.serverNow) / 1000)) : 0;
		const fin = this.finale();
		const ring = fin ? { cx: fin.cx, cy: fin.cy, r: Math.max(0, fin.r - PLAYER_RADIUS) } : null;
		// Ответ о бесплатном развороте может опередить снимок с кольцом.
		const duration = msg.cooldown === 0 ? freeRingDashTime(msg.x, msg.y, msg.dx, msg.dy, ring, PLAYER_RADIUS) ?? 0 : DASH.duration;
		const travel = clipDash(msg.x, msg.y, msg.dx, msg.dy, Math.min(elapsed, duration), ring, dashBounds(this.arena, PLAYER_RADIUS));
		const start = msg.borrowedAt ?? (msg.readyAt - (Number.isFinite(msg.cooldown) ? msg.cooldown : this.dashCooldown()));
		if (msg.cooldown !== 0 && msg.technique !== false && this.ruleset !== 'living' && this.players.get(this.me)?.hero === 'spearmaiden') {
			this.spearRamEpochs.set(this.me, msg.epoch);
			this.spearRams.set(this.me, { epoch: msg.epoch, start,
				x: msg.x, y: msg.y, ux: msg.dx, uy: msg.dy });
		}
		this.local.x = travel.x; this.local.y = travel.y;
		this.local.fx = msg.dx; this.local.fy = msg.dy;
		this.dashTravel = elapsed < duration ? { x: msg.dx, y: msg.dy, left: duration - elapsed } : null;
		this.dashReadyAt = msg.readyAt;
		this.dashSyncAt = start + duration;
		this.clampLocal();
	}

	// Время удара хранится в mob: возврат за попадание одинаково меняет readyAt
	// и cooldown. Координаты берём из удара, даже если герой уже у стены.
	trackSpearRams(snap, previous) {
		if (this.ruleset === 'living' || !snap.fx.length) return;
		for (const [pid, epoch, readyAt, left, cooldown, , borrowedAt] of snap.mob) {
			if (borrowedAt != null || !epoch || cooldown === 0 || this.players.get(pid)?.hero !== 'spearmaiden') continue;
			if (previous?.mob.some(m => m[0] === pid && m[1] === epoch)) continue;
			const start = readyAt - cooldown;
			if (!Number.isFinite(start)) continue;
			const row = snap.pMap.get(pid);
			let index = snap.fx.findIndex(ev => ev?.[0] === 'buildbeam' && ev[5] === pid);
			if (index < 0 && row && left > 0 && left <= DASH.duration) {
				index = legacyRamBeam(snap.fx, row, left);
			}
			if (index < 0) continue;
			// Снимаем ровно один луч. В том же снимке может быть и луч Призмы.
			const beam = snap.fx[index];
			snap.fx = snap.fx.slice(0, index).concat(snap.fx.slice(index + 1));
			snap.ramStart = Math.max(snap.ramStart ?? -Infinity, start);
			if (epoch <= (this.spearRamEpochs.get(pid) ?? 0)) continue;
			const [, x, y, endX, endY] = beam, dx = endX - x, dy = endY - y;
			const length = Math.hypot(dx, dy);
			this.spearRamEpochs.set(pid, epoch);
			this.spearRams.set(pid, { epoch, start, x, y, ux: dx / length, uy: dy / length });
		}
	}

	clampLocal() {
		const a = this.arena;
		if (!a) return;
		this.local.x = Math.max(a.minX + PLAYER_RADIUS, Math.min(a.maxX - PLAYER_RADIUS, this.local.x));
		this.local.y = Math.max(a.minY + PLAYER_RADIUS, Math.min(a.maxY - PLAYER_RADIUS, this.local.y));
	}

	update(dt, input) {
		this.liveAim = null;
		const now = performance.now() / 1000;
		if (this.dashWaiting && now * 1000 >= this.dashWaiting) this.cancelDash();
		// Freeze frame on the Lord's last hit: the field stands still, then the dawn burn starts.
		if (this.hold > 0) {
			this.hold -= dt;
			if (this.hold > 0) return;
			if (this.dawnPending !== null) this.startDawn(this.dawnPending);
			this.dawnPending = null;
		}
		this.updateView(now);
		this.teleTm = this.teleClock();
		const g = this.guard;
		if (g) {
			// Interpolate poses, but only the server can end danger or clear the pair.
			const limit = g.base < 36 ? 35 : 44;
			const elapsed = Math.floor((performance.now() - g.at) * TICK_HZ / 1000);
			g.tick = Math.max(g.tick, Math.min(limit, g.base + elapsed));
		}
		this.applyEffects();
		this.advanceShots();
		this.advanceHostile();
		if (this.isDirector()) {
			// Spatial effects and sound use a view anchor, without creating a hero or sending its position.
			this.local.x = this.directorCamera.x; this.local.y = this.directorCamera.y;
		}

		// Frozen by the server, or about to be (own offer open in solo): stand still.
		const stale = now - (this.latest()?.at ?? this.predictionAt) > MAX_PREDICTION_AGE;
		const unacknowledged = now - this.ackAt > this.ackDelay + MAX_PREDICTION_AGE;
		const still = this.smithy?.flight || this.frozen || this.awaitingSnapshot || stale || (this.offer && this.solo());
		if (this.running && !still && !this.isDirector()) {
			const row = this.myRow();
			const alive = !row || row[P.st] !== 1;
			const caught = alive && this.myTrap();
			const living = this.ruleset === 'living';
			if (living && alive && !unacknowledged) this.liveAim = input.aim();
			let v = alive && input.vector(living);
			const ride = alive && this.ride();
			if (ride?.glide) {
				// Released keys end the ride after a moment. Until then it rolls on.
				this.rideIdle = v.x || v.y ? 0 : (this.rideIdle || 0) + dt;
				v = this.rideIdle > .25 ? v : rideHeading({ x: this.local.fx || 1, y: this.local.fy || 0 }, v, ride.turn, dt);
			} else this.rideIdle = 0;
			if (caught) {
				// «Капкан»: the hero stands where the teeth shut; the left/right of the keys or the stick tugs at the chain.
				this.local.x = caught.x;
				this.local.y = caught.y;
				this.dashTravel = null;
				if (Math.abs(v.x) > 0.55) this.tug(Math.sign(v.x));
			} else if (alive) {
				if (this.dashTravel) {
					const d = this.dashTravel, t = Math.min(dt, d.left);
					const fin = this.finale();
					const ring = fin ? { cx: fin.cx, cy: fin.cy, r: Math.max(0, fin.r - PLAYER_RADIUS) } : null;
					const travel = clipDash(this.local.x, this.local.y, d.x, d.y, t, ring, dashBounds(this.arena, PLAYER_RADIUS));
					this.local.x = travel.x; this.local.y = travel.y;
					d.left -= t;
					if (d.left < 1e-8) this.dashTravel = null;
				} else if (!unacknowledged && !this.dashWaiting && this.dashConfirmedEpoch === this.moveEpoch && (v.x || v.y)) {
					const heroes = living ? LIVING_STATS : HEROES;
					const hero = heroes[this.meta(this.me).hero] || heroes.knight;
					const sp = hero.speed * this.moveMulAt(this.local.x, this.local.y);
					this.local.x += v.x * sp * dt;
					this.local.y += v.y * sp * dt;
					const len = Math.hypot(v.x, v.y);
					this.local.fx = v.x / len;
					this.local.fy = v.y / len;
				}
				// The finale wall: the same projection the server applies (a standing hero is pushed by the closing ring too).
				const fin = this.finale();
				if (fin) [this.local.x, this.local.y] = clampToRing(this.local.x, this.local.y, fin.cx, fin.cy, fin.r - PLAYER_RADIUS);
				this.local.x = Math.max(-100000, Math.min(100000, this.local.x));
				this.local.y = Math.max(-100000, Math.min(100000, this.local.y));
				this.clampLocal();
			} else if (row) {
				const spirit = this.latest()?.bossItems?.[this.me]?.spirit;
				if (spirit && (this.posTimer -= dt) <= 0) {
					const { x, y } = input.vector();
					this.net.send({ t:'spirit', run:this.mobilityRun, start:spirit.start, x, y });
					this.posTimer = 1 / POS_HZ;
				}
				this.local.x = +row[P.x];
				this.local.y = +row[P.y];
			}
			// A caught living hero can still change aim or stop firing from the locked position.
			if (alive && (!caught || living)) {
				this.posTimer -= dt;
				// Send turns and releases on this frame. Restart the regular interval after an early packet.
				if (living && (this.liveAim?.x !== this.sentAim?.x || this.liveAim?.y !== this.sentAim?.y)) {
					this.posTimer = Math.min(0, this.posTimer);
				}
				const inDash = this.dashWaiting || this.dashTravel || this.dashConfirmedEpoch !== this.moveEpoch;
				if (this.posTimer <= 0 && this.me !== null && (living || !inDash)) {
					if (living) this.sentAim = this.liveAim;
					this.posTimer += 1 / POS_HZ;
					if (this.posTimer < 0) this.posTimer = 0;
					if (inDash) {
						// No movement prediction until the server confirms the end of the dash.
						this.net.send({ t:'pos', epoch:this.moveEpoch ?? 0, dashRequest:this.pendingDash,
							ax:Math.sign(this.liveAim?.x ?? 0), ay:Math.sign(this.liveAim?.y ?? 0) });
					} else {
						const seq = ++this.posSeq;
						this.pendingPositions.set(seq, { x: this.local.x, y: this.local.y, epoch: this.moveEpoch ?? 0, at: now });
						if (this.pendingPositions.size > MAX_PENDING_POSITIONS) this.pendingPositions.delete(this.pendingPositions.keys().next().value);
						const pos = {
							t: 'pos', seq, epoch: this.moveEpoch ?? 0,
							x: Math.round(this.local.x * 10) / 10,
							y: Math.round(this.local.y * 10) / 10,
							fx: Math.round(this.local.fx * 1000) / 1000,
							fy: Math.round(this.local.fy * 1000) / 1000,
						};
						if (living) {
							pos.ax = Math.sign(this.liveAim?.x ?? 0);
							pos.ay = Math.sign(this.liveAim?.y ?? 0);
						}
						this.net.send(pos);
					}
				}
			}
		}

		this.updateEffects(dt);
	}

	updateView(now) {
		const v = this.view;
		const n = this.snaps.length;
		if (!n || this.clockRef === null) {
			v.a = v.b = null;
			return;
		}
		if (this.frozen || this.awaitingSnapshot) {
			if (!v.b) {
				v.a = v.b = this.snaps[n - 1];
				v.tm = this.renderTm = v.b.tm; v.t = v.et = 1;
			}
			this.lastNow = now;
			return;
		}
		// Slew the render clock towards its target so a changed delay never makes the world jump.
		const target = now - this.clockRef;
		const dt = now - this.lastNow;
		this.lastNow = now;
		if (this.renderTm === null || dt < 0 || dt > 0.25 || Math.abs(target - this.renderTm) > CLOCK_SNAP) {
			this.renderTm = target;
		} else {
			const err = target - this.renderTm;
			this.renderTm += dt * (1 + Math.max(-CLOCK_SLEW, Math.min(CLOCK_SLEW, err * CLOCK_GAIN)));
		}
		const rt = this.renderTm;
		const last = this.snaps[n - 1];
		let a = this.snaps[0], b = a, et = 1;
		if (rt >= last.tm) {
			// Newest snapshot is late: keep things moving along their last velocity for a short while.
			if (n >= 2) {
				a = this.snaps[n - 2];
				b = last;
				et = (Math.min(rt, last.tm + MAX_EXTRAPOLATE) - a.tm) / (b.tm - a.tm);
			} else {
				a = b = last;
			}
		} else if (rt > a.tm) {
			for (let i = 1; i < n; i++) {
				if (this.snaps[i].tm >= rt) {
					a = this.snaps[i - 1];
					b = this.snaps[i];
					break;
				}
			}
			et = (rt - a.tm) / (b.tm - a.tm);
		}
		v.a = a;
		v.b = b;
		v.et = et;
		v.t = Math.min(1, Math.max(0, et));
		// Displayed time keeps flowing smoothly, but never runs far ahead of the newest snapshot.
		v.tm = Math.max(0, Math.min(rt, last.tm + 0.3));
	}

	// Interpolated position of another player; returns null if unknown.
	playerPos(pid, out) {
		const { a, b, et: t } = this.view;
		if (pid === this.me && this.isDirector()) return null;
		if (pid === this.me && this.running) {
			out.x = this.local.x;
			out.y = this.local.y;
			return out;
		}
		if (!b) return null;
		const rb = b.pMap.get(pid);
		if (!rb) return null;
		const ra = a.pMap.get(pid) || rb;
		out.x = ra[P.x] + (rb[P.x] - ra[P.x]) * t;
		out.y = ra[P.y] + (rb[P.y] - ra[P.y]) * t;
		return out;
	}

	enemyShot(ev) {
		const st = +ev[7] || 0;
		this.hostile.set(ev[1], { x0: +ev[2], y0: +ev[3], vx: +ev[4], vy: +ev[5], st, end: st + (+ev[6] || 1), x: +ev[2], y: +ev[3], show: false });
	}

	// Shot events are taken in as soon as a snapshot arrives: a projectile may start and end between two snapshots.
	shotEvent(ev) {
		if (ev[0] === 'eshot' && this.resumedFan?.has(ev[1])) {
			if (this.resumedFan.get(ev[1]) && this.hostile.has(ev[1])) this.sound?.shot(ev, this);
			this.resumedFan.set(ev[1], false);
			return;
		}
		if (!(ev[0] === 'shot' && ev[10] === 'ricochet')) this.sound?.shot(ev, this);
		switch (ev[0]) {
			case 'cancel': {
				const id = ev[2];
				this.consumedAttacks.add(`${ev[1]}:${id}`);
				if (ev[1] === 0) this.shots.delete(id);
				if (ev[1] === 1) this.lobs.delete(id);
				if (ev[1] === 2) {
					this.coldWaves = this.coldWaves.filter(w => w.id !== id);
					this.cancelledWaves.add(id);
					if (this.cancelledWaves.size > 512) this.cancelledWaves.delete(this.cancelledWaves.values().next().value);
				}
				if (ev[1] === 3) this.orbs.delete(id);
				break;
			}
			case 'shot': {
				if (this.consumedAttacks.has(`0:${ev[1]}`)) break;
				const st = +ev[9] || 0;
				const returning = ev.length === 12 && ev[10] > 0;
				const code = ev.length === 11 ? ev[10] : ev.length === 14 ? ev[13] : null;
				const authorPid = returning ? ev[10] : this.authors.get(code);
				const look = this.looks.get(authorPid);
				this.shots.set(ev[1], {
					authorPid, look: look?.attack === PROJECTILE_KINDS[ev[2]] ? look : null,
					kind: ev[2] | 0, x: +ev[3], y: +ev[4], vx: +ev[5], vy: +ev[6],
					speed: Math.hypot(+ev[5], +ev[6]) || 1, target: ev[8] | 0, retarget: null,
					st, simT: st, end: st + (+ev[7] || 1), endX: null, endY: null, show: false,
					// Returning projectile (sickle): owner pid and the time it turns back.
					// v20: a 13th field marks a big projectile («Шаровая молния»), its owner field is -1.
					owner: returning ? ev[10] : null, turn: returning ? st + (+ev[11] || 0) : Infinity,
					big: ev.length >= 13 ? ev[12] | 0 : 0,
				});
				break;
			}
			case 'eshot': {
				this.enemyShot(ev);
				break;
			}
			case 'eorb': {
				// Sniper orb: a slow big shot, drawn apart from the spitters' drops.
				const st = +ev[7] || 0;
				this.hostile.set(ev[1], { x0: +ev[2], y0: +ev[3], vx: +ev[4], vy: +ev[5], st, end: st + (+ev[6] || 1), x: +ev[2], y: +ev[3], show: false, r: +ev[8] || 12 });
				break;
			}
			case 'sandshot': {
				const shot = this.hostile.get(ev[1]);
				if (shot && !(shot.sand?.at >= ev[4])) {
					shot.sand = { x: ev[2], y: ev[3], at: ev[4], until: ev[5] };
					shot.end = ev[5] + ev[6];
				}
				break;
			}
			case 'epend': {
				const s = this.hostile.get(ev[1]);
				if (s) {
					s.end = Math.max(s.st, +ev[2] || 0);
					if (ev[5] === 1 && Number.isFinite(ev[3]) && Number.isFinite(ev[4])) s.impact = { x: ev[3], y: ev[4] };
				}
				break;
			}
			case 'lob':
				if (this.consumedAttacks.has(`1:${ev[1]}`)) break;
				this.lobs.set(ev[1], { x0: +ev[2], y0: +ev[3], x1: +ev[4], y1: +ev[5], fuse: +ev[6] || 0.6, st: +ev[7] || 0, kind: ev[8] | 0, ...(ev[9] === 1 && { brew: true, landAt: ev[10] }) });
				break;
			case 'orb':
			case 'orbm':
				if (this.consumedAttacks.has(`3:${ev[1]}`)) break;
				// 'orbm': a homing orb turned; the new leg starts where it is now with the life it has left.
				this.orbs.set(ev[1], { x0: +ev[2], y0: +ev[3], x1: +ev[4], y1: +ev[5], speed: +ev[6] || 120, life: +ev[7] || 4, st: +ev[8] || 0, r: +ev[9] || 90, x: +ev[2], y: +ev[3], show: ev[0] === 'orbm' });
				break;
			case 'zk':
				this.zk.set(ev[1], ev[2] | 0);
				break;
			case 'brk':
				this.broken.add((ev[1] | 0) * 100003 + (ev[2] | 0));
				break;
			case 'elite':
				this.eliteAffix.set(ev[1], ev[2] | 0);
				break;
			case 'knifeSkin': {
				const s = this.shots.get(ev[1]);
				if (s) s.ricochet = true;
				break;
			}
			case 'ptgt': {
				const s = this.shots.get(ev[1]);
				if (s) s.retarget = { tm: +ev[3] || 0, target: ev[2] | 0 };
				break;
			}
			case 'pend': {
				const s = this.shots.get(ev[1]);
				if (!s) break;
				s.end = Math.max(+ev[4] || 0, s.st + MIN_SHOT_VISIBLE);
				s.endX = +ev[2];
				s.endY = +ev[3];
				break;
			}
		}
	}

	enemyPos(id, out) {
		const b = this.view.b;
		if (!b) return null;
		const i = b.eIdx.get(id);
		if (i === undefined) return null;
		return lerpEnemy(this.view, i, out);
	}

	advanceShots() {
		const vt = this.view.tm;
		const tp = this.tmpShot ??= { x: 0, y: 0 };
		for (const [id, s] of this.shots) {
			if (vt >= s.end) {
				this.shots.delete(id);
				continue;
			}
			s.show = vt >= s.st;
			// Same steering as the server (fixed steps so the curve does not depend on the frame rate).
			while (s.simT + SHOT_STEP <= vt) {
				if (s.retarget && s.simT >= s.retarget.tm) {
					s.target = s.retarget.target;
					s.retarget = null;
				}
				if (s.simT >= s.turn && s.owner !== null && this.playerPos(s.owner, tp)) {
					// Same rule as the server: straight back to the owner.
					const dx = tp.x - s.x, dy = tp.y - s.y;
					const d = Math.hypot(dx, dy) || 1;
					if (d < SICKLE_CATCH) break;
					s.vx = (dx / d) * s.speed;
					s.vy = (dy / d) * s.speed;
				} else if (s.target >= 0 && this.enemyPos(s.target, tp)) {
					const dx = tp.x - s.x, dy = tp.y - s.y;
					const d = Math.hypot(dx, dy) || 1;
					const k = Math.min(1, SHOT_STEP * 10);
					s.vx += ((dx / d) * s.speed - s.vx) * k;
					s.vy += ((dy / d) * s.speed - s.vy) * k;
					const v = Math.hypot(s.vx, s.vy) || 1;
					s.vx = (s.vx / v) * s.speed;
					s.vy = (s.vy / v) * s.speed;
				}
				s.x += s.vx * SHOT_STEP;
				s.y += s.vy * SHOT_STEP;
				s.simT += SHOT_STEP;
			}
			// Never overshoot the point where the server ended it.
			if (s.endX !== null && s.simT >= s.end - SHOT_STEP) {
				s.x = s.endX;
				s.y = s.endY;
			}
		}
	}

	// Enemy projectiles fly straight: position is a function of the render time.
	advanceHostile() {
		const vt = this.view.tm;
		for (const [id, s] of this.hostile) {
			const time = s.authoritative ? Math.max(vt, this.hordeTime()) : vt;
			if (time >= s.end) {
				if (s.impact) this.rings.push({ ...s.impact, t: 0, life: .16, r0: 5, r1: 21, color: '#ffb06d' });
				this.hostile.delete(id);
				continue;
			}
			s.show = time >= s.st;
			const k = Math.max(0, time - s.st);
			s.x = s.x0 + s.vx * k;
			s.y = s.y0 + s.vy * k;
			if (s.sand && time >= s.sand.at) {
				const flight = Math.max(0, time - s.sand.until);
				s.x = s.sand.x + s.vx * flight;
				s.y = s.sand.y + s.vy * flight;
			}
		}
		for (const [id, l] of this.lobs) {
			const tail = l.brew && l.fuse === brewTiming.bottle ? brewTiming.drop : .05;
			if (vt > (l.landAt ?? l.st + l.fuse) + tail) this.lobs.delete(id);
		}
		for (const [id, o] of this.orbs) {
			const k = vt - o.st;
			if (k > o.life) {
				this.orbs.delete(id);
				continue;
			}
			o.show = k >= 0;
			// Same motion as the server: straight to the target point at constant speed, then hover.
			const dx = o.x1 - o.x0, dy = o.y1 - o.y0, d = Math.hypot(dx, dy) || 1;
			const f = Math.min(1, (Math.max(0, k) * o.speed) / d);
			o.x = o.x0 + dx * f;
			o.y = o.y0 + dy * f;
		}
		// Ice discs leave a frosty trail; the server keeps the same zones for the slow.
		for (const s of this.shots.values()) {
			if (s.kind !== ICEDISC || !s.show) continue;
			const last = s.trailAt;
			if (!last || Math.hypot(last.x - s.x, last.y - s.y) > 26) {
				s.trailAt = { x: s.x, y: s.y };
				this.iceTrail.push({ x: s.x, y: s.y, t: 0, seed: Math.random() * 6 });
			}
		}
		if (this.iceTrail.length > 400) this.iceTrail.splice(0, this.iceTrail.length - 400);
	}

	restoreRelicField(rows, tm) {
		for (const row of rows) {
			const kind = row[0];
			if (kind === 'camp' || kind === 'salt') {
				const [, x, y, r, end, born] = row;
				if (end <= tm) continue;
				(kind === 'camp' ? this.camps : this.salts).push({ x, y, r, end });
				if (kind === 'camp') this.rings.push({ x, y, r0: r, r1: r, color: '#ffb74d',
					born, t: Math.max(0, tm - born), life: end - born });
			} else if (kind === 'ilight') {
				const [, pid, end, id] = row;
				if (end > tm) this.lights.set(pid, { end, beacon: RELIC_IDS[id] === 'beacon' });
			} else if (kind === 'cone') {
				this.addCone(row, tm);
			}
		}
	}

	addCone(ev, tm) {
		const [, pid, angle, range, half, born, end] = ev;
		if (end !== undefined && end <= tm) return;
		this.cones.push({ pid, a: (+angle || 0) / 100, range: +range || 200, half: (+half || 25) * Math.PI / 180,
			born, end, t: born === undefined ? 0 : Math.max(0, tm - born) });
	}

	applyEffects() {
		const rt = this.view.tm;
		compact(this.gemFlashes, flash => rt - flash.start < GEM_FLASH_TIME);
		const n = this.snaps.length;
		if (this.findField) {
			this.findEffects = this.findEffects.filter(ev => findEffectLive(ev,rt));
			this.findNotices = this.findNotices.filter(note => note.at+1.5 > rt);
			for (const snap of this.snaps) {
				if (snap.findEvents?.length) snap.findEvents = fieldEvents(this, snap.findEvents, rt);
				if (snap.findField && rt >= snap.tm) {
					this.findField = new Map(snap.findField.map(s => [s[0],s]));
					snap.findField = null;
				}
			}
		}
		for (let i = 0; i < n; i++) {
			const s = this.snaps[i];
			if (s.gemPicks?.length) compact(s.gemPicks, pick => {
				const { start, pid, call } = pick;
				if (rt < start) return true;
				if (rt - start < GEM_FLASH_TIME) {
					for (const point of pick.points) {
						if (!call && this.gemFlashes.some(f => f.pid === pid && start - f.start < .1)) break;
						this.gemFlashes.push({ ...point, pid, start, call });
					}
					if (pid === this.me && this.sound?.ready()) this.sound.gem(pick.count, pick.tier === 3, !!pick.cool);
				}
				return false;
			});
			if (s.bossHits?.length) compact(s.bossHits, ev => {
				if (rt < ev[6]) return true;
				this.effect(ev, s);
				return false;
			});
			if (s.timedDeaths?.length) compact(s.timedDeaths, ev => {
				if (rt < deathEffectTime(ev)) return true;
				this.effect(ev, s);
				return false;
			});
			if (s.knightEffects?.length) compact(s.knightEffects, ev => {
				const at = ev[2] === 2 ? ev[6] : ev[3] / 100;
				if (rt < at) return true;
				this.effect(ev, s);
				return false;
			});
			if (s.anvilHits?.length) compact(s.anvilHits, ev => {
				if (rt < ev[7] / 1000) return true;
				this.effect(ev, s);
				return false;
			});
			// Effects play when the render clock reaches their snapshot; never lag more than two snapshots.
			if (s.applied || rt < s.ramStart) continue;
			// Числа урона и сердцевины одного залпа появляются на одном кадре.
			if (s.firecrackerVolley && s.tm > rt) break;
			// A contact right at the packet boundary must wait for the same
			// clock as the crest, even within the usual 1 ms FX tolerance.
			if ((s.beforeBreakEnemies || s.beforeBreakGems) && rt < s.tm) continue;
			const wait = s.tm > rt + (s.lordHits ? 0 : .001) && i >= n - 2;
			if (s.lordHits) for (const hit of s.lordHits.values()) {
				if (hit.played || (wait && (this.teleTm === null || this.teleTm < hit.at))) continue;
				hit.played = true;
				const pid = hit.hurt[1];
				if (this.lordHitFrames.get(pid) === s) this.lordHitFrames.delete(pid);
				this.fxTm = hit.at;
				this.effect(hit.hurt, s);
				this.effect(hit.contact, s);
				this.fxTm = null;
			}
			if (wait) continue;
			s.applied = true;
			if (s.groundCall && s.groundCall.id !== this.lastGroundCallId) {
				this.lastGroundCallId = s.groundCall.id;
				if (rt - s.tm < .3) this.onEvent('groundcall');
			}
			this.fxTm = s.tm;
			for (const ev of s.fx) if (Array.isArray(ev)) {
				if (rescueEvent(ev)) this.rescueEffect(ev, s);
				else this.effect(ev, s);
			}
			this.syncLordHeart(s);
			this.fxTm = null;
		}
	}

	// Server time the telegraphs count in: the render clock, but never past the newest snapshot. A telegraph's age is
	// this clock minus its snapshot's time, so it stands still while the server is paused (also when the pause starts
	// and ends between two frames), keeps pace at any frame rate and is right on the first frame after frames stop.
	teleClock() {
		const last = this.latest();
		return last && this.renderTm !== null ? Math.min(this.renderTm, last.tm) : null;
	}

	// Where the telegraph clock is now, also between frames: the render clock's target, never past the newest snapshot.
	teleNow() {
		const tm = this.latest()?.tm ?? 0;
		return this.clockRef === null ? tm : Math.min(tm, performance.now() / 1000 - this.clockRef);
	}

	// Warnings of a snapshot are as old as its server time says; they wait while the telegraph clock is not there yet
	// (or not set: no frame since the run began). Without a snapshot they start fresh.
	addTelegraph(list, item, born = this.fxTm) {
		if (born !== null) {
			item.born = born;
			// Over by the newest snapshot (frames stopped for long): never shown, not kept either.
			if (item.born + item.life <= this.teleNow()) return;
			// A restored warning can be older than its message. Wait for the message time.
			if (this.teleTm === null || this.teleTm < this.fxTm) {
				this.teleWait.push([list, item, this.fxTm]);
				return;
			}
			item.t = this.teleTm - item.born;
			if (item.t >= item.life) return;
		}
		list.push(item);
	}

	// #164: tele gives time left, while ordinary lspk events carry the full windup.
	// Recover the original start so the bright part of each ray keeps its progress.
	fanWarning(ev, life = +ev[6]) {
		const left = +ev[6];
		if (!(left > 0 && left <= life)) return;
		const x = +ev[1], y = +ev[2], a0 = +ev[3] || 0;
		const born = this.fxTm === null ? null : this.fxTm - (life - left);
		if (born !== null) {
			// Rejoining before the next snapshot delivers tele followed by the same two lspk.
			const same = s => s.x === x && s.y === y && s.a0 === a0 && s.born + s.life > this.fxTm;
			if (this.spokes.some(same) || this.teleWait.some(([list, s]) => list === this.spokes && same(s))) return;
		}
		this.addTelegraph(this.spokes, { x, y, a0, n: Math.min(64, ev[4] | 0), len: +ev[5] || 500, t: 0, life }, born);
	}

	// lspk has only the snapshot time, up to one snapshot late. The first volley carries
	// its own timestamp, anchoring both warnings. The second fires on the next tick
	// after its nominal deadline, so its launch is not a clock for the warning.
	syncFanWarning(s) {
		const fan = FINALE.atk.fan;
		for (const shot of this.hostile.values()) {
			if (shot.x0 !== s.x || shot.y0 !== s.y) continue;
			const lag = s.born + fan.warn - shot.st;
			if (lag < -0.001 || lag > 1 / SNAPSHOT_HZ || Math.abs(Math.hypot(shot.vx, shot.vy) - fan.speed) > 1) continue;
			s.born = shot.st - fan.warn;
			s.firstShot = shot.st;
			break;
		}
	}

	telegraphEvent(ev) {
		const cast = this.ruleset === 'living' && ev.at(-1)?.kind ? ev.at(-1) : null;
		if (cast) {
			const { kind, born, duration } = cast;
			// A rejoin may receive both tele and the first snapshot of a cast.
			const key = JSON.stringify([cast, ev.slice(0, -2)]);
			if (this.lordCasts.some(c => c.key === key)
				|| this.teleWait.some(([list, c]) => list === this.lordCasts && c.key === key)) return;
			this.addTelegraph(this.lordCasts, { ...cast, key, ev, t: 0, life: duration + .2 }, born);
			// These own their complete warning and release. A generic progress
			// circle or straight link would show a second, false contact.
			if (kind === 'chain' || kind === 'ebb' || kind === 'flood') return;
		}
		const add = (list, item) => {
			if (cast) {
				item.life = cast.duration;
				item.cast = cast.kind;
			}
			this.addTelegraph(list, item, cast ? cast.born : this.fxTm);
		};
		if (ev[0] === 'bline') add(this.blines, { x1: +ev[1], y1: +ev[2], x2: +ev[3], y2: +ev[4], w: +ev[5] || 60, t: 0, life: Math.max(0.1, +ev[6] || 0.8) });
		else if (ev[0] === 'warn') add(this.warns, { x: +ev[1], y: +ev[2], r: +ev[3] || 60, t: 0, life: Math.max(0.1, +ev[4] || 0.5) });
		else if (ev[0] === 'lspk') this.fanWarning(ev, cast?.duration);
		// #208 the waltz: ['lring', x, y, r0, r1, warn], ['lcone', x, y, angle, arc°, r, warn],
		// ['lwhirl', x, y, a0, arms, spin rad/s, dur, speed, warn], ['ldark', x, y, r, life], ['light', x, y, r, warn, cap], ['mid', warn, n].
		else if (ev[0] === 'lring') add(this.lordBands, { x: +ev[1], y: +ev[2], r0: +ev[3] || 0, r1: +ev[4] || 0, t: 0, life: Math.max(0.1, +ev[5] || 1.2) });
		else if (ev[0] === 'lcone') add(this.lordCones, { x: +ev[1], y: +ev[2], a: +ev[3] || 0, half: ((+ev[4] || 90) * Math.PI) / 360, r: +ev[5] || 300, t: 0, life: Math.max(0.1, +ev[6] || 1.2) });
		else if (ev[0] === 'lwhirl') add(this.lordWhirls, { x: +ev[1], y: +ev[2], a0: +ev[3] || 0, arms: Math.min(8, ev[4] | 0), spin: +ev[5] || 0, dur: +ev[6] || 2, speed: +ev[7] || 200, t: 0, life: Math.max(0.1, +ev[8] || 1.2) });
		else if (ev[0] === 'ldark') add(this.lordDarks, { x: +ev[1], y: +ev[2], r: +ev[3] || 90, t: 0, life: Math.max(0.1, +ev[4] || 5) });
		else if (ev[0] === 'light') add(this.lordLights, { x: +ev[1], y: +ev[2], r: +ev[3] || 75, cap: ev[5] | 0, t: 0, life: Math.max(0.1, +ev[4] || 2.4) });
		else if (ev[0] === 'mid') add(this.lordNight, { n: ev[2] | 0, t: 0, life: Math.max(0.1, +ev[1] || 2.4) });
		// #208 wave 2: ['ltrap', x, y, r, warn], ['lchain', pidA, pidB, warn, max], ['lmark', pid, r, warn].
		else if (ev[0] === 'ltrap') add(this.lordTraps, { x: +ev[1], y: +ev[2], r: +ev[3] || 70, t: 0, life: Math.max(0.1, +ev[4] || 1.4) });
		else if (ev[0] === 'lchain') add(this.lordChains, { a: ev[1] | 0, b: ev[2] | 0, max: +ev[4] || 300, t: 0, life: Math.max(0.1, +ev[3] || 2.2) });
		else if (ev[0] === 'lmark') add(this.lordMarks, { pid: ev[1] | 0, r: +ev[2] || 140, t: 0, life: Math.max(0.1, +ev[3] || 3) });
	}

	// #208 wave 2: «Капкан» of a hero from the newest snapshot: {x, y, done, need, rust} or null.
	trapOf(pid) {
		const row = this.latest()?.trap?.find((t) => t[0] === pid);
		return row ? { x: +row[1], y: +row[2], done: Math.max(row[3] | 0, pid === this.me ? this.tugDone : 0), need: row[4] | 0, rust: +row[5] || 0 } : null;
	}

	myTrap() {
		return this.running ? this.trapOf(this.me) : null;
	}

	// «Рассветная метка» stacks of a hero (0..3) from the newest snapshot.
	dawnOf(pid) {
		return this.latest()?.dawn?.find((d) => d[0] === pid)?.[1] | 0;
	}

	// A change of side while caught: A⇄D, a stick swing through the middle, a tap on the other half of the screen. The
	// server counts it (≤ 12 a second); the progress shows at once (the snapshot corrects it).
	tug(d) {
		const t = this.myTrap();
		if (!t || !d || d === this.tugSide) return false;
		const now = performance.now();
		if (now - (this.tugAt ?? 0) < 1000 / 11) return false; // a little under the server's 12 a second, so none is dropped
		this.tugSide = d;
		this.tugAt = now;
		this.tugDone = Math.min(t.need, Math.max(this.tugDone, t.done) + 1);
		this.net.send({ t: 'tug', d });
		return true;
	}

	// #208: on a reconnect in the finale the server resends the telegraphs still under way (lives cut to what is left)
	// at its time `tm`: they count down on the telegraph clock like the snapshot's own; Midnight says so again.
	onTele(msg) {
		if (!this.running || !Array.isArray(msg?.fx)) return;
		this.fxTm = Number.isFinite(msg.tm) ? msg.tm : null;
		// On reconnect tele precedes the first snapshot with the Lord's position.
		if (!this.snaps.length) this.lordTele = msg;
		if (this.ruleset === 'living' && msg.pose) this.lordRecovery = msg.pose;
		// In launch order. Between volleys only the last set remains.
		const lastFan = msg.fx.findLast(ev => ev?.[0] === 'lspk');
		for (const ev of msg.fx) {
			if (!Array.isArray(ev)) continue;
			if (ev[0] === 'lspk' && !ev.at(-1)?.kind) {
				const fan = FINALE.atk.fan;
				this.fanWarning(ev, fan.warn + (ev === lastFan ? fan.again : 0));
				continue;
			}
			this.telegraphEvent(ev);
			// Rejoin sends only the remaining shapes, without lcue. Only the ebb disc has this radius.
			if (!ev.at(-1)?.kind && ev[0] === 'warn' && +ev[3] === FINALE.atk.ebb.r) {
				this.lordPose('ebb', ev[4], FINALE.atk.ebb.warn);
			}
			if (!ev.at(-1)?.kind && ev[0] === 'lring') this.lordPose('flood', ev[5], FINALE.atk.flood.warn);
			if (ev[0] === 'mid') this.onEvent('mid', ev[2] | 0, +ev[1] || 0);
		}
		this.fxTm = null;
	}

	lordPose(kind, life, duration = life) {
		// Living attacks already carry their own shape and exact start time.
		// A legacy pose timed from the next snapshot can outlast the cast
		// and replace its recovery with a gesture that has no geometry.
		if (this.ruleset === 'living' && kind !== 'open2' && kind !== 'crash') return;
		if (!(life > 0 && life <= duration)) return;
		// A reconnect between the strike and the next snapshot can send both tele and the original fx.
		if (this.fxTm !== null) {
			const active = p => p.kind === kind && p.born + p.life > this.fxTm;
			if (this.lordPoses.some(active) || this.teleWait.some(([list, p]) => list === this.lordPoses && active(p))) return;
		}
		this.addTelegraph(this.lordPoses, { kind, t: 0, life, offset: duration - life });
	}

	// Also used when a hidden tab drops a snapshot, without replaying sounds or particles.
	lordPoseEvent(ev, snap) {
		if (!this.running) return;
		const { atk, open } = FINALE;
		switch (ev[0]) {
			case 'lcue':
				// The double has a separate sector but no cue.
				if (ev[1] === 'bow') this.lordPose('court2', atk.bow.warn);
				else if (ev[1] === 'ebb' || ev[1] === 'flood' || ev[1] === 'slap') this.lordPose(ev[1], atk[ev[1]].warn);
				break;
			case 'bline':
				// Only the first lane has a cue. All three start at the stationary Lord.
				if (ev[5] === ENEMIES.boss.r * 2 && ev[6] === atk.steps.warn && atLord(snap, ev[1], ev[2])) {
					this.lordPose('steps4', ev[6]);
				}
				break;
			case 'lopen':
				if (snap?.fin?.[9] !== undefined) break;
				if (ev[4] === open.r) this.lordPose('open2', ev[5]);
				// The simultaneous stun window also has radius zero, but never lasts open.last.
				else if (ev[4] === 0 && ev[3] === open.last && ev[5] === open.last) this.lordPose('open2', ev[5]);
				break;
			case 'lcrash':
				this.lordPose('crash', +ev[3] || open.crash);
				break;
			case 'finph':
			case 'lorddie':
				if ((ev[0] === 'lorddie' || ev[6]) && this.ruleset === 'living') {
					// These shape lists belong to the interrupted beat.
					// Ground hazards and shots from older beats remain live.
					const shapes = [this.blines, this.warns, this.lordBands, this.lordCones, this.lordCasts,
						this.lordWhirls, this.lordNight, this.lordLights, this.lordTraps, this.lordMarks, this.spokes];
					for (const list of shapes) list.length = 0;
					compact(this.teleWait, ([list]) => !shapes.includes(list));
				}
				this.clearLordPoses();
				break;
		}
	}

	// Камень и предупреждения переключаются на одном кадре снимка. Остаток бонуса
	// задаёт возраст жеста при входе, даже если событие открытия уже прошло.
	syncLordHeart(snap) {
		if (snap.fin?.[9] !== 1) {
			this.lordHeart = null;
			return;
		}
		const life = snap.fin[8] === FINALE.open.r ? FINALE.open.bonus : FINALE.open.last;
		if (this.lordHeart?.life !== life) this.lordHeart = { life, born: snap.tm + snap.fin[7] - life };
	}

	resumeLordPose(snap) {
		const tele = this.lordTele;
		this.lordTele = null;
		const { atk, open } = FINALE;
		this.syncLordHeart(snap);
		if (snap.fin[9] === undefined && snap.fin[8] === open.r && !snap.fx.some(ev => ev?.[0] === 'lopen')) {
			// fin[7] counts the bonus alone. A zero radius cannot distinguish stun from last waltz.
			this.fxTm = snap.tm;
			this.lordPose('open2', snap.fin[7], open.bonus);
		}
		this.fxTm = Number.isFinite(tele?.tm) ? tele.tm : snap.tm;
		for (const ev of tele?.fx ?? EMPTY) {
			if (!Array.isArray(ev) || !atLord(snap, ev[1], ev[2])) continue;
			if (ev[0] === 'bline' && ev[5] === ENEMIES.boss.r * 2) this.lordPose('steps4', ev[6], atk.steps.warn);
			if (ev[0] === 'warn' && ev[3] === atk.slap.r) this.lordPose('slap', ev[4], atk.slap.warn);
			if (ev[0] === 'lcone' && ev[4] === atk.bow.arc && ev[5] === atk.bow.r) {
				// The double can share the Lord's centre. The current roster cannot identify who
				// was online at cast time. With both cones present the main one comes first.
				const ambiguous = snap.fin[6] >= 2 && ev[6] <= FINALE.waltz.double.delay
					&& tele.fx.filter(row => row?.[0] === 'lcone').length === 1;
				if (!ambiguous) this.lordPose('court2', ev[6], atk.bow.warn);
				break;
			}
		}
		this.fxTm = null;
	}

	clearLordPoses() {
		this.lordHeart = null;
		this.lordRecovery = null;
		this.lordTele = null;
		this.lordPoses.length = 0;
		compact(this.teleWait, ([list]) => list !== this.lordPoses);
	}

	clearTelegraphs() {
		this.lordHeart = null;
		this.lordHitFrames.clear();
		this.lordRecovery = null;
		this.lordTele = null;
		this.guard = null;
		this.gemFlashes.length = 0;
		this.itemFx.length = 0;
		this.warns.length = 0;
		this.blines.length = 0;
		this.spokes.length = 0;
		for (const l of [this.lordCasts, this.lordBands, this.lordCones, this.lordWhirls, this.lordDarks, this.lordLights, this.lordNight, this.lordPoses, this.lordTraps, this.lordChains, this.lordMarks]) l.length = 0;
		this.teleWait.length = 0;
	}

	effect(ev, snap) {
		this.sound?.fx(ev[0] === 'slotStart' ? ['evt', EVENTS.findIndex(def => def.id === ev[1])] : ev, this);
		this.lordPoseEvent(ev, snap);
		switch (ev[0]) {
			case 'forgefx': {
				if (!this.forgeLevels || !Number.isInteger(ev[2])) break;
				const pid = ev[1];
				if (!this.forgeFx.has(pid)) this.forgeFx.set(pid, []);
				const list = this.forgeFx.get(pid);
				if (list.length >= 48) list.shift();
				const contact = snap?.pathTimes?.get(ev) ?? deathEffectTime(ev);
				let start = this.fxTm ?? snap.tm;
				if (contact !== undefined) start = contact;
				else if (ev[2] === 1 && ev.length === 7 && Number.isFinite(ev[6])) start = ev[6] / 1000;
				else if (ev[2] === 4 && ev[6] === 1 && Number.isFinite(ev[7])) start = ev[7] / 1000;
				else if (datedAnvilHit(ev)) start = ev[7] / 1000;
				else if ((ev[2] === 30 || ev[2] === 32) && this.players.get(pid)?.hero === 'smith') {
					const iron = snap.pMap?.get(pid)?.[P.arsenal]?.[9]?.[2];
					// Снимок может прийти через несколько тактов после удара или рывка.
					// При повторном рывке волна остаётся на месте прежней наковальни.
					if (iron && iron[1] === ev[3] && iron[2] === ev[4]) {
						const at = iron[ev[2] === 30 ? 3 : 0] / 100;
						if (at > 0 && Math.abs(start - at) <= 1 / SNAPSHOT_HZ + .005) start = at;
					}
				}
				list.push({ data: ev.slice(2), start, age: contact !== undefined ? Math.max(0, this.view.tm - start) : 0, fixed: contact !== undefined });
				break;
			}
			case 'living':
				if (this.ruleset === 'living' && !Number.isFinite(ev[10])) this.livingFx.push({ ev, start: this.fxTm ?? snap.tm });
				break;
			case 'campheal':
				if (this.visual.numbers !== 'off' && this.numbers.length < MAX_NUMBERS) this.numbers.push({
					x:ev[2], y:ev[3]-26, v:'+' + ev[4], t:0, healing:true,
				});
				break;
			case 'hit': {
				const crit = ev[4] === 1, fire = ev[4] === 2; // 2: fire over time (burn, «Уголёк» heat), drawn orange
				const shown = this.visual.numbers === 'all' || (this.visual.numbers === 'crits' && crit);
				// Living damage is already totalled on the server. Keep one
				// readable sample per patch of screen, including critical hits.
				if (this.ruleset === 'living' && shown) {
					const nearby = this.numbers.findIndex(n => n.t < .52 && Math.abs(n.x-ev[1]) < 58 && Math.abs(n.y+10-ev[2]) < 32);
					if (nearby !== -1) {
						const old = this.numbers[nearby];
						if (old.v >= ev[3] && (old.crit || !crit)) break;
						this.numbers.splice(nearby,1);
					} else if (this.numbers.length >= 12) break;
				}
				// Fire ticks yield first when the screen is full of numbers, so weapon hits stay readable.
				if (shown && (this.numbers.length < (fire ? MAX_NUMBERS * 0.75 : MAX_NUMBERS) || crit)) {
					this.numbers.push({ x: +ev[1] + (Math.random() - 0.5) * 10, y: +ev[2] - 10, v: Math.round(+ev[3] || 0), t: 0, crit, fire, mine: crit && ev[5] === this.me });
				}
				if (crit) this.burst(+ev[1], +ev[2] - 6, ev[5] === this.me ? '#ffee58' : '#fff59d', ev[5] === this.me ? 6 : 3, 2);
				break;
			}
			case 'die': {
				const type = ENEMY_TYPES[ev[3]], def = ENEMIES[type];
				if (!def) break;
				const body = snap?.fallBodies?.get(ev);
				if (body?.transformed || snap?.shatteredDeaths?.has(ev)) break;
				if (!def.boss && !def.special && !body?.special) {
					const x = +ev[1], y = +ev[2];
					// Старые снимки и удары без направления дают падение на месте.
					const length = Math.hypot(ev[4], ev[5]);
					const dx = length ? ev[4] / length : 0, dy = length ? ev[5] / length : 0;
					const flip = body && x !== body.fromX ? x < body.fromX : dx > 0;
					const born = ev[6], t = born === undefined ? 0 : Math.max(0, this.view.tm - born);
					this.enemyFalls.push({ x, y, type, id: ev[7] ?? body?.id, dx, dy, flip, born, t, life: type === 'brute' ? .33 : .30 });
					break;
				}
				this.burst(+ev[1], +ev[2], def.color, def.boss ? 60 : def.r > 15 ? 14 : 8, def.r);
				this.rings.push({ x: +ev[1], y: +ev[2], t: 0, life: 0.3, r0: def.r * 0.5, r1: def.r * 2, color: def.color });
				break;
			}
			case 'buildbeam':
				this.zaps.push({ pts: [+ev[1], +ev[2], +ev[3], +ev[4]], t: 0, color: '#d897ff' });
				break;
			case 'coldwave':
				if (!this.consumedAttacks.has(`2:${ev[7]}`) && !this.cancelledWaves.has(ev[7])) this.coldWaves.push({ id: ev[7], x: +ev[1], y: +ev[2], angle: +ev[3], range: +ev[4], width: +ev[5], speed: +ev[6], t: 0, life: +ev[4] / +ev[6] });
				break;
			case 'buildring': {
				if (ev[6] === 'boiling') break;
				const r = +ev[3] || 60, color = ['#d1a6ff', '#ffd47e', '#9ee8ff', '#ff9d55', '#a5f0c6'][ev[4]] || '#d1a6ff';
				const returning = ev[5] === 1;
				const x = +ev[1], y = +ev[2];
				const blast = this.forgeLevels && ev[5] === BLAST_RING;
				let born, blastCount, age = 0;
				if (blast && (snap?.p ?? this.view.b?.p)?.length > 4) {
					born = this.fxTm ?? snap?.tm;
					age = born === undefined ? 0 : Math.max(0, this.view.tm - born);
					if (age >= .33) break;
					const near = this.rings.find(q => q.blastCount && q.r1 >= r * .8 &&
						(born !== undefined && q.born !== undefined ? born - q.born : q.t) < .22 &&
						(q.x - x) ** 2 + (q.y - y) ** 2 < (.75 * Math.min(q.r1, r)) ** 2);
					if (near) {
						near.blastCount = Math.min(4, near.blastCount + 1);
						break;
					}
					blastCount = 1;
				}
				this.rings.push({ x, y, t: age, life: .33, r0: returning ? r : r * .25, r1: returning ? r * .12 : r,
					color, fill: true, blast, born, blastCount });
				break;
			}
			case 'zap':
				if (ev.length >= 9) {
					const born = ev[6] / 1000, t = Math.max(0, this.view.tm - born);
					if (t >= CHAIN_LIGHT_TIME || (ev[8] & 4)) break;
					// Несколько атак могут попасть в одно окно интерполяции.
					const live = this.zaps.filter(z => z.born !== undefined && z.by === ev[5]);
					const branch = live.some(z => z.born === born && z.pts[2] === ev[1] && z.pts[3] === ev[2]);
					if (live.length >= 12) this.zaps.splice(this.zaps.indexOf(live[0]), 1);
					this.zaps.push({ pts: ev.slice(1, 5), born, t, by: ev[5], branch, focused: !!(ev[8] & 8), gold: !!(ev[8] & 1), repeat: !!(ev[8] & 2), thunder: ev[9] });
					break;
				}
				this.zaps.push({ pts: jagged(+ev[1], +ev[2], +ev[3], +ev[4]), t: 0, by: ev[5] });
				break;
			case 'coal':
				if (this.coals.length < 40) this.coals.push({ x1: +ev[1], y1: +ev[2], x2: +ev[3], y2: +ev[4], t: 0 });
				break;
			case 'arc': // [pid, angle×100, width°, range, x, y, kind]: exactly the sector the server cut, at the swing's origin
				this.arcs.push({ pid: ev[1], a: (+ev[2] || 0) / 100, half: ((+ev[3] || 0) * Math.PI) / 360, range: +ev[4] || 110, x: +ev[5], y: +ev[6], kind: ev[7] | 0, life: ev[7] > 0 ? 0.32 : 0.22, t: 0 });
				break;
			case 'lchainend': {
				const chain = this.lordCasts.find(c => c.kind === 'chain');
				if (chain) chain.ends = [{ x: ev[1], y: ev[2] }, { x: ev[3], y: ev[4] }];
				break;
			}
			case 'lcontact':
				this.addTelegraph(this.lordCasts, { kind: 'contact', x: ev[1], y: ev[2], t: 0, life: .24 }, ev[3]);
				break;
			case 'hurt':
				if (ev[1] === this.me) {
					this.shake = Math.min(14, this.shake + 7);
					this.hurtFlash = 1;
				}
				break;
			case 'down':
				this.onEvent('down', ev[1]);
				if (ev[1] === this.me) this.shake = 16;
				break;
			case 'relic': // #40: a relic taken from a boss chest
				this.onEvent('relic', ev[1], ev[2]);
				break;
			case 'save': // #40: the totem turned a lethal hit away
				this.onEvent('save', ev[1]);
				break;
			case 'trophy': // #151 «Трофей отряда»: this boss chest's items went to one hero
				this.onEvent('trophy', ev[1]);
				break;
			case 'use': // #151: an active item went off (index in RELIC_IDS)
				this.onEvent('use', ev[1], ev[2]);
				break;
			case 'smoke': // [x, y, radius, seconds] including area and duration modifiers
				this.addTelegraph(this.itemFx, { sheet: 'item_smoke', x: +ev[1], y: +ev[2], r: +ev[3] || RELIC_SMOKE.radius,
					t: 0, life: +ev[4] || RELIC_SMOKE.dur });
				break;
			case 'camp': {
				const z = { x: +ev[1], y: +ev[2], r: +ev[3] || 120, end: this.view.tm + (+ev[4] || 4) };
				this.camps.push(z);
				this.rings.push({ x: z.x, y: z.y, t: 0, life: 0.33, r0: z.r * 0.25, r1: z.r, color: '#ffb74d', fill: true });
				this.rings.push({ x: z.x, y: z.y, t: 0, life: +ev[4] || 8, r0: z.r, r1: z.r, color: '#ffb74d' });
				break;
			}
			case 'rdrop': // #151 wave 2: a swapped-out item on the ground [id, relic index, x, y, owner pid] (drawn from `it`)
				this.onEvent('rdrop', ev[5], RELIC_IDS[ev[2] | 0]);
				break;
			case 'ilight': // #151 wave 2: Фонарь / Маяк light [pid, seconds, relic index]
				this.lights.set(ev[1], { end: this.view.tm + (+ev[2] || 5), beacon: RELIC_IDS[ev[3] | 0] === 'beacon' });
				break;
			case 'horn': // [pid, x, y, radius, buff seconds, recipients] — only the initial 330 ms are visible
				this.addTelegraph(this.itemFx, { sheet: 'item_horn', x: +ev[2], y: +ev[3], r: +ev[4] || RELIC_HORN.radius,
					t: 0, life: 0.33 });
				this.onEvent('horn', ev[1], ev[6]);
				break;
			case 'up':
				this.onEvent('up', ev[1]);
				break;
			case 'lvl': {
				if (this.smithy?.paths) break;
				const pt = this.playerPos(ev[1], { x: 0, y: 0 });
				if (pt) this.rings.push({ x: pt.x, y: pt.y, t: 0, life: 0.7, r0: 10, r1: 90, color: '#80deea', pid: ev[1] });
				break;
			}
			case 'boss':
				this.shake = 12;
				this.onEvent('boss', ev[1]);
				break;
			case 'chest':
				if (snap?.bossFields?.some(f => f.id === 'fall' && Math.round(f.x) === ev[1] && Math.round(f.y) === ev[2])) break;
				this.burst(+ev[1], +ev[2], '#ffd54f', 40, 20);
				this.rings.push({ x: +ev[1], y: +ev[2], t: 0, life: 1, r0: 10, r1: 160, color: '#ffd54f' });
				this.onEvent('chest');
				break;
			case 'boom': {
				const x = +ev[1], y = +ev[2], r = +ev[3] || 60, kind = ev[4] | 0;
				// 0 petard, 1 bloater, 2 volatile, 3 ball lightning, 4 ice grenade, 5 mine/pit, 6 molotov, 7 ward, 8 fireworks.
				const color = ['#ffb74d', '#ef9a9a', '#ef9a9a', '#e1f5fe', '#81d4fa', '#ffa726', '#ff7043', '#ffe082', '#f48fb1', '#ea80fc'][kind] || '#ffb74d';
				if (kind === 8) for (const c of ['#ff8a80', '#ffff8d', '#80d8ff', '#b9f6ca']) this.burst(x, y, c, 8, r * 0.4);
				this.burst(x, y, color, 18, r * 0.3);
				this.burst(x, y, '#fff3e0', 8, r * 0.15);
				this.rings.push({ x, y, t: 0, life: 0.35, r0: r * 0.3, r1: r, color, fill: true });
				if (Math.hypot(x - this.local.x, y - this.local.y) < 260) this.shake = Math.min(12, this.shake + (kind === 0 ? 3 : 6));
				break;
			}
			case 'bline':
			case 'warn':
			case 'lspk':
			case 'lring':
			case 'lcone':
			case 'lwhirl':
			case 'ldark':
			case 'light':
			case 'ltrap':
			case 'lchain':
			case 'lmark':
				this.telegraphEvent(ev);
				if (ev[0] === 'lmark') this.onEvent('lmark', ev[1] | 0);
				if (ev[0] === 'lchain') this.onEvent('lchain', ev[1] | 0, ev[2] | 0);
				break;
			case 'ldouble': // #208 wave 2: «Двойник» — the Lord's shadow steps out on the far side
				this.burst(+ev[1], +ev[2], '#7e57c2', 16, 10);
				break;
			case 'ltrapped': // ['ltrapped', pid, need, x, y]: «Капкан» shut on a hero
				this.burst(+ev[3], +ev[4], '#90a4ae', 18, 10);
				if ((ev[1] | 0) === this.me) { this.shake = Math.max(this.shake, 8); this.tugSide = 0; this.tugDone = 0; }
				this.onEvent('ltrapped', ev[1] | 0, ev[2] | 0);
				break;
			case 'ldawn': // #292: ['ldawn', pid, stacks] — «Рассветная метка» gained a stack
				this.onEvent('ldawn', ev[1] | 0, ev[2] | 0);
				break;
			case 'ltrapx': // ['ltrapx', pid, escaped|freed|rust|down, x, y, byPid]: the chain broke
				this.burst(+ev[3], +ev[4], '#ffcc80', 14, 12);
				if ((ev[1] | 0) === this.me) this.tugSide = 0;
				this.onEvent('ltrapx', ev[1] | 0, ev[2], ev[5] | 0);
				break;
			case 'mid': // #208 «Полночь»: the arena goes dark, run to the light
				this.telegraphEvent(ev);
				this.onEvent('mid', ev[2] | 0, +ev[1] || 0);
				break;
			case 'lastw': // #264 «Последний вальс» begins; 'lfloor': the kill floor held a blow back
			case 'lfloor':
				this.onEvent(ev[0]);
				break;
			case 'lopen': // #208 the Lord's heart opens (r > 0: near him), a stun or the last window
				this.rings.push({ x: +ev[1], y: +ev[2], t: 0, life: 0.6, r0: 30, r1: (+ev[4] || 160), color: '#ffd54f' });
				this.onEvent('lopen', +ev[4] || 0);
				break;
			case 'lcrash': // #208 the Lord crashed into the wall: stunned
				this.burst(+ev[1], +ev[2], '#d1c4e9', 22, 14);
				this.shake = Math.max(this.shake, 10);
				this.onEvent('lcrash');
				break;
			case 'frost': {
				// v28: a wave at a point (Ледяные силки: ['frost', pid, r, x, y]) instead of around the hero.
				if (ev.length >= 5) {
					this.rings.push({ x: +ev[3], y: +ev[4], t: 0, life: 0.45, r0: 10, r1: +ev[2] || 70, color: '#b3e5fc', frost: true });
					break;
				}
				const pt = this.playerPos(ev[1], { x: 0, y: 0 });
				if (pt) this.rings.push({ x: pt.x, y: pt.y, t: 0, life: 0.45, r0: 16, r1: +ev[2] || 110, color: '#b3e5fc', pid: ev[1], frost: true });
				break;
			}
			case 'apulse': {
				// v20 overclock «Пульс»: the aura beats as a ring in the hero's colour.
				const pt = this.playerPos(ev[1], { x: 0, y: 0 });
				if (pt) this.rings.push({ x: pt.x, y: pt.y, t: 0, life: 0.4, r0: 20, r1: +ev[2] || 140, color: this.meta(ev[1]).color, pid: ev[1], fill: true });
				break;
			}
			case 'ovr': {
				this.onEvent('ovr', ev[1], ev[2], ev[3]);
				const pt = this.playerPos(ev[1], { x: 0, y: 0 });
				if (pt) {
					this.rings.push({ x: pt.x, y: pt.y, t: 0, life: 0.6, r0: 10, r1: 170, color: '#b388ff', pid: ev[1] });
					this.burst(pt.x, pt.y, '#b388ff', 24, 12);
				}
				break;
			}
			case 'tfan': {
				this.fans.push({ pid: ev[1], r: +ev[2] || 200, t: 0 });
				const pt = this.playerPos(ev[1], { x: 0, y: 0 });
				if (pt && ev[1] === this.me) this.shake = Math.min(10, this.shake + 4);
				if (pt) this.burst(pt.x, pt.y, '#b3e5fc', 16, 10);
				break;
			}
			case 'evo': {
				const E = EVOS[ev[2]];
				if (RELICS[ev[2]]?.awakened) this.awakened.set(ev[1], ev[2]); // #151 wave 2: Бастион / Маяк in the belt
				this.onEvent('evo', ev[1], ev[2]);
				const pt = this.playerPos(ev[1], { x: 0, y: 0 });
				if (E && pt) {
					// Shock wave 0 → 250 px in 0.4 s and a burst in the weapon's colour.
					this.rings.push({ x: pt.x, y: pt.y, t: 0, life: 0.4, r0: 0, r1: 250, color: E.color, pid: ev[1], fill: true });
					this.rings.push({ x: pt.x, y: pt.y, t: 0, life: 0.9, r0: 20, r1: 160, color: '#ffd54f', pid: ev[1] });
					this.burst(pt.x, pt.y, E.color, 40, 18);
				}
				if (E && ev[1] === this.me) this.evoFlash = { color: E.color, t: 0 };
				break;
			}
			case 'cone':
				this.addCone(ev, this.view.tm);
				break;
			case 'crescent':
				this.crescents.push({ pid: ev[1], r: +ev[2] || 170, t: 0 });
				break;
			case 'react': {
				const kind = REACTION_IDS[ev[1] | 0];
				if (!kind) break;
				const x = +ev[2], y = +ev[3], r = +ev[4] || 0;
				this.reacts.push({ kind, x, y, r, t: 0, seed: Math.random() * 100 });
				if (kind === 'steam') this.steams.push({ x, y, r: r || REACT.steamR, t: 0, life: REACT.steamLife });
				const now = this.view.tm;
				if (!(this.labelAt[kind] > now - REACT_LABEL_EVERY)) {
					this.labelAt[kind] = now;
					this.labels.push({ kind, x, y: y - 18, t: 0 });
				}
				break;
			}
			case 'banner':
				this.banners = this.banners.filter((b) => b.pid !== ev[1]);
				this.banners.push({ pid: ev[1], x: +ev[2], y: +ev[3], life: +ev[4] || 6, r: +ev[5] || 200, t: 0 });
				break;
			case 'bell': {
				const pt = this.playerPos(ev[1], { x: 0, y: 0 });
				if (pt) this.rings.push({ x: pt.x, y: pt.y, t: 0, life: 0.5, r0: 20, r1: +ev[2] || 130, color: '#ffe082', pid: ev[1] });
				break;
			}
			case 'ward': {
				const pt = this.playerPos(ev[1], { x: 0, y: 0 });
				if (pt) this.rings.push({ x: pt.x, y: pt.y, t: 0, life: 0.3, r0: 18, r1: 34, color: '#ffe082', pid: ev[1] });
				break;
			}
			// #231 wave 1. 'hook' [pid, enemyId, flight, pull]: the hook flies to the enemy, then drags it on the chain.
			case 'hook':
				this.duoFx.push({ kind: 'hook', pid: ev[1], eid: ev[2], fly: +ev[3] || 0.3, t: 0, life: (+ev[3] || 0.3) + (+ev[4] || 0.25) + 0.05 });
				this.onEvent('hook', ev[1]);
				break;
			case 'statue': {
				const pt = this.enemyPos(ev[1], { x: 0, y: 0 });
				if (pt) this.burst(pt.x, pt.y, '#e1f5fe', 6, 8);
				this.onEvent('statue');
				break;
			}
			case 'icesh': // a statue shatters or crumbles: [x, y, big]
				this.duoFx.push({ kind: 'icesh', x: +ev[1], y: +ev[2], big: ev[3] | 0, born: ev[4],
					t: ev[4] === undefined ? 0 : Math.max(0, this.view.tm - ev[4]), life: 0.34 });
				break;
			case 'dashcut': // [pid, x0, y0, x1, y1]: the burning cut along the whole dash
				this.duoFx.push({ kind: 'cut', pid: ev[1], x0: +ev[2], y0: +ev[3], x1: +ev[4], y1: +ev[5], t: 0, life: 0.45 });
				this.burst(+ev[4], +ev[5], '#ffab40', 14, 12);
				this.onEvent('dashcut', ev[1]);
				break;
			case 'rodin':
				this.rings.push({ x: +ev[1], y: +ev[2], t: 0, life: 0.3, r0: 6, r1: 34, color: '#b3e5fc' });
				break;
			case 'rodnet':
				this.onEvent('rodnet', ev[1]);
				break;
			case 'shard':
				this.burst(+ev[1], +ev[2], '#e1f5fe', 10, 6);
				this.rings.push({ x: +ev[1], y: +ev[2], t: 0, life: 0.25, r0: 6, r1: 40, color: '#b3e5fc' });
				break;
			case 'duo':
				this.onEvent('duo', ev[1], ev[2]);
				if (DUOS[ev[2]]) {
					const pt = this.playerPos(ev[1], { x: 0, y: 0 });
					if (pt) {
						this.rings.push({ x: pt.x, y: pt.y, t: 0, life: 0.9, r0: 10, r1: 220, color: '#ffe082', pid: ev[1] });
						this.burst(pt.x, pt.y, '#ffe082', 30, 14);
					}
				}
				break;
			case 'wire': {
				// ['wire', x1, y1, x2, y2, cut]: 0 — a pair of traps strung across a pack, 1 — the thread cut someone.
				const cut = ev[5] === 1;
				this.wireFx.push({ x1: +ev[1], y1: +ev[2], x2: +ev[3], y2: +ev[4], t: 0, life: cut ? 0.2 : 0.35, cut });
				if (cut) this.burst((+ev[1] + +ev[3]) / 2, (+ev[2] + +ev[4]) / 2, '#fff3e0', 5, 5);
				break;
			}
			case 'snap':
				this.trapSnaps.push({ x: +ev[1], y: +ev[2], t: 0, life: TRAP_SNAP_LIFE });
				this.burst(+ev[1], +ev[2], '#bcaaa4', 8, 4);
				this.rings.push({ x: +ev[1], y: +ev[2], t: 0, life: 0.25, r0: 6, r1: 26, color: '#d7ccc8' });
				break;
			case 'brk':
				this.broken.add((ev[1] | 0) * 100003 + (ev[2] | 0));
				this.onEvent('brk', ev[1] | 0, ev[2] | 0);
				break;
			case 'item': {
				const type = ITEM_TYPES[ev[2] | 0];
				if (!(this.hasGroundPicks && type === 'magnet')) this.burst(+ev[3], +ev[4], type === 'rage' ? '#ff7043' : type === 'dew' ? '#80deea' : '#fff59d', 14, 6);
				this.onEvent('item', ev[1], type);
				break;
			}
			case 'open':
				this.burst(+ev[2], +ev[3], '#ffd54f', 26, 12);
				this.rings.push({ x: +ev[2], y: +ev[3], t: 0, life: 0.7, r0: 10, r1: 90, color: '#ffd54f' });
				break;
			case 'elite':
				this.onEvent('elite', ev[2] | 0);
				break;
			case 'blink':
				this.burst(+ev[1], +ev[2], '#b388ff', 12, 6);
				break;
			case 'peakw':
				if (PEAKS[ev[1]]) this.onEvent('peakw', PEAKS[ev[1]]);
				break;
			case 'slotStart':
			case 'slotEnd': {
				if (this.ruleset !== 'pve') break;
				const id = ev[1], route = SHORT_ROUTES[id], hunt = SLOT_HUNTS.find(h => h.id === id);
				if (ev[0] === 'slotStart') {
					// Маршрут и охота занимают плашку под часами. Центр остаётся для босса.
					if (SLOT_NOTICE[id]) this.onEvent('slotStart', SLOT_NOTICE[id], undefined, !!ev[2]);
				} else if (route) this.onEvent('routeEnd', route, ev[2]);
				else if (hunt) this.onEvent('evte', hunt, ev[2]);
				break;
			}
			case 'routeStart':
			case 'routeEnd':
				if (this.ruleset==='living' && ROUTES[ev[1]]) this.onEvent(ev[0],ROUTES[ev[1]],ev[2]);
				break;
			case 'evt':
				if (this.eventDefs[ev[1]]) {
					this.shake = Math.max(this.shake, 4);
					this.onEvent('evt', this.eventDefs[ev[1]], ev[2] | 0);
				}
				break;
			case 'evte':
				if (this.eventDefs[ev[1]]) this.onEvent('evte', this.eventDefs[ev[1]], ev[2] | 0);
				break;
			case 'altar':
				this.onEvent('altar', ev[1], ev[2] | 0);
				break;
			case 'peak':
				if (!PEAKS[ev[1]]) break;
				this.shake = Math.max(this.shake, 8);
				this.onEvent('peak', PEAKS[ev[1]]);
				break;
			case 'pring':
				this.rings.push({ x: +ev[1], y: +ev[2], t: 0, life: 1.6, r0: +ev[3] || 420, r1: 90, color: '#b388ff' });
				break;
			case 'dawn':
				if (this.hold > 0) this.dawnPending = ev[1] | 0;
				else this.startDawn(ev[1] | 0);
				break;
			case 'outposts':
				this.onEvent('outposts', ev[1], ev[2]);
				break;
			case 'finw':
				this.onEvent('finw');
				break;
			case 'fin':
				if ((ev[1] | 0) !== 4) this.shake = Math.max(this.shake, (ev[1] | 0) === 3 ? 14 : 8);
				this.onEvent('fin', ev[1] | 0, ev[2] | 0);
				break;
			case 'finph': // #42: the Lord roars into the next phase of the duel
				this.shake = Math.max(this.shake, 12);
				this.evoFlash = { color: (ev[1] | 0) >= 3 ? '#ff5252' : '#b388ff', t: 0 };
				this.onEvent('finph', ev[1] | 0, ev[5] | 0);
				break;
			case 'ray':
				this.evoFlash = { color: '#fff8e1', t: 0 };
				this.onEvent('ray', ev[1] | 0);
				break;
			case 'absorb': {
				// Dark threads from the horde to the middle of the ring (a sample of the enemies the client still shows).
				const pts = [];
				// The snapshot that carries the event already holds the Lord alone: take the last one with the horde in it.
				for (let i = this.snaps.length - 1; i >= 0 && !pts.length; i--) {
					const e = this.snaps[i].e;
					if (e.length <= E_STRIDE) continue;
					const step = Math.max(1, Math.ceil(e.length / E_STRIDE / 60)) * E_STRIDE;
					for (let j = 0; j + E_STRIDE <= e.length; j += step) pts.push(+e[j + 2], +e[j + 3]);
				}
				this.absorb = { t: 0, cx: +ev[2], cy: +ev[3], pts };
				this.shake = 16;
				this.onEvent('absorb', ev[1] | 0);
				break;
			}
			case 'lorddie': {
				const x = +ev[2], y = +ev[3];
				this.lordDie = { t: 0, x, y };
				this.hold = FINALE.killHold;
				this.shake = 0;
				this.evoFlash = { color: '#fff8e1', t: 0 };
				this.burst(x, y, '#fff8e1', 60, 30);
				this.burst(x, y, '#ffca28', 40, 22);
				this.rings.push({ x, y, t: 0, life: 1.2, r0: 20, r1: 420, color: '#ffe082' });
				this.onEvent('lorddie', ev[1]);
				break;
			}
			case 'inv': {
				const pt = this.playerPos(ev[1], { x: 0, y: 0 });
				if (pt) this.rings.push({ x: pt.x, y: pt.y, t: 0, life: 1.2, r0: +ev[2] || 430, r1: 120, color: '#ff5252', pid: ev[1] });
				if (ev[1] === this.me) this.onEvent('inv');
				break;
			}
		}
	}

	// Dawn: every enemy the client still shows goes up in golden fire. A Lord who lived to the dawn (no `lorddie`)
	// is not killed: he pales and falls apart into shades.
	startDawn(n) {
		this.dawn = { t: 0, n };
		this.shake = 18;
		const lord = ENEMY_TYPES.indexOf('boss');
		for (let i = this.snaps.length - 1; i >= 0; i--) {
			const e = this.snaps[i].e;
			if (!e.length) continue;
			for (let j = 0; j + E_STRIDE <= e.length; j += E_STRIDE) {
				if (e[j + 1] === lord && !this.lordDie) {
					this.burst(+e[j + 2], +e[j + 3], '#4a148c', 40, 26);
					this.burst(+e[j + 2], +e[j + 3], '#b39ddb', 20, 18);
				} else this.burst(+e[j + 2], +e[j + 3], j % 3 ? '#ffca28' : '#fff8e1', 3, 6);
			}
			break;
		}
		this.onEvent('dawn', this.lordDie ? 2 : 1);
	}

	get enemyFallLimit() { return FALL_LIMIT[this.visual.effects]; }

	// New visual settings; numbers already on screen that the new mode hides go away at once.
	setVisual(v) {
		this.visual = v;
		if (v.numbers !== 'all') this.numbers = this.numbers.filter((n) => v.numbers === 'crits' && n.crit);
	}

	burst(x, y, color, n, spread) {
		if (this.visual.effects === 'lite') n = Math.ceil(n / 4); // simplified effects: a quarter of the particles
		for (let i = 0; i < n && this.particles.length < MAX_PARTICLES; i++) {
			const a = Math.random() * Math.PI * 2;
			const s = 40 + Math.random() * (80 + spread * 4);
			this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: 0.35 + Math.random() * 0.35, color, size: 2 + Math.random() * 3 });
		}
	}

	updateEffects(dt) {
		compact(this.saltSparks, spark => spark.end > this.view.tm);
		compact(this.hordeFx, (fx) => (fx.t += dt) < fx.life);
		for (const [pid, events] of this.forgeFx) {
			compact(events, fx => (fx.age = Math.max(0, this.view.tm - fx.start)) < 1);
			if (!events.length) this.forgeFx.delete(pid);
		}
		this.shake = Math.max(0, this.shake - dt * 40);
		this.hurtFlash = Math.max(0, this.hurtFlash - dt * 3);
		if (this.dawn) this.dawn.t += dt;
		if (this.absorb && (this.absorb.t += dt) > 0.8) this.absorb = null;
		if (this.lordDie) this.lordDie.t += dt;
		compact(this.numbers, (n) => (n.t += dt) < 0.8);
		compact(this.enemyFalls, f => (f.t = f.born === undefined ? f.t + dt : Math.max(0, this.view.tm - f.born)) < f.life);
		compact(this.particles, (p) => {
			p.t += dt;
			p.x += p.vx * dt;
			p.y += p.vy * dt;
			p.vx *= 0.9;
			p.vy *= 0.9;
			return p.t < p.life;
		});
		for (const [pid, ram] of this.spearRams) if (this.view.tm - ram.start >= RAM_TURF_LIFE) this.spearRams.delete(pid);
		compact(this.zaps, z => (z.t = z.born === undefined ? z.t + dt : Math.max(0, this.view.tm - z.born)) < (z.born === undefined ? .25 : CHAIN_LIGHT_TIME));
		compact(this.coals, (c) => (c.t += dt) < COAL_LIFE);
		compact(this.arcs, (s) => (s.t += dt) < s.life);
		compact(this.rings, (r) => {
			r.t = r.born === undefined ? r.t + dt : Math.max(0, this.view.tm - r.born);
			return r.t < r.life;
		});
		compact(this.wireFx, (w) => (w.t += dt) < w.life);
		compact(this.trapSnaps, (w) => (w.t += dt) < w.life);
		compact(this.duoFx, f => (f.t = f.born === undefined ? f.t + dt : Math.max(0, this.view.tm - f.born)) < f.life);
		compact(this.coldWaves, (w) => (w.t += dt) < w.life);
		// Telegraphs count down the server's windups on the telegraph clock (teleClock); those added without it count
		// frame time, and the server stands still while paused.
		const tc = this.teleTm, tdt = this.frozen ? 0 : dt;
		if (tc !== null) compact(this.teleWait, ([list, item, tm]) => tc < tm || void list.push(item));
		const age = (w) => w.serverStart !== undefined ? (w.t = Math.max(0, this.hordeTime() - w.serverStart)) < w.life : (w.born === undefined ? (w.t += tdt) : (w.t = tc === null ? w.t : Math.max(0, tc - w.born))) < w.life;
		// Snapshot subtraction can leave a fraction of a nanosecond at the 330 ms boundary.
		if (this.itemFx.length) compact(this.itemFx, (z) => age(z) && z.life - z.t > 1e-9);
		compact(this.warns, age);
		compact(this.blines, age);
		if (this.spokes.length) compact(this.spokes, s => {
			if (s.born !== undefined && s.firstShot === undefined) this.syncFanWarning(s);
			// Projectile time can lead the rounded snapshot clock by a few milliseconds.
			if (s.life === FINALE.atk.fan.warn && this.view.tm >= s.firstShot) return false;
			return age(s) && s.life - s.t > 1e-9;
		});
		// Retain only the actor's pose through the rest between beats. Never
		// extend a warning, afterimage, moving hazard or contact effect.
		if (this.lordRecovery && !age(this.lordRecovery)) this.lordRecovery = null;
		if (this.lordCasts.length) compact(this.lordCasts, c => {
			const keep = age(c);
			if (c.t >= c.duration) {
				const life = poseLife(c, c.ev);
				const prev = this.lordRecovery;
				if (c.t < life && (!prev || c.born + life > prev.born + prev.life)) {
					this.lordRecovery = { ...c, life };
				}
			}
			return keep;
		});
		for (const l of [this.lordBands, this.lordCones, this.lordWhirls, this.lordDarks, this.lordLights, this.lordNight, this.lordTraps, this.lordChains, this.lordMarks]) compact(l, age);
		// A new gesture takes over immediately, even at a rounded snapshot boundary.
		if (this.lordPoses.length) compact(this.lordPoses, (p) => age(p) && p.life - p.t > 1e-9);
		compact(this.iceTrail, (p) => (p.t += dt) < ICE_TRAIL_LIFE);
		compact(this.fans, (f) => (f.t += dt) < 0.45);
		compact(this.cones, (c) => {
			if (c.born === undefined) return (c.t += dt) < RELIC_LANTERN.pulse;
			c.t = Math.max(0, this.view.tm - c.born);
			return this.view.tm < c.end;
		});
		compact(this.crescents, (c) => (c.t += dt) < 0.3);
		compact(this.reacts, (c) => (c.t += dt) < REACT_LIFE);
		compact(this.labels, (c) => (c.t += dt) < REACT_LABEL_LIFE);
		compact(this.steams, (c) => (c.t += dt) < c.life);
		compact(this.banners, (b) => (b.t += dt) < b.life);
		if (this.evoFlash && (this.evoFlash.t += dt) > 0.12) this.evoFlash = null;
		if (this.zk.size > 256 && this.view.b) {
			const live = new Set();
			const z = this.view.b.z;
			for (let i = 0; i + 4 <= z.length; i += 4) live.add(z[i]);
			for (const id of this.zk.keys()) if (!live.has(id)) this.zk.delete(id);
		}
		if (this.eliteAffix.size > 64 && this.view.b) {
			for (const id of this.eliteAffix.keys()) if (!this.view.b.eIdx.has(id)) this.eliteAffix.delete(id);
		}
	}
}

// Enemy at flat index i of the displayed rows, interpolated (or briefly extrapolated) from view.a.
// out.dx is the movement between the two snapshots (for facing).
export function lerpEnemy(view, i, out, rows = view.b.e) {
	const { a, b, et } = view;
	const bx = rows[i + 2], by = rows[i + 3];
	const j = a.eIdx.get(rows[i]);
	const ax = j === undefined ? bx : a.e[j + 2];
	const ay = j === undefined ? by : a.e[j + 3];
	const path = b.landingPaths?.get(rows[i]);
	if (path && a !== b && j !== undefined) {
		let x = ax, y = ay, at = a.tm;
		for (const [, hit, oldX, oldY, newX, newY] of path) {
			if (view.tm < hit) return positionBetween(out, x, y, oldX, oldY, at, hit, view.tm);
			x = newX; y = newY; at = hit;
		}
		return positionBetween(out, x, y, bx, by, at, b.tm, view.tm);
	}
	if (Math.abs(bx - ax) + Math.abs(by - ay) > Math.max(TELEPORT_DIST, TELEPORT_SPEED * (b.tm - a.tm))) {
		// Respawned on a new ring or reappeared after leaving the view: no slide across the map.
		out.x = bx;
		out.y = by;
		out.dx = 0;
		return out;
	}
	out.x = ax + (bx - ax) * et;
	out.y = ay + (by - ay) * et;
	out.dx = bx - ax;
	return out;
}

// До кадра «Обрыва» на месте исчезнувших целей ещё видны тела предыдущего снимка.
// Исходные строки и индексы остаются у обработчиков die и следующей дельты.
function prepareStormBreak(previous, snap, drops, players) {
	let missing;
	const keep = id => {
		const before = previous.eIdx.get(id), after = snap.eIdx.get(id);
		if (before === undefined) return;
		if (after === undefined) (missing ??= new Set()).add(id);
		else {
			const rows = snap.beforeBreakEnemies ??= snap.e.slice();
			rows[after + 4] = previous.e[before + 4];
			rows[after + 5] = previous.e[before + 5];
		}
	};
	if (snap.deathTimes) for (const id of snap.deathTimes.keys()) keep(id);
	for (const row of snap.p) {
		if (players.get(row[P.pid])?.hero !== 'herald') continue;
		const waves = row[P.arsenal]?.[8]?.[1];
		if (!Array.isArray(waves)) continue;
		for (const wave of waves) {
			if (!Array.isArray(wave) || !wave[6] || !Array.isArray(wave[5])) continue;
			for (const [, , at, id] of wave[5]) if (id !== undefined && at >= previous.tm * 100) keep(id);
		}
	}
	for (const ev of snap.fx) {
		if (ev?.[0] === 'zap' && ev.length >= 9) {
			keep(ev[7]);
			for (const id of ev[10] ?? []) keep(id);
			continue;
		}
		if (ev?.[0] === 'pathContact') {
			for (const id of ev[4]) keep(id);
			continue;
		}
		if (ev?.[0] === 'forgefx' && ev[2] === 1 && ev.length === 7 && Number.isFinite(ev[6])) keep(ev[5]);
		if (ev?.[0] !== 'forgefx' || ev[2] !== 74) continue;
		const hold = previous.pMap.get(ev[1])?.[P.arsenal]?.[9]?.[1];
		if (!hold) continue;
		for (let i = 1; i < hold.length; i++) {
			if (!snap.eIdx.has(hold[i])) (missing ??= new Set()).add(hold[i]);
		}
	}
	if (!missing) return;
	for (const id of missing) {
		const i = previous.eIdx.get(id);
		if (i !== undefined) (snap.beforeBreakEnemies ??= snap.e.slice()).push(...previous.e.slice(i, i + E_STRIDE));
	}
	if (!Array.isArray(drops)) return;
	const hidden = new Set();
	for (let i = 0; i + 1 < drops.length; i += 2) {
		if (missing.has(drops[i])) hidden.add(drops[i + 1]);
	}
	if (!hidden.size) return;
	snap.beforeBreakGems = [];
	for (let i = 0; i < snap.g.length; i += 4) {
		if (!hidden.has(snap.g[i])) snap.beforeBreakGems.push(...snap.g.slice(i, i + 4));
	}
}

function pushWindow(arr, v) {
	arr.push(v);
	if (arr.length > CLOCK_WINDOW) arr.shift();
}

function percentile(arr, q) {
	const s = arr.slice().sort((x, y) => x - y);
	return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))];
}

// In-place filter without allocating.
function compact(arr, keep) {
	let j = 0;
	for (let i = 0; i < arr.length; i++) if (keep(arr[i])) arr[j++] = arr[i];
	arr.length = j;
}

function jagged(x1, y1, x2, y2) {
	const pts = [x1, y1];
	const segs = 7;
	const dx = x2 - x1, dy = y2 - y1;
	const len = Math.hypot(dx, dy) || 1;
	const nx = -dy / len, ny = dx / len;
	for (let i = 1; i < segs; i++) {
		const k = i / segs;
		const off = (Math.random() - 0.5) * Math.min(40, len * 0.15);
		pts.push(x1 + dx * k + nx * off, y1 + dy * k + ny * off);
	}
	pts.push(x2, y2);
	return pts;
}

function positionBetween(out, x, y, bx, by, start, end, now) {
	const t = end > start ? Math.min(1, Math.max(0, (now - start) / (end - start))) : 1;
	out.x = x + (bx - x) * t;
	out.y = y + (by - y) * t;
	out.dx = bx - x;
	return out;
}
