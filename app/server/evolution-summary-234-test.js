// #234. Exercise actual offer data, card order and slot changes. Geometry is checked in Chrome.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { Room } from './game.js';
import { EVOS, OVERCLOCKS, RELICS } from '../public/shared/content.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { UI } = await import('../public/js/ui.js');
hooks.deregister();

class Element {
	children = [];
	style = {};
	classList = { toggle() {} };
	set textContent(value) { this.text = value; this.children = []; }
	get textContent() { return this.text ?? ''; }
	appendChild(child) { this.children.push(child); return child; }
	addEventListener() {}
	setAttribute(k, v) { this[k] = v; }
}

function show(t, choice) {
	const nodes = new Map();
	const node = id => {
		if (!nodes.has(id)) nodes.set(id, new Element());
		return nodes.get(id);
	};
	const previous = globalThis.document;
	globalThis.document = { getElementById: node, createElement: () => new Element(), querySelectorAll: () => [] };
	t.after(() => { globalThis.document = previous; });
	const ui = Object.create(UI.prototype);
	ui.levelup = node('levelup');
	ui.levelup.hidden = true;
	ui.showOffer({ choices: [choice], slots: [1, 6, 1, 6] });
	return node('levelup-cards').children[0].children[0];
}

for (const [id, e] of Object.entries(EVOS)) test('evolution offer: ' + id, t => {
	const r = new Room('EVOS', () => {});
	r.addPlayer(1, 'One', 'knight');
	r.start();
	const h = r.heroes.get(1), item = !!RELICS[e.from];
	const level = item ? 5 : 3;
	h.passives = new Map([[e.requires, level]]);
	if (item) r.takeRelic(h, e.from);
	else h.weapons = new Map([[e.from, { lvl: 5, oc: 1, t: 0 }]]);
	r.recalcMods(h);
	const before = [...h.weapons.keys()];
	assert.equal(r.readyEvo(h), id);
	const choice = r.evoCard(h, id), card = show(t, choice);
	const lines = card.children.map(n => n.textContent.replaceAll('\u00ad', ''));
	if (item) {
		assert.ok(lines.includes(RELICS[id].desc));
		assert.ok(lines.includes('«' + choice.reqName + '» остаётся, бонусы работают'));
		assert.match(lines.join(' '), /на том же месте пояса и не откроет новых связок/);
		assert.doesNotMatch(lines.join(' '), /вместо|оружие не сможет/);
	} else {
		assert.deepEqual(lines.slice(0, 3), ['1', 'Эволюция', e.name]);
		assert.match(lines[3], /^вместо .+/);
		assert.ok(lines[4]);
		assert.equal(lines[5], choice.reqName + ' и бонусы остаются');
		assert.match(card.children[6].className, /card-icon/);
		assert.ok(card['aria-label'].includes(choice.reqName + ' и бонусы остаются'));
		assert.match(card['aria-label'], /оружие не сможет войти в связку/);
		assert.ok(lines.includes('⚠ оружие не сможет войти в связку'));
		if (OVERCLOCKS[e.from]?.length) assert.ok(lines.includes('⚠ разгон «' + OVERCLOCKS[e.from][0].name + '» пропадёт'));
		if (id === 'swarm') {
			assert.match(lines[7], /распадается на две/);
			assert.doesNotMatch(lines.join(' '), /6 искр/);
		}
		if (id === 'blizzard') {
			assert.deepEqual(lines.slice(3, 5), ['вместо Инея', 'Метель морозит врагов рядом']);
			assert.match(lines[7], /периодически замораживает/);
		}
		if (id === 'pitfall') {
			assert.deepEqual([e.hud, lines[7]], [
				'капкан держит толпу',
				'Капкан взрывается и держит толпу на месте. Боссы получают только урон.',
			]);
		}
	}
	assert.ok(r.evolve(h, choice));
	assert.equal(h.passives.get(e.requires), level);
	assert.deepEqual([...h.weapons.keys()], item ? before : [id]);
	if (item) assert.deepEqual([...h.relics], [id]);
});

test('unrecognised evolution keeps its own recipe and effect', t => {
	const card = show(t, { kind: 'evo', id: 'future', from: 'bolt', fromName: 'Искра', reqName: 'Эхо', name: 'Звёзды', desc: 'Зажигает звёзды' });
	const lines = card.children.map(n => n.textContent);
	assert.ok(lines.includes('Эволюция: Искра + Эхо'));
	assert.ok(lines.includes('Зажигает звёзды'));
	assert.ok(lines.includes('«Эхо» остаётся, бонусы работают'));
});
