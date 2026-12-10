// #139/#432: «Лавка Свечника». Things of a player's line — a nickname («прозвище») after the name, a sign before it and
// a plate behind the line — come only from the Candler's bundles (bundles.js); nothing is bought directly. Огарки (🕯)
// are earned by ordinary runs and buy bundles. Nothing here touches strength, balance or player colours.
// Rarities are the team_gamedesign decision #432 §1.1: the old prices 40–60 → Копоть, 100–150 → Свеча, 300 → Звезда.
// Пламя is kept for the weapon looks (#426); until they come it is empty and its weight goes to the rarity below.

export const SHOP_SLOTS = Object.freeze(['title', 'sign', 'plate']);
export const SLOT_NAMES = Object.freeze({ title: 'Прозвище', sign: 'Знак', plate: 'Табличка' });

const item = (slot, id, name, rarity, text, extra = {}) => Object.freeze({ id, slot, name, rarity, text, ...extra });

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
	item('sign', 's_owl', 'Сова', 'candle', 'Не спит, пока не рассветёт', { cell: 'sign:owl' }),
	item('sign', 's_moon', 'Месяц', 'candle', 'Ночной знак тех, кто дежурит', { cell: 'sign:moon' }),
	item('sign', 's_mug', 'Кружка', 'candle', 'Пар над кружкой — лучший оберег', { cell: 'sign:mug' }),
	item('sign', 's_lantern', 'Фонарь-череп', 'candle', 'Светит тем, кто не боится', { cell: 'sign:lantern' }),
	item('sign', 's_raven', 'Ворон', 'star', 'Взмахивает крыльями у вашего имени', { cell: 'sign:raven0', cell2: 'sign:raven1', legend: true }),
	item('plate', 'p_parchment', 'Пергамент', 'soot', 'Старая бумага летописца'),
	item('plate', 'p_iron', 'Кованое железо', 'candle', 'Полосы и заклёпки'),
	item('plate', 'p_stars', 'Звёздная ночь', 'candle', 'Ясное небо над ордой'),
	item('plate', 'p_dawn', 'Рассветная', 'star', 'Медленный восход за вашим именем', { legend: true }),
]);

const BY_ID = new Map(SHOP_ITEMS.map((it) => [it.id, it]));

export const shopItem = (id) => (typeof id === 'string' && BY_ID.has(id) ? BY_ID.get(id) : null);
export const sanitizeShopId = (id) => shopItem(id)?.id ?? null;
export const sanitizeOwned = (list) => [...new Set((Array.isArray(list) ? list.slice(0, SHOP_ITEMS.length * 2) : []).map(sanitizeShopId).filter(Boolean))];
export const emptyWear = () => ({ title: null, sign: null, plate: null });

// What a player wears: one item per slot, of that slot. With `own` only owned items stay (the server's check);
// without it any catalog item passes (guests, like their hero list, and what the room shows).
export function sanitizeWear(wear, own = null) {
	const out = emptyWear();
	if (!wear || typeof wear !== 'object') return out;
	for (const slot of SHOP_SLOTS) {
		const it = shopItem(wear[slot]);
		if (it && it.slot === slot && (!own || own.includes(it.id))) out[slot] = it.id;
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
	funds: 'Не хватает огарков',
	item: 'Такой вещи нет',
	run: 'Лавка открыта в меню и лобби, не в забеге',
	wear: 'Эта вещь ещё не выпала из свёртка',
	cases: 'Свёртков нет — их дают будники',
	swap: 'Замена на сегодня уже использована',
	circle: 'Свёрток лежит у костра — вскройте его там или заберите',
	wait: 'Лавка ещё загружается — попробуйте через секунду',
});
export const shopError = (code, need = 0) => (code === 'funds' && need > 0 ? `Не хватает ${need} 🕯` : SHOP_ERRORS[code] ?? 'Не получилось');

// Put on (id) or take off (null) an owned item of a slot.
export function wearItem(w, slot, id) {
	if (!SHOP_SLOTS.includes(slot)) return { code: 'wear' };
	if (id === null || id === undefined) {
		w.wear = { ...w.wear, [slot]: null };
		return { ok: true };
	}
	const it = shopItem(id);
	if (!it || it.slot !== slot || !w.own.includes(it.id)) return { code: 'wear' };
	w.wear = { ...w.wear, [slot]: it.id };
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
