import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #200: «Слаженность» and the support line explain what they count: buttons with a tooltip text (the native
// title on a mouse, a panel on a click or a tap), 44 px on touch, the line keeps its place. The texts match what the
// server counts. The browser check is pm/hud-hints-browser.mjs.
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../public/index.html'), ui = read('../public/js/ui.js'), main = read('../public/js/main.js');
const css = read('../public/style.css').replace(/\/\*[\s\S]*?\*\//g, '');
for (const id of ['hud-syn', 'hud-support']) {
	assert.match(html, new RegExp(`<button id="${id}" class="hud-syn hud-hint-btn" type="button" aria-describedby="${id}-tip" aria-controls="${id}-tip" aria-expanded="false" hidden></button>`));
	assert.match(html, new RegExp(`<div id="${id}-tip" class="hud-tip" role="tooltip" hidden>`));
}
const tip = (id) => html.slice(html.indexOf(`<div id="${id}-tip"`), html.indexOf('</div>', html.indexOf(`<div id="${id}-tip"`)));
for (const w of ['Метки союзникам', 'Лечение', 'Блок', 'Контроль, с']) assert.ok(tip('hud-support').includes(`<b>${w}</b>`), w);
assert.match(tip('hud-syn'), /\+4% за каждую разную связку[^<]*не больше \+20%/);
// The texts follow the server: the support fields and the synergy numbers.
assert.match(read('../server/support.js'), /newSupport = \(\) => \(\{ healing: 0, blocked: 0, control: 0, allyDamage: 0 \}\)/);
const content = read('../public/shared/content.js');
assert.match(content, /SYNERGY_PER = 0\.04;/);
assert.match(content, /SYNERGY_MAX = 0\.2;/);
assert.match(read('../server/game.js'), /if \(h && h !== e\.markOwner\) e\.markOwner\.support\.allyDamage \+= gain;/, 'marks: other heroes only');
assert.match(ui, /\[support\[5\], 'Метки союзникам'\], \[support\[2\], 'Лечение'\], \[support\[3\], 'Блок'\], \[support\[4\], 'Контроль, с'\]/);
// Behaviour: title on a mouse only, the panel toggles and closes, Esc closes it before the pause.
assert.match(ui, /matchMedia\('\(hover: hover\) and \(pointer: fine\)'\)\.matches/);
assert.match(ui, /if \(hover\) btn\.title = /);
assert.match(ui, /if \(this\.hudTip\?\.btn === btn\) this\.closeHudTip\(\); else this\.openHudTip\(btn, tip\);/);
assert.match(ui, /timer: setTimeout\(\(\) => this\.closeHudTip\(\), 8000\)/);
// #267: the hint never covers the buttons while there is a place for it; it narrows to the free gap between them and
// tries a compact text where it covers a button or does not fit.
assert.match(ui, /const hard = rects\(\[\$\('snd'\), \.\.\.document\.querySelectorAll\('#hud-marks button'\), \$\('hud-dash'\), \$\('hud-item'\), document\.querySelector\('\.chat-toggle'\)\]\);/);
assert.match(ui, /const score = \(o\) => \[cover\(hard, o\), o\.moved \? 1 : 0, cover\(soft, o\), o\.side === 'below' \? 0 : 1\];/, 'buttons first');
assert.match(ui, /if \(gap && gap\[1\] - gap\[0\] >= 200\) options\.push/, 'narrow to the free gap');
assert.match(ui, /tip\.classList\.add\('tight'\)/);
assert.match(css, /\.hud-tip\.tight \{ padding: 5px 8px; font-size: 0\.62rem; line-height: 1\.24; \}/);
assert.match(main, /if \(e\.code !== 'Escape' \|\| e\.repeat\) return;\s*\/\/ #200[^\n]*\n\s*if \(ui\.closeHudTip\(\)\) return;/);
// CSS: the button looks like the line, the panel takes no touches, 44 px on touch without moving the line.
assert.match(css, /\.hud-hint-btn \{[^}]*pointer-events: auto;/);
assert.ok(/\.hud-icon-relic\s*\{[^}]*pointer-events:\s*auto\s*[;}]/.test(css), 'На значок предмета в поясе можно навести указатель');
assert.match(css, /\.hud-tip \{[^}]*position: fixed; z-index: 6; pointer-events: none;/);
assert.match(css, /@media \(pointer: coarse\) \{ \.hud-hint-btn \{ padding-block: 16px; margin-block: -14px -16px; \} \}/);
assert.match(css, /#hud-support \{ grid-column: 1 \/ -1; max-width: 100%; line-height: 1\.35; \}/);
console.log('HUD hints: support and synergy lines explain themselves, texts match the server: OK');
