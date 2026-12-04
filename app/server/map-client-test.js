// Issue #34, client side: the lobby map picker (host, guest, countdown, Daily, Horde), the start text of the map,
// and the movement prediction on «Гиблая топь». Production modules run with browser-root imports and DOM adapted.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { mirePoolAt, mapSpeedAt, MIRE_SLOW } from '../public/shared/maps.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'map-client-'));
const oldDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
const oldObserver = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver');
try {
	fs.writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');
	const dir = new URL('../public/js/', import.meta.url);
	for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.js'))) {
		const source = fs.readFileSync(new URL(name, dir), 'utf8').replace(/'\/shared\/([^']+)'/g,
			(_, file) => JSON.stringify(new URL('../public/shared/' + file, import.meta.url).href));
		fs.writeFileSync(path.join(tmp, name), source);
	}
	class Node {
		constructor() { this.children = []; this.style = {}; this.dataset = {}; this.classList = { toggle() {} }; this.attributes = {}; this.listeners = {}; }
		set textContent(value) { this.text = value; this.children = []; }
		get textContent() { return (this.text ?? '') + this.children.map((n) => n.textContent).join(' '); }
		get childElementCount() { return this.children.length; }
		appendChild(child) { this.children.push(child); return child; }
		append(...children) { this.children.push(...children); }
		replaceChildren(...children) { this.text = ''; this.children = children; }
		setAttribute(key, value) { this.attributes[key] = value; }
		contains(other) { return other === this || this.children.some((c) => c.contains?.(other)); }
		addEventListener(type, f) { this.listeners[type] = f; }
	}
	const nodes = new Map();
	const node = (id) => { if (!nodes.has(id)) nodes.set(id, new Node()); return nodes.get(id); };
	Object.defineProperty(globalThis, 'document', { configurable: true, value: { getElementById: node, createElement: () => new Node() } });
	Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: class { observe() {} disconnect() {} } });
	const { UI } = await import(pathToFileURL(path.join(tmp, 'ui.js')));
	const { Game } = await import(pathToFileURL(path.join(tmp, 'game.js')));

	const ui = Object.create(UI.prototype);
	ui.selectHero = () => {}; ui.renderDuoBook = () => {};
	const picked = [];
	ui.onMap = (id) => picked.push(id);
	const lobby = { code: 'ABCDEF', mode: 'night', map: 'mire', host: 1, dailySelected: false,
		players: [{ pid: 1, name: 'Host', hero: 'witch' }, { pid: 2, name: 'Guest', hero: 'ranger' }] };
	const buttons = () => node('lobby-map').children;
	const checked = () => buttons().filter((b) => b.attributes['aria-checked'] === 'true').map((b) => b.dataset.map);

	ui.renderLobby(lobby, 1);
	assert.deepEqual(buttons().map((b) => b.dataset.map), ['field', 'mire']);
	assert.ok(buttons().every((b) => b.attributes.role === 'radio'));
	assert.deepEqual(checked(), ['mire'], 'the chosen map is checked');
	assert.ok(buttons().every((b) => !b.disabled), 'the host can pick');
	assert.match(buttons()[1].textContent, /Гиблая топь/);
	assert.match(buttons()[1].textContent, /замедляют героев и врагов/);
	buttons()[0].listeners.click();
	assert.deepEqual(picked, ['field'], 'a click sends the choice');
	assert.equal(node('lobby-map-hint').textContent, 'Карту видят все в комнате');

	ui.renderLobby(lobby, 2);
	assert.ok(buttons().every((b) => b.disabled), 'a guest cannot pick');
	assert.deepEqual(checked(), ['mire'], 'a guest sees the host choice');
	assert.equal(node('lobby-map-hint').textContent, 'Карту выбирает хост: Гиблая топь');

	ui.renderLobby({ ...lobby, startsAt: Date.now() + 60000 }, 1);
	assert.ok(buttons().every((b) => b.disabled), 'no change during the countdown');

	ui.renderLobby({ ...lobby, map: 'field', dailySelected: true }, 1);
	assert.ok(buttons().every((b) => b.disabled), 'the Daily fixes the map');
	assert.deepEqual(checked(), ['field']);
	assert.match(node('lobby-map-hint').textContent, /Испытание дня идёт на карте «Ночное поле»/);

	ui.renderLobby({ ...lobby, ruleset: 'horde', map: null, directorPid: 1, players: lobby.players.map((p, i) => ({ ...p, role: i ? 'hero' : 'director' })) }, 1);
	assert.equal(node('lobby-pve-mode').hidden, true, 'Horde hides the map with the PvE mode block');

	const pool = mirePoolAt(3, 1) ?? mirePoolAt(4, 1) ?? mirePoolAt(5, 2);
	const game = new Game({ send() {} });
	game.begin({ map: 'mire', players: [] });
	assert.equal(game.map, 'mire');
	assert.equal(game.moveMulAt(0, 0), 1, 'dry ground: full speed');
	assert.equal(game.moveMulAt(pool.x, pool.y), MIRE_SLOW, 'a pool slows the predicted hero as the server slows enemies');
	game.begin({ map: 'field', players: [] });
	assert.equal(game.moveMulAt(pool.x, pool.y), 1, 'the field never slows');
	game.begin({ map: 'mire', ruleset: 'horde', players: [] });
	assert.equal(game.map, null, 'Horde keeps its arena');
	game.begin({ players: [] });
	assert.equal(game.moveMulAt(pool.x, pool.y), 1, 'a start without a map is the open field');
	// The drawn pool is exactly the slowing zone: every art pixel is water iff the map slows at its centre.
	const { mirePoolPixels } = await import(pathToFileURL(path.join(tmp, 'map-art.js')));
	let checkedPixels = 0;
	for (const [tx, ty] of [[3, 1], [4, 1], [5, 2], [-4, -3], [7, -6]]) {
		const p = mirePoolAt(tx, ty);
		if (!p) continue;
		const { w, h, px } = mirePoolPixels(p);
		const ox = p.x - w / 4, oy = p.y - h / 4;
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				const water = px[(y * w + x) * 4 + 3] === 255;
				assert.equal(water, mapSpeedAt('mire', ox + (x + 0.5) / 2, oy + (y + 0.5) / 2) < 1, `pool ${tx},${ty} pixel ${x},${y}`);
				checkedPixels++;
			}
		}
	}
	assert.ok(checkedPixels > 100000, `${checkedPixels} art pixels compared`);
	console.log('map client: picker for host/guest/countdown/Daily/Horde, click, prediction on mire and field, drawn pool = slowing zone: OK');
} finally {
	if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument); else delete globalThis.document;
	if (oldObserver) Object.defineProperty(globalThis, 'ResizeObserver', oldObserver); else delete globalThis.ResizeObserver;
	fs.rmSync(tmp, { recursive: true, force: true });
}
