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
console.log('Mobile gestures CSS: root overscroll none, field touch-action none, level-up contained, viewport-fit=cover: OK');
