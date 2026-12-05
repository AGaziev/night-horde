import assert from 'node:assert/strict';
import fs from 'node:fs';
import { itemButtonState } from '../public/js/item-button.js';

// Issue #227: while the active item cannot be used (an open choice, a fallen hero, the pause) the name for assistive
// tech says why, instead of «можно применить». Availability is the same as before; the visible label is untouched.
// The browser check is pm/item-button-browser.mjs.
const name = 'Боевой рог';
assert.equal(itemButtonState(name, 0, {}, false).aria, 'Боевой рог: можно применить, клавиша F');
assert.equal(itemButtonState(name, 0, {}, true).aria, 'Боевой рог: можно применить');
assert.equal(itemButtonState(name, 5, {}, true).aria, 'Боевой рог, перезарядка 5 с');
assert.equal(itemButtonState(name, 0, { offer: true }, false).aria, 'Боевой рог: недоступно, пока открыт выбор');
assert.equal(itemButtonState(name, 5, { offer: true }, true).aria, 'Боевой рог: недоступно, пока открыт выбор; перезарядка 5 с');
assert.equal(itemButtonState(name, 0, { alive: false }, false).aria, 'Боевой рог: недоступно, пока герой не поднят');
assert.equal(itemButtonState(name, 0, { frozen: true }, true).aria, 'Боевой рог: недоступно, пока игра на паузе');
// In solo the server freezes the run for the choice: the choice is named, not the pause.
assert.equal(itemButtonState(name, 0, { offer: true, frozen: true }).reason, 'offer');
assert.equal(itemButtonState(name, 0, { alive: false, offer: true, frozen: true }).reason, 'down');
// Every combination: availability as the old formula, a disabled button never «можно применить» and never names F.
for (const alive of [true, false]) for (const offer of [false, true]) for (const frozen of [false, true]) for (const left of [0, 5]) for (const touch of [false, true]) {
	const s = itemButtonState(name, left, { alive, offer, frozen }, touch);
	assert.equal(s.disabled, !alive || frozen || offer || left > 0, JSON.stringify({ alive, offer, frozen, left }));
	assert.ok(s.aria.startsWith(name), 'the name first');
	if (s.disabled) assert.doesNotMatch(s.aria, /можно применить|клавиша|\bF\b/);
	assert.equal(s.reason === null, alive && !offer && !frozen);
}
// main.js takes both from it; the visible label is built as before.
const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
assert.match(main, /import \{ itemButtonState \} from '\.\/item-button\.js';/);
assert.match(main, /const \{ disabled, aria: accessible \} = itemButtonState\(R\.name, left, \{ alive: game\.isAlive\(\), offer: !!game\.offer, frozen: !!game\.frozen \}, touchOnly\.matches\);/);
const item = main.slice(main.indexOf('function updateItemButton() {'), main.indexOf('\n}\n', main.indexOf('function updateItemButton() {')));
assert.doesNotMatch(item, /const disabled =|const accessible =/, 'no second formula');
assert.match(main, /if \(btn\.getAttribute\('aria-label'\) !== accessible\) btn\.setAttribute\('aria-label', accessible\);/);
assert.match(main, /: left \? `\$\{R\.icon\} \$\{R\.name\} · \$\{left\}` : `\$\{R\.icon\} \$\{R\.name\}\$\{key\}`;/, 'visible label unchanged');
console.log('Item button: the name for assistive tech says why a disabled item cannot be used: OK');
