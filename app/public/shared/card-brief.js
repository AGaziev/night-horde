// #692. What a card says in the middle of a fight: one line, and for an evolution the movement that sets it off.
// The full text stays in cardInfo for the pause, the tooltip, the collected list and the camp book.
import { common, cardInfo, dealt, getName, specs } from './arsenal.js';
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
	stormcallerLeap: ['turn', 'Молния поскачет по головам погони'],
	stormcallerRelay: ['turn', 'Последний побежит с молнией к своим'],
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
	smithTwin: ['turn', 'Два молота на цепях, на прямой летят оба'],
	smithBlow: ['stop', 'Молот рухнет сверху и оглушит ближних'],
	smithCrack: ['stop', 'От удара сквозь погоню пойдёт трещина'],
	smithAnvil: ['dash', 'Ударь по наковальне: звон достанет всех'],
	smithHeat: ['dash', 'Бей ещё: каждый звон сильнее и шире'],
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
	herald: ['Волны идут дальше · удар −8%', 'Первое попадание даст малую волну'],
	witch: ['Вторая искра сбоку · обе −33%', 'Искра прыгнет ещё на двоих, 50%'],
	alchemist: ['Две малые лужи по бокам, 50%', 'Исчезая, лужа взорвётся'],
	stormcaller: ['Разряд вернётся в первого, 70%', 'В конце цепи гром по площади'],
};
const fromTo = (label, a, b, unit = '') => label + ' ' + a + unit + ' → ' + b + unit;
// n is the rank after the pick, h the rank before it.
const lines = {
	cord: (n, h) => (h ? 'До ' + n + ' шнуров сразу' : 'Шагни вбок: шнур срежет погоню' + (n > 1 ? ', до ' + n + ' сразу' : '')),
	spring: (n, h) => (h ? 'Запас до ' + (n + 1) + ' ударов' : 'Беги и замри: залп ' + (n + 1) + ' удара · удар −20%'),
	flag: (n, h) => (h ? fromTo('Повтор удара', 27 + h * 18, 27 + n * 18, '%') : 'Постой 0,6 с, отойди: повтор, ' + (27 + n * 18) + '%'),
	teeth: (n, h, hero) => native[hero][0],
	special: (n, h, hero) => native[hero][1],
	blast: (n, h) => (h ? fromTo('Взрыв', 40 + 25 * h, 40 + 25 * n, '%') : 'Второй удар за 3 с взорвёт метку, ' + (40 + 25 * n) + '%'),
	ice: (n, h) => (h ? fromTo('Медленнее на', 27 + 13 * h, 27 + 13 * n, '%') : 'Враги медленнее на ' + (27 + 13 * n) + '%') + (n > 1 ? ' · боссы до 40%' : ''),
	pin: (n, h, hero, b) => 12 + 8 * n + '% удара ' + (b.burr === 1 ? 'каждый 21 шаг' : 'каждые ' + (25 - 4 * (b.burr || 0)) + ' шагов') + ' врага',
	ash: n => 'Убитый оставит жар на ' + pretty(1 + n * 0.7) + ' с',
	flint: n => 'Каждые ' + (5 - n) + ' кристалла дают удар',
	spur: n => 'Рывок бьёт с места старта, ' + (65 + 25 * n) + '%',
	shutter: n => 'Каждый ' + ['пятый', 'четвёртый', 'третий'][n - 1] + ' удар повторится',
	scythe: (n, h) => (h ? 'Обратный срез шире, 50% → 75%' : 'Обратный срез ' + (n > 1 ? 75 : 50) + '% · прямой −15%'),
	hammer: n => 'Удар +' + n * 34 + '%, целым ещё +25% · частота −' + n * 16 + '%',
	fly: n => 'Частота +' + n * 42 + '% · удар −' + n * 20 + '%',
	blastCord: () => 'Взрыв метит выживших рядом',
	rime: n => 'Осколки от замёрзшего ещё в ' + (n + 1) + ' врагов',
	spindle: () => 'После среза колышек выстрелит',
	stop: () => 'Разворот на бегу тоже даёт залп',
	two: () => 'Струна режет, 8 попаданий дают щит',
	fires: () => 'По врагу на углях ещё +50% удара',
	comb: () => 'Репей перейдёт на задетых соседей',
	spool: () => 'Обратный срез соберёт кристаллы',
	buckle: () => 'Рывок переставит знамя, и оно ударит',
	double: () => 'Полный запас даст ещё удар, 95%',
	cordWeight: (n, h, hero, b, next) => 'Шнур держится ' + pretty(next.coil) + ' с, срез +' + n * 22 + '%',
	pawl: (n, h) => fromTo('Заряд за', 64 - 8 * h, 64 - 8 * n) + ' шагов',
	silk: n => 'Знамя достаёт на ' + n * 23 + ' дальше',
	stake: n => 'Петарда бьёт на ' + n * 13 + ' дальше',
	sink: n => 'Иней держится ' + pretty(1.8 + n * 0.45) + ' с, по нему +' + n * 9 + '%',
	width: (n, h, hero, b, next, now) => fromTo('Ширина удара', pretty(now.area), pretty(next.area)),
	reach: (n, h, hero, b, next, now) => fromTo('Дальность подбора', now.reach, next.reach),
	dash: (n, h, hero, b, next, now) => (h ? fromTo('Верхом после рывка', pretty(now.gallop), pretty(next.gallop)) : 'После рывка верхом с мечом ' + pretty(next.gallop)) + ' с',
	burr: (n, h) => fromTo('Репей колет раз в', 25 - 4 * h, 25 - 4 * n) + (n === 1 ? ' шаг' : ' шагов'),
};

// Cards that strengthen the hero's own weapon say so: a small percent is hard to notice in the crowd.
const own = id => common[id][1] === 1 || ['edge', 'ratchet', 'width', 'grip', 'hold'].includes(id);

// What a pal does, in two or three words. It is shown when the line of the card leaves a row for it.
const ROW = 34;
const pals = {
	ash: 'жар с убитых', flint: 'кристаллы бьют', spur: 'рывок бьёт', shutter: 'удар повторится',
	spindle: 'колышек стреляет', cordWeight: 'срез сильнее', stop: 'залп на развороте', double: 'ещё один удар',
	pawl: 'заряд быстрее', two: 'струна режет', buckle: 'рывок несёт знамя', silk: 'бьёт дальше',
	blastCord: 'метит соседей', stake: 'взрыв шире', rime: 'осколки по соседям', sink: 'держится дольше',
	comb: 'цепляет соседей', burr: 'колет чаще', fires: 'больнее на углях',
};
// The rank of another card that comes along, see dealt(): short for the fight, full for the pause.
function companion(hero, b, id, gain) {
	const other = gain.find(k => k !== id);
	if (!other) return {};
	if (other === 'edge') return { extra: 'удар +12%', more: ' Вместе с ней «Заточка»: удар +12%.' };
	const n = (b[other] || 0) + 1, name = getName(other, hero);
	// A pal is a new property. Refinements have short lines and room to say what it does.
	if (n === 1) {
		const line = lines[other](1, 0, hero, b, specs(hero, { ...b, [other]: 1 }), specs(hero, b));
		return { extra: '+ ' + name, hint: pals[other], more: ' Вместе с ней «' + name + '»: ' + line[0].toLowerCase() + line.slice(1) + '.' };
	}
	return { extra: '+ ' + name + ' ×' + n, more: ' Вместе с ней ещё один ранг «' + name + '».' };
}

export function cardBrief(hero, before, id, live = null) {
	const h = before[id] || 0, gain = dealt(before, id), to = h + gain.filter(k => k === id).length;
	const { extra, hint, more = '' } = companion(hero, before, id, gain);
	// These two change a number of the card they come with.
	const b = gain[1] !== id && ['sink', 'burr'].includes(gain[1]) ? { ...before, [gain[1]]: 1 } : before;
	const info = cardInfo(hero, b, id, live, to), { group, n, note, closes = [] } = info, body = info.body + more;
	Object.assign(info, { body, extra, max: common[id][0] });
	if (group === 5) return { ...info, line: vitalBrief(hero, b, id, live, to), closes: closes.length ? 'остальные линии' : '' };
	if (group >= 6) {
		// A card without its own line still opens: the first sentence of its text.
		const [move = null, line = info.body.split(/(?<=[.!?])\s/)[0]] = evolutionBriefs[id] ?? [];
		return { ...info, move, line, closes: '' };
	}
	const line = lines[id]?.(n, h, hero, b, specs(hero, { ...b, [id]: n }), specs(hero, b)) ?? note.replace('Атак/с', 'Атак в секунду');
	if (!closes.length && line.length <= ROW) info.hint = hint;
	return { ...info, line, closes: closes.join(', '), own: own(id) };
}

export const cardParent = id => common[id]?.[6]?.[0];
