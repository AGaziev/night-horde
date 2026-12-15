// #138: hats for rare achievements — a small sprite over the hero's head. Pure decoration like the looks (#19): no stats,
// hitbox or player colour change. A hat opens by the achievement totals (content.js ACH_STATS); the server checks it.
import { HEROES } from './content.js';

const HERO_IDS = Object.keys(HEROES);
const ALL_HEROES = 2 ** HERO_IDS.length - 1;
// Counters added with the hats: old records read them as 0, so their progress starts with this release.
export const HATS_SINCE = 'v55';

const popcount = (m) => {
	let n = 0;
	for (let v = m >>> 0; v; v >>>= 1) n += v & 1;
	return n;
};
const num = (stats, k) => Math.max(0, Number(stats?.[k]) || 0);
const thousands = (v) => Math.floor(v).toLocaleString('ru-RU');

// value(stats) → progress number, need → threshold; line(stats) → progress text for a closed hat.
export const HATS = {
	crown: {
		name: 'Призрачная корона', stat: 'lordHeroes', need: HERO_IDS.length, since: true,
		text: 'Повергните Владыку каждым из 8 героев',
		value: (s) => popcount(num(s, 'lordHeroes') & ALL_HEROES),
		line(s) {
			const m = num(s, 'lordHeroes');
			const left = HERO_IDS.filter((id, i) => !(m & (2 ** i))).map((id) => HEROES[id].name);
			return `Владыка повержен героями: ${this.value(s)}/${this.need}` + (left.length ? ` · осталось: ${left.join(', ')}` : '');
		},
	},
	horns: {
		name: 'Серп луны', stat: 'lordDmg', need: 1_000_000, since: true,
		text: 'Нанесите Владыке 1 000 000 урона',
		value: (s) => num(s, 'lordDmg'),
		line(s) { return `Урон по Владыке: ${thousands(Math.min(this.need, this.value(s)))} / ${thousands(this.need)}`; },
	},
	feather: {
		name: 'Неугасимый огарок', stat: 'cleanNight', need: 900, since: true,
		text: 'Переживите «Полную ночь», получив не больше 100 урона',
		value: (s) => num(s, 'cleanNight'),
		line(s) {
			const v = this.value(s);
			return v > 0 ? `Лучшая ночь: получено ${1000 - v} урона, нужно не больше ${1000 - this.need}` : this.text;
		},
	},
	banner: {
		name: 'Вымпел стаи', stat: 'packFlawless', need: 1, since: true,
		text: 'Переживите ночь втроём или больше, и никто ни разу не упал',
		value: (s) => num(s, 'packFlawless'),
		line() { return this.text; },
	},
	halo: {
		name: 'Нимб спасителя', stat: 'revives', need: 100, since: false,
		text: 'Поднимите 100 союзников',
		value: (s) => num(s, 'revives'),
		line(s) { return `Подъёмов союзников: ${Math.floor(Math.min(this.need, this.value(s)))}/${this.need}`; },
	},
	hood: {
		name: 'Блуждающая душа', stat: 'kills', need: 100_000, since: true,
		text: 'Убейте 100 000 врагов',
		value: (s) => num(s, 'kills'),
		line(s) { return `Убито врагов: ${thousands(Math.min(this.need, this.value(s)))} / ${thousands(this.need)}`; },
	},
};
export const HAT_IDS = Object.keys(HATS);

export const sanitizeHat = (v) => (typeof v === 'string' && Object.hasOwn(HATS, v) ? v : null);
export const hatOwned = (stats, id) => {
	const h = HATS[sanitizeHat(id)];
	return !!h && h.value(stats) >= h.need;
};
export const ownedHats = (stats) => HAT_IDS.filter((id) => hatOwned(stats, id));
// «Подъёмов союзников: 37/100»; hats on new counters add «считается с выпуска v55».
export function hatProgress(id, stats) {
	const h = HATS[sanitizeHat(id)];
	if (!h) return '';
	return h.line(stats) + (h.since ? ` (считается с выпуска ${HATS_SINCE})` : '');
}
// Stats that make every hat open (?unlockall=1).
export const allHatsStats = () => ({ lordHeroes: ALL_HEROES, lordDmg: HATS.horns.need, cleanNight: 1000, packFlawless: 1, revives: HATS.halo.need, kills: HATS.hood.need });

export function signNotice(stats, hat) {
	const ids = hatOwned(stats, hat) ? [hat] : ownedHats(stats);
	if (!ids.length) return null;
	const names = ids.map((id) => HATS[id].name).join(', ');
	return ids.length === 1 ? `Ваша шапка стала знаком: ${names}` : `Ваши шапки стали знаками: ${names}`;
}
