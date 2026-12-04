import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #128: on a phone (narrow or short screen) event toasts are compact, at most the two newest, clamped to three
// lines and placed above the hero (in landscape side by side in one row); desktop keeps four full toasts at the top. The browser check is
// pm/phone-toasts-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const phone = css.match(/@media \(max-width: 560px\), \(max-height: 500px\) \{([\s\S]*?)\n\}/)?.[1];
assert.ok(phone, 'phone toast block');
assert.match(phone, /\.toast:nth-last-child\(n\+3\) \{ display: none; \}/, 'two newest toasts');
assert.match(phone, /\.toast \{[^}]*-webkit-line-clamp: 3;[^}]*line-clamp: 3;[^}]*overflow: hidden;/, 'three lines');
assert.match(phone, /\.toast \{[^}]*font-size: 0\.78rem;/, 'compact text');
// A clamped line must not peek out under the last one: the spacing is a transparent border, not padding.
assert.match(phone, /\.toast \{ padding: 0; border: solid transparent; border-width: 6px 10px;/, 'clamp without a peeking line');
assert.match(phone, /\.toast\.info \{ border-color: transparent;/, 'info toasts keep the thin frame');
assert.match(css, /@media \(max-height: 360px\) \{[^@]*\.toast \{ display: block; white-space: nowrap; text-overflow: ellipsis;/, 'very short landscape: one line');
assert.match(css, /@media \(max-width: 560px\) and \(min-height: 501px\) \{ \.toasts \{ top: 128px; \} \}/, 'portrait below the HUD');
assert.match(css, /@media \(max-width: 560px\) and \(min-height: 501px\) and \(max-height: 620px\) \{ \.toast \{ -webkit-line-clamp: 2; line-clamp: 2; \} \}/, 'short portrait: two lines');
const landscape = css.match(/@media \(max-height: 500px\) \{([\s\S]*?)\n\}/)?.[1] ?? '';
assert.match(landscape, /\.toasts \{ top: 64px; flex-direction: row;[^}]*width: min\(540px, calc\(100vw - 300px\)\);/, 'landscape: one row under the timer');
assert.match(landscape, /\.toast \{ flex: 1 1 0; min-width: 0; max-width: 300px; \}/, 'landscape: toasts side by side');
// Desktop: the base rule is untouched and ui.js still keeps four toasts.
assert.match(css, /\.toasts \{\s*position: fixed; top: 56px;/);
assert.match(fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8'), /box\.children\.length > 4/);
console.log('Phone toasts CSS: two newest, three lines, compact, below the HUD; desktop unchanged: OK');
