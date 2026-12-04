import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #128: on a phone (narrow or short screen) event toasts are compact, at most the two newest, clamped to three
// lines and placed above the hero; desktop keeps four full toasts at the top. The browser check is
// pm/phone-toasts-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const phone = css.match(/@media \(max-width: 560px\), \(max-height: 500px\) \{([\s\S]*?)\n\}/)?.[1];
assert.ok(phone, 'phone toast block');
assert.match(phone, /\.toast:nth-last-child\(n\+3\) \{ display: none; \}/, 'two newest toasts');
assert.match(phone, /\.toast \{[^}]*-webkit-line-clamp: 3;[^}]*line-clamp: 3;[^}]*overflow: hidden;/, 'three lines');
assert.match(phone, /\.toast \{[^}]*font-size: 0\.78rem;/, 'compact text');
assert.match(css, /@media \(max-width: 560px\) and \(min-height: 501px\) \{ \.toasts \{ top: 128px; \} \}/, 'portrait below the HUD');
assert.match(css, /@media \(max-height: 500px\) \{ \.toasts \{ top: 64px; \} \}/, 'landscape under the timer');
// Desktop: the base rule is untouched and ui.js still keeps four toasts.
assert.match(css, /\.toasts \{\s*position: fixed; top: 56px;/);
assert.match(fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8'), /box\.children\.length > 4/);
console.log('Phone toasts CSS: two newest, three lines, compact, below the HUD; desktop unchanged: OK');
