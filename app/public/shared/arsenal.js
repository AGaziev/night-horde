// #672. A hero always attacks with the same weapon. Level and time deliberately
// never enter this calculation. A hand stays valid while further levels accumulate.
import { BASE_MAGNET, DASH, HEROES, WEAPONS } from './content.js';
import { lineOpen, pretty, vitalCards, vitalInfo } from './forge-vitals.js';
import { EVOLUTION, EVOLUTION_HANDS, FOLLOWUP, RETIRED, evolutionCards, evolutionChoices, stormGrowth, retiredCards } from './evolutions.js';
// 1 шаг, 2 шага, 5 шагов.
const steps = n =>
	n + (n % 10 === 1 && n % 100 !== 11 ? ' шаг' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? ' шага' : ' шагов');
function generator(seed) {
	let x = seed >>> 0;
	return () => {
		x = (Math.imul(1664525, x) + 1013904223) >>> 0;
		return x / 4294967296;
	};
}
// Per-weapon tuning: damage, recovery in seconds, reach in world units.
const native = {
	spearmaiden: [40, 0.91, 402],
	ranger: [22, 0.72, 325],
	knight: [44, 0.72, 149],
	smith: [52, 1.08, 146],
	herald: [36, 0.74, 152],
	witch: [36, 0.57, 398],
	alchemist: [27, 1.18, 315],
	stormcaller: [28, 1.09, 336],
};
const icons = {
	cord: 'bond',
	spring: 'haste',
	flag: 'counterweight',
	teeth: 'prism',
	special: 'echo',
	blast: 'bomb',
	ice: 'frost',
	pin: 'traps',
	ash: 'ember',
	gem: 'trail',
	spur: 'swift',
	shutter: 'hourglass',
	scythe: 'sickle',
	hammer: 'counterweight',
	edge: 'lightning',
	gear: 'haste',
	width: 'area',
	spear: 'bond',
};
const signatures = {
	spearmaiden: [
		['Двузубец', 'Два копья идут рядом. Каждый зуб наносит 68% урона.', 'Держи толпу узкой колонной.'],
		['Поперечина', 'Через первого врага бьёт ещё одно копьё поперёк строя.', 'Бей по передней шеренге.'],
	],
	ranger: [
		['Игольница', 'Пять ножей веером вместо трёх. Каждый слабее на 22%.', 'Задевай оба края толпы.'],
		[
			'Ножны',
			'Нож застревает в земле. После шага вбок он летит в ближайшего врага.',
			'Сместись на 46 шагов от места броска.',
		],
	],
	knight: [
		['Волчок', 'После взмаха рубишь за спиной. Передний удар слабее на 12%.', 'Проходи между двумя группами.'],
		['Зубило', 'Взмах пускает узкую волну ещё на 155 шагов.', 'Подводи вторую линию к первой.'],
	],
	smith: [
		['Коромысло', 'Второй молот летит в обратную сторону. Каждый на 29% слабее.', 'Заводи врагов сразу с двух сторон.'],
		['Клепало', 'Падая за целью, молот бьёт по площади.', 'Держи плотную группу за первой целью.'],
	],
	herald: [
		[
			'Дальний звон',
			'Волны идут дальше, но бьют на 8% слабее.',
			'Держи преследователей на расстоянии.',
		],
		['Камертон', 'Через 0,38 с от первого попадания основной волны расходится малая.', 'Пометь переднего в плотной группе.'],
	],
	witch: [
		['Близнецы', 'Вторая искра огибает цель с другой стороны. Обе на 33% слабее.', 'Накладывай метки сразу двумя искрами.'],
		['Скачок', 'При попадании искра прыгает на две новые цели с половиной урона.', 'Веди искру в плотную стаю.'],
	],
	alchemist: [
		['Брызги', 'Две малые лужи по бокам основной. Боковые лужи вполсилы.', 'Перекрывай тропу поперёк.'],
		['Кипение', 'Исчезая, лужа взрывается в своём центре с силой удара.', 'Води врагов обратно в лужу.'],
	],
	stormcaller: [
		['Громоотвод', 'После последнего врага разряд возвращается в первого с силой 70%.', 'Оставляй громилу во главе строя.'],
		['Раскат', 'В конце цепи через 0,4 с бьёт гром по площади.', 'Веди погоню к концу цепи.'],
	],
};
// Descriptions used only by the level-choice rules. Older game types keep
// their original weapons, stories and passives from content.js.
export const styles = {
	knight: {
		line: 'Замри на полсекунды и шагни для удара щитом',
		attack: 'Меч рубит в сторону врагов. Задень троих одним взмахом, чтобы вернуть 1 здоровья. Срабатывает раз в 2 с.',
		perk: 'Постой полсекунды. Первый шаг толкнёт врагов щитом. В стойке союзники рядом получают на 10% меньше урона. После 12 попаданий следующий взмах сильнее и достаёт дальше.',
	},
	smith: {
		name: 'Молот на цепи',
		desc: 'Танк с цепным молотом',
		line: 'Раскали горн, чтобы усилить броски',
		attack: 'Молот летит за врага. На обратном пути бьют и молот, и вся цепь до руки.',
		perk: 'Удары по врагам вблизи и полученный урон раскаляют горн. Полный жар оглушает врагов ударом наковальни и усиливает броски на 1,5 с.',
		story: 'Цепь натягивается со звоном. Первый ряд встречает молот, второй попадает под звенья на обратном пути. Кузнец только крепче берётся за рукоять.',
	},
	herald: {
		name: 'Колокол',
		desc: 'Поддержка звуковыми волнами',
		line: 'Оставь колокол на три удара',
		attack: 'Колокол остаётся на месте на три удара. Врагов задевает край каждой волны.',
		story: 'Теперь колокол он носит с собой. Первый удар слышно за стенами, после второго отступают твари. На третьем друзья уже знают, куда бежать.',
	},
};
export const weaponName = hero => styles[hero]?.name ?? WEAPONS[HEROES[hero]?.weapon]?.name ?? 'Кузня';
export const HAMMER_REACH = 105;
const GUARD = 8;
const common = {
	// max, category, name, action for the NEXT copy, advice or cost, shape of icon
	cord: [
		3,
		0,
		'Шнур',
		(n, had) =>
			had
				? 'Можно натянуть до ' + n + ' шнуров сразу. Каждый режет врага один раз.'
				: 'В точке удара зацепится шнур. Шагни вбок, чтобы срезать погоню.' + (n > 1 ? ' До ' + n + ' шнуров сразу.' : ''),
		'На месте шнур не режет.',
		'cord',
	],
	spring: [
		4,
		0,
		'Пружина',
		(n, had) =>
			had ? 'В пружине помещается больше ударов. Запас до ' + (n + 1) + '.' : 'Бег заряжает до ' + (n + 1) + ' ударов. Замри на 0,2 с для залпа.',
		(n, had) => (had ? 'Для полной серии нужно пробежать дальше.' : 'Обычный удар слабее на 20%.'),
		'spring',
	],
	flag: [
		3,
		0,
		'Знамя',
		(n, had) =>
			had
				? 'Удары со знамени дают ' + (27 + n * 18) + '% урона вместо ' + (27 + had * 18) + '%.'
				: 'Постой 0,6 с и отойди. Знамя повторит твой удар с силой ' + (27 + n * 18) + '%.',
		'Новая остановка переносит знамя.',
		'flag',
	],
	teeth: [1, 1, '', '', '', 'teeth'],
	special: [1, 1, '', '', '', 'special'],
	blast: [
		4,
		2,
		'Петарда',
		(n, had) =>
			(had ? '' : 'Первый удар ставит метку. Второй за 3 с взрывает её на самом враге. ') + 'Взрыв наносит ' + (40 + 25 * n) + '% урона оружия.',
		'Повторный удар может прийти с другой стороны.',
		'blast',
	],
	ice: [
		3,
		2,
		'Иней',
		n => 'Задетые враги идут на ' + (27 + n * 13) + '% медленнее в течение 1,8 с.',
		'Боссов замедляет не больше чем на 40%.',
		'ice',
	],
	pin: [
		3,
		2,
		'Репей',
		n => 'Враг 3 с получает урон за каждые 25 шагов. Сила укола ' + (12 + 8 * n) + '% от удара.',
		'Дай раненым погнаться за тобой.',
		'pin',
	],
	ash: [
		3,
		2,
		'Угли',
		n => 'Подбитый враг оставляет в момент гибели жар на ' + pretty(1 + n * 0.7) + ' с.',
		'Проведи через него остальных.',
		'ash',
	],
	flint: [
		3,
		2,
		'Кремень',
		n => 'Подбери ' + (5 - n) + ' кристалла. Оружие сработает с места, где выпал последний.',
		'Подбирай добычу сбоку от толпы.',
		'gem',
	],
	spur: [
		3,
		2,
		'Острога',
		n => 'В начале рывка остаётся удар оружия на ' + (65 + 25 * n) + '% силы.',
		'Рывок пробивает брешь.',
		'spur',
	],
	shutter: [
		3,
		2,
		'Затвор',
		n => 'Каждый ' + [0, 'пятый', 'четвёртый', 'третий'][n] + ' обычный удар повторяется через 0,2 с оттуда же.',
		'Повтор тоже накладывает метки.',
		'shutter',
	],
	scythe: [
		2,
		1,
		'Серп',
		(n, had) =>
			had
				? 'Обратный срез стал шире и бьёт на 75% силы вместо 50%.'
				: 'От первого задетого врага к тебе идёт ' + (n > 1 ? 'широкий ' : '') + 'обратный срез с силой ' + (n > 1 ? 75 : 50) + '% удара.',
		(n, had) => (had ? 'Меняй угол на обратном пути.' : 'Прямой удар слабее на 15%.'),
		'scythe',
	],
	hammer: [
		2,
		1,
		'Литая рукоять',
		n => 'Удар тяжелее на ' + n * 34 + '%. Враг с полным здоровьем получит ещё 25%.',
		n => 'Частота ниже на ' + n * 16 + '%.',
		'hammer',
	],
	fly: [
		2,
		1,
		'Маховик',
		n => 'Частота выше на ' + n * 42 + '%. Метки срабатывают раньше.',
		n => 'Базовый удар слабее на ' + n * 20 + '%.',
		'spring',
	],
	blastCord: [
		1,
		3,
		'Запал',
		'После взрыва Петарды у выживших соседей остаётся новая метка.',
		'Следующий удар по ним вызовет взрыв.',
		'blast',
		['blast'],
	],
	rime: [
		2,
		3,
		'Ледоруб',
		n => 'Повторный удар по замёрзшей цели бьёт ещё ' + (n + 1) + ' соседей осколками.',
		'Взрыв и осколки не порождают цепь.',
		'ice',
		['ice'],
	],
	spindle: [
		1,
		3,
		'Вертлюг',
		'После среза колышек рывком выпускает оружие от себя.',
		'Один выстрел от каждого колышка.',
		'cord',
		['cord'],
	],
	stop: [1, 3, 'Спуск', 'Разворот на бегу тоже выпускает запас Пружины.', 'Набери заряд и развернись.', 'spur', ['spring']],
	two: [
		1,
		3,
		'Растяжка',
		'Струна между тобой и знаменем режет врагов. За ' + GUARD + ' попаданий даёт щит.',
		'Щит погасит один удар. В запасе только один.',
		'flag',
		['flag'],
	],
	fires: [
		1,
		3,
		'Горн',
		'Каждое попадание по врагу на углях наносит ещё половину урона оружия.',
		'Держи погоню внутри жара.',
		'ash',
		['ash'],
	],
	comb: [
		1,
		3,
		'Колючки',
		'Враг с Репеем делится им с теми, кого коснётся. Передаётся один раз.',
		'Сведи преследователей в кучу.',
		'pin',
		['pin'],
	],
	spool: [
		1,
		3,
		'Намотка',
		'Обратный срез подбирает кристаллы по пути к тебе.',
		'В бою кристаллы дают опыт.',
		'gem',
		['scythe'],
	],
	buckle: [
		1,
		3,
		'Скоба',
		'Рывок передвигает знамя в точку старта и сразу даёт с него удар.',
		'Можно менять фланг без остановки.',
		'flag',
		['flag'],
	],
	double: [
		1,
		3,
		'Двойной спуск',
		'Полный запас Пружины добавит один удар в 95% силы с точки, где начался разгон.',
		'Дождись последнего деления. Рядом с той точкой нужна цель.',
		'spring',
		['spring'],
	],
	edge: [Infinity, 4, 'Заточка', (n, had) => 'Урон основного удара +' + 12 * (n - had) + '% от исходного.', 'Остальные свойства сохранятся.', 'edge'],
	ratchet: [Infinity, 4, 'Шестерня', (n, had) => 'Частота атак +' + 9 * (n - had) + '% от исходной.', 'Форма удара сохраняется.', 'gear'],
	width: [8, 4, 'Обод', (n, had) => 'Зона попадания шире ещё на ' + 12 * (n - had) + '% от исходной.', 'Дальность остаётся прежней.', 'width'],
	grip: [6, 4, 'Балансир', (n, had) => 'Дальность оружия +' + 8 * (n - had) + '% от исходной.', 'Доставай следующий ряд.', 'spear'],
	cordWeight: [
		5,
		3,
		'Грузик',
		(n, had) => 'Шнуры держатся дольше на ' + pretty(0.5 * (n - had)) + ' с. Срез сильнее на ' + n * 22 + '% от силы оружия.',
		'Больше времени на шаг вбок.',
		'cord',
		['cord'],
	],
	pawl: [
		4,
		3,
		'Собачка',
		(n, had) => 'Для заряда Пружины нужно ' + steps(64 - n * 8) + ' вместо ' + (64 - had * 8) + '.',
		'Пружина быстрее набирает запас.',
		'spring',
		['spring'],
	],
	silk: [
		4,
		3,
		'Шёлк',
		n => 'Знамя достаёт на ' + n * 23 + ' шага дальше. Дистанция включения сокращена до ' + (72 - n * 9) + '.',
		'Фланг можно держать ближе.',
		'flag',
		['flag'],
	],
	stake: [
		4,
		3,
		'Картечь',
		n => 'Петарда бьёт на ' + n * 13 + ' шагов дальше.',
		'Больше соседей в зоне взрыва.',
		'blast',
		['blast'],
	],
	sink: [
		4,
		3,
		'Холодное железо',
		n => 'Иней держится ' + pretty(1.8 + n * 0.45) + ' с. Удар по замедленной цели сильнее на ' + n * 9 + '%.',
		'Повторное попадание обновляет Иней.',
		'ice',
		['ice'],
	],
	burr: [
		4,
		3,
		'Крючки',
		n => 'Репей ранит через каждые ' + (25 - n * 4) + ' шагов врага.',
		'Быстрые враги пострадают первыми.',
		'pin',
		['pin'],
	],
	reach: [5, 4, 'Магнит', (n, had) => 'Дальность подбора кристаллов вырастет ещё на ' + 22 * (n - had) + '.', 'Собирай опыт за спинами врагов.', 'gem'],
	boots: [5, 4, 'Подковы', (n, had) => 'Скорость движения +' + 8 * (n - had) + '% от исходной.', 'Влияет только на движение.', 'spur'],
	dash: [5, 4, 'Шпора', (n, had) => 'Перезарядка рывка короче на ' + pretty(0.24 * (n - had)) + ' с.', 'Проскакивай сквозь узкие места.', 'spur'],
	hold: [
		Infinity,
		4,
		'Пристрелка',
		(n, had) => 'Удар по тому же врагу в течение 1,5 с сильнее ещё на ' + 19 * (n - had) + '% от базового.',
		'Выбирай против живучих целей.',
		'pin',
	],
	...evolutionCards,
	...retiredCards,
	...vitalCards, // #677 category 5: never drawn by the weapon pool, see `vital` in options()
};
const origins = ['cord', 'spring', 'flag'];
const caption = ['Приём', 'Оружие', 'Находка', 'Связка', 'Доработка', 'Стойкость', 'Эволюция', 'Развитие'];
const getName = (id, hero) => (id === 'teeth' || id === 'special' ? signatures[hero][id === 'teeth' ? 0 : 1][0] : common[id][2]);
const gearOf = ids => {
	const b = {};
	for (const id of ids) b[id] = (b[id] || 0) + 1;
	return b;
};
// #693. One level is one card, and the card gives two things. The second one is a property the hero does not have
// yet: the pal below, or the first missing link of a move or a find. When the pal is owned the card gives two of its
// own ranks. Two ranks from the start left the heroes with a stronger hit and a third fewer properties, and in paired
// bot runs the crowd hurt them more. Pals never close other cards and are free of exclusions.
const PALS = { reach: 'flint', boots: 'flint', dash: 'spur', grip: 'spur', ratchet: 'shutter', hold: 'shutter', edge: 'ash', width: 'ash' };
const links = {};
for (const [id, def] of Object.entries(common)) if (def[1] === 3) (links[def[6][0]] ??= []).push(id);
const palOf = (b, id) => {
	const pal = PALS[id] ?? ([0, 2].includes(common[id][1]) ? links[id]?.find(k => !b[k]) : null);
	return pal && !b[pal] ? pal : null;
};
// Cards with a single rank bring «Заточка» or a rank of their own base. The first card and a new evolution come alone.
const dealt = (b, id) => {
	const [max, group, , , , , needs] = common[id];
	if (!Object.keys(b).length) return [id];
	if (group === EVOLUTION) {
		if (!stormGrowth[id] || !b[id]) return [id];
		return b[id] < max ? [id, 'edge'] : [];
	}
	if (group === FOLLOWUP || (group === 1 && max === 1)) return [id, 'edge'];
	if (group === 3 && max === 1) return (b[needs[0]] || 0) < common[needs[0]][0] ? [id, needs[0]] : [id];
	const pal = palOf(b, id);
	return pal ? [id, pal] : Array(Math.min(2, max - (b[id] || 0))).fill(id);
};
// Every rank in the order it was gained. Taken cards in, the list for gearOf() out.
const bagOf = picks => {
	const bag = [];
	for (const id of picks) bag.push(...dealt(gearOf(bag), id));
	return bag;
};
function specs(hero, b) {
	const [power, cd, range] = native[hero];
	const harm =
		power *
		(1 + 0.12 * (b.edge || 0)) *
		(1 + 0.34 * (b.hammer || 0)) *
		(1 - 0.2 * (b.fly || 0)) *
		(b.spring ? 0.8 : 1) *
		(b.scythe ? 0.85 : 1);
	const rate = ((1 + 0.09 * (b.ratchet || 0)) * (1 + 0.42 * (b.fly || 0)) * (1 - 0.16 * (b.hammer || 0))) / cd;
	const area = 1 + 0.12 * (b.width || 0),
		far = 1 + 0.08 * (b.grip || 0);
	return {
		weapon: weaponName(hero),
		power,
		harm,
		rate,
		tempo: hero === 'knight' ? .79 : 1,
		area,
		range: range * far,
		reach: BASE_MAGNET + (b.reach || 0) * 22,
		speed: HEROES[hero].speed * (1 + 0.08 * (b.boots || 0)),
		dash: DASH.cooldown - 0.24 * (b.dash || 0),
		cap: b.spring ? b.spring + 1 : 0,
		wind: 64 - 8 * (b.pawl || 0),
		link: 72 - 9 * (b.silk || 0),
		coil: 3 + 0.5 * (b.cordWeight || 0),
	};
}
function allowed(b, id, hero = null) {
	const def = common[id];
	if (!Array.isArray(def) || def[1] === RETIRED || (hero && def[1] >= EVOLUTION && hero !== def[7])) return false;
	if ((b[id] || 0) >= def[0] || def[6]?.some(k => !b[k])) return false;
	if (origins.includes(id) && !b[id] && origins.filter(k => b[k]).length >= 2) return false;
	if (['pin', 'blast', 'ice'].includes(id) && !b[id] && ['pin', 'blast', 'ice'].filter(k => b[k]).length >= 2) return false;
	if ((id === 'hammer' && b.fly) || (id === 'fly' && b.hammer)) return false;
	return lineOpen(b, id);
}
// The server may add a survival choice. Draw all three cards first so the two retained keys
// and the random stream stay intact, including on rerolls. `picks` are the taken cards, not the ranks.
// `turn` is the evolution due in this hand. By default nobody is waiting in the queue.
function options(hero, picks, seed, rejects = 0, vital = null, displayed = null,
	turn = vital ? -1 : EVOLUTION_HANDS.indexOf(picks.length + 1), shown = [], time = 0) {
	const b = gearOf(bagOf(picks)),
		n = picks.length;
	if (!n && !rejects) return origins.slice();
	const pool = Object.keys(common).filter(id => common[id][1] < 5 && allowed(b, id));
	// Low health can replace an evolution with a bandage. A reroll must avoid
	// the actual cards shown, which cannot be inferred from the seed alone.
	const previous = displayed ?? (rejects ? options(hero, picks, seed, rejects - 1) : []);
	const out = [],
		rnd = generator((seed + Math.imul(n + 1, 0x9e3779b1) + rejects * 971953) >>> 0);
	const choose = fits => {
		const free = pool.filter(id => !out.includes(id));
		const fresh = free.filter(id => !previous.includes(id));
		const unseen = fresh.filter(id => !shown.includes(id));
		const available = unseen.length ? unseen : fresh.length ? fresh : free;
		const shortlist = available.filter(fits);
		const candidates = shortlist.length ? shortlist : available;
		if (!candidates.length) throw Error('Empty draw');
		const score = id => (b[id] ? 1 : 2) * (picks.slice(-2).includes(id) ? 0.18 : 1);
		let s = rnd() * candidates.reduce((sum, id) => sum + score(id), 0);
		const picked = candidates.find(id => (s -= score(id)) <= 0) || candidates.at(-1);
		out.push(picked);
	};
	const lesson = !rejects && turn < 0; // an evolution from the queue goes before the introductory hands
	if (n === 1 && lesson && ['blast', 'ice', 'pin'].every(id => pool.includes(id))) return ['blast', 'ice', 'pin'];
	const pivot = ['teeth', 'special', b.cord ? 'spindle' : b.spring ? 'stop' : b.flag ? 'two' : 'scythe'];
	if (n === 2 && lesson && pivot.every(id => pool.includes(id))) return pivot;
	const kind = id => common[id][1],
		familiar = id => b[id] || kind(id) === 3;
	const earlier = picks.slice(-2);
	const match = pred => pool.some(id => !out.includes(id) && pred(id));
	const aug = id => kind(id) === 3 && !b[id] && common[id][6]?.some(k => earlier.includes(k));
	const newPart = id => !b[id] && kind(id) < 3;
	const upgrade = id => kind(id) !== 4 && familiar(id);
	const base = id => kind(id) === 4;
	if (n === 3 && match(aug)) choose(aug);
	else if ((n % 4 === 1 || rnd() < 0.21) && match(newPart)) choose(newPart);
	else if (match(upgrade)) choose(upgrade);
	else choose(newPart);
	const repeat = id => b[id] && kind(id) !== 4;
	if (match(repeat) && rnd() < 0.54) choose(repeat);
	else if (match(upgrade)) choose(upgrade);
	else choose(base);
	choose(base);
	// Keep the first weapon choice and one «Доработка» even for heroes who always skip survival.
	if (vital) out[base(out[1]) ? 2 : 1] = vital;
	else for (const [i, id] of evolutionChoices(hero, picks, b, seed, turn, rejects).entries()) out[i + 1] = id;
	// Один из двух обычных вариантов остаётся рядом даже с Перевязкой.
	if (hero === 'stormcaller' && time >= 240 && n % 3 !== 2) {
		const slot = out.findLastIndex((id, i) => i > 0 && kind(id) < 5);
		const open = Object.keys(stormGrowth).filter(id => b[id] && b[id] < common[id][0]);
		const changed = open.filter(id => !previous.includes(id));
		const unseen = changed.filter(id => !shown.includes(id));
		const choices = unseen.length ? unseen : changed.length ? changed : open;
		if (slot > 0 && choices.length) out[slot] = choices[((seed >>> 0) + n - Math.floor(n / 3) + rejects) % choices.length];
	}
	// After the introductory hands, no fixed key always means "more damage".
	for (let i = 2; i > 0; i--) {
		const j = Math.floor(rnd() * (i + 1));
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}
// Describes the step from the rank in `b` to rank `n`. An owned card is described one rank at a time.
function cardInfo(hero, b, id, live = null, n = (b[id] || 0) + 1) {
	if (common[id][1] === 5) return vitalInfo(hero, b, id, live, n);
	const [, group, name, effect, hint, icon] = common[id],
		had = b[id] || 0;
	const text = s => (typeof s === 'function' ? s(n, had) : s);
	const stats = specs(hero, b),
		next = specs(hero, { ...b, [id]: n });
	const delta = (field, label) => {
		const value = s => {
			if (field === 'rate') return s.rate / s.tempo;
			if (field === 'range') {
				if (hero === 'smith') return s.range + HAMMER_REACH;
				if (hero === 'herald') return s.range + 24 * (s.area - 1) + (b.teeth ? 76 * s.area : 0);
				if (hero === 'knight') return s.range + (b.special ? 155 + 17 * s.area : 7 * (s.area - 1));
			}
			return s[field];
		};
		const show = s => pretty(field === 'range' ? Math.round(value(s)) : value(s));
		return label + ' ' + show(stats) + ' → ' + show(next);
	};
	const bonus = {
		edge: delta('harm', 'Удар'),
		ratchet: delta('rate', 'Атак/с'),
		width: delta('area', 'Ширина ×'),
		grip: delta('range', 'Дальность'),
		reach: delta('reach', 'Подбор'),
		boots: delta('speed', 'Скорость'),
		dash: delta('dash', 'Рывок, с'),
		hold: 'По той же цели +' + 19 * n + '%',
	};
	let note = bonus[id] || text(hint),
		title = name,
		body = text(effect);
	const growth = stormGrowth[id]?.[n - 2];
	if (growth) [body, note] = growth;
	if (id === 'teeth' || id === 'special') [title, body, note] = signatures[hero][id === 'teeth' ? 0 : 1];
	if (id === 'blast' && hero === 'alchemist') note = 'Первый ожог лужи тоже взрывает метку.';
	else if (id === 'blast' && b.cord) note = 'Срез шнуром тоже взрывает метку.';
	else if (id === 'blast' && b.spring) note = 'Серия на остановке может сразу взорвать метку.';
	else if (id === 'blast' && b.flag) note = 'Знамя может добить метку с другого угла.';
	else if (id === 'ice' && b.pin) note = 'Замедление отсрочит урон Репея.';
	else if (id === 'pin' && b.ice) note = 'Под Инеем враг реже проходит 25 шагов.';
	if (id === 'scythe' && b.blast) note = 'Возврат взрывает метку на враге. ' + (had ? '' : 'Удар −15%.');
	if (id === 'flint' && b.spool) note = 'Серп тоже заряжает Кремень.';
	if (id === 'cord' && b.flag) note = 'Веди шнур через линию огня знамени.';
	if (id === 'flag' && b.spring) note = 'Знамя ставится на 0,4 с позже выпуска Пружины.';
	if (id === 'spring' && b.spring) note = 'Ещё ' + steps(stats.wind) + ' до полной серии.';
	if (id === 'stop') note = 'Набери заряд за ' + steps(stats.wind) + ' и развернись.';
	if (id === 'pin' && b.burr) body = body.replace('каждые 25 шагов', b.burr === 1 ? 'каждый 21 шаг' : 'каждые ' + (25 - b.burr * 4) + ' шагов');
	if (id === 'ice' && b.sink) body = body.replace('1,8 с', pretty(1.8 + 0.45 * b.sink) + ' с');
	if (id === 'ice' && b.pin) note = 'Репей будет срабатывать реже.';
	const family = origins.includes(id) ? origins : ['pin', 'blast', 'ice'].includes(id) ? ['pin', 'blast', 'ice'] : null;
	let excludes = '';
	if (family && !b[id] && family.filter(k => b[k]).length === 1)
		excludes = getName(
			family.find(k => !b[k] && k !== id),
			hero
		);
	if (!b[id] && (id === 'hammer' || id === 'fly')) excludes = getName(id === 'hammer' ? 'fly' : 'hammer', hero);
	if (excludes) note += ' Закроет «' + excludes + '».';
	return { id, title, body, note, icon: icons[icon], group, n, closes: excludes ? [excludes] : [] };
}
// An owned card in the build and in the results: the step its last card gave. Runs before #693 had one rank per card.
const ownedInfo = (hero, b, id, picks) => {
	let from = b[id] - 1;
	const bag = {};
	for (const taken of picks ?? []) {
		if (!common[taken]) continue; // an old run may hold a card that left the catalogue
		const had = bag[id] || 0;
		for (const k of dealt(bag, taken)) bag[k] = (bag[k] || 0) + 1;
		if ((bag[id] || 0) > had) from = had;
	}
	return cardInfo(hero, { ...b, [id]: from }, id, null, b[id]);
};
function tactical(hero, b) {
	const out = [];
	for (const id of Object.keys(b)) {
		if (b[id] && evolutionCards[id]) out.push(getName(id, hero) + '. ' + (stormGrowth[id]?.[b[id] - 2]?.[0] ?? evolutionCards[id][3]));
	}
	if (b.two)
		out.push('Заведи врагов под струну. За ' + GUARD + ' попаданий получишь щит на один удар, даже из красного круга.');
	if (b.cord && b.blast) out.push('Удар ставит метку. Уйди вбок, чтобы Шнур взорвал её на враге.');
	if (b.spring && b.flag) out.push('Задержись на 0,2 с для серии или на 0,6 с, чтобы перенести знамя.');
	if (b.flag && b.blast) out.push('Подведи врагов под перекрёстный огонь. Петарда взорвётся от второго удара.');
	if (b.spring && b.blast) out.push('Первый удар серии ставит метку, следующий её взрывает.');
	if (b.scythe && b.blast) out.push('Пройди вбок. Обратный срез может поджечь Петарду прямо на враге.');
	if (b.spool && b.flint) out.push('Серп собирает кристаллы на пути назад. Кремень запускает дополнительный удар.');
	if (b.pin && b.ice) out.push('Иней задерживает погоню, поэтому Репей ранит реже.');
	if (b.cord) out.push('После попадания смещайся поперёк броска. Натянутый шнур режет строй.');
	if (b.spring) out.push('Набери заряд на бегу. Замри на 0,2 с, чтобы выпустить запас.');
	if (b.flag) out.push('Стой 0,6 с для установки. Отойди на ' + steps(72 - 9 * (b.silk || 0)) + ', и знамя начнёт стрелять.');
	if (b.teeth) out.push(signatures[hero][0][2]);
	if (b.special) out.push(signatures[hero][1][2]);
	if (b.shoulder) out.push('Встань рядом с павшим. С «Плечом» он поднимется быстрее и крепче.');
	if (b.cup) out.push('Подбирай чашу росы рядом с ранеными союзниками.');
	return out;
}

export { generator, common, signatures, origins, caption, GUARD, gearOf, bagOf, dealt, getName, allowed, options, cardInfo, ownedInfo, tactical, specs };
