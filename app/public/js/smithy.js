// #670. A pending item is only a recommendation. Under the older #662 rules
// the server has already equipped the checked option and allows a replacement.
import { PATH_LEVELS, alchemistCardPaths, knightCardPaths, rangerCardPaths, pathCard, trialPathHeroes, weaponPaths } from '/shared/weapon-paths.js';
import { HEROES, PASSIVES, WEAPONS } from '/shared/content.js';
import { ITEM_DEFS, ITEM_IDS, ITEM_STEPS, ITEM_WINDOW, itemHint, itemNeed } from '/shared/forge-items.js';
import { SMITHY_GEAR, SMITHY_NAMES, SMITHY_PROPERTIES, SMITHY_WINDOW } from '/shared/smithy.js';
import { smithyEffect } from '/shared/smithy-weapons.js';
import { common, GUARD, caption, cardInfo, getName, origins, ownedInfo, tactical, styles, weaponName } from '/shared/arsenal.js';
import { MOVES, cardBrief, cardParent, evolutionBriefs } from '/shared/card-brief.js';
import { LINES, PARTY_LINES, VITALS, healingLine, innateLines, vitalSummary, vitalTag } from '/shared/forge-vitals.js';
import { P } from './game.js';
import { sprites } from './sprites.js';
import { canFire, dashHint } from './arsenal-signs.js';
import { atlasIcon, fmtTime } from './ui.js';
import { weaponStatus } from './evo-weapons.js';

const $ = id => document.getElementById(id);
const STEPS = ['', 'I · Первое свойство', 'II · Второе свойство', 'III · Приём', 'IV · Закалка', 'V · Мастерство'];
const DETAILS = {
	prism: 'Делит удар на две части', sickle: 'Возвращает удар к вам', frost: 'Задерживает врагов холодом', bomb: 'Взрывается с задержкой',
	hunt: 'Продолжение бьёт по крупной цели', guard: 'Продолжение расчищает путь впереди',
	double: 'Оба свойства получают закалку', reverse: 'Каждый второй удар меняет порядок',
};
const TEMPER = {
	prism: 'Три ветви вместо двух', sickle: 'Обратный удар шире и сильнее',
	frost: 'Холод держится дольше', bomb: 'Взрыв задевает больше врагов',
};
const BADGES = { hunt: 'lens', guard: 'mail', double: 'ember', reverse: 'echo' };
const BONUSES = {
	level: 'Удар стал сильнее', burst: 'Урон ×1,5', chest: 'Сундук усилил ваш удар',
	altar: 'Алтарь усилил оружие', caravan: 'Караван усилил оружие отряда', outposts: 'Аванпосты пали · оружие стало сильнее',
};
// #692. A hand with an evolution opens closed: keys meant for the previous card land on the cover. Milliseconds.
// A live burst of picks lasts up to 3.2 s with under 0.5 s between the keys, so silence opens the hand, not a limit.
export const COVER = { open: 900, quiet: 600, step: 50 };
const PATIENCE = 3000; // ms without an answer before the hand opens again
const LEARN = 6; // seconds the line about a new evolution stays above the hand
const evolves = choice => choice.options.some(id => common[id]?.[1] >= 6);
const healing = (build, hp) => (build.items ? ' · +' : ' · Кольчуга +') + hp + ' ОЗ';

function currentStep(build) {
	return [null, ...build.pair, build.technique, build.temper, build.mastery][build.stage];
}

function el(tag, cls, text) {
	const n = document.createElement(tag);
	n.className = cls;
	if (text != null) n.textContent = text;
	return n;
}

function icon(id) {
	const weapon = WEAPONS[id];
	const pic = el('span', 'smithy-icon', weapon?.icon ?? PASSIVES[id]?.icon ?? '✦');
	pic.setAttribute('aria-hidden', 'true');
	return atlasIcon(pic, weapon ? 'weapon' : 'passive', id);
}

export function weaponIcon(id, fallback) {
	const frame = common[id]?.[8];
	if (frame == null) return icon(fallback);
	const pic = el('span', 'smithy-icon arsenal-evolution-icon');
	pic.style.backgroundPositionX = -16 * frame + 'px';
	pic.setAttribute('aria-hidden', 'true');
	return pic;
}

// #692. Frames of 32 px in evo_moves.png, half size next to a technique.
export function moveIcon(move, size) {
	const pic = el('span', 'card-move-icon' + (size === 16 ? ' small' : ''));
	pic.style.backgroundPositionX = -size * Object.keys(MOVES).indexOf(move) + 'px';
	pic.setAttribute('aria-hidden', 'true');
	return pic;
}

function effect(hero, build, key) {
	if (build.stage < 3) return smithyEffect(hero, build.stage === 1 ? [key] : [build.pair[0], key]);
	return build.stage === 4 ? TEMPER[key] : DETAILS[key];
}

function weaponHead(hero, build) {
	const native = HEROES[hero].weapon;
	const row = el('div', 'smithy-weapon');
	row.append(icon(native), el('strong', 'smithy-name', WEAPONS[native].name));
	const gear = el('span', 'smithy-gear');
	for (const id of build.gear) {
		const item = SMITHY_GEAR[id];
		const found = el('span', 'smithy-found');
		found.title = item.role + ' · ' + item.name + ' — ' + (build.mastery && item.masteryDesc || item.desc);
		found.setAttribute('role', 'img');
		found.setAttribute('aria-label', found.title);
		found.append(icon(item.icon));
		gear.append(found);
	}
	const pair = el('div', 'smithy-pair');
	for (let i = 0; i < 2; i++) {
		if (i) pair.append(el('span', 'smithy-arrow', '→'));
		const id = build.pair[i];
		if (!id) {
			pair.append(el('span', 'smithy-blank', i ? 'II' : 'I'));
			continue;
		}
		const seal = el('span', 'smithy-seal');
		seal.dataset.kind = id;
		const tempered = build.temper === id || build.mastery === 'double';
		seal.title = tempered ? 'Закалка · ' + TEMPER[id] : DETAILS[id];
		seal.append(icon(id), SMITHY_NAMES[id]);
		if (tempered) seal.append(el('span', 'smithy-star', '★'));
		pair.append(seal);
	}
	row.append(gear, pair);
	return row;
}

function nextStep(build) {
	if (build.stage === 5) return el('div', 'smithy-next', SMITHY_NAMES[build.technique] + ' · ' + SMITHY_NAMES[build.mastery]);
	const next = el('div', 'smithy-next', 'Далее · ' + STEPS[build.stage + 1].split(' · ')[1]);
	if (Number.isFinite(build.next)) next.append(el('span', 'smithy-by', 'до ' + fmtTime(Math.ceil(build.next))));
	return next;
}

function itemHead(hero, build) {
	const { items, stage, level, next, nextLevel, choice } = build;
	const weapon = HEROES[hero].weapon;
	const row = el('div', 'smithy-weapon');
	const target = nextLevel > level && !choice;
	const progress = el('span', 'smithy-level', 'Ур. ' + level + (target ? ' → ' + nextLevel : ''));
	if (target) progress.title = 'На уровне ' + nextLevel + ' следующий выбор откроется раньше всего';
	row.append(icon(weapon), el('strong', 'smithy-name', WEAPONS[weapon].name), progress);
	const belt = el('div', 'smithy-belt');
	for (const id of items) {
		const item = ITEM_DEFS[id], need = itemNeed(id, items);
		const found = el('span', 'smithy-found' + (need ? ' waiting' : ''));
		found.title = [item.name, item.desc, itemHint(id, items, hero)].filter(Boolean).join(' · ');
		found.setAttribute('role', 'img');
		found.setAttribute('aria-label', found.title);
		found.append(icon(item.icon));
		if (need) found.append(el('b', '', '?'));
		belt.append(found);
	}
	if (!items.length) belt.append('Без предметов');
	row.append(belt);
	const lines = [row];
	const stance = [items.includes('boots') && 'Шпоры на ходу', items.includes('stand') && 'Сошки стоя'];
	if (stance.some(Boolean)) lines.push(el('div', 'smithy-stance', stance.filter(Boolean).join(' · ')));
	if (!choice && Number.isFinite(next)) {
		const foot = el('div', 'smithy-next', 'Выбор ' + (stage + 1) + '/' + ITEM_STEPS.length);
		foot.append(el('span', 'smithy-by', 'до ' + fmtTime(next)));
		lines.push(foot);
	} else if (stage === ITEM_STEPS.length) {
		const foot = el('div', 'smithy-next', 'Выборы ' + stage + '/' + ITEM_STEPS.length);
		foot.append(el('span', 'smithy-by', 'Взято ' + items.length));
		lines.push(foot);
	}
	return lines;
}

function itemOption(hero, build, id, index, pick) {
	const item = ITEM_DEFS[id], auto = index === build.choice.index;
	const hint = itemHint(id, build.items, hero);
	const button = el('button', 'smithy-action smithy-option');
	button.type = 'button';
	button.setAttribute('aria-keyshortcuts', String(index + 1));
	button.append(el('kbd', '', index + 1), icon(item.icon), el('b', '', item.name));
	if (auto) button.append(el('span', 'smithy-auto', 'Авто'));
	button.append(el('span', 'smithy-effect', item.desc));
	if (hint) button.append(el('span', itemNeed(id, build.items) ? 'smithy-need' : 'smithy-link', hint));
	button.title = [item.name, item.desc, hint, auto && 'Получите, когда истечёт время'].filter(Boolean).join(' · ');
	button.addEventListener('click', pick);
	return button;
}

function itemBook(hero) {
	const h = HEROES[hero], header = el('div', 'smithy-book-hero');
	header.append(icon(h.weapon), el('b', '', h.name + ' · ' + WEAPONS[h.weapon].name),
		el('span', '', 'Одно оружие на весь забег. Кристаллы усиливают отряд и приближают следующий выбор.'));
	const lines = [header,
		el('p', '', 'Восемь раз за забег каждый получает три предмета на выбор. Нажмите 1, 2 или 3. Через ' + ITEM_WINDOW + ' с вы получите предмет с пометкой «Авто». Клавиша T пропускает выбор и даёт +12% к базовому урону.'),
		el('p', '', 'В одиночку можно нажать R и прочитать на паузе. В отряде бой продолжается. Знак «?» у предмета означает, что для него ещё нужна связка.'),
	];
	const groups = { form: 'Форма удара', effect: 'Эффекты', stat: 'Усиления', rule: 'Правила' };
	for (const [group, label] of Object.entries(groups)) {
		const list = el('div', 'smithy-book-items');
		for (const id of ITEM_IDS) {
			const item = ITEM_DEFS[id];
			if (item.group !== group) continue;
			const line = el('div', 'smithy-book-item');
			line.append(icon(item.icon), el('b', '', item.name), el('span', '', item.desc));
			const need = itemNeed(id, []);
			if (need) line.append(el('span', 'smithy-need', need));
			list.append(line);
		}
		lines.push(el('h3', '', label), list);
	}
	return lines;
}

// #672. Rank, cost, exclusions and the hero's two personal modifications come
// from the same catalogue as combat. A future choice never appears as equipped.
const ranked = (name, n) => n > 1 ? name + ' ×' + n : name;

// #677. Survival cards spend the same level as a weapon upgrade, so the book names the price first.
function vitalRules() {
	const B = VITALS.bandage;
	return [
		el('p', '', 'В каждой пятой тройке может появиться одна карта «Стойкости». Возьмёте её, и оружие на этом уровне не усилится.'),
		el('p', '', 'Карта открывает линию целиком, оба ранга сразу. За забег можно взять ' + VITALS.lines + ' линии, вторая закроет остальные. Если отказаться от карты или сменить тройку, эта линия пропустит следующий показ.'),
		el('p', '', '«Перевязка» не занимает линию. Она может прийти с ' + B.from + '-й тройки, если здоровья меньше половины. Лечит дважды, взять её можно один раз. Клавиша T её не вызывает. Если отказаться, она пропустит ' + B.pause + ' тройки.'),
	];
}

function vitalList(hero) {
	const list = el('div', 'smithy-book-items');
	for (const id of [...LINES, 'bandage']) {
		const { title, body, note, icon: pic } = cardInfo(hero, {}, id, null, 2);
		const row = el('div', 'smithy-book-item');
		const label = PARTY_LINES.includes(id) ? 'Только в отряде' : id === 'bandage' ? 'Один раз за забег' : '';
		row.append(icon(pic), el('b', '', title), el('span', '', body + ' ' + note));
		if (label) row.append(el('span', 'smithy-need', label));
		list.append(row);
	}
	return list;
}

function levelBook(hero) {
	const h = HEROES[hero], header = el('div', 'smithy-book-hero');
	header.append(icon(h.weapon), el('b', '', h.name + ' · ' + weaponName(hero)),
		el('span', '', 'Одно оружие на весь забег. Каждый новый уровень даёт личный выбор.'));
	const lines = [header,
		...(styles[hero] ? [el('p', '', styles[hero].attack)] : []),
		el('p', '', 'Собирайте кристаллы для всего отряда. Выбирайте клавишами 1–3, даже лёжа. В Обеде эволюции приходят в 1:00, 3:00, 5:00 и 7:00. Ночью — в 1:30, 4:30, 7:30 и 10:30. В воздухе у вас десять секунд на выбор приёма. Можно подождать, следующие уровни встанут в очередь. Трижды за забег клавиша T меняет тройку без потери уровня.'),
		el('p', '', 'В одиночку R ставит бой на паузу для чтения. В отряде бой продолжается. Нажмите «Сборка» под здоровьем, чтобы посмотреть предметы.'),
		el('p', '', 'Можно взять два приёма из трёх и две находки из тройки «Петарда, Иней, Репей». Повтор улучшает уже взятый предмет.'),
		el('p', '', 'Многие карты приносят напарника: ещё одно свойство, которого у вас нет. Оно написано на карте после плюса. Если напарник уже есть, карта даёт сразу два своих ранга. Связка с одним рангом усиливает свою основу, личная переделка приносит «Заточку». Самая первая карта и эволюции приходят одни. Ниже описан первый ранг каждой карты.'),
		el('h3', '', 'Защита и лечение со старта'),
		...innateLines(hero).map(line => el('p', '', line)),
		el('p', '', healingLine),
	];
	const headings = ['Приёмы', 'Изменения оружия', 'Находки', 'Связки', 'Доработки', 'Стойкость'];
	for (const [group, heading] of headings.entries()) {
		if (group === 5) {
			lines.push(el('h3', '', heading), ...vitalRules(), vitalList(hero));
			continue;
		}
		const list = el('div', 'smithy-book-items');
		for (const [id, def] of Object.entries(common)) {
			if (def[1] !== group) continue;
			const { title, body, note, icon: pic } = cardInfo(hero, {}, id);
			const row = el('div', 'smithy-book-item');
			const needs = def[6]?.map(k => getName(k, hero));
			const label = id === 'teeth' || id === 'special' ? 'Только у героя' : needs?.length ? 'Нужно · ' + needs.join(', ') : '';
			row.append(icon(pic), el('b', '', title), el('span', '', body + ' ' + note));
			if (label) row.append(el('span', 'smithy-need', label));
			list.append(row);
		}
		lines.push(el('h3', '', heading), list);
	}
	return lines;
}

// Tiny status badges for equipped moves. Read only the local server row.
// No forecasts, recipes or extra clocks in the browser.
function moveState(hero, id, s, ranks, row, extra, tm) {
	switch (id) {
		case 'focus': return s ? 'в цель' : '';
		case 'sabbath': return s ? 'копий ' + (s.length - 5) + '/3' : '';
		case 'quicksilver': return s?.[1] === 2 ? 'золото' : s?.[1] ? 'заряд' : s?.[0] ? 'капля' : '';
		default: return weaponStatus(hero, id, { state: s, extra, ranks, row, tm });
	}
}

function moveBadges(hero, ranks, badges) {
	const entries = Object.keys(ranks).filter(id => common[id]?.[1] === 6);
	if (!entries.length) return null;
	const line = el('div', 'arsenal-techniques');
	for (const id of entries) {
		const next = Object.keys(ranks).find(k => common[k]?.[1] === 7 && common[k][6][0] === id);
		const label = id === 'fuel' ? 'След' : id === 'quicksilver' ? 'Ртуть' : getName(id, hero);
		const tag = el('span', 'arsenal-move'), value = el('span', 'arsenal-action');
		tag.title = [id, next].filter(Boolean).map(k => {
			const c = cardInfo(hero, ranks, k);
			return c.title + (/[!?]$/.test(c.title) ? ' ' : '. ') + c.body;
		}).join(' ');
		const moves = new Set([id, next].map(k => evolutionBriefs[k]?.[0]).filter(Boolean));
		tag.append(...[...moves].map(move => moveIcon(move, 16)), weaponIcon(id), label + (next ? ' II' : ''), value);
		line.append(tag);
		badges.push({ id, next, value });
	}
	return line;
}

function levelHead(hero, { ranks }, picked, aid, badges, picks, paths) {
	const weapon = HEROES[hero].weapon;
	const row = el('div', 'smithy-weapon');
	row.append(icon(weapon), el('strong', 'smithy-name', weaponName(hero)));
	if (!picked) return row;
	const list = el('details', 'arsenal-list');
	const summary = el('summary', 'arsenal-summary', 'Сборка · ' + picked);
	summary.title = 'Взятые улучшения';
	const itemsBox = el('div', 'arsenal-bag');
	for (const [id, n] of Object.entries(paths ?? {})) {
		const step = pathCard(id + ':' + n);
		const found = el('span', 'arsenal-found');
		found.title = step.line;
		found.append(weaponIcon(step.path, weapon), step.title);
		itemsBox.append(found);
	}
	for (const [id, n] of Object.entries(ranks)) {
		const found = el('span', 'arsenal-found');
		const card = ownedInfo(hero, ranks, id, picks);
		found.title = card.group >= 6 ? card.body + ' ' + card.note : card.body;
		found.append(weaponIcon(id, card.icon), id === 'bandage' ? card.title : ranked(card.title, n));
		itemsBox.append(found);
	}
	list.append(summary, itemsBox);
	const moves = origins.filter(id => ranks[id]).map(id => ranked(getName(id, hero), ranks[id]));
	const line = el('span', 'arsenal-moves', moves.join(' · '));
	line.title = tactical(hero, ranks).join(' ');
	row.append(list, line);
	const movesRow = moveBadges(hero, ranks, badges);
	if (movesRow) row.append(movesRow);
	const vitals = vitalSummary(ranks, aid);
	if (vitals) row.append(el('span', 'arsenal-vitals', vitals));
	return row;
}

// #692. In the fight a card shows one line, and an evolution also the movement that sets it off.
// The full text sits next to it and replaces the line while the fight is paused.
function levelOption(hero, ranks, id, index, pick, live) {
	const { title, n, max, body, note, icon: pic, group, move, line, extra, hint, closes, own } = cardBrief(hero, ranks, id, live);
	const vital = group === 5, evolution = group >= 6, parent = group === 7 && cardParent(id);
	const tag = vital ? vitalTag(id, n) : evolution ? caption[group] + (parent ? ' · ' + getName(parent, hero) : '') : closes ? '' : n === max && ranks[id] ? 'Последний ранг' : own ? 'Основная атака' : '';
	const name = vital ? title : ranked(title, n);
	const button = el('button', 'smithy-action smithy-option' + (vital ? ' arsenal-vital' : evolution ? ' arsenal-evolution' : ''));
	button.type = 'button';
	button.setAttribute('aria-keyshortcuts', String(index + 1));
	button.append(el('kbd', '', index + 1));
	if (move) {
		const sign = el('span', 'card-move');
		sign.append(moveIcon(move, 32), el('span', '', MOVES[move]));
		button.append(sign);
	}
	button.append(weaponIcon(id, pic), el('b', '', name));
	if (tag) button.append(el('span', 'arsenal-tag', tag));
	if (closes) button.append(el('span', 'card-closes', '✕ ' + closes));
	// What the card takes away stands last, after the dot.
	const [gain, cost] = vital ? [line] : line.split(/(?= · [^·]*(?:−|боссы))/);
	const brief = el('span', 'card-brief', gain);
	if (cost) brief.append(el('span', 'card-cost', cost));
	if (extra) {
		const more = el('span', 'card-extra', (extra[0] === '+' ? '' : '· ') + extra);
		if (hint) more.append(el('span', 'pal-hint', ': ' + hint));
		brief.append(' ', more);
	}
	button.append(brief);
	const need = el('span', 'smithy-need', note);
	button.append(el('span', 'smithy-effect', body), need);
	button.title = [name, tag, body, note].filter(Boolean).join(' · ');
	button.addEventListener('click', pick);
	return { button, brief, need };
}

// Optional camp reference. A change of hero updates the examples without
// changing the selection, readiness, or focus in the lobby.
function smithyBook(hero) {
	const h = HEROES[hero];
	const header = el('div', 'smithy-book-hero');
	header.append(icon(h.weapon), el('b', '', h.name + ' · ' + WEAPONS[h.weapon].name),
		el('span', '', 'Одно оружие на весь забег. Кристаллы усиливают весь отряд и приближают ковку.'));
	const properties = el('div', 'smithy-book-properties');
	for (const id of SMITHY_PROPERTIES) {
		const cell = el('div', 'smithy-book-property');
		cell.append(icon(id), el('b', '', SMITHY_NAMES[id]), el('span', '', DETAILS[id]));
		properties.append(cell);
	}
	const examples = el('div', 'smithy-book-examples');
	for (const order of [['prism', 'sickle'], ['sickle', 'prism']]) {
		examples.append(el('b', '', order.map(id => SMITHY_NAMES[id]).join(' → ')), el('span', '', smithyEffect(hero, order)));
	}
	const finds = el('div', 'smithy-book-finds');
	for (const item of Object.values(SMITHY_GEAR)) {
		const line = el('span', '');
		line.append(icon(item.icon), item.name + ' · ' + item.role);
		line.title = item.desc;
		finds.append(line);
	}
	return [header, el('p', '', 'Кузня сама улучшит оружие пять раз за забег. Менять улучшения необязательно. Для замены нажмите цифру у нужного варианта. В одиночку нажмите R, чтобы прочитать на паузе.'),
		el('h3', '', 'I и II · Порядок свойств меняет удар'), properties, examples,
		el('h3', '', 'III–V · Приём, закалка и мастерство'),
		el('p', '', 'Приём направит удар. Закалка усилит одно свойство. Мастерство усилит оба или начнёт чередовать их порядок. Три находки сработают автоматически.'),
		finds];
}

export class SmithyUI {
	constructor({ game, net, sound }) {
		this.game = game;
		this.net = net;
		this.sound = sound;
		this.panel = $('smithy-choices');
		this.read = $('smithy-read');
		this.skip = $('smithy-skip');
		this.skipLabel = this.skip.textContent;
		this.skipTitle = this.skip.title;
		this.dashTitle = $('hud-dash').title;
		this.learn = el('div', 'arsenal-learn');
		this.learn.setAttribute('role', 'status');
		this.learn.hidden = true;
		this.skip.addEventListener('click', () => this.act(-1));
		this.read.addEventListener('click', () => this.act('read'));
		this.panel.addEventListener('keydown', e => {
			if ((e.key === 'Enter' || e.key === ' ') && e.repeat) e.preventDefault();
		});
	}

	lobby(smithy, hero, forgeItems = false, forgeLevels = false, paths = false) {
		paths = paths && trialPathHeroes.includes(hero);
		const book = $('smithy-book'), classic = $('classic-book');
		if (smithy && classic.contains(document.activeElement)) {
			$('camp-book-dialog').querySelector('form[method="dialog"] button').focus({ preventScroll: true });
		}
		classic.hidden = $('duo-book-count').hidden = smithy;
		book.hidden = !smithy;
		$('camp-open-book').textContent = $('camp-book-title').textContent = smithy ? 'Кузня' : 'Книга связок';
		if (!smithy || !HEROES[hero] || (this.bookHero === hero && this.bookItems === forgeItems && this.bookLevels === forgeLevels && this.bookPaths === paths)) return;
		this.bookHero = hero;
		this.bookItems = forgeItems;
		this.bookLevels = forgeLevels;
		this.bookPaths = paths;
		if (paths) {
			sprites.warm('cards:' + hero);
			book.replaceChildren(el('h3', '', 'Пути оружия'),
				el('p', '', 'На уровнях ' + PATH_LEVELS.join(', ') + ' выберите ступень клавишами 1–3. Каждая ступень лечит.'),
				el('p', '', 'Три пути меняют удар вашего оружия. До третьей ступени доходит один путь. Эволюция открывает карты своего приёма.'));
			return;
		}
		book.replaceChildren(...(forgeLevels ? levelBook(hero) : forgeItems ? itemBook(hero) : smithyBook(hero)));
	}

	start() {
		this.stop();
		if (this.game.ruleset === 'horde') {
			$('hud-dash').title = '180 ед. за 0,15 с. Базовая перезарядка ' + this.game.dashCooldown() + ' с. Во время рывка можно получить урон.';
		}
		if (this.game.smithy) {
			const levels = this.game.forgeLevels;
			$('hud-smithy').hidden = false;
			$('hud-smithy').classList.toggle('forge-items', this.game.forgeItems);
			this.panel.classList.toggle('forge-items', this.game.forgeItems);
			this.panel.classList.toggle('forge-levels', levels);
			$('smithy-timer').hidden = levels;
			this.skip.disabled = false;
			this.skip.textContent = levels ? 'T Сменить тройку' : this.skipLabel;
			this.skip.title = levels ? 'Заменить все три улучшения без потери уровня (T)' : this.skipTitle;
			this.skip.hidden = !this.game.forgeItems;
			this.hero = this.game.meta(this.game.me).hero;
			if (this.game.smithy.paths) sprites.warm('cards:' + this.hero);
		}
	}

	stop() {
		this.evolution?.reset();
		this.pending = this.optionId = this.vital = null;
		clearTimeout(this.flashTimer);
		this.flashTimer = null;
		this.uncover();
		this.updatePauseButton(false);
		this.shown = null;
		this.headKey = '';
		this.meters = null;
		this.badges = [];
		$('hud-dash').title = this.dashTitle;
		this.gainUntil = 0;
		this.learn.hidden = true;
		this.burst = 0;
		this.heal = 0;
		$('smithy-burst').hidden = true;
		this.panel.hidden = $('hud-smithy').hidden = $('smithy-gain').hidden = true;
		$('smithy-head').replaceChildren();
		$('smithy-options').replaceChildren();
		$('smithy-live').textContent = '';
	}

	updatePauseButton(open) {
		if (!!open === !!this.reading) return;
		this.reading = !!open;
		const pause = $('hud-pause'), label = open ? 'Продолжить' : 'Пауза';
		pause.setAttribute('aria-label', label);
		pause.title = label + ' (Esc)';
		pause.textContent = open ? '▶' : '⏸';
	}

	receive(msg) {
		const prev = this.game.smithy;
		if (!prev || Array.isArray(msg.items) !== !!this.game.forgeItems) return;
		if (!!msg.levels !== !!this.game.forgeLevels) return;
		if ((msg.flightRevision ?? 0) < (prev.flightRevision ?? 0)) return;
		if (!Number.isFinite(msg.tm) || msg.tm < prev.tm || msg.stage < prev.stage) return;
		// During a reading pause several hands can have identical timestamps. Rerolls say nothing about the order:
		// a reward may add one.
		if (msg.rev <= prev.rev) return;
		if (msg.levels && (msg.level < prev.level || (msg.aidSpent ?? 0) < (prev.aidSpent ?? 0))) return;
		// Item stages advance on settlement, legacy stages advance on offer.
		// The initial item hand and the previous idle status both have stage zero.
		if (!msg.items && msg.stage === prev.stage && !prev.choice && msg.choice) return;
		if (msg.paths && msg.pathRevision < prev.pathRevision) return;
		if (!msg.paths && msg.items && msg.stage === prev.stage && prev.choice && !msg.choice) return;
		this.game.smithy = msg;
		if (this.pending?.id !== msg.choice?.id) this.pending = null;
		const headKey = msg.paths ? 'paths/' + msg.picks.join('/') : msg.levels ? msg.stage + '/' + msg.items.length + '/' + (msg.aid ?? 0) : msg.items
			? [msg.stage, ...msg.items, msg.level, msg.next, msg.nextLevel, !!msg.choice].join('/')
			: [msg.stage, ...msg.pair, msg.technique, msg.temper, msg.mastery, ...msg.gear, Math.ceil(msg.next)].join('/');
		if (headKey !== this.headKey) {
			this.headKey = headKey;
			const head = $('smithy-head');
			if (msg.levels) {
				this.meters = el('div', 'arsenal-meters');
				this.badges = [];
				const build = this.game.arsenalBuild();
				const row = levelHead(this.hero, build, msg.paths ? msg.picks.length : msg.stage, msg.aid, this.badges, msg.picks, msg.paths);
				head.replaceChildren(row, this.meters);
				const seconds = String(+this.game.dashCooldown().toFixed(2)).replace('.', ',');
				$('hud-dash').title = '180 ед. за 0,15 с. Перезарядка ' + seconds + ' с. Во время рывка можно получить урон.' + dashHint(this.hero, build.ranks);
			} else if (msg.items) head.replaceChildren(...itemHead(this.hero, msg));
			else {
				head.replaceChildren(weaponHead(this.hero, msg));
				if (msg.technique && !msg.mastery) head.append(el('div', 'smithy-technique', SMITHY_NAMES[msg.technique] + ' · ' + DETAILS[msg.technique]));
				head.append(nextStep(msg));
			}
		}
		if (msg.paths && msg.heal) {
			$('hud-hp-fill').animate?.([{ boxShadow: 'inset 0 0 0 16px #68e994' }, { boxShadow: 'inset 0 0 0 0 transparent' }], 450);
		}
		if (msg.paths && ((msg.reward === 'level' && msg.level !== prev.level) || (prev.paths && msg.bonusGrowth > (prev.bonusGrowth ?? 0)))) {
			$('smithy-head').querySelector?.('.smithy-icon')?.animate?.([{ filter: 'brightness(2)' }, { filter: 'brightness(1)' }], 200);
		}
		if (msg.levels && msg.reward === 'level') {
			if (!msg.paths && msg.level !== prev.level) this.sound.smithy('level');
		} else if (msg.reward && !(msg.levels && msg.reward === 'pick' && (msg.paths ? msg.picks.length === prev.picks?.length : msg.stage === prev.stage))) this.reward(msg);
		else if (msg.levels && msg.rerolls < prev.rerolls) this.sound.card?.('reroll');
		this.sync();
	}

	reward(msg) {
		const kind = msg.reward;
		let text = BONUSES[kind];
		if (kind === 'level' || kind === 'burst') text = 'Ур. ' + msg.level + ' · ' + text;
		if (msg.heal) text += healing(msg, msg.heal);
		if (kind === 'gear') {
			const item = SMITHY_GEAR[msg.gear.at(-1)];
			text = item.role + ' · ' + item.name + ' — ' + item.desc.split('. ')[0];
		}
		if (msg.items && kind === 'forge') {
			this.sound.smithy(kind);
			return;
		}
		if (msg.items && kind === 'skip') text = 'Пропуск · Базовый урон +12%';
		if (msg.paths && (kind === 'pick' || kind === 'event')) {
			const key = msg.picked ?? msg.picks.at(-1), step = pathCard(key);
			text = kind === 'event' ? '' : step?.title ?? getName(key, this.hero);
			if (msg.heal) text += ' +' + msg.heal + ' ОЗ';
			if (kind === 'pick' && !step) this.teach(key, msg.tm);
		} else if (msg.levels && kind === 'pick') {
			const id = (msg.picks ?? msg.items).at(-1);
			const group = common[id][1];
			text = (group >= 6 ? caption[group] : 'Взято') + ' · '
				+ (id === 'bandage' ? getName(id, this.hero) : ranked(getName(id, this.hero), this.game.arsenalBuild().ranks[id]));
			const pal = msg.items.at(-1); // #693: what came along
			if (msg.picks && pal !== id && common[pal][1] !== 5) text += ' + ' + getName(pal, this.hero);
			this.teach(id, msg.tm);
			if (id === 'bandage') text += msg.heal ? ' · +' + msg.heal + ' здоровья' + (msg.aid ? ' · ещё одна в запасе' : '') : ' · В запасе ×' + msg.aid;
		} else if (msg.levels && kind === 'aid') {
			text = 'Перевязка сработала · +' + msg.heal + ' здоровья';
		} else if (msg.items && (kind === 'pick' || kind === 'auto')) {
			const id = msg.items.at(-1), before = msg.items.slice(0, -1);
			const activated = before.filter(key => itemNeed(key, before) && !itemNeed(key, msg.items));
			const hint = activated.length
				? 'Теперь в деле · ' + activated.map(key => ITEM_DEFS[key].name).join(', ')
				: itemHint(id, msg.items, this.hero);
			text = [kind === 'auto' ? 'Авто' : 'Получено', ITEM_DEFS[id].name, hint].filter(Boolean).join(' · ');
		} else if (!msg.items && (kind === 'forge' || kind === 'pick')) {
			const id = currentStep(msg);
			text = (msg.stage === 4 ? 'Закалка · ' : '') + SMITHY_NAMES[id] + ' — ' + effect(this.hero, msg, id);
		}
		if (!text) return;
		this.sound.smithy(kind);
		const gain = $('smithy-gain');
		// The active multiplier belongs next to the level, independent of the
		// find. Keep one current notice and discard interruptions, never queue them.
		if (kind === 'burst') {
			this.burst = -1;
			this.heal = msg.heal || 0;
			if (gain.dataset.kind === 'level') gain.hidden = true;
			$('smithy-live').textContent = text;
			return;
		}
		if (this.gainUntil > msg.tm && gain.dataset.kind !== kind && (gain.dataset.kind === 'gear' || kind === 'level')) return;
		gain.hidden = false;
		gain.dataset.kind = kind;
		gain.textContent = text;
		this.gainUntil = msg.tm + (kind === 'level' ? 1.8 : kind === 'gear' ? 5 : 3.2);
		if (kind !== 'level') $('smithy-live').textContent = text;
	}

	// Whoever took an evolution in a hurry still learns which movement sets it off.
	teach(id, tm) {
		const [move, line] = evolutionBriefs[id] ?? [];
		if (!move) return;
		this.learn.replaceChildren(moveIcon(move, 16), el('b', '', MOVES[move]), el('span', '', line));
		this.learn.hidden = false;
		this.learnUntil = tm + LEARN;
		$('smithy-dock').append(this.learn);
	}

	now() {
		return Math.max(this.game.latest()?.tm ?? 0, this.game.smithy.tm ?? 0);
	}

	updateMeters() {
		const row = this.game.myRow(), state = row?.[P.arsenal];
		if (!state || !this.meters) return;
		const [stored, guard, flag] = state;
		const { ranks, stats } = this.game.arsenalBuild();
		const hero = this.game.meta(this.game.me).hero;
		const say = id => id ? moveState(hero, id, state[8] || null, ranks, row, state[9] || null, this.now()) : '';
		for (const { id, next, value } of this.badges) {
			// What the development is doing right now matters more than its first card.
			const status = row[P.st] ? '' : say(next) || say(id);
			if (value.textContent !== status) value.textContent = status;
		}
		const rows = [], signs = [];
		if (ranks.spring) {
			rows.push('Заряд ' + stored + '/' + stats.cap + (!stored ? '' : canFire(state) ? ', цель есть' : ', цели нет'));
			signs.push('Деления под героем показывают запас Пружины. Скобки по краям означают, что враг в дальности. Замри на 0,2 с, и запас уйдёт в залп. Без цели он сохранится.');
		}
		if (ranks.two) {
			rows.push(guard >= GUARD ? 'Щит готов' : 'Щит ' + guard + '/' + GUARD);
			signs.push('Шестиугольник вокруг героя означает готовый щит. Он погасит один удар.');
		}
		if (ranks.flag) {
			// The distance alone never promises a hit, the flag still needs an enemy in its own range.
			rows.push(['Поставь знамя', 'Отойди от знамени', 'Знамя бьёт врагов рядом'][flag]);
			signs.push('За пунктиром знамя повторяет удары по врагам рядом с ним. Дуги по бокам героя означают, что знамя сейчас переедет к тебе. Шаг отменит перенос.');
		}
		const text = rows.join(' · '), title = signs.join(' ');
		if (this.meters.textContent !== text) this.meters.textContent = text;
		if (this.meters.title !== title) this.meters.title = title;
	}

	// #677. What the survival card would do right now. The server decides by the same health on the answer.
	vitalState() {
		const row = this.game.myRow();
		return { party: !this.game.solo(), hp: row?.[P.hp], maxHp: row?.[P.maxHp], down: !this.game.isAlive() };
	}

	// An open hand can wait for minutes. Rewrite only the note, never the button under the pointer or focus.
	updateVital() {
		const v = this.vital;
		if (!v || v.choice !== this.optionId) return;
		const { title, n, body, note, line } = cardBrief(this.hero, this.game.arsenalBuild().ranks, v.id, this.vitalState());
		if (v.brief.textContent !== line) v.brief.textContent = line;
		if (v.need.textContent === note) return;
		v.need.textContent = note;
		v.button.title = [title, vitalTag(v.id, n), body, note].join(' · ');
	}

	// Use the last authoritative clock, including while frozen or reconnecting.
	sync() {
		const build = this.game.smithy;
		if (!build) return;
		const now = this.now(), c = build.choice;
		this.updatePauseButton(this.game.smithyOpen);
		if (this.gainUntil && now >= this.gainUntil) {
			$('smithy-gain').hidden = true;
			this.gainUntil = 0;
		}
		if (build.levels) this.updateMeters();
		if (!this.learn.hidden && now >= this.learnUntil) this.learn.hidden = true;
		// A reconnect restores a running burst without replaying its reward.
		const burst = Math.max(0, Math.ceil((build.burstUntil || 0) - now));
		if (burst !== this.burst) {
			this.burst = burst;
			const meter = $('smithy-burst');
			meter.hidden = !burst;
			if (burst) meter.textContent = BONUSES.burst + ' · ' + burst + ' с' + (this.heal ? healing(build, this.heal) : '');
			else this.heal = 0;
		}
		this.evolution?.sync(build, now);
		if (build.flight || (build.paths && this.game.bossHand)) {
			this.panel.hidden = true;
			this.pending = null;
			return;
		}
		if (!c && this.flashTimer) return;
		if (!c || (!build.levels && now >= c.until)) {
			if (!this.panel.hidden) {
				if (build.items && c) $('smithy-live').textContent = 'Время истекло. Ждём ответ…';
				else if (!build.items && build.reward !== 'pick') {
					$('smithy-live').textContent = 'Время выбора истекло. Действует ' + SMITHY_NAMES[currentStep(build)] + '.';
				}
				if (this.panel.contains(document.activeElement)) $(this.game.menuPause ? 'pause-resume' : 'game').focus({ preventScroll: true });
				this.panel.hidden = true;
				this.pending = this.optionId = null;
			}
			return;
		}
		const slot = $(this.game.menuPause ? 'pause-smithy' : build.levels ? 'smithy-dock' : 'hud-smithy');
		if (this.panel.parentNode !== slot) slot.append(this.panel);
		this.panel.hidden = false;
		if (this.optionId !== c.id) {
			this.optionId = c.id;
			if (build.levels && evolves(c) && this.openedId !== c.id) this.cover(COVER.open);
			else this.uncover();
			this.panel.dataset.stage = build.paths && c.kind === 'path' ? 'paths' : build.levels ? 'levels' : build.items ? 'items' : String(build.stage);
			$('smithy-options').replaceChildren(...c.options.map((id, i) => this.option(build, id, i)));
			if (!build.levels) {
				$('smithy-phase').textContent = build.items ? 'Выбор ' + (build.stage + 1) + '/' + ITEM_STEPS.length : STEPS[build.stage];
				$('smithy-live').textContent = build.items
					? $('smithy-phase').textContent + '. Выберите предмет цифрой от 1 до 3 или пропустите клавишей T. Автоматически получите ' + ITEM_DEFS[c.options[c.index]].name + '.'
					: STEPS[build.stage] + '. Уже действует ' + SMITHY_NAMES[c.options[c.index]] + '. Заменить цифрой от 1 до ' + c.options.length + '.';
			}
		}
		if (build.levels) this.updateVital();
		const open = this.game.smithyOpen, menu = this.game.menuPause;
		const solo = this.game.solo(), left = build.levels ? null : Math.ceil(c.until - now);
		if (!solo && this.pending?.t === 'smithy-open') this.pending = null;
		const state = [c.id, !!open, !!menu, solo, left, build.pending, build.rerolls, !!this.pending, this.net.connected].join('/');
		if (this.shown === state) return;
		this.shown = state;
		this.read.hidden = !!build.paths || menu || !solo;
		this.skip.hidden = !!build.paths || !this.game.forgeItems;
		this.read.textContent = build.items ? (open ? 'R В бой' : 'R Пауза') : (open ? 'R · Продолжить' : 'R · Пауза');
		this.read.title = open ? 'Продолжить бой (R)' : 'Поставить бой на паузу (R)';
		this.read.setAttribute('aria-expanded', String(open));
		this.panel.classList.toggle('reading', open || menu);
		this.panel.setAttribute('aria-busy', String(!!this.pending));
		$('smithy-hint').textContent = !this.net.connected ? 'Нет связи' : this.pending ? 'Ждём ответ…' : build.items ? '' : '✓ Уже действует · Сменить 1–' + c.options.length;
		if (build.levels) {
			// pending includes the visible hand. A new level updates only this line,
			// without replacing the button under the pointer or keyboard focus.
			const waiting = Math.max(0, build.pending - 1);
			const label = c.kind === 'evolution' ? 'Эволюция' : c.level === 0 ? 'Награда события' : 'Уровень ' + (c.level ?? build.level - waiting);
			const phase = (c.kind === 'path' ? 'Улучшение · ' : '') + label + (waiting ? ' · Ещё ' + waiting + ' в очереди' : '');
			$('smithy-phase').textContent = phase;
			this.skip.disabled = build.rerolls <= 0;
			this.skip.textContent = 'T Сменить тройку · ' + build.rerolls;
			const labels = c.options.map((id, i) => {
				const step = pathCard(id);
				if (step) return (i + 1) + ' ' + step.title;
				const group = common[id][1];
				const move = MOVES[evolutionBriefs[id]?.[0]];
				return (i + 1) + ' ' + (group >= 6 ? caption[group] + ' ' : '') + getName(id, this.hero) + (move ? ' (' + move.toLowerCase() + ')' : '');
			}).join(', ');
			const picked = build.reward === 'pick' ? $('smithy-gain').textContent + '. ' : '';
			$('smithy-live').textContent = picked + phase + '. ' + labels;
			return;
		}
		$('smithy-timer').textContent = (open || menu ? 'Пауза · ' : '') + left + ' с';
		$('smithy-fill').style.transform = 'scaleX(' + Math.min(1, left / (build.items ? ITEM_WINDOW : SMITHY_WINDOW)) + ')';
	}

	option(build, id, i) {
		const c = build.choice, active = i === c.index;
		const step = pathCard(id);
		if (step) {
			const button = el('button', 'smithy-action smithy-option');
			button.type = 'button';
			button.setAttribute('aria-keyshortcuts', String(i + 1));
			const partial = { knight: knightCardPaths, alchemist: alchemistCardPaths, ranger: rangerCardPaths }[this.hero];
			const sheetRow = partial?.indexOf(step.path) ?? -1;
			const illustrated = sheetRow >= 0 || trialPathHeroes.includes(this.hero);
			const art = illustrated ? el('span', 'path-card-art') : weaponIcon(step.path, HEROES[this.hero].weapon);
			if (illustrated) {
				const row = weaponPaths[this.hero].findIndex(p => p.id === step.path);
				const sheet = '--path_cards_' + this.hero;
				const fallback = weaponIcon(step.path, HEROES[this.hero].weapon);
				fallback.style.visibility = 'var(' + sheet + '-icon, visible)';
				art.append(fallback);
				art.style.backgroundImage = 'var(' + sheet + ', none)';
				if (sheetRow >= 0) art.style.backgroundSize = '300% ' + partial.length * 100 + '%';
				art.style.backgroundPosition = (step.rank - 1) * 50 + '% ' + (sheetRow >= 0 ? sheetRow * 100 / Math.max(1, partial.length - 1) : row * 20) + '%';
				art.setAttribute('aria-hidden', 'true');
			}
			const dots = el('span', 'path-rank');
			dots.setAttribute('aria-hidden', 'true');
			for (let n = 1; n <= 3; n++) dots.append(el('i', n < step.rank ? 'owned' : n === step.rank ? 'next' : ''));
			button.setAttribute('aria-label', step.title + '. ' + step.line);
			button.append(el('kbd', '', i + 1), art, el('b', '', step.name), dots, el('span', 'card-brief', step.line));
			button.title = step.line;
			button.addEventListener('click', () => this.act(i, c.id));
			return button;
		}
		if (build.levels) {
			const view = levelOption(this.hero, this.game.arsenalBuild().ranks, id, i, () => this.act(i, c.id), this.vitalState());
			if (common[id]?.[1] === 5) this.vital = { choice: c.id, id, ...view };
			return view.button;
		}
		if (build.items) return itemOption(this.hero, build, id, i, () => this.act(i, c.id));
		const button = el('button', 'smithy-action smithy-option');
		button.type = 'button';
		button.setAttribute('aria-pressed', String(active));
		button.setAttribute('aria-keyshortcuts', String(i + 1));
		button.append(el('kbd', '', i + 1), icon(BADGES[id] ?? id), el('b', '', SMITHY_NAMES[id]),
			el('span', 'smithy-effect', effect(this.hero, build, id)));
		if (active) button.append(el('span', 'smithy-check', '✓'));
		if (build.stage < 3) button.append(el('span', 'smithy-detail', DETAILS[id]));
		if (build.stage === 5) {
			const order = id === 'reverse' ? [...build.pair].reverse() : build.pair;
			const preview = smithyEffect(this.hero, order, build.temper === 'prism' || id === 'double');
			button.append(el('span', 'smithy-detail', preview));
		}
		button.addEventListener('click', () => this.act(i, c.id));
		return button;
	}

	act(action, id = this.optionId) {
		const build = this.game.smithy, c = build?.choice;
		if (!this.net.connected || (build?.paths && this.game.bossHand) || !c || id !== c.id || this.pending || this.panel.hidden) return false;
		if (build.levels ? action === -1 && (build.paths || build.rerolls <= 0) : this.now() >= c.until) return false;
		if (action === 'read') {
			if (build.paths || !this.game.solo() || this.game.menuPause) return false;
			this.pending = { t: 'smithy-open', id, v: !this.game.smithyOpen };
		} else {
			if (!Number.isInteger(action) || action < (this.game.forgeItems ? -1 : 0) || action >= c.options.length) return false;
			if (this.covered()) return true;
			this.pending = { t: 'smithy', id, i: action };
			if (c.kind === 'path') {
				const card = $('smithy-options').children[action];
				card.dataset.chosen = 'true';
				this.flashTimer = setTimeout(() => {
					delete card.dataset.chosen;
					this.flashTimer = null;
					this.sync();
				}, 180);
			}
		}
		// A frozen solo run sends no snapshots, so the wait has its own timer. Asking again is safe:
		// to a hand it has already changed the server only answers with the current state.
		const asked = this.pending;
		clearTimeout(this.patience);
		this.patience = setTimeout(() => {
			if (this.pending !== asked) return;
			this.pending = null;
			this.sync();
		}, PATIENCE);
		this.net.send(asked);
		this.sync();
		return true;
	}

	// Real time, not the clock of the run: a pause must not hold the hand closed. Only moments when the page
	// is alive count. After a freeze the keys pressed during it arrive first and must still meet a closed hand.
	cover(ms) {
		clearTimeout(this.coverTimer);
		this.coverLeft = ms;
		this.coverSeen = performance.now();
		this.panel.classList.toggle('covered', true);
		$('smithy-options').setAttribute('aria-disabled', 'true');
		this.coverTick();
	}

	coverTick() {
		const now = performance.now();
		this.coverLeft -= Math.min(now - this.coverSeen, COVER.step * 2);
		this.coverSeen = now;
		if (this.coverLeft <= 0) return this.uncover(true);
		$('smithy-fill').style.transform = 'scaleX(' + (1 - this.coverLeft / COVER.open) + ')';
		this.coverTimer = setTimeout(() => this.coverTick(), Math.min(COVER.step, this.coverLeft));
	}

	uncover(opened = false) {
		clearTimeout(this.coverTimer);
		this.coverLeft = 0;
		this.panel.classList.toggle('covered', false);
		$('smithy-options').setAttribute('aria-disabled', 'false');
		if (!opened) return;
		this.openedId = this.optionId; // a reconnect resends the same hand and must not close it again
		this.sound.card?.('open');
		this.play('.arsenal-evolution', [{ filter: 'brightness(1.9)' }, { filter: 'none' }], 260);
	}

	// The first press after a silence always picks. An earlier one only prolongs the silence.
	covered() {
		if (!this.coverLeft) return false;
		if (this.coverLeft < COVER.quiet) this.cover(COVER.quiet);
		this.play('kbd', [0, -2, 2, 0].map(x => ({ transform: 'translateX(' + x + 'px)' })), 120);
		return true;
	}

	play(selector, frames, ms) {
		if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches !== false) return;
		for (const node of this.panel.querySelectorAll(selector)) node.animate(frames, ms);
	}

	pause() {
		if (this.pending?.t === 'smithy-open') this.pending = null;
		this.sync();
	}

	failed(messages) {
		if (!this.pending || !messages.includes(this.pending)) return;
		if (this.flashTimer) {
			clearTimeout(this.flashTimer);
			this.flashTimer = null;
			for (const card of $('smithy-options').children) delete card.dataset.chosen;
		}
		this.pending = null;
		this.sync();
		if (!this.panel.hidden) {
			$('smithy-hint').textContent = 'Не отправлено · повторите';
			$('smithy-live').textContent = 'Не отправлено. Повторите выбор.';
		}
	}
}
