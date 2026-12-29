import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #290: beside a narrowed boss bar (568×320, the Lord's bar between the slot column and four allies) the name gives
// way with an ellipsis and the Lord's phase stays whole: «Владыка … · фаза 2», not «Владыка ночи · ф…». The browser
// check is pm/boss-phase-browser.mjs.
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
assert.match(html, /<div class="hud-boss-name" id="hud-boss-name"><span id="hud-boss-title" class="hud-boss-title">Владыка ночи<\/span><span id="hud-boss-phase" class="hud-boss-phase" hidden><\/span><\/div>/, 'the name and the phase are parts of the line');
const phones = [...css.matchAll(/@media \(max-width: 560px\), \(max-height: 500px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]).join('\n');
assert.match(phones, /\.hud-boss-name \{ display: flex; justify-content: center; min-width: 0; white-space: nowrap;/, 'one row, centred');
assert.doesNotMatch(phones, /\.hud-boss-name \{[^}]*text-overflow/, 'the line itself cuts nothing');
assert.match(phones, /\.hud-boss-title \{ min-width: 0; overflow: hidden; text-overflow: ellipsis; \}/, 'the name gives way');
assert.match(phones, /\.hud-boss-phase \{ flex: none; \}/, 'the phase never does');
assert.match(ui, /const phase = boss\[3\] \? '[^']*' : duel && fin\.duel \? `\\u00a0· фаза \$\{fin\.duel\}` : '';\s*this\.set\('hud-boss-title', 'text', [^\n]*\);\s*this\.set\('hud-boss-phase', 'text', phase\);\s*this\.set\('hud-boss-phase', 'hidden', !phase\);/, 'the phase is set apart');
assert.match(ui, /setBossName\(name\) \{\s*this\.set\('hud-boss-title', 'text', name \|\| 'Босс'\);\s*this\.set\('hud-boss-phase', 'text', ''\);\s*this\.set\('hud-boss-phase', 'hidden', true\);/, 'a new boss drops the phase');
assert.doesNotMatch(ui, /'hud-boss-name', 'text'|\$\('hud-boss-name'\)\.textContent =/, 'nothing writes the whole line over its parts');
console.log('Boss phase label: the name gives way, the Lord\'s phase stays whole beside a narrow bar: OK');
