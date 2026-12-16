import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { Room } from './game.js';

// Issue #14: actual Room offers -> production UI.showOffer; card text must match what the pick really does.
const contentUrl = JSON.stringify(new URL('../public/shared/content.js', import.meta.url).href);
const gameSource = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const gameUrl = 'data:text/javascript;base64,' + Buffer.from(gameSource).toString('base64');
const uiSource = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href)
	.replace("import { drawHeroPreview } from './render.js';", '')
	.replace("import { sprites } from './sprites.js';", '')
	.replace("import { renderResults } from './results.js';", '')
	.replace("'./game.js'", JSON.stringify(gameUrl));

class Node {
	constructor(tag = 'div') {
		this.tagName = tag.toUpperCase(); this.children = []; this.parent = null; this.style = {}; this.hidden = true;
		this.classes = new Set();
		const self = this;
		this.classList = {
			add: (c) => self.classes.add(c), remove: (c) => self.classes.delete(c),
			toggle: (c, on) => ((on ?? !self.classes.has(c)) ? self.classes.add(c) : self.classes.delete(c)),
			contains: (c) => self.classes.has(c),
		};
	}
	set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
	get className() { return [...this.classes].join(' '); }
	set textContent(v) { for (const c of this.children) c.parent = null; this.text = v; this.children = []; }
	get textContent() { return this.text ?? ''; }
	appendChild(child) { child.parent = this; this.children.push(child); return child; }
	append(...nodes) { for (const n of nodes) this.appendChild(n); }
	addEventListener() {}
	setAttribute() {}
	contains(n) { for (; n; n = n.parent) if (n === this) return true; return false; }
	descendants() { return this.children.flatMap((c) => [c, ...c.descendants()]); }
	querySelectorAll(sel) {
		const tags = sel.split(',').map((s) => s.trim()).filter((s) => /^[a-z]+$/.test(s)).map((s) => s.toUpperCase());
		const classes = sel.split(/[\s,]+/).filter((s) => s.startsWith('.')).map((s) => s.slice(1));
		return this.descendants().filter((n) => tags.includes(n.tagName) || classes.some((c) => n.classes.has(c)));
	}
	focus() { globalThis.document.activeElement = this; }
}

function fixed(value, action) { const old = Math.random; Math.random = () => value; try { return action(); } finally { Math.random = old; } }

async function harness() {
	const nodes = new Map(), node = (id) => { if (!nodes.has(id)) nodes.set(id, new Node()); return nodes.get(id); };
	const saved = { document: globalThis.document, now: performance.now, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, Option: globalThis.Option };
	let clock = 0, timers = [];
	globalThis.document = { getElementById: node, createElement: (tag) => new Node(tag), querySelectorAll: () => [], activeElement: null };
	performance.now = () => clock;
	// The Altar swap list uses `new Option(text, value)`, which Node lacks.
	globalThis.Option = class extends Node { constructor(text = '', value = '') { super('option'); this.text = text; this.value = value; } };
	globalThis.setTimeout = (fn, ms) => { const t = { fn, at: clock + ms }; timers.push(t); return t; };
	globalThis.clearTimeout = (t) => { timers = timers.filter((x) => x !== t); };
	const { UI } = await import('data:text/javascript;base64,' + Buffer.from(uiSource).toString('base64'));
	const { Game } = await import(gameUrl);
	const ui = Object.create(UI.prototype); ui.levelup = node('levelup'); ui.offerKey = ''; ui.revealTimers = [];
	const reveals = []; ui.onReveal = (i) => reveals.push(i);
	const advance = (ms) => {
		clock += ms;
		for (const t of timers.filter((x) => x.at <= clock).sort((a, b) => a.at - b.at)) { timers = timers.filter((x) => x !== t); t.fn(); }
	};
	const restore = () => {
		globalThis.document = saved.document; performance.now = saved.now;
		globalThis.setTimeout = saved.setTimeout; globalThis.clearTimeout = saved.clearTimeout; globalThis.Option = saved.Option;
	};
	return { ui, Game, box: node('levelup-cards'), advance, reveals, restore };
}


const text = (n) => [n.text ?? '', ...n.children.map(text)].join(' ');
const linesOf = (card, cls) => card.querySelectorAll('.' + cls).map((n) => n.text);

// A hero with exactly two weapons ready for a duo or a forge offer, in the given slot order.
function hero(order) {
	const sent = [], r = new Room('CARD-CLARITY', (pid, msg) => sent.push({ pid, msg: structuredClone(msg) }));
	r.addPlayer(1, 'One', 'knight'); r.start(); r.spawn = () => {};
	const h = r.heroes.get(1);
	h.weapons = new Map(order.map((id) => [id, { lvl: 3, t: 0 }])); h.passives.clear();
	h.forgeUsed = false; h.forgeDefer = 0;
	r.recalcMods(h); r.updateCombos(h);
	h.offer = fixed(0.5, () => r.makeChoices(h)); r.sendOffer(h);
	const lvl = sent.findLast((x) => x.msg.t === 'lvl').msg;
	const pick = (i) => r.handle(1, { t: 'pick', i, offerEpoch: h.offerEpoch });
	return { r, h, lvl, pick };
}

for (const order of [['bolt', 'bomb', 'whip'], ['bomb', 'whip', 'bolt']]) test(`duo card names the carrier slot, the freed slot and the weapon count (${order})`, async () => {
	const { ui, box, restore } = await harness();
	try {
		const { h, lvl, pick } = hero(order);
		const i = lvl.choices.findIndex((c) => c.kind === 'duo');
		assert.ok(i >= 0, 'a ready duo is offered');
		ui.showOffer(lvl);
		const card = box.children[i].children[0];
		const carrier = order.indexOf('bolt') < order.indexOf('bomb') ? 'Искра' : 'Петарда';
		const freed = carrier === 'Искра' ? 'Петарда' : 'Искра';
		assert.deepEqual(linesOf(card, 'card-slot'), [`Займёт слот «${carrier}», слот «${freed}» освободится: 3/6 → 2/6`]);
		assert.ok(linesOf(card, 'card-hint').includes('Одна атака вместо двух'));
		assert.ok(!text(card).includes('освобождает слот оружия'), 'the vague slot line is gone');
		assert.ok(linesOf(card, 'card-warn').includes('⚠ эти оружия не смогут эволюционировать'));

		const before = [...h.weapons.keys()];
		pick(i);
		const after = [...h.weapons.keys()];
		const carrierId = carrier === 'Искра' ? 'bolt' : 'bomb';
		assert.equal(after.length, 2, 'one weapon slot is freed');
		assert.equal(after.indexOf('rockets'), before.indexOf(carrierId), 'the duo takes the named carrier slot');
		assert.ok(!h.weapons.has('bolt') && !h.weapons.has('bomb') && h.weapons.has('whip'), 'both parts leave, the third weapon stays');
	} finally { restore(); }
});

test('forge cards name the carrier, the property received from the donor and the freed slot', async () => {
	const { ui, box, restore } = await harness();
	try {
		const { h, lvl, pick } = hero(['frost', 'sickle']);
		ui.showOffer(lvl);
		const cards = lvl.choices.map((c, i) => [c, box.children[i].children[0]]).filter(([c]) => c.kind === 'imprint');
		assert.equal(cards.length, 2);
		const expect = { sickle: ['Серп', 'Иней', 'Морозный след'], frost: ['Иней', 'Серп', 'Ледяные серпы'] };
		for (const [c, card] of cards) {
			const [carrier, donor, prop] = expect[c.id];
			assert.deepEqual(linesOf(card, 'card-name'), [prop], 'the card title is the property');
			assert.deepEqual(linesOf(card, 'card-level'), [`«${carrier}» получает свойство от «${donor}»`]);
			assert.ok(linesOf(card, 'card-hint').includes(`Не связка: атакует только «${carrier}»`));
			assert.deepEqual(linesOf(card, 'card-slot'), [`Слот «${donor}» освободится: 2/6 → 1/6`]);
			assert.ok(!text(card).includes('принимает свойство'), 'the donor is no longer called the property');
		}
		const i = lvl.choices.findIndex((c) => c.kind === 'imprint' && c.id === 'sickle');
		pick(i);
		assert.deepEqual([...h.weapons.keys()], ['sickle'], 'the donor slot is freed, the carrier stays');
		assert.equal(h.weapons.get('sickle').lvl, 3, 'the carrier keeps its level');
		assert.equal(h.weapons.get('sickle').imprint, 'frost', 'the carrier receives the donor property');
	} finally { restore(); }
});

// #234: the evolution is explained where it is chosen: the teaser names what the weapon becomes, and the evolution card
// says the artifact stays and keeps working — which the pick really does (only the weapon is replaced).
test('#234: the evolution teaser names the result; the evolution card says the artifact stays, and it does', async () => {
	const { ui, box, restore } = await harness();
	try {
		const sent = [], r = new Room('EVO-LINE', (pid, msg) => sent.push({ pid, msg: structuredClone(msg) }));
		r.addPlayer(1, 'One', 'knight'); r.start(); r.spawn = () => {};
		const h = r.heroes.get(1);
		h.weapons = new Map([['whip', { lvl: 2, t: 0 }], ['bolt', { lvl: 5, t: 0 }]]); h.passives = new Map([['echo', 3]]);
		r.recalcMods(h); r.updateCombos(h);
		const mods = structuredClone(h.mods), pval = structuredClone(h.pval);
		h.offer = fixed(0.5, () => r.makeChoices(h)); r.sendOffer(h);
		const lvl = sent.findLast((x) => x.msg.t === 'lvl').msg;
		const i = lvl.choices.findIndex((c) => c.kind === 'evo' && c.id === 'swarm');
		assert.equal(i, 0, 'the evolution is offered first');
		ui.showOffer(lvl);
		const card = box.children[i].children[0];
		assert.match(text(card), /Рой светляков\s+вместо Искры\s+Искры дробятся при попадании\s+Эхо и бонусы остаются/);
		assert.ok(linesOf(card, 'card-warn').includes('⚠ оружие не сможет войти в связку'), 'the old warning stays');
		r.handle(1, { t: 'pick', i, offerEpoch: h.offerEpoch });
		assert.deepEqual([...h.weapons.keys()], ['whip', 'swarm'], 'the evolution takes the weapon slot');
		assert.equal(h.passives.get('echo'), 3, 'the artifact keeps its slot and level');
		assert.deepEqual(h.pval, pval, 'its values are unchanged');
		assert.deepEqual(h.mods, mods, 'the modifiers the attacks read are unchanged');

		// The teasers on a weapon at 4 and on the artifact at 1.
		const c = { kind: 'weapon', id: 'bolt', level: 5, from: 4, name: 'Искра' };
		ui.showOffer({ ...lvl, choices: [c, { kind: 'passive', id: 'echo', level: 1, from: 0, name: 'Эхо' }], key: 'teaser' });
		assert.ok(linesOf(box.children[0].children[0], 'card-hint').includes('⚡ на 5 ур. с «Эхо» → «Рой светляков»'));
		assert.ok(linesOf(box.children[1].children[0], 'card-hint').includes('⚡ «Искра» 5 ур. → «Рой светляков»'));
	} finally { restore(); }
});

// #234: the initial warning names both risks. The HUD explains the multiplier for the whole event.
test('#234: the Red fog warns about speed and damage, short enough for one line', async () => {
	const { EVENTS } = await import(new URL('../public/shared/content.js', import.meta.url));
	const fog = EVENTS.find((e) => e.id === 'fog');
	assert.equal(fog.hint, 'В круге враги быстрее и бьют сильнее');
	assert.ok(fog.hint.length <= 40);
	assert.ok(fog.speedMul > 1 && fog.dmgMul > 1);
	assert.equal(fog.xpMul, 2, 'the HUD shows the real multiplier');
});
