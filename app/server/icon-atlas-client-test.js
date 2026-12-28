import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { accessibleText } from './test-support/accessible-text.js';

// Issue #121: weapon and artifact icons come from one pixel atlas (shared/icon-atlas.js, sprites/icons.png) on the pick
// card, the overclock and forge-imprint cards, both parts of a duo card and the «Книга связок»; a duo keeps its own
// Codex icon. The symbol stays inside the picture as a fallback. Production ui.js in a stub DOM.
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
		this.tagName = tag.toUpperCase(); this.children = []; this.parent = null; this.style = {}; this.hidden = false; this.attrs = {};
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
	setAttribute(k, v) { this.attrs[k] = String(v); }
	getAttribute(k) { return this.attrs[k] ?? null; }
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
	const { UI, atlasIcon } = await import('data:text/javascript;base64,' + Buffer.from(uiSource).toString('base64'));
	const { Game, P } = await import(gameUrl);
	const ui = Object.create(UI.prototype); ui.levelup = node('levelup'); ui.levelup.hidden = true; ui.offerKey = ''; ui.revealTimers = [];
	const reveals = []; ui.onReveal = (i) => reveals.push(i);
	const advance = (ms) => {
		clock += ms;
		for (const t of timers.filter((x) => x.at <= clock).sort((a, b) => a.at - b.at)) { timers = timers.filter((x) => x !== t); t.fn(); }
	};
	const restore = () => {
		globalThis.document = saved.document; performance.now = saved.now;
		globalThis.setTimeout = saved.setTimeout; globalThis.clearTimeout = saved.clearTimeout; globalThis.Option = saved.Option;
	};
	return { ui, Game, P, atlasIcon, box: node('levelup-cards'), advance, reveals, restore };
}

const text = (n) => [n.text ?? '', ...n.children.map(text)].join(' ');
const pics = (n) => n.descendants().filter((d) => d.classes.has('px-atlas'));
const { ICON_ORDER, iconCellStyle } = await import('../public/shared/icon-atlas.js');
const { WEAPONS, PASSIVES, DUOS, RELICS, EVOS, EMBERS, ROLES, AFFINITY, partDef } = await import('../public/shared/content.js');
function assertAtlas(pic, key, def, tag) {
	assert.ok(pic, `${tag}: an atlas picture`);
	assert.deepEqual({ ...pic.style }, iconCellStyle(ICON_ORDER.indexOf(key)), `${tag}: the cell of ${key}`);
	assert.equal(pic.role, 'img');
	assert.equal(pic.ariaLabel, def.name);
	assert.equal(pic.text, def.icon, `${tag}: the symbol inside for a failed atlas`);
}
const offer = (choices) => ({ t: 'lvl', choices, pending: 0, rerolls: 0, bans: 0, skipXp: 0, slots: [1, 6, 1, 6], offerEpoch: 1 });

test('every weapon, artifact and item pick card draws its own atlas cell', async () => {
	const { ui, box, restore } = await harness();
	try {
		for (const [kind, defs] of [['weapon', WEAPONS], ['passive', PASSIVES], ['item', RELICS], ['ember', EMBERS]]) {
			for (const [id, d] of Object.entries(defs)) {
				ui.offerKey = '';
				ui.showOffer(offer([{ id, kind: kind === 'item' ? 'relic' : kind, level: 1, name: d.name, icon: d.icon, desc: d.desc }]));
				const icon = box.children[0].children[0].querySelectorAll('.card-icon')[0];
				assertAtlas(pics(icon)[0], `${kind}:${id}`, d, `${kind} ${id}`);
			}
		}
	} finally { restore(); }
});

for (const [weapon, passive] of [['lightning', 'coil'], ['frost', 'frostcore']]) {
	test(`#353 полные имена кнопок «${WEAPONS[weapon].name}» и «${PASSIVES[passive].name}»`, async () => {
		const { ui, box, restore } = await harness();
		try {
			const w = WEAPONS[weapon], p = PASSIVES[passive];
			ui.showOffer(offer([{ ...w, kind: 'weapon', id: weapon, level: 2 }, { ...p, kind: 'passive', id: passive, level: 2 }]));
			const cards = box.children.map(wrap => wrap.children[0]);
			assert.deepEqual(cards.map(card => card.tagName), ['BUTTON', 'BUTTON']);
			assert.deepEqual(cards.map(accessibleText), [
				`1 оружие · ${ROLES[w.role].name} ${w.name} Ур. 2 ${w.desc}`,
				`2 артефакт ${p.name} Ур. 2 ${p.desc}`,
			]);
		} finally { restore(); }
	});
}

test('the overclock and forge-imprint cards show the weapon, a duo card both parts around its own icon', async () => {
	const { ui, box, restore } = await harness();
	try {
		ui.showOffer(offer([{ id: 'traps', kind: 'ovr', v: 1, name: 'Разгон', icon: WEAPONS.traps.icon, desc: '', level: 0, wName: WEAPONS.traps.name }]));
		assertAtlas(pics(box.children[0].children[0])[0], 'weapon:traps', WEAPONS.traps, 'overclock');
		ui.offerKey = '';
		ui.showOffer(offer([{ id: 'sickle', donor: 'frost', kind: 'imprint', level: 5, icon: WEAPONS.sickle.icon, carrierName: 'Серп', donorName: 'Иней', name: 'Морозный след', desc: '' }]));
		assertAtlas(pics(box.children[0].children[0])[0], 'weapon:sickle', WEAPONS.sickle, 'forge imprint');
		const [id, D] = Object.entries(DUOS).find(([, d]) => d.sprite && d.parts.every((p) => WEAPONS[p]));
		ui.offerKey = '';
		ui.showOffer(offer([{ id, kind: 'duo', level: 1, name: D.name, icon: D.icon, desc: '', parts: D.parts,
			partIcons: D.parts.map((p) => WEAPONS[p].icon), partNames: D.parts.map((p) => WEAPONS[p].name) }]));
		const card = box.children[0].children[0];
		assertAtlas(pics(card.querySelectorAll('.duo-a')[0])[0], 'weapon:' + D.parts[0], WEAPONS[D.parts[0]], 'first part');
		assertAtlas(pics(card.querySelectorAll('.duo-b')[0])[0], 'weapon:' + D.parts[1], WEAPONS[D.parts[1]], 'second part');
		const main = card.querySelectorAll('.duo-main')[0];
		assertAtlas(pics(main)[0], 'duo:' + id, D, 'migrated PNG');
	} finally { restore(); }
});

test('the «Книга связок» draws weapon and item parts from the atlas', async () => {
	const { ui, restore } = await harness();
	try {
		const grid = globalThis.document.getElementById('duo-book-grid');
		ui.renderDuoBook();
		const cells = grid.children;
		assert.equal(cells.length, Object.keys(DUOS).length);
		for (const [k, [id, D]] of Object.entries(DUOS).entries()) {
			const parts = cells[k].querySelectorAll('.duo-cell-parts')[0];
			const inline = parts.children.filter((n) => n.classes.has('px-inline'));
			assert.equal(accessibleText(parts), D.parts.map(p => partDef(p).name + (WEAPONS[p] ? '' : ' (предмет)')).join(' + '));
			assert.equal(inline.length, D.parts.length, `${id}: one icon per part`);
			D.parts.forEach((p, j) => {
				if (WEAPONS[p]) assertAtlas(pics(inline[j])[0], 'weapon:' + p, WEAPONS[p], `${id} part ${p}`);
				else if (RELICS[p]) assertAtlas(pics(inline[j])[0], 'item:' + p, RELICS[p], `${id} item ${p}`);
				else assertAtlas(pics(inline[j])[0], 'passive:' + p, PASSIVES[p], `${id} artifact ${p}`);
			});
			assert.ok(text(parts).includes(' + ') || D.parts.length === 1, `${id}: parts joined by +`);
		}
	} finally { restore(); }
});

test('#351 all fusion, upgrade and evolution centres use the correct family', async () => {
	const { ui, box, restore } = await harness();
	try {
		for (const [id, d] of Object.entries(DUOS)) {
			const card = ui.duoCard({ ...d, id, level: 1, partIcons: d.parts.map(p => partDef(p).icon) }, 0);
			assertAtlas(pics(card.querySelectorAll('.duo-main')[0])[0], 'duo:' + id, d, id);
			ui.offerKey = '';
			ui.showOffer(offer([{ id, kind: 'weapon', level: 2, name: d.name, icon: d.icon }]));
			assertAtlas(pics(box.querySelectorAll('.card-icon')[0])[0], 'duo:' + id, d, id);
		}
		for (const [id, d] of Object.entries(EVOS)) {
			const item = !!RELICS[id];
			const card = ui.evoCard({ ...d, id, item, reqName: PASSIVES[d.requires].name }, 0);
			assertAtlas(pics(card.querySelectorAll('.duo-main')[0])[0], (item ? 'item:' : 'evo:') + id, d, id);
		}
	} finally { restore(); }
});

test('#351 hidden recipes stay secret, known duos and all affinity recipes have their own cells', async () => {
	const { ui, restore } = await harness();
	const previous = globalThis.localStorage;
	try {
		const grid = document.getElementById('duo-book-grid');
		globalThis.localStorage = { getItem: () => '[]' };
		ui.renderDuoBook();
		for (const cell of grid.children) {
			const icon = cell.querySelectorAll('.duo-cell-icon')[0];
			assert.equal(icon.textContent, '?');
			assert.equal(pics(icon).length, 0);
		}
		globalThis.localStorage = { getItem: () => JSON.stringify(Object.keys(DUOS)) };
		ui.renderDuoBook();
		for (const [i, [id, d]] of Object.entries(DUOS).entries()) {
			const cell = grid.children[i];
			assertAtlas(pics(cell)[0], 'duo:' + id, d, id);
			const parts = d.parts.map(p => partDef(p).name + (WEAPONS[p] ? '' : ' (предмет)'));
			assert.equal(accessibleText(cell), d.name + ' ' + parts.join(' + '));
		}
		for (const [i, [id, a]] of Object.entries(AFFINITY).entries()) {
			const icons = pics(document.getElementById('duo-book-aff').children[i]);
			a.roles.forEach((role, k) => assertAtlas(icons[k], 'role:' + role, ROLES[role], role));
			assertAtlas(icons[2], 'affinity:' + id, a, id);
			const recipe = document.getElementById('duo-book-aff').children[i].children[0];
			assert.equal(accessibleText(recipe), a.roles.map(role => ROLES[role].name).join(' + ') + ' → ' + a.name);
		}
	} finally { globalThis.localStorage = previous; restore(); }
});

test('#351 unknown keys keep their symbol, including when a single-file fallback fails', async () => {
	const { atlasIcon, restore } = await harness();
	try {
		const box = new Node('span');
		box.textContent = '◇';
		assert.equal(atlasIcon(box, 'duo', 'missing').textContent, '◇');
		atlasIcon(box, 'duo', 'missing', 'missing.png');
		const img = box.children[0];
		assert.equal(img.alt, '◇');
		img.onerror();
		assert.equal(box.textContent, '◇');
	} finally { restore(); }
});

test('#353 значки оружия и артефактов в HUD сохраняют названия, символы и подсказки', async () => {
	const { ui, Game, P, restore } = await harness();
	try {
		const game = new Game({ send() {} });
		game.me = 1;
		game.begin({ players: [] });
		const row = [];
		row[P.pid] = game.me;
		row[P.w] = [['lightning', 1], ['frost', 1]];
		game.onSnapshot({ tm: 1, p: [row], e: [], fx: [] });
		game.passives = { coil: 1, frostcore: 1 };
		ui.cache = {};
		ui.updateHud(game);

		const slots = ['hud-weapons', 'hud-passives'].flatMap(id => document.getElementById(id).querySelectorAll('.hud-icon'));
		const defs = [WEAPONS.lightning, WEAPONS.frost, PASSIVES.coil, PASSIVES.frostcore];
		assert.deepEqual(slots.map(slot => pics(slot)[0].ariaLabel), defs.map(def => def.name));
		assert.deepEqual(slots.map(accessibleText), defs.map(def => [def.name, '1', ROLES[def.role]?.name].filter(Boolean).join(' ')));
		for (const [i, slot] of slots.entries()) {
			assert.equal(pics(slot)[0].textContent, defs[i].icon);
			assert.ok(slot.title.includes(defs[i].name) && slot.title.includes(defs[i].desc));
		}
	} finally { restore(); }
});
