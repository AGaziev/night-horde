import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { Room } from './game.js';

// Issue #247: the artifacts with a pixel icon (Подкова, Клевер) show it everywhere a card draws the artifact: the Altar
// swap card, the back of the «Кузня удачи» card and the evolution card that needs it, like the pick card and the HUD
// slot; the symbol stays as fallback text. Actual Room messages -> production UI.
// #121: the pictures now come from the weapon and artifact atlas (shared/icon-atlas.js): a box with the atlas cell as its
// background, the symbol inside as text (CSS shows it until the atlas loads, so a failed PNG leaves the symbol).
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
	appendChild(child) { if (typeof child === 'string') { this.text = (this.text ?? '') + child; return child; } child.parent = this; this.children.push(child); return child; }
	replaceWith(x) { const p = this.parent; p.children.splice(p.children.indexOf(this), 1); this.parent = null; if (typeof x === 'string') p.text = (p.text ?? '') + x; else p.appendChild(x); }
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

const imgs = (n) => n.descendants().filter((d) => d.tagName === 'IMG');
const pics = (n) => n.descendants().filter((d) => d.classes.has('px-atlas'));
const { ICON_ORDER, iconCellStyle } = await import('../public/shared/icon-atlas.js');
const atlasStyle = (key) => iconCellStyle(ICON_ORDER.indexOf(key));
function assertAtlas(pic, key, name, symbol, tag) {
	assert.ok(pic, `${tag}: an atlas picture`);
	assert.deepEqual({ ...pic.style }, atlasStyle(key), `${tag}: the cell of ${key}`);
	assert.equal(pic.role, 'img');
	assert.equal(pic.ariaLabel, name, `${tag}: the accessible name`);
	assert.equal(pic.text, symbol, `${tag}: the symbol stays inside for a failed atlas`);
}
const room = () => {
	const sent = [], r = new Room('ICONS-247', (pid, msg) => sent.push({ pid, msg: structuredClone(msg) }));
	r.addPlayer(1, 'One', 'knight'); r.start(); r.spawn = () => {};
	return { r, h: r.heroes.get(1), sent };
};

test('the Altar swap cards show the pixel icons of Подкова and Клевер, their names and fallback symbols', async () => {
	const { ui, box, restore } = await harness();
	try {
		const { r, h, sent } = room();
		const { PASSIVES } = await import('../public/shared/content.js');
		const own = Object.keys(PASSIVES).filter((id) => !['luck', 'clover'].includes(id) && !PASSIVES[id].coop).slice(0, 6);
		h.passives = new Map(own.map((id) => [id, 2]));
		for (const id of Object.keys(PASSIVES)) if (!['luck', 'clover'].includes(id)) h.banned.add('passive:' + id);
		r.offerAltarSwap(h);
		const lvl = sent.findLast((x) => x.msg.t === 'lvl').msg;
		assert.deepEqual(lvl.choices.map((c) => c.kind + ':' + c.id).sort(), ['swap:clover', 'swap:luck']);
		ui.showOffer(lvl);
		for (const [i, c] of lvl.choices.entries()) {
			const icon = box.children[i].children[0].querySelectorAll('.card-icon')[0];
			assertAtlas(pics(icon)[0], 'passive:' + c.id, PASSIVES[c.id].name, PASSIVES[c.id].icon, `${c.id} on the Altar card`);
			assert.equal(imgs(icon).length, 0, 'no per-file picture beside it');
			assert.equal(icon.text ?? '', '', 'no bare symbol beside the picture');
		}
	} finally { restore(); }
});

test('the back of the «Кузня удачи» card shows the reforged Подкова and a reforged weapon as their pictures', async () => {
	const { ui, box, restore } = await harness();
	try {
		const { r, h, sent } = room();
		h.weapons = new Map([['whip', { lvl: 8, t: 0 }]]); h.passives = new Map([['luck', 2]]); r.recalcMods(h);
		h.offer = [{ id: 'forge', kind: 'forge', name: 'Кузня удачи', icon: '⚒', desc: '', level: 1 }]; r.sendOffer(h);
		ui.showOffer(sent.findLast((x) => x.msg.t === 'lvl').msg);
		assert.ok(ui.holdForge(0), 'the forge card is held');
		const result = r.legendaryReforge(h, 'forge');
		assert.equal(h.lastReforge.result?.id, 'luck', 'Подкова is the only item to reforge');
		assert.equal(ui.showForgeResult(h.lastReforge), 'shown');
		const card = box.children[0].children[0], icon = card.querySelectorAll('.card-icon')[0];
		assertAtlas(pics(icon)[0], 'passive:luck', 'Подкова', 'Ω', 'the back of the forge card');
		assert.ok(text(card).includes('Подкова') && text(card).includes('Ур. 2 → 3'));
		void result;
		// #121: a weapon result shows its atlas picture too.
		ui.resetForge();
		ui.showOffer({ ...sent.findLast((x) => x.msg.t === 'lvl').msg, choices: [{ id: 'forge', kind: 'forge', name: 'Кузня удачи', icon: '⚒', desc: '', level: 1 }] });
		ui.holdForge(0);
		ui.showForgeResult({ t: 'reforge', source: 'forge', result: { id: 'whip', kind: 'weapon', name: 'Клинок', from: 3, to: 5, add: 2, rerolls: 1, rar: 3 } });
		const { WEAPONS } = await import('../public/shared/content.js');
		assertAtlas(pics(box.children[0].children[0])[0], 'weapon:whip', WEAPONS.whip.name, WEAPONS.whip.icon, 'a reforged weapon');
	} finally { restore(); }
});

test('the evolution card that needs Подкова shows its picture beside the weapon', async () => {
	const { ui, box, restore } = await harness();
	try {
		const { r, h } = room();
		const { EVOS } = await import('../public/shared/content.js');
		const id = Object.keys(EVOS).find((k) => EVOS[k].requires === 'luck');
		assert.ok(id, 'an evolution needs Подкова');
		// #151 wave 2: Маяк is the awakening of the item Фонарь (in the belt) with Подкова at level 5.
		h.relics.add(EVOS[id].from); h.passives = new Map([['luck', 5]]); r.recalcMods(h);
		ui.showOffer({ choices: [r.evoCard(h, id)], pending: 0, rerolls: 0, slots: [1, 6, 1, 6] });
		const card = box.children[0].children[0];
		assertAtlas(pics(card.querySelectorAll('.duo-b')[0])[0], 'passive:luck', 'Подкова', 'Ω', 'the needed artifact');
		const { RELICS } = await import('../public/shared/content.js');
		assertAtlas(pics(card.querySelectorAll('.duo-a')[0])[0], 'item:' + EVOS[id].from, RELICS[EVOS[id].from].name, RELICS[EVOS[id].from].icon, 'the awakening item');
	} finally { restore(); }
});
