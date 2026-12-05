import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #16: gesture containment the mobile Bitrix24 embedding relies on (the browser check is pm/mobile-b24-browser.mjs).
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (selector) => {
	const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, sel]) => sel.split(',').map(s => s.trim()).join(', ') === selector);
	assert.ok(found, `rule ${selector}`);
	return Object.fromEntries(found[2].split(';').map(d => d.split(':').map(s => s.trim())).filter(([k, v]) => k && v));
};
// The root stops scroll chaining out of the iframe: menus and the lobby scroll inside, the portal/app shell never moves.
assert.equal(rule('html, body')['overscroll-behavior'], 'none');
assert.equal(rule('html, body').overflow, 'hidden');
// The field never starts a browser gesture; the level-up panel keeps its own containment.
assert.equal(rule('#game')['touch-action'], 'none');
assert.match(css, /\.levelup\s*\{[^}]*overscroll-behavior:\s*contain/);
// Safe-area insets need viewport-fit=cover.
assert.match(fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8'), /name="viewport"[^>]*viewport-fit=cover/);
// Step 2 (#16): the HUD and the toasts start below a notch; the dash keeps clear of the minimap; touch targets are
// at least 44 px.
assert.match(rule('#hud').inset, /^env\(safe-area-inset-top\) 0 0$/);
assert.match(css, /\.toasts \{ margin-top: env\(safe-area-inset-top\); \}/);
assert.match(rule('.hud-dash').bottom, /var\(--dash-bottom\)/);
assert.match(css, /--dash-bottom: max\(120px, calc\(max\(6px, env\(safe-area-inset-bottom\)\) \+ 26px \+ var\(--minimap\) \+ 10px\)\)/);
const coarse = css.match(/@media \(pointer: coarse\) \{\n([\s\S]*?)\n\}/g)?.join('\n') ?? '';
for (const sel of ['.hud-pause', '.snd-btn', '.snd-more', '.chat-toggle', '.chat-close']) assert.match(coarse, new RegExp(`\\${sel}[^{]*\\{ width: 44px; height: 44px; \\}`), sel);
for (const sel of ['.card-ban', '.levelup-actions .btn', '#lobby-copy', '#menu-feedback']) assert.ok(coarse.includes(sel), sel);
// #143: the «Настройки сессии» summary is a 44 px tap target on every pointer, without a double-tap zoom delay.
assert.equal(rule('.lobby-settings > summary')['min-height'], '44px');
assert.equal(rule('.lobby-settings > summary')['touch-action'], 'manipulation');
console.log('Mobile gestures CSS: root overscroll none, field touch-action none, level-up contained, viewport-fit=cover, '
	+ 'safe-area HUD and toasts, dash clear of the minimap, 44 px touch targets: OK');
