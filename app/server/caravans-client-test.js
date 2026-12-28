import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Room } from './game.js';
import { updateCaravan } from './caravans.js';

// Exercise the production snapshot consumer, HUD, cargo drawing and direction arrow.
const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
const nodes = new Map();
const createElement = () => ({ style: {}, appendChild() {}, contains: () => false, querySelectorAll: () => [] });
const getElementById = id => {
	if (!nodes.has(id)) nodes.set(id, createElement());
	return nodes.get(id);
};
Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById, createElement } });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'caravan-client-'));
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter(name => name.endsWith('.js'))) {
		const source = fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, shared) => JSON.stringify(new URL('../public/shared/' + shared, import.meta.url).href));
		fs.writeFileSync(path.join(tmp, name), source);
	}
	const { Game } = await import(pathToFileURL(path.join(tmp, 'game.js')));
	const { UI, reforgeMessage } = await import(pathToFileURL(path.join(tmp, 'ui.js')));
	const { Renderer } = await import(pathToFileURL(path.join(tmp, 'render.js')));
	const game = new Game({ send() {} }); game.me = 1;
	game.begin({ players: [{ pid: 1, hero: 'knight', x: 0, y: 0 }] });
	const cv = { status: 'guarded', x: 1200, y: 0, killed: 0, total: 14, expires: 330 };
	game.onSnapshot({ tm: 210, p: [], e: [], fx: [], cv });
	assert.deepEqual(game.latest().cv, cv);
	game.view.b = game.latest();
	const ui = Object.create(UI.prototype);
	ui.cache = { passives: '{}', embers: '{}', allies: '' };
	ui.updateHud(game);
	assert.equal(getElementById('hud-caravan-status').textContent, '◆ Караван · охрана 0/14 · 120 с · перековка каждому · необязательно');
	const reforge = { name: 'Клинок', from: 3, to: 5, add: 2, rerolls: 1, bonus: '+2 уровня · +1 переброс' }; // #142
	assert.match(reforgeMessage({ source: 'caravan', result: reforge }), /Караван.*Легендарная перековка.*Клинок 3 → 5.*\+2 уровня.*\+1 переброс.*25%.*20%/);
	assert.match(reforgeMessage({ source: 'caravan', result: null, fallback: { kind: 'reroll', amount: 1 } }), /Караван.*максимальны.*\+1 переброс/);
	assert.match(reforgeMessage({ source: 'caravan', result: null, fallback: { kind: 'ember_dmg', amount: 1 } }), /Караван.*Угли ярости.*\+5% урона до конца забега.*25%.*20%/);
	assert.equal(reforgeMessage({ source: 'forge', result: reforge }), '⚒ Легендарная перековка: Клинок 3 → 5 ур. · +2 уровня · +1 переброс');
	const renderer = Object.create(Renderer.prototype);
	Object.assign(renderer, { vx0: -1e6, vx1: 1e6, vy0: -1e6, vy1: 1e6, arrowBuf: [], allyArrows: [], itemArrows: [], tmp: {} });
	renderer.toScreen = () => ({ x: -100, y: 0 });
	renderer.onScreen = () => false;
	renderer.edgeArrow = (point, options) => options;
	renderer.updateArrowBox = () => {};
	const text = [], ctx = new Proxy({}, { get: (_, key) => key === 'strokeText' || key === 'fillText' ? value => text.push(value) : () => {} });
	renderer.drawCaravan(ctx, game);
	assert.ok(!text.length, '#124: no caption in the world layer');
	renderer.drawWorldLabels(ctx, game);
	assert.ok(text.includes('◆ Караван · 0/14'));
	assert.ok(renderer.arrowList(game, 0).some(arrow => arrow.kind === 'caravan' && arrow.name.includes('1200')));
	assert.equal(renderer.arrowList(game, 0).find(arrow => arrow.kind === 'caravan').dist, 1200, 'numeric distance feeds the compact label');
	game.onSnapshot({ tm: 220, p: [], e: [], fx: [], cv: { ...cv, status: 'open', killed: 14 } });
	game.view.b = game.latest(); ui.updateHud(game);
	assert.match(getElementById('hud-caravan-status').textContent, /заберите груз/);
	game.onSnapshot({ tm: 330, p: [], e: [], fx: [], cv: null });
	game.view.b = game.latest(); ui.updateHud(game);
	assert.equal(getElementById('hud-caravan').hidden, true);
	assert.equal(renderer.arrowList(game, 0).filter(arrow => arrow.kind === 'caravan').length, 0);

	// Switch between all three reward paths without recreating the HUD.
	for (const mode of ['smithy', 'living', 'classic']) {
		const living = mode === 'living', smithy = mode === 'smithy';
		const room = new Room('HUD', () => {}, { smithy: mode !== 'classic' });
		if (living) room.setRuleset('living');
		else room.setMode('night');
		room.addPlayer(1, 'Hero', 'knight');
		room.start();
		const team = [...room.heroes.values()];
		game.begin(room.startMsg());
		assert.equal(!!game.smithy, smithy);
		const show = () => {
			game.onSnapshot(room.snapshot());
			game.view.b = game.latest();
			ui.updateHud(game);
			return renderer.arrowList(game, 0);
		};
		room.time = 315;
		updateCaravan(room, team, 1/30);
		assert.ok(show().some(a => a.kind === 'caravan'));
		assert.equal(getElementById('hud-caravan').hidden, false);
		const caption = getElementById('hud-caravan-status').textContent;
		const reward = getElementById('hud-caravan-reward').textContent;
		assert.match(caption, living ? /180 с · легендарная карта/ : smithy ? /усиление оружия/ : /перековка каждому/);
		assert.match(reward, living ? /легендарн.*карт.*25%.*20%/i : smithy ? /оружие.*сильнее.*25%.*20%/i : /легендарная перековка/);
		if (living) assert.doesNotMatch(reward, /перековк/);

		room.time = 600;
		updateCaravan(room, team, 1/30);
		room.updateOutposts(team);
		assert.equal(show().filter(a => a.kind === 'outpost').length, 2);
		assert.equal(getElementById('hud-caravan').hidden, true);
		const posts = getElementById('hud-outposts');
		assert.equal(posts.hidden, false);
		assert.match(posts.textContent, /Аванпосты: 0\/2 · охрана 0\/80/);
		assert.match(posts.title, living ? /выбранн.*трофей/i : smithy ? /усилить оружие отряда/i : /легендарная перековка/);
		if (living) assert.doesNotMatch(posts.title, /перековк/);
	}
	console.log('Caravan client: real snapshot, HUD guarded/open/closed, cargo drawing and offscreen direction: OK');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument); else delete globalThis.document; }
