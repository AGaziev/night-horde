// #677 «Стойкость». A survival card competes with weapon upgrades for the same level.
// All numbers live here: the server applies them, the cards and the camp book print them.
import {
	BLADE_MEND, DEW_DROP, HEROES, HERO_VERBS, ITEMS, REVIVE_HP_FRACTION, REVIVE_SECONDS, STAR_SHARD,
} from './content.js';

export const pretty = n => String(+n.toFixed(2)).replace('.', ',');

// Lists are indexed by rank, zero means the card is not taken. Shares of health
// always refer to the hero's starting health, so the lines never feed each other.
export const VITALS = {
	armor: 2.5, regen: 0.0065, // every hero has these from the start
	every: 5, // at most one line alongside a weapon choice and a basic upgrade
	lines: 2,
	heart: { hp: [0, 0.06, 0.12] },
	sap: { regen: [0, 0.0005, 0.001] },
	mail: { cut: [0, 0.03, 0.06] },
	shoulder: { speed: [1, 1.1, 1.2], hp: [REVIVE_HP_FRACTION, 0.53, 0.55] },
	cup: { heal: [0, 6, 10], bell: [0, 1, 2], radius: HERO_VERBS.herald.allyR, again: 5 },
	bandage: { heal: 0.25, from: 4, below: 0.5, at: 0.35, pause: 4, max: 2 }, // one card with two charges
};
export const LINES = ['heart', 'sap', 'mail', 'shoulder', 'cup'];
export const PARTY_LINES = ['shoulder', 'cup'];

// Same shape as the weapon cards in arsenal.js: max, category, name. The text depends on the hero and is built below.
const card = (max, name, icon) => [max, 5, name, '', '', icon];
export const vitalCards = {
	heart: card(2, 'Крепкое сердце', 'vigor'),
	sap: card(2, 'Живица', 'clover'),
	mail: card(2, 'Кольчуга', 'mail'),
	shoulder: card(2, 'Плечо', 'bond'),
	cup: card(2, 'Общая чаша', 'flask'),
	bandage: card(VITALS.bandage.max, 'Перевязка', 'regen'),
};
const SHORT = { heart: 'Сердце', sap: 'Живица', mail: 'Кольчуга', shoulder: 'Плечо', cup: 'Чаша' };
const WHOM = { heart: '«Крепкое сердце»', sap: '«Живицу»', mail: '«Кольчугу»', shoulder: '«Плечо»', cup: '«Общую чашу»' };

const taken = b => LINES.filter(id => b[id]);
export const lineOpen = (b, id) => !LINES.includes(id) || !!b[id] || taken(b).length < VITALS.lines;
// What the player gives up for the rest of the run by starting this line.
export const lineCloses = (b, id, party) => !LINES.includes(id) || b[id] || taken(b).length !== VITALS.lines - 1 ? []
	: LINES.filter(k => k !== id && !b[k] && (party || !PARTY_LINES.includes(k)));

export const heartHp = (hp, rank) => Math.round(hp * VITALS.heart.hp[rank]);
export const bandageHp = hp => Math.round(hp * VITALS.bandage.heal);
const perMinute = (hp, rank) => Math.round(hp * (VITALS.regen + VITALS.sap.regen[rank]) * 60);
const pct = share => Math.round(share * 100);
const lift = rank => String(+(REVIVE_SECONDS / VITALS.shoulder.speed[rank]).toFixed(1)).replace('.', ',');
const list = names => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' и ' + names.at(-1);

// The server spends the bandage at once under the same condition and stores it otherwise.
const aidNow = (hero, live) => !!live && !live.down && live.maxHp - live.hp >= bandageHp(HEROES[hero].hp);

// `live` describes the moment of an open hand: { party, hp, maxHp, down }. Without it the text fits the book and the archive.
export function vitalInfo(hero, b, id, live = null, to = (b[id] || 0) + 1) {
	const [max, group, title, , , icon] = vitalCards[id];
	const n = Math.min(max, to), had = Math.min(b[id] || 0, n - 1), { hp } = HEROES[hero];
	const seen = Number.isFinite(live?.hp) && Number.isFinite(live?.maxHp);
	let body, note, now = '', closed = [];
	switch (id) {
		case 'heart': {
			const from = hp + heartHp(hp, had), to = hp + heartHp(hp, n), more = to - from;
			body = 'Запас здоровья ' + from + ' → ' + to + '. Прибавка заполнится сразу.';
			note = 'Особые удары Владыки от этой прибавки не растут.';
			if (seen && !live.down) now = 'Здоровье ' + live.hp + '/' + live.maxHp + ' → ' + (live.hp + more) + '/' + (live.maxHp + more) + '.';
			break;
		}
		case 'sap':
			body = 'Восстановление ' + perMinute(hp, had) + ' → ' + perMinute(hp, n) + ' здоровья в минуту. Идёт весь забег.';
			note = 'Считается от начального запаса здоровья.';
			break;
		case 'mail':
			body = 'Каждый удар по тебе слабее на ' + pct(VITALS.mail.cut[n]) + '%' + (had ? ' вместо ' + pct(VITALS.mail.cut[had]) + '%' : '') + '. Считается после брони.';
			note = 'Удар всё равно снимет хотя бы 1 здоровья.';
			break;
		case 'shoulder':
			body = 'Поднимешь павшего за ' + lift(n) + ' с вместо ' + lift(had) + '. Он встанет с ' + pct(VITALS.shoulder.hp[n]) + '% здоровья вместо ' + pct(VITALS.shoulder.hp[had]) + '%.';
			note = 'Из нескольких помощников считается старший ранг.';
			break;
		case 'cup':
			body = 'Твоя чаша росы лечит и союзников рядом на ' + VITALS.cup.heal[n] + (had ? ' вместо ' + VITALS.cup.heal[had] : '')
				+ ', каждого не чаще раза в ' + VITALS.cup.again + ' с.'
				+ (hero === 'herald' ? ' Колокол лечит на ' + VITALS.cup.bell[n] + ' больше.' : '');
			note = 'Павших чаша не лечит.';
			break;
		case 'bandage': {
			const heal = bandageHp(hp);
			body = 'Вернёт ' + heal + ' здоровья сразу и ещё раз, когда останется ниже ' + pct(VITALS.bandage.at) + '%. Если сейчас не хватает меньше, оба раза останутся в запасе.';
			note = 'От смертельного удара не спасёт.';
			if (seen) {
				now = aidNow(hero, live) ? 'Здоровье ' + live.hp + ' → ' + (live.hp + heal) + ' из ' + live.maxHp + '.' : 'Сейчас оба раза уйдут в запас.';
			}
			break;
		}
	}
	if (live) {
		closed = lineCloses(b, id, live.party);
		const cost = closed.length ? 'Закроет ' + list(closed.map(k => WHOM[k])) + ' до конца забега.' : 'Оружие сейчас не усилится.';
		if (PARTY_LINES.includes(id) && !live.party) now = 'Сейчас союзников нет, карта не сработает.';
		else if (closed.length) now = '';
		note = [now, cost].filter(Boolean).join(' ');
	}
	return { id, title, body, note, icon, group, n, closes: closed.map(k => vitalCards[k][2]) };
}

// #692. The same card in the middle of a fight, one line.
export function vitalBrief(hero, b, id, live = null, to = (b[id] || 0) + 1) {
	const { hp } = HEROES[hero], had = b[id] || 0, n = Math.min(vitalCards[id][0], to);
	if (PARTY_LINES.includes(id) && live && !live.party) return 'Союзников сейчас нет';
	switch (id) {
		case 'heart': return 'Здоровье ' + (hp + heartHp(hp, had)) + ' → ' + (hp + heartHp(hp, n));
		case 'sap': return 'Восстановит за минуту ' + perMinute(hp, had) + ' → ' + perMinute(hp, n);
		case 'mail': return 'Удары по тебе слабее на ' + pct(VITALS.mail.cut[n]) + '%';
		case 'shoulder': return 'Поднимешь за ' + lift(had) + ' → ' + lift(n) + ' с, он встанет с ' + pct(VITALS.shoulder.hp[n]) + '%';
		case 'cup': return 'Роса лечит и друзей рядом, +' + VITALS.cup.heal[n];
		case 'bandage': return aidNow(hero, live) ? '+' + bandageHp(hp) + ' сейчас и ещё раз ниже ' + pct(VITALS.bandage.at) + '%'
			: 'В запас: дважды +' + bandageHp(hp) + ', когда ниже ' + pct(VITALS.bandage.at) + '%';
	}
}

// The rank belongs on the card itself: «×2» alone does not say that the line ends there.
export const vitalTag = (id, n) => 'Стойкость' + (LINES.includes(id) ? ' ' + n + '/' + vitalCards[id][0] : '');

export function vitalSummary(b, aid) {
	return [...taken(b).map(id => SHORT[id] + ' ' + b[id] + '/' + vitalCards[id][0]), aid ? 'Перевязка в запасе' + (aid > 1 ? ' ×' + aid : '') : ''].filter(Boolean).join(' · ');
}

// Shares of ordinary enemies' damage taken [alone, in a party] and of regular bosses' damage in a party of 2–4.
// server/arsenal-combat.js applies its own copy, forge-vitals-test.js keeps the two equal.
export const WAVE_TAKEN = {
	stormcaller: [0.6, 0.54], witch: [0.67, 0.6], ranger: [0.67, 0.6], alchemist: [0.67, 0.6], spearmaiden: [0.85, 0.77],
};
export const BOSS_TAKEN = 0.85;

export function innateLines(hero) {
	const { hp, trait } = HEROES[hero], wave = WAVE_TAKEN[hero], { knight, herald } = HERO_VERBS;
	const out = ['Запас здоровья ' + hp + '. Броня снимает ' + pretty(VITALS.armor) + ' с каждого удара. Восстановление '
		+ perMinute(hp, 0) + ' здоровья в минуту.'];
	if (wave) out.push('Урон обычных врагов ниже на ' + pct(1 - wave[0]) + '%, в отряде на ' + pct(1 - wave[1])
		+ '%. В отряде из 2–4 героев боссы до Владыки бьют слабее на ' + pct(1 - BOSS_TAKEN)
		+ '%. На элиту, охрану каравана и аванпосты эта защита не действует.');
	if (hero === 'knight') out.push('Щит гасит один удар. Заряжается за ' + knight.shield + ' с, в стойке за ' + knight.shieldStance
		+ ' с. Взмах, задевший хотя бы троих, возвращает ' + BLADE_MEND.hp + ' здоровья не чаще раза в ' + BLADE_MEND.every + ' с.');
	if (hero === 'herald') out.push('Колокол от рывка лечит героя и союзников рядом на ' + herald.heal + ', сам по себе на ' + pretty(herald.heal * herald.autoMul) + '.');
	if (hero === 'smith') out.push('Получаемый урон ниже на ' + pct(1 - trait.dmgTaken) + '%. Каждый задетый молотом враг ослабляет следующий удар по герою на 1, всего до 3.');
	return out;
}

export const healingLine = 'Чаша росы возвращает ' + ITEMS.dew.heal + ' здоровья, осколок звезды лечит всех живых на ' + STAR_SHARD.heal
	+ '. Караван и сундуки аванпостов дают по 20% запаса. Когда здоровья меньше ' + pct(DEW_DROP.lowHp) + '%, чаши выпадают чаще.';
