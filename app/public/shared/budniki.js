// #432: «будники» — the weekday board of the Candler (design #139, будники v3; numbers: team_gamedesign decision #432 §3–§4).
// Three small tasks on a weekday, done along the way in ordinary runs; each gives a wax seal, 3 seals make a bundle.
// The board closes in about two «Обед» runs and then honestly says «на сегодня всё»: no new tasks that day, no streaks,
// no timers. A missed weekday saves «отдых у костра» (up to 2): on such a day every task gives 2 seals.
// The same code runs on the server (portal users) and in the browser (guests); the board is deterministic by its seed.
import { HEROES, WEAPONS } from './content.js';
import { runClock } from './run-clock.js';

export const BUD_SLOTS = 3;
export const SEALS_PER_CASE = 3;
export const REST_MAX = 2;
export const HIST_KEEP = 10;
export const BOARD_TARGET = 0.72; // Π p₂ of the three tasks before calibration (decision §3.1)

const MODES = ['lunch', 'night'];
const clock = (s) => runClock(s).replace(/^0/, '');

// k: id · kind: 'run' (one run reaches the threshold) or 'day' (the day's runs add up) · thr: {lunch, night} ·
// p2: the chance to close it in two «Обед» runs · where: portal | personal | mine · group: one task per counter.
// v(facts, slot) is the value of one finished run.
const T = (k, kind, thr, p2, where, group, text, v) => Object.freeze({ k, kind, thr: Object.freeze(thr), p2, where, group, text, v });
export const TEMPLATES = Object.freeze([
	T('survive', 'run', { lunch: 300, night: 420 }, 0.95, ['portal', 'personal'], 'present',
		(n) => `Продержись ${clock(n)} в одном забеге`, (f) => f.present),
	T('bosses', 'day', { lunch: 2, night: 3 }, 0.9, ['portal', 'personal'], 'bosses',
		(n) => `Убей ${n} ${n === 1 ? 'босса' : 'боссов'} за день`, (f) => f.bosses),
	T('kills', 'day', { lunch: 1500, night: 2500 }, 0.9, ['portal', 'personal'], 'kills',
		(n) => `Набей ${n} врагов за день`, (f) => f.kills),
	T('arsenal', 'run', { lunch: 4, night: 5 }, 0.91, ['portal', 'personal'], 'weapons',
		(n) => `Собери ${n} оружия в одном забеге`, (f) => f.smithy ?? f.weapons),
	T('duo', 'run', { lunch: 1, night: 1 }, 0.8, ['personal'], 'duos',
		() => 'Собери любую связку', (f) => (f.smithy >= 2 ? 1 : f.duos)),
	T('awards', 'day', { lunch: 3, night: 3 }, 0.88, ['portal', 'personal'], 'awards',
		(n) => `Получи ${n} награды на итогах за день`, (f) => f.awards),
	T('level', 'run', { lunch: 16, night: 16 }, 0.91, ['personal'], 'level',
		(n) => `Дорасти героем до ${n} уровня`, (f) => f.lvl),
	T('revives', 'day', { lunch: 2, night: 3 }, 0.85, ['personal'], 'revives',
		(n) => `Подними союзников ${n} раза за день`, (f) => f.revives),
	T('daily', 'run', { lunch: 1, night: 1 }, 0.95, ['personal'], 'daily',
		() => 'Сыграй «Испытание дня»', (f) => (f.daily ? 1 : 0)),
	// «Про твоё»: the hero X the player picked in ≥ 30 % of the last 10 runs.
	T('h_survive', 'run', { lunch: 240, night: 360 }, 0.95, ['mine'], 'present',
		(n, h) => `${heroBy(h)} продержись ${clock(n)}`, (f, s) => (f.hero === s.hero ? f.present : 0)),
	T('h_boss', 'run', { lunch: 1, night: 1 }, 0.92, ['mine'], 'bosses',
		(n, h) => `${heroBy(h)} убей босса`, (f, s) => (f.hero === s.hero ? f.bosses : 0)),
	T('h_kills', 'day', { lunch: 800, night: 1200 }, 0.9, ['mine'], 'kills',
		(n, h) => `${heroBy(h)} набей ${n} врагов за день`, (f, s) => (f.hero === s.hero ? f.kills : 0)),
	T('h_weapon', 'run', { lunch: 4, night: 5 }, 0.9, ['mine'], 'level',
		(n, h) => `${heroBy(h)} подними «${startWeaponName(h)}» до ${n} уровня`, (f, s) => (f.hero === s.hero ? f.startLvl : 0)),
	T('h_knives', 'day', { lunch: 150, night: 250 }, 0.88, ['mine'], 'knives',
		(n) => `Следопытом: ${n} убийств Ножами за день`, (f, s) => (f.hero === s.hero ? f.knifeKills : f.smithy >= 2 ? f.smithyKills : 0)),
]);
const BY_K = new Map(TEMPLATES.map((t) => [t.k, t]));
export const budTemplate = (k) => BY_K.get(k) ?? null;

// «Ведьмой продержись 4:00»: the instrumental of a hero's name.
// Only the game's own heroes: a stored or sent id like «__proto__» is not one.
const isHero = (id) => typeof id === 'string' && Object.hasOwn(HEROES, id);
const HERO_BY = Object.freeze({
	knight: 'Стражем', witch: 'Ведьмой', ranger: 'Следопытом', herald: 'Звонарём', smith: 'Кузнецом',
	stormcaller: 'Заклинательницей бурь', alchemist: 'Алхимиком', spearmaiden: 'Копейщицей',
});
export const heroBy = (id) => (isHero(id) ? HERO_BY[id] ?? `${HEROES[id].name}:` : 'Героем');
const startWeaponName = (id) => (isHero(id) && WEAPONS[HEROES[id].weapon]?.name) || 'стартовое оружие';

// ---- dates ----

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const dayMs = (d) => Date.parse(d + 'T00:00:00Z');
export const isWeekday = (day) => DAY_RE.test(day) && [1, 2, 3, 4, 5].includes(new Date(dayMs(day)).getUTCDay());
// Weekdays strictly between two days.
export function weekdaysBetween(a, b) {
	if (!DAY_RE.test(a) || !DAY_RE.test(b)) return 0;
	let n = 0;
	for (let t = dayMs(a) + 864e5; t < dayMs(b) && n < 30; t += 864e5) if ([1, 2, 3, 4, 5].includes(new Date(t).getUTCDay())) n++;
	return n;
}

// ---- seeded random ----

export function hashSeed(str) {
	let h = 2166136261;
	for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
	return h;
}
export function seeded(str) {
	let a = hashSeed(str) || 1;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
function shuffled(list, rnd) {
	const a = [...list];
	for (let i = a.length - 1; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[a[i], a[j]] = [a[j], a[i]];
	}
	return a;
}

// ---- the player's history: last 10 runs {h: hero, m: mode, sq: 0|1} ----

export function mainMode(hist) {
	const h = Array.isArray(hist) ? hist : [];
	const night = h.filter((x) => x.m === 'night').length;
	return h.length && night * 2 >= h.length ? 'night' : 'lunch';
}
// The hero of «про твоё»: the most frequent of the last 10 runs, if ≥ 3 of 10; a tie goes to the last played.
export function mineHero(hist) {
	const h = Array.isArray(hist) ? hist.slice(-HIST_KEEP) : [];
	const n = new Map();
	h.forEach((x) => isHero(x.h) && n.set(x.h, (n.get(x.h) ?? 0) + 1));
	let best = null;
	for (let i = h.length - 1; i >= 0; i--) {
		const id = h[i].h, c = n.get(id) ?? 0;
		if (c >= 3 && (!best || c > n.get(best))) best = id;
	}
	return best;
}
const squadShare = (hist) => (Array.isArray(hist) && hist.length ? hist.filter((x) => x.sq).length / hist.length : 0);

// ---- the board ----

function slotOf(t, where, hero = null, mode = 'lunch') {
	return { k: t.k, where, ...(hero ? { hero } : {}), thr: { ...t.thr }, need: t.thr[mode], prog: 0, done: false, src: null };
}

// What may stand in a personal place for this player (decision §3.2–§3.4).
function personalPool(w, day, exclude) {
	const hist = w.hist ?? [];
	const newbie = hist.length < 3;
	const recent = new Set((w.past ?? []).filter(([d]) => d !== day).slice(-3).flatMap(([, ks]) => ks));
	const dailyRecent = (w.past ?? []).filter(([d]) => d !== day && dayMs(day) - dayMs(d) < 7 * 864e5).some(([, ks]) => ks.includes('daily'));
	return TEMPLATES.filter((t) => t.where.includes('personal') && !exclude.has(t.group) && !recent.has(t.k)
		&& !(t.k === 'revives' && (newbie || squadShare(hist) < 0.5))
		&& !(t.k === 'daily' && (newbie || dailyRecent)));
}
function minePool(w, day, hero, exclude) {
	const recent = new Set((w.past ?? []).filter(([d]) => d !== day).slice(-3).flatMap(([, ks]) => ks));
	return TEMPLATES.filter((t) => t.where.includes('mine') && !exclude.has(t.group) && !recent.has(t.k)
		&& !(t.k === 'h_knives' && hero !== 'ranger') && !(t.k === 'h_weapon' && !(isHero(hero) && WEAPONS[HEROES[hero].weapon])));
}

// The portal task of a day: the same for everyone of the portal (seed = the date only).
export function portalTask(day) {
	const pool = TEMPLATES.filter((t) => t.where.includes('portal'));
	return pool[hashSeed('portal:' + day) % pool.length];
}

// The board of one weekday for a player: [portal, personal neutral, «про твоё» or a second neutral]. The three are
// accepted only if together they close in two «Обед» runs with Π p₂ ≥ BOARD_TARGET; otherwise the next pair by the seed.
export function makeBoard(w, day, seed, swap = 0) {
	const mode = mainMode(w.hist);
	const portal = portalTask(day);
	const hero = mineHero(w.hist);
	const rnd = seeded(`${seed}:${day}:${swap}`);
	const used = new Set([portal.group]);
	const second = shuffled(personalPool(w, day, used), rnd);
	for (const a of second) {
		const ex = new Set([portal.group, a.group]);
		const third = hero ? shuffled(minePool(w, day, hero, ex), rnd) : shuffled(personalPool(w, day, ex).filter((t) => t.k !== a.k), rnd);
		const b = third.find((t) => portal.p2 * a.p2 * t.p2 >= BOARD_TARGET);
		if (b) return [slotOf(portal, 'portal', null, mode), slotOf(a, 'personal', null, mode), slotOf(b, hero ? 'mine' : 'personal', hero, mode)];
	}
	// Fallback (every pair too hard — not expected with the table): the easiest neutral tasks.
	const easy = TEMPLATES.filter((t) => t.where.includes('personal') && t.group !== portal.group).sort((x, y) => y.p2 - x.p2);
	return [slotOf(portal, 'portal', null, mode), slotOf(easy[0], 'personal', null, mode), slotOf(easy.find((t) => t.group !== easy[0].group), 'personal', null, mode)];
}

export const emptyBud = () => ({ bud: null, rest: 0, last: null, hist: [], past: [], seals: 0 });

// The board of today exists (created on the first look of a weekday): `rest` grows by the weekdays missed since the last
// day a task was closed (up to 2). On a weekend there is no board.
export function ensureBoard(w, day, seed) {
	if (!isWeekday(day)) return null;
	if (w.bud?.day === day) return w.bud;
	// `rest` is kept as of the last active day; today's rest adds the weekdays missed since then (not stored twice).
	const restNow = Math.min(REST_MAX, (w.rest ?? 0) + (w.last ? weekdaysBetween(w.last, day) : 0));
	w.bud = { day, rested: restNow > 0, restNow, swap: 0, slots: makeBoard(w, day, seed) };
	w.past = [...(w.past ?? []).filter(([d]) => d !== day), [day, w.bud.slots.slice(1).map((s) => s.k)]].slice(-7);
	return w.bud;
}

// One free swap a day for a personal place that is not done yet: the next task of the same kind by the seed.
export function swapSlot(w, i, day, seed) {
	const b = w.bud;
	if (!b || b.day !== day || !(i === 1 || i === 2)) return { code: 'swap' };
	if (b.swap >= 1 || b.slots[i].done || b.slots.every((s) => s.done)) return { code: 'swap' };
	const mode = mainMode(w.hist);
	const keep = b.slots.filter((_, j) => j !== i);
	const ex = new Set(keep.map((s) => budTemplate(s.k).group));
	const taken = new Set(b.slots.map((s) => s.k));
	const rnd = seeded(`${seed}:${day}:swap:${i}`);
	const pool = b.slots[i].where === 'mine'
		? minePool(w, day, b.slots[i].hero, ex)
		: personalPool(w, day, ex);
	const others = keep.reduce((p, s) => p * budTemplate(s.k).p2, 1);
	const next = shuffled(pool.filter((t) => !taken.has(t.k)), rnd).find((t) => others * t.p2 >= BOARD_TARGET);
	if (!next) return { code: 'swap' };
	b.slots[i] = slotOf(next, b.slots[i].where, b.slots[i].hero ?? null, mode);
	b.swap = 1;
	return { ok: true };
}

// The facts of one finished run of one hero (the server builds them in Room.finish; a guest gets them in `over`).
export function sanitizeFacts(f) {
	const n = (v, max) => (Number.isFinite(+v) ? Math.max(0, Math.min(max, Math.floor(+v))) : 0);
	if (!f || typeof f !== 'object') return null;
	return {
		present: n(f.present, 3600), mode: MODES.includes(f.mode) ? f.mode : 'night', hero: isHero(f.hero) ? f.hero : null,
		kills: n(f.kills, 1e6), bosses: n(f.bosses, 50), weapons: n(f.weapons, 20), lvl: n(f.lvl, 200), duos: n(f.duos, 20),
		awards: n(f.awards, 20), revives: n(f.revives, 500), knifeKills: n(f.knifeKills, 1e6), startLvl: n(f.startLvl, 20),
		...(!f.daily && Number.isInteger(f.smithy) ? { smithy: n(f.smithy, 8), smithyKills: n(f.smithyKills, 1e6) } : {}),
		daily: f.daily === true, squad: f.squad === true, horde: f.horde === true,
	};
}

// A run ended: history grows; on a weekday its facts move the tasks of today's board. Every newly closed task gives a
// seal (2 on a rested day; the rest is spent with the first closed task of the day), 3 seals make a bundle at once.
// source: 'run' — the run's own facts; 'squad' is reserved for the squad task of the next wave (closes one open place).
// Returns {done: [i…], seals, cases: new bundles, closed: the day is closed now, rested} or null (nothing to count).
export function applyRun(w, facts, day, seed, source = 'run') {
	const f = sanitizeFacts(facts);
	if (!f || f.horde) return null;
	w.hist = [...(w.hist ?? []), { h: f.hero, m: f.mode, sq: f.squad ? 1 : 0 }].slice(-HIST_KEEP);
	const b = ensureBoard(w, day, seed);
	if (!b) return null;
	const mode = mainMode(w.hist);
	const done = [];
	b.slots.forEach((s, i) => {
		if (s.done) return;
		const t = budTemplate(s.k);
		if (!t) return;
		const v = Math.max(0, t.v(f, s) || 0);
		if (t.kind === 'run') {
			s.prog = Math.max(s.prog, v);
			if (v >= s.thr[f.mode]) s.done = true;
		} else {
			// The day's threshold is fixed when the board is made (the one the player saw in the morning).
			s.prog += v;
			if (s.prog >= (s.need ?? s.thr[mode])) s.done = true;
		}
		if (s.done) {
			s.src = source;
			done.push(i);
		}
	});
	return { ...closeTasks(w, done, day), rested: b.rested };
}

function closeTasks(w, done, day) {
	const b = w.bud;
	if (!done.length) return { done, seals: 0, cases: 0, closed: false };
	// The first closed task of the day spends one rest (opening the lobby without playing spends nothing).
	if (w.last !== day) w.rest = Math.max(0, (b.restNow ?? 0) - (b.rested ? 1 : 0));
	w.last = day;
	const seals = done.length * (b.rested ? 2 : 1);
	w.seals = (w.seals ?? 0) + seals;
	const cases = Math.floor(w.seals / SEALS_PER_CASE);
	w.seals -= cases * SEALS_PER_CASE;
	w.cases = Math.min(999, (w.cases ?? 0) + cases);
	return { done, seals, cases, closed: b.slots.every((s) => s.done) };
}

// The text of a task as the player sees it (the threshold of the player's main mode, or of a run's mode).
export function budText(s, mode = 'lunch', smithy = false, forgeItems = false) {
	const t = budTemplate(s?.k);
	if (!t) return '';
	const need = t.kind === 'day' ? s.need ?? s.thr[mode] : s.thr[mode];
	// Keep the same slot ids, thresholds and completed seals when switching rule sets.
	if (smithy && forgeItems && s.k === 'arsenal') return `Собери ${need} ${need === 4 ? 'предмета' : 'предметов'} за забег`;
	if (smithy && forgeItems && s.k === 'duo') return 'Собери два предмета за забег';
	if (smithy && forgeItems && s.k === 'h_knives') return `${need} убийств за день Ножами или оружием с двумя предметами`;
	if (smithy && s.k === 'arsenal') return `Дойди до ${need === 4 ? 'IV' : 'V'} ступени ковки за забег`;
	if (smithy && s.k === 'duo') return 'Соедини два свойства оружия';
	if (smithy && s.k === 'h_knives') return `${need} убийств за день Ножами или оружием с двумя свойствами`;
	return t.text(need, s.hero);
}
// «3:12 / 5:00», «420 / 600»: progress of a task.
export function budProgress(s, mode = 'lunch') {
	const t = budTemplate(s?.k);
	if (!t) return '';
	const need = t.kind === 'day' ? s.need ?? s.thr[mode] : s.thr[mode];
	if (s.done) return '✓';
	if (need <= 1) return '';
	return t.group === 'present' ? `${clock(Math.min(s.prog, need))} / ${clock(need)}` : `${Math.min(s.prog, need)} / ${need}`;
}

const intIn = (v, max) => (Number.isFinite(+v) ? Math.max(0, Math.min(max, Math.floor(+v))) : 0);
// A stored board / history from a record or localStorage; garbage gives the empty state.
export function sanitizeBudState(raw) {
	const out = emptyBud();
	if (!raw || typeof raw !== 'object') return out;
	out.rest = intIn(raw.rest, REST_MAX);
	out.last = DAY_RE.test(String(raw.last)) ? raw.last : null;
	out.seals = intIn(raw.seals, SEALS_PER_CASE - 1);
	out.hist = (Array.isArray(raw.hist) ? raw.hist.slice(-HIST_KEEP) : [])
		.filter((x) => x && typeof x === 'object')
		.map((x) => ({ h: isHero(x.h) ? x.h : null, m: MODES.includes(x.m) ? x.m : 'night', sq: x.sq ? 1 : 0 }));
	out.past = (Array.isArray(raw.past) ? raw.past.slice(-7) : [])
		.filter((p) => Array.isArray(p) && DAY_RE.test(String(p[0])) && Array.isArray(p[1]))
		.map(([d, ks]) => [d, ks.filter((k) => BY_K.has(k)).slice(0, BUD_SLOTS)]);
	const b = raw.bud;
	if (b && typeof b === 'object' && DAY_RE.test(String(b.day)) && Array.isArray(b.slots) && b.slots.length === BUD_SLOTS) {
		const slots = b.slots.map((s) => {
			const t = budTemplate(s?.k);
			if (!t) return null;
			return {
				k: t.k, where: ['portal', 'personal', 'mine'].includes(s.where) ? s.where : 'personal',
				...(isHero(s.hero) ? { hero: s.hero } : {}),
				thr: { lunch: intIn(s.thr?.lunch, 1e6) || t.thr.lunch, night: intIn(s.thr?.night, 1e6) || t.thr.night },
				need: intIn(s.need, 1e6) || t.thr.lunch, prog: intIn(s.prog, 1e7), done: s.done === true,
				src: s.src === 'run' || s.src === 'squad' ? s.src : null,
			};
		});
		if (slots.every(Boolean)) out.bud = { day: b.day, rested: b.rested === true, restNow: intIn(b.restNow, REST_MAX), swap: intIn(b.swap, 1), slots };
	}
	return out;
}
