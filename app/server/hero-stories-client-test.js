import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { accessibleText } from './test-support/accessible-text.js';
import { LIVING_STATS } from '../public/shared/living-stats.js';
import { arsenal } from '../public/shared/living.js';
import { HEROES, HERO_PERKS, HERO_STORIES, WEAPONS } from '../public/shared/content.js';

// Issue #43: production buildHeroCards + hero-stories.js on a minimal DOM.
class Node {
	constructor(tag = 'div') {
		this.tagName = tag.toUpperCase(); this.children = []; this.parent = null; this.style = { setProperty() {} };
		this.dataset = {}; this.attrs = {}; this.events = new Map(); this.hidden = false; this.open = false;
		this.classes = new Set();
		this.classList = {
			add: (c) => this.classes.add(c), remove: (c) => this.classes.delete(c), contains: (c) => this.classes.has(c),
			toggle: (c, on) => ((on ?? !this.classes.has(c)) ? this.classes.add(c) : this.classes.delete(c)),
		};
	}
	set className(v) { this.classes = new Set(String(v).split(/\s+/).filter(Boolean)); }
	set textContent(v) { for (const c of this.children) c.parent = null; this.text = String(v); this.children = []; }
	get textContent() { return (this.text ?? '') + this.children.map((c) => c.textContent).join(''); }
	appendChild(child) { child.parent = this; this.children.push(child); return child; }
	append(...nodes) {
		for (const n of nodes) {
			if (typeof n === 'string') {
				const text = new Node('#text');
				text.textContent = n;
				this.appendChild(text);
			} else this.appendChild(n);
		}
	}
	replaceChildren(...nodes) { this.textContent = ''; this.append(...nodes); }
	setAttribute(k, v) { this.attrs[k] = String(v); }
	getAttribute(k) { return this.attrs[k] ?? null; }
	removeAttribute(k) { delete this.attrs[k]; }
	addEventListener(name, fn) { this.events.set(name, fn); }
	closest(sel) {
		const key = sel.match(/^\[data-([a-z-]+)\]$/)[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
		for (let n = this; n; n = n.parent) if (key in n.dataset) return n;
		return null;
	}
	descendants() { return this.children.flatMap((c) => [c, ...c.descendants()]); }
	showModal() { if (this.open) throw new Error('already open'); this.open = true; }
	close() { this.open = false; }
}
// Clicks bubble up to the grid listener like in the browser.
function click(target) { for (let n = target; n; n = n.parent) n.events.get('click')?.({ target }); }

const nodes = new Map();
const node = (id) => { if (!nodes.has(id)) nodes.set(id, new Node()); return nodes.get(id); };
const doc = { body: new Node('body'), getElementById: node, createElement: (tag) => new Node(tag), querySelectorAll: () => [] };
const savedDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hero-stories-client-'));
let UI, setupHeroStories, heroFacts;
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter((name) => name.endsWith('.js'))) {
		const source = fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href));
		fs.writeFileSync(path.join(tmp, name), source);
	}
	({ UI } = await import(pathToFileURL(path.join(tmp, 'ui.js'))));
	({ setupHeroStories, heroFacts } = await import(pathToFileURL(path.join(tmp, 'hero-stories.js'))));
} finally {
	fs.rmSync(tmp, { recursive: true, force: true });
}

function lobby(smithy = false, levels = false) {
	nodes.clear();
	const ui = Object.create(UI.prototype);
	ui.heroCards = new Map();
	ui.selectHero = () => {};
	const picked = [];
	ui.onHero = (id) => picked.push(id);
	ui.buildHeroCards('knight');
	const stories = setupHeroStories(doc, () => smithy, () => smithy, () => levels);
	const grid = node('lobby-heroes');
	const button = (id) => grid.descendants().find((n) => n.dataset.heroStory === id);
	return { ui, stories, grid, button, picked, dialog: node('hero-story') };
}

test('each hero card has a story button next to it, not inside the card button', () => {
	const { ui, grid, button } = lobby();
	assert.equal(grid.children.length, Object.keys(HEROES).length);
	for (const [id, h] of Object.entries(HEROES)) {
		const { card } = ui.heroCards.get(id);
		const story = button(id);
		assert.ok(story, `${id}: story button`);
		assert.equal(story.tagName, 'BUTTON');
		assert.equal(story.type, 'button');
		assert.equal(story.parent, card.parent, `${id}: sibling of the card`);
		assert.ok(!card.descendants().includes(story), `${id}: not nested in the card button`);
		assert.equal(story.getAttribute('aria-label'), `История героя: ${h.name}`);
		assert.equal(story.getAttribute('aria-haspopup'), 'dialog');
		assert.ok(story.textContent.length > 0);
	}
});

test('the story button opens the story and the in-game facts without picking the hero', () => {
	const { button, picked, dialog } = lobby();
	click(button('smith'));
	assert.equal(dialog.open, true);
	assert.deepEqual(picked, [], 'reading a story does not change the chosen hero');
	assert.equal(node('hero-story-title').textContent, 'Кузнец');
	assert.deepEqual(node('hero-story-text').children.map((p) => [p.tagName, p.textContent]), HERO_STORIES.smith.map((t) => ['P', t]));
	const facts = node('hero-story-facts').children.map((li) => li.textContent);
	assert.deepEqual(facts, heroFacts('smith'));
	assert.equal(facts[0], `❤ ${HEROES.smith.hp} · ➜ ${HEROES.smith.speed}`);
	assert.ok(facts.some((f) => f.includes(WEAPONS[HEROES.smith.weapon].name)));
	assert.ok(facts.includes(`★ ${HERO_PERKS.smith.name}. ${HERO_PERKS.smith.desc}`));
	assert.ok(facts.includes(`★ ${HEROES.smith.traitDesc}`));
});

test('another story replaces the open one, unknown ids are ignored, close is idempotent', () => {
	const { stories, button, dialog } = lobby();
	click(button('witch'));
	assert.equal(stories.open('ranger'), true, 'switching heroes while open does not throw');
	assert.equal(node('hero-story-title').textContent, 'Следопыт');
	assert.equal(stories.open('nobody'), false);
	assert.equal(node('hero-story-title').textContent, 'Следопыт');
	stories.close();
	assert.equal(dialog.open, false);
	stories.close();
	assert.equal(dialog.open, false);
});

test('оружие в истории каждого героя использует клетку карточки и сохраняет запасной символ', () => {
	for (const [smithy, levels, living] of [[false, false, false], [true, false, false], [true, true, false], [false, false, true]]) {
		const { ui, button } = lobby(smithy, levels);
		doc.body.classList.toggle('live-mode', living);
		try {
			for (const [id, h] of Object.entries(HEROES)) {
				click(button(id));
				const weapon = WEAPONS[h.weapon];
				const cardLine = ui.heroCards.get(id).card.descendants().find(n => n.classList.contains('hero-weapon'));
				const cardIcon = cardLine.descendants().find(n => n.classList.contains('px-atlas'));
				const line = node('hero-story-facts').children[1];
				const icons = line.descendants().filter(n => n.classList.contains('px-atlas'));
				assert.equal(icons.length, 1, id);
				const [icon] = icons;
				assert.ok(icon.parent.classList.contains('px-inline'), id);
				assert.equal(icon.style.backgroundPosition, cardIcon.style.backgroundPosition, id);
				assert.equal(icon.style.backgroundSize, cardIcon.style.backgroundSize, id);
				const description = heroFacts(id, smithy, living, smithy, levels, (_, text) => text)[1];
				assert.equal(accessibleText(line), description, id);
				assert.equal(accessibleText(cardLine), weapon.name, id);
				assert.equal(icon.textContent, weapon.icon, id);
				const fact = heroFacts(id, smithy, living, smithy, levels)[1];
				assert.equal(line.textContent, living ? weapon.icon + ' ' + fact : fact, id);
			}
		} finally { doc.body.classList.remove('live-mode'); }
	}
});

test('a click on the hero card picks the hero and does not open a story', () => {
	const { ui, picked, dialog } = lobby();
	const { card } = ui.heroCards.get('alchemist');
	click(card);
	assert.deepEqual(picked, ['alchemist']);
	assert.equal(dialog.open, false);
});

test('Living hero cards and stories show the same starting stats and restore classic facts', () => {
	const { ui, button } = lobby();
	const players = [{pid:1, hero:'smith'}, {pid:2, hero:'witch', name:'Guest'}];
	for (const living of [true,false]) {
		doc.body.classList.toggle('live-mode', living);
		ui.lastLobby = [{ ruleset: living ? 'living' : 'pve', players }, 1];
		ui.setTaken(players, 1);
		for (const [id, { card }] of ui.heroCards) {
			const {hp, speed} = living ? LIVING_STATS[id] : HEROES[id];
			const statLine = card.descendants().find(n => n.classList.contains('hero-stats'));
			assert.match(statLine.textContent, new RegExp(`❤ *${hp}.*➜ *${speed}`), id);
			click(button(id));
			const facts = node('hero-story-facts').children.map(li => li.textContent);
			if (living) {
				assert.ok(card.title.includes(`Здоровье ${hp}`) && card.title.includes(`Скорость ${speed}`), id);
				assert.equal(card.getAttribute('aria-label'), card.title);
				assert.equal(facts[0], `❤ ${hp} · ➜ ${speed}`);
				assert.ok(facts.some(line => line.includes(arsenal[id][0])));
				assert.ok(facts.every(line => !line.includes('★') && !line.includes('Родное оружие')));
			} else {
				assert.doesNotMatch(card.title, /Здоровье|Скорость/);
				assert.deepEqual(facts, heroFacts(id));
			}
		}
	}
});

test.after(() => {
	if (savedDocument) Object.defineProperty(globalThis, 'document', savedDocument);
	else delete globalThis.document;
});
