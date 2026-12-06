import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #256 (and #239): on a landscape phone the field around the hero stays free. The command row is at the
// bottom-left edge beside the chat button (44 px buttons), the dash at the bottom-right left of the minimap, the item a
// 48 px glyph over the dash; the downed panel stands between them, off the row; toasts at the bottom edge start right
// of the row; on a very short landscape (568×320) the minimap is 76 px and the dash 44 px tall. Portrait and desktop
// keep their places. The browser check is pm/touch-controls-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const landscape = [...css.matchAll(/@media \(max-height: 500px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
assert.match(landscape, /\.hud-dash \{ right: calc\(max\(8px, env\(safe-area-inset-right\)\) \+ var\(--minimap\) \+ 12px\); bottom: calc\(max\(6px, env\(safe-area-inset-bottom\)\) \+ 20px\); \}/);
assert.match(landscape, /\.hud-marks \{ right: auto; left: calc\(max\(6px, env\(safe-area-inset-left\)\) \+ 50px\); bottom: max\(6px, env\(safe-area-inset-bottom\)\); \}/, 'row at the bottom-left edge');
assert.match(landscape, /\.hud-mark \{ width: 44px; min-height: 44px; \}/, '44 px targets');
assert.match(landscape, /\.hud-item \{ right: calc\(max\(8px, env\(safe-area-inset-right\)\) \+ var\(--minimap\) \+ 12px\); bottom: calc\(max\(6px, env\(safe-area-inset-bottom\)\) \+ 90px\); min-width: 48px; width: 48px;/, 'item over the dash');
assert.match(landscape, /\.hud-down, #hud:has\(#hud-marks:not\(\[hidden\]\)\) \.hud-down \{\s*left: calc\(max\(6px, env\(safe-area-inset-left\)\) \+ 50px\); right: calc\(max\(8px, env\(safe-area-inset-right\)\) \+ var\(--minimap\) \+ 68px\);\s*bottom: calc\(22% \+ 8px\); transform: none;/, 'downed panel between');
// #287: the newest toast above the command row in two lines; beside the row only while the downed panel holds the strip.
assert.match(landscape, /body:has\(#hud-marks:not\(\[hidden\]\)\):has\(#hud-boss:not\(\[hidden\]\)\) \.toasts \{ bottom: calc\(max\(6px, env\(safe-area-inset-bottom\)\) \+ 56px\); \}/, 'toasts above the row');
assert.match(landscape, /:has\(#hud-boss:not\(\[hidden\]\)\) \.toast \{ display: -webkit-box; white-space: normal; -webkit-line-clamp: 2; line-clamp: 2; \}/, 'two lines');
assert.match(landscape, /:has\(#hud-boss:not\(\[hidden\]\)\) \.toast:nth-last-child\(n\+2\) \{ display: none; \}/, 'the newest one');
assert.match(landscape, /:has\(#hud-down:not\(\[hidden\]\)\):has\(#hud-boss:not\(\[hidden\]\)\) \.toasts \{\s*left: calc\(max\(6px, env\(safe-area-inset-left\)\) \+ 202px\);/, 'beside the row while down');
const short = [...css.matchAll(/@media \(max-height: 340px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
assert.match(short, /:root \{ --minimap: 76px; \}/);
assert.match(short, /\.hud-dash \{ min-height: 44px; \}/);
// main.js: the item glyph in landscape, its place from CSS (no inline right there).
assert.match(main, /const shortLandscape = matchMedia\('\(max-height: 500px\)'\);/);
assert.match(main, /const right = dash\.width && !shortLandscape\.matches \?/);
// Base places for desktop are unchanged.
assert.match(css, /\.hud-dash \{ position: fixed; right: max\(20px, env\(safe-area-inset-right\)\); bottom: var\(--dash-bottom\);/);
assert.match(css, /\.hud-marks \{ position: fixed; right: max\(20px, env\(safe-area-inset-right\)\); bottom: calc\(var\(--dash-bottom\) \+ 64px\);/);
console.log('Landscape controls CSS: row at the bottom-left, dash and item at the bottom-right, the field around the hero free: OK');
