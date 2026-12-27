import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { HEROES } from '../public/shared/content.js';
import { LINES } from '../public/shared/forge-vitals.js';
import { bagOf, getName } from '../public/shared/arsenal.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game, P } = await import('../public/js/game.js');
const { SmithyUI } = await import('../public/js/smithy.js');
const { resultsText } = await import('../public/js/results.js');
hooks.deregister();

// Only the DOM is a stand-in, as in arsenal-ui-test.js.
class Element {
	children = [];
	dataset = {};
	style = { setProperty() {} };
	classList = { toggle() {}, add() {} };
	set textContent(s) { this.children = [String(s)]; }
	get textContent() { return this.children.map(n => n.textContent ?? n).join(' '); }
	appendChild(node) { this.append(node); return node; }
	append(...nodes) {
		for (const n of nodes) {
			if (typeof n === 'object') n.parentNode = this;
			this.children.push(n);
		}
	}
	replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
	setAttribute(k, v) { this[k] = String(v); }
	addEventListener(k, fn) { this[k] = fn; }
	contains(n) { return n === this || this.children.some(c => c.contains?.(n)); }
	focus() { document.activeElement = this; }
}

const begin = heroes => ({ smithy: true, forgeItems: true, forgeLevels: true, players: heroes.map((hero, i) => ({ pid: i + 1, hero })) });
const hand = (picks, options, more = {}) => ({
	levels: true, picks, items: bagOf(picks), stage: picks.length, tm: 60, level: picks.length + 2, pending: 1, rerolls: 3, next: null, burstUntil: 0,
	aid: 0, aidSpent: 0, reward: 'level', choice: { id: 'a' + picks.length, options }, ...more,
});

function scene(t, heroes = ['stormcaller']) {
	const doc = globalThis.document, nodes = new Map();
	const get = id => { if (!nodes.has(id)) nodes.set(id, new Element()); return nodes.get(id); };
	globalThis.document = { getElementById: get, createElement: () => new Element(), createTextNode: String };
	t.after(() => { globalThis.document = doc; });
	const sent = [], sounds = [];
	const game = new Game({});
	game.me = 1;
	game.begin(begin(heroes));
	const row = [];
	row[P.st] = 0;
	game.myRow = () => row;
	const health = (hp, maxHp) => { row[P.hp] = hp; row[P.maxHp] = maxHp; };
	const hud = new SmithyUI({ game, net: { connected: true, send: m => sent.push(m) }, sound: { smithy: kind => sounds.push(kind) } });
	hud.start();
	return { hud, game, get, sent, sounds, health, cards: () => get('smithy-options').children };
}

test('#677 a survival card stands apart, shows real numbers and follows the health while it waits', t => {
	const { hud, health, cards } = scene(t);
	health(84, 90);
	hud.receive(hand(['spring', 'blast', 'teeth', 'edge'], ['spring', 'stop', 'heart']));
	const [weapon, , heart] = cards();
	assert.match(heart.className, /arsenal-vital/);
	assert.doesNotMatch(weapon.className, /arsenal-vital/);
	assert.match(heart.textContent, /Крепкое сердце.*Стойкость 2\/2.*90 → 101.*84\/90 → 95\/101.*Оружие сейчас не усилится/);
	heart.focus();
	health(60, 90);
	hud.sync();
	assert.equal(cards()[2], heart);
	assert.equal(document.activeElement, heart);
	assert.match(heart.textContent, /60\/90 → 71\/101/);
	assert.match(heart.title, /60\/90 → 71\/101/);

	health(38, 101);
	hud.receive(hand(['spring', 'blast', 'teeth', 'edge', 'heart'], ['blast', 'bandage', 'double'], { tm: 70 }));
	const bandage = cards()[1];
	assert.match(bandage.textContent, /Перевязка.*Вернёт 23 здоровья.*35%.*38 → 61 из 101/);
	health(78, 101);
	hud.sync();
	assert.match(bandage.textContent, /78 → 101 из 101/);
	health(79, 101);
	hud.sync();
	assert.match(bandage.textContent, /уйдут в запас/);
	assert.doesNotMatch(bandage.textContent, /79 →/);
});

test('#677 the second line names what it closes, alone it never mentions party cards', t => {
	const alone = scene(t);
	alone.health(70, 95);
	alone.hud.receive(hand(['cord', 'blast', 'teeth', 'heart'], ['mail', 'edge', 'spindle']));
	assert.match(alone.cards()[0].textContent, /Закроет «Живицу» до конца забега/);
	assert.doesNotMatch(alone.cards()[0].textContent, /Плечо|чашу/);
	const pair = scene(t, ['stormcaller', 'witch']);
	pair.health(70, 95);
	pair.hud.receive(hand(['cord', 'blast', 'teeth', 'heart'], ['edge', 'shoulder', 'spindle']));
	assert.match(pair.cards()[1].textContent, /2,5 с вместо 3.*55% здоровья вместо 50%.*Закроет «Живицу», «Кольчугу» и «Общую чашу»/);
	pair.hud.receive(hand(['cord', 'blast', 'teeth', 'heart', 'shoulder'], ['ice', 'edge', 'width'], { tm: 90 }));
	assert.match(pair.get('smithy-head').textContent, /Сердце 2\/2 · Плечо 2\/2/);
	// The ally left, the open card stays and says it is idle.
	const left = scene(t);
	left.hud.receive(hand(['cord', 'blast', 'teeth', 'edge'], ['cup', 'edge', 'width']));
	assert.match(left.cards()[0].textContent, /союзников нет/);
});

test('#677 the reserve is visible until it fires, a late packet cannot return it', t => {
	const { hud, health, get, sounds, game } = scene(t);
	health(90, 90);
	const items = ['cord', 'blast', 'teeth', 'bandage'];
	const idle = { choice: null, pending: 0 };
	hud.receive(hand(items, [], { ...idle, reward: 'pick', aid: 2 }));
	assert.match(get('smithy-gain').textContent, /Перевязка · В запасе ×2/);
	assert.match(get('smithy-head').textContent, /Перевязка в запасе ×2/);
	const stored = hand(items, [], { ...idle, reward: null, aid: 2, tm: 75 });
	const fired = hand(items, [], { ...idle, reward: 'aid', heal: 23, aid: 1, aidSpent: 1, tm: 75 });
	hud.receive(fired);
	assert.match(get('smithy-gain').textContent, /сработала · \+23/);
	assert.match(get('smithy-head').textContent, /Перевязка в запасе(?! ×)/);
	assert.equal(sounds.at(-1), 'aid');
	hud.receive(stored);
	assert.equal(game.smithy.aid, 1);
	hud.receive(hand(items, [], { ...idle, reward: 'aid', heal: 23, aidSpent: 2, tm: 78 }));
	assert.doesNotMatch(get('smithy-head').textContent, /в запасе/);
	const treated = ['cord', 'blast', 'teeth', 'edge', 'bandage'];
	hud.receive(hand(treated, [], { ...idle, reward: 'pick', heal: 23, aid: 1, aidSpent: 2, tm: 80 }));
	assert.match(get('smithy-gain').textContent, /Перевязка · \+23 здоровья · ещё одна в запасе/);
	assert.doesNotMatch(get('smithy-gain').textContent, /undefined/);
});

test('#677 the book opens the starting defence, sources of healing and every line at its full strength', t => {
	const { hud, get } = scene(t);
	for (const [hero, { hp }] of Object.entries(HEROES)) {
		hud.lobby(true, hero, true, true);
		const text = get('smithy-book').textContent;
		assert.match(text, new RegExp('Запас здоровья ' + hp + '\\. Броня снимает 2,5'), hero);
		assert.match(text, /Чаша росы возвращает 25/);
		for (const id of [...LINES, 'bandage']) assert.ok(text.includes(getName(id, hero)), hero + ' ' + id);
		assert.match(text, /оба ранга сразу/);
		assert.doesNotMatch(text, /undefined|NaN|Infinity/);
	}
	hud.lobby(true, 'stormcaller', true, true);
	assert.match(get('smithy-book').textContent, /ниже на 40%, в отряде на 46%/);
	hud.lobby(true, 'knight', true, true);
	assert.match(get('smithy-book').textContent, /Щит гасит один удар/);
	hud.lobby(true, 'knight', true, false);
	assert.doesNotMatch(get('smithy-book').textContent, /Стойкост/);
});

test('#680 справка допускает Стойкость в пятой тройке и отдельно описывает Перевязку', t => {
	const { hud, get } = scene(t);
	hud.lobby(true, 'stormcaller', true, true);
	const lines = get('smithy-book').children.map(node => node.textContent);
	const rule = lines.find(text => text.startsWith('В каждой пятой тройке'));
	assert.match(rule, /может появиться одна карта «Стойкости»/);
	assert.doesNotMatch(rule, /место «Доработки»/);
	assert.ok(lines.some(text => text.startsWith('«Перевязка» не занимает линию.')
		&& text.includes('с 4-й тройки, если здоровья меньше половины')));
});

test('#677 history and sharing name the survival cards', t => {
	scene(t);
	const items = ['cord', 'blast', 'heart', 'heart', 'cup', 'bandage'];
	const card = { id: 'test', mode: 'night', players: [{
		pid: 1, hero: 'herald', name: 'Искра', heroName: 'Звонарь', level: 7, weapons: [['Ореол', 700, 100]],
		smithy: { levels: true, items, stage: items.length },
	}] };
	assert.match(resultsText(card), /Крепкое сердце ×2.*Общая чаша.*Перевязка/);
});
