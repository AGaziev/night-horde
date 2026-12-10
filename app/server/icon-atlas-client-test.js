import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

// Issue #121: weapon and artifact icons come from one pixel atlas (shared/icon-atlas.js, sprites/icons.png) on the pick
// card, the overclock and forge-imprint cards, both parts of a duo card and the «Книга связок»; a duo keeps its own
// Codex icon, an item its symbol. The symbol stays inside the picture as its name. Production ui.js in a stub DOM.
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
const pics = (n) => n.descendants().filter((d) => d.classes.has('px-atlas'));
const { ICON_ORDER, iconCell, iconCellStyle } = await import('../public/shared/icon-atlas.js');
const { WEAPONS, PASSIVES, DUOS, RELICS } = await import('../public/shared/content.js');
function assertAtlas(pic, key, symbol, tag) {
	assert.ok(pic, `${tag}: an atlas picture`);
	assert.deepEqual({ ...pic.style }, iconCellStyle(ICON_ORDER.indexOf(key)), `${tag}: the cell of ${key}`);
	assert.equal(pic.role, 'img');
	assert.equal(pic.ariaLabel, symbol);
	assert.equal(pic.text, symbol, `${tag}: the symbol inside for a failed atlas`);
}
const offer = (choices) => ({ t: 'lvl', choices, pending: 0, rerolls: 0, bans: 0, skipXp: 0, slots: [1, 6, 1, 6], offerEpoch: 1 });

test('every weapon and artifact pick card draws its own atlas cell', async () => {
	const { ui, box, restore } = await harness();
	try {
		for (const [kind, defs] of [['weapon', WEAPONS], ['passive', PASSIVES]]) {
			for (const [id, d] of Object.entries(defs)) {
				ui.offerKey = '';
				ui.showOffer(offer([{ id, kind, level: 1, name: d.name, icon: d.icon, desc: d.desc }]));
				const icon = box.children[0].children[0].querySelectorAll('.card-icon')[0];
				assertAtlas(pics(icon)[0], `${kind}:${id}`, d.icon, `${kind} ${id}`);
			}
		}
	} finally { restore(); }
});

test('the overclock and forge-imprint cards show the weapon, a duo card both parts around its own icon', async () => {
	const { ui, box, restore } = await harness();
	try {
		ui.showOffer(offer([{ id: 'traps', kind: 'ovr', v: 1, name: 'Разгон', icon: WEAPONS.traps.icon, desc: '', level: 0, wName: WEAPONS.traps.name }]));
		assertAtlas(pics(box.children[0].children[0])[0], 'weapon:traps', WEAPONS.traps.icon, 'overclock');
		ui.offerKey = '';
		ui.showOffer(offer([{ id: 'sickle', donor: 'frost', kind: 'imprint', level: 5, icon: WEAPONS.sickle.icon, carrierName: 'Серп', donorName: 'Иней', name: 'Морозный след', desc: '' }]));
		assertAtlas(pics(box.children[0].children[0])[0], 'weapon:sickle', WEAPONS.sickle.icon, 'forge imprint');
		const [id, D] = Object.entries(DUOS).find(([, d]) => d.sprite && d.parts.every((p) => WEAPONS[p]));
		ui.offerKey = '';
		ui.showOffer(offer([{ id, kind: 'duo', level: 1, name: D.name, icon: D.icon, desc: '', parts: D.parts,
			partIcons: D.parts.map((p) => WEAPONS[p].icon), partNames: D.parts.map((p) => WEAPONS[p].name) }]));
		const card = box.children[0].children[0];
		assertAtlas(pics(card.querySelectorAll('.duo-a')[0])[0], 'weapon:' + D.parts[0], WEAPONS[D.parts[0]].icon, 'first part');
		assertAtlas(pics(card.querySelectorAll('.duo-b')[0])[0], 'weapon:' + D.parts[1], WEAPONS[D.parts[1]].icon, 'second part');
		const main = card.querySelectorAll('.duo-main')[0];
		assert.equal(pics(main).length, 0, 'the duo is not in the atlas yet');
		assert.equal(main.children[0]?.src, '/sprites/' + D.sprite, 'the duo keeps its Codex icon');
	} finally { restore(); }
});

test('the «Книга связок» draws weapon parts from the atlas and keeps the symbol of an item part', async () => {
	const { ui, restore } = await harness();
	try {
		const grid = globalThis.document.getElementById('duo-book-grid');
		ui.renderDuoBook();
		const cells = grid.children;
		assert.equal(cells.length, Object.keys(DUOS).length);
		for (const [k, [id, D]] of Object.entries(DUOS).entries()) {
			const parts = cells[k].querySelectorAll('.duo-cell-parts')[0];
			const inline = parts.children.filter((n) => n.classes.has('px-inline'));
			assert.equal(inline.length, D.parts.length, `${id}: one icon per part`);
			D.parts.forEach((p, j) => {
				if (WEAPONS[p]) assertAtlas(pics(inline[j])[0], 'weapon:' + p, WEAPONS[p].icon, `${id} part ${p}`);
				// #151 wave 2: an item with an atlas cell (Фонарь, Оберег) draws it; a wave-1 item keeps its symbol (#181).
				else if (iconCell('item', p) >= 0) assertAtlas(pics(inline[j])[0], 'item:' + p, RELICS[p].icon, `${id} item ${p}`);
				else { assert.equal(pics(inline[j]).length, 0, `${id}: item ${p} keeps its symbol`); assert.equal(inline[j].text, (RELICS[p] ?? PASSIVES[p]).icon); }
			});
			assert.ok(text(parts).includes(' + ') || D.parts.length === 1, `${id}: parts joined by +`);
		}
	} finally { restore(); }
});
