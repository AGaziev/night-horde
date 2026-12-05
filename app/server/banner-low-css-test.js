import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #249: on a very short landscape (568×320) the big banner stands in the band under the centre HUD lines and the
// boss bar, right of the slot rows reaching into it (ui.js placeBanner), smaller and without the zoom; every other
// screen keeps the banner in the middle as before. The browser check is pm/banner-low-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
// The base banner and its animation are unchanged.
assert.match(css, /\.banner \{\s*position: absolute; top: 34%; left: 50%; transform: translate\(-50%, -50%\);\s*font-size: clamp\(1\.4rem, 6vw, 2\.6rem\);/);
assert.match(css, /@keyframes banner \{\s*0% \{ opacity: 0; transform: translate\(-50%, -50%\) scale\(1\.6\); \}/);
// Only below 361 px of height.
const low = [...css.matchAll(/@media \(max-height: 360px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
assert.match(low, /\.banner \{ transform: none; width: auto; max-width: none; font-size: 1rem; line-height: 1\.15; animation-name: banner-low; \}/);
assert.match(low, /\.banner-gold \{ font-size: 1\.15rem; \}/);
assert.match(low, /\.banner-report \{ font-size: 0\.85rem; \}/);
assert.match(css, /@keyframes banner-low \{\s*0% \{ opacity: 0; \}/);
assert.doesNotMatch(css.match(/@keyframes banner-low \{[\s\S]*?\n\}/)[0], /transform/, 'no zoom on the short screen');
// ui.js places it on the same media and clears the place elsewhere.
assert.match(ui, /const LOW_BANNER = '\(max-height: 360px\)';/);
assert.match(ui, /b\.style\.left = b\.style\.top = b\.style\.width = '';\s*if \(typeof globalThis\.matchMedia !== 'function' \|\| !matchMedia\(LOW_BANNER\)\.matches/);
assert.match(ui, /this\.placeBanner\(b\);/);
console.log('Low banner CSS: under the HUD lines and right of the slots on 568×320, unchanged elsewhere: OK');
