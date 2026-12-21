// #670. A pending item is only a recommendation. Under the older #662 rules
// the server has already equipped the checked option and allows a replacement.
import { HEROES, PASSIVES, WEAPONS } from '/shared/content.js';
import { ITEM_DEFS, ITEM_IDS, ITEM_STEPS, ITEM_WINDOW, itemHint, itemNeed } from '/shared/forge-items.js';
import { SMITHY_GEAR, SMITHY_NAMES, SMITHY_PROPERTIES, SMITHY_WINDOW } from '/shared/smithy.js';
import { smithyEffect } from '/shared/smithy-weapons.js';
import { atlasIcon, fmtTime } from './ui.js';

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
		this.skip.addEventListener('click', () => this.act(-1));
		this.read.addEventListener('click', () => this.act('read'));
		this.panel.addEventListener('keydown', e => {
			if (e.key === 'Enter' && e.repeat) e.preventDefault();
		});
	}

	lobby(smithy, hero, forgeItems = false) {
		const book = $('smithy-book');
		$('classic-book').hidden = $('duo-book-count').hidden = smithy;
		book.hidden = !smithy;
		$('camp-open-book').textContent = $('camp-book-title').textContent = smithy ? 'Кузня' : 'Книга связок';
		if (!smithy || !HEROES[hero] || (this.bookHero === hero && this.bookItems === forgeItems)) return;
		this.bookHero = hero;
		this.bookItems = forgeItems;
		book.replaceChildren(...(forgeItems ? itemBook(hero) : smithyBook(hero)));
	}

	start() {
		this.stop();
		if (this.game.smithy) {
			$('hud-smithy').hidden = false;
			$('hud-smithy').classList.toggle('forge-items', this.game.forgeItems);
			this.panel.classList.toggle('forge-items', this.game.forgeItems);
			this.skip.hidden = !this.game.forgeItems;
			this.hero = this.game.meta(this.game.me).hero;
		}
	}

	stop() {
		this.pending = this.optionId = null;
		this.updatePauseButton(false);
		this.shown = null;
		this.headKey = '';
		this.gainUntil = 0;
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
		if (!Number.isFinite(msg.tm) || msg.tm < prev.tm || msg.stage < prev.stage) return;
		// Item stages advance on settlement, legacy stages advance on offer.
		// The initial item hand and the previous idle status both have stage zero.
		if (!msg.items && msg.stage === prev.stage && !prev.choice && msg.choice) return;
		if (msg.items && msg.stage === prev.stage && prev.choice && !msg.choice) return;
		this.game.smithy = msg;
		if (this.pending?.id !== msg.choice?.id) this.pending = null;
		const headKey = msg.items
			? [msg.stage, ...msg.items, msg.level, msg.next, msg.nextLevel, !!msg.choice].join('/')
			: [msg.stage, ...msg.pair, msg.technique, msg.temper, msg.mastery, ...msg.gear, Math.ceil(msg.next)].join('/');
		if (headKey !== this.headKey) {
			this.headKey = headKey;
			const head = $('smithy-head');
			if (msg.items) head.replaceChildren(...itemHead(this.hero, msg));
			else {
				head.replaceChildren(weaponHead(this.hero, msg));
				if (msg.technique && !msg.mastery) head.append(el('div', 'smithy-technique', SMITHY_NAMES[msg.technique] + ' · ' + DETAILS[msg.technique]));
				head.append(nextStep(msg));
			}
		}
		if (msg.reward) this.reward(msg);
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
		if (msg.items && (kind === 'pick' || kind === 'auto')) {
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

	now() {
		return Math.max(this.game.latest()?.tm ?? 0, this.game.smithy.tm ?? 0);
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
		// A reconnect restores a running burst without replaying its reward.
		const burst = Math.max(0, Math.ceil((build.burstUntil || 0) - now));
		if (burst !== this.burst) {
			this.burst = burst;
			const meter = $('smithy-burst');
			meter.hidden = !burst;
			if (burst) meter.textContent = BONUSES.burst + ' · ' + burst + ' с' + (this.heal ? healing(build, this.heal) : '');
			else this.heal = 0;
		}
		if (!c || now >= c.until) {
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
		const slot = $(this.game.menuPause ? 'pause-smithy' : 'hud-smithy');
		if (this.panel.parentNode !== slot) slot.append(this.panel);
		this.panel.hidden = false;
		if (this.optionId !== c.id) {
			this.optionId = c.id;
			this.panel.dataset.stage = build.items ? 'items' : String(build.stage);
			$('smithy-phase').textContent = build.items ? 'Выбор ' + (build.stage + 1) + '/' + ITEM_STEPS.length : STEPS[build.stage];
			$('smithy-options').replaceChildren(...c.options.map((id, i) => this.option(build, id, i)));
			$('smithy-live').textContent = build.items
				? $('smithy-phase').textContent + '. Выберите предмет цифрой от 1 до 3 или пропустите клавишей T. Автоматически получите ' + ITEM_DEFS[c.options[c.index]].name + '.'
				: STEPS[build.stage] + '. Уже действует ' + SMITHY_NAMES[c.options[c.index]] + '. Заменить цифрой от 1 до ' + c.options.length + '.';
		}
		const open = this.game.smithyOpen, menu = this.game.menuPause;
		const solo = this.game.solo(), left = Math.ceil(c.until - now);
		if (!solo && this.pending?.t === 'smithy-open') this.pending = null;
		const state = [c.id, !!open, !!menu, solo, left, !!this.pending, this.net.connected].join('/');
		if (this.shown === state) return;
		this.shown = state;
		this.read.hidden = menu || !solo;
		this.read.textContent = build.items ? (open ? 'R В бой' : 'R Пауза') : (open ? 'R · Продолжить' : 'R · Пауза');
		this.read.title = open ? 'Продолжить бой (R)' : 'Поставить бой на паузу (R)';
		this.read.setAttribute('aria-expanded', String(open));
		this.panel.classList.toggle('reading', open || menu);
		this.panel.setAttribute('aria-busy', String(!!this.pending));
		$('smithy-timer').textContent = (open || menu ? 'Пауза · ' : '') + left + ' с';
		$('smithy-fill').style.transform = 'scaleX(' + Math.min(1, left / (build.items ? ITEM_WINDOW : SMITHY_WINDOW)) + ')';
		$('smithy-hint').textContent = !this.net.connected ? 'Нет связи' : this.pending ? 'Ждём ответ…' : build.items ? '' : '✓ Уже действует · Сменить 1–' + c.options.length;
	}

	option(build, id, i) {
		const c = build.choice, active = i === c.index;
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
		const c = this.game.smithy?.choice;
		if (!this.net.connected || !c || id !== c.id || this.pending || this.panel.hidden || this.now() >= c.until) return false;
		if (action === 'read') {
			if (!this.game.solo() || this.game.menuPause) return false;
			this.pending = { t: 'smithy-open', id, v: !this.game.smithyOpen };
		} else {
			if (!Number.isInteger(action) || action < (this.game.forgeItems ? -1 : 0) || action >= c.options.length) return false;
			this.pending = { t: 'smithy', id, i: action };
		}
		this.net.send(this.pending);
		this.sync();
		return true;
	}

	pause() {
		if (this.pending?.t === 'smithy-open') this.pending = null;
		this.sync();
	}

	failed(messages) {
		if (!this.pending || !messages.includes(this.pending)) return;
		this.pending = null;
		this.sync();
		if (!this.panel.hidden) {
			$('smithy-hint').textContent = 'Не отправлено · повторите';
			$('smithy-live').textContent = 'Не отправлено. Повторите выбор.';
		}
	}
}
