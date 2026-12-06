// #308: a wrapped weapon row (phones) marks both slots of a duo with a frame and a shared pair number instead of a line
// across the icons; one row keeps the line as before; a resize of the row re-lays it out. node server/duo-link-layout-test.js
import assert from 'node:assert/strict';
import fs from 'node:fs';

const ui = fs.readFileSync(new URL('../public/js/ui.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const fn = ui.slice(ui.indexOf('function drawDuoLinks'), ui.indexOf('\n}\n', ui.indexOf('function drawDuoLinks')));
assert.ok(fn.length > 0, 'drawDuoLinks found');
assert.match(fn, /for \(const old of box\.querySelectorAll\('\.duo-link, \.duo-peer-mark'\)\) old\.remove\(\);/, 'a second call drops the old lines and numbers');
assert.match(fn, /peer\.classList\.remove\('duo-peer', 'ready', 'warm'\)/, 'and the old frames');
assert.match(fn, /const wrapped = new Set\(icons\.map\(\(n\) => n\.offsetTop\)\)\.size > 1;/, 'wrapped = icons on more than one row');
const wrappedAt = fn.indexOf('if (wrapped) {'), lineAt = fn.indexOf("el('i', 'duo-link'");
assert.ok(wrappedAt > 0 && lineAt > wrappedAt && /return;\n\t\t\}\n\t\tconst ax/.test(fn), 'a wrapped row returns before any line is made');
assert.match(fn, /node\.classList\.add\('duo-peer'\);/);
assert.match(fn, /el\('i', 'duo-peer-mark', String\(k \+ 1\)\)/, 'the pair number');
assert.match(fn, /mark\.textContent \+= '·' \+ \(k \+ 1\)/, 'a slot in both pairs lists both numbers');
assert.match(fn, /pairs\.slice\(0, 2\)/, 'still the two best pairs only');
assert.match(ui, /this\.weaponsResize = new ResizeObserver\(\(\) => \{ if \(this\.weaponRow\) drawDuoLinks\(\$\('hud-weapons'\), this\.weaponRow\); \}\);/, 'a resize re-lays the row out');
assert.match(ui, /this\.weaponsResize\.observe\(\$\('hud-weapons'\)\);/);
assert.match(ui, /this\.weaponRow = w;\n\t+drawDuoLinks\(box, w\);/);
assert.match(ui, /\$\('hud-weapons'\)\.textContent = '';\n\t+this\.weaponRow = null;/, 'reset forgets the row');
// Desktop keeps its line rules; the phone frames and the number badge.
assert.match(css, /\.duo-link \{ position: absolute; height: 2px; background: rgba\(255, 224, 130, 0\.35\); transform-origin: 0 50%; pointer-events: none; border-radius: 1px; \}/);
assert.match(css, /\.duo-link\.ready \{ background: #ffe082; box-shadow: 0 0 8px #ffd54f; height: 3px; \}/);
assert.match(css, /\.hud-icon\.duo-peer \{ border-color:/);
assert.match(css, /\.hud-icon\.duo-peer\.ready \{ border-color: #ffe082;/);
assert.match(css, /\.duo-peer-mark \{ position: absolute; top: -4px; right: -4px;[^}]*pointer-events: none; \}/);
console.log('Duo links: a wrapped slot row marks both slots of a pair instead of a line across the icons; one row keeps the line: OK');
