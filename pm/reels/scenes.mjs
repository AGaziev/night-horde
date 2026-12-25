// #709. Staged scenes: which cards the hero has, who stands on the meadow, what the hand does.
// World units from the centre of the frame , seconds from its first frame.
//   place  centre of the frame in the world, see meadow.mjs
//   camera [t, x, y, width] keys, the camera glides between them; the frame is 16:9
//   from   where the hero stands `warm` seconds before the first frame
//   foes   [x, y, type, health multiplier]
//   hand   [from, to, keys] keys held in this span; [at, 'dash'] one press of the dash
//   lift   pixels the mark is raised by when something sits on the hero's head
//   attack true when the everyday attack belongs to the move, [from, to] or a number of seconds from the start when only its first blows do; otherwise it waits, one move at a time
//   each   runs after every tick of the server and only takes away what hides the move: in heraldHat the wave of the everyday blow, its ring and
//          its damage, in stormcallerCloud the inborn net of the hero with its damage: it draws lightning between everybody she has hit
//   hide   methods of the renderer that draw something unrelated to the move
//   slow   [from, to, times] slow motion
//   cut    [from, to] left out of the reel: an effect may be drawn a few frames after its hit
//   steps  [at, words, movement?, seconds?, sign?] the caption lights up word by word; a movement also shows its mark in the frame,
//          a sign without a movement shows bare words.
//          The mark is hidden from a screen reader: the words themselves must name the movement
const at = (type, hp, ...spots) => spots.map(p => [...p, type, hp]);

export const scenes = {
	sabbath: {
		hero: 'witch', cards: ['sabbath', 'cackle'], length: 3.96, warm: .3,
		place: [3510, 8400], from: [-195, 34],
		camera: [[0, -130, 14, 320], [.45, -110, 14, 325], [.84, 5, 6, 420], [1.4, 2, 5, 405], [2.3, -18, 4, 318]],
		foes: [[-238, 2], [-262, 52], [-268, 24], [-292, -16], [-298, 78], [-318, 40], [-330, 8]].map(p => [...p, 'ghoul', 2.2]),
		hand: [[-1, .7, 'D'], [.7, .85, 'D'], [.7, 'dash'], [1.5, 1.9, 'A']],
		hide: ['drawWitchDouble'], slow: [[.7, .9, 4], [3.26, 3.76, 2]], cut: [[3.15, 3.25]],
		steps: [[.7, 'Рывок', 'dash'], [.83, 'двойник'], [3.26, 'взрыв']],
	},
	witchBroom: {
		hero: 'witch', cards: ['witchBroom', 'witchThief'], length: 4.2, warm: 1.2,
		place: [-2280, -8400], from: [-392, 90],
		camera: [[0, -130, 10, 360], [.6, -120, 5, 360], [1.5, 60, 0, 400], [2.3, 70, 0, 390], [3.3, -170, 75, 400], [4.6, -175, 85, 380]],
		foes: at('ghoul', 3, [80, -50], [108, -4], [125, -78], [140, -30], [160, 14], [170, -52], [60, -8]),
		hand: [[-1.2, -.1, 'D'], [-.1, .7, 'WD'], [.7, 1.4, 'D']], hide: ['drawWitchDouble'], cut: [[3.42, 3.52]],
		steps: [[0, 'Бег к метле', 'run', .7], [.75, 'полёт'], [1.95, 'враг угнал'], [2.6, 'сбил своих']],
	},
	witchHat: {
		hero: 'witch', cards: ['witchHat', 'witchToad'], length: 5.5, warm: .5,
		place: [-4470, -6030], from: [-190, 40],
		camera: [[0, -40, -5, 350], [.8, 10, -26, 360], [1.8, 60, -12, 360], [2.8, 55, -5, 330], [5.5, 55, 0, 320]],
		foes: at('ghoul', 5, [40, -8], [92, -30], [100, 22], [126, -4], [140, 44], [150, -46], [170, 10]),
		hand: [[-1, 1.15, 'D'], [1.15, 1.4, 'SD']], hide: ['drawWitchDouble'],
		steps: [[0, 'Бег вплотную', 'run', .8], [.5, 'шляпа на враге'], [1.8, 'свои его бьют'], [3, 'жаба ест']],
	},
	focus: {
		hero: 'ranger', cards: ['teeth', 'focus', 'pierce'], length: 4.4, warm: .6, attack: true,
		place: [3840, -8430], from: [-340, 0],
		camera: [[0, -70, 0, 360], [1.2, -40, 0, 330], [4.6, -50, 0, 310]],
		foes: at('ghoul', 6, [100, 2], [128, -4], [158, 4], [186, -2], [216, 2]),
		hand: [[-1, .65, 'D']],
		steps: [[0, 'Беги: ножи веером'], [.7, 'стой', 'stop'], [1, 'все в одного'], [2.2, 'и насквозь']],
	},
	rangerHeads: {
		hero: 'ranger', cards: ['rangerHeads', 'rangerWhoseHead'], length: 5.4, warm: .15,
		place: [3840, -8430], from: [-178, 40],
		camera: [[0, -120, 20, 360], [.35, -110, 20, 360], [1.3, 10, 20, 460], [1.9, 75, 20, 540], [2.2, 90, 20, 540], [3.2, 390, 50, 460], [5.4, 420, 60, 430]],
		foes: at('ghoul', 4, [-222, 30], [-236, 64], [-248, 40], [-262, 4], [-270, 78], [-284, 46], [-292, 20]),
		hand: [[-1, .5, 'D'], [.35, 'dash'], [.95, 2.9, 'D'], [2.9, 3.5, 'S']],
		steps: [[.35, 'Рывок', 'dash', .9], [.7, 'ножи снимают головы'], [2.9, 'сверни', 'turn', .8], [3.6, 'тела бегут за головами']],
	},
	rangerSheaf: {
		hero: 'ranger', cards: ['rangerSheaf', 'rangerTow'], length: 3.8, warm: .9,
		place: [3840, -8430], from: [-60, 0],
		camera: [[0, 20, -5, 350], [1.4, 10, -5, 360], [2.6, -120, 5, 380], [3.8, -190, 25, 380]],
		foes: at('ghoul', 6, [10, 0], [26, 14], [-6, 12], [6, -18], [28, -10]).concat(at('ghoul', 3, [-240, -10], [-258, 14], [-272, -24], [-290, 4], [-300, -40])),
		hand: [[-.9, -.6, 'W'], [-.6, -.26, 'WD'], [-.26, .08, 'D'], [.08, .42, 'SD'], [.42, .76, 'S'], [.76, 1.1, 'SA'], [1.1, 1.44, 'A'], [1.44, 2.9, 'A']],
		steps: [[0, 'Обеги кругом', 'turn'], [1.3, 'сноп на верёвке'], [2, 'сбивает погоню']],
	},
	glassWide: {
		hero: 'alchemist', cards: ['alchemistGlass', 'alchemistShatter'], warm: 1, attack: [3.3, 9],
		place: [4140, -5250], from: [-190, 10],
		foes: Array.from({ length: 34 }, (_, i) => [-310 - (i % 9) * 25 - (i * 7) % 11, (Math.floor(i / 9) - 1.5) * 38 + (i * 13) % 17 - 4, i % 5 ? 'ghoul' : 'skel', 8]),
		hand: [[-1, .6, 'D'], [2.6, 3.3, 'D'], [3.3, 3.8, 'WD'], [3.8, 4.2, 'W'], [4.2, 4.7, 'WA'], [4.7, 5.3, 'A']],
		length: 7, camera: [[0, -90, 0, 600], [7, -70, -10, 620]],
		steps: [[.7, 'Стоп', 'stop'], [2.6, 'Бег', 'run']],
	},
	glassClose: {
		hero: 'alchemist', cards: ['alchemistGlass', 'alchemistShatter'], warm: 1, attack: [3.3, 9],
		place: [4140, -5250], from: [-190, 10],
		foes: Array.from({ length: 34 }, (_, i) => [-310 - (i % 9) * 25 - (i * 7) % 11, (Math.floor(i / 9) - 1.5) * 38 + (i * 13) % 17 - 4, i % 5 ? 'ghoul' : 'skel', 8]),
		hand: [[-1, .6, 'D'], [2.6, 3.3, 'D'], [3.3, 3.8, 'WD'], [3.8, 4.2, 'W'], [4.2, 4.7, 'WA'], [4.7, 5.3, 'A']],
		length: 5.2, camera: [[0, -20, 0, 440], [2.75, -10, 0, 440], [3.05, -150, 0, 380], [5.2, -150, 0, 380]],
		slow: [[2.4, 5.2, 2]], cut: [[0, 2.4]],
		steps: [[2.4, 'Стекло']],
	},
	fuel: {
		hero: 'alchemist', cards: ['fuel', 'alchemistSalamander'], length: 5.2, warm: .6,
		place: [4140, -5250], from: [-150, 60],
		camera: [[0, -70, 10, 350], [1, -40, -5, 350], [5.2, -10, 0, 380]],
		foes: at('ghoul', 5, [-250, 40], [-270, 70], [-285, 50], [-300, 20], [-310, 84], [-330, 56], [-345, 36]),
		hand: [[-1, .3, 'D'], [.3, .6, 'WD'], [.6, .95, 'W'], [.95, 1.3, 'WA'], [1.3, 1.65, 'A'], [1.65, 2, 'SA'], [2, 2.5, 'S'], [2.5, 4, 'D']],
		steps: [[0, 'Сделай петлю', 'turn'], [2.2, 'след горит'], [3, 'саламандра гонит врагов']],
	},
	quicksilver: {
		hero: 'alchemist', cards: ['quicksilver', 'gild'], length: 3.9, warm: 1.3, attack: true,
		place: [4140, -5250], from: [-130, 5],
		camera: [[0, -40, 0, 330], [.3, -55, 0, 330], [1.1, -150, 0, 340], [1.8, -150, 0, 310], [2.3, -125, 0, 310], [2.8, -95, 0, 330]],
		foes: at('ghoul', 16, [40, -20], [52, 20], [70, 0], [88, -26], [94, 24], [110, 4]),
		hand: [[.3, 1.15, 'A'], [1.55, 2.1, 'D']],
		slow: [[1.6, 2.1, 2]],
		steps: [[.3, 'Беги: капля следом', 'run', .8], [1.5, 'вернись и поймай', 'turn', .6], [2.1, 'в колбе ртуть'], [2.8, 'враги в золоте']],
	},
	ranks: {
		hero: 'spearmaiden', cards: ['ranks', 'spearmaidenSkewer'], length: 3.1, warm: .3,
		place: [-4470, -6030], from: [-220, 20],
		camera: [[0, -90, 0, 360], [1.2, 20, -5, 390], [1.7, 90, -25, 410], [2.4, 210, -35, 430], [4.2, 230, -40, 430]],
		foes: at('ghoul', 5, [-20, 12], [0, 30], [20, 8], [45, 24], [70, 14], [80, 36], [20, 50], [40, -14]).concat(at('ghoul', 5, [330, 10], [350, 40], [370, -8], [380, 24], [400, 6])),
		hand: [[-1, 1.7, 'D'], [1.7, 2.6, 'W']],
		steps: [[0, 'Беги на толпу', 'run'], [.9, 'виснут на копье'], [1.7, 'сверни', 'turn', .9], [2, 'связка летит в толпу']],
	},
	spearmaidenFence: {
		hero: 'spearmaiden', cards: ['spearmaidenFence', 'spearmaidenHarness'], length: 4.8, warm: .15,
		place: [-4470, -6030], from: [-178, 40],
		camera: [[0, -120, 20, 360], [.35, -110, 20, 360], [.8, -30, 10, 400], [2.2, 10, 10, 400], [3.2, 220, 10, 440], [3.8, 320, 5, 470], [4.8, 400, 10, 470]],
		foes: at('ghoul', 5, [-206, 30], [-212, 64], [-222, 42], [-226, 6], [-238, 78], [-244, 50], [-250, 22]).concat(at('ghoul', 5, [500, 20], [516, 50], [524, 30], [540, 8], [548, 60], [560, 36])),
		hand: [[-1, .5, 'D'], [.35, 'dash'], [2, 3.2, 'D'], [3.2, 3.9, 'W']],
		steps: [[.35, 'Рывок', 'dash', 1], [.7, 'частокол'], [1.4, 'погоня повисла'], [2, 'мчится с забором'], [3.2, 'сверни, и пронесутся мимо', 'turn', .8]],
	},
	spearmaidenMaypole: {
		hero: 'spearmaiden', cards: ['spearmaidenMaypole', 'spearmaidenTransfer'], length: 5.2, warm: .4,
		place: [-4470, -6030], from: [-150, 20],
		camera: [[0, -80, 0, 360], [.6, -50, -30, 380], [1.9, -40, -30, 380], [3.4, 120, -30, 420], [5.6, 160, -30, 400]],
		foes: at('ghoul', 5, [-10, 0], [10, 40], [30, 10], [-20, -50], [40, -30], [60, 30], [-160, -110]),
		hand: [[-1, .3, 'D'], [1.9, 3.2, 'D']],
		steps: [[.3, 'Стой', 'stop', .7], [.8, 'карусель'], [1.9, 'отбеги', 'run', .8], [3.25, 'стой', 'stop', .7], [3.8, 'пересадка']],
	},
	outpost: {
		hero: 'knight', cards: ['outpost', 'knightDoor'], length: 3.7, warm: .3,
		place: [-2280, -8400], from: [-190, 10],
		camera: [[0, -70, 0, 360], [2.2, -20, -10, 360], [3.7, 80, -10, 390]],
		foes: at('ghoul', 6, [40, -10], [56, 24], [66, 4], [84, -30], [90, 30], [104, 8], [120, -12], [132, 22]),
		hand: [[-1, .5, 'D'], [2.4, 4.4, 'D']],
		steps: [[.5, 'Стой', 'stop', 1], [.8, 'ворота держат'], [2.4, 'беги в створки', 'run', .8], [2.8, 'всех разбросало']],
	},
	knightOle: {
		hero: 'knight', cards: ['knightOle', 'knightHares'], length: 5.2, warm: .4,
		place: [-2280, -8400], from: [-260, 40],
		camera: [[0, -90, 10, 360], [1, -30, 0, 380], [2, -90, 10, 380], [3.2, -140, 10, 370], [5.6, -140, 10, 390]],
		foes: at('ghoul', 6, [80, 30], [96, 60], [106, 40], [124, 8], [130, 74], [144, 46], [160, 24], [172, 56]),
		hand: [[-1, 1, 'D'], [1, 1.6, 'W'], [2.4, 2.9, 'A']],
		steps: [[0, 'Беги на стаю', 'run', .7], [1, 'сверни', 'turn', .9], [1.3, 'все в плащ'], [2.4, 'сверни ещё', 'turn', .9], [3.4, 'зайцы']],
	},
	knightSpringboard: {
		hero: 'knight', cards: ['knightSpringboard', 'knightAcrobats'], length: 3.6, warm: .15,
		place: [-2280, -8400], from: [-178, 50],
		camera: [[0, -120, 20, 360], [.35, -110, 20, 360], [.8, 10, 0, 400], [2, 40, -30, 410], [6, 50, -10, 400]],
		foes: at('ghoul', 6, [-206, 40], [-212, 74], [-222, 52], [-226, 16], [-238, 88], [-244, 60], [-250, 32], [-10, -110], [14, -126], [-34, -124], [30, -108]),
		hand: [[-1, 1.3, 'D'], [.35, 'dash']],
		steps: [[.35, 'Рывок', 'dash', 1], [.7, 'щит-трамплин'], [1.1, 'башня из врагов'], [2.1, 'рухнула на погоню']],
	},
	whirl: {
		hero: 'smith', cards: ['whirl', 'smithTwin'], length: 3.1, warm: .3,
		place: [8100, -2970], from: [-190, 60],
		camera: [[0, -90, -10, 460], [1.1, -40, 10, 640], [2, -10, 40, 640], [3.3, 10, 50, 600]],
		foes: at('ghoul', 6, [90, -20], [106, 12], [120, -40], [130, 20], [140, -8], [156, 34], [166, -30], [180, 6]).concat(at('ghoul', 6, [-190, -40], [-206, -12], [-216, -56], [-228, -28])),
		hand: [[-1, .4, 'W'], [.4, .75, 'WD'], [.75, 1.1, 'D'], [1.1, 1.4, 'SD'], [1.4, 2.6, 'S']],
		slow: [[1.7, 2.3, 2]],
		steps: [[0, 'Сворачивай', 'turn'], [.6, 'крутятся два молота'], [1.6, 'беги прямо', 'run', .8], [2, 'летят оба']],
	},
	smithBlow: {
		hero: 'smith', cards: ['smithBlow', 'smithCrack'], length: 2.3, warm: .3,
		place: [8100, -2970], from: [-150, 10],
		camera: [[0, -50, 0, 400], [.8, 0, 0, 420], [1.6, 60, 0, 460], [3.6, 60, 0, 460]],
		foes: at('ghoul', 1.6, [30, -14], [44, 16], [60, -2], [96, 10], [116, -16], [138, 6], [160, -8], [184, 12], [206, -4], [228, 8]),
		hand: [[-1, .5, 'D'], [1.6, 2.6, 'A']],
		slow: [[.75, 1.25, 2]],
		steps: [[.5, 'Стой', 'stop', .7], [.8, 'молот рухнул'], [1, 'трещина бежит сквозь погоню'], [1.6, 'беги дальше', 'run', .8]],
	},
	smithAnvil: {
		hero: 'smith', cards: ['smithAnvil', 'smithHeat'], length: 5.2, warm: .15, attack: true,
		place: [8100, -2970], from: [-120, 40],
		camera: [[0, -90, 20, 400], [.35, -80, 20, 400], [1.2, -20, 10, 460], [5.2, -40, 10, 470]],
		foes: at('ghoul', 14, [-196, 30], [-202, 64], [-212, 42], [-216, 6], [-228, 78], [-234, 50], [-240, 22], [-260, 40], [-270, 60]),
		hand: [[-1, .7, 'D'], [.35, 'dash'], [.7, 1.2, 'W'], [1.6, 2.2, 'S'], [2.8, 3.4, 'W']],
		steps: [[.35, 'Рывок', 'dash', 1], [.6, 'наковальня на месте'], [.85, 'молот бьёт: звон'], [2.3, 'ещё удар: звон сильнее']],
	},
	heraldHat: {
		hero: 'herald', cards: ['heraldHat', 'heraldBrood'], length: 2.6, warm: .2, attack: [.6, .8], each: ({ h }) => h.arsenalState?.evo?.waves.splice(0),
		place: [8910, -6660], from: [140, -20],
		camera: [[0, 120, 0, 480], [1.15, 120, 0, 480], [1.7, 240, 0, 560]],
		foes: at('ghoul', 8, [210, 14]).concat(at('ghoul', 5, [370, -20], [386, 14], [400, -36], [414, 0], [428, 26], [436, -14])),
		hand: [[-1, .95, 'A'], [.95, 1.5, 'D']],
		slow: [[.7, .95, 2], [.95, 1.14, 5], [1.4, 1.7, 2]],
		steps: [[.6, 'Колокол накрыл врага'], [.95, 'сверни и вбеги в колокол', 'turn', 1.2, 'Поворот к колоколу'], [1.35, 'он катится в толпу'], [1.7, 'с «Выводком» катятся и малые']],
	},
	heraldRide: {
		hero: 'herald', cards: ['heraldRide', 'heraldRink'], length: 4.6, warm: .3,
		place: [8910, -6660], from: [-260, 10],
		camera: [[0, -140, 0, 400], [.4, -120, 0, 420], [.7, 0, -20, 480], [1.8, -40, -30, 500], [4.6, -50, -30, 480]],
		foes: at('ghoul', 5, [20, 0], [40, 26], [52, -20], [70, 8], [84, 34], [96, -10], [120, 14], [140, -24]),
		hand: [[-1, .9, 'D'], [.4, 'dash'], [.9, 1.1, 'W'], [1.1, 1.8, 'A']],
		steps: [[.4, 'Рывок', 'dash', .8], [.6, 'едет в колоколе'], [1, 'сбивает всех'], [2.4, 'погоня падает на льду']],
	},
	heraldTail: {
		hero: 'herald', cards: ['heraldTail', 'heraldPile'], length: 4.6, warm: .4, attack: true,
		place: [8910, -6660], from: [-120, 10],
		camera: [[0, -80, 0, 360], [.6, -30, 0, 380], [2, 120, 0, 430], [4.6, 140, 0, 420]],
		foes: at('ghoul', 8, [-190, 0], [-206, 30], [-216, -24], [-230, 8], [-244, 40], [-250, -10], [-380, 0], [-396, 24], [-410, -20], [-420, 10]),
		hand: [[-1, 2.1, 'D']],
		steps: [[0, 'Звон усыпляет'], [.6, 'беги, веди за собой', 'run', .9], [2.1, 'встань', 'stop', .9], [2.6, 'повалились кучей']],
	},
	stormcallerLeap: {
		hero: 'stormcaller', cards: ['stormcallerLeap', 'stormcallerRelay'], length: 4, warm: .3,
		place: [4920, -1770], from: [10, 55],
		camera: [[0, -60, -36, 530], [3.3, -60, -36, 530], [3.7, -90, -36, 530]],
		foes: at('ghoul', 8, [-160, -70], [-180, -10], [-160, 45], [-222, -40], [-222, 20]).concat(at('ghoul', 8, [-490, -20], [-506, 10], [-520, -40], [-532, -8])),
		hand: [[-1, .1, 'D'], [.1, .32, 'WD'], [.32, .54, 'W'], [.54, .76, 'WA'], [.76, .98, 'A'], [.98, 1.2, 'SA'], [1.2, 1.42, 'S'], [1.42, 1.64, 'SD'], [1.64, 1.86, 'D'], [1.86, 2.08, 'WD'], [2.08, 3.15, 'W']],
		slow: [[2.85, 4, 2]],
		steps: [[.1, 'Беги кругом', 'turn', 1.9, 'Беги кругом'], [.9, 'молния скачет, пока кружишь'], [2.08, 'беги прямо до удара', 'run', 1.7, 'Беги прямо до удара'], [3.3, 'с «Эстафетой» последний унесёт её своим']],
	},
	stormcallerCloud: {
		hero: 'stormcaller', cards: ['stormcallerCloud', 'stormcallerRain'], length: 5.1, warm: 1, attack: [-1, 2],
		each: ({ h }) => { for (const e of h.verb.net?.keys() ?? []) e.netUntil = 0; h.verb.net?.clear(); },
		place: [8910, -6660], from: [-60, 30],
		camera: [[0, -45, -35, 520], [1.5, -45, -35, 520], [2.4, 0, -35, 540], [3.6, 25, -35, 590]],
		foes: at('ghoul', 12, [-246, 20], [-256, -40], [-250, 84], [-264, 50], [-268, -10], [-205, -120], [-205, 178], [-272, 100])
			.concat(at('ghoul', 12, [-440, 20], [-452, -14], [-456, 52], [-470, 6], [-476, 36], [-484, -24], [-490, 62], [-500, 18])),
		hand: [[1.5, 2.47, 'D'], [3.5, 3.6, 'D'], [3.55, 'dash']],
		slow: [[1.25, 1.5, 2], [2.55, 3, 2], [3.95, 4.4, 2]],
		steps: [[.1, 'Стой: корми тучу', 'stop', 1.3, 'Стой: тень кормит тучу'], [1.2, 'три молнии'], [1.5, 'беги: гром', 'run', .95, 'Беги из тени'],
			[2.5, 'улов', null, 1, 'Гром втянул упырей в тучу'], [3.1, 'рывок', 'dash', 1, 'Снова из тени · пробел'], [3.93, 'упыриный дождь', null, 1.25, 'Упыриный дождь на новую толпу']],
	},
	stormcallerTroika: {
		hero: 'stormcaller', cards: ['special', 'stormcallerTroika', 'stormcallerQueue'], length: 6.2, warm: 1.2, attack: 2,
		place: [5400, -7770], from: [-243, 123],
		camera: [[0, -70, 10, 440], [1.2, -60, 10, 470], [1.9, -110, 10, 520], [2.8, -10, -50, 620], [3.4, 10, -80, 660], [6.2, 40, -80, 660]],
		foes: at('ghoul', 8, [-350, 60], [-366, 96], [-380, 74], [-396, 110], [-402, 46], [-420, 86], [-436, 64], [-450, 90]).concat(at('ghoul', 8, [0, 440], [20, 456], [40, 436], [60, 460], [24, 480], [46, 490])),
		hand: [[-1, .15, 'WD'], [.15, 1.7, 'D'], [3.4, 4.8, 'WA']],
		steps: [[.2, 'Беги в ворота', 'run', .9], [1.3, 'тройка везёт врагов'], [2.4, 'очередь ждёт сани'], [3.4, 'снова беги в ворота', 'run', .9], [4.8, 'увезла очередь']],
	},
};
