// #181: render the real results tab with historical [symbol, name, uses] rows.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { RELICS } from '../public/shared/content.js';
import { iconCell, iconCellStyle } from '../public/shared/icon-atlas.js';

const source = fs.readFileSync(new URL('../public/js/results.js', import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href)
	.replace("import { sprites } from './sprites.js';", 'const sprites = { ready: false };');
const { renderResults } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

class Node {
	children = [];
	style = { setProperty() {} };
	dataset = {};
	classList = { toggle() {} };
	set textContent(v) { this.children = [String(v)]; }
	get textContent() { return this.children.map((c) => c.textContent ?? c).join(''); }
	appendChild(n) { this.children.push(n); return n; }
	append(...nodes) { this.children.push(...nodes); }
	replaceChildren(...nodes) { this.children = nodes; }
	setAttribute(k, v) { this[k] = v; }
	addEventListener() {}
	all(cls) { return this.children.flatMap((n) => typeof n === 'string' ? [] : n.className === cls ? [n] : n.all(cls)); }
}

test('results use the atlas only for unambiguous exact matches and keep the original text', () => {
	const old = globalThis.document, observer = globalThis.ResizeObserver;
	globalThis.document = { createElement: () => new Node(), createTextNode: String };
	globalThis.ResizeObserver = class { observe() {} disconnect() {} };
	try {
		const root = new Node();
		const render = (items) => renderResults(root, { id: 'history', mode: 'night', players: [{ pid: 1, weapons: [], items }] }, 1);
		const ids = Object.keys(RELICS);
		const items = ids.map((id) => [RELICS[id].icon, RELICS[id].name, id === 'horn' ? 2 : 0]);
		items.push(['?', RELICS.horn.name, 1], [RELICS.horn.icon, 'Прежнее имя', 0]);
		render(items);
		const row = root.all('res-note').find((n) => n.textContent.includes('Боевой рог'));
		assert.equal(row.textContent, items.map(([i, n, k]) => i + ' ' + n + (k ? ' ×' + k : '')).join(' · '));
		const icons = row.all('px-atlas');
		assert.equal(icons.length, ids.length);
		for (const [k, id] of ids.entries()) {
			assert.equal(icons[k].textContent, RELICS[id].icon);
			assert.equal(icons[k].style.backgroundPosition, iconCellStyle(iconCell('item', id)).backgroundPosition);
		}
		RELICS.legacyHorn = { ...RELICS.horn };
		render([[RELICS.horn.icon, RELICS.horn.name, 2]]);
		assert.equal(root.all('px-atlas').length, 0, 'an ambiguous pair keeps its symbol');
		assert.ok(root.textContent.includes('📯 Боевой рог ×2'));
		render([]);
		assert.ok(!root.textContent.includes('Предметы'));
	} finally {
		delete RELICS.legacyHorn;
		globalThis.document = old;
		globalThis.ResizeObserver = observer;
	}
});
