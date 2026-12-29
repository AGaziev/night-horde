import { pathCard } from '../public/shared/weapon-paths.js';
import { BOSS_ITEMS } from '../public/shared/boss-items.js';
import { SHORT_ROUTES, SLOT_HUNTS } from '../public/shared/event-slots.js';
import { CARDS, arsenal } from '../public/shared/living.js';
import { ROUTES } from '../public/shared/living-routes.js';
import { WANDERERS, HUNTS } from '../public/shared/living-encounters.js';
import { smithyBuild, SMITHY_NAMES, SMITHY_GEAR, SMITHY_CURSED_WIN } from '../public/shared/smithy.js';
import { ITEM_DEFS, ITEM_STEPS } from '../public/shared/forge-items.js';
import { gearOf, getName } from '../public/shared/arsenal.js';
import { supportStats } from './support.js';
import { verbReport } from './hero-verbs.js';
import { compareDaily, dailyKey, dailyLabel } from '../public/shared/daily.js';
// Run telemetry and a bounded archive of completed runs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
	GAME_VERSION, HEROES, HERO_VERBS, ENEMIES, ENEMY_TYPES, weaponDef, enemyHpScale, enemyDmgScale, REACTIONS, RARITIES, modeOf,
	SPECIALS, EVENTS, EVENT_INDEX, ALTAR_DEALS, MAX_WEAPONS, MAX_PASSIVES, OVERCLOCKS, EMBERS, WEAPONS, PASSIVES, RELICS,
	DUOS, DUO_IDS, isRuleDuo,
} from '../public/shared/content.js';
import { hordeCardDef, hordeHitName, hordeSynergies } from '../public/shared/horde-content.js';

export const RUN_ID_RE = /^[A-Z0-9]{6}$/;
const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_JSON = 28 * 1024;
// #342: a trimmed offer list keeps duo cards and the parts of rule duos (their partner is not pulled early, so whether
// it was offered is the question); the list then ends with «…».
const RULE_DUO_PARTS = new Set(DUO_IDS.filter(isRuleDuo).flatMap((id) => DUOS[id].parts));
const offerToken = (tok) => tok.replace(/\*\d+$/, '').replace(/\d+$/, '');
const isDuoOffer = (tok) => {
	const id = offerToken(tok);
	return !tok.includes('~') && (DUOS[id] || RULE_DUO_PARTS.has(id));
};
export const trimOffered = (of) => {
	const all = of.split(','), keep = all.filter(isDuoOffer);
	return keep.length === all.length ? of : keep.length ? [...keep, '…'].join(',') : null;
};
const KEEP_RUNS = 30;
const ARCHIVE_LIMIT = 500;
const HISTORY_LIMIT = 20;
const LAST_HITS = 10; // seconds of hits kept to explain a down
const CROWD_R = 300; // enemies within this radius are counted at a down
const SHOOT_R = 600; // ranged enemies within this radius are counted at a down
const SHOOTERS = new Set(ENEMY_TYPES.flatMap((t, i) => (ENEMIES[t]?.shotDmg ? [i] : [])));
const BOSS_NEAR = 400; // a boss is «near» while an alive player is this close
// #328 connection telemetry. Wall-clock milliseconds: a pause is network time, not game time.
const PAUSE_MS = 1000; // a gap in the player's input longer than this counts as a pause
const STALL_MS = 500; // the server itself stood this long between ticks: no pause is charged to anybody
const RTT_FRESH_MS = 10_000; // an RTT older than this is not reported at a down
const RTT_KEEP = 120; // RTT samples kept per minute (a ping comes every 2 s)
const INPUT = new Set(['pos', 'dash', 'tug', 'use', 'mark']); // messages that carry the player's control
const intIn = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);
// A gap in the input ends: the longest one of the minute and pauses longer than PAUSE_MS.
const closeGap = (n, now) => {
	const gap = now - n.gapFrom;
	if (gap > n.gapMax) n.gapMax = gap;
	if (gap > PAUSE_MS) n.pauses++;
};
const newNet = () => ({ lastInput: null, gapFrom: null, rtt: null, rttAt: null, connectedAt: 0, datedRtt: false, rtts: [], late: 0, gapMax: 0, pauses: 0 });

const r1 = (v) => Math.round(v * 10) / 10;
const SRC_NAMES = {
	// #232 hero verbs; perk_* — older logs.
	...Object.fromEntries(Object.entries(HERO_VERBS).map(([id, v]) => ['verb_' + id, v.name])),
	perk_witch: 'Эхо атаки', perk_ranger: 'Бросок на ходу', perk_smith: 'Удар молота',
	perk_stormcaller: 'Разряд', perk_alchemist: 'Осадок', perk_spearmaiden: 'Прокол',
	burn: 'Поджог', ember: 'Уголёк', blast: 'Взрывы', cracker: 'Хлопушки', star: 'Падающая звезда', other: 'Прочее' };
const SPECIAL_IDS = Object.keys(SPECIALS);
const hunts = Object.fromEntries(HUNTS.map(hunt => [hunt.id, hunt]));
const routes = Object.fromEntries(Object.values(ROUTES).map(d=>[d.id,{name:d.name,done:['Время вышло','Каждому '+d.reward]}]));
const slotEvents = {
	...Object.fromEntries(SLOT_HUNTS.map(h => [h.id, h])),
	...Object.fromEntries(Object.values(SHORT_ROUTES).map(r => [r.id, {name: r.name, done: ['Время вышло', 'Каждому ' + r.reward]}])),
	star: {name: 'Звездопад', done: ['Осколки остались на земле', 'Отряд собрал осколки']},
};
const eventDefinition = e => (e.scheduled ? slotEvents[e.id] : null) ?? EVENTS[EVENT_INDEX[e.id]] ?? hunts[e.id] ?? routes[e.id];
const PASSIVE_OR_WEAPON = (id) => weaponDef(id)?.name ?? PASSIVES[id]?.name ?? id;
export const srcName = (id) => SRC_NAMES[id] ?? (id.startsWith('r_') && REACTIONS[id.slice(2)] ? `Реакция «${REACTIONS[id.slice(2)].name}»` : null) ?? weaponDef(id)?.name ?? id;
const livingSources = new Map(Object.entries(arsenal).map(([hero, [name]]) => [HEROES[hero].weapon, name]));
const sourceTitle = (id, living) => living && livingSources.has(id) ? livingSources.get(id) : srcName(id);
const livingStrikes = {
	crosscut:'перекрестие', comet:'комета', shears:'ножницы', undertow:'сходящиеся кольца', trident:'трезубец',
	eclipse:'затмение', clock:'часовая стрелка', hammer:'молот', crown:'корона', guillotine:'гильотина',
};
const livingSourcesByHit = Object.fromEntries(Object.keys(livingStrikes).map(id => ['boss:'+id,id]));
export const enemyName = (key) => {
	const [type, how] = key.split(':');
	if (type === 'horde') return hordeHitName(how); // #155: the director's weapon, not a bare «horde»
	if (type === 'event') return EVENTS[EVENT_INDEX[how]]?.name ?? how;
	const base = type === 'outpost' ? 'Охрана аванпоста' : type === 'caravan' ? 'Охрана каравана' : type === 'elite' ? 'Элита' : ENEMIES[type]?.name ?? WANDERERS[type]?.name ?? hunts[type]?.name ?? type;
	if (livingSourcesByHit[key]) return base+' ('+livingStrikes[how]+')';
	return how === 'shot' ? `${base} (выстрел)` : how === 'blast' ? `${base} (взрыв)` : how === 'dash' ? `${base} (рывок)` : how === 'wave' ? `${base} (волна)` : base;
};
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
export const newRunId = () => Array.from(crypto.randomBytes(6), (b) => ID_CHARS[b % ID_CHARS.length]).join('');
export const enemyKey = (e) => e.champion?.id ?? e.def?.id ?? ENEMY_TYPES[e.type] ?? 'enemy';
// Card rarity counters per player: offered on screen and taken, index = rarity.
const newRar = () => ({ seen: [0, 0, 0, 0], took: [0, 0, 0, 0] });
// v21 finale: what hit a player during the fight with the Lord — his wave, shots, charge, darkness (#42), touch, or anything
// else on the field ('adds': the packs before v43, now only leftovers such as a late puddle).
const FIN_CLOSE = 250, FIN_WALL = 40;
// #208 «Полночный вальс»: ebb, flood, bow, shot (fan and whirl), pincer, dark (its pool), dash (three steps), slap, night.
const FIN_SRC = { ...livingSourcesByHit, 'boss:wave': 'wave', 'boss:shot': 'shot', 'boss:dash': 'dash', 'boss:zone': 'zone', 'boss:guards': 'guards', 'boss:ebb': 'ebb', 'boss:flood': 'flood',
	'boss:bow': 'bow', 'boss:whirl:shot': 'shot', 'boss:pincer': 'pincer', 'boss:dark': 'dark', 'boss:slap': 'slap', 'boss:night': 'night',
	'boss:trap': 'trap', 'boss:chain': 'chain', 'boss:mark': 'mark', boss: 'contact' };
const finSrc = (from) => FIN_SRC[from] ?? 'adds';
// #208: which strike of the waltz a hit came from (the needles of «Веер» and «Вихрь» apart), for `finale.hit`.
const FIN_HIT = { ...livingSourcesByHit, 'boss:guards': 'guards', 'boss:ebb': 'ebb', 'boss:flood': 'flood', 'boss:bow': 'bow', 'boss:shot': 'fan', 'boss:whirl:shot': 'whirl', 'boss:pincer': 'pincer',
	'boss:dark': 'dark', 'boss:dash': 'steps', 'boss:slap': 'slap', 'boss:night': 'midnight', 'boss:trap': 'trap', 'boss:chain': 'chain', 'boss:mark': 'mark' };
const finTaken = () => ({ wave: 0, shot: 0, dash: 0, zone: 0, guards: 0, ebb: 0, flood: 0, bow: 0, pincer: 0, dark: 0, slap: 0, night: 0, trap: 0, chain: 0, mark: 0, contact: 0, adds: 0 });
const FIN_TAKEN = { ...livingStrikes, wave: 'волна', shot: 'иглы', dash: 'рывок', zone: 'тьма', guards: 'створ', ebb: 'отлив', flood: 'прилив', bow: 'поклон', pincer: 'клещи',
	dark: 'остаток тьмы', slap: 'отмашка', night: 'полночь', trap: 'капкан', chain: 'цепь', mark: 'метка', contact: 'касание', adds: 'прочее' };
const FIN_ATK = { ...livingStrikes, wave: 'волна', ring: 'иглы', charge: 'рывок', zone: 'тьма', guards: 'створ', ebb: 'отлив', flood: 'прилив', bow: 'поклон', fan: 'веер',
	whirl: 'вихрь', pincer: 'клещи', steps: 'три шага', slap: 'отмашка', midnight: 'полночь', trap: 'капкан', chain: 'цепь', mark: 'метка', double: 'двойник' };
const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v)]));

export class RunLog {
	constructor(room) {
		this.id = newRunId();
		this.startedAt = Date.now();
		this.clock = () => performance.now(); // #328: tests put a manual clock here
		this.minutes = [];
		this.nextSample = 60;
		this.acc = { taken: 0, downs: 0, kills: 0, dealt: 0 };
		this.p = new Map();
		this.bosses = [];
		this.peaks = [];
		this.events = [];
		this.fogXp = 0; // #234: xp of the gems dropped by enemies killed inside «Красный туман» (already doubled)
		this.left = []; // [time, players before, after]
		this.fin = null; // v21 finale section, see finStart()
		// v18 specials: spawned / killed / shots fired, damage blocked by the shield; damage to players comes from `taken`.
		this.specials = Object.fromEntries(SPECIAL_IDS.map((id) => [id, { spawned: 0, killed: 0, shots: 0, blocked: 0, first: null }]));
		for (const h of room.heroes.values()) this.addHero(h);
	}

	// #9: a latecomer gets the same entry as those who started; its catch-up picks are logged from the draft on.
	addHero(h) {
		this.p.set(h.pid, {
			pid: h.pid, name: h.name, hero: h.hero, picks: [], reforges: [], duos: [], evos: [], taken: {}, downs: [], ups: [],
			minHp: h.maxHp, minHpT: 0, rar: newRar(),
			// v15: per-minute hp [end, min, max] and weapon dps, recent hits, down details, declined new weapons.
			hpMin: [], minuteMin: h.hp, dps: [], lastDmgBy: {}, hits: [], deaths: [], declinedW: 0, declinedLonely: 0, drops: [],
			// v20: overclock offers (per weapon, both variants count once) / taken, banished cards, when the 6 + 4 slots filled up.
			ovr: { seen: 0, took: [] }, bans: [], slotsFullT: null,
			relics: [], saves: [], // #40: relics taken (kept after a totem is spent) and totem saves [time, source]
			net: newNet(), netMin: [], // #328: connection state and per-minute rows (see netFormat)
			dashNo: {}, // #398: refused dash requests by reason (see dashRefusal in mobility.js)
		});
	}

	// Метки отчётов округлены до целых миллисекунд на клиенте.
	reconnect(pid, at) {
		const n = this.p.get(pid)?.net;
		if (!n) return;
		n.connectedAt = Math.floor(at);
		n.rtt = n.rttAt = null;
		n.datedRtt = false;
	}

	// #328: the server waits for the hero's control stream (15 Hz `pos`) only in these states; mirrors onPos().
	static expecting(room, h) {
		return room.state === 'play' && !room.frozen && h.st === 0 && !h.offline && !h.trap && !h.dash;
	}

	// #328: every message of a player in the run. Input closes a pause in the control stream; a ping carries the RTT
	// the client measured and how many of its pings went unanswered. Pure observation: nothing in the room changes.
	heard(room, h, msg) {
		const n = this.p.get(h.pid)?.net;
		if (!n) return;
		const now = this.clock();
		if (INPUT.has(msg.t)) {
			if (n.gapFrom !== null && RunLog.expecting(room, h)) closeGap(n, now);
			n.gapFrom = n.lastInput = now;
		} else if (msg.t === 'ping') {
			const rtt = intIn(msg.rtt, 60_000), late = intIn(msg.late, 100);
			if (rtt !== null) {
				const at = intIn(msg.rttAt, now);
				const legacy = msg.rttAt === undefined && msg.rttAge === undefined;
				if (at !== null && at >= n.connectedAt && (!n.datedRtt || at >= n.rttAt)) {
					n.rtt = rtt;
					n.rttAt = at;
					n.datedRtt = true;
				} else if (legacy && !n.datedRtt) {
					n.rtt = rtt;
					n.rttAt = now;
				}
				if (n.rtts.length < RTT_KEEP) n.rtts.push(rtt);
			}
			if (late !== null && late > n.late) n.late = late;
		}
	}

	// #398: a dash request the server turned down, by reason (offer, pause, cooldown, trap, down, dashing, late…).
	dashRefused(h, reason) {
		const p = this.p.get(h.pid);
		if (p) p.dashNo[reason] = (p.dashNo[reason] ?? 0) + 1;
	}

	// #328: every server tick, frozen ones included. While the client legitimately sends no input (a pause, an own
	// offer, down, caught, dashing, offline) the gap starts over; a stall of the server itself is nobody's pause.
	netTick(room) {
		const now = this.clock();
		const stalled = this.netAt !== undefined && now - this.netAt > STALL_MS;
		this.netAt = now;
		for (const h of room.heroes.values()) {
			const n = this.p.get(h.pid)?.net;
			if (n && (stalled || n.gapFrom === null || !RunLog.expecting(room, h))) n.gapFrom = now;
		}
	}

	tick(room) {
		const dt = room.time - (this.lastT ?? room.time);
		this.lastT = room.time;
		if (dt > 0) for (const e of room.bosses ?? []) {
			const b = this.bosses.find((x) => x.group === e.group);
			if (!b || b.killedAt !== null || b.nearMark === room.time) continue;
			for (const h of room.heroes.values()) {
				if (h.st === 0 && (h.x - e.x) ** 2 + (h.y - e.y) ** 2 < BOSS_NEAR * BOSS_NEAR) {
					b.near += dt;
					b.nearMark = room.time; // twin halves count once per tick
					break;
				}
			}
		}
		const F = this.fin;
		if (F?.lord && dt > 0) {
			const f = room.fin, L = f.lord;
			let n = 0;
			for (const e of room.enemies) if (!e.dead) n++;
			if (n > F.load.enemiesMax) F.load.enemiesMax = n;
			if (!L.dead) F.distT += dt;
			if (!L.dead && L.bonusT > room.time) F.window.sec += dt;
			for (const h of room.heroes.values()) {
				if (h.st !== 0) continue;
				if (!L.dead && (h.x - L.x) ** 2 + (h.y - L.y) ** 2 < FIN_CLOSE * FIN_CLOSE) F.close[h.name] = (F.close[h.name] ?? 0) + dt;
				if (!L.dead) {
					// #208: the mean distance to him, and the seconds a hero stood inside the gold ring of his open heart.
					F.dist[h.name] = (F.dist[h.name] ?? 0) + Math.hypot(h.x - L.x, h.y - L.y) * dt;
					if (L.bonusT > room.time && (!L.bonusR || (h.x - L.x) ** 2 + (h.y - L.y) ** 2 <= L.bonusR * L.bonusR)) F.window.near[h.name] = (F.window.near[h.name] ?? 0) + dt;
				}
				if (Math.hypot(h.x - f.cx, h.y - f.cy) > f.r - FIN_WALL) F.wall[h.name] = (F.wall[h.name] ?? 0) + dt;
			}
		}
		if (room.time < this.nextSample) return;
		this.sample(room);
		this.nextSample += 60;
	}

	sample(room) {
		const heroes = [...room.heroes.values()];
		const dealt = heroes.reduce((s, h) => s + h.dmg, 0);
		const alive = heroes.filter((h) => h.st !== 1).length;
		this.minutes.push({
			m: this.minutes.length + 1, enemies: room.enemies.length, hpMul: r1(enemyHpScale(room.nt ?? room.time, room.heroes.size)),
			dmgMul: Math.round(enemyDmgScale(room.nt ?? room.time, room.heroes.size) * 100) / 100, alive, lvl: heroes.map((h) => h.level),
			taken: Math.round(this.acc.taken), downs: this.acc.downs, kills: room.kills - this.acc.kills,
			dps: Math.round((dealt - this.acc.dealt) / 60), maxHp: heroes.length ? Math.round(heroes.reduce((s, h) => s + h.maxHp, 0) / heroes.length) : 0,
		});
		this.acc = { taken: 0, downs: 0, kills: room.kills, dealt };
		for (const h of heroes) {
			const p = this.p.get(h.pid);
			if (!p) continue;
			p.hpMin.push([Math.round(h.hp), Math.round(Math.max(0, p.minuteMin)), h.maxHp]);
			p.minuteMin = h.hp;
			const row = {};
			for (const [id, v] of Object.entries(h.dmgBy)) {
				const d = Math.round((v - (p.lastDmgBy[id] ?? 0)) / 60);
				if (d >= 1) row[id] = d;
			}
			p.dps.push(row);
			p.lastDmgBy = { ...h.dmgBy };
			const n = p.net;
			if (!n) continue;
			// A pause still open at the minute's end shows in this minute's longest gap (and counts when it closes).
			const open = n.gapFrom !== null && RunLog.expecting(room, h) ? this.clock() - n.gapFrom : 0;
			p.netMin.push(netRow(n, open));
			n.rtts = [];
			n.late = n.gapMax = n.pauses = 0;
		}
	}

	// act: 'pick' | 'skip' | 'reroll' | 'ban'; offer: the cards that were on screen. Overclock cards are `weapon~variant`.
	choice(room, h, act, card, offer) {
		const p = this.p.get(h.pid);
		if (!p) return;
		const cid = (c) => (c.kind === 'ovr' ? `${c.id}~${c.v}` : c.id);
		const of = (offer ?? []).map((c) => (c.level > 1 ? `${c.id}${c.level}` : cid(c)) + (c.rar > 0 ? `*${c.rar}` : '')).join(',');
		p.ovr.seen += new Set((offer ?? []).filter((c) => c.kind === 'ovr').map((c) => c.id)).size;
		if (act === 'pick' && card?.kind === 'ovr') p.ovr.took.push([r1(room.time), cid(card)]);
		if (act === 'ban' && card) p.bans.push([r1(room.time), cid(card)]);
		for (const c of offer ?? []) if (c.rar !== undefined) p.rar.seen[c.rar]++;
		if (card?.rar !== undefined && (!room.isLiving || act === 'pick')) p.rar.took[card.rar]++;
		const newW = (offer ?? []).some((c) => c.kind === 'weapon' && (c.from ?? c.level - 1) === 0);
		if (newW && act !== 'reroll' && !(card?.kind === 'weapon' && (card.from ?? card.level - 1) === 0)) {
			p.declinedW++;
			if (h.weapons.size < 2) p.declinedLonely++;
		}
		const e = [r1(room.time), h.level, act];
		if (card) e.push(cid(card), card.kind, card.level, card.rar ?? null);
		if (of) e.push(of);
		p.picks.push(e);
	}

	// After a pick is applied: the moment all weapon and artifact slots are taken for the first time.
	picked(room, h) {
		const p = this.p.get(h.pid);
		if (p && p.slotsFullT === null && h.weapons.size >= MAX_WEAPONS && h.passives.size >= MAX_PASSIVES) p.slotsFullT = r1(room.time);
	}

	reforged(room, h, source, result) {
		this.p.get(h.pid)?.reforges.push({ at: r1(room.time), source, ...result });
	}

	fused(room, h, kind, id) {
		this.p.get(h.pid)?.[kind === 'evo' ? 'evos' : 'duos'].push([r1(room.time), id]);
	}

	// #147: the parts' dps right before a fusion and the duo's dps over the next 20 s (null before = no data yet).
	duoGain(room, h, id, before, after) {
		const p = this.p.get(h.pid);
		if (p) (p.duoGain ??= []).push([r1(room.time), id, before, after]);
	}

	hurt(room, h, amount, from, fanDodgers) {
		const p = this.p.get(h.pid);
		if (!p || amount <= 0) return;
		this.acc.taken += amount;
		p.taken[from] = (p.taken[from] ?? 0) + amount;
		p.hits.push([room.time, from, amount]);
		while (p.hits.length && p.hits[0][0] < room.time - LAST_HITS) p.hits.shift();
		if (h.hp < p.minuteMin) p.minuteMin = h.hp;
		if (h.hp > 0 && h.hp < p.minHp) {
			p.minHp = h.hp;
			p.minHpT = room.time;
		}
		if (this.fin?.lord) {
			const source = finSrc(from);
			this.fin.taken[source] = (this.fin.taken[source] ?? 0) + amount;
			// #208: a hit counts only when it took hp — after armour, shields, the totem and the cloak (hurt() is not
			// called for a blocked one).
			const kind = FIN_HIT[from];
			if (kind && (!fanDodgers || fanDodgers.delete(h.pid))) this.fin.hit[kind] = (this.fin.hit[kind] ?? 0) + 1;
		}
		if (h.hp <= 0) this.down(room, h, from);
	}

	// --- v21 finale: prelude, the fight, rage, packs, tick time ---
	finStart(room) {
		this.fin = {
			pre: r1(room.time), at: null, fight: room.finPlan?.fight ?? 0, ring: [room.fin.cx, room.fin.cy, room.fin.r1], players: room.heroes.size,
			lord: null, lordHp: 0, absorbed: 0, rageAt: null, rayAt: null, revived: 0, close: {}, wall: {},
			taken: finTaken(), downs: {}, downsBy: { ...finTaken(), offline: 0 },
			// #208: strikes of the waltz — who stood in the way (exposed) and who was hit, combos, windows, crashes, nights.
			exposed: {}, hit: {}, combos: 0, crash: 0, midnight: 0, lastWaltz: null, downsPh: [0, 0, 0],
			// #208 wave 2: «Капкан» — caught, how each ended (escaped / freed by an ally / rusted / fell) and seconds held;
			// «Рассветная метка» stacks earned.
			trap: { caught: 0, escaped: 0, freed: 0, rust: 0, down: 0, secs: 0, freedBy: {} }, dawn: 0,
			window: { sec: 0, near: {} }, dist: {}, distT: 0,
			// #42: no packs any more — kept at zero so the reports read old and new logs alike.
			adds: { pulses: 0, spawned: 0, killed: 0 }, phases: [], atk: {}, load: { enemiesMax: 0, tickMs: 0, tickAvg: 0, ticks: 0 },
		};
	}

	finFight(room, lord, absorbed) {
		const F = this.fin;
		if (!F) return;
		F.at = r1(room.time);
		F.lord = lord;
		F.lordHp = Math.round(lord.maxHp);
		F.absorbed = absorbed;
		F.players = room.heroes.size;
	}

	finRage(room) {
		if (this.fin?.lord) this.fin.rageAt = r1(room.time - room.fin.fightAt);
	}

	// v23: the ray of dawn — second of the fight and heroes lifted.
	finRay(room, revived) {
		if (!this.fin?.lord) return;
		this.fin.rayAt = r1(room.time - room.fin.fightAt);
		this.fin.revived = revived;
	}

	// #42: second of the fight each duel phase began at, and how often each attack came.
	finPhase(room, phase) {
		if (this.fin?.lord) this.fin.phases.push([phase, r1(room.time - room.fin.fightAt)]);
	}

	finAttack(kind) {
		if (this.fin?.lord) this.fin.atk[kind] = (this.fin.atk[kind] ?? 0) + 1;
	}

	// #208: heroes standing in a strike's way when it was warned, and heroes it hit (a dodge = exposed − hit).
	finExposed(kind, n) {
		if (this.fin?.lord) this.fin.exposed[kind] = (this.fin.exposed[kind] ?? 0) + n;
	}

	finCombo() {
		if (this.fin?.lord) this.fin.combos++;
	}

	finTrap(how, secs = 0, by = null) {
		const T = this.fin?.lord && this.fin.trap;
		if (!T) return;
		T[how] = (T[how] ?? 0) + 1;
		if (by) T.freedBy[by.name] = (T.freedBy[by.name] ?? 0) + 1;
		if (how !== 'caught') T.secs = Math.round((T.secs + secs) * 10) / 10;
	}

	finDawn() {
		if (this.fin?.lord) this.fin.dawn++;
	}

	finCrash() {
		if (this.fin?.lord) this.fin.crash++;
	}

	finMidnight() {
		if (this.fin?.lord) this.fin.midnight++;
	}

	finLastWaltz(room) {
		if (this.fin?.lord) this.fin.lastWaltz = r1(room.time - room.fin.fightAt);
	}

	finTick(ms) {
		const L = this.fin?.load;
		if (!L) return;
		if (ms > L.tickMs) L.tickMs = ms;
		L.tickAvg += ms;
		L.ticks++;
	}

	bossAbsorbed(room, e) {
		const b = this.bosses.find((x) => x.group === e.group);
		if (b && b.killedAt === null) b.absorbed = true;
	}

	// В истории предметы остаются в порядке первого получения.
	relic(room, h, id) {
		const p = this.p.get(h.pid);
		if (p && !p.relics.includes(id)) p.relics.push(id);
	}

	// #151 wave 2: a full belt swapped an item (the old one dropped) / a dropped item picked up by an ally.
	relicSwap(room, h, drop, id) {
		const p = this.p.get(h.pid);
		if (p) (p.relicSwaps ??= []).push([r1(room.time), drop, id]);
	}

	relicGift(room, owner, taker, id) {
		const p = this.p.get(owner.pid);
		if (p) (p.relicGifts ??= []).push([r1(room.time), id, taker.pid]);
		this.relic(room, taker, id);
	}

	save(room, h, from) {
		this.p.get(h.pid)?.saves.push([r1(room.time), from]);
	}

	// #155: what downed this hero — the finishing source and the top three of the last `secs` seconds, by name.
	downReport(room, h, from, secs = 5) {
		const by = {};
		for (const [t, k, v] of this.p.get(h.pid)?.hits ?? []) if (t >= room.time - secs) by[k] = (by[k] ?? 0) + v;
		const top = Object.entries(by).sort((a, b) => b[1] - a[1]);
		// The finishing source is always listed, even when it only took the last few points.
		const keep = top.slice(0, 3);
		if (by[from] && !keep.some(([k]) => k === from)) keep[2] = [from, by[from]];
		return { cause: enemyName(from), sources: keep.map(([k, v]) => [enemyName(k), Math.round(v)]) };
	}

	// A down: by a hit (from hurt) or without one (v19: dropped connection, from = 'offline').
	down(room, h, from) {
		const p = this.p.get(h.pid);
		if (!p) return;
		this.acc.downs++;
		p.downs.push([r1(room.time), from]);
		const last = {};
		for (const [, k, v] of p.hits) last[k] = (last[k] ?? 0) + v;
		let crowd = 0, shooters = 0;
		for (const e of room.enemies) {
			if (e.dead) continue;
			const d2 = (e.x - h.x) ** 2 + (e.y - h.y) ** 2;
			if (d2 < CROWD_R * CROWD_R) crowd++;
			if (d2 < SHOOT_R * SHOOT_R && SHOOTERS.has(e.type)) shooters++;
		}
		// #328: a pause the down cut short still counts (its start is valid: netTick restarts it while no input is due).
		const now = this.clock();
		if (p.net?.gapFrom != null) {
			closeGap(p.net, now);
			p.net.gapFrom = now;
		}
		p.deaths.push({
			t: r1(room.time), from, crowd, shooters, peak: room.peak?.name ?? null, lvl: h.level, maxHp: h.maxHp,
			last10: Object.fromEntries(Object.entries(last).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v)])),
			weapons: [...h.weapons].map(([id, w]) => `${id}${w.lvl}`),
			// #328: the last fresh RTT (ms) and seconds since the player's last input; null = unknown.
			...netAtDown(p.net, now),
		});
		const pk = this.peaks[this.peaks.length - 1];
		if (pk && pk.end === null) pk.downs++;
		const kind = from.split(':')[0];
		if (this.fin?.lord) {
			this.fin.downs[h.name] = (this.fin.downs[h.name] ?? 0) + 1;
			const source = from === 'offline' ? 'offline' : finSrc(from);
			this.fin.downsBy[source] = (this.fin.downsBy[source] ?? 0) + 1;
			const ph = room.fin?.phase;
			if (ph >= 1 && ph <= 3) this.fin.downsPh[ph - 1]++;
		}
		for (const b of this.bosses) {
			if (b.killedAt !== null || b.absorbed) continue;
			b.downs[h.name] = (b.downs[h.name] ?? 0) + 1;
			if (kind === b.type || (b.type === 'twin' && kind === 'twinhalf')) b.downsByBoss++;
		}
	}

	bossSpawn(room, e) {
		this.bosses.push({ type: enemyKey(e), name: e.def.name, group: e.group, at: r1(room.time), hp: Math.round(e.maxHp), killedAt: null, sec: null, downs: {}, downsByBoss: 0, dmg: 0, near: 0, by: {},
			// #199: sized by the team's damage on the previous boss (BOSS_POWER), not by the group curve.
			...(e.powerSized ? { power: true } : {}) });
	}

	// Damage players dealt to a boss (both twin halves count to the same boss), per player name.
	bossHit(room, e, dmg, h) {
		const b = this.bosses.find((x) => x.group === e.group);
		if (!b || b.killedAt !== null || dmg <= 0) return;
		b.dmg += dmg;
		if (h) b.by[h.name] = (b.by[h.name] ?? 0) + dmg;
	}

	bossKilled(room, e) {
		const b = this.bosses.find((x) => x.group === e.group);
		if (!b || b.killedAt !== null) return;
		b.killedAt = r1(room.time);
		b.sec = r1(room.time - b.at);
	}

	// Peaks: start, end and counters (spawned ring, burned at dawn); downs land on the active peak.
	peakStart(room, def) {
		this.peaks.push({ id: def.id, name: def.name, at: r1(room.time), end: null, downs: 0 });
	}

	peakEnd(room, def) {
		const p = this.peaks.find((x) => x.id === def.id && x.end === null);
		if (p) p.end = r1(room.time);
	}

	peakNote(room, key, n) {
		const p = this.peaks[this.peaks.length - 1];
		if (p) p[key] = (p[key] ?? 0) + n;
	}

	// Health lost outside hurt() (the altar's price) still counts for the minute's minimum.
	hpDrop(h) {
		const p = this.p.get(h.pid);
		if (p && h.hp < p.minuteMin) p.minuteMin = h.hp;
	}

	// v19: connection drops and returns mid-run ([from, back|null] per player), group size changes when a player leaves.
	offline(room, h, off) {
		const p = this.p.get(h.pid);
		if (!p) return;
		if (off) p.drops.push([r1(room.time), null]);
		else if (p.drops.length && p.drops[p.drops.length - 1][1] === null) p.drops[p.drops.length - 1][1] = r1(room.time);
	}

	groupChange(room, from, to) {
		this.left.push([r1(room.time), from, to]);
	}

	special(room, e, key, n = 1) {
		const S = this.specials[enemyKey(e)];
		if (!S) return;
		S[key] += n;
		if (key === 'spawned' && S.first === null) S.first = r1(room.time);
	}

	// One finished Wave 4 event: {id, name, at, end, res, ...details}; res indexes EVENTS[i].done.
	event(room, ev) {
		this.events.push(ev);
	}

	fog(room, xp) {
		this.fogXp += xp;
	}

	up(room, h) {
		this.p.get(h.pid)?.ups.push(r1(room.time));
	}

	card(room, log) {
		return log && !room.isHorde ? resultsCard(log, room.heroes, this.p) : null;
	}

	build(room, win) {
		if (room.time - (this.nextSample - 60) >= 5) this.sample(room);
		const players = [...(room.resultHeroes?.() ?? room.heroes).values()].map((h) => {
			const p = this.p.get(h.pid) ?? { picks: [], reforges: [], duos: [], evos: [], taken: {}, downs: [], ups: [], minHp: h.hp, minHpT: 0, rar: newRar(), ovr: { seen: 0, took: [] }, bans: [], slotsFullT: null };
			// Share of embers among the cards taken in the last third of the run.
			const late = p.picks.filter((e) => e[2] === 'pick' && e[0] >= room.runLength * (2 / 3));
			const lateEmb = late.filter((e) => e[4] === 'ember').length;
			const total = Object.values(h.dmgBy).reduce((s, v) => s + v, 0) || 1;
			const dmgBy = Object.entries(h.dmgBy).filter(([, v]) => v >= 1).sort((a, b) => b[1] - a[1])
				.map(([id, v]) => ({ id, name: sourceTitle(id, room.isLiving), dmg: Math.round(v), pct: r1((v / total) * 100) }));
			const taken = Object.fromEntries(Object.entries(p.taken).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v)]));
			return {
				pid: h.pid, name: h.name, hero: h.hero, heroName: HEROES[h.hero]?.name ?? h.hero, level: h.level,
				kills: h.kills, dmg: Math.round(h.dmg), dmgBy, ...(h.verb ? { verb: verbReport(room, h) } : {}), support: supportStats(h), supportDamage: Math.round(h.supportDamage), taken, takenTotal: Math.round(Object.values(p.taken).reduce((s, v) => s + v, 0)),
				downs: p.downs, ups: p.ups, minHp: Math.round(Math.max(0, p.minHp)), minHpAt: r1(p.minHpT), maxHp: h.maxHp,
				duos: p.duos, ...(p.duoGain ? { duoGain: p.duoGain } : {}), evos: p.evos, rarity: p.rar,
				...(room.isLiving ? { living:h.build, best:h.livingBest, gold:h.gold, goldOffers:h.goldOffers } : room.isHorde ? {} : { ach: room.runAchievements?.(h, win) }),
				hpByMin: p.hpMin, dpsByMin: p.dps, netByMin: p.netMin ?? [], net: netTotal(p.netMin ?? [], p.net), deaths: p.deaths, drops: p.drops ?? [],
				...(Object.keys(p.dashNo ?? {}).length ? { dashRefused: { ...p.dashNo } } : {}), declinedNewWeapon: p.declinedW, declinedNewWeaponLonely: p.declinedLonely,
				...(h.smithy ? { smithyRewards: h.smithyRewards, smithyKills: h.smithyKills } : {}),
				...(h.bossItems?.log.length ? { bossItems: h.bossItems.log } : {}),
				...(h.vitals ? { vitals: { shown: { ...h.vitals.shown }, bandage: h.vitals.healed } } : {}), // #677 offered against taken
				build: {
					...(h.smithy ? { smithy: smithyBuild(h.smithy) } : {}),
					weapons: [...h.weapons].map(([id, w]) => `${id}${w.lvl}`),
					passives: [...h.passives].map(([id, l]) => `${id}${l}`),
					embers: { ...h.embers },
					ovr: [...h.weapons].filter(([, w]) => w.oc).map(([id, w]) => `${id}~${w.oc}`),
					relics: [...(p.relics ?? [])],
				},
				saves: p.saves ?? [],
				uses: { ...(h.relicUses ?? {}) }, // #151: activations of the active item
				...(p.relicSwaps?.length ? { relicSwaps: p.relicSwaps } : {}), ...(p.relicGifts?.length ? { relicGifts: p.relicGifts } : {}),
				ovr: { seen: p.ovr.seen, took: p.ovr.took }, bans: p.bans, slotsFullAt: p.slotsFullT,
				late: { picks: late.length, embers: lateEmb, emberShare: late.length ? Math.round((lateEmb / late.length) * 100) : null },
				picks: p.picks, reforges: p.reforges ?? [],
			};
		});
		let finale = null;
		if (this.fin) {
			const { lord, load, pre, ...F } = this.fin;
			const res = room.finaleResult?.() ?? null;
			const names = new Map(players.map((p) => [p.pid, p.name]));
			finale = {
				pre, ...F, close: Object.fromEntries(Object.entries(F.close).map(([k, v]) => [k, r1(v)])), wall: Object.fromEntries(Object.entries(F.wall).map(([k, v]) => [k, r1(v)])),
				window: { sec: r1(F.window.sec), near: Object.fromEntries(Object.entries(F.window.near).map(([k, v]) => [k, r1(v)])) },
				dist: Object.fromEntries(Object.entries(F.dist).map(([k, v]) => [k, F.distT ? Math.round(v / F.distT) : 0])), distT: undefined,
				taken: round(F.taken),
				killedAt: res?.killedAt ?? null, sec: res?.sec ?? null, hpLeft: res?.hpLeft ?? null, grade: room.grade ?? 0, lastHit: res?.lastHit ?? null,
				by: lord ? Object.fromEntries([...lord.by].map(([pid, d]) => [names.get(pid) ?? pid, Math.round(d)])) : {},
				load: { enemiesMax: load.enemiesMax, tickMs: Math.round(load.tickMs * 100) / 100, tickAvg: load.ticks ? Math.round((load.tickAvg / load.ticks) * 100) / 100 : 0 },
			};
		}
		const activeEvent = room.events?.active;
		const log = {
			v: GAME_VERSION, id: this.id, at: new Date(this.startedAt).toISOString(), players: players.length,
			daily: room.daily ?? null,
			ruleset: room.ruleset ?? 'pve', directorPid: room.directorPid ?? null,
			...(room.isLiving ? { ranked:false } : room.isHorde ? { ranked: false, directorWin: !win, reason: room.resultReason,
				director: {
					name: room.members.get(room.directorPid)?.name ?? room.runDirectorName ?? '', levels: { ...room.horde.levels },
					build: room.horde.snapshotBuild(), rank: room.horde.rank, choicesPending: room.horde.choicesPending,
					picks: room.horde.picks.map((p) => ({ ...p, time: r1(p.time) })), rerolls: room.horde.rerolls,
					rerollHistory: room.horde.rerollHistory.map((p) => ({ ...p, time: r1(p.time) })),
					synergies: hordeSynergies(room.horde.build).map((s) => s.id),
				} } : {}),
			mode: room.mode ?? 'night', map: room.runMap ?? null, runLength: room.runLength, win, grade: room.grade ?? (win ? 1 : 0), time: r1(room.time), kills: room.kills,
			pickFormat: '[time, level, pick|skip|reroll|ban, id, kind, level, rarity, offered]; offered: id+level, *rarity if not common; overclock: weapon~variant; a list ending with … was trimmed to duos and rule-duo parts',
			hpFormat: 'hpByMin: [hp at the minute end, min hp in the minute, max hp]; dpsByMin: {weapon: damage per second} per minute',
			netFormat: 'netByMin: [rtt median ms, rtt max ms, late pings, longest input gap s, input pauses > 1 s] per minute; rtt and late are measured by the client (null = no data); deaths[].rtt ms, deaths[].sinceIn s',
			summary: [], minutes: this.minutes, peaks: this.peaks, team: players,
			bosses: this.bosses.map(({ group, nearMark, ...b }) => ({
				...b, dmg: Math.round(b.dmg), near: r1(b.near), dps: b.near > 0 ? r1(b.dmg / b.near) : 0,
				by: Object.fromEntries(Object.entries(b.by).map(([k, v]) => [k, Math.round(v)])),
			})),
			reactions: { ...(room.reactN ?? {}) },
			// У прерванного тумана end и res остаются null.
			events: activeEvent?.id === 'fog' ? [...this.events, { ...activeEvent.log }] : this.events,
			...(room.mapFinds ? { finds: room.mapFinds.journal() } : {}),
			fogXp: Math.round(this.fogXp),
			// #156 «Хвост кометы»: xp collected from hot gems, from cooled ones, and left (swallowed by the Lord or on the ground).
			xp: { hot: Math.round(room.xpHot ?? 0), cool: Math.round(room.xpCool ?? 0),
				left: Math.round((room.gems ?? []).reduce((s, g) => s + g.xp, 0) * (room.xpMul ?? 1)) },
			left: this.left,
			finale,
			specials: Object.fromEntries(Object.entries(this.specials).map(([id, S]) => {
				const hit = {};
				for (const p of players) for (const [k, v] of Object.entries(p.taken)) if (k.split(':')[0] === id) hit[k] = (hit[k] ?? 0) + v;
				return [id, { ...S, blocked: Math.round(S.blocked), dmgToPlayers: Object.values(hit).reduce((a, b) => a + b, 0), hit }];
			})),
		};
		log.rarity = { seen: [0, 0, 0, 0], took: [0, 0, 0, 0] };
		for (const p of players) for (const k of ['seen', 'took']) p.rarity[k].forEach((n, i) => { log.rarity[k][i] += n; });
		log.summary = summarize(log);
		// Keep the copyable log small: offered-card lists go first (#342: duos and rule-duo parts stay), then pick history.
		if (JSON.stringify(log).length > MAX_JSON) {
			for (const p of log.team) for (const e of p.picks) {
				if (typeof e[e.length - 1] !== 'string' || e.length <= 3 || !e[e.length - 1].includes(',')) continue;
				const kept = trimOffered(e[e.length - 1]);
				if (kept) e[e.length - 1] = kept;
				else e.pop();
			}
		}
		if (JSON.stringify(log).length > MAX_JSON) {
			for (const p of log.team) p.picks = p.picks.filter((e) =>
				e[2] !== 'pick' || e[4] !== 'passive' || e[7]?.split(',').some(isDuoOffer));
		}
		if (JSON.stringify(log).length > MAX_JSON) for (const p of log.team) p.dpsByMin = p.dpsByMin.filter((_, i) => i % 3 === 2 || i === p.dpsByMin.length - 1);
		// #328: quiet minutes go last; the totals in `net` stay.
		if (JSON.stringify(log).length > MAX_JSON) for (const p of log.team) p.netByMin = p.netByMin.map((row) => (row[2] || row[4] ? row : null));
		return log;
	}
}

// #328: connection at a down — RTT only when measured recently, seconds since the last input.
function netAtDown(n, now) {
	if (!n) return {};
	return {
		rtt: n.rttAt !== null && now - n.rttAt <= RTT_FRESH_MS ? n.rtt : null,
		sinceIn: n.lastInput !== null ? Math.round((now - n.lastInput) / 10) / 100 : null,
	};
}

function netRow(n, open = 0) {
	const rtts = [...n.rtts].sort((a, b) => a - b);
	return [rtts[(rtts.length - 1) >> 1] ?? null, rtts.at(-1) ?? null, n.late,
		r1(Math.max(n.gapMax, open) / 1000), n.pauses];
}

function netTotal(rows, pending) {
	// Учтём остаток в итоге связи, даже если он слишком короток для минутного среза.
	if (pending) rows = [...rows, netRow(pending)];
	const med = [], max = [];
	let late = 0, pauses = 0, gapMax = 0;
	for (const row of rows) {
		if (!row) continue;
		if (row[0] !== null) med.push(row[0]);
		if (row[1] !== null) max.push(row[1]);
		late = Math.max(late, row[2]);
		gapMax = Math.max(gapMax, row[3]);
		pauses += row[4];
	}
	med.sort((a, b) => a - b);
	return { rttMed: med.length ? med[(med.length - 1) >> 1] : null, rttMax: max.length ? Math.max(...max) : null, late, pauses, gapMax };
}

function eventOutcome(log, event, def) {
	if (event.scheduled && SHORT_ROUTES[event.id] && event.res === 1 && log.team.some(t => t.build?.smithy?.paths)) return 'Маршрут пройден';
	if (event.id === 'fog' && event.res === null) return 'Забег закончился во время тумана';
	if (log.team[0]?.build?.smithy && event.id === 'cursed' && event.res === 1) return log.team[0].build.smithy.paths ? 'Испытание сундука пройдено' : SMITHY_CURSED_WIN;
	return def?.done?.[event.res];
}

// Для итогов считаем сам переход в лежачее состояние, а не все обрывы связи.
// Награды за боевые падения уже назначены. Тот же журнал доступен у архивных карточек.
function withOfflineFalls(card, log) {
	if (!card.group || !Array.isArray(card.players)) return card;
	let added = 0;
	const players = card.players.map(p => {
		const downs = log.team.find((t, i) => (t.pid ?? i + 1) === p?.pid)?.downs;
		if (!downs || downs.length <= p.downs || !downs.some(([, cause]) => cause === 'offline')) return p;
		added += downs.length - p.downs;
		return { ...p, downs: downs.length, downsAt: downs.map(([at]) => Math.round(at)) };
	});
	return added ? { ...card, players, group: { ...card.group, downs: card.group.downs + added } } : card;
}

// v23 results card (`over.card`): what the results screen and the shared card show, names resolved, small.
function resultsCard(log, heroes, telemetry) {
	const lordBy = log.finale?.by ?? {};
	const players = log.team.map((t, i) => {
		const h = heroes?.get(t.pid), p = telemetry?.get(t.pid);
		const downsAt = (t.downs ?? []).filter((d) => d[1] !== 'offline').map((d) => Math.round(d[0]));
		const liftedAt = (t.ups ?? []).map((at) => Math.round(at));
		const hpm = (p?.hpMin ?? t.hpByMin ?? []).map((x) => x[1]);
		const samples = p?.dps ?? t.dpsByMin ?? [];
		// Large legacy logs dropped some DPS rows. Only plot rows with an unambiguous minute.
		const dpm = samples.length === hpm.length
			? samples.map((row) => Object.entries(row).reduce((sum, [key, value]) => sum + (key.startsWith('r_') ? 0 : value), 0))
			: [];
		const embers = Object.values(t.build?.embers ?? {}).reduce((s, n) => s + n, 0);
		const takenTop = Object.entries(t.taken ?? {}).slice(0, 3).map(([k, v]) => [enemyName(k), v]);
		const hit = h?.bestHit ?? [0, null, 0];
		return {
			pid: t.pid ?? i + 1, name: t.name, hero: t.hero, heroName: t.heroName ?? HEROES[t.hero]?.name ?? t.hero,
			level: t.level, kills: t.kills, dmg: t.dmg, maxHp: t.maxHp, verb: t.verb?.line ?? null, // #232
			...(t.build?.smithy ? { smithy: t.build.smithy } : {}),
			...(t.bossItems ? { bossItems: t.bossItems.map(([, id]) => [BOSS_ITEMS[id].cell, BOSS_ITEMS[id].name]) } : {}),
			weapons: (t.dmgBy ?? []).slice(0, 8).map((d) => [d.name, d.dmg, d.pct]),
			// #151: items carried at the end (taken ones, a spent totem too) with the active item's uses: [icon, name, uses].
			items: (t.build?.relics ?? []).map((id) => [RELICS[id]?.icon ?? '', RELICS[id]?.name ?? id, t.uses?.[id] ?? 0]),
			supportDamage: Math.round(h?.supportDamage ?? t.supportDamage ?? 0),
			support: h ? supportStats(h) : (t.support ?? supportStats()),
			taken: t.takenTotal ?? 0, takenTop, revives: t.ach?.revives ?? 0,
			// Downs by enemies (a dropped connection is counted apart), when they fell and when allies lifted them.
			downs: downsAt.length, downsAt,
			lifted: liftedAt.length, liftedAt, drops: t.drops?.length ?? 0,
			state: h ? (h.offline ? 'offline' : h.st === 1 ? 'down' : 'alive') : null, minHp: t.minHp,
			bestHit: hit[0] > 0 ? [Math.round(hit[0]), sourceTitle(hit[1] ?? 'other', log.ruleset === 'living'), r1(hit[2])] : null,
			streak: h && h.bestStreak[0] > 0 ? [h.bestStreak[0], r1(h.bestStreak[1])] : null,
			fused: [...(t.evos ?? []).map(([at, id]) => [at, weaponDef(id)?.name ?? id, 'evo']), ...(t.duos ?? []).map(([at, id]) => [at, weaponDef(id)?.name ?? id, 'duo'])].sort((a, b) => a[0] - b[0]),
			ovr: (t.ovr?.took ?? []).map(([at, s]) => { const [id, v] = s.split('~'); return [at, `${WEAPONS[id]?.name ?? id} — «${OVERCLOCKS[id]?.[v - 1]?.name ?? v}»`]; }),
			embers,
			dpm, hpm,
			lord: Math.round(lordBy[t.name] ?? 0),
		};
	});
	const top = players.flatMap((p) => p.weapons.slice(0, 1).map((w) => ({ name: p.name, weapon: w[0], dmg: w[1], pct: w[2] }))).sort((a, b) => b.dmg - a.dmg)[0] ?? null;
	const F = log.finale;
	return withOfflineFalls({
		id: log.id, v: log.v, daily: log.daily ?? null, mode: log.mode, len: log.runLength, time: log.time, win: log.win, grade: log.grade ?? (log.win ? 1 : 0), kills: log.kills,
		players, top, awards: awards(players, log),
		group: { downs: players.reduce((s, p) => s + p.downs, 0), lifted: players.reduce((s, p) => s + p.lifted, 0), revives: players.reduce((s, p) => s + p.revives, 0) },
		fin: F && F.at != null ? { at: F.at, lordHp: F.lordHp, sec: F.sec, hpLeft: F.hpLeft, grade: F.grade, lastHit: F.lastHit, rageAt: F.rageAt, rayAt: F.rayAt ?? null, revived: F.revived } : null,
		bosses: (log.bosses ?? []).map((b) => [b.name, b.at, b.sec ?? null, !!b.absorbed]),
		// [name, at, outcome, ok]: ok is null for single-outcome events (fog), else res 1 is the good one.
		fogXp: Math.round(log.fogXp ?? 0),
		xp: log.xp ? [log.xp.hot, log.xp.cool, log.xp.left] : null,
		events: (log.events ?? []).map((e) => {
			const D = eventDefinition(e);
			return [D?.name ?? e.id, e.at, eventOutcome(log, e, D) ?? '', (D?.done?.length ?? 0) < 2 ? null : e.res === 1];
		}),
	}, log);
}

// Short human summary in Russian on top of the log.
export function summarize(log) {
	const out = [], living = log.ruleset === 'living';
	const outcome = log.grade === 2 ? `победа, Владыка повержен на ${mmss(log.time)}` : log.win ? `победа на ${mmss(log.time)}` : `группа пала на ${mmss(log.time)}`;
	const len = log.runLength ?? modeOf(log.mode).seconds;
	if (log.ruleset === 'horde') {
		const reasons = { boss: 'герои победили босса', time: 'герои продержались 15 минут', wipe: 'орда повалила всех героев', 'director-left': 'полководец покинул игру', 'heroes-left': 'все герои покинули игру' };
		out.push(`Ночная орда ${log.v} · лог #${log.id} · Асимметричная орда (${mmss(len)}), без рейтинга · героев: ${log.players} · ${reasons[log.reason] ?? outcome} на ${mmss(log.time)} · убито ${log.kills}`);
		if (log.director?.name) out.push(`Полководец: ${log.director.name}`);
		if (log.director?.build) {
			const build = [];
			for (const [kind, key] of [['pack', 'packs'], ['weapon', 'weapons'], ['artifact', 'artifacts']]) {
				for (const [id, level] of Object.entries(log.director.build[key] ?? {})) build.push(`${hordeCardDef(kind, id)?.name ?? id} ${level}`);
			}
			out.push(`Сборка полководца: ${build.join(', ')}. Выборов сделано: ${log.director.picks?.length ?? 0}; накоплено: ${log.director.choicesPending ?? 0}.`);
		}
	} else out.push(`Ночная орда ${log.v} · лог #${log.id} · режим «${living ? 'Орда 2.0' : modeOf(log.mode).name}» (${mmss(len)}) · игроков: ${log.players} · ${outcome} · убито ${log.kills}`);
	if (log.daily) out.push(`${dailyLabel(log.daily)} · ${log.daily.description} Обычный прогресс не начисляется.`);
	const all = {};
	let tot = 0;
	for (const p of log.team) for (const d of p.dmgBy) { all[d.id] = (all[d.id] ?? 0) + d.dmg; tot += d.dmg; }
	const top = Object.entries(all).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, v]) => `${sourceTitle(id, living)} ${Math.round((v / (tot || 1)) * 100)}%`);
	if (top.length) out.push(`Топ-3 оружия по доле урона: ${top.join(', ')}`);
	const builds = log.team.filter(p => !p.build?.smithy).map((p) => (p.evos?.length ?? 0) + (p.duos?.length ?? 0));
	if (!living && builds.length) out.push(`Эволюций и связок за забег: ${builds.join(', ')} (в среднем ${r1(builds.reduce((a, b) => a + b, 0) / builds.length)})`);
	const rx = Object.entries(log.reactions ?? {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
	if (rx.length) out.push('Реакции: ' + rx.map(([k, n]) => `${REACTIONS[k]?.name ?? k} ×${n}`).join(', '));
	const hard = [], easy = [];
	for (const m of log.minutes) {
		const per = m.alive > 0 ? m.taken / Math.max(1, m.alive) / Math.max(1, m.maxHp) : 1;
		m.load = Math.round(per * 100);
		if (m.downs > 0 || per >= 0.5) hard.push(m.m);
		if (m.downs === 0 && per < 0.1) easy.push(m.m);
	}
	if (log.bosses?.length) {
		out.push('Боссы: ' + log.bosses.map((b) => {
			const dn = Object.values(b.downs).reduce((s, v) => s + v, 0);
			const res = b.sec !== null ? `убит за ${Math.round(b.sec)} с` : b.absorbed ? 'поглощён Владыкой' : `не убит (снято ${Math.round(((b.dmg ?? 0) / (b.hp || 1)) * 100)}% из ${b.hp})`;
			const near = b.near ? `, рядом ${Math.round(b.near)} с, урон по нему ${b.dps}/с` : '';
			return `${b.name} (${mmss(b.at)}) — ${res}${near}${dn ? `, падений ${dn}` : ''}`;
		}).join('; '));
	}
	if (log.rarity && !log.team[0]?.build?.smithy) {
		const line = (arr) => RARITIES.map((R, i) => `${R.name.toLowerCase()} ${arr[i]}`).join(', ');
		if (living) out.push(`Выбор из троек · предложено ${line(log.rarity.seen)} · взято ${line(log.rarity.took)}`);
		else out.push(`Редкость карточек: выпало ${line(log.rarity.seen)}; взято ${line(log.rarity.took)}.`);
	}
	if (log.peaks?.length) {
		out.push('Пики: ' + log.peaks.map((p) => {
			const extra = [p.spawned ? `теней ${p.spawned}` : '', p.burned ? `сгорело ${p.burned}` : '', p.downs ? `падений ${p.downs}` : ''].filter(Boolean);
			return `${p.name} (${mmss(p.at)})${extra.length ? ' — ' + extra.join(', ') : ''}`;
		}).join('; '));
	}
	const sp = Object.entries(log.specials ?? {}).filter(([, S]) => S.spawned > 0);
	if (sp.length) {
		out.push('Новые враги: ' + sp.map(([id, S]) => {
			const extra = [S.shots ? `выстрелов ${S.shots}` : '', S.blocked ? `щит поглотил ${S.blocked}` : ''].filter(Boolean);
			return `${ENEMIES[id].name} (с ${mmss(S.first)}) — появилось ${S.spawned}, убито ${S.killed}, урон по игрокам ${S.dmgToPlayers}${extra.length ? ', ' + extra.join(', ') : ''}`;
		}).join('; '));
	}
	if (log.xp && (log.xp.hot || log.xp.cool || log.xp.left)) {
		const { hot, cool, left } = log.xp, all = hot + cool + left || 1, pc = (v) => Math.round((v / all) * 100);
		out.push(`Опыт: горячим ${hot} (${pc(hot)}%), остывшим ${cool} (${pc(cool)}%), остался в ночи ${left} (${pc(left)}%)`);
	}
	if (log.events?.length) {
		out.push('События: ' + log.events.map((e) => {
			const D = eventDefinition(e);
			const det = [
				e.id === 'star' && e.hit !== undefined ? `задело врагов ${e.hit}, игроков ${e.hurt}` : '',
				e.id === 'fog' ? `убито в тумане ${e.kills}` : '',
				e.id === 'altar' ? `«${ALTAR_DEALS.find((d) => d.id === e.deal)?.name}»${e.took?.length ? `, приняли: ${e.took.join(', ')}` : ''}` : '',
				e.id === 'cursed' && e.opened !== undefined ? `открыл ${e.by} на ${mmss(e.opened)}, волна ${e.wave}` : '',
				e.id === 'streak' ? `${e.kills}/${e.goal}` : '',
			].filter(Boolean);
			return `${D?.name ?? e.id} (${mmss(e.at)}) — ${eventOutcome(log, e, D) ?? e.res}${det.length ? ' (' + det.join('; ') + ')' : ''}`;
		}).join('; '));
	}
	const F = log.finale;
	if (F && F.at === null) out.push(`Финал: кольцо сомкнулось на ${mmss(F.pre)}, до Владыки не дожили.`);
	else if (F) {
		const tot = Object.values(F.by).reduce((s, v) => s + v, 0) || 1;
		const by = Object.entries(F.by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round((v / tot) * 100)}%`).join(', ');
		const close = Object.entries(F.close).map(([k, v]) => `${k} ${Math.round(v)} с`).join(', ');
		const wall = Object.entries(F.wall).filter(([, v]) => v >= 5).map(([k, v]) => `${k} ${Math.round(v)} с`).join(', ');
		const dn = Object.values(F.downs).reduce((s, v) => s + v, 0);
		const head = F.grade === 2 ? `Владыка повержен за ${Math.round(F.sec)} с${F.lastHit ? `, последний удар — ${F.lastHit}` : ''}`
			: F.grade === 1 ? `дожили, у Владыки осталось ${Math.round(F.hpLeft * 100)}%`
			: `группа пала на ${Math.round(F.sec)}-й секунде боя, Владыке оставалось ${Math.round(F.hpLeft * 100)}%`;
		const parts = [
			F.phases?.length ? `фазы: ${F.phases.map(([p, t]) => `${p}-я на ${Math.round(t)}-й`).join(', ')}` : 'фаза 1 до конца',
			F.atk && Object.keys(F.atk).length ? `атаки: ${Object.entries(F.atk).map(([k, v]) => `${FIN_ATK[k] ?? k} ${v}`).join(', ')}` : '', `падений ${dn}`, F.rayAt !== null && F.rayAt !== undefined ? `луч рассвета на ${Math.round(F.rayAt)}-й, поднято ${F.revived}` : '',
			by ? `по Владыке: ${by}` : '', close ? `вплотную: ${close}` : '', wall ? `у стены: ${wall}` : '',
			`урон по игрокам: ${Object.entries(F.taken).filter(([k, v]) => v > 0 || ['contact', 'adds'].includes(k)).map(([k, v]) => `${FIN_TAKEN[k] ?? k} ${v}`).join(', ')}`,
			// #208: the waltz — combos, dodges (exposed → hit), windows, crashes, nights, the last waltz.
			F.exposed && Object.keys(F.exposed).length ? `увороты: ${Object.entries(F.exposed).map(([k, v]) => `${FIN_ATK[k] ?? k} ${k === 'guards' ? F.guards.marks.length : v - (F.hit?.[k] ?? 0)}/${v}`).join(', ')}` : '',
			F.trap?.caught ? `капкан: пойман ${F.trap.caught}, вырвался ${F.trap.escaped}, освобождён ${F.trap.freed}, распался ${F.trap.rust}, пал ${F.trap.down}` : '',
			F.dawn ? `рассветных меток ${F.dawn}` : '',
			F.combos ? `связок ${F.combos}, окно ${Math.round(F.window?.sec ?? 0)} с, о стену ${F.crash ?? 0}, полночь ${F.midnight ?? 0}${F.lastWaltz !== null && F.lastWaltz !== undefined ? `, последний вальс на ${Math.round(F.lastWaltz)}-й` : ''}` : '',
			`поглощено ${F.absorbed}`,
		].filter(Boolean);
		out.push(`Финал (${mmss(F.at)}, здоровье Владыки ${F.lordHp}): ${head}; ${parts.join('; ')}.`);
		if (Object.values(F.taken).reduce((s, v) => s + v, 0) === 0 && F.grade > 0) out.push('Финал прошёл без урона по игрокам — слишком легко.');
	}
	const drops = log.team.filter((p) => p.drops?.length).map((p) => `${p.name} ${p.drops.map(([a, b]) => `${mmss(a)}–${b === null ? 'не вернулся' : mmss(b)}`).join(', ')}`);
	if (drops.length) out.push(`Обрывы связи: ${drops.join('; ')}`);
	// #328: only when the player's input paused; old logs have no `net`.
	const net = log.team.filter((p) => p.net?.pauses > 0).map((p) => {
		const n = p.net, ping = n.rttMed !== null ? `пинг медиана ${n.rttMed} мс / макс ${n.rttMax} мс` : 'пинг неизвестен';
		return `${p.name} — ${ping}, паузы ввода ${n.pauses} (макс ${n.gapMax} с)${n.late ? `, без ответа сервера до ${n.late} пингов подряд` : ''}`;
	});
	if (net.length) out.push(`Связь: ${net.join('; ')}`);
	if (log.left?.length) out.push('Состав менялся: ' + log.left.map(([t, a, b]) => `${a} → ${b} на ${mmss(t)}`).join(', '));
	const calm = longestRun(log.minutes.filter((m) => m.m > 1 && easy.includes(m.m)).map((m) => m.m));
	out.push(calm && calm[1] - calm[0] + 1 >= 3
		? `Легко на минутах ${calm[0]}–${calm[1]}: урон по группе меньше 10% здоровья в минуту и без падений.`
		: 'Затяжного «легко» не было.');
	out.push(hard.length ? `Тяжело на минутах: ${hard.join(', ')} (падения или ≥50% здоровья урона за минуту).` : 'Тяжёлых минут не было: никто не терял половину здоровья за минуту.');
	for (const p of log.team) {
		const fav = p.dmgBy.slice(0, 2).map((d) => `${d.name} ${Math.round(d.pct)}%`).join(', ');
		const hit = Object.keys(p.taken)[0];
		out.push(`${p.name} — ${p.heroName}, ур. ${p.level}, урон ${p.dmg}${fav ? ` (${fav})` : ''}, падений ${p.downs.length}, мин. здоровье ${p.minHp}/${p.maxHp}${hit ? `, больше всего бьёт: ${enemyName(hit)}` : ''}`);
		out.push(...playerLines(p, living));
	}
	return out;
}

// #437: the two-award cap narrows the eligible pool, not the comparison for the title.
function damageTitle(players, pid, teamSize = players?.length) {
	const comparable = Array.isArray(players) && players.length > 1 && players.length === teamSize
		&& players.every((p) => Number.isFinite(p?.dmg) && p.dmg >= 0);
	if (!comparable || pid == null) return 'За урон';
	const recipient = players.find((p) => p.pid === pid);
	const leader = recipient && players.every((p) => p === recipient || (p.pid !== pid && p.dmg < recipient.dmg));
	return leader ? 'Главный калибр' : 'За урон';
}

const rescueText = (n) => `помог поднять союзника ${n} ${plural(n, 'раз', 'раза', 'раз')}`;

// v23: playful titles for the results card, in priority order. Group titles go to the single best one (a tie gives
// nobody); in a group a player holds at most two, the next title goes to the best of the rest, so the titles spread.
// Solo gets the personal ones it earned.
// Each: {id, icon, title, pid, name, text}.
export function awards(players, log) {
	const group = players.length > 1;
	const cand = [];
	const per = new Map();
	const free = (p) => !group || (per.get(p.pid) ?? 0) < 2;
	const best = (key, min = 1) => {
		const pool = players.filter(free);
		const v = pool.map((p) => key(p));
		const m = Math.max(...v);
		if (!(m >= min) || v.filter((x) => x === m).length > 1) return null;
		return pool[v.indexOf(m)];
	};
	const add = (id, icon, title, p, text) => {
		if (!p || !free(p)) return;
		per.set(p.pid, (per.get(p.pid) ?? 0) + 1);
		cand.push({ id, icon, title, pid: p.pid, name: p.name, text: text(p) });
	};
	if (log.finale?.lastHit) add('lord', '👑', 'Убийца Владыки', players.find((p) => p.name === log.finale.lastHit), () => 'последний удар по Владыке');
	// #208 wave 2: whoever broke the most chains of «Капкан» off his allies.
	const broke = log.finale?.trap?.freedBy ?? {};
	if (group) add('chain', '⛓', 'Цепи разбиты', best((p) => broke[p.name] ?? 0), (p) => `союзников из капкана: ${broke[p.name]}`);
	add('rescuer', '✚', 'Спасатель', best((p) => p.revives), (p) => rescueText(p.revives));
	if (group) {
		add('kills', '☠', 'Больше всех убийств', best((p) => p.kills), (p) => `${fmtNum(p.kills)} ${plural(p.kills, 'враг', 'врага', 'врагов')}`);
		const damage = best((p) => p.dmg);
		if (damage) add('dmg', '⚔', damageTitle(players, damage.pid), damage, (p) => `${fmtNum(p.dmg)} урона`);
		add('tank', '🛡', 'Танк', best((p) => p.taken, 100), (p) => `принял ${fmtNum(p.taken)} урона`);
	}
	// No scratch: never fell, never dropped under 30% health, and took the least (a group) or under three full healths (solo).
	const clean = players.filter((p) => p.downs === 0 && p.drops === 0 && p.minHp >= p.maxHp * 0.3 && free(p));
	if (clean.length) {
		const c = clean.reduce((a, b) => (b.taken < a.taken ? b : a));
		const tank = cand.find((a) => a.id === 'tank');
		if ((group ? clean.filter((p) => p.taken === c.taken).length === 1 : c.taken < c.maxHp * 3) && tank?.pid !== c.pid) {
			add('clean', '✨', 'Ни царапины', c, (p) => (p.taken ? `без падений, принято всего ${fmtNum(p.taken)} урона` : 'ни одного удара'));
		}
	}
	add('hit', '💥', 'Тяжёлая рука', best((p) => p.bestHit?.[0] ?? 0), (p) => `${fmtNum(p.bestHit[0])} за удар (${p.bestHit[1]})`);
	add('streak', '🔥', 'Неудержимый', best((p) => p.streak?.[0] ?? 0, 20), (p) => `${p.streak[0]} ${plural(p.streak[0], 'убийство', 'убийства', 'убийств')} за 10 с`);
	add('embers', '♦', 'Коллекционер углей', best((p) => p.embers, 3), (p) => `${p.embers} ${plural(p.embers, 'уголь', 'угля', 'углей')}`);
	if (group) add('phoenix', '🐦', 'Феникс', best((p) => p.downs, 2), (p) => `падал и вставал ${p.downs} ${plural(p.downs, 'раз', 'раза', 'раз')}`);
	return cand;
}

export const plural = (n, one, few, many) => {
	const a = Math.abs(n) % 100, b = a % 10;
	return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
};
const fmtNum = (n) => String(Math.round(n ?? 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');

// Longest run of consecutive minute numbers as [from, to], or null.
function longestRun(ms) {
	let best = null, from = null;
	for (let i = 0; i < ms.length; i++) {
		if (i === 0 || ms[i] !== ms[i - 1] + 1) from = ms[i];
		if (!best || ms[i] - from > best[1] - best[0]) best = [from, ms[i]];
	}
	return best;
}

// Why the player fell and what the build did: downs with the last 10 s, dps per weapon by minute, hp curve, declined weapons.
function playerLines(p, living) {
	const out = [];
	const pre = `  ${p.name}:`;
	for (const d of p.deaths ?? []) {
		const hits = Object.entries(d.last10).slice(0, 3).map(([k, v]) => `${enemyName(k)} ${v}`).join(', ');
		// #328: connection at the down, when known (old logs have neither field).
		const net = [d.rtt != null ? `пинг ${d.rtt} мс` : '', d.sinceIn >= 0.5 ? `ввод ${d.sinceIn} с назад` : ''].filter(Boolean).join(', ');
		out.push(`${pre} падение ${mmss(d.t)}${d.peak ? ` (пик «${d.peak}»)` : ''}: за 10 с били ${hits || '—'}; врагов в 300 px: ${d.crowd}, стрелков в 600 px: ${d.shooters ?? 0}; оружие ${d.weapons.join(' ')}${net ? `; связь: ${net}` : ''}`);
	}
	const rows = p.dpsByMin ?? [];
	if (rows.length) {
		const ids = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((id) => !id.startsWith('r_') && id !== 'other');
		const total = rows.map((r) => Object.values(r).reduce((a, b) => a + b, 0));
		out.push(`${pre} урон в секунду по минутам: всего ${total.join(' ')}`);
		const per = ids.map((id) => `${sourceTitle(id, living)} ${rows.map((r) => r[id] ?? 0).join(' ')}`);
		if (per.length) out.push(`${pre} по оружию: ${per.join('; ')}`);
		const dips = [];
		for (let i = 1; i < total.length; i++) if (total[i] < total[i - 1] * 0.75) dips.push(i + 1);
		if (dips.length) out.push(`${pre} провал урона на минутах: ${dips.join(', ')} (−25% и больше к прошлой минуте)`);
	}
	if (p.hpByMin?.length) out.push(`${pre} здоровье по минутам (мин. за минуту): ${p.hpByMin.map((x) => x[1]).join(' ')} из ${p.maxHp}`);
	const ovrName = (s) => { const [id, v] = s.split('~'); return v ? `${WEAPONS[id]?.name ?? id} — «${OVERCLOCKS[id]?.[v - 1]?.name ?? v}»` : PASSIVE_OR_WEAPON(id); };
	const smithy = p.build?.smithy;
	if (living) {
		const weapon = HEROES[p.hero]?.weapon;
		if (p.gold?.length) {
			const source = { boss: 'босс', caravan: 'караван', outposts: 'аванпосты' };
			const awards = p.gold.map(g => `${CARDS[g.id]?.name ?? g.id} (${source[g.source] ?? g.source}, ${mmss(g.at)})`);
			out.push(`${pre} Легендарные находки ×${awards.length} · ${awards.join(' · ')}`);
		}
		const cards = Object.entries(p.living ?? {}).map(([id, n]) => `${CARDS[id]?.name ?? id} ×${n}`);
		out.push([`${pre} ${arsenal[p.hero]?.[0] ?? weapon ?? p.heroName}`, ...cards].join(' · '));
	} else if (smithy?.paths) {
		const cards = smithy.picks.map(key => pathCard(key)?.title ?? getName(key, p.hero));
		out.push([`${pre} пути оружия · ступеней ${smithy.stage}`, ...cards].join(' · '));
	} else if (smithy?.levels) {
		const cards = Object.entries(gearOf(smithy.items)).map(([id, n]) => {
			const name = getName(id, p.hero);
			return n === 1 ? name : `${name} ×${n}`;
		});
		out.push([`${pre} кузня · взято ${smithy.stage} из ${p.level - 1}`, ...cards].join(' · '));
	} else if (smithy?.items) {
		const picks = smithy.items.map(id => ITEM_DEFS[id]?.name).filter(Boolean);
		const skipped = smithy.stage - smithy.items.length;
		if (skipped > 0) picks.push('пропусков ' + skipped);
		out.push(`${pre} кузня ${smithy.stage}/${ITEM_STEPS.length} · ${picks.join(' · ') || 'начало'}`);
	} else if (smithy) {
		const pair = smithy.pair.map(id => SMITHY_NAMES[id]).join(' → ');
		const changes = [pair, SMITHY_NAMES[smithy.technique], smithy.temper && 'закалка ' + SMITHY_NAMES[smithy.temper], SMITHY_NAMES[smithy.mastery]];
		const gear = smithy.gear.map(id => SMITHY_GEAR[id]?.name);
		out.push(`${pre} кузня ${smithy.stage}/5 · ${[...changes, ...gear].filter(Boolean).join(' · ') || 'начало'}`);
	} else if (p.ovr) {
		out.push(`${pre} разгоны: предложено ${p.ovr.seen}, взято ${p.ovr.took.length}${p.ovr.took.length ? ` (${p.ovr.took.map(([t, s]) => `${ovrName(s)} на ${mmss(t)}`).join(', ')})` : ''}; изгнано ${p.bans.length}${p.bans.length ? ` (${p.bans.map(([t, s]) => `${ovrName(s)} на ${mmss(t)}`).join(', ')})` : ''}`);
		out.push(`${pre} слоты 6 + 4 заполнены: ${p.slotsFullAt === null ? 'нет' : mmss(p.slotsFullAt)}; угли в последней трети забега: ${p.late.emberShare === null ? 'выборов не было' : `${p.late.embers} из ${p.late.picks} выборов (${p.late.emberShare}%)`}`);
	}
	const reforges = (p.reforges ?? []).filter(r => !r.fallback);
	if (reforges.length) out.push(`${pre} легендарные перековки: ${reforges.map(r => `${r.source === 'caravan' ? 'Караван: ' : ''}${r.name} ${r.from}→${r.to} (${r.bonus}) на ${mmss(r.at)}`).join('; ')}`);
	const fallbacks = (p.reforges ?? []).filter(r => r.source === 'caravan' && (r.fallback === 'reroll' || r.fallback === 'ember_dmg'));
	if (fallbacks.length) out.push(`${pre} награды каравана: ${fallbacks.map(r => r.fallback === 'ember_dmg'
		? `${EMBERS.ember_dmg.name}, ${EMBERS.ember_dmg.desc} на ${mmss(r.at)}`
		: `все подходящие предметы максимальны, +${r.amount} переброс на ${mmss(r.at)}`).join('; ')}`);
	if (p.build?.relics?.length) out.push(`${pre} предметы: ${p.build.relics.map((id) => `${RELICS[id]?.name ?? id}${p.uses?.[id] ? ` ×${p.uses[id]}` : ''}`).join(', ')}`);
	if (p.declinedNewWeapon) out.push(`${pre} отказался от нового оружия ${p.declinedNewWeapon} раз${p.declinedNewWeaponLonely ? ` (из них ${p.declinedNewWeaponLonely} — с одним оружием)` : ''}`);
	return out;
}

export function logText(log) {
	// Refresh old living summaries (including direct awards) only on the download copy.
	if (log.ruleset === 'living') {
		log = { ...log, minutes: (log.minutes ?? []).map(m => ({ ...m })) };
		log.summary = summarize(log);
	}
	return `${log.summary.join('\n')}\n\n${JSON.stringify(log)}`;
}

// Keep only recent full logs in memory. Participant IDs are archive metadata, separate from the public log.
export class RunStore {
	constructor() {
		this.runs = [];
		this.index = new Map();
		this.dailyBest = new Map();
		this.dailyDirty = false;
		this.dir = null;
	}

	remember(record) {
		const { log, uids } = record;
		this.runs = this.runs.filter((r) => r.log.id !== log.id);
		this.runs.unshift(record);
		this.runs.sort((a, b) => b.log.at.localeCompare(a.log.at));
		if (this.runs.length > KEEP_RUNS) this.runs.pop();
		const row = {
			id: log.id, at: log.at, v: log.v, mode: log.mode ?? 'night', win: log.win,
			ruleset: log.ruleset ?? 'pve',
			...(log.ruleset === 'living' ? { ranked:false } : log.ruleset === 'horde' ? { directorWin: !!log.directorWin, reason: log.reason, ranked: false } : {}),
			grade: log.grade ?? (log.win ? 1 : 0), time: log.time,
			...(log.daily ? { daily: log.daily, kills: log.kills ?? 0 } : {}),
			players: log.team.map(({ name, hero, level }) => ({ name, hero, level })),
		};
		// #113: index only participants' weapon IDs while the record is already in memory.
		// Pruning or replacing the entry drops its builds too. Never attach them to a public row.
		const builds = new Map();
		if (row.ruleset === 'pve' && !row.daily && record.builds && !Array.isArray(record.builds)) {
			for (const uid of uids) {
				if (typeof uid !== 'string' && typeof uid !== 'number') continue;
				const ids = record.builds[uid];
				if (Array.isArray(ids)) builds.set(String(uid), ids.filter((id) => typeof id === 'string'));
			}
		}
		this.index.set(log.id, { row, uids, builds });
		this.rememberDaily(row, uids);
	}

	add(log, uids = [], card = null, builds = null) {
		const record = { log, uids: [...new Set(uids)], card, ...(builds ? { builds } : {}) };
		this.remember(record);
		try {
			if (this.dir) this.write(record);
			if (this.dailyDirty) this.writeDaily();
			this.prune();
		} catch (e) {
			console.error('run archive write:', e.code ?? e.message);
		}
	}

	get(id) {
		return this.getRecord(id)?.log ?? null;
	}

	// #18: base weapons a portal user had in their last `n` ordinary runs (archive metadata, never public).
	recentWeapons(uid, n) {
		const out = new Set();
		const key = String(uid);
		let seen = 0;
		for (const { builds } of this.recent()) {
			if (seen >= n) break;
			const ids = builds.get(key);
			if (!ids) continue;
			seen++;
			for (const id of ids) out.add(id);
		}
		return [...out];
	}

	getCard(id) {
		const record = this.getRecord(id);
		if (!record || record.log.ruleset === 'horde' || record.log.ruleset === 'living') return null;
		const { log } = record;
		if (!record.card) return resultsCard(log);
		const card = withOfflineFalls(record.card, log);
		// Keep archived awards intact, including ties and missing awards. Only refresh the label.
		if (!Array.isArray(card.awards)) return card;
		const awards = card.awards.map((a) => {
			if (a?.id === 'dmg') return { ...a, title: damageTitle(card.players, a.pid, log.team.length) };
			if (a?.id === 'rescuer') {
				const n = card.players?.find(p => p?.pid === a.pid)?.revives;
				if (Number.isInteger(n)) return { ...a, text: rescueText(n) };
			}
			return a;
		});
		return { ...card, awards };
	}

	getRecord(id) {
		if (!RUN_ID_RE.test(id)) return null;
		return this.runs.find((r) => r.log.id === id) ?? (this.dir && this.read(this.dir, id)) ?? null;
	}

	recent() {
		return [...this.index.values()].reverse().sort((a, b) => b.row.at.localeCompare(a.row.at));
	}

	list() {
		return this.recent().slice(0, KEEP_RUNS).map(({ row }) => row);
	}

	history(uid) {
		const rows = this.recent();
		const scoped = (daily) => rows.filter(({ row }) => !!row.daily === daily);
		const lists = (items) => ({
			mine: uid ? items.filter(({ uids }) => uids.includes(uid)).slice(0, HISTORY_LIMIT).map(({ row }) => row) : [],
			recent: items.slice(0, HISTORY_LIMIT).map(({ row }) => row),
		});
		return {
			personal: !!uid, ...lists(scoped(false)),
			daily: { ...lists(scoped(true)), best: uid ? [...this.dailyBest.values()].filter(r => r.uid === uid)
				.sort((a, b) => b.best.daily.day.localeCompare(a.best.daily.day)).slice(0, 12).map(({ best, completed }) => ({ ...best, completed, detailsAvailable: this.index.has(best.id) })) : [] },
		};
	}

	persist(dir, legacyDir) {
		try {
			const fresh = !fs.existsSync(dir);
			fs.mkdirSync(dir, { recursive: true });
			this.dir = dir;
			this.runs = [];
			this.index.clear();
			this.dailyBest.clear();
			this.dailyDirty = false;
			try {
				const rows = JSON.parse(fs.readFileSync(path.join(dir, '.daily-best'), 'utf8'));
				if (Array.isArray(rows)) for (const record of rows) {
					if (/^[0-9]+$/.test(record?.uid) && this.validDaily(record.best?.daily)) this.dailyBest.set(record.uid + ':' + dailyKey(record.best.daily), record);
				}
			} catch { /* absent or damaged summary: rebuild from retained logs */ }
			if (fresh && legacyDir && fs.existsSync(legacyDir)) {
				for (const id of this.files(legacyDir)) {
					const record = this.read(legacyDir, id);
					if (record) this.write(record);
				}
			}
			for (const id of this.files(dir)) {
				const record = this.read(dir, id);
				if (record) this.remember(record);
			}
			if (this.dailyDirty) this.writeDaily();
			this.prune();
		} catch (e) {
			console.error('run archive startup:', e.code ?? e.message);
		}
	}


	// Personal daily records survive pruning of full logs. Keep 90 challenge dates.
	validDaily(daily) {
		return daily && Number.isInteger(daily.version) && /^\d{4}-\d{2}-\d{2}$/.test(daily.day)
			&& ['lunch', 'night'].includes(daily.mode) && Number.isInteger(daily.players) && daily.players >= 1 && daily.players <= 8;
	}

	rememberDaily(row, uids) {
		if (!this.validDaily(row.daily)) return;
		for (const uid of uids) {
			const key = uid + ':' + dailyKey(row.daily), old = this.dailyBest.get(key);
			const best = !old || compareDaily(row, old.best) > 0 ? row : old.best;
			const completed = !!(old?.completed || row.win);
			if (!old || best.id !== old.best.id || completed !== old.completed) this.dailyDirty = true;
			this.dailyBest.set(key, { uid, best, completed });
		}
		const days = [...new Set([...this.dailyBest.values()].map(r => r.best.daily.day))].sort().reverse();
		const keep = new Set(days.slice(0, 90));
		for (const [key, record] of this.dailyBest) if (!keep.has(record.best.daily.day)) { this.dailyBest.delete(key); this.dailyDirty = true; }
	}

	writeDaily() {
		if (!this.dir) return;
		const file = path.join(this.dir, '.daily-best'), tmp = file + '.tmp';
		try {
			fs.writeFileSync(tmp, JSON.stringify([...this.dailyBest.values()]), { mode: 0o600, flush: true });
			fs.renameSync(tmp, file);
			this.dailyDirty = false;
		} finally { fs.rmSync(tmp, { force: true }); }
	}

	files(dir) {
		return fs.readdirSync(dir, { withFileTypes: true })
			.filter((entry) => entry.isFile() && entry.name.endsWith('.json') && RUN_ID_RE.test(entry.name.slice(0, -5)))
			.map((entry) => entry.name.slice(0, -5));
	}

	read(dir, id) {
		try {
			const record = JSON.parse(fs.readFileSync(path.join(dir, id + '.json'), 'utf8'));
			const log = record?.log ?? record;
			if (log?.id !== id || typeof log.at !== 'string' || !Array.isArray(log.team) || !Array.isArray(log.summary)) return null;
			const builds = record.builds && typeof record.builds === 'object' ? record.builds : null;
			return { log, uids: Array.isArray(record.uids) ? record.uids : [], card: record.card ?? null, ...(builds ? { builds } : {}) };
		} catch {
			return null;
		}
	}

	write(record) {
		const file = path.join(this.dir, record.log.id + '.json');
		const tmp = file + '.tmp';
		try {
			fs.writeFileSync(tmp, JSON.stringify(record), { mode: 0o600, flush: true });
			fs.renameSync(tmp, file);
		} finally {
			fs.rmSync(tmp, { force: true });
		}
	}

	prune() {
		if (this.index.size <= ARCHIVE_LIMIT) return;
		const removed = new Set();
		for (const { row } of this.recent().slice(ARCHIVE_LIMIT)) {
			if (this.dir) fs.rmSync(path.join(this.dir, row.id + '.json'), { force: true });
			this.index.delete(row.id);
			removed.add(row.id);
		}
		this.runs = this.runs.filter((r) => !removed.has(r.log.id));
	}
}

export const runStore = new RunStore();
