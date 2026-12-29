import { ROUTES } from './living-routes.js';
import { HUNTS } from './living-encounters.js';

export const SHORT_ROUTES = Object.fromEntries(Object.entries(ROUTES).map(([id, route]) => [id, {
	...route, duration: id === 'wisp' ? 25 : 30,
	pathReward: id === 'seals' ? '+40% полосы опыта' : 'награда пути (до двух за забег)',
	reward: id === 'seals' ? '+40% полосы опыта и переброс' : '+40% полосы опыта',
}]));
export const SLOT_HUNTS = HUNTS.map(hunt => ({
	...hunt, dur: 25, banner: hunt.name + ' · сундук за победу',
	hint: 'Победите за 25 с и заберите сундук',
	done: ['Мини-босс скрылся', 'Охота удалась! Заберите сундук'],
}));

// В расписании только готовые события. Караван и аванпосты ведут свои часы.
const hunts = SLOT_HUNTS.map(h => h.id);
export const EVENT_SLOTS = {
	lunch: [
		[65, 'small', ['gold', 'star']],
		[325, 'small', ['beacons', 'wisp', 'seals']],
		[400, 'big', hunts],
	],
	night: [
		[80, 'small', ['gold']],
		[120, 'small', ['star']],
		[230, 'small', ['beacons', 'wisp']],
		[410, 'big', hunts],
		[480, 'small', ['seals']],
		[785, 'small', ['fog']],
	],
};

export const SLOT_NOTICE = {
	gold: 'Золотая тень · сундук за поимку',
	star: 'Звездопад · каждый осколок даёт 12% уровня и 10 здоровья',
	fog: 'Красный туман · в круге двойной опыт',
};
