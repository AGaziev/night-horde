import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #191: on desktop (from 1000×501) the toasts stand in a shelf on the right, under the top HUD and the boss bar
// (--hud-rail-top from ui.js): the clock, the mode line, the dawn plate, the outposts and the boss bar stay in view, the
// hero in the centre stays clear. Four full toasts as before, the two newest while the level-up panel is open. Phones
// keep #128. The browser check is pm/desktop-toasts-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
const block = css.match(/@media \(min-width: 1000px\) and \(min-height: 501px\) \{([\s\S]*?)\n\}/)?.[1];
assert.ok(block, 'desktop shelf block');
assert.match(block, /\.toasts \{ top: calc\(var\(--hud-rail-top, 152px\) \+ 8px\); left: auto; right: max\(20px, env\(safe-area-inset-right\)\); transform: none; margin-top: 0; align-items: flex-end; width: min\(420px, calc\(50vw - 120px\)\); \}/);
assert.match(block, /body:has\(#levelup:not\(\[hidden\]\):not\(\.defer\)\) \.toast:nth-last-child\(n\+3\) \{ display: none; \}/);
// ui.js: the same media, the line under the top HUD and the boss bar, read on changes only.
assert.match(ui, /const DESKTOP_RAIL = '\(min-width: 1000px\) and \(min-height: 501px\)';/);
assert.match(ui, /this\.placeBoss\(!!boss\);\s*this\.placeToasts\(\);\s*this\.placeOffer\(false\);\s*this\.placeRail\(\);/);
assert.match(ui, /for \(const n of document\.querySelectorAll\('\.hud-top, #hud-boss'\)\) this\.railObserver\.observe\(n\);/);
assert.match(ui, /root\.style\.setProperty\('--hud-rail-top', `\$\{top\}px`\)/);
// The base rule (#128 phones build on it) and ui.js's four toasts are untouched.
assert.match(css, /\.toasts \{\s*position: fixed; top: 56px; left: 50%; transform: translateX\(-50%\);/);
assert.match(ui, /box\.children\.length > 4/);
console.log('Desktop toasts CSS: a shelf on the right under the top HUD and the boss bar, four full toasts: OK');
