// #196: the lost finale on the results screen speaks to one hero in solo and to the group otherwise.
// Runs the production results.js; only browser-root import URLs and the DOM are adapted. node server/results-solo-finale-client-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'results-solo-'));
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
	const player = (pid, name) => ({ pid, name, hero: 'witch', kills: 10, dmg: 1000, lord: 500, weapons: [], dpm: [], hpm: [], state: 'dead', downs: 1, lifted: 0, revives: 0 });
	const fin = { grade: 0, sec: 20.3, hpLeft: 0.73 };
	const lead = (players) => {
		const root = new Node();
		renderResults(root, { id: 'R1', mode: 'night', players, win: false, time: 900, kills: 10, group: {}, awards: [], fin }, 1);
		return root.textContent;
	};
	const solo = lead([player(1, 'Вера')]);
	assert.match(solo, /Вы пали на 20-й секунде боя — снято 27%/, 'solo: one hero');
	assert.doesNotMatch(solo, /Группа пала/, 'solo: no group');
	assert.match(lead([player(1, 'Вера'), player(2, 'Олег')]), /Группа пала на 20-й секунде боя — снято 27%/, 'group: as before');
	console.log('#196 solo finale lead: solo «Вы пали», group «Группа пала»: OK');
} finally {
	if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument); else delete globalThis.document;
	if (oldObserver) Object.defineProperty(globalThis, 'ResizeObserver', oldObserver); else delete globalThis.ResizeObserver;
	fs.rmSync(tmp, { recursive: true, force: true });
}
