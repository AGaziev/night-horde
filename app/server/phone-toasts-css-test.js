import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #128: on a phone (narrow or short screen) event toasts are compact, at most the two newest, clamped by the
// screen height and kept off the hero: in portrait below the HUD and the boss bar, in landscape in one row under the
// timer (above a boss bar), and at the bottom edge while the finale fills the top. On a short phone a toast that comes
// with a banner waits for it. Desktop keeps four full toasts at the top. The browser check is pm/phone-toasts-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
const phone = css.match(/@media \(max-width: 560px\), \(max-height: 500px\) \{([\s\S]*?)\n\}/)?.[1];
assert.ok(phone, 'phone toast block');
assert.match(phone, /\.toast:nth-last-child\(n\+3\) \{ display: none; \}/, 'two newest toasts');
assert.match(phone, /\.toast \{[^}]*-webkit-line-clamp: 3;[^}]*line-clamp: 3;[^}]*overflow: hidden;/, 'three lines');
assert.match(phone, /\.toast \{[^}]*font-size: 0\.78rem;/, 'compact text');
// A clamped line must not peek out under the last one: the spacing is a transparent border, not padding.
assert.match(phone, /\.toast \{ padding: 0; border: solid transparent; border-width: 6px 10px;/, 'clamp without a peeking line');
assert.match(phone, /\.toast\.info \{ border-color: transparent;/, 'info toasts keep the thin frame');
// Portrait: below the HUD, the boss bar and the finale's outposts line; one line on a short portrait, where a
// two-line chat bubble over the hero starts at 209 px.
assert.match(css, /@media \(max-width: 560px\) and \(min-height: 501px\) \{ \.toasts \{ top: var\(--hud-toasts-top, 132px\); \} \}/, 'portrait below the HUD');
assert.match(css, /@media \(max-width: 560px\) and \(min-height: 501px\) and \(max-height: 620px\) \{ #toasts:not\(\[data-lines\]\) \.toast \{ display: block; white-space: nowrap; text-overflow: ellipsis; max-width: 100%;/, 'short portrait: one line before the band is measured (#287)');
// Landscape: one row under the timer, kept above a boss bar; at the bottom edge while the finale centre column shows.
const landscape = [...css.matchAll(/@media \(max-height: 500px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
assert.match(landscape, /\.toasts \{ top: 64px; flex-direction: row;[^}]*width: min\(540px, calc\(100vw - 300px\)\);/, 'landscape: one row under the timer');
assert.match(landscape, /\.toast \{ flex: 1 1 0; min-width: 0; max-width: 300px; \}/, 'landscape: toasts side by side');
assert.match(css, /body:has\(#hud-boss\.fin:not\(\[hidden\]\)\) \.toast \{ -webkit-line-clamp: 2; line-clamp: 2; \}/, 'above the Lord bar');
assert.match(css, /body:has\(#hud-boss:not\(\.fin\):not\(\[hidden\]\)\) \.toast \{ display: block; white-space: nowrap;/, 'above a boss bar');
assert.match(css, /body:has\(#hud-peak:not\(\[hidden\]\)\) \.toasts \{\s*top: auto; bottom: calc\(/, 'finale: bottom edge');
assert.match(css, /@media \(max-height: 360px\) \{[^@]*\.toast \{ display: block; white-space: nowrap; text-overflow: ellipsis;/, 'very short landscape: one line');
// A toast that comes with a banner waits for it on a short phone only.
assert.match(ui, /const SHORT_PHONE = '\(max-width: 560px\) and \(max-height: 700px\), \(max-height: 500px\)';/);
assert.match(ui, /this\.bannerUntil = performance\.now\(\) \+ ms;/);
assert.match(ui, /if \(wait > 0 && globalThis\.matchMedia\?\.\(SHORT_PHONE\)\.matches\) \{\s*setTimeout\(\(\) => this\.toast\(msg, kind\), wait\);/);
// Desktop: the base rule is untouched and ui.js still keeps four toasts.
assert.match(css, /\.toasts \{\s*position: fixed; top: 56px;/);
assert.match(ui, /box\.children\.length > 4/);
console.log('Phone toasts CSS: two newest, compact, off the hero, boss bar and finale HUD, after a banner on short phones; desktop unchanged: OK');
