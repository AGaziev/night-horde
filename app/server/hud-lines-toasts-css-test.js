import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #228: on a portrait phone the toasts never lie on the slot rows, «Слаженность» or the support line, however long
// the left column grows, and stay 40 px above the hero's head (#128). ui.js placeToasts measures the HUD and picks a band
// under it at full width or right of the slot column above the support line, with as many toasts and lines as fit.
// The browser check is pm/hud-lines-toasts-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
const body = ui.match(/\n\tplaceToasts\(\) \{([\s\S]*?)\n\t\}\n/)?.[1];
assert.ok(body, 'placeToasts');
assert.match(ui, /this\.placeBoss\(!!boss\);\s*this\.placeToasts\(\);/, 'placed after the boss bar');
assert.match(body, /matchMedia\(SOUND_PORTRAIT\)\.matches \|\| this\.hud\.hidden/, 'portrait phone with the HUD only');
assert.match(body, /removeProperty\(v\)[\s\S]*delete list\.dataset\[k\]/, 'cleared elsewhere');
assert.match(body, /limit = innerHeight \/ 2 - \(matchMedia\('\(max-height: 620px\)'\)\.matches \? 75 : 58\)/, '40 px above the head, above a chat bubble on a short portrait');
assert.match(body, /document\.querySelectorAll\('\.hud-left > \*'\)/, 'slot rows are obstacles');
assert.match(body, /shownBox\(\$\('hud-support'\)\)/, 'the support line is an obstacle');
assert.match(body, /shownBox\(boss, true\)/, 'the boss bar is an obstacle');
assert.match(body, /band\(16, W - 16, false\)/, 'band under the HUD');
assert.match(body, /band\(left, W - 8, true\)/, 'band right of the column');
// #287: the band where one toast reads most wins (a long finale hint whole), then more toasts; under the hero when none
// above reads enough.
assert.doesNotMatch(body, /maxLines/, 'no one-line cap on a short portrait');
assert.match(body, /rank = \(o\) => \[Math\.min\(want, o\.count\), read\(o\), o\.count, -o\.top\]/, 'the toasts on screen first, then what one reads');
assert.match(body, /measureText\(n\.textContent\)\.width \* 1\.25/, 'what the longest toast needs');
assert.match(body, /const read = \(o\) => Math\.min\(ENOUGH, o\.lines \* \(o\.x1 - o\.x0 - 20\)\)/, 'read by one toast');
assert.match(ui, /setTimeout\(\(\) => n\.remove\(\), 3300\);\s*\/\/[^\n]*\n\s*this\.toastsDirty = true; this\.placeToasts\(\);/, 'placed again with a new toast');
assert.match(body, /if \(read\(best\) < ENOUGH \|\| best\.count < want\) \{[\s\S]*const y0 = Math\.max\(innerHeight \/ 2 \+ 36, hint \? hint\.bottom \+ 10 : 0\);[\s\S]*'snd', 'hud-marks', 'hud-dash', 'hud-item', 'hud-down', 'chat-toggle'/, 'under the hero, off the bottom controls');
for (const v of ['--hud-toasts-top', '--hud-toasts-left', '--hud-toasts-width']) assert.ok(body.includes(`'${v}'`), v);
const portrait = [...css.matchAll(/@media \(max-width: 560px\) and \(min-height: 501px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
assert.match(portrait, /#toasts\[data-lines\] \{ margin-top: 0; \}/, 'the band is measured under a notch already');
assert.match(portrait, /#toasts\[data-side\] \{ left: var\(--hud-toasts-left, 8px\); width: var\(--hud-toasts-width, auto\); max-width: none; transform: none;/, 'right of the column');
assert.match(portrait, /#toasts\[data-lines="2"\] \.toast \{ -webkit-line-clamp: 2; line-clamp: 2; \}/);
assert.match(portrait, /#toasts\[data-lines="1"\] \.toast \{ display: block; white-space: nowrap; text-overflow: ellipsis;/);
// The one-line rule shows a toast as a block: the two newest still win over it.
assert.match(portrait, /#toasts\[data-count="1"\] \.toast:nth-last-child\(n\+2\), #toasts\[data-lines\] \.toast:nth-last-child\(n\+3\) \{ display: none; \}/);
// The boss rule is only the fallback before the first placement.
assert.match(css, /body:has\(#hud-boss:not\(\[hidden\]\)\) \.toasts:not\(\[data-lines\]\) \{ top: max\(132px,/);
console.log('HUD lines toasts CSS: portrait toasts in a band off the slot rows, «Слаженность» and the support line: OK');
