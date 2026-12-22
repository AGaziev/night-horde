// #685. Only the server draws a card. The same descriptions are used for a hand,
// the player's bag and a past run. The ordinary weapon book never lists future forms.
export const EVOLUTION = 6, FOLLOWUP = 7;
export const PIKE = { reach: 104, half: 45 };

const lines = [
	['ranger', 'teeth',
		['focus', 'Прицел', 'Остановись на миг, чтобы свести ножи в одну цель.', 'Снова беги для броска веером.'],
		['pierce', 'Навылет', 'Прицельные ножи пробивают первого врага.', 'Собери врагов в ряд и остановись.']],
	['witch', 'special',
		['sabbath', 'Шабаш', 'После рывка двойник отвлекает погоню.', 'До трёх врагов у двойника вызывают по копии.'],
		['cackle', 'Последний смех', 'Исчезая, двойник взрывается.', 'Оставь его на пути большой группы.']],
	['alchemist', 'special',
		['quicksilver', 'Живая ртуть', 'Из лужи за тобой катится капля. Веди её сквозь врагов.', 'Поймай каплю для волны из следующей колбы.'],
		['gild', 'Золото', 'Волна ртути превращает рядовых врагов в статуи на 1,5 с.', 'Сквозь статуи может пройти весь отряд.']],
	['alchemist', 'teeth',
		['fuel', 'Горючий след', 'На бегу оставляешь след. Колба поджигает его.', 'Проведи погоню по своему следу.'],
		['firewall', 'Огненная стена', 'След горит дольше и сжигает выстрелы Плевунов и Трубачей.', 'Оставь пламя между собой и врагом.']],
	['spearmaiden', 'teeth',
		['ranks', 'Прорыв', 'Разбегись прямо. Копьё растолкает рядовых врагов.', 'Обходи элиту и боссов. Берегись выстрелов.'],
		['hook', 'Зацеп', 'При прорыве копьё собирает кристаллы по бокам.', 'Веди клин вдоль россыпи.']],
	['stormcaller', 'special',
		['orb', 'Шаровая молния', 'Подбери шар для сильного удара в одну цель.', 'Оставь его в толпе, чтобы задеть до пяти врагов.'],
		['arc', 'Пробой', 'Разряд шара бьёт и тех, кто оказался на пути молнии.', 'Зайди с той стороны, где враги стоят в ряд.']],
	['knight', 'flag',
		['outpost', 'Застава', 'После толчка щит ещё 2 с задерживает врагов.', 'Постой и шагни в сторону погони. Можешь уйти.'],
		['rebound', 'Возврат щита', 'Щит возвращается к тебе и бьёт врагов по пути.', 'Оставь врагов между собой и щитом.']],
	['smith', 'special',
		['whirl', 'Раскрутка', 'После броска шагни вбок. Молот вернётся по дуге.', 'Отступай вдоль цепи для сильного прямого удара.'],
		['tremor', 'Сотрясение', 'Первый удар молота на дуге оглушает соседних врагов.', 'Закрути молот в сторону плотной группы.']],
	['herald', 'flag',
		['chime', 'Третий звон', 'Третья волна бьёт дальше и сильнее в твою сторону.', 'Шагни вбок, чтобы повернуть дугу.'],
		['reprise', 'Отбой', 'Дуга третьего звона возвращается и бьёт ещё раз.', 'Заведи под неё погоню.']],
];

// Same shape as common in arsenal.js. Each follow-up requires its own first card.
// The last two fields identify the owner and the illustration, never a recipe.
export const evolutionCards = Object.create(null);
const byHero = Object.create(null);
for (const [frame, [hero, icon, first, next]] of lines.entries()) {
	(byHero[hero] ??= []).push([first[0], next[0]]);
	for (const [id, title, action, note] of [first, next]) {
		const upgrade = id === next[0];
		evolutionCards[id] = [1, upgrade ? FOLLOWUP : EVOLUTION, title, action, note, icon,
			upgrade ? [first[0]] : null, hero, frame];
	}
}

// A hand counts when it is answered, not when XP arrives. A late joiner and a player
// with several unspent levels can both try the first move before its follow-up.
// Hands 8, 13, 18... are clear of the regular resilience hands (5, 10, 15...).
export function evolutionFor(hero, ids, b, seed, rejects) {
	const hand = ids.length + 1;
	if (hand < 8 || hand % 5 !== 3 || (hand === 8 && !b.teeth && !b.special)) return null;
	const choices = [];
	for (const [first, next] of byHero[hero] ?? []) {
		if (!b[first]) choices.push(first);
		else if (!b[next] && ids.length - ids.indexOf(first) > 3) choices.push(next);
	}
	// A replacement must change all three offers. With two eligible lines it
	// can swap to the other, otherwise T gives three ordinary alternatives.
	if (rejects >= choices.length) return null;
	const turn = (hand - 8) / 5;
	const start = hero === 'alchemist' && !!b.teeth !== !!b.special ? Number(!!b.teeth) : seed >>> 30;
	return choices[(start + turn + rejects) % choices.length];
}
