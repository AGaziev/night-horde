// #670. The server draws the hand. Its descriptions and dependencies are shared with the HUD and archive.
const item = (name, group, icon, desc) => ({ name, group, icon, desc });
export const ITEM_DEFS = {
	back: item('Серп', 'form', 'sickle', 'Оружие возвращается и бьёт ещё раз. Каждый удар слабее на 25%.'),
	fan: item('Призма', 'form', 'prism', 'Три направления. Каждая ветвь наносит 52% урона.'),
	echo: item('Эхо', 'form', 'echo', 'Повтор с прежнего места через 0,48 с с половиной урона.'),
	cord: item('Струна', 'form', 'bond', 'От места удара к тебе тянется нить на 2,6 с. Режет каждого один раз.'),
	tar: item('Смола', 'effect', 'ember', 'Удар метит врага. Попади по нему ещё раз за 2,8 с для взрыва.'),
	frost: item('Иней', 'effect', 'frost', 'На 1,7 с замедляет обычных врагов на 65%, боссов на 40%.'),
	spark: item('Заряд', 'effect', 'lightning', 'Три попадания за 3 с бьют молнией по цели и двум соседям.'),
	venom: item('Яд', 'effect', 'flask', 'Доза бьёт раз в 0,6 с в течение 3 с. До трёх доз на врага.'),
	width: item('Размах', 'stat', 'area', 'Удары шире на 35%. Растут и радиусы взрывов и полей.'),
	wheel: item('Маховик', 'stat', 'haste', 'Атаки чаще на 75%, удары вдвое слабее. Эффекты сохраняют силу.'),
	stand: item('Сошки', 'stat', 'counterweight', 'После 0,55 с без движения частота атак +120%. Шаг снимает бонус.'),
	boots: item('Шпоры', 'stat', 'swift', 'В движении частота атак +90%. На месте частота падает на 25%.'),
	chain: item('Детонация', 'rule', 'bomb', 'При гибели враг под действием эффекта или Оков взрывается.'),
	field: item('Слепок', 'rule', 'trail', 'Первый удар оставляет поле на 2,6 с. Оно бьёт и передаёт эффекты.'),
	lock: item('Оковы', 'rule', 'traps', 'Три попадания за 1,5 с останавливают врага на 1,6 с. Боссы невосприимчивы.'),
	clock: item('Сжатие времени', 'rule', 'hourglass', 'Ускорение атак разгоняет ещё и Яд, Эхо и Слепок.'),
};
export const ITEM_IDS = Object.keys(ITEM_DEFS);
export const ITEM_WINDOW = 18;
// Earliest and latest active seconds in Lunch, and the shared XP level for the earliest draw.
// Opening hand is always at 5s. No window can overlap the next, even with an instant level spike.
export const ITEM_STEPS = [
	{ from: 5, by: 5, level: 1 },
	{ from: 38, by: 58, level: 5 },
	{ from: 90, by: 110, level: 10 },
	{ from: 145, by: 165, level: 16 },
	{ from: 200, by: 230, level: 22 },
	{ from: 267, by: 295, level: 29 },
	{ from: 335, by: 365, level: 37 },
	{ from: 405, by: 435, level: 46 },
];
const statuses = ['tar', 'frost', 'spark', 'venom', 'lock'];
const haste = ['boots', 'stand', 'wheel'];
const targets = ['venom', 'echo', 'field'];
const has = (items, ids) => ids.some(id => items.includes(id));
function missing(id, items) {
	if (id === 'chain') return Number(!has(items, statuses));
	if (id === 'clock') return Number(!has(items, haste)) + Number(!has(items, targets));
	return 0;
}

export function itemNeed(id, items) {
	if (!missing(id, items)) return '';
	if (id === 'chain') return 'Нужен эффект или Оковы';
	if (!has(items, targets)) return has(items, haste) ? 'Нужны Яд, Эхо или Слепок' : 'Нужны ускорение и Яд, Эхо или Слепок';
	return 'Нужны Шпоры, Сошки или Маховик';
}

export function itemHint(id, items, hero) {
	const wait = itemNeed(id, items);
	if (wait) return wait;
	const next = items.includes(id) ? items : [...items, id];
	const ready = items.find(k => missing(k, items) && !missing(k, next));
	if (ready) return 'Заработает «' + ITEM_DEFS[ready].name + '»';
	const pair = (a, b) => (a === id && items.includes(b)) || (b === id && items.includes(a));
	if (pair('back', 'tar')) return 'Удар на возврате взорвёт метку';
	if (pair('stand', 'boots')) return 'На ходу Шпоры, на месте Сошки';
	if (next.includes('clock') && !missing('clock', next) && (id === 'clock' || haste.includes(id) || targets.includes(id))) {
		const faster = targets.filter(t => next.includes(t)).map(t => ITEM_DEFS[t].name);
		return (faster.length > 1 ? 'Ускорятся ' : 'Ускорится ') + faster.join(', ');
	}
	if (id === 'back') {
		if (hero === 'stormcaller') return 'Молния вернётся по той же цепи';
		if (hero === 'smith' || hero === 'knight' || hero === 'herald') return 'Обратный удар к центру';
		return 'Сместись, чтобы изменить путь назад';
	}
	if (next.includes('field') && has(next, statuses) && (id === 'field' || statuses.includes(id))) return 'Поле передаст эффекты оружия';
	if (next.includes('cord') && has(next, statuses) && (id === 'cord' || statuses.includes(id))) return 'Нить тоже передаст эффекты';
	if (id === 'cord') return 'Пересеки путь погони натянутой нитью';
	if (id === 'chain') return 'Своди отмеченных врагов вместе';
	if (id === 'tar' && items.includes('echo')) return 'Эхо может взорвать метку';
	if (id === 'width' && has(items, ['tar', 'chain', 'field'])) return 'Больше площадь действия';
	if (id === 'fan' && hero === 'stormcaller') return 'Цепи ищут разных врагов';
	if (hero === 'alchemist' && statuses.includes(id)) return 'Лужа даёт эффект каждому один раз';
	if (id === 'field') return 'Урон полей не складывается';
	if (id === 'stand' && has(items, ['spark', 'lock', 'tar'])) return 'Остановись для серии попаданий';
	if (id === 'wheel' && has(items, statuses)) return 'Чаще срабатывают эффекты';
	return '';
}

// Limit droughts by hands shown, never by what the player chose. Don't offer a dead rule on the last pick.
export function itemOptions(items, history, rng = Math.random) {
	const remaining = ITEM_STEPS.length - history.length - 1;
	const pool = ITEM_IDS.filter(k => !items.includes(k) && missing(k, items) <= remaining);
	const last = history.at(-1) ?? [];
	const dry = group => history.length >= 2 && history.slice(-2).every(a => a.every(k => ITEM_DEFS[k].group !== group));
	const options = [];
	function draw(groups, live = false) {
		const free = pool.filter(k => !options.includes(k) && (!live || !missing(k, items)));
		const preferred = free.filter(k => groups.includes(ITEM_DEFS[k].group));
		const choices = preferred.length ? preferred : free;
		const fresh = choices.filter(k => !last.includes(k));
		const list = fresh.length ? fresh : choices;
		if (list.length) options.push(list[Math.floor(rng() * list.length)]);
	}
	if (!history.length || dry('form')) draw(['form']);
	if (dry('rule')) draw(['rule']);
	if (!options.length) draw(rng() < .5 ? ['form', 'effect'] : ['effect', 'rule']);
	if (options.length === 1) draw(['effect', 'stat'], true);
	draw([], !options.some(k => !missing(k, items)));
	// Prefer a working, unconditional pick for players who keep moving and let the timer expire.
	let index = options.findIndex(k => !missing(k, items) && !['boots', 'stand', 'wheel', 'fan', 'back'].includes(k));
	if (index < 0) index = options.findIndex(k => !missing(k, items));
	return { options, index };
}
