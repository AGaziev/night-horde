// #685. Only the server draws a card. The same descriptions are used for a hand,
// the player's bag and a past run. The ordinary weapon book never lists future forms.
export const EVOLUTION = 6, FOLLOWUP = 7;
export const PIKE = { reach: 104, half: 45 };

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
		['fuel', 'Горючий след', 'За тобой тянется масло. Наступи на свой след, и по нему побежит огонь.', 'Сделай петлю и наступи, где искрит. Рывок поджигает сам.'],
		['alchemistSalamander', 'Саламандра', 'По твоей горящей петле носится саламандра. Враги прыгают прочь.', 'Оставь петлю между собой и погоней.']],
	['alchemist', 'flag',
		['alchemistTiny', 'Мелюзга', 'Розовая колба делает врагов крошечными. Беги прямо по ним и дави!', 'От босса и крупных отскакивает малыш. Дави и его.'],
		['alchemistGiant', 'Великан', 'Раздавил малыша и сам стал великаном. Топчи и обычных врагов!', 'Сворачивай на толпу, пока большой. Выстрелы всё ещё ранят.']],
	['spearmaiden', 'teeth',
		['ranks', 'Прорыв', 'Беги на толпу. Копьё раздвинет рядовых и повернёт вслед за тобой.', 'Крупных обходи. Берегись выстрелов.'],
		['spearmaidenSkewer', 'Вертел', 'Встречные виснут на копье. Сверни круто, и связка улетит в толпу.', 'Беги на толпу и отверни в последний миг.']],
	['spearmaiden', 'special',
		['spearmaidenFence', 'Частокол', 'Рванёшь, и за спиной встанет частокол. Погоня повиснет на нём гроздью.', 'Рвись прочь от погони. Крупные перешагнут.'],
		['spearmaidenHarness', 'Упряжка', 'Повисшие помчатся за тобой с забором. Сверни, и они пронесутся мимо.', 'Отверни перед толпой: её сметёт твоя же погоня.']],
	['spearmaiden', 'flag',
		['spearmaidenMaypole', 'Карусель', 'Остановись. Копьё воткнётся, и ближние закружатся на лентах.', 'Зажали? Замри, а потом уходи.'],
		['spearmaidenTransfer', 'Пересадка', 'Встань в новом месте. Наездники перелетят к тебе прямо сквозь погоню.', 'Отбеги подальше, чтобы погоня растянулась.']],
	['stormcaller', 'teeth',
		['stormcallerLeap', 'Чехарда', 'Закружи, и молния поскачет по головам погони. Выпрямись, и она грохнет.', 'Кружи дольше: больше прыжков и громче удар.'],
		['stormcallerRelay', 'Эстафета', 'Последний схватит молнию, как палочку, и понесёт её своим.', 'Закружи ещё раз: молния прилетит прямо к палочке.']],
	['stormcaller', 'special',
		['stormcallerCloud', 'Сытая туча', 'Молнию мечет туча и толстеет от погони. Выбеги из тени, и грянет гром.', 'Сделай крюк, чтобы набилось побольше. Рывок выносит сразу.'],
		['stormcallerRain', 'Упыриный дождь', 'Гром засосёт врагов в тучу. Выбеги из тени ещё раз, и они посыплются.', 'Подведи тучу к новой толпе. Враги упадут своим на головы.']],
	['stormcaller', 'flag',
		['stormcallerTroika', 'Тройка', 'Пробеги в ворота. Навстречу погоне вылетит тройка и увезёт врагов.', 'Ворота встают сбоку. Пробежишь мимо — скоро вырастут новые.'],
		['stormcallerQueue', 'Кто последний?', 'Враги бросят погоню и встанут в очередь на сани. Беги в новые ворота.', 'Ворота вырастут рядом. Пробежишь сквозь них — тройка заберёт всю очередь.']],
	['knight', 'teeth',
		['outpost', 'Застава', 'Встань на миг, и перед погоней вырастут щиты. Пробеги сквозь них, и они полетят в толпу.', 'Меч бьёт сразу вслед за щитами.'],
		['knightAvalanche', 'Обвал', 'Ставь до трёх стенок. Летящие щиты срывают следующую, и волна катится дальше.', 'Отбегай от погони с короткими остановками, потом развернись.']],
	['knight', 'special',
		['knightAnswer', 'Ответный удар', 'Щит впереди ловит удары, и меч светлеет. Резко сверни, и он вернёт всё.', 'Беги прямо на толпу. Каждый удар в щит делает ответ сильнее.'],
		['knightRepay', 'Сполна', 'Белый меч бьёт полным кругом. Щит ловит выстрелы и возвращает их.', 'Потерпи до белого клинка и сверни в самой гуще.']],
	['knight', 'flag',
		['knightRam', 'Щитом вперёд', 'Рывок сгребает врагов щитом в кучу, и меч рубит её.', 'Рвись туда, где врагов больше.'],
		['knightOnrush', 'Напролом', 'После рывка беги прямо: щит толкает кучу дальше.', 'Сверни или встань, и меч ударит по всей куче.']],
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
		['heraldHat', 'Нахлобучка', 'Колокол падает врагу на голову. Боднёшь его, и он укатится в толпу.', 'Он вслепую бежит за тобой и не кусает. Сверни к нему.'],
		['heraldBrood', 'Выводок', 'За большим колоколом семенят три малых. Бодни его, и покатятся все.', 'Малые бегут у другого плеча. Любого можно боднуть отдельно.']],
	['herald', 'special',
		['heraldRide', 'С ветерком', 'После рывка едешь в колоколе и сбиваешь врагов. Рули в толпу.', 'Каждый сбитый продлевает езду. Выстрелы всё ещё ранят.'],
		['heraldRink', 'Каток', 'За колоколом остаётся лёд. Погоня на нём падает, а ты снова едешь.', 'Слез — забеги на лёд. Напарники по нему тоже скользят.']],
	['herald', 'flag',
		['heraldTail', 'Гуськом', 'Звон усыпляет погоню, и она бредёт за тобой гуськом. Встань — повалится.', 'Встать можно сразу. Чем длиннее хвост, тем дольше грохот.'],
		['heraldPile', 'Куча-мала', 'Упавшие храпят кучей. Кто бежит следом, спотыкается и падает сверху.', 'Встань перед погоней, и она сама влетит в кучу.']],
];

// Same shape as common in arsenal.js. Each follow-up requires its own first card.
// The last two fields identify the owner and the illustration, never a recipe.
export const evolutionCards = Object.create(null);
const byHero = Object.create(null);
for (const [row, [hero, icon, first, next]] of lines.entries()) {
	(byHero[hero] ??= []).push([first[0], next[0]]);
	for (const [id, title, action, note] of [first, next]) {
		const upgrade = id === next[0];
		evolutionCards[id] = [1, upgrade ? FOLLOWUP : EVOLUTION, title, action, note, icon,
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
	['smith', 'smithTop', 'smithTop', 'Юла', 'Сбитый молотом враг крутился юлой и валил своих.'],
	['smith', 'smithNails', 'smithNails', 'По уши', 'На остановке молот вбивал ближних в землю.'],
	['smith', 'smithTurnip', 'smithTurnip', 'Репка', 'Враги вытягивали вбитых и валились на спину.'],
	['smith', 'smithAccordion', 'smithAccordion', 'Гармошка', 'После рывка наковальня скакала следом и плющила врагов.'],
	['smith', 'smithDance', 'smithDance', 'Плясовая', 'Сплющенные враги играли, остальные плясали.'],
	['knight', 'knightDoor', 'knightDoor', 'С ноги', 'Створки своих ворот распахивались на бегу и разбрасывали толпу.'],
	['knight', 'knightOle', 'knightOle', 'Оле!', 'На крутом повороте погоня влетала в плащ и падала за спиной.'],
	['knight', 'knightHares', 'knightHares', 'Фокус', 'Из-под плаща вместо врагов выскакивали зайцы.'],
	['knight', 'knightSpringboard', 'knightSpringboard', 'Трамплин', 'После рывка щит на земле подбрасывал погоню.'],
	['knight', 'knightAcrobats', 'knightAcrobats', 'Акробаты', 'Подброшенные враги вставали башней и рушились на своих.'],
];
// Frames of evo_cards.png in order: every card, then the pictures of retired moves that live on here.
const oldArt = ['chime', 'ranks', 'outpost', 'fuel', 'orb', 'whirl', 'stormcallerBow', 'stormcallerSparrows',
	'smithTop', 'smithNails', 'smithTurnip', 'smithAccordion', 'smithDance',
	'knightDoor', 'knightOle', 'knightHares', 'knightSpringboard', 'knightAcrobats'];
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
