// #432: «свёртки Свечника» — the Candler's bundles. A bundle is earned by the weekday board (budniki.js: 3 seals = 1
// bundle) or bought for огарки, and opened alone in the shop or together in «Круг у костра» in the lobby. It always
// brings something the player does not have: a new item of the rolled rarity. Odds, both guarantees and the journal
// are shown before opening; nothing is sold for money, traded or given away (design #139, calm.md rules 4–7).
// The same code rolls on the server (portal users: the record) and in the browser (guests: localStorage).
import { SHOP_ITEMS, shopItem } from './shop.js';

// Rarity of an item is in the catalog (shop.js `rarity`). Order is from common to rare. Colours are the wax of the seal
// and the flame over an opened bundle: none of them is a player colour, red (danger) or bright gold (rescue).
export const RARITY_ORDER = Object.freeze(['soot', 'candle', 'flame', 'star']);
export const RARITY = Object.freeze({
	soot: Object.freeze({ id: 'soot', name: 'Копоть', chance: 58, color: '#8d92ad', refund: 15 }),
	candle: Object.freeze({ id: 'candle', name: 'Свеча', chance: 30, color: '#e8dcc0', refund: 30 }),
	flame: Object.freeze({ id: 'flame', name: 'Пламя', chance: 10, color: '#ff8a3d', refund: 60 }),
	star: Object.freeze({ id: 'star', name: 'Звезда', chance: 2, color: '#fff4e0', refund: 150 }),
});
// Hard guarantees: the N-th bundle since the last one of that rarity (or rarer) brings it for sure.
export const PITY = Object.freeze({ flame: 6, star: 25 });
export const BUNDLE_PRICE = 150; // огарки for one bundle (design #139 §6)
export const JOURNAL_KEEP = 50;
export const CASES_MAX = 999;

const rank = (r) => RARITY_ORDER.indexOf(r);
export const rarityOf = (id) => shopItem(id)?.rarity ?? null;
export const itemsOf = (r) => SHOP_ITEMS.filter((it) => it.rarity === r);
// Rarities that exist in the catalog: one with no item at all (graphics not made yet) is not rolled and not shown.
export const liveRarities = () => RARITY_ORDER.filter((r) => itemsOf(r).length > 0);
const rankOf = rank;
export { rankOf };

const intIn = (v, max) => (Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);

export const emptyPity = () => ({ f: 0, s: 0 });
export function sanitizePity(p) {
	return { f: intIn(p?.f, PITY.flame - 1), s: intIn(p?.s, PITY.star - 1) };
}

// A journal row: {d: «2026-12-10», r: rarity, id?: item, og?: refund, by?: name of the bundle's owner (circle)}.
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export function sanitizeJournal(list) {
	const out = [];
	for (const e of Array.isArray(list) ? list.slice(-JOURNAL_KEEP) : []) {
		if (!e || typeof e !== 'object' || !RARITY[e.r] || !DAY_RE.test(String(e.d))) continue;
		const row = { d: e.d, r: e.r };
		if (shopItem(e.id)) row.id = e.id;
		else if (e.og > 0) row.og = intIn(e.og, 1000);
		else continue;
		if (typeof e.by === 'string' && e.by) row.by = e.by.slice(0, 20);
		out.push(row);
	}
	return out;
}

// Which rarities still hold something new for the player (an empty rarity of the catalog holds nothing).
export function freshRarities(own) {
	const has = new Set(own ?? []);
	return RARITY_ORDER.filter((r) => itemsOf(r).some((it) => !has.has(it.id)));
}

// The chances of the next bundle — the same numbers the roll uses, so the «Шансы» screen shows exactly what is rolled
// (team_gamedesign decision #432 §1.2). A rarity with nothing new for the player (empty in the catalog or collected)
// hands its whole weight to the nearest LOWER rarity that has something new, or else to the nearest higher one: an
// empty rarity never raises the chance of Звезда. When everything is collected the bundle rolls the base weights of the
// rarities of the catalog and brings огарки back (`refund`). The guarantees count only while their rarity has something
// new for the player; otherwise they are frozen and shown as such.
export function oddsFor(w) {
	const fresh = freshRarities(w?.own);
	const p = sanitizePity(w?.pity);
	const weight = Object.fromEntries(RARITY_ORDER.map((r) => [r, 0]));
	const refund = fresh.length === 0;
	if (refund) {
		for (const r of liveRarities()) weight[r] = RARITY[r].chance;
	} else {
		for (const r of RARITY_ORDER) {
			if (fresh.includes(r)) {
				weight[r] += RARITY[r].chance;
				continue;
			}
			const down = [...fresh].reverse().find((x) => rank(x) < rank(r));
			const up = fresh.find((x) => rank(x) > rank(r));
			weight[down ?? up] += RARITY[r].chance;
		}
	}
	const starOn = fresh.includes('star'), flameOn = fresh.includes('flame');
	let forced = null;
	if (starOn && p.s >= PITY.star - 1) forced = ['star'];
	else if (flameOn && p.f >= PITY.flame - 1) forced = ['flame', 'star'].filter((r) => fresh.includes(r));
	if (forced) {
		for (const r of RARITY_ORDER) weight[r] = forced.includes(r) ? RARITY[r].chance : 0;
	}
	const sum = RARITY_ORDER.reduce((s, r) => s + weight[r], 0) || 1;
	const odds = Object.fromEntries(RARITY_ORDER.map((r) => [r, Math.round((weight[r] / sum) * 1000) / 10]));
	return {
		odds, weight, refund, live: liveRarities(),
		flameIn: flameOn ? PITY.flame - p.f : null, starIn: starOn ? PITY.star - p.s : null,
	};
}

export function rollRarity(w, rnd = Math.random) {
	const { weight } = oddsFor(w);
	const sum = RARITY_ORDER.reduce((s, r) => s + weight[r], 0);
	let x = rnd() * sum;
	for (const r of RARITY_ORDER) {
		if (!weight[r]) continue;
		x -= weight[r];
		if (x < 0) return r;
	}
	return [...RARITY_ORDER].reverse().find((r) => weight[r] > 0) ?? 'soot';
}

// #427 hook: what a bundle brings when the player has every item. Until огранки come it is огарки back (the «повтор»
// table; outside the daily cap of огарки — nothing burns, calm.md rule 3). A later wave registers
// `complete(w, rarity, rnd)` → content ({r, facet…}) or null, and `fresh(w)` to count огранки as something new.
export const BUNDLE_HOOKS = { complete: null };

// What one bundle brings to its owner: {r, id} (a new item) or {r, og} (everything is collected). Pure: w is not changed.
export function rollBundle(w, rnd = Math.random) {
	const r = rollRarity(w, rnd);
	const own = new Set(w?.own ?? []);
	const fresh = itemsOf(r).filter((it) => !own.has(it.id));
	if (fresh.length) return { r, id: fresh[Math.floor(rnd() * fresh.length) % fresh.length].id };
	const ext = BUNDLE_HOOKS.complete?.(w, r, rnd);
	if (ext) return { r, ...ext };
	return { r, og: RARITY[r].refund };
}

// The guarantees move with what the player RECEIVED (in the circle — the content of their own bundle, #484): Звезда resets
// the star counter, Пламя or Звезда the flame one; otherwise a counter grows while its rarity has something new.
export function advancePity(w, r, freshBefore = freshRarities(w.own)) {
	const p = sanitizePity(w.pity);
	w.pity = {
		f: rank(r) >= rank('flame') ? 0 : freshBefore.includes('flame') ? Math.min(PITY.flame - 1, p.f + 1) : 0,
		s: r === 'star' ? 0 : freshBefore.includes('star') ? Math.min(PITY.star - 1, p.s + 1) : p.s,
	};
}

// The player receives a content: a new item goes on the shelf (not worn), огарки go to the wallet; the guarantees
// move; one journal row (by: the owner of the bundle it came from — only in rows written before #484).
export function receive(w, content, day, by = null) {
	advancePity(w, content.r, freshRarities(w.own));
	if (content.id && shopItem(content.id)) {
		if (!w.own.includes(content.id)) w.own = [...w.own, content.id];
	} else if (content.og > 0) {
		w.og = Math.min(1e9, (w.og ?? 0) + intIn(content.og, 1000));
	}
	const row = { d: day, r: content.r, ...(content.id ? { id: content.id } : { og: content.og }) };
	if (by) row.by = by;
	w.jr = sanitizeJournal([...(w.jr ?? []), row]);
}

// Opening alone: one bundle from the stack. Returns {ok, content} and changes w, or {code}.
export function openBundle(w, day, rnd = Math.random) {
	if (!(w.cases > 0)) return { code: 'cases' };
	const content = rollBundle(w, rnd);
	w.cases -= 1;
	receive(w, content, day);
	return { ok: true, content };
}

// A bundle for огарки: the second source, dearer than the board (the daily cap of огарки keeps it from grinding).
export function buyBundle(w) {
	if ((w.og ?? 0) < BUNDLE_PRICE) return { code: 'funds', need: BUNDLE_PRICE - (w.og ?? 0) };
	if ((w.cases ?? 0) >= CASES_MAX) return { code: 'cases' };
	w.og -= BUNDLE_PRICE;
	w.cases = (w.cases ?? 0) + 1;
	return { ok: true };
}

// How many items of each rarity the player has: «Копоть 5/16».
export function shelfCount(own) {
	const has = new Set(own ?? []);
	return Object.fromEntries(liveRarities().map((r) => [r, { have: itemsOf(r).filter((it) => has.has(it.id)).length, of: itemsOf(r).length }]));
}

// Russian plural of «свёрток».
export function caseWord(n) {
	const a = Math.abs(n) % 100, b = a % 10;
	return a > 10 && a < 20 ? 'свёртков' : b === 1 ? 'свёрток' : b >= 2 && b <= 4 ? 'свёртка' : 'свёртков';
}
