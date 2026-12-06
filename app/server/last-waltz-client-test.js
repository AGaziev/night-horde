import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FINALE } from '../public/shared/content.js';

// #264: the client names «Последний вальс» when it begins and says why the Lord stands at 1% the first time the kill
// floor holds a blow back. The server's fx reach the UI through the actual game.js; main.js shows them as toasts (the
// banner is Midnight's, which comes with the waltz).
const file = new URL('../public/js/game.js', import.meta.url);
const source = fs.readFileSync(file, 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const events = [];
const g = new Game({ send() {} }); g.me = 1;
g.onEvent = (...a) => events.push(a);
g.begin({ players: [{ pid: 1, hero: 'knight', name: 'One', x: 0, y: 0 }] });
g.effect(['lastw']);
g.effect(['lfloor']);
assert.deepEqual(events.map((e) => e[0]), ['lastw', 'lfloor'], 'both reach the UI');

const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const body = (k) => main.slice(main.indexOf(`case '${k}':`), main.indexOf('break;', main.indexOf(`case '${k}':`)));
assert.ok(body('lastw').includes("ui.toast('Выстойте «Последний вальс» и добейте', 'info')"), 'the waltz is named');
assert.ok(body('lfloor').includes('${Math.round(FINALE.killFloor * 100)}% добьёте после «Последнего вальса»'), 'the floor explained');
// PR #284 review: on 320×568 a toast is one line of ~268 px (0.78rem); both fit it whole (measured 249 and 248 px).
for (const t of ['Выстойте «Последний вальс» и добейте', '1% добьёте после «Последнего вальса»']) assert.ok(t.length <= 36, `one line on 320: ${t}`);
assert.ok(!body('lastw').includes('ui.banner') && !body('lfloor').includes('ui.banner'), 'toasts: Midnight keeps the banner');
assert.equal(Math.round(FINALE.killFloor * 100), 1, 'the floor reads as 1%');
console.log('#264 «Последний вальс» named and the 1% floor explained on the client: OK');
