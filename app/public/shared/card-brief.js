// #692. What a card says in the middle of a fight: one line, and for an evolution the movement that sets it off.
// The full text stays in cardInfo for the pause, the tooltip, the collected list and the camp book.
import { common, cardInfo, specs } from './arsenal.js';
import { pretty, vitalBrief } from './forge-vitals.js';

// Order of the cells in evo_moves.png.
export const MOVES = { run: 'Бег', turn: 'Поворот', stop: 'Стоп', dash: 'Рывок' };
export const BRIEF_LENGTH = 40;

// Every evolution and development: [movement, line]. Change it together with the text in evolutions.js.
export const evolutionBriefs = {
	focus: ['stop', 'Все ножи полетят в одну цель'],
	pierce: ['stop', 'Ножи прошьют первого врага насквозь'],
	rangerHeads: ['dash', 'Ножи на возврате снимут погоне головы'],
	rangerWhoseHead: ['turn', 'Тела пробегут мимо за своими головами'],
	rangerSheaf: ['turn', 'Замкни петлю: она стянет врагов в сноп'],
	rangerTow: ['run', 'Сноп едет следом и сбивает погоню'],
	sabbath: ['dash', 'Двойник отвлечёт погоню на себя'],
	cackle: ['dash', 'Двойник взорвётся, когда исчезнет'],
	witchBroom: ['run', 'Метла подхватит: летишь над головами'],
	witchThief: ['run', 'Враг угонит метлу и собьёт своих'],
	witchHat: ['run', 'Шляпа сядет на ближнего, свои побьют'],
	witchToad: ['run', 'Жаба из-под шляпы слопает рядовых'],
	quicksilver: ['run', 'Капля ртути катится за тобой по врагам'],
	gild: ['run', 'Поймаешь каплю: рядовые станут золотом'],
	fuel: ['turn', 'Пересечёшь свой след, и он загорится'],
	alchemistSalamander: ['turn', 'По горящей петле помчит саламандра'],
	alchemistTiny: ['run', 'Колба уменьшит врагов, дави их ногами'],
	alchemistGiant: ['run', 'Раздавишь малыша и станешь великаном'],
	ranks: ['run', 'Копьё раздвинет рядовых перед тобой'],
	spearmaidenSkewer: ['turn', 'Враги с копья улетят связкой в толпу'],
	spearmaidenFence: ['dash', 'Погоня повиснет на твоём частоколе'],
	spearmaidenHarness: ['turn', 'Погоня с забором пронесётся мимо'],
	spearmaidenMaypole: ['stop', 'Ближние закружатся вокруг копья'],
	spearmaidenTransfer: ['stop', 'Карусель перелетит к тебе через погоню'],
	stormcallerBow: ['turn', 'Молния хлестнёт, и погоня подпрыгнет'],
	stormcallerSparrows: ['turn', 'Воробьи с молнии унесут по врагу'],
	stormcallerCloud: ['run', 'Выйдешь из тени тучи, и грянет гром'],
	stormcallerRain: ['run', 'Туча засосёт врагов и уронит на своих'],
	stormcallerTroika: ['run', 'Сквозь ворота: тройка увезёт врагов'],
	stormcallerQueue: ['run', 'Враги встанут в очередь на сани'],
	outpost: ['stop', 'Ворота встанут между тобой и погоней'],
	knightDoor: ['run', 'Створки твоих ворот разбросают толпу'],
	knightOle: ['turn', 'Враги бросятся на плащ и повалятся'],
	knightHares: ['turn', 'Упавшие под плащом станут зайцами'],
	knightSpringboard: ['dash', 'Погоня отскочит от щита, как с батута'],
	knightAcrobats: ['dash', 'Враги встанут башней и рухнут на своих'],
	whirl: ['turn', 'Раскрутишь молот, на прямой он улетит'],
	smithTop: ['turn', 'Сбитый закрутится юлой и повалит своих'],
	smithNails: ['stop', 'Молот вобьёт ближних по самые уши'],
	smithTurnip: ['stop', 'Враги выдернут вбитых и сами повалятся'],
	smithAccordion: ['dash', 'Наковальня поскачет и сплющит погоню'],
	smithDance: ['run', 'Гармошки заиграют, и враги запляшут'],
	heraldHat: ['turn', 'Боднёшь, и враг в колоколе сшибёт толпу'],
	heraldBrood: ['turn', 'За большим покатятся три малых колокола'],
	heraldRide: ['dash', 'Едешь в колоколе и сбиваешь врагов'],
	heraldRink: ['run', 'На льду погоня падает, а ты едешь'],
	heraldTail: ['stop', 'Сонная погоня повалится друг за другом'],
	heraldPile: ['stop', 'Задние споткнутся о кучу и упадут'],
};

const native = {
	spearmaiden: ['Два копья рядом, каждое на 68%', 'За первым врагом копьё поперёк строя'],
	ranger: ['Пять ножей вместо трёх · каждый −22%', 'Шагни вбок, и нож вылетит из земли'],
	knight: ['Ещё удар за спину · передний −12%', 'Взмах пускает волну на 155 шагов'],
	smith: ['Второй молот назад · каждый −29%', 'За целью молот бьёт по площади'],
	herald: ['Волны идут дальше · удар −8%', 'От первого попадания пойдёт малая волна'],
	witch: ['Вторая искра с другого бока · обе −33%', 'Искра прыгнет ещё на двоих, 50%'],
	alchemist: ['Две малые лужи по бокам, 50%', 'Исчезая, лужа взорвётся'],
	stormcaller: ['Разряд вернётся в первого, 70%', 'В конце цепи гром по площади'],
};
const fromTo = (label, a, b, unit = '') => label + ' ' + a + unit + ' → ' + b + unit;
// n is the rank after the pick, h the rank before it.
const lines = {
	cord: n => (n === 1 ? 'Шагни вбок: шнур срежет погоню' : 'До ' + n + ' шнуров сразу'),
	spring: n => (n === 1 ? 'Бег копит 2 удара, замри для залпа · удар −20%' : 'Запас до ' + (n + 1) + ' ударов'),
	flag: (n, h) => (n === 1 ? 'Постой 0,6 с и отойди: повтор удара, 45%' : fromTo('Повтор удара', 27 + h * 18, 27 + n * 18, '%')),
	teeth: (n, h, hero) => native[hero][0],
	special: (n, h, hero) => native[hero][1],
	blast: (n, h) => (n === 1 ? 'Второй удар за 3 с взорвёт метку, 65%' : fromTo('Взрыв', 40 + 25 * h, 40 + 25 * n, '%')),
	ice: (n, h) => (n === 1 ? 'Задетые враги на 40% медленнее' : fromTo('Враги медленнее на', 27 + 13 * h, 27 + 13 * n, '%')),
	pin: (n, h, hero, b) => 12 + 8 * n + '% удара каждые ' + (25 - 4 * (b.burr || 0)) + ' шагов врага',
	ash: n => 'Убитый оставит жар на ' + pretty(1 + n * 0.7) + ' с',
	flint: n => 'Каждые ' + (5 - n) + ' кристалла дают удар',
	spur: n => 'Рывок бьёт с места старта, ' + (65 + 25 * n) + '%',
	shutter: n => 'Каждый ' + ['пятый', 'четвёртый', 'третий'][n - 1] + ' удар повторится',
	scythe: n => (n === 1 ? 'Обратный срез к тебе, 50% · прямой −15%' : 'Обратный срез шире, 50% → 75%'),
	hammer: n => 'Удар +' + n * 34 + '%, по целым ещё +25% · частота −' + n * 16 + '%',
	fly: n => 'Частота +' + n * 42 + '% · удар −' + n * 20 + '%',
	blastCord: () => 'Взрыв метит выживших рядом',
	rime: n => 'Осколки от замёрзшего ещё в ' + (n + 1) + ' врагов',
	spindle: () => 'После среза колышек выстрелит',
	stop: () => 'Разворот на бегу тоже даёт залп',
	two: () => 'Струна до знамени режет, 8 попаданий дают щит',
	fires: () => 'По врагу на углях ещё +50% удара',
	comb: () => 'Репей перейдёт на задетых соседей',
	spool: () => 'Обратный срез соберёт кристаллы',
	buckle: () => 'Рывок переставит знамя, и оно ударит',
	double: () => 'Полный запас даст ещё удар, 95%',
	cordWeight: (n, h, hero, b, next) => 'Шнур держится ' + pretty(next.coil) + ' с, срез +' + n * 22 + '%',
	pawl: (n, h) => fromTo('Заряд за', 64 - 8 * h, 64 - 8 * n) + ' шагов',
	silk: n => 'Знамя достаёт на ' + n * 23 + ' дальше',
	stake: n => 'Петарда бьёт на ' + n * 13 + ' дальше',
	sink: n => 'Иней держится ' + pretty(1.8 + n * 0.45) + ' с, удар по нему +' + n * 9 + '%',
	width: (n, h, hero, b, next, now) => fromTo('Ширина удара', pretty(now.area), pretty(next.area)),
	reach: (n, h, hero, b, next, now) => fromTo('Дальность подбора', now.reach, next.reach),
	dash: (n, h, hero, b, next, now) => fromTo('Рывок раз в', pretty(now.dash), pretty(next.dash)) + ' с',
	burr: (n, h) => fromTo('Репей колет каждые', 25 - 4 * h, 25 - 4 * n) + ' шагов',
};

// Cards that strengthen the hero's own weapon say so: a small percent is hard to notice in the crowd.
const own = id => common[id][1] === 1 || ['edge', 'ratchet', 'width', 'grip', 'hold'].includes(id);

export function cardBrief(hero, b, id, live = null) {
	const info = cardInfo(hero, b, id, live), { group, n, body, note, closes = [] } = info;
	if (group === 5) return { ...info, line: vitalBrief(hero, b, id, live), closes: closes.length ? 'остальные линии' : '' };
	if (group >= 6) {
		// A card without its own line still opens: the first sentence of its text.
		const [move = null, line = body.split(/(?<=[.!?])\s/)[0]] = evolutionBriefs[id] ?? [];
		return { ...info, move, line, closes: '' };
	}
	const line = lines[id]?.(n, n - 1, hero, b, specs(hero, { ...b, [id]: n }), specs(hero, b)) ?? note.replace('Атак/с', 'Атак в секунду');
	return { ...info, line, closes: closes.join(', '), own: own(id) };
}

export const cardParent = id => common[id]?.[6]?.[0];
