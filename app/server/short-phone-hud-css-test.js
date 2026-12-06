import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #193: on a short portrait phone (320×568, 375×667) the dash, the item and the command row sit at the bottom
// edge left of the minimap (as on a landscape phone), so 120 px around the hero stay free; the item is a 48 px glyph
// there and keeps its name in aria-label; the downed panel stays above the moved row. Other sizes keep their places.
// The browser check is pm/touch-controls-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const QUERY = '(max-width: 560px) and (orientation: portrait) and (max-height: 720px)';
const at = css.indexOf(`@media ${QUERY} {`);
assert.ok(at > 0, 'short portrait block');
assert.ok(at > css.indexOf('@media (max-width: 480px) and (max-height: 599px) {'), 'after the narrow downed-panel rule');
const block = css.slice(at, css.indexOf('\n}', at));
assert.match(block, /\.hud-dash \{ right: calc\(max\(8px, env\(safe-area-inset-right\)\) \+ var\(--minimap\) \+ 12px\); bottom: calc\(max\(6px, env\(safe-area-inset-bottom\)\) \+ 26px\); \}/);
assert.match(block, /\.hud-marks \{ right: calc\(max\(8px, env\(safe-area-inset-right\)\) \+ var\(--minimap\) \+ 12px\); bottom: calc\(max\(6px, env\(safe-area-inset-bottom\)\) \+ 90px\); \}/);
assert.match(block, /\.hud-item \{ min-width: 48px; width: 48px; max-width: 48px;[^}]*overflow: hidden; \}/);
assert.match(block, /#hud:has\(#hud-marks:not\(\[hidden\]\)\) \.hud-down \{ bottom: calc\(max\(6px, env\(safe-area-inset-bottom\)\) \+ 150px\); \}/);
// main.js: the same query, a glyph label there, the full name for screen readers everywhere.
assert.ok(main.includes(`const shortPortrait = matchMedia('${QUERY}');`), 'main.js uses the CSS query');
assert.match(main, /const compact = shortPortrait\.matches \|\| shortLandscape\.matches;\s*const label = compact \? \(left \? `\$\{R\.icon\} \$\{left\}` : R\.icon\)/);
assert.match(main, /const \{ disabled, aria: accessible \} = itemButtonState\(R\.name, left,/);
// Other sizes: the base places and the landscape block are untouched.
assert.match(css, /--dash-bottom: max\(120px,/);
assert.match(css, /\.hud-dash \{ position: fixed; right: max\(20px, env\(safe-area-inset-right\)\); bottom: var\(--dash-bottom\);/);
assert.match(css, /\.hud-marks \{ position: fixed; right: max\(20px, env\(safe-area-inset-right\)\); bottom: calc\(var\(--dash-bottom\) \+ 64px\);/);
assert.match(css, /\.hud-item \{ right: calc\(max\(20px, env\(safe-area-inset-right\)\) \+ 116px\); max-width: 150px;/);
console.log('Short portrait HUD CSS: dash, item and marks at the bottom edge left of the minimap on 320×568 and 375×667: OK');
