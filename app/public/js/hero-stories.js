import { LIVING_STATS } from '/shared/living-stats.js';
import { arsenal } from '/shared/living.js';
import { HEROES, HERO_PERKS, HERO_VERBS, HERO_STORIES, WEAPONS } from '/shared/content.js';
import { styles } from '/shared/arsenal.js';
import { SMITHY_SMITH_DESC } from '/shared/smithy.js';
import { inlineIcon } from './ui.js';

const SMITHY_ATTACKS = {
	knight: 'Удар по плотной группе рядом. Если клинок заденет хотя бы троих, герой восстановит 1 здоровья, но не чаще раза в 2 секунды.',
	smith: 'Молоты кружат вокруг Кузнеца.',
	stormcaller: 'Молния бьёт по сильному врагу и переходит на соседних.',
	alchemist: 'Бросает зелье в гущу врагов и оставляет лужу яда.',
};
const SMITHY_PERKS = {
	smith: SMITHY_SMITH_DESC,
	ranger: 'Бег заполняет шкалу гона. На полном гоне ножи перезаряжаются на 10% быстрее, раз в секунду веер бьёт по преследователям, а рывок оставляет капкан.',
	alchemist: 'Лужи живут на 80% дольше и замедляют врагов на 35%. Удары союзников могут поджечь лужу, усилить замедление или пустить разряд. Рывок разливает зелье вдоль пути.',
};

// Issue #43: lobby lore window opened by the «История героя» button next to each hero card.
// The story is atmosphere only; the «В игре» block is built from the same data the game uses.
export function heroFacts(id, smithy = false, living = false, forgeItems = false, forgeLevels = false,
	weaponLine = (symbol, text) => living ? text : `${symbol} ${text}`) {
	const h = HEROES[id];
	if (!h) return [];
	const w = WEAPONS[h.weapon];
	if (living) {
		const { hp, speed } = LIVING_STATS[id];
		const [name, desc] = arsenal[id];
		return [`❤ ${hp} · ➜ ${speed}`, weaponLine(w.icon, `${name}. ${desc}`)];
	}
	const facts = [`❤ ${h.hp} · ➜ ${h.speed}`];
	const style = smithy && forgeLevels ? styles[id] : null;
	if (w) facts.push(weaponLine(w.icon, `${style?.name ?? w.name}. ${style?.attack || smithy && SMITHY_ATTACKS[id] || w.desc}`));
	const perk = HERO_PERKS[id];
	if (perk) facts.push(`★ ${perk.name}. ${style?.perk || smithy && SMITHY_PERKS[id] || perk.desc}`);
	// #232: own weapons charge the verb, their cards weigh ×2.
	const kin = (HERO_VERBS[id]?.family ?? []).map((wid) => WEAPONS[wid]?.name).filter(Boolean);
	if (smithy && forgeLevels) facts.push('Одно оружие на весь забег. На каждом уровне выберите одно из трёх улучшений. Если заняты в бою, выбор подождёт.');
	else if (smithy && forgeItems) facts.push('Одно оружие на весь забег. Восемь раз выберите один из трёх предметов или пропустите выбор ради прибавки к урону.');
	else if (smithy) facts.push('Кузня сама улучшает оружие весь забег. Менять улучшения цифрами можно по желанию.');
	else if (kin.length) facts.push(`Родное оружие: ${kin.join(', ')}`);
	if (h.traitDesc) facts.push(`★ ${h.traitDesc}`);
	return facts;
}

export function setupHeroStories(doc = document, usesSmithy = () => false, usesItems = () => false, usesLevels = () => false) {
	const $ = (id) => doc.getElementById(id);
	const dialog = $('hero-story');
	const title = $('hero-story-title');
	const text = $('hero-story-text');
	const facts = $('hero-story-facts');

	function open(id) {
		const h = HEROES[id];
		const story = HERO_STORIES[id];
		if (!h || !story) return false;
		title.textContent = h.name;
		const living = doc.body?.classList?.contains?.('live-mode');
		const ending = !living && usesSmithy() && usesLevels() && styles[id]?.story;
		text.replaceChildren(...story.map((line, i) => {
			const p = doc.createElement('p');
			p.textContent = ending && i === story.length - 1 ? ending : line;
			return p;
		}));
		const weaponLine = (symbol, description) => {
			const line = doc.createElement('span');
			line.append(inlineIcon('weapon', h.weapon, symbol), ' ' + description);
			return line;
		};
		facts.replaceChildren(...heroFacts(id, usesSmithy(), living, usesItems(), usesLevels(), weaponLine).map((line) => {
			const li = doc.createElement('li');
			li.append(line);
			return li;
		}));
		if (!dialog.open) dialog.showModal();
		return true;
	}

	function close() {
		if (dialog.open) dialog.close();
	}

	$('lobby-heroes').addEventListener('click', (event) => {
		const button = event.target?.closest?.('[data-hero-story]');
		if (button) open(button.dataset.heroStory);
	});
	return { open, close };
}
