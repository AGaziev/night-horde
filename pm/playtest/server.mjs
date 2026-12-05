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
import { PASSIVES } from '../../app/public/shared/content.js';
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
	try { lines = fs.readFileSync(CTRL, 'utf8').split('\n').filter(Boolean); } catch { return; }
	for (; applied < lines.length; applied++) try { pending.push(JSON.parse(lines[applied])); } catch {}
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
		const out = String(b).split(',').map((id) => (id === 'forge'
			? { id: 'forge', kind: 'rare', name: 'Кузня удачи', icon: '⚒', desc: 'Случайный предмет: +1 уровень с легендарным бонусом', level: 0 }
			: { id, kind: 'passive', name: PASSIVES[id].name, icon: PASSIVES[id].icon, desc: PASSIVES[id].desc, level: (h.passives.get(id) ?? 0) + 1 }));
		room.rollRarities(h, out, 0);
		h.offer = out; room.sendOffer(h);
	}
	if (op === 'forgepool') for (const h of byName(room, a)) h._ptForgePool = b ? String(b).split(',').map((s) => { const [kind, id] = s.split(':'); return { kind, id }; }) : null;
	if (op === 'relic') for (const h of byName(room, a)) room.takeRelic(h, b);
	if (op === 'passive') for (const h of byName(room, a)) {
		const [id, l] = String(b).split(':'); h.passives.set(id, +l); room.recalcMods(h); room.sendPassives(h);
	}
	if (op === 'build') for (const h of byName(room, a)) {
		h.weapons = new Map(String(b).split(',').map((s) => s.split(':')).map(([id, l]) => [id, { lvl: +l, t: 0.3, oc: 0 }]));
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
					w: [...h.weapons].map(([id, w]) => `${id}:${w.lvl}`).join(','), items: [...(h.relics ?? [])].join(','), hurt: h._pt ?? {} })),
				enemies: this.enemies.length, bosses: this.bosses.filter((b) => !b.dead && b.hp > 0).map((b) => `${b.type}:${Math.round(b.hp)}/${Math.round(b.maxHp)}`),
				fin: this.fin ? { duel: this.fin.duel, phase: this.fin.phase } : null });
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
	const b = spawnBoss.call(this, type, alive, slot);
	log({ k: 'boss', room: this.code, t: +this.time.toFixed(1), type, name: b.def?.name, hp: Math.round(b.maxHp) });
	return b;
};
const finish = Room.prototype.finish;
Room.prototype.finish = function playtestFinish(win, grade, reason) {
	log({ k: 'finish', room: this.code, mode: this.mode, t: +this.time.toFixed(1), win, grade, heroes: [...this.heroes.values()].map((h) => ({ n: h.name, hero: h.hero, lvl: h.level, st: h.st, w: [...h.weapons].map(([id, w]) => `${id}:${w.lvl}`).join(','), items: [...(h.relics ?? [])].join(','), hurt: h._pt })) });
	return finish.call(this, win, grade, reason);
};
await import('../../app/server/server.js');
