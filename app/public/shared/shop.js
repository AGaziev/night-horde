// #139: «Лавка Свечника». Огарки (🕯) are earned by every ordinary run and spent only on looks of a player's line:
// a title, a sign before the name and a plate behind the line. Nothing here touches strength, balance or player colours.
// Prices and the formula are the team_gamedesign decision (Issue #139, design comment): one average run ≈ 25 🕯.

export const SHOP_SLOTS = Object.freeze(['title', 'sign', 'plate']);
export const SLOT_NAMES = Object.freeze({ title: 'Титул', sign: 'Знак', plate: 'Табличка' });

const item = (slot, id, name, price, text, extra = {}) => Object.freeze({ id, slot, name, price, text, ...extra });

// Order inside a slot is the shelf order (cheap first).
export const SHOP_ITEMS = Object.freeze([
	item('title', 't_midnight', 'Полуночник', 40, 'Для тех, кто играет, когда все ушли'),
	item('title', 't_lunch', 'Обеденный герой', 40, 'Десять минут — и снова за работу'),
	item('title', 't_window', 'Свет в окне', 60, 'Последним гасит лампу в офисе'),
	item('title', 't_sleepy', 'Сонный, но живой', 60, 'Дожил до рассвета на одном кофе'),
	item('title', 't_coffee', 'Кофе и клинок', 60, 'Для тех, кто приходит с кружкой'),
	item('title', 't_clover', 'Тот, кто взял Клевер', 100, 'Удача — тоже навык'),
	item('title', 't_dawnfive', 'Без пяти рассвет', 100, 'Всегда на волоске, всегда успевает'),
	item('title', 't_master', 'Хозяин ночи', 300, 'Ночь знает его по имени', { legend: true }),
	item('sign', 's_candle', 'Свеча', 40, 'Тихий свет до утра', { cell: 'sign:candle' }),
	item('sign', 's_key', 'Ключ', 60, 'Открывает любые двери склепа', { cell: 'sign:key' }),
	item('sign', 's_owl', 'Сова', 100, 'Не спит, пока не рассветёт', { cell: 'sign:owl' }),
	item('sign', 's_moon', 'Месяц', 100, 'Ночной знак тех, кто дежурит', { cell: 'sign:moon' }),
	item('sign', 's_mug', 'Кружка', 100, 'Пар над кружкой — лучший оберег', { cell: 'sign:mug' }),
	item('sign', 's_lantern', 'Фонарь-череп', 150, 'Светит тем, кто не боится', { cell: 'sign:lantern' }),
	item('sign', 's_raven', 'Ворон', 300, 'Взмахивает крыльями у вашего имени', { cell: 'sign:raven0', cell2: 'sign:raven1', legend: true }),
	item('plate', 'p_parchment', 'Пергамент', 60, 'Старая бумага летописца'),
	item('plate', 'p_iron', 'Кованое железо', 100, 'Полосы и заклёпки'),
	item('plate', 'p_stars', 'Звёздная ночь', 150, 'Ясное небо над ордой'),
	item('plate', 'p_dawn', 'Рассветная', 300, 'Медленный восход за вашим именем', { legend: true }),
]);

// Future goods of the same shelf (#140, #141): shown with a price, not sold yet.
export const SHOP_SOON = Object.freeze([
	Object.freeze({ id: 'soon_weapon', name: 'Скин оружия', price: 125, text: 'Новый вид любимого оружия — Issue #140' }),
	Object.freeze({ id: 'soon_hero', name: 'Скин героя', price: 200, text: 'Новый облик героя в бою — Issue #141' }),
	Object.freeze({ id: 'soon_legend', name: 'Легендарный скин героя', price: 300, text: 'С особой анимацией — Issue #141' }),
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

// UTC date «2026-12-10»: the day of «Товар дня» and of the daily challenge payout.
export const utcDay = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

// «Товар дня»: one catalog item at −25%, the same for everyone (FNV-1a of the UTC date).
export const DEAL_OFF = 0.25;
export function dealFor(day) {
	let h = 2166136261;
	for (const ch of String(day)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
	return SHOP_ITEMS[h % SHOP_ITEMS.length].id;
}
export function priceOf(id, day = utcDay()) {
	const it = shopItem(id);
	if (!it) return null;
	return it.id === dealFor(day) ? Math.round(it.price * (1 - DEAL_OFF)) : it.price;
}

// Russian plural of «огарок»: 1 огарок, 2 огарка, 5 огарков.
export function ogWord(n) {
	const a = Math.abs(n) % 100, b = a % 10;
	return a > 10 && a < 20 ? 'огарков' : b === 1 ? 'огарок' : b >= 2 && b <= 4 ? 'огарка' : 'огарков';
}

export const SHOP_ERRORS = Object.freeze({
	funds: 'Не хватает огарков',
	owned: 'Это уже куплено',
	item: 'Такого товара нет',
	run: 'Лавка открыта в меню и лобби, не в забеге',
	wear: 'Сначала купите этот товар',
	goal: 'Такую цель выбрать нельзя',
	wait: 'Кошелёк ещё загружается — попробуйте через секунду',
});
export const shopError = (code, need = 0) => (code === 'funds' && need > 0 ? `Не хватает ${need} 🕯` : SHOP_ERRORS[code] ?? 'Не получилось');

// One purchase on a wallet {og, own, wear}: the same rules for the server (portal) and the browser (guest).
// Returns {ok, price} and changes the wallet, or {code, need} and leaves it as it was. A bought item is worn at once.
export function buyItem(w, id, day = utcDay()) {
	const it = shopItem(id);
	if (!it) return { code: 'item' };
	if (w.own.includes(it.id)) return { code: 'owned' };
	const price = priceOf(it.id, day);
	if (w.og < price) return { code: 'funds', need: price - w.og };
	w.og -= price;
	w.own.push(it.id);
	w.wear = { ...w.wear, [it.slot]: it.id };
	if (w.goal === it.id) w.goal = null;
	return { ok: true, price };
}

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

export function setGoalItem(w, id) {
	if (id === null || id === undefined) {
		w.goal = null;
		return { ok: true };
	}
	const it = shopItem(id);
	if (!it || w.own.includes(it.id)) return { code: 'goal' };
	w.goal = it.id;
	return { ok: true };
}
