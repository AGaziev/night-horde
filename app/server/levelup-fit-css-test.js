import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #190: the level-up panel on small screens. On a phone it is opaque and starts under the HUD lines (the clock,
// the dawn plate and the boss bar stay in view; a banner never shows through the title), on a short screen the two
// actions come right under the title (landscape: beside it) and the panel takes the height under the HUD lines; a panel that still scrolls shows «▾ ещё ниже» until its end. Toasts stay
// under the open panel. Desktop is unchanged. The browser check is pm/levelup-fit-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
const phone = [...css.matchAll(/@media \(max-width: 560px\), \(max-height: 500px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
assert.match(phone, /\.levelup \{ padding: 6px 6px 8px; border-radius: 12px; background: #0a0c16;/, 'opaque panel');
assert.match(phone, /\.levelup\.more::after \{\s*content: '▾ ещё ниже'; position: sticky; bottom: -8px;/, 'scroll cue');
assert.match(css, /body:has\(#levelup:not\(\[hidden\]\):not\(\.defer\)\) \.toasts \{ z-index: 7; \}/, 'toasts under the panel');
const short = css.match(/@media \(max-width: 560px\) and \(max-height: 620px\), \(max-height: 500px\) \{([\s\S]*?)\n\}/)?.[1];
assert.ok(short, 'short screen block');
assert.match(short, /\.levelup-title \{ order: -2;/);
assert.match(short, /\.levelup \.levelup-actions \{ order: -1;[^}]*flex-wrap: nowrap;/, 'actions under the title');
const landscape = [...css.matchAll(/@media \(max-height: 500px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
assert.match(landscape, /\.levelup \{ top: max\(calc\(env\(safe-area-inset-top\) \+ 56px\), var\(--levelup-top, 0px\)\); bottom: max\(4px, env\(safe-area-inset-bottom\)\); max-height: none; \}/, 'landscape: under the HUD lines');
assert.match(css, /@media \(max-width: 560px\) and \(min-height: 501px\) \{\s*\.levelup \{ max-height: calc\(100dvh - max\(80px, var\(--levelup-top, 0px\)\) - var\(--dash-bottom\) - 64px\); \}/, 'portrait: under the HUD lines, above the dash row');
// #398: in a group the dash stays live under the offer, so the panel keeps clear of «Рывок» and the item button: above
// their row below 1080 px, left of the dash column in landscape; Space on a focused card dashes while the run goes on.
assert.match(css, /@media \(max-width: 1080px\) and \(min-height: 501px\) \{\s*\.levelup \{ bottom: calc\(var\(--dash-bottom\) \+ 64px\);/, 'above the dash row');
assert.match(landscape, /\.levelup \{\s*left: max\(6px, env\(safe-area-inset-left\)\); right: calc\(max\(8px, env\(safe-area-inset-right\)\) \+ var\(--minimap\) \+ 124px\);\s*width: auto; transform: none; animation-name: rise-plain;/, 'landscape: left of the dash column');
const main = fs.readFileSync(new URL('../public/js/main.js', import.meta.url), 'utf8');
const input = fs.readFileSync(new URL('../public/js/input.js', import.meta.url), 'utf8');
assert.doesNotMatch(main.match(/const disabled = [^\n]*/)[0], /game\.offer/, 'the dash button is not disabled by an offer');
assert.match(main, /input\.spaceOnCards = \(\) => !game\.frozen && !!game\.offer;/);
assert.match(input, /closest\?\.\('#levelup'\) && !!this\.spaceOnCards\?\.\(\)/, 'Space on a card dashes in a group');
assert.match(landscape, /\.levelup:not\(\[hidden\]\) \{ display: flex; flex-flow: row wrap; align-items: center; column-gap: 10px; align-content: flex-start; \}/, 'landscape: a wrapping row');
assert.match(landscape, /\.levelup > \* \{ flex: 0 0 100%; min-width: 0; \}/);
assert.match(landscape, /\.levelup \.levelup-title \{ flex: 1 1 0; min-width: 0;/);
assert.match(landscape, /\.levelup \.levelup-actions \{ flex: 0 0 auto;/, 'landscape: actions beside the title');
// #248: the scroll cue takes a full-width last row; no grid, where the sticky cue stuck to its cell.
assert.match(landscape, /\.levelup\.more::after \{ flex: 0 0 calc\(100% \+ 12px\); \}/, 'the cue row spans the panel with its side margins');
assert.doesNotMatch(landscape.split('\n').filter((l) => l.includes('.levelup')).join('\n'), /display: grid|grid-column|grid-template-columns/, 'landscape panel is not a grid');
assert.match(landscape, /\.levelup \.card \{ padding: 16px 6px 6px; gap: 2px; \}/, 'landscape: compact cards');
// ui.js: the top line measured on phones only, the cue follows scrolling and size changes.
assert.match(ui, /const PHONE_OFFER = '\(max-width: 560px\), \(max-height: 500px\)';/);
assert.match(ui, /root\.style\.setProperty\('--levelup-top', `\$\{top\}px`\)/);
assert.match(ui, /this\.placeOffer\(true\);\s*this\.levelupMore\(\);/, 'placed when the offer opens');
assert.match(ui, /this\.placeBoss\(!!boss\);\s*this\.placeToasts\(\);\s*this\.placeOffer\(false\);/, 'followed while it stays open');
assert.match(ui, /p\.classList\.toggle\('more', !p\.hidden && p\.scrollTop \+ p\.clientHeight < p\.scrollHeight - 2\);/);
assert.match(ui, /this\.levelup\.addEventListener\('scroll', \(\) => this\.levelupMore\(\), \{ passive: true \}\);/);
assert.match(ui, /this\.levelupResize\.observe\(\$\('levelup-cards'\)\);/);
// Desktop base rule untouched.
assert.match(css, /\.levelup \{\s*position: fixed;\s*left: 50%; bottom: max\(30px, calc\(env\(safe-area-inset-bottom\) \+ 24px\)\);[\s\S]*?max-height: calc\(100dvh - 110px\); overflow-y: auto;/);
console.log('Level-up fit CSS: opaque on phones, actions under the title, under the clock in landscape, scroll cue: OK');
