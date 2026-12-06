import assert from 'node:assert/strict';
import fs from 'node:fs';

// #310: on a short landscape phone a downed hero's newest toast keeps the 148 px column beside the command row (the
// downed panel holds the strip above it) and takes four lines at the bottom edge, so the finale hints read whole and
// still fit under the panel; the living hero's two lines above the row (#287) and the panel itself do not change.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const short = [...css.matchAll(/@media \(max-height: 500px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
const rule = (sel) => {
	const at = short.indexOf(sel);
	assert.ok(at >= 0, `rule for ${sel}`);
	return short.slice(short.indexOf('{', at) + 1, short.indexOf('}', at));
};
const DOWN = 'body:has(#hud-marks:not([hidden])):has(#hud-down:not([hidden])):has(#hud-boss:not([hidden]))';
const ALIVE = 'body:has(#hud-marks:not([hidden])):has(#hud-boss:not([hidden]))';
for (const kind of ['boss', 'peak']) {
	assert.ok(short.includes(DOWN.replace('hud-boss', `hud-${kind}`) + ' .toast'), `the downed toast rule covers #hud-${kind}`);
}
const box = rule(DOWN + ' .toasts {'), toast = rule(DOWN + ' .toast {');
assert.match(box, /left: calc\(max\(6px, env\(safe-area-inset-left\)\) \+ 202px\)/, 'beside the command row');
assert.match(box, /bottom: max\(2px, env\(safe-area-inset-bottom\)\)/, 'at the bottom edge');
assert.match(toast, /border-left-width: 4px; border-right-width: 4px/, 'narrow side frames');
assert.match(toast, /-webkit-line-clamp: 4; line-clamp: 4/, 'four lines');
assert.ok(short.indexOf(DOWN + ' .toast {') > short.indexOf(ALIVE + ' .toast {'), 'after the living hero\'s two-line rule');
assert.match(rule(ALIVE + ' .toast {'), /line-clamp: 2/, 'the living hero keeps two lines (#287)');
assert.match(short, /\.hud-down, #hud:has\(#hud-marks:not\(\[hidden\]\)\) \.hud-down \{[^}]*bottom: calc\(22% \+ 8px\)/, 'the panel stays');
// On 568×320 four lines of 0.74 rem at line-height 1.25 and the 6 px frames fit under the panel's lower edge.
const toastH = 4 * 0.74 * 16 * 1.25 + 12, panelBottom = 0.22 * 320 + 8;
assert.ok(2 + toastH <= panelBottom, `the toast (${toastH} px) fits under the panel (${panelBottom} px from the bottom)`);
for (const t of ['Сердце Владыки открыто — бейте из золотого круга, пока он не взмахнул', 'В островке света помещаются двое — третий гасит свет',
	'Тьма смыкается — арена тесная, держите строй', 'Теперь он бросается рывком — уходите с линии']) {
	assert.ok(main.includes(t), `main.js still says «${t}» (pm/finale-down-toasts-browser.mjs measures it)`);
}
console.log('Finale down toasts CSS: beside the row, four lines at the bottom edge, under the panel; the living hero and the panel unchanged: OK');
