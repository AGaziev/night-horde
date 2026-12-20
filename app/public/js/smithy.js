// #662. The server has already applied each change. The corner offers a short
// opportunity to replace it and never starts a second draft or pauses a party.
import { HEROES, PASSIVES, WEAPONS } from '/shared/content.js';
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
		this.read.addEventListener('click', () => this.act('read'));
		this.panel.addEventListener('keydown', e => {
			if (e.key === 'Enter' && e.repeat) e.preventDefault();
		});
	}

	lobby(smithy, hero) {
		const book = $('smithy-book');
		$('classic-book').hidden = $('duo-book-count').hidden = smithy;
		book.hidden = !smithy;
		$('camp-open-book').textContent = $('camp-book-title').textContent = smithy ? 'Кузня' : 'Книга связок';
		if (!smithy || !HEROES[hero] || this.bookHero === hero) return;
		this.bookHero = hero;
		book.replaceChildren(...smithyBook(hero));
	}

	start() {
		this.stop();
		if (this.game.smithy) {
			$('hud-smithy').hidden = false;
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
		if (!prev || !Number.isFinite(msg.tm) || msg.tm < prev.tm || msg.stage < prev.stage) return;
		// In the same run a settled step never opens again, even if a stale
		// notification arrives with the very same game time as the pick.
		if (msg.stage === prev.stage && !prev.choice && msg.choice) return;
		this.game.smithy = msg;
		if (this.pending?.id !== msg.choice?.id) this.pending = null;
		const headKey = [msg.stage, ...msg.pair, msg.technique, msg.temper, msg.mastery, ...msg.gear, Math.ceil(msg.next)].join('/');
		if (headKey !== this.headKey) {
			this.headKey = headKey;
			const head = $('smithy-head');
			head.replaceChildren(weaponHead(this.hero, msg));
			if (msg.technique && !msg.mastery) head.append(el('div', 'smithy-technique', SMITHY_NAMES[msg.technique] + ' · ' + DETAILS[msg.technique]));
			head.append(nextStep(msg));
		}
		if (msg.reward) this.reward(msg);
		this.sync();
	}

	reward(msg) {
		const kind = msg.reward;
		let text = BONUSES[kind];
		if (kind === 'level' || kind === 'burst') text = 'Ур. ' + msg.level + ' · ' + text;
		if (msg.heal) text += ' · Кольчуга +' + msg.heal + ' ОЗ';
		if (kind === 'gear') {
			const item = SMITHY_GEAR[msg.gear.at(-1)];
			text = item.role + ' · ' + item.name + ' — ' + item.desc.split('. ')[0];
		}
		if (kind === 'forge' || kind === 'pick') {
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
			if (burst) meter.textContent = BONUSES.burst + ' · ' + burst + ' с' + (this.heal ? ' · Кольчуга +' + this.heal + ' ОЗ' : '');
			else this.heal = 0;
		}
		if (!c || now >= c.until) {
			if (!this.panel.hidden) {
				if (build.reward !== 'pick') {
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
			this.panel.dataset.stage = String(build.stage);
			$('smithy-phase').textContent = STEPS[build.stage];
			$('smithy-options').replaceChildren(...c.options.map((id, i) => this.option(build, id, i)));
			$('smithy-live').textContent = STEPS[build.stage] + '. Уже действует ' + SMITHY_NAMES[c.options[c.index]]
				+ '. Заменить цифрой от 1 до ' + c.options.length + '.';
		}
		const open = this.game.smithyOpen, menu = this.game.menuPause;
		const solo = this.game.solo(), left = Math.ceil(c.until - now);
		if (!solo && this.pending?.t === 'smithy-open') this.pending = null;
		const state = [c.id, !!open, !!menu, solo, left, !!this.pending, this.net.connected].join('/');
		if (this.shown === state) return;
		this.shown = state;
		this.read.hidden = menu || !solo;
		this.read.textContent = open ? 'R · Продолжить' : 'R · Пауза';
		this.read.setAttribute('aria-expanded', String(open));
		this.panel.classList.toggle('reading', open || menu);
		this.panel.setAttribute('aria-busy', String(!!this.pending));
		$('smithy-timer').textContent = (open || menu ? 'Пауза · ' : '') + left + ' с';
		$('smithy-fill').style.transform = 'scaleX(' + Math.min(1, left / SMITHY_WINDOW) + ')';
		$('smithy-hint').textContent = !this.net.connected ? 'Нет связи' : this.pending ? 'Ждём ответ…' : '✓ Уже действует · Сменить 1–' + c.options.length;
	}

	option(build, id, i) {
		const c = build.choice, active = i === c.index;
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
			if (!Number.isInteger(action) || action < 0 || action >= c.options.length) return false;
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
