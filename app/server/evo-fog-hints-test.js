// #234 wave 2: the HUD says what the evolution the hero has does and what «Красный туман» gives; the results screen
// names the evolutions of the run and the xp taken from the fog. Server counter, card, production results.js with the
// DOM adapted, and the HUD wiring in ui.js/index.html/style.css. node server/evo-fog-hints-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Room } from './game.js';
import { EVOS, EVENTS, EVENT_INDEX } from '../public/shared/content.js';

const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
const FOG = EVENTS[EVENT_INDEX.fog];

// --- 1. every evolution has a short HUD line; the fog doubles the xp ---
for (const [id, E] of Object.entries(EVOS)) {
	assert.ok(typeof E.hud === 'string' && E.hud.length > 0 && E.hud.length <= 28, `${id}: short hud line «${E.hud}»`);
}
assert.equal(FOG.xpMul, 2);

// --- 2. the server counts the xp of kills inside the fog (and only those) and puts it on the card ---
let card;
{
	const r = new Room('EVF', () => {});
	r.setMode('night');
	r.addPlayer(1, 'P1', 'knight');
	r.start();
	r.enemies.length = 0;
	r.time = 200;
	const h = r.heroes.get(1);
	h.verb.off = true;
	r.events.force = 'fog';
	r.events.next = 0;
	r.events.tick([h]);
	const ev = r.events.active;
	assert.equal(ev?.id, 'fog', 'fog started');
	const foe = (x, y) => Object.assign(r.spawnEnemy('ghoul', [h], 1), { x, y });
	const inside = foe(ev.x + 100, ev.y), out = foe(ev.x + ev.r + 300, ev.y);
	assert.ok(r.events.inFog(inside) && !r.events.inFog(out));
	const g0 = r.gems.length;
	r.hurtEnemy(inside, inside.hp + 1, h, { weapon: 'test', tags: [] });
	const gi = r.gems[g0];
	assert.ok(Math.abs(r.runLog.fogXp - gi.xp) < 1e-6, 'counted as the dropped (doubled) gem');
	r.hurtEnemy(out, out.hp + 1, h, { weapon: 'test', tags: [] });
	assert.ok(Math.abs(r.runLog.fogXp - gi.xp) < 1e-6, 'a kill outside the circle is not counted');
	// An evolution this run.
	h.weapons = new Map([['bolt', { lvl: 5, t: 0 }]]);
	assert.ok(r.evolve(h, { id: 'swarm' }));
	r.finish(true);
	card = r.overMsg?.card;
	assert.equal(card.fogXp, Math.round(r.runLog.fogXp), 'the card carries the fog xp');
	assert.ok(card.fogXp > 0);
	assert.ok(card.players[0].fused.some(([, name, kind]) => kind === 'evo' && name === EVOS.swarm.name), 'the evolution is on the card');
}

// --- 3. the results screen: «★ Эволюции за забег» per hero, fog drops under the events ---
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-fog-'));
const oldDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
const oldObserver = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter((name) => name.endsWith('.js'))) {
		const source = fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, file) => JSON.stringify(new URL('../public/shared/' + file, import.meta.url).href));
		fs.writeFileSync(path.join(tmp, name), source);
	}
	class Node {
		constructor() { this.children = []; this.style = { setProperty() {} }; this.dataset = {}; this.classList = { add() {}, toggle() {} }; }
		set textContent(value) { this.text = value; this.children = []; }
		get textContent() { return (this.text ?? '') + this.children.map((n) => n.textContent).join(' '); }
		appendChild(child) { this.children.push(child); return child; }
		append(...children) { this.children.push(...children); }
		replaceChildren(...children) { this.text = ''; this.children = children; }
		setAttribute() {}
		addEventListener() {}
		getContext() { return null; }
	}
	Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: () => new Node(), createElement: () => new Node(), createTextNode: (text) => Object.assign(new Node(), { text }) } });
	Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: class { observe() {} disconnect() {} } });
	const { renderResults } = await import(pathToFileURL(path.join(tmp, 'results.js')));
	// No chart: the canvas needs a real window.
	const text = (c) => { const root = new Node(); renderResults(root, { ...c, players: c.players.map((p) => ({ ...p, dpm: [] })) }, 1); return root.textContent; };
	const shown = text(card);
	assert.match(shown, new RegExp(`В круге выпало ${card.fogXp.toLocaleString('ru-RU').replace(/\s/g, '\\s')} опыта · ×2 уже учтено`), 'fog xp under the events');
	assert.match(text({ ...card, events: [[FOG.name, 200, FOG.done[0], null]], fogXp: 0 }), /В круге выпало 0 опыта · ×2 уже учтено/, 'a fog without kills inside: 0');
	assert.doesNotMatch(text({ ...card, events: [], fogXp: 0 }), /В круге выпало|Опыт из тумана/, 'no fog this run — no line');
	assert.match(shown, /★ Эволюции за забег: «Рой светляков»/, 'the hero tab names the evolution');
	assert.match(text({ ...card, players: card.players.map((p) => ({ ...p, fused: [] })) }),
		/★ Эволюций за забег не было: оружие 5 ур\. \+ его артефакт дают эволюцию\./, 'no evolution: how one is made');
} finally {
	if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument); else delete globalThis.document;
	if (oldObserver) Object.defineProperty(globalThis, 'ResizeObserver', oldObserver); else delete globalThis.ResizeObserver;
	fs.rmSync(tmp, { recursive: true, force: true });
}

// --- 4. HUD wiring: the evolution line under the slots, the fog pill with its second line ---
const html = read('../public/index.html'), ui = read('../public/js/ui.js'), css = read('../public/style.css').replace(/\/\*[\s\S]*?\*\//g, '');
assert.ok(html.indexOf('id="hud-evo"') > html.indexOf('id="hud-weapons"') && html.indexOf('id="hud-evo"') < html.indexOf('id="hud-embers"'), '#hud-evo in the left column under the slots');
assert.match(ui, /ev\.def\.id === 'fog' \? `Враг погиб в\sкруге → опыт\s×\$\{ev\.def\.xpMul\}`/, 'fog pill: what the fog gives, from xpMul');
assert.match(ui, /el\('span', 'hud-event-why', evWhy\)/);
assert.ok(ui.includes('evos.length === 1 ? ` «${E.name}»: ${E.hud}` : ` «${E.name}»`'), 'one evolution: effect, several: names');
assert.ok(ui.includes("evos.length > 1 ? '★ Эволюции: '") && ui.includes("inlineIcon('evo', id, E.icon)"), 'star and evolution pictures');
assert.match(ui, /\$\('hud-evo'\)\.hidden = true;/, 'reset hides the line');
assert.match(css, /\.hud-event-name, \.hud-event-why \{ display: block; \}/);
// During a co-op offer the panel paints above the warning. Keep its text in the free strip.
const offer = ':has(#levelup:not([hidden], .defer))';
const landscape = css.split(offer + ' .toasts {')[1]?.split(/\n\s*}/)[0] ?? '';
assert.match(landscape, /left: auto; width: calc\(var\(--minimap\) \+ 116px\)/, '8px clear of the 124px offer inset');
assert.match(landscape, /white-space: normal; -webkit-line-clamp: 2/, 'wrap the warning at 568×320');
const portrait = css.split(offer + ' #toasts {')[1]?.split(/\n\s*}/)[0] ?? '';
assert.match(portrait, /top: auto; bottom: calc\(var\(--dash-bottom\) \+ 32px\)/, 'under the offer at 320×568');
assert.match(portrait, /white-space: nowrap/);
for (const strip of [landscape, portrait]) assert.match(strip, /\.toast:nth-last-child\(n\+2\) \{ display: none;/);
assert.match(css, /\.hud-evo \{[^}]*font-size: 0\.7rem/);
assert.match(css, /#hud-evo \{ margin-left: 46px; \}/, 'landscape: right of the sound buttons, like «Блок»');
assert.match(read('../public/js/display.js'), /#hud-event,#hud-evo,/, 'goal markers keep off the line');
console.log('Evo and fog hints: HUD lines for the evolution and the fog, «эволюции за забег» and «опыт из тумана» in the results: OK');
