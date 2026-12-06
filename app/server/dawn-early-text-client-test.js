import assert from 'node:assert/strict';
import fs from 'node:fs';

// #265: the results of a slain Lord say how early the dawn came — never «на 00:00 раньше срока» when he fell less than
// a second before it. #294: the tile and «раньше срока» add up to the run's length for any time. Loads the actual ui.js (its /shared imports pointed at the files, the DOM-bound imports dropped).
const gameSource = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const gameUrl = 'data:text/javascript;base64,' + Buffer.from(gameSource).toString('base64');
const uiSource = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href)
	.replace("import { drawHeroPreview } from './render.js';", '')
	.replace("import { sprites } from './sprites.js';", '')
	.replace("import { renderResults } from './results.js';", '')
	.replace("'./game.js'", JSON.stringify(gameUrl));
const { dawnEarly } = await import('data:text/javascript;base64,' + Buffer.from(uiSource).toString('base64'));
const L = 900;
assert.equal(dawnEarly(L - 0.6, L), 'рассвет наступил за секунду до срока', 'less than a second: no «00:00»');
assert.equal(dawnEarly(L - 3.5, L), 'рассвет наступил на 00:04 раньше срока', 'counted from the tile (14:56), not rounded down apart');
assert.equal(dawnEarly(L - 3, L), 'рассвет наступил на 00:03 раньше срока', 'whole seconds as they are');
assert.equal(dawnEarly(L - 1, L), 'рассвет наступил за секунду до срока', 'one second, said in words');
assert.equal(dawnEarly(L, L), 'рассвет наступил', 'at the dawn itself');
assert.equal(dawnEarly(L + 0.2, L), 'рассвет наступил', 'a late tick');
// #294: 880.7 s of 900 — the tile «14:40 из 15:00» and the header «на 00:20 раньше срока» add up to 15:00, not 14:59.
assert.equal(dawnEarly(880.7, L), 'рассвет наступил на 00:20 раньше срока', 'the playtest case');
const { runClock } = await import('../public/shared/run-clock.js');
const sec = (mmss) => +mmss.slice(0, 2) * 60 + +mmss.slice(3);
for (const len of [900, 600, 300]) {
	for (let t = len - 125; t <= len + 0.1; t += 0.037) {
		const text = dawnEarly(t, len), tile = sec(runClock(t, len));
		const early = text === 'рассвет наступил' ? 0 : text.includes('за секунду') ? 1 : sec(text.match(/на (\d\d:\d\d) раньше/)[1]);
		assert.equal(tile + early, len, `${t.toFixed(3)} of ${len}: «${runClock(t, len)}» + «${text}»`);
		assert.ok(!text.includes('00:00'), `${t}: never «00:00»`);
	}
}
const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
assert.ok(ui.includes('${dawnEarly(msg.time, len)}') && !/рассвет наступил на \$\{fmtTime\(len/.test(ui), 'the results line uses it with the tile\'s clock');
console.log('#265/#294 dawn early text: never «00:00», «за секунду до срока» kept, tile + early = the run length: OK');
