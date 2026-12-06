// #229: the results header and the time tile (and the chat text and PNG card) take the time from one clock, so they never
// differ by a second: «Продержались 14:19 из 15:00» and «14:19 из 15:00». Runs the production results.js; only
// browser-root import URLs and the DOM are adapted. The browser check is pm/results-clock-browser.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runClock } from '../public/shared/run-clock.js';

// The clock: rounded down (never more than was held), capped by the run length (a tick past the dawn is still 15:00).
for (const [t, len, want] of [[859.6, 900, '14:19'], [859.4, 900, '14:19'], [559.6, 900, '09:19'], [900, 900, '15:00'], [900.03, 900, '15:00'],
	[900.1, 900, '15:00'], [899.9, 900, '14:59'], [0, 900, '00:00'], [59.9, undefined, '00:59'], [-3, undefined, '00:00'], [3725, undefined, '62:05']]) {
	assert.equal(runClock(t, len), want, `${t} of ${len}`);
}
for (let t = 900; t <= 900 + 1 / 30; t += 1 / 300) assert.equal(runClock(t, 900), '15:00');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'results-clock-'));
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
	const { renderResults, cardText } = await import(pathToFileURL(path.join(tmp, 'results.js')));
	const { fmtTime } = await import(pathToFileURL(path.join(tmp, 'ui.js'))).catch(() => ({}));
	const player = { pid: 1, name: 'Вера', hero: 'witch', kills: 10, dmg: 1000, lord: 0, weapons: [], dpm: [], hpm: [], state: 'alive', downs: 0, lifted: 0, revives: 0 };
	const card = (time, win) => ({ id: 'R1', mode: 'night', len: 900, players: [player], win, time, kills: 10, group: {}, awards: [] });
	for (const [time, win, want, not] of [[859.6, false, '14:19 из 15:00', '14:20'], [559.6, false, '09:19 из 15:00', '9:20'], [900.03, true, '15:00 из 15:00', '15:01'], [900, true, '15:00 из 15:00', '14:59']]) {
		const root = new Node();
		renderResults(root, card(time, win), 1);
		const tile = root.textContent.replace(/\s+/g, ' ');
		const [held, of] = want.split(' из ');
		assert.ok(tile.includes(`${held} из ${of}`), `tile ${time}: ${want} in ${tile}`);
		assert.ok(!tile.includes(not), `tile ${time}: not ${not}`);
		const text = cardText(card(time, win));
		assert.ok(text.includes(want), `chat text ${time}: ${want}`);
		assert.ok(!text.includes(not), `chat text ${time}: not ${not}`);
		// The header line of ui.js builds the same «X из Y» with the same clock.
		assert.equal(`${runClock(time, 900)} из ${runClock(900)}`, want);
		if (fmtTime) assert.equal(fmtTime(time), runClock(time), 'fmtTime is the run clock');
	}
	console.log('#229 results clock: header, tile and chat text show the same time: OK');
} finally {
	if (oldDocument) Object.defineProperty(globalThis, 'document', oldDocument); else delete globalThis.document;
	if (oldObserver) Object.defineProperty(globalThis, 'ResizeObserver', oldObserver); else delete globalThis.ResizeObserver;
	fs.rmSync(tmp, { recursive: true, force: true });
}

// Source guards: one clock everywhere on the results screen.
const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
const results = fs.readFileSync(new URL('../public/js/results.js', import.meta.url), 'utf8');
assert.match(ui, /import \{ runClock(, runEarly)? \} from '\/shared\/run-clock\.js';/);
assert.match(ui, /export function fmtTime\(sec\) \{ return runClock\(sec\); \}/);
assert.match(ui, /\$\{msg\.win \? 'Вы продержались' : 'Продержались'\} \$\{runClock\(msg\.time, len\)\} из \$\{runClock\(len\)\}/);
assert.match(results, /import \{ runClock \} from '\/shared\/run-clock\.js';/);
assert.doesNotMatch(results, /mmss/, 'no second clock in results.js');
assert.match(results, /bigTile\(box, runClock\(c\.time \|\| 0, len\), `из \$\{runClock\(len\)\}`\);/);
