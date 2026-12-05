import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #225: while the hero is down an open level-up waits out of the way (the panel is kept, not hidden, so the same
// cards come back on the revive), the downed panel says that a choice waits, the card keys do nothing and the forge's
// reading time stops. The browser check is pm/downed-offer-browser.mjs.
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const css = read('../public/style.css').replace(/\/\*[\s\S]*?\*\//g, ''), ui = read('../public/js/ui.js'), main = read('../public/js/main.js'), html = read('../public/index.html');
assert.match(css, /\.levelup\.defer \{ display: none; \}/);
assert.ok(css.lastIndexOf('.levelup.defer { display: none; }') > css.lastIndexOf('.levelup:not([hidden])'), 'after the panel display rules');
assert.doesNotMatch(css, /body:has\(#levelup:not\(\[hidden\]\)\)(?!:)/, 'the open-panel rules skip a waiting panel');
assert.equal((css.match(/body:has\(#levelup:not\(\[hidden\]\):not\(\.defer\)\)/g) || []).length >= 5, true);
assert.match(html, /<span id="hud-down-text"[^>]*>[^<]*<\/span>\s*<!--[^>]*-->\s*<span id="hud-down-offer" class="hud-down-offer" hidden>Выбор улучшения ждёт подъёма<\/span>/);
assert.match(html, /<div id="offer-live" class="offer-live" role="status" aria-live="polite"><\/div>/);
assert.match(ui, /this\.syncOfferDowned\(row\[P\.st\] === 1, game\.offer\?\.pending \| 0\);/, 'follows the downed state');
assert.match(ui, /this\.levelup\.classList\.toggle\('defer', defer\);/);
assert.match(ui, /if \(this\.forge && !this\.forgeDownPause !== !defer\) \{ this\.forgeDownPause = defer; this\.holdForgeClock\(\); \}/, 'the forge clock stops');
for (const fn of ['function pick(i, drop)', 'function reroll()', 'function skip()', 'function ban(i)', 'input.onBan = () =>']) {
	const at = main.indexOf(fn);
	assert.ok(at >= 0 && main.slice(at, at + 160).includes('ui.offerDeferred()'), `${fn}: no choice while down`);
}
assert.match(main, /ui\.forgeBusy\(\) && !game\.menuPause && !ui\.offerDeferred\(\)/, 'Enter waits too');
assert.match(main, /chat\.setScreen\(ui\.screen, \{ offer: ui\.offerOpen\(\) \}\);/);
// The down pause is its own reason and dies with the result (a run over before the lift leaves none behind).
assert.match(ui, /this\.forge = null;\s*this\.forgeDownPause = false;/, 'the down pause ends with the result');
console.log('Downed offer CSS: the level-up waits while the hero is down, the downed panel says so, keys do nothing: OK');
