// #662. The short choice in the HUD describes where this hero's next hit comes from.
import { SMITHY_PROPERTIES as properties } from './smithy.js';

const motions = {
	knight: ['Две дуги', 'Обратный взмах', 'Лёд по дуге', 'Взрыв у щита', 'две дуги', 'взмах к щиту'],
	witch: ['Две искры', 'Возврат искры', 'Ледяная искра', 'Взрыв искры', 'две искры', 'искры назад'],
	ranger: ['Два крыла веера', 'Ножи летят назад', 'Ледяной веер', 'Взрыв в веере', 'два ножа', 'ножи назад'],
	herald: ['Две волны', 'Звон идёт к тебе', 'Лёд по кругу', 'Взрыв звона', 'две волны', 'звон к тебе'],
	smith: ['Два круга молотов', 'Молоты у плеча', 'Лёд на орбите', 'Взрыв от молота', 'два круга', 'малый круг'],
	stormcaller: ['Две цепи', 'Разряд идёт назад', 'Лёд по цепи', 'Взрыв разряда', 'две цепи', 'ток к цели'],
	alchemist: ['Два потока', 'Зелье стекает', 'Лёд в луже', 'Взрыв в луже', 'два потока', 'к центру лужи'],
	spearmaiden: ['Два острия', 'Копьё летит назад', 'Ледяное копьё', 'Взрыв у острия', 'два острия', 'к рукам'],
};

const hotPrism = {
	knight: 'Три дуги', witch: 'Три искры', ranger: 'Три ножа', herald: 'Три волны',
	smith: 'Три круга молотов', stormcaller: 'Три цепи', alchemist: 'Три потока', spearmaiden: 'Три острия',
};

export function smithyEffect(hero, pair, temperedPrism = false) {
	const [first, second] = pair;
	const words = motions[hero];
	if (!words || !properties.includes(first)) return '';
	const start = first === 'prism' && temperedPrism ? hotPrism[hero] : words[properties.indexOf(first)];
	if (!second) return start;
	const fork = temperedPrism ? hotPrism[hero].toLowerCase() : words[4];
	if (first === 'sickle' && second === 'prism') return 'На возврате — ' + fork;
	if (first === 'prism' && second === 'sickle') return start + ' → ' + words[5];
	const end = {
		prism: fork, sickle: words[5],
		frost: first === 'prism' ? 'лёд на концах' : 'лёд',
		bomb: first !== 'prism' ? 'взрыв' : temperedPrism ? 'три взрыва' : 'два взрыва',
	};
	return start + ' → ' + end[second];
}

// Only the hammer animation needs the active order on other clients. Two base-5 digits encode
// the two half-turns. A tempered split gets a third radius, a tempered return a deeper sweep.
export function smithyOrbitCode(pair, prism, sickle) {
	return properties.indexOf(pair[0]) + 1 + (properties.indexOf(pair[1]) + 1) * 5
		+ (prism ? 25 : 0) + (sickle ? 50 : 0);
}

export function smithyOrbitRadius(tm, rps, i, r, code) {
	if (!code) return r;
	const half = (tm * rps * 2) % 2;
	const effect = half < 1 ? code % 5 : Math.floor(code / 5) % 5;
	const u = half % 1;
	const weight = Math.sin(Math.PI * u);
	switch (effect) {
		case 1: return r * (1 + weight * (Math.floor(code / 25) % 2 ? [-0.38, 0.63, 0][i % 3] : i % 2 ? 0.54 : -0.29));
		case 2: return r * (1 - weight * (code >= 50 ? 0.61 : 0.43));
		case 3: return r * (1 + weight * 0.26);
		case 4: return r * (1 + weight * u * 0.77);
		default: return r;
	}
}
