import assert from 'node:assert/strict';
import fs from 'node:fs';

// #265: the results of a slain Lord say how early the dawn came — never «на 00:00 раньше срока» when he fell less than
// a second before it. Loads the actual ui.js (its /shared imports pointed at the files, the DOM-bound imports dropped).
const gameSource = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const gameUrl = 'data:text/javascript;base64,' + Buffer.from(gameSource).toString('base64');
const uiSource = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href)
	.replace("import { drawHeroPreview } from './render.js';", '')
	.replace("import { sprites } from './sprites.js';", '')
	.replace("import { renderResults } from './results.js';", '')
	.replace("'./game.js'", JSON.stringify(gameUrl));
const { dawnEarly } = await import('data:text/javascript;base64,' + Buffer.from(uiSource).toString('base64'));
assert.equal(dawnEarly(0.6), 'рассвет наступил за секунду до срока', 'less than a second: no «00:00»');
assert.equal(dawnEarly(3.5), 'рассвет наступил на 00:03 раньше срока', 'seconds as before');
assert.equal(dawnEarly(0), 'рассвет наступил', 'at the dawn itself');
assert.equal(dawnEarly(-0.2), 'рассвет наступил', 'a late tick');
const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
assert.ok(ui.includes('${dawnEarly(len - msg.time)}') && !/рассвет наступил на \$\{fmtTime/.test(ui.replace(/export function dawnEarly[\s\S]*?\n}\n/, '')), 'the results line uses it');
console.log('#265 dawn early text: «за секунду до срока» under a second, never «00:00»: OK');
