// #138: what a run gives towards the hats, and hats that open mid-run. Kept out of game.js: the room calls these.
import { ENEMIES, FINAL_BOSS, MODES, bossHpScale, finaleHpMul, modeHpMul, mergeAchStats, heroBit } from '../public/shared/content.js';
import { HATS, hatOwned, ownedHats } from '../public/shared/hats.js';

// Hats whose counters grow during the fight: they can open before the results screen.
export const LIVE_HATS = ['horns', 'halo', 'hood'];
const CHECK_EVERY = 1; // s
// «Венец ночи»: the hero counts only with at least half of an even share of the damage to the Lord.
export const CROWN_SHARE = 0.5;
export const BANNER_PLAYERS = 3;
export const FEATHER_TAKEN_MAX = 1000 - HATS.feather.need;

const fullRun = (room) => !room.isHorde && MODES[room.mode]?.seconds === room.runLength;

// The Lord's health for one hero in this mode: the per-run cap of «Рога Владыки», so a group run counts no more than solo.
// Same factors as the Lord's own health (finaleLord → spawnEnemy) with the group ones taken for one player.
export function lordSoloHp(room, slot) {
	const E = ENEMIES[FINAL_BOSS.type];
	return E.hp * bossHpScale(room.nt, 1, slot) * finaleHpMul(room.mode, 1) * (fullRun(room) ? modeHpMul(room.mode, 1) : 1) * (room.daily?.mods.enemyHp ?? 1);
}

const lordOf = (room) => room.fin?.lord ?? null;

export function lordDamage(room, h) {
	const L = lordOf(room);
	if (!L?.by) return 0;
	return Math.floor(Math.min(L.by.get(h.pid) ?? 0, L.soloHp ?? 0));
}

// This run's part of the hat counters for one hero (joins the run's `ach`, see runAchievements).
export function hatRunStats(room, h, win) {
	const L = lordOf(room), heroes = [...room.heroes.values()];
	let lordHeroes = 0;
	if (room.grade === 2 && L?.by) {
		const total = [...L.by.values()].reduce((s, v) => s + v, 0);
		if (total > 0 && (L.by.get(h.pid) ?? 0) / total >= CROWN_SHARE / Math.max(1, heroes.length)) lordHeroes = heroBit(h.hero);
	}
	const night = win && room.mode === 'night' && fullRun(room);
	// A catch-up hero neither counts towards the three nor spoils the night, unless it fell itself.
	const flawless = win && heroes.filter((o) => !o.lateJoin).length >= BANNER_PLAYERS && heroes.every((o) => !Object.keys(o.downsBy ?? {}).length);
	return {
		lordHeroes,
		lordDmg: lordDamage(room, h),
		cleanNight: night ? 1000 - Math.min(1000, Math.ceil(h.taken ?? 0)) : 0,
		packFlawless: flawless ? 1 : 0,
		kills: h.kills,
	};
}

// Once a second: a hero whose totals before the run plus this run cross a live hat's threshold puts it on right away.
export function hatTick(room) {
	if (room.isHorde || room.daily || !(room.time >= (room.hatCheckT ?? 0))) return;
	room.hatCheckT = room.time + CHECK_EVERY;
	for (const h of room.heroes.values()) {
		const base = room.members.get(h.pid)?.hatBase;
		if (!base || h.lateJoin) continue;
		const live = mergeAchStats(base, { revives: h.revives, kills: h.kills, lordDmg: lordDamage(room, h) });
		for (const id of LIVE_HATS) {
			if (hatOwned(base, id) || !hatOwned(live, id) || h.hatsNow?.has(id)) continue;
			(h.hatsNow ??= new Set()).add(id);
			h.hat = id;
			room.broadcast({ t: 'hatOpen', pid: h.pid, name: h.name, hat: id });
		}
	}
}

// End of a run: hats each player opened by it (stats[].hats); the room keeps the new totals for the next run.
export function hatsOfRun(room, stats) {
	const opened = [];
	for (const s of stats) {
		const m = room.members.get(s.pid);
		if (!m?.hatBase || !s.ach) continue;
		const after = mergeAchStats(m.hatBase, s.ach);
		const before = new Set(ownedHats(m.hatBase));
		s.hats = ownedHats(after).filter((id) => !before.has(id));
		m.hatBase = after;
		for (const id of s.hats) opened.push({ pid: s.pid, name: s.name, hat: id });
	}
	return opened;
}

// Chat line of the results: «🎩 Знамя стаи: Анна, Борис, Вера».
export function hatChatLine(opened) {
	const by = new Map();
	for (const o of opened) by.set(o.hat, [...(by.get(o.hat) ?? []), o.name]);
	return [...by].map(([id, names]) => `${HATS[id].name}: ${names.join(', ')}`).join(' · ');
}
