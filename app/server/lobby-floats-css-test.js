import assert from 'node:assert/strict';
import fs from 'node:fs';

// Issue #194: in the lobby on a phone the floating buttons (sound and «…», chat, the network line) have a strip at the
// bottom edge and the lobby scrolls above it, so they never lie on the lobby. Only while the lobby is shown and only on
// a phone: the run and desktop keep their places. The browser check is pm/lobby-floats-browser.mjs.
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const LOBBY = 'body:has(#screen-lobby:not([hidden]))';
const blocks = [...css.matchAll(/@media \(max-width: 560px\), \(max-height: 500px\) \{([\s\S]*?)\n\}/g)].map((m) => m[1]);
const block = blocks.find((b) => b.includes(LOBBY));
assert.ok(block, 'lobby block on phones');
const esc = LOBBY.replace(/[()[\]]/g, '\\$&');
assert.match(block, new RegExp(`${esc} #screen-lobby \\{ bottom: calc\\(max\\(6px, env\\(safe-area-inset-bottom\\)\\) \\+ 52px\\); padding-bottom: 12px; \\}`), 'the lobby ends above the strip');
assert.match(block, new RegExp(`${esc} \\.snd \\{ top: auto; bottom: max\\(6px, env\\(safe-area-inset-bottom\\)\\); left: auto; right: max\\(6px, env\\(safe-area-inset-right\\)\\); flex-direction: row;`), 'sound in the right corner');
assert.match(block, new RegExp(`${esc} \\.snd-panel \\{ left: auto; right: 0; top: auto; bottom: calc\\(100% \\+ 4px\\); \\}`), 'panel opens upwards');
assert.match(block, new RegExp(`${esc} \\.netinfo \\{ right: calc\\(max\\(6px, env\\(safe-area-inset-right\\)\\) \\+ 96px\\); \\}`), 'network line left of sound');
// Every lobby rule sits in that phone block: desktop and the run keep the base places.
const outside = css.split(LOBBY).length - 1, inside = block.split(LOBBY).length - 1;
assert.equal(outside, inside, 'lobby rules only on phones');
assert.match(css, /\.snd \{\s*position: fixed; z-index: 25;\s*left: max\(6px, env\(safe-area-inset-left\)\); top: 42%;/);
assert.match(css, /\.chat \{\s*--chat-kb: 0px;\s*position: fixed; z-index: 24;\s*left: max\(6px, env\(safe-area-inset-left\)\); bottom: calc\(max\(6px, env\(safe-area-inset-bottom\)\) \+ var\(--chat-kb\)\);/);
assert.match(css, /\.netinfo \{\s*position: fixed; right: max\(8px, env\(safe-area-inset-right\)\); bottom: max\(6px, env\(safe-area-inset-bottom\)\);/);
console.log('Lobby floats CSS: a strip at the bottom edge on phones, the lobby scrolls above it, run and desktop unchanged: OK');
