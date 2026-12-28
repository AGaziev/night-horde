// #662. The clock uses active game seconds. Windows and finds below are for «Обед».
export const SMITHY_STEPS = [
	{ from: 10, by: 20, level: 2 },
	{ from: 65, by: 85, level: 8 },
	{ from: 125, by: 145, level: 15 },
	{ from: 255, by: 275, level: 25 },
	{ from: 385, by: 405, level: 35 },
];
export const SMITHY_WINDOW = 12;
export const VICTORY_BANNER_DAMAGE = 1.25;
export function smithyRewardDamage(source) {
	return source === 'outposts' || source === 'caravan' ? 0.24 : 0.12;
}
export const SMITHY_PROPERTIES = ['prism', 'sickle', 'frost', 'bomb'];
export const SMITHY_NAMES = {
	prism: 'Призма', sickle: 'Серп', frost: 'Иней', bomb: 'Петарда',
	hunt: 'Охота', guard: 'Прикрытие', double: 'Двойная закалка', reverse: 'Смена порядка',
};
export const SMITHY_GEAR = {
	path: { at: 40, name: 'Сапоги', role: 'Путь', icon: 'swift', speed: 1.1, magnet: 1.6, desc: 'Шаг на 10% быстрее, кристаллы тянутся на 60% дальше' },
	guard: {
		at: 165, name: 'Кольчуга', role: 'Защита', icon: 'mail', heal: 0.12,
		hp: 25, armor: 2, regen: 0.6, mastery: { hp: 40, armor: 4, regenFraction: 0.0084 },
		desc: '+25 здоровья, +2 брони и регенерация. Если здоровья меньше половины, каждые 5 уровней лечит на 12%',
		masteryDesc: '+40 здоровья, +4 брони, восстановление 0,84% здоровья в секунду. Ниже половины здоровья лечит на 12% каждые 5 уровней',
	},
	strike: { at: 310, name: 'Точило', role: 'Удар', icon: 'crit', cd: 0.88, crit: 0.12, desc: 'Перезарядка на 12% короче, +12% к шансу крита' },
};
export const SMITHY_CURSED_WIN = 'Волна пережита — оружие выстоявших стало сильнее';
export const SMITHY_SMITH_DESC = 'Удары по врагам рядом и полученный урон раскаляют горн. Полный жар даёт удар наковальни с оглушением и усиливает следующий оборот молотов.';

export function createSmithy() {
	return { stage: 0, pair: [], technique: null, temper: null, mastery: null, gear: [] };
}

// Only the result belongs in public cards and archives. The choice lives on the server.
// Marks the cards as they work since #687. Runs without it show the four reworked cards as they were in v97.
export const MOVES = 2;

// #693. `picks` are the taken cards, `items` the ranks they gave. A run without `picks` had one rank per card.
export function smithyBuild({ stage, pair, technique, temper, mastery, gear, items, levels, picks }) {
	return {
		stage, pair: [...pair], technique, temper, mastery, gear: [...gear],
		...(items ? { items: [...items] } : {}), ...(levels ? { levels: true, moves: MOVES } : {}), ...(picks ? { picks: [...picks] } : {}),
	};
}

export function smithyOptions(build, stage) {
	switch (stage) {
		case 1: return [...SMITHY_PROPERTIES];
		case 2: return SMITHY_PROPERTIES.filter(id => id !== build.pair[0]);
		case 3: return ['hunt', 'guard'];
		case 4: return [...build.pair];
		case 5: return ['double', 'reverse'];
		default: return [];
	}
}

// A replacement rewrites this step only. In-flight attacks keep their original pair.
export function applySmithy(build, stage, option) {
	switch (stage) {
		case 1: build.pair = [option]; break;
		case 2: build.pair = [build.pair[0], option]; break;
		case 3: build.technique = option; break;
		case 4: build.temper = option; break;
		case 5: build.mastery = option; break;
	}
	build.stage = stage;
}
