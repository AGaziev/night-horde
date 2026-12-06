import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #288: on the results screen on a phone the sound buttons and the network line have the same strip at the bottom
// edge as in the lobby (#194): the screen's bottom border in the dim colour, its content clipped above the buttons.
// Only while the results screen is shown and only on a phone. The browser check is pm/results-floats-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const OVER = 'body:has(#screen-over:not([hidden]))';
const blocks = [...css.matchAll(/@media \(max-width: 560px\), \(max-height: 500px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]);
const block = blocks.find((b) => b.includes(OVER));
assert.ok(block, 'results block on phones');
const esc = OVER.replace(/[()[\]]/g, '\\$&');
assert.match(block, new RegExp(`${esc} #screen-over \\{ border-bottom: calc\\(max\\(6px, env\\(safe-area-inset-bottom\\)\\) \\+ 52px\\) solid rgba\\(5, 6, 10, 0\\.72\\); background-clip: padding-box; padding-bottom: 12px; \\}`), 'the screen ends above the strip');
assert.match(css, /\.screen-dim \{ background: rgba\(5, 6, 10, 0\.72\);/, 'the strip has the dim colour');
assert.match(block, new RegExp(`${esc} \\.snd \\{ top: auto; bottom: max\\(6px, env\\(safe-area-inset-bottom\\)\\); left: auto; right: max\\(6px, env\\(safe-area-inset-right\\)\\); flex-direction: row;`), 'sound in the right corner');
assert.match(block, new RegExp(`${esc} \\.snd-panel \\{ left: auto; right: 0; top: auto; bottom: calc\\(100% \\+ 4px\\); \\}`), 'panel opens upwards');
assert.match(block, new RegExp(`${esc} \\.netinfo \\{ right: calc\\(max\\(6px, env\\(safe-area-inset-right\\)\\) \\+ 96px\\); \\}`), 'network line left of sound');
const outside = css.split(OVER).length - 1, inside = block.split(OVER).length - 1;
assert.equal(outside, inside, 'results rules only on phones');
console.log('Results floats CSS: a strip at the bottom edge of the results screen on phones, desktop unchanged: OK');
