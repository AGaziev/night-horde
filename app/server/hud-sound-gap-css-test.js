import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #250: no row of the left HUD column lies on the sound buttons. On a portrait phone the sound buttons move 8 px
// under a column that reaches 42% of the height (--hud-left-bottom from ui.js placeSound); in landscape the lower rows
// (embers, «Слаженность», the banner) start right of them like «Блок». The browser check is pm/left-column-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
const QUERY = '(max-width: 560px) and (min-height: 501px)';
assert.match(css, /\.snd \{\s*position: fixed; z-index: 25;\s*left: max\(6px, env\(safe-area-inset-left\)\); top: 42%;/, 'base place unchanged');
const rule = `@media ${QUERY} { .snd { top: max(42%, calc(var(--hud-left-bottom, 0px) + 8px)); } }`;
assert.ok(css.includes(rule), 'portrait: under the column');
assert.ok(css.indexOf(rule) < css.indexOf('body:has(#screen-lobby:not([hidden])) .snd {'), 'the lobby strip (#194) still wins');
const landscape = [...css.matchAll(/@media \(max-height: 500px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
assert.match(landscape, /#hud-embers, #hud-syn, \.hud-trophy \{ margin-left: 46px; \}/, 'landscape: lower rows right of the buttons');
assert.match(css, /#hud-support \{ padding-left: 46px; \}/);
assert.ok(ui.includes(`const SOUND_PORTRAIT = '${QUERY}';`), 'ui.js uses the CSS query');
assert.match(ui, /root\.style\.setProperty\('--hud-left-bottom', `\$\{bottom\}px`\)/);
assert.match(ui, /this\.placeSound\(\);\s*this\.placeBoss\(!!boss\);/, 'the sound place before the boss bar');
console.log('HUD sound gap CSS: sound buttons under a long left column on portrait phones, lower rows right of them in landscape: OK');
