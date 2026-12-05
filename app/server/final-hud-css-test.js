import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #189: the finale and boss HUD on phones. The boss bar is placed by ui.js under the HUD parts it crosses (or in
// the gap beside the slot column), the mode line keeps one line, landscape packs the centre lines into rows within a
// third of the height, toasts keep off the bar. Desktop only moves the bar down from its place. The browser check is
// pm/final-hud-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
// ui.js: placement on layout changes only, phones may lift the bar and narrow it, desktop keeps the centred bar.
assert.match(ui, /this\.placeBoss\(!!boss\);/, 'placed on every HUD update');
assert.match(ui, /new ResizeObserver\(\(\) => \{ this\.bossDirty = true; \}\)/, 'reads layout on resize only');
assert.match(ui, /if \(this\.bossPlaced === box\.className && !this\.bossDirty && now - this\.bossAt < 1000\) return;/, 'cached between changes');
assert.match(ui, /min = phone \? 18 : own\.top/, 'desktop bar never rises');
assert.match(ui, /i === 0 \|\| \(phone && o\.x1 - o\.x0 >= Math\.min\(own\.width, 150\)\)/, 'narrow bar on phones only');
assert.match(ui, /root\.style\.setProperty\('--hud-boss-bottom'/, 'toasts know the bar');
assert.match(ui, /el\('span', 'hud-mode-name', text\.slice\(0, cut\)\), el\('span', 'hud-mode-len', text\.slice\(cut\)\)/, 'run length apart');
// CSS: portrait mode line on one line, landscape rows, toasts below the bar or at the bottom edge.
assert.match(css, /@media \(max-width: 380px\) and \(min-height: 501px\) \{ \.hud-mode-len \{ display: none; \} \}/);
assert.match(css, /\.hud-mode \{ white-space: nowrap; overflow: hidden; text-overflow: ellipsis; \}/);
assert.match(css, /body:has\(#hud-boss:not\(\[hidden\]\)\) \.toasts:not\(\[data-lines\]\) \{ top: max\(132px, calc\(var\(--hud-boss-bottom, 0px\) \+ 6px\)\); \}/);
assert.match(css, /body:has\(#hud-boss:not\(\[hidden\]\)\) \.toast:nth-last-child\(n\+2\) \{ display: none; \}/);
assert.match(css, /body:has\(#hud-boss:not\(\[hidden\]\)\) \.toasts \{\s*top: auto; bottom: calc\(/, 'landscape: toasts at the bottom edge');
const landscape = [...css.matchAll(/@media \(max-height: 500px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
assert.match(landscape, /\.hud-center \{ display: grid; grid-template-columns: auto auto;/, 'landscape: centre rows');
assert.match(landscape, /\.hud-center > \.hud-kills \{ grid-column: 2; grid-row: 1;/, 'kills beside the clock');
assert.match(landscape, /\.hud-center > #hud-peak \{ grid-column: 2; grid-row: 2;/, 'dawn plate beside the mode');
assert.match(landscape, /\.hud-boss \{ display: flex; align-items: center; gap: 8px; \}/, 'boss name beside the bar');
assert.match(css, /#hud-support \{ padding-left: 46px; \}/, 'support line right of the sound button');
// Desktop: the base boss bar rules are untouched.
assert.match(css, /\.hud-boss \{ position: absolute; top: 92px; left: 50%; transform: translateX\(-50%\); width: min\(480px, 80vw\);/);
assert.match(css, /\.hud-boss\.fin \{ top: 112px; \}/);
console.log('Final HUD CSS: boss bar placed off the HUD lines, one-line mode, landscape within a third, toasts off the bar: OK');
