// #685. Only the server draws a card. The same descriptions are used for a hand,
// the player's bag and a past run. The ordinary weapon book never lists future forms.
export const EVOLUTION = 6, FOLLOWUP = 7;
export const PIKE = { reach: 104, long: 208, half: 45 };

// Повтор основы сохраняет её ID, иллюстрацию и место в истории забега.
export const stormGrowth = {
	stormcallerHold: [
		['На бегу 4 цели, в стойке 9', 'Ещё одно звено держится и на ходу, и в стойке.'],
		['5 на бегу, 10 стоя, дальний переброс', 'Последнее звено достаёт соседа в 210 шагах вместо 150.'],
		['11 стоя, конец цепи зажигает стрелу', 'Когда конец жилы бьёт рядом с твоей громовой стрелой, она загорается.'],
	],
	stormcallerPet: [
		['На охоте туча бьёт в четыре цели', 'Четвёртая нога бьёт соседа. Сила одного удара делится между целями.'],
		['На охоте туча бьёт в пять целей', 'Пятая нога уходит в толпу. В одиночную цель бьёт одна.'],
	],
	stormcallerArrow: [
		['Два камня на выбор по сторонам пути', 'Задень левую или правую стрелу. Загорится одна, другая погаснет.'],
		['Третий камень прямо по ходу', 'Задень одну из трёх стрел. Два других камня погаснут.'],
	],
};

const lines = [
	['ranger', 'teeth',
		['focus', 'Прицел', 'Остановись на миг, чтобы свести ножи в одну цель.', 'Снова беги для броска веером.'],
		['pierce', 'Навылет', 'Прицельные ножи пробивают первого врага.', 'Собери врагов в ряд и остановись.']],
	['ranger', 'special',
		['rangerHeads', 'Головы долой', 'После рывка ножи встают за погоней. Отбеги — вернутся с головами.', 'Безголовые бегают кругами и сбивают соседей с ног.'],
		['rangerWhoseHead', 'Чья голова?', 'Головы катятся вперёд. Сверни, и тела пробегут за ними мимо тебя.', 'Потом они наденут чужие головы и снова погонятся.']],
	['ranger', 'flag',
		['rangerSheaf', 'Сноп', 'Обеги врагов кругом. Верёвка стянет их в один прыгающий сноп.', 'Годится любая петля: пересеки свой след.'],
		['rangerTow', 'Волоком', 'Сноп тащится за тобой на верёвке и сбивает погоню с ног.', 'Вильни, чтобы сноп хлестнул вбок.']],
	['witch', 'special',
		['sabbath', 'Шабаш', 'После рывка двойник отвлекает погоню.', 'До трёх врагов у двойника вызывают по копии.'],
		['cackle', 'Последний смех', 'Исчезая, двойник взрывается.', 'Оставь его на пути большой группы.']],
	['witch', 'teeth',
		['witchBroom', 'Метла', 'Рядом ляжет метла. Набеги на неё и лети верхом над головами.', 'Отпусти ходьбу, чтобы спрыгнуть раньше. Выстрелы ранят.'],
		['witchThief', 'Угонщик', 'Спрыгнешь, и враг угонит метлу. Помчит твоим путём сквозь своих.', 'Пролети над самой гущей: он промчится там же.']],
	['witch', 'flag',
		['witchHat', 'Шляпа', 'Промчись вплотную к врагу. Шляпа сядет на него, и свои его побьют.', 'Подрежь переднего, и за ним уйдёт вся стая.'],
		['witchToad', 'Жаба', 'Из-под шляпы вылезет жаба и станет глотать рядовых языком.', 'Пробеги мимо жабы, чтобы погоня прошла у неё под носом.']],
	['alchemist', 'special',
		['quicksilver', 'Живая ртуть', 'Из лужи за тобой катится капля. Веди её сквозь врагов.', 'Поймай каплю для волны из следующей колбы.'],
		['gild', 'Золото', 'Волна ртути превращает рядовых врагов в статуи на 1,5 с.', 'Сквозь статуи может пройти весь отряд.']],
	['alchemist', 'teeth',
		['fuel', 'Горючий след', 'За тобой тянется масло. Наступи на свой след, и по нему побежит огонь.', 'Годится любая петля: пересеки свой след. Рывок поджигает сам.'],
		['alchemistSalamander', 'Саламандра', 'По твоей горящей петле носится саламандра. Враги прыгают прочь.', 'Оставь петлю между собой и погоней.']],
	['alchemist', 'flag',
		['alchemistGlass', 'Стекло', 'Постой, и склянка дозреет. Побеги, и она остеклит погоню.', 'Стой дольше: накроет больше. Любой удар разобьёт стекляшку на осколки.'],
		['alchemistShatter', 'Вдребезги', 'Осколки стеклят тех, в кого попали. Звон идёт дальше по толпе.', 'Бросай в самую гущу.']],
	['spearmaiden', 'teeth',
		['ranks', 'Прорыв', 'Беги на толпу: передние насадятся на копьё и поедут с тобой, теряя здоровье.', 'На древке пять мест. Умер один — место занял следующий.'],
		['spearmaidenFull', 'Полное копьё', 'Копьё вдвое длиннее, мест десять. Остановись, и вырвешь его: все упадут разом.', 'Чем полнее копьё, тем сильнее удар. Набери и встань.']],
	['spearmaiden', 'special',
		['spearmaidenFence', 'Частокол', 'Рванёшь, и за спиной встанет ряд копий. Погоня упрётся в него и наколется.', 'Рвись прочь от погони. Крупные проломят дыру.'],
		['spearmaidenHedge', 'Ограда', 'После рывка ряд копий ещё 3 с растёт за тобой. Куда побежишь, туда и повернёт.', 'Обеги толпу дугой и запри её.']],
	['spearmaiden', 'flag',
		['spearmaidenSweep', 'Обратный удар', 'Убегай, и копьё накопит искры. Резко развернись: оно сметёт погоню полукругом.', 'Чем дольше бежишь, тем длиннее взмах. Подпусти их и повернись.'],
		['spearmaidenSecond', 'Второй взмах', 'После взмаха ещё 2 с каждый резкий поворот бьёт снова.', 'Влево, вправо: коси тех, кто остался.']],
	['stormcaller', 'teeth',
		['stormcallerHold', 'Долгая молния', 'Молния не гаснет и на бегу держит до трёх врагов. Встань, и она дорастёт до восьми.', 'Ударов тем больше, чем дольше стоишь. Подойдут вплотную — уходи.'],
		['stormcallerSnap', 'Обрыв', 'Тронешься с места, и молния рвётся: разряд бьёт всех, кто на ней.', 'Чем дольше держишь, до 3 с, тем сильнее разряд.']],
	['stormcaller', 'special',
		['stormcallerPet', 'Ручная туча', 'Туча копит силу рядом с тобой. Рывок спускает её на врагов.', 'Дождись полной тучи и рвись, когда рядом толпа. Сдуется — вернётся.'],
		['stormcallerFarewell', 'Гром напоследок', 'Сдуваясь, туча бьёт громом по всем вокруг.', 'Чем полнее улетела туча, тем шире гром.']],
	['stormcaller', 'flag',
		['stormcallerArrow', 'Громовая стрела', 'Молния оставит в земле стрелу. Задень её, и туда ударит гром.', 'Гром бьёт через миг. Пробеги так, чтобы погоня шла следом.'],
		['stormcallerThird', 'Бог троицу любит', 'За первой стрелой упадёт вторая, потом третья. Гром всё сильнее.', 'Следующая падает впереди. Успей задеть её, пока искрит.']],
	['knight', 'teeth',
		['outpost', 'Застава', 'Остановись на миг. Между тобой и погоней захлопнутся ворота.', 'Встань и беги дальше: ворота ещё подержат толпу.'],
		['knightDoor', 'С ноги', 'Толкни свои ворота на бегу. Створки разбросают толпу и захлопнутся.', 'Зажали у ворот? Шагни прямо в них.']],
	['knight', 'special',
		['knightOle', 'Оле!', 'Резко сверни. Враги рядом бросятся на твой красный плащ и повалятся.', 'Беги на стаю и сверни перед самым носом.'],
		['knightHares', 'Фокус', 'Плащ накроет упавших. Сверни ещё раз, и из-под него удерут зайцы.', 'Зайцы не кусаются. Слабые скоро рассыплются сами.']],
	['knight', 'flag',
		['knightSpringboard', 'Трамплин', 'После рывка щит остаётся трамплином. Погоня прыгает с него назад.', 'Рвись из толпы: щит ляжет у неё на дороге. Меч остаётся при тебе.'],
		['knightAcrobats', 'Акробаты', 'Враги строят на щите башню. Она рухнет вслед за тобой на погоню.', 'Уводи погоню от щита, и башня ляжет прямо на неё.']],
	['smith', 'teeth',
		['whirl', 'Раскрутка', 'Сворачиваешь — молот крутится. Выпрямился — улетел в самую гущу.', 'Обеги толпу полукругом, потом беги прямо.'],
		['smithTwin', 'Два молота', 'На цепях крутятся два молота. Выпрямился — улетают оба, один за другим.', 'Кружи, пока толпа внутри. Второй молот найдёт вторую кучу.']],
	['smith', 'special',
		['smithBlow', 'Сплеча', 'Остановись, и молот рухнет сверху: ранит и оглушит всех под ударом.', 'Подпусти погоню, встань на миг и сразу беги дальше.'],
		['smithCrack', 'Раскол', 'От удара по земле бежит трещина, ранит и оглушает всех на пути.', 'Вытяни погоню в линию, потом остановись.']],
	['smith', 'flag',
		['smithAnvil', 'Наковальня', 'Рывок оставляет наковальню. Попади по ней молотом, и звон ударит всех вокруг.', 'Рванул и сразу свернул: молот её достанет.'],
		['smithHeat', 'Пока горячо', 'Каждый новый удар по наковальне звенит сильнее и шире.', 'Держись рядом и бей ещё, пока она не остыла.']],
	['herald', 'teeth',
		['heraldCall', 'Перекличка', 'Большой колокол стоит, ручной при тебе. Звук бьёт всех между ними.', 'Уведи погоню от большого колокола. Звук сбивает и выстрелы.'],
		['heraldPeal', 'Трезвон', 'Звук пробегает между колоколами трижды, всё быстрее и сильнее.', 'Держи гущу погони на линии между ними.']],
	['herald', 'special',
		['heraldAlarm', 'Набат', 'Беги, и колокол раскачается. Встань — удар отодвинет толпу.', 'Чем дольше бежал, тем дальше волна. Она сбивает выстрелы.'],
		['heraldStrikes', 'Три удара', 'Не сходи с места: колокол ударит ещё дважды, каждый раз шире.', 'Шаг обрывает звон.']],
	['herald', 'flag',
		['heraldStreet', 'Улица', 'Рывок пробивает проход в толпе. 5 с враги не войдут в него сбоку и сзади.', 'Стены держат толпу и её выстрелы. Боссы пройдут.'],
		['heraldSquare', 'Площадь', 'Каждый удар колокола раздвигает стены улицы.', 'Оставайся внутри: три удара, и вокруг пусто.']],
];

// Same shape as common in arsenal.js. Each follow-up requires its own first card.
// The last two fields identify the owner and the illustration, never a recipe.
export const evolutionCards = Object.create(null);
const byHero = Object.create(null);
for (const [row, [hero, icon, first, next]] of lines.entries()) {
	(byHero[hero] ??= []).push([first[0], next[0]]);
	for (const [id, title, action, note] of [first, next]) {
		const upgrade = id === next[0];
		evolutionCards[id] = [1 + (stormGrowth[id]?.length ?? 0), upgrade ? FOLLOWUP : EVOLUTION, title, action, note, icon,
			upgrade ? [first[0]] : null, hero, row * 2 + +upgrade];
	}
}

// #709. The pairs of a hero for a page that shows them all: [first, the one that grows from it].
export function evolutionPairs(hero) {
	return byHero[hero] ?? [];
}

// Moves replaced after v97. They are never offered, but a saved run still
// names what the player really had. Their own pictures close the icon strip.
export const RETIRED = 8;
const retired = [
	['herald', 'chime', 'chime', 'Третий звон', 'Третий удар колокола слал дугу в твою сторону.'],
	['herald', 'reprise', 'chime', 'Отбой', 'Дуга третьего звона возвращалась.'],
	['spearmaiden', 'hook', 'ranks', 'Зацеп', 'При прорыве копьё собирало кристаллы по бокам.'],
	['knight', 'rebound', 'outpost', 'Возврат щита', 'Щит возвращался и бил врагов по пути.'],
	['alchemist', 'firewall', 'fuel', 'Огненная стена', 'След горел дольше и сжигал выстрелы.'],
	['stormcaller', 'orb', 'orb', 'Шаровая молния', 'Шар копил сильный удар в одну цель.'],
	['stormcaller', 'arc', 'orb', 'Пробой', 'Разряд шара бил всех на пути молнии.'],
	['smith', 'tremor', 'whirl', 'Сотрясение', 'Удар молота на дуге оглушал соседей.'],
	['stormcaller', 'stormcallerBow', 'stormcallerBow', 'Скакалка', 'За тобой тянулась верёвка из молнии. На повороте погоня прыгала через неё.'],
	['stormcaller', 'stormcallerSparrows', 'stormcallerSparrows', 'Воробьи', 'На верёвку садились воробьи. На повороте они уносили врагов.'],
	['stormcaller', 'stormcallerLeap', 'stormcallerLeap', 'Чехарда', 'Пока кружишь, молния скакала по головам погони, а потом била в гущу.'],
	['stormcaller', 'stormcallerRelay', 'stormcallerRelay', 'Эстафета', 'Последний враг хватал молнию и нёс её своим.'],
	['stormcaller', 'stormcallerCloud', 'stormcallerCloud', 'Сытая туча', 'Туча толстела от погони. Выбежишь из тени, и гремел гром.'],
	['stormcaller', 'stormcallerRain', 'stormcallerRain', 'Упыриный дождь', 'Гром засасывал врагов в тучу, и они сыпались своим на головы.'],
	['stormcaller', 'stormcallerTroika', 'stormcallerTroika', 'Тройка', 'Из ворот навстречу погоне вылетала тройка и увозила врагов.'],
	['stormcaller', 'stormcallerQueue', 'stormcallerQueue', 'Кто последний?', 'Враги вставали в очередь на сани.'],
	['smith', 'smithTop', 'smithTop', 'Юла', 'Сбитый молотом враг крутился юлой и валил своих.'],
	['smith', 'smithNails', 'smithNails', 'По уши', 'На остановке молот вбивал ближних в землю.'],
	['smith', 'smithTurnip', 'smithTurnip', 'Репка', 'Враги вытягивали вбитых и валились на спину.'],
	['smith', 'smithAccordion', 'smithAccordion', 'Гармошка', 'После рывка наковальня скакала следом и плющила врагов.'],
	['smith', 'smithDance', 'smithDance', 'Плясовая', 'Сплющенные враги играли, остальные плясали.'],
	['alchemist', 'alchemistTiny', 'alchemistTiny', 'Мелюзга', 'Розовая колба уменьшала врагов, и их давили ногами.'],
	['alchemist', 'alchemistGiant', 'alchemistGiant', 'Великан', 'Раздавив малыша, Алхимик сам становился великаном.'],
	['herald', 'heraldHat', 'heraldHat', 'Нахлобучка', 'Колокол падал врагу на голову и катился в толпу.'],
	['herald', 'heraldBrood', 'heraldBrood', 'Выводок', 'За большим колоколом катились три малых.'],
	['herald', 'heraldRide', 'heraldRide', 'С ветерком', 'После рывка герой ехал в колоколе и сбивал врагов.'],
	['herald', 'heraldRink', 'heraldRink', 'Каток', 'За колоколом оставался лёд, погоня на нём падала.'],
	['herald', 'heraldTail', 'heraldTail', 'Гуськом', 'Звон усыплял погоню, она брела следом и валилась на остановке.'],
	['herald', 'heraldPile', 'heraldPile', 'Куча-мала', 'Задние спотыкались о спящих и падали сверху.'],
	['spearmaiden', 'spearmaidenSkewer', 'spearmaidenSkewer', 'Вертел', 'Враги висли на копье, на повороте связка улетала в толпу.'],
	['spearmaiden', 'spearmaidenHarness', 'spearmaidenHarness', 'Упряжка', 'Враги на частоколе мчались за тобой вместе с ним.'],
	['spearmaiden', 'spearmaidenMaypole', 'spearmaidenMaypole', 'Карусель', 'На остановке ближние кружились вокруг копья на лентах.'],
	['spearmaiden', 'spearmaidenTransfer', 'spearmaidenTransfer', 'Пересадка', 'На новой остановке карусель перелетала к тебе.'],
];
// Frames of evo_cards.png in order: every card, then the pictures of retired moves that live on here.
const oldArt = ['chime', 'ranks', 'outpost', 'fuel', 'orb', 'whirl', 'stormcallerBow', 'stormcallerSparrows',
	'smithTop', 'smithNails', 'smithTurnip', 'smithAccordion', 'smithDance',
	'alchemistTiny', 'alchemistGiant',
	'heraldHat', 'heraldBrood', 'heraldRide', 'heraldRink', 'heraldTail', 'heraldPile',
	'spearmaidenSkewer', 'spearmaidenHarness', 'spearmaidenMaypole', 'spearmaidenTransfer',
	'stormcallerLeap', 'stormcallerRelay', 'stormcallerCloud', 'stormcallerRain', 'stormcallerTroika', 'stormcallerQueue'];
export const retiredCards = Object.create(null);
for (const [hero, id, art, title, action] of retired) {
	retiredCards[id] = [1, RETIRED, title, action, 'Больше не выдаётся.', 'special', null, hero, lines.length * 2 + oldArt.indexOf(art)];
}
// The same names worked differently before #687: a run saved then keeps its own words and picture.
const before = {
	fuel: 'На бегу оставлял след. Колба поджигала его.',
	ranks: 'Разбег по прямой: копьё расталкивало рядовых врагов.',
	outpost: 'После толчка щит ещё 2 с задерживал врагов.',
	whirl: 'После броска шаг вбок возвращал молот по дуге.',
};
export function pastMove(id) {
	return Object.hasOwn(before, id) ? { body: before[id], evo: lines.length * 2 + oldArt.indexOf(id) } : null;
}
export const iconStrip = [...lines.flatMap(([, , a, b]) => [a[0], b[0]]), ...oldArt.map(id => 'old_' + id)];

// All three styles fit into one run. Only four special cards do, so a full
// trio develops one of them and a pair can develop both.
export const SPECIAL_LIMIT = 4;

// #693. An evolution is due when the level with its number is EARNED, not when the player gets to it.
// The server counts the turns, so a queue of plain cards never stands between a hero and a new move.
export const EVOLUTION_HANDS = [4, 6, 9, 12, 16, 22];
// A development waits until the hero has played with the first card for this many hands.
const LEARNED = 2;

// `picks` are the taken cards in order, `b` the ranks they gave, `turn` the index in EVOLUTION_HANDS.
export function evolutionChoices(hero, picks, b, seed, turn, rejects = 0) {
	const paths = byHero[hero];
	if (turn < 0 || !paths) return [];
	if (paths.flat().filter(id => b[id]).length >= SPECIAL_LIMIT) return [];

	// The first two base moves are a pair. The third is available via T,
	// then leads the next offer even when the first two were both declined.
	const n = paths.length, start = (seed >>> 0) % n, step = seed < 0x80000000 ? 1 : -1;
	const moves = [], upgrades = [];
	for (let i = 0; i < n; i++) {
		const [first, next] = paths[(start + step * (i - turn) + n * EVOLUTION_HANDS.length) % n];
		if (!b[first]) moves.push(first);
		else if (!b[next] && picks.length - picks.indexOf(first) >= LEARNED) upgrades.push(next);
	}
	// Prefer a new move beside a development. Keep the third slot ordinary.
	if (moves.length && upgrades.length) moves.splice(1, 0, upgrades.shift());
	const cards = moves.concat(upgrades);
	// T shows the card that did not fit. Without one it must not take the best of the hand away.
	return rejects && cards.length > 2 ? cards.slice(2, 3) : cards.slice(0, 2);
}

// #708. Поляна берёт обычные карты из needs, особые счётчики успеха — из proof.
// По умолчанию достаточно пары и счётчика с именем карты. Для составного движения можно уточнить текст в hint.
export const evolutionTraits = {
	focus: { needs: ['teeth'] },
	rangerHeads: { proof: ['rangerBare'] },
	rangerTow: { proof: ['rangerLash', 'rangerRam', 'rangerMow'] },
	quicksilver: { proof: ['caught'], hint: 'Поймай бегущую за тобой каплю' },
	alchemistGlass: { proof: ['glazed'], hint: 'Постой и побеги, когда подойдёт погоня' },
	whirl: { proof: ['whirlOut'] },
	heraldCall: { hint: 'Оставь колокол и уведи от него погоню' },
	heraldAlarm: { hint: 'Разбегись и встань рядом с погоней' },
	spearmaidenFence: { hint: 'Рванись от погони, оставляя ряд копий' },
	smithAnvil: { hint: 'Рванись и вернись к наковальне с молотом' },
	stormcallerPet: { hint: 'Дай туче набрать силу и рванись у толпы' },
};
