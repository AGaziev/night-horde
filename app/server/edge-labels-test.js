import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stackEdgeLabels, STACKED } from '../public/js/display.js';

// Issue #192: chat captions of off-screen allies at the screen edge stack apart instead of overlapping. The browser
// check is pm/edge-labels-browser.mjs.
const B = { left: 4, top: 60, right: 386, bottom: 840 };
const R = (left, top, width = 150, height = 15) => ({ left, top, width, height });
const apart = (rects, items) => rects.every((a, i) => rects.every((b, j) => i >= j
	|| a.left >= b.left + items[j].width || b.left >= a.left + items[i].width || a.top >= b.top + items[j].height || b.top >= a.top + items[i].height));
const inside = (rects, items) => rects.every((r, i) => r.left >= B.left && r.top >= B.top && r.left + items[i].width <= B.right && r.top + items[i].height <= B.bottom);

// Two captions by the right edge at almost the same height: apart vertically, left kept.
let items = [R(200, 400), R(200, 403)];
let out = stackEdgeLabels(items, B);
assert.ok(apart(out, items) && inside(out, items));
assert.deepEqual(out.map((r) => r.left), [200, 200]);
assert.equal(out[1].top - out[0].top, 17, 'stacked with a 2 px gap');
// Three by the left edge: order kept, gaps at least 2 px.
items = [R(30, 500), R(30, 499), R(30, 501)];
out = stackEdgeLabels(items, B);
assert.ok(apart(out, items) && inside(out, items));
assert.deepEqual([...out.keys()].sort((a, b) => out[a].top - out[b].top), [1, 0, 2], 'top order kept');
// Opposite edges on a wide screen do not move; on a narrow one they overlap in x and stack.
const wide = { left: 4, top: 60, right: 1276, bottom: 796 };
items = [R(30, 400), R(1100, 400)];
assert.deepEqual(stackEdgeLabels(items, wide), [{ left: 30, top: 400 }, { left: 1100, top: 400 }]);
items = [R(30, 400, 190), R(120, 400, 190)];
out = stackEdgeLabels(items, B);
assert.ok(apart(out, items));
// Off the screen sideways: clamped in.
out = stackEdgeLabels([R(-40, 70), R(300, 70)], B);
assert.equal(out[0].left, 4); assert.equal(out[1].left, 236);
// A stack at the bottom is lifted and stays inside.
items = [R(200, 830), R(200, 832), R(200, 834)];
out = stackEdgeLabels(items, B);
assert.ok(apart(out, items) && inside(out, items));
// No room for all: no throw, still inside.
const tiny = { left: 4, top: 60, right: 386, bottom: 90 };
out = stackEdgeLabels([R(200, 70), R(200, 70), R(200, 70)], tiny);
assert.ok(out.every((r) => r.top >= tiny.top && r.top + 15 <= tiny.bottom), 'kept on the screen');
// The input is not changed; a second pass changes nothing.
items = [R(200, 400), R(200, 401), R(50, 600)];
const copy = JSON.stringify(items);
out = stackEdgeLabels(items, B);
assert.equal(JSON.stringify(items), copy);
const again = stackEdgeLabels(out.map((r, i) => ({ ...r, width: items[i].width, height: items[i].height })), B);
assert.deepEqual(again, out);
// #157: a mark, its author's ally arrow and a downed ally at one edge point the same way — captions of different widths
// and heights stack apart and stay inside; a lone caption is not moved.
items = [R(1100, 420, 120, 17), R(1180, 421, 40, 15), R(1170, 424, 50, 15), R(1150, 600, 60, 15)];
out = stackEdgeLabels(items, wide);
assert.ok(apart(out.slice(0, 3), items.slice(0, 3)), 'mark, ally and downed apart');
assert.deepEqual(out[3], { left: 1150, top: 600 }, 'a lone caption keeps its place');
assert.deepEqual(stackEdgeLabels([R(1100, 420, 120, 17)], wide), [{ left: 1100, top: 420 }]);
// Chat, mark, ally and downed captions are placed in pixels; the caravan keeps its own path, the rest their formula.
assert.deepEqual([...STACKED].sort(), ['ally', 'chat', 'down', 'mark']);
const display = fs.readFileSync(new URL('../public/js/display.js', import.meta.url), 'utf8');
assert.match(display, /if \(a\.kind === 'caravan' && !a\.placed\) \{ this\.avoidCaravanDisclosure\(p, a\); continue; \}/);
assert.match(display, /if \(STACKED\.has\(a\.kind\)\) \{\s*if \(!p\.chatSize\)/);
console.log('Edge captions (chat, mark, ally, downed): stacked apart, clamped, order kept, idempotent: OK');
