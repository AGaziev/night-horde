import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issues #249, #266: on short and narrow phones (568×320, 844×390, 320×568, 375×667) the big banner stands in the band under the centre HUD lines and the
// boss bar, right of the slot rows reaching into it (ui.js placeBanner), smaller and without the zoom; every other
// screen keeps the banner in the middle as before. The browser check is pm/banner-low-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
// The base banner and its animation are unchanged.
assert.match(css, /\.banner \{\s*position: absolute; top: 34%; left: 50%; transform: translate\(-50%, -50%\);\s*font-size: clamp\(1\.4rem, 6vw, 2\.6rem\);/);
assert.match(css, /@keyframes banner \{\s*0% \{ opacity: 0; transform: translate\(-50%, -50%\) scale\(1\.6\); \}/);
// Only on short and narrow phones (#249, #266): 568×320, 844×390, 320×568, 375×667; not 390×844 or desktop.
const QUERY = '(max-height: 360px), (orientation: landscape) and (min-width: 561px) and (max-width: 1000px) and (max-height: 430px), (orientation: portrait) and (max-width: 380px)';
const at = css.indexOf(`@media ${QUERY} {`);
assert.ok(at > 0, 'low banner block');
const low = css.slice(at, css.indexOf('\n}', at));
assert.match(low, /\.banner \{ transform: none; width: auto; max-width: none; font-size: 1rem; line-height: 1\.15; animation-name: banner-low; overflow-wrap: anywhere; \}/);
assert.match(low, /\.banner-gold \{ font-size: 1\.15rem; \}/);
assert.match(low, /\.banner-report \{ font-size: 0\.85rem; \}/);
assert.match(css, /@media \(orientation: landscape\) and \(min-width: 700px\) and \(max-width: 1000px\) and \(max-height: 430px\) \{\s*\.banner \{ font-size: clamp\(1rem, 2\.4vw, 1\.25rem\); \}/, 'a larger line on 844×390');
assert.match(css, /@keyframes banner-low \{\s*0% \{ opacity: 0; \}/);
assert.doesNotMatch(css.match(/@keyframes banner-low \{[\s\S]*?\n\}/)[0], /transform/, 'no zoom on the short screen');
// ui.js places it on the same media and clears the place elsewhere.
assert.ok(ui.includes(`const LOW_BANNER = '${QUERY}';`), 'ui.js uses the CSS query');
assert.match(ui, /hits\.every\(\(r\) => r\.bottom \+ 4 <= v \|\| r\.top >= v \+ h \+ 4\)/, 'the first free band');
assert.match(ui, /b\.style\.left = b\.style\.top = b\.style\.width = '';\s*if \(typeof globalThis\.matchMedia !== 'function' \|\| !matchMedia\(LOW_BANNER\)\.matches/);
assert.match(ui, /this\.placeBanner\(b\);/);
console.log('Low banner CSS: under the HUD lines and right of the slots on short and narrow phones, unchanged on 390×844 and desktop: OK');
