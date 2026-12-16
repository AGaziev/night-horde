// #139/#432: «Лавка Свечника». Things of a player's line — a nickname («прозвище») after the name, a sign before it and
// a plate behind the line — come only from the Candler's bundles (bundles.js); nothing is bought directly. Огарки (🕯)
// are earned by ordinary runs and buy bundles. Nothing here touches strength, balance or player colours.
// Rarities are the team_gamedesign decision #432 §1.1: the old prices 40–60 → Копоть, 100–150 → Свеча, 300 → Звезда.
import { SHEETS, FACETS, facetBit } from './ogranka.js';

export const SHOP_SLOTS = Object.freeze(['title', 'sign', 'plate', 'weapon']);
export const SLOT_NAMES = Object.freeze({ title: 'Прозвище', sign: 'Знак', plate: 'Табличка', weapon: 'Облик оружия' });

const item = (slot, id, name, rarity, text, extra = {}) => {
	const sheet = slot === 'title' ? null : (slot === 'weapon' ? 'skin' : slot) + id.slice(1);
	const facets = FACETS.filter(key => !sheet || SHEETS[sheet].rows.includes(key));
	return Object.freeze({ id, slot, name, rarity, text, sheet, facets: Object.freeze(facets), ...extra });
};

// Order inside a slot is the shelf order (common first).
export const SHOP_ITEMS = Object.freeze([
	item('title', 't_midnight', 'Полуночник', 'soot', 'Для тех, кто играет, когда все ушли'),
	item('title', 't_lunch', 'Обеденный герой', 'soot', 'Десять минут — и снова за работу'),
	item('title', 't_window', 'Свет в окне', 'soot', 'Последним гасит лампу в офисе'),
	item('title', 't_sleepy', 'Сонный, но живой', 'soot', 'Дожил до рассвета на одном кофе'),
	item('title', 't_coffee', 'Кофе и клинок', 'soot', 'Для тех, кто приходит с кружкой'),
	item('title', 't_onemore', 'Ещё один забег', 'soot', 'Говорит это каждый обед'),
	item('title', 't_standup', 'После планёрки', 'soot', 'Приходит в лобби с блокнотом'),
	item('title', 't_friday', 'Пятничный', 'soot', 'Неделя закрыта — ночь открыта'),
	item('title', 't_afterlunch', 'Отвечу после обеда', 'soot', 'Статус «не беспокоить» на десять минут'),
	item('title', 't_clover', 'Тот, кто взял Клевер', 'candle', 'Удача — тоже навык'),
	item('title', 't_dawnfive', 'Без пяти рассвет', 'candle', 'Всегда на волоске, всегда успевает'),
	item('title', 't_master', 'Хозяин ночи', 'star', 'Ночь знает его по имени', { legend: true }),
	item('sign', 's_candle', 'Свеча', 'soot', 'Тихий свет до утра', { cell: 'sign:candle' }),
	item('sign', 's_key', 'Ключ', 'soot', 'Открывает любые двери склепа', { cell: 'sign:key' }),
	item('sign', 's_clip', 'Скрепка-оберег', 'soot', 'Скрепляет даже самые хрупкие планы'),
	item('sign', 's_inkwell', 'Чернильница', 'soot', 'Записать ещё одну историю'),
	item('sign', 's_horseshoe', 'Подкова-гвоздь', 'soot', 'Прибить удачу над дверью'),
	item('sign', 's_hourglass', 'Песочные часики', 'soot', 'До утра ещё целая ночь'),
	item('sign', 's_owl', 'Сова', 'candle', 'Не спит, пока не рассветёт', { cell: 'sign:owl' }),
	item('sign', 's_moon', 'Месяц', 'candle', 'Ночной знак тех, кто дежурит', { cell: 'sign:moon' }),
	item('sign', 's_mug', 'Кружка', 'candle', 'Пар над кружкой — лучший оберег', { cell: 'sign:mug' }),
	item('sign', 's_lantern', 'Фонарь-череп', 'candle', 'Светит тем, кто не боится', { cell: 'sign:lantern' }),
	item('sign', 's_raven', 'Ворон', 'star', 'Взмахивает крыльями у вашего имени', { cell: 'sign:raven0', cell2: 'sign:raven1', legend: true }),
	item('plate', 'p_parchment', 'Пергамент', 'soot', 'Старая бумага летописца'),
	item('plate', 'p_iron', 'Кованое железо', 'candle', 'Полосы и заклёпки'),
	item('plate', 'p_stars', 'Звёздная ночь', 'candle', 'Ясное небо над ордой'),
	item('plate', 'p_table', 'Стол при свече', 'candle', 'За этим столом ждут до рассвета'),
	item('plate', 'p_board', 'Доска объявлений', 'candle', 'Здесь собирают отряд'),
	item('plate', 'p_dawn', 'Рассветная', 'star', 'Медленный восход за вашим именем', { legend: true }),
	item('weapon', 'w_knife_feather', 'Ножи-перья', 'flame', 'Для Ножей', { attack: 'knife' }),
	item('weapon', 'w_knife_office', 'Канцелярские ножи', 'flame', 'Для Ножей', { attack: 'knife' }),
	item('weapon', 'w_bolt_candle', 'Свечные искры', 'flame', 'Для Искры', { attack: 'bolt' }),
	item('weapon', 'w_sickle_moon', 'Серп-полумесяц', 'flame', 'Для Серпа', { attack: 'sickle' }),
	item('weapon', 'w_spear_quill', 'Копьё-перо', 'flame', 'Для Копья', { attack: 'spear' }),
	item('weapon', 'w_orbit_mug', 'Хоровод кружек', 'flame', 'Для Хоровода', { attack: 'orbit' }),
]);

const BY_ID = new Map(SHOP_ITEMS.map((it) => [it.id, it]));

export const shopItem = (id) => (typeof id === 'string' && BY_ID.has(id) ? BY_ID.get(id) : null);
export const sanitizeShopId = (id) => shopItem(id)?.id ?? null;
export const sanitizeOwned = (list) => [...new Set((Array.isArray(list) ? list.slice(0, SHOP_ITEMS.length * 2) : []).map(sanitizeShopId).filter(Boolean))];
export const emptyWear = () => ({ title: null, sign: null, plate: null, weapon: null });

// Private collection and remembered choices. Never take a public facet as proof of ownership.
export function collection(raw) {
	const own = sanitizeOwned(raw?.own), fac = {}, pick = {};
	for (const id of own) {
		const bits = raw.fac?.[id];
		if (!Number.isInteger(bits) || bits <= 0 || bits > 31) continue;
		const allowed = shopItem(id).facets.reduce((mask, key) => mask | facetBit(key), 0);
		if (bits & allowed) fac[id] = bits & allowed;
		const key = raw.pick?.[id];
		if (fac[id] & facetBit(key)) pick[id] = key;
	}
	return { own, fac, pick, wear: sanitizeWear(raw?.wear, own, pick) };
}

// What a player wears: one item per slot, of that slot. With `own` only owned items stay (the server's check);
// without it any catalog item passes (guests, like their hero list, and what the room shows).
export function sanitizeWear(wear, own = null, pick = {}) {
	const out = emptyWear();
	if (!wear || typeof wear !== 'object') return out;
	for (const slot of SHOP_SLOTS) {
		const it = shopItem(wear[slot]);
		if (!it || it.slot !== slot || (own && !own.includes(it.id))) continue;
		out[slot] = it.id;
		const key = own ? pick[it.id] : wear.facets?.[slot];
		if (it.facets.includes(key)) (out.facets ??= {})[slot] = key;
	}
	return out;
}
export const wearEmpty = (w) => !w || SHOP_SLOTS.every((s) => !w[s]);

// UTC date «2026-12-10»: the day of the weekday board, of the daily cap of огарки and of the daily challenge payout.
export const utcDay = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

// Russian plural of «огарок»: 1 огарок, 2 огарка, 5 огарков.
export function ogWord(n) {
	const a = Math.abs(n) % 100, b = a % 10;
	return a > 10 && a < 20 ? 'огарков' : b === 1 ? 'огарок' : b >= 2 && b <= 4 ? 'огарка' : 'огарков';
}

export const SHOP_ERRORS = Object.freeze({
	vow: 'Эта огранка недоступна для Зарока',
	stale: 'Зарок уже изменён. Проверьте текущую цель',
	storage: 'Браузер не сохраняет изменения',
	locks: 'Кошелёк только для чтения. Браузер не поддерживает блокировку вкладок',
	funds: 'Не хватает огарков',
	item: 'Такой вещи нет',
	run: 'Лавка открыта в меню и лобби, не в забеге',
	wearChanged: 'Наряд уже изменён. Проверьте надетую вещь',
	wear: 'Эта вещь ещё не выпала из свёртка',
	cases: 'Свёртков нет — их дают будники',
	swap: 'Замена на сегодня уже использована',
	circle: 'Свёрток лежит у костра — вскройте его там или заберите',
	wait: 'Лавка ещё загружается — попробуйте через секунду',
});
export const shopError = (code, need = 0) => (code === 'funds' && need > 0 ? `Не хватает ${need} 🕯` : SHOP_ERRORS[code] ?? 'Не получилось');

// Put on (id) or take off (null) an owned item of a slot.
// Only an explicit confirmation may replace the slot and choose a facet together.
// A legacy facet change must never re-equip an item removed by another tab.
export function wearItem(w, slot, id, facet, equip = false, expectedId) {
	if (equip !== false && (equip !== true || facet === undefined)) return { code: 'wear' };
	if (!SHOP_SLOTS.includes(slot)) return { code: 'wear' };
	// Legacy removals have no expectedId. A new one must still target the item the player saw.
	if (expectedId !== undefined) {
		if (id !== null || shopItem(expectedId)?.slot !== slot) return { code: 'wear' };
		if (w.wear[slot] !== expectedId) return { code: 'wearChanged' };
	}
	const it = shopItem(id);
	if (id !== null && (!it || it.slot !== slot || !w.own.includes(id))) return { code: 'wear' };
	if (facet !== undefined) {
		if (!it || (!equip && w.wear[slot] !== id)) return { code: 'wear' };
		if (facet !== 'native' && (!it.facets.includes(facet) || !(w.fac?.[id] & facetBit(facet)))) return { code: 'wear' };
		if (facet === 'native') delete w.pick?.[id];
		else (w.pick ??= {})[id] = facet;
	}
	w.wear = sanitizeWear({ ...w.wear, [slot]: id }, w.own, w.pick);
	return { ok: true };
}

// #432: огарки a day (UTC) — one cap for all runs of the day, the «Печать дня» included (будники v3 §3.4). A refund for
// a bundle when everything is collected is outside it. Returns how many of n are paid and moves w.ogDay.
export const OG_DAY_CAP = 60;
export function payDay(w, n, day) {
	const used = w.ogDay?.day === day ? Math.max(0, w.ogDay.n | 0) : 0;
	const paid = Math.max(0, Math.min(Math.max(0, n | 0), OG_DAY_CAP - used));
	w.ogDay = { day, n: used + paid };
	return paid;
}
export const sanitizeOgDay = (v) => (v && typeof v === 'object' && /^\d{4}-\d{2}-\d{2}$/.test(String(v.day)) ? { day: v.day, n: Math.max(0, Math.min(OG_DAY_CAP, Math.floor(+v.n) || 0)) } : null);
