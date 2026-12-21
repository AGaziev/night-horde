import { ENEMIES } from './content.js';

// A familiar body supplies the sprite, fallback and hit radius. One living-only
// state bit distinguishes its new occupant, including on a reconnect keyframe.
export const WANDERER = 1 << 21;
export const WANDERERS = {
	cinder: { body: 'brute', name: 'Углежог', color: '#ff8238', hp: 100, dmg: 12, speed: 59, xp: 10, cd: 5.8 },
	spinner: { body: 'skel', name: 'Прядильщик', color: '#6be7ff', hp: 58, dmg: 8, speed: 76, xp: 7, cd: 3.8 },
	hatcher: { body: 'ghoul', name: 'Крылатый пастух', color: '#d8a4ff', hp: 76, dmg: 9, speed: 66, xp: 8, cd: 7.5 },
};
for (const [id, def] of Object.entries(WANDERERS)) Object.assign(def, { id, special: true, r: ENEMIES[def.body].r });
export const BY_BODY = Object.fromEntries(Object.values(WANDERERS).map(def => [def.body, def]));

// These extra ev indices only exist in living rooms. The original catalogue
// keeps its indices and probabilities in the other modes.
export const HUNTS = [
	{ id: 'furnace', unit: 'cinder', name: 'Пепельный великан', hint: 'Уходите поперёк цепочки огненных кругов' },
	{ id: 'loom', unit: 'spinner', name: 'Костяной ткач', hint: 'Между залпами ткач поворачивает звезду из стрел' },
	{ id: 'swarmkeeper', unit: 'hatcher', name: 'Вожак стаи', hint: 'Бейте вожака, пока он не призвал новых теней' },
].map(def => ({
	...def, dur: 24, banner: 'Мини-босс · ' + def.name, arrow: 'Охота',
	hint: def.hint + '. Победите за {t} с, чтобы получить опыт и здоровье',
	done: ['Мини-босс скрылся', 'Охота удалась! Каждому 20% уровня и до 12 здоровья'],
}));
export const HUNT_BY_BODY = Object.fromEntries(HUNTS.map(hunt => [WANDERERS[hunt.unit].body, hunt]));
