// v43 playtest stand (local only, never prod): the real server of ../../app plus a control file and a balance log.
// CTRL=<json file> LOG=<jsonl file> PORT=<port> HORDE_RUNS_DIR=<tmp dir> node pm/playtest/server.mjs
// Control file: JSON lines, one command each, applied on the next tick:
//   ["warp", k]            every room steps k times per tick (time ×k; 1 = honest)
//   ["god", name, on]      the hero by name takes no damage (on=1) or plays honest (0)
//   ["down"|"up", name]    down / revive the hero by name
//   ["finale"]             running rooms jump to 1 s before the Lord's prelude, last boss slot, a mid build (lvl 3 × 4)
//   ["build", name, "whip:3,bolt:3"]  set weapons of a hero; ["relic", name, id]; ["passive", name, "ember:3"]
//   ["offer", name, "luck,clover,forge"], ["forgepool", name, "passive:luck"]  (v45: Подкова и Клевер)
// LOG gets one line per game-second per room (time, heroes, enemies, bosses) plus events: hurt sums, downs, bosses, finish.
import fs from 'node:fs';
import { Room } from '../../app/server/game.js';
import { PASSIVES, FINALE, WEAPONS, EVENT_INDEX, DUOS, RARITIES } from '../../app/public/shared/content.js';
const CTRL = process.env.CTRL, LOG = process.env.LOG;
const log = (o) => LOG && fs.appendFileSync(LOG, JSON.stringify({ at: Date.now(), ...o }) + '\n');
let warp = 1;
const gods = new Set();
const pending = [];
// The control file is append-only JSON lines; the stand remembers how many it has applied (no read/clear race).
let applied = 0;
function readCtrl() {
	if (!CTRL) return;
	let lines = [];
	// v46: only whole lines — a line being appended right now is read on the next tick (it used to be skipped for good).
	try { const txt = fs.readFileSync(CTRL, 'utf8'); lines = txt.slice(0, txt.lastIndexOf('\n') + 1).split('\n').filter(Boolean); } catch { return; }
	for (; applied < lines.length; applied++) try { pending.push(JSON.parse(lines[applied])); } catch { log({ k: 'ctrl-bad', line: lines[applied] }); }
}
const byName = (room, name) => [...room.heroes.values()].filter((h) => h.name === name);
function apply(room, cmd) {
	const [op, a, b] = cmd;
	if (op === 'down') for (const h of byName(room, a)) if (h.st === 0) { h._ptCmdDown = true; room.downHero(h, 'stand'); }
	if (op === 'up') for (const h of byName(room, a)) if (h.st === 1) { h.st = 0; h.hp = h.maxHp; }
	if (op === 'finale' && room.finPlan) {
		room.time = room.finPlan.pre - 1;
		room.bossIdx = room.bossAt.length - 1;
		room.events.next = Infinity;
		for (const h of room.heroes.values()) {
			h.weapons = new Map(['whip', 'bolt', 'knives', 'aura'].map((id) => [id, { lvl: 3, t: 0.3, oc: 0 }]));
			room.recalcMods(h); room.updateCombos(h);
		}
	}
	// ["relic", name, id] — the hero takes an item as from a chest; ["passive", name, "ember:3"] — set an artifact level.
	// ["moveto", name, other] — put the hero next to another hero (to lift a downed ally on purpose).
	if (op === 'moveto') { const [t] = byName(room, b); if (t) for (const h of byName(room, a)) { h.x = t.x + 12; h.y = t.y; h.lastPosT = room.time; } }
	// ["killboss"] — every living boss takes its hp as damage from the first hero (a chest drops as from a real kill).
	if (op === 'killboss') { const h = [...room.heroes.values()][0]; for (const e of [...room.bosses]) if (!e.dead && !e.finLord) room.hurtEnemy(e, e.hp + 1, h); }
	// v45: ["offer", name, "luck,clover,forge"] — an offer of exactly these cards (artifacts at their next level, «Кузня удачи»);
	// ["forgepool", name, "passive:luck"] — «Кузня удачи» of this hero upgrades only that; "" — the real pool again.
	if (op === 'offer') for (const h of byName(room, a)) {
		const out = String(b).split(',').map((id) => (id.startsWith('w:') ? ((w) => ({ id: id.slice(2), kind: 'weapon', name: WEAPONS[id.slice(2)].name, icon: WEAPONS[id.slice(2)].icon, desc: WEAPONS[id.slice(2)].desc, level: (w?.lvl ?? 0) + 1 }))(h.weapons.get(id.slice(2)))
			: id.startsWith('evo:') ? room.evoCard(h, id.slice(4))
			: id === 'forge'
			? { id: 'forge', kind: 'rare', name: 'Кузня удачи', icon: '⚒', desc: `Легендарная перековка случайного предмета: оружию +${RARITIES[3].levels} уровня и +${RARITIES[3].rerolls} переброс, артефакту — легендарная прибавка`, level: 0 } // v55: the text of game.js FORGE_CARD (#380)
			: { id, kind: 'passive', name: PASSIVES[id].name, icon: PASSIVES[id].icon, desc: PASSIVES[id].desc, level: (h.passives.get(id) ?? 0) + 1 }));
		room.rollRarities(h, out, 0);
		h.offer = out; room.sendOffer(h);
	}
	// v46: ["swap", name, "luck,clover"] — the Altar's artifact swap with exactly these cards (the hero's 6 artifacts to give);
	// ["evo", name, "beacon"] — an evolution card (Маяк needs Подкова). Layout scenes for the icons (role p. 16).
	if (op === 'swap') for (const h of byName(room, a)) {
		const replace = [...h.passives].map(([id, level]) => ({ id, name: PASSIVES[id].name, level }));
		h.offer = String(b).split(',').map((id) => ({ id, kind: 'swap', level: 1, replace, name: PASSIVES[id].name, icon: PASSIVES[id].icon, desc: PASSIVES[id].desc }));
		h.swapPending = true; room.sendOffer(h);
	}
	if (op === 'evo') for (const h of byName(room, a)) { h.offer = [room.evoCard(h, b)]; room.sendOffer(h); }
	// v46: ["heal", name] — full health; ["pos", name, "dx,dy"] — put the hero at dx,dy from the first hero (off-screen allies);
	// ["embers", name, "ember_dmg:3,ember_cd:2"] — the hero's embers, sent to the client as after a pick (role p. 18).
	if (op === 'heal') for (const h of byName(room, a)) h.hp = h.maxHp;
	if (op === 'pos') { const f = [...room.heroes.values()][0], [dx, dy] = String(b).split(',').map(Number); for (const h of byName(room, a)) { h.x = f.x + dx; h.y = f.y + dy; h.lastPosT = room.time; } }
	if (op === 'embers') for (const h of byName(room, a)) {
		h.embers = Object.fromEntries(String(b).split(',').map((s) => s.split(':')).map(([id, n]) => [id, +n]));
		room.recalcMods(h); room.sendEmbers(h);
	}
	// v46: ["lordhp", frac] — the Lord's health set to this share (a scene for the kill floor and «Последний вальс»).
	if (op === 'lordhp') { const L = room.fin?.lord; if (L && !L.dead) { L.hp = L.maxHp * +a; log({ k: 'lordhp', room: room.code, t: +room.time.toFixed(2), hp: Math.round(L.hp), max: L.maxHp }); } }
	// v48 (#208 wave 2): ["beats", "chain,trap"] — every combo from phase 2 on is exactly these beats ("" — the real list);
	// ["lordcut", 0.6] — the Lord takes damage down to this share from the first hero (phase change as in a fight);
	// ["traptargets", "4,4,4"] — «Капкан» aims at this many per phase (the cap of the caught is the game's own, trapRoom).
	if (op === 'beats') room._ptBeats = a ? String(a).split(',').map((k) => [k]) : null;
	if (op === 'lordcut') { const L = room.fin?.lord, h = [...room.heroes.values()][0]; if (L && !L.dead && L.hp > L.maxHp * +a) { L.openT = L.bonusT = 0; room.hurtEnemy(L, L.hp - L.maxHp * +a, h); } }
	if (op === 'traptargets') FINALE.atk.trap.targets = String(a).split(',').map(Number);
	// v48: ["event", "fog"] — this random event begins now (its banner and hint as in a run).
	if (op === 'event' && !room.events.cur) room.events.begin(EVENT_INDEX[a], room.waltzAlive());
	// v49: ["dawn", name, n] — n clean steps out of the Lord's way («Рассветная метка», the game's own dawnMark: fx and stacks);
	// ["trapnow", name] — the hero caught right now (the game's own trapHero, as when the teeth shut on him).
	// v49: ["clear"] — no horde on the field for a moment (a clean frame of the hero's captions; layout only).
	if (op === 'clear') for (const e of room.enemies) if (!e.finLord && !room.bosses.includes(e)) e.dead = true;
	if (op === 'dawn') for (const h of byName(room, a)) for (let i = 0; i < (+b || 1); i++) room.dawnMark(h);
	if (op === 'trapnow') for (const h of byName(room, a)) room.trapHero?.(h);
	if (op === 'forgepool') for (const h of byName(room, a)) h._ptForgePool = b ? String(b).split(',').map((s) => { const [kind, id] = s.split(':'); return { kind, id }; }) : null;
	// v53: ["grant", name] — one real level-up offer now (the game's own grantOffer/makeChoices: a ready duo leads it);
	// ["drop", "dew,magnet,…", "r"] — these pickups around the first hero at r px (the game's own dropItem);
	// ["gems", "0,1,2,3", "r"] — gems of these tiers around the first hero (dropGem with the tier's xp);
	// ["spawn", "sniper:3,shield:3", "r"] — these enemies around the first hero (spawnEnemy), for sprite scenes.
	if (op === 'grant') for (const h of byName(room, a)) room.grantOffer(h);
	if (op === 'drop') { const f = [...room.heroes.values()][0], ids = String(a).split(','), R = +b || 90; ids.forEach((t, i) => room.dropItem(t, f.x + Math.cos(i / ids.length * 6.283) * R, f.y + Math.sin(i / ids.length * 6.283) * R)); }
	if (op === 'gems') { const f = [...room.heroes.values()][0], ts = String(a).split(',').map(Number), R = +b || 60; ts.forEach((t, i) => room.dropGem(f.x + Math.cos(i / ts.length * 6.283) * R, f.y + Math.sin(i / ts.length * 6.283) * R, [1, 5, 20, 10][t] ?? 1, t === 3)); log({ k: 'gems', tiers: ts, got: room.gems.slice(-ts.length).map((g) => g.tier ?? g.t ?? null) }); }
	if (op === 'spawn') { const f = [...room.heroes.values()][0], R = +b || 260; for (const part of String(a).split(',')) { const [type, n, hp] = part.split(':'); for (let i = 0; i < (+n || 1); i++) { const ang = i / (+n || 1) * 6.283; const e = room.spawnEnemy(type, 0, 1, [f.x + Math.cos(ang) * R, f.y + Math.sin(ang) * R]); if (e && +hp) { e.hp = e.maxHp = +hp; } } } }
	if (op === 'relic') for (const h of byName(room, a)) room.takeRelic(h, b);
	// v54: ["use", name] — the active item now (the game's own onUse, as F); ["verbs"] — every hero's verb stats and row to the log.
	if (op === 'use') for (const h of byName(room, a)) { h.relicReady[room.activeRelic(h)] = 0; room.onUse(h.pid); }
	if (op === 'verbs') log({ k: 'verbs', room: room.code, t: +room.time.toFixed(1), heroes: [...room.heroes.values()].map((h) => ({ n: h.name, hero: h.hero, stats: h.verb?.stats, w: [...h.weapons].map(([id, w]) => `${id}:${w.lvl}`).join(','), dmg: Math.round(h.dmg ?? 0), by: Object.fromEntries(Object.entries(h.dmgBy ?? {}).map(([k, v]) => [k, Math.round(v)])) })) });
	if (op === 'relics') log({ k: 'relics', room: room.code, t: +room.time.toFixed(1), heroes: [...room.heroes.values()].map((h) => ({ n: h.name, relics: [...h.relics], ward: h.ward, wardMax: h.wardMax })), drops: (room.relicDrops ?? []).map((g) => ({ relic: g.relic, x: Math.round(g.x), y: Math.round(g.y), left: +(g.until - room.time).toFixed(1) })) });
	if (op === 'passive') for (const h of byName(room, a)) {
		const [id, l] = String(b).split(':'); if (+l) h.passives.set(id, +l); else h.passives.delete(id); // v46: level 0 removes it
		log({ k: 'passive', room: room.code, n: h.name, id, l: +l, size: h.passives.size, pid: h.pid, members: [...room.members.keys()] }); room.recalcMods(h); room.sendPassives(h);
	}
	if (op === 'build') for (const h of byName(room, a)) {
		h.weapons = new Map(String(b).split(',').map((s) => s.split(':')).map(([id, l, oc]) => [id, DUOS[id] ? { lvl: +l, t: 0.3, parts: DUOS[id].parts.map((p) => ({ id: p, lvl: 5, t: 0.3 })) } : { lvl: +l, t: 0.3, oc: +oc || 0 }])); // v51: id:lvl:oc — an overclock too; v53: a duo id comes fused (parts at 5)
		for (const id of h.weapons.keys()) if (DUOS[id]) for (const p of DUOS[id].parts) h.fused.add(p);
		room.recalcMods(h); room.updateCombos(h); room.updateSynergy?.(); // v45: duos in a build count for «Слаженность»
	}
}
const reforgePool = Room.prototype.reforgePool;
Room.prototype.reforgePool = function playtestPool(h) { return h._ptForgePool ?? reforgePool.call(this, h); };
const rooms = new Set();
const step = Room.prototype.step;
Room.prototype.step = function playtestStep(dt) {
	rooms.add(this);
	readCtrl();
	if (pending.length) {
		for (const c of pending) {
			if (c[0] === 'warp') warp = Math.max(1, +c[1] || 1);
			else if (c[0] === 'god') c[2] ? gods.add(c[1]) : gods.delete(c[1]);
			else for (const r of rooms) if (r.state === 'play') apply(r, c);
		}
		pending.length = 0;
	}
	const n = this.state === 'play' ? warp : 1;
	for (let i = 0; i < n && this.state === 'play'; i++) {
		const was = new Map([...this.heroes.values()].map((h) => [h, h.st]));
		step.call(this, dt);
		// Combat downs set st = 1 inside hurtPlayer (not via downHero): log every 0 → 1 change here.
		for (const [h, st] of was) if (st === 0 && h.st === 1 && !h._ptCmdDown) log({ k: 'fall', room: this.code, t: +this.time.toFixed(1), n: h.name, hero: h.hero, lvl: h.level, near: this.enemies.filter((e) => !e.dead && Math.hypot(e.x - h.x, e.y - h.y) < 200).length, bosses: this.bosses.filter((b) => !b.dead).map((b) => b.def?.name ?? b.type), hurt: { ...h._pt } });
		for (const h of this.heroes.values()) h._ptCmdDown = false;
		// TRACE_LORD=1: the Lord's duel state twice a second (attack state, timers, control on him).
		const L = this.fin?.lord;
		if (process.env.TRACE_LORD && L && !L.dead && Math.floor(this.time * 2) !== this._ptHalf) {
			this._ptHalf = Math.floor(this.time * 2);
			const ctl = {}; for (const k of Object.keys(L)) if (/slow|frozen|freeze|stun|root|hold|ctrl|control|trap|snare|stop/i.test(k)) ctl[k] = typeof L[k] === 'object' ? JSON.stringify(L[k])?.slice(0, 120) : L[k];
			log({ k: 'lord', t: +this.time.toFixed(1), bs: L.bs, bt: +(+L.bt || 0).toFixed(2), atkIn: +(L.atkAt - this.time).toFixed(2), open: +Math.max(0, L.openT - this.time).toFixed(2), atk: L.atk, hp: Math.round(L.hp), phase: this.fin.phase, ctl });
		}
		const sec = Math.floor(this.time);
		if (sec !== this._ptSec && this.state === 'play') {
			this._ptSec = sec;
			if (sec % 5 === 0) log({ k: 'tick', room: this.code, mode: this.mode, t: +this.time.toFixed(1), warp,
				heroes: [...this.heroes.values()].map((h) => ({ n: h.name, hero: h.hero, hp: Math.round(h.hp), max: Math.round(h.maxHp), lvl: h.level, st: h.st,
					w: [...h.weapons].map(([id, w]) => `${id}:${w.lvl}`).join(','), items: [...(h.relics ?? [])].join(','), hurt: h._pt ?? {}, vs: h.verb?.stats ?? null, dash: h.dashes ?? null })),
				enemies: this.enemies.length, bosses: this.bosses.filter((b) => !b.dead && b.hp > 0).map((b) => `${b.type}:${Math.round(b.hp)}/${Math.round(b.maxHp)}`),
				fin: this.fin ? { duel: this.fin.duel, phase: this.fin.phase } : null, crowd: [this.crowdHp, this.crowdDmg, +(this.modeHp ?? 1).toFixed(3), +(this.modeDmg ?? 1).toFixed(3)] });
		}
	}
};
const hurt = Room.prototype.hurtPlayer;
Room.prototype.hurtPlayer = function playtestHurt(h, dmg, from = 'other', at) {
	if (gods.has(h.name)) return;
	const before = h.hp;
	const r = hurt.call(this, h, dmg, from, at);
	const lost = before - h.hp;
	if (lost > 0) { h._pt ??= {}; h._pt[from] = Math.round((h._pt[from] ?? 0) + lost); }
	return r;
};
const down = Room.prototype.downHero;
Room.prototype.downHero = function playtestDown(h, from) {
	log({ k: 'down', room: this.code, t: +this.time.toFixed(1), n: h.name, hero: h.hero, from, lvl: h.level, near: this.enemies.filter((e) => Math.hypot(e.x - h.x, e.y - h.y) < 200).length, hurt: h._pt });
	return down.call(this, h, from);
};
const spawnBoss = Room.prototype.spawnBoss;
Room.prototype.spawnBoss = function playtestBoss(type, alive, slot) {
	// v50 «Мера силы»: what the previous regular boss gave the sizing (team damage, seconds near it), the slot and players.
	const prev = this.bossTrack ? { dealt: Math.round(this.bossTrack.dealt), near: +this.bossTrack.near.toFixed(1) } : null;
	const b = spawnBoss.call(this, type, alive, slot);
	log({ k: 'boss', room: this.code, t: +this.time.toFixed(1), type, name: b.def?.name, hp: Math.round(b.maxHp), slot, players: this.heroes.size, power: !!b.powerSized, prev });
	return b;
};
const finish = Room.prototype.finish;
Room.prototype.finish = function playtestFinish(win, grade, reason) {
	log({ k: 'finish', room: this.code, mode: this.mode, t: +this.time.toFixed(1), win, grade, heroes: [...this.heroes.values()].map((h) => ({ n: h.name, hero: h.hero, lvl: h.level, st: h.st, w: [...h.weapons].map(([id, w]) => `${id}:${w.lvl}`).join(','), items: [...(h.relics ?? [])].join(','), hurt: h._pt })) });
	return finish.call(this, win, grade, reason);
};
// v46 «Полночный вальс» counters: every strike launched (kind, phase, warn), every telegraph fx, windows («Сердце
// открыто», «Последний вальс», оглушение), islands of «Полночь», heart-ring bonus hits, every hit of the Lord on a hero.
const W = (k, o) => log({ k, ...o });
const launchStrike = Room.prototype.launchStrike;
if (launchStrike) Room.prototype.launchStrike = function ptStrike(e, kind) {
	const r = launchStrike.call(this, e, kind);
	W('strike', { room: this.code, t: +this.time.toFixed(2), kind, phase: this.fin?.phase, last: !!e.comboLast, alive: this.waltzAlive().length, combo: (e.combo ?? []).map((b) => b.join('+')).join(' → ') });
	return r;
};
const finFx = Room.prototype.finFx;
if (finFx) Room.prototype.finFx = function ptFinFx(ev) {
	if (this.fin?.lord) W('tele', { room: this.code, t: +this.time.toFixed(2), ev: ev[0], warn: ['warn', 'lring', 'mid', 'light', 'bline'].includes(ev[0]) ? ev.at(-1) : ev[0] === 'light' ? ev[4] : ev.at(-1) });
	return finFx.call(this, ev);
};
const lordOpen = Room.prototype.lordOpen;
if (lordOpen) Room.prototype.lordOpen = function ptOpen(e, kind) {
	W('open', { room: this.code, t: +this.time.toFixed(2), kind, phase: this.fin?.phase, hp: Math.round(e.hp), max: Math.round(e.maxHp) });
	return lordOpen.call(this, e, kind);
};
const lightIslands = Room.prototype.lightIslands;
if (lightIslands) Room.prototype.lightIslands = function ptIslands(alive, n) {
	const out = lightIslands.call(this, alive, n);
	W('islands', { room: this.code, t: +this.time.toFixed(2), alive: alive.length, want: n, got: out.length, near: alive.map((h) => Math.round(Math.min(...out.map(([x, y]) => Math.hypot(h.x - x, h.y - y))))) });
	return out;
};
const lordBonus = Room.prototype.lordBonus;
if (lordBonus) Room.prototype.lordBonus = function ptBonus(e, h) {
	const m = lordBonus.call(this, e, h);
	const f = this.fin; if (f && e.bonusT > this.time) { f._ptBonus ??= { yes: 0, no: 0 }; m > 1 ? f._ptBonus.yes++ : f._ptBonus.no++; }
	return m;
};
const hurtW = Room.prototype.hurtPlayer;
Room.prototype.hurtPlayer = function ptLordHit(h, dmg, from = 'other', at) {
	const before = h.hp, st = h.st;
	const r = hurtW.call(this, h, dmg, from, at);
	if (this.fin?.lord && String(from).startsWith('boss') && before - h.hp > 0) W('lhit', { room: this.code, t: +this.time.toFixed(2), n: h.name, from, dmg: Math.round(before - h.hp), hp: Math.round(h.hp), max: Math.round(h.maxHp), fell: st === 0 && h.st === 1 });
	return r;
};
const finishW = Room.prototype.finish;
Room.prototype.finish = function ptFinW(win, grade, reason) {
	const f = this.fin;
	if (f) W('waltz', { room: this.code, t: +this.time.toFixed(1), combos: f.combos, shown: f.shown, midnight: f.midnight, lastWaltz: f.lastWaltz, bonus: f._ptBonus ?? null, lordHp: f.lord ? Math.round(f.lord.hp) : null, phase: f.phase, win });
	return finishW.call(this, win, grade, reason);
};
// v48 counters of «Вальс на всех»: forced beats, every trap caught / released (how, seconds, by whom, tugs), chains,
// marks, «Двойник», «Рассветная метка» stacks, and how many were held at once out of how many alive.
const startCombo = Room.prototype.startCombo;
Room.prototype.startCombo = function ptCombo(e, beats, last = false) {
	return startCombo.call(this, e, !last && this._ptBeats && this.fin?.phase >= 2 ? this._ptBeats : beats, last);
};
const trapHero = Room.prototype.trapHero;
Room.prototype.trapHero = function ptTrap(h) {
	const r = trapHero.call(this, h);
	const alive = this.waltzAlive();
	W('trap', { room: this.code, t: +this.time.toFixed(2), how: 'caught', n: h.name, need: h.trap?.need, held: alive.filter((o) => o.trap).length, alive: alive.length, phase: this.fin?.phase });
	return r;
};
const onTug = Room.prototype.onTug;
Room.prototype.onTug = function ptTug(pid, msg) { const h = this.heroes.get(pid); if (h?.trap) { h.trap._ptMsgs = (h.trap._ptMsgs ?? 0) + 1; } return onTug.call(this, pid, msg); };
const releaseTrap = Room.prototype.releaseTrap;
Room.prototype.releaseTrap = function ptRelease(h, how, by = null) {
	const t = h.trap;
	if (t) W('trap', { room: this.code, t: +this.time.toFixed(2), how, n: h.name, secs: +(this.time - t.at).toFixed(2), done: t.done, need: t.need, msgs: t._ptMsgs ?? 0, by: by?.name ?? null });
	return releaseTrap.call(this, h, how, by);
};
const lordTrapW = Room.prototype.lordTrap;
Room.prototype.lordTrap = function ptLordTrap(e, at) {
	const before = this.fx.length; const r = lordTrapW.call(this, e, at);
	W('trapcast', { room: this.code, t: +this.time.toFixed(2), circles: this.fx.slice(before).length, alive: this.waltzAlive().length, phase: this.fin?.phase });
	return r;
};
for (const [fn, k] of [['lordChain', 'chain'], ['lordMark', 'mark'], ['lordDouble', 'double']]) {
	const orig = Room.prototype[fn];
	if (orig) Room.prototype[fn] = function ptW(...a) { const r = orig.apply(this, a); if (k !== 'double' || r) W(k, { room: this.code, t: +this.time.toFixed(2), phase: this.fin?.phase, alive: this.waltzAlive().length, r }); return r; };
}
const dawnMarkW = Room.prototype.dawnMark;
Room.prototype.dawnMark = function ptDawn(h) { const r = dawnMarkW.call(this, h); W('dawn', { room: this.code, t: +this.time.toFixed(2), n: h.name, stacks: h.dawnN }); return r; };
await import('../../app/server/server.js');
