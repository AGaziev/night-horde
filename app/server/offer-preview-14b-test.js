// #14b. Use the same card data and pick path as the browser. Chrome covers layout and actual focus.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { Room } from './game.js';
import { DUOS, RELICS } from '../public/shared/content.js';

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
	setAttribute() {}
}

function panel(t) {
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
	const lines = i => node('levelup-cards').children[i].children[0].children
		.filter(n => n.className.includes('card-summary')).map(n => n.textContent).join(' ');
	return { ui, lines };
}

function offer(ids, items = [], duoId) {
	let msg;
	const room = new Room('PREVIEW', (_, m) => { if (m.t === 'lvl') msg = structuredClone(m); });
	room.addPlayer(1, 'One', 'knight');
	room.start();
	const h = room.heroes.get(1);
	h.weapons = new Map(ids.map(id => [id, { lvl: 3, t: 0 }]));
	for (const item of items) room.takeRelic(h, item);
	room.recalcMods(h);
	room.updateCombos(h);
	h.offer = duoId ? [] : room.forgeCards(h);
	if (!h.offer.length) h.offer = [room.duoCard(h, h.combos.find(c => c.ready && (!duoId || c.id === duoId)))];
	room.sendOffer(h);
	return { msg, h, pick: i => room.handle(1, { t: 'pick', i, offerEpoch: msg.offerEpoch }) };
}

for (const [ids, items, result, effect] of [
	[['bolt', 'bomb', 'whip'], [], 'rockets', /Атаки 2→1.*Взрыв.*поджог.*огонь догорит/],
	[['bomb', 'whip', 'bolt'], [], 'rockets', /Петарда \+ Искра/],
	[['knives', 'prism'], ['tuning'], 'spectral', /Камертон в поясе.*Лучи метят/],
	[['knives'], ['tuning', 'anchor'], 'gravitybell', /Оба в поясе.*Воронка бьёт/],
	[['frost', 'sickle', 'whip'], [], 'frost', /Иней III бьёт без Серпа.*три серпа/],
	[['frost', 'sickle', 'whip'], [], 'sickle', /Серп III бьёт без Инея.*возврате.*волна.*дойдёт/i],
]) test(`#14b: ${ids} → ${result}`, t => {
	const { ui, lines } = panel(t);
	const { msg, h, pick } = offer(ids, items);
	ui.showOffer(msg);
	const index = msg.choices.findIndex(c => c.id === result);
	assert.match(lines(index), effect);
	pick(index);
	assert.ok(h.weapons.has(result));
	assert.deepEqual([...h.relics], items);
	assert.ok(lines(index).includes(`Оружие ${ids.length}→${h.weapons.size}`));
});

test('#14b: every recipe predicts the actual weapon count and keeps its catalysts', t => {
	const { ui, lines } = panel(t);
	for (const [id, { parts }] of Object.entries(DUOS)) {
		const items = parts.filter(p => RELICS[p]);
		const ids = parts.filter(p => !RELICS[p]);
		if (!ids.length) ids.push('knives');
		const { msg, h, pick } = offer(ids, items, id);
		assert.equal(msg.choices[0].id, id);
		ui.showOffer(msg);
		pick(0);
		assert.ok(h.weapons.has(id), id);
		assert.deepEqual([...h.relics], items);
		assert.ok(lines(0).includes(`Оружие ${ids.length}→${h.weapons.size}`), id);
	}
});

test('#14b: no invented count for incomplete data', t => {
	const { ui, lines } = panel(t);
	const { msg } = offer(['bolt', 'bomb']);
	for (const slots of [undefined, [], [2], [1, 6]]) {
		ui.showOffer({ ...msg, slots });
		assert.doesNotMatch(lines(0), /Оружие|NaN/);
	}
	delete msg.choices[0].parts;
	ui.showOffer(msg);
	assert.doesNotMatch(lines(0), /Оружие|NaN/);
});

test('#14b: reset on a new draw, keep position on refresh even with a new epoch', t => {
	const { ui } = panel(t);
	const { msg } = offer(['frost', 'sickle']);
	ui.showOffer(msg);
	ui.levelup.scrollTop = 165;
	msg.offerEpoch++;
	assert.equal(ui.showOffer(msg), false);
	assert.equal(ui.levelup.scrollTop, 165);
	msg.choices[0].level++;
	msg.offerEpoch++;
	assert.equal(ui.showOffer(msg), false);
	assert.equal(ui.levelup.scrollTop, 165);
	assert.equal(ui.showOffer({ ...msg, rerolled: true }), true);
	assert.equal(ui.levelup.scrollTop, 0);
	ui.levelup.scrollTop = 90;
	ui.hideOffer();
	ui.showOffer(msg);
	assert.equal(ui.levelup.scrollTop, 0);
});
