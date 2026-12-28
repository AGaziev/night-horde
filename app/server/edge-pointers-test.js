// #695: pointers to allies and to a fallen teammate. The place of a pointer tells the true bearing, its caption stays with
// the arrow, nothing lies on the HUD and nothing jumps; the fallen are never lost from sight.
import assert from 'node:assert/strict';
import { captionOffset, pointerBoxes, placePointer, turnedPointer, PointerGlide } from '../public/js/edge-pointers.js';

let failed = 0;
const test = (name, fn) => { try { fn(); console.log('ok', name); } catch (e) { failed++; console.error('FAIL', name, e.message); } };
const W = 1280, H = 720, caption = { w: 128, h: 18 }, size = 20;
// The HUD of a run with an open hand of cards, as measured in the browser.
const hard = [[10, 22, 270, 38], [10, 44, 270, 98], [560, 26, 720, 100], [1120, 22, 1270, 134], [1092, 458, 1260, 510], [1120, 518, 1260, 574],
	[160, 575, 1080, 707], [1168, 584, 1272, 688], [6, 674, 128, 714]].map(([l, t, r, b]) => ({ l, t, r, b }));
const cross = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
const round = (r) => Array.from({ length: 360 }, (_, i) => ({ i, x: W / 2 + Math.cos(i * Math.PI / 180) * r, y: H / 2 + Math.sin(i * Math.PI / 180) * r }));
const put = (target, more = {}) => placePointer({ w: W, h: H, target, caption, size, hard, ...more });

test('a pointer stands on the line to its target, clear of every panel and inside the window', () => {
	let placed = 0;
	for (const target of round(1100)) {
		const p = put(target);
		if (!p) continue;
		placed++;
		const want = Math.atan2(target.y - H / 2, target.x - W / 2), got = Math.atan2(p.y - H / 2, p.x - W / 2);
		assert(Math.abs(Math.sin(want - got)) < 1e-6 && Math.abs(p.ang - want) < 1e-9, `bearing ${target.i}`);
		for (const box of p.boxes) {
			for (const o of hard) assert(!cross(box, o), `panel at ${target.i}`);
			assert(box.l >= 0 && box.t >= 0 && box.r <= W && box.b <= H, `window at ${target.i}`);
		}
	}
	assert.equal(placed, 360);
});
test('the caption touches its arrow from inside and turns without a jump', () => {
	let last = null;
	for (let i = 0; i <= 3600; i++) {
		const a = i * Math.PI / 1800, [arrow, text] = pointerBoxes(0, 0, a, caption, size), at = captionOffset(a, caption.w, caption.h, size);
		assert(arrow.l >= text.r - 1e-6 || arrow.r <= text.l + 1e-6 || arrow.t >= text.b - 1e-6 || arrow.b <= text.t + 1e-6, `overlap at ${i / 10}`);
		const dx = Math.max(text.l - arrow.r, arrow.l - text.r, 0), dy = Math.max(text.t - arrow.b, arrow.t - text.b, 0);
		assert(Math.hypot(dx, dy) < 1e-6, `gap at ${i / 10}`);
		assert(at.x * Math.cos(a) + at.y * Math.sin(a) < 0, `outer side at ${i / 10}`);
		if (last) assert(Math.hypot(at.x - last.x, at.y - last.y) < 4, `jump at ${i / 10}`);
		last = at;
	}
});
test('four pointers in one direction stand one behind another', () => {
	const taken = [];
	for (let i = 0; i < 4; i++) {
		const p = placePointer({ w: W, h: H, target: { x: 2000, y: 300 + i * 25 }, caption, size: 15, hard, taken });
		assert(p, `pointer ${i}`);
		for (const a of p.boxes) for (const b of taken) assert(!cross(a, b), `pointer ${i} lies on another`);
		taken.push(...p.boxes);
	}
});
test('a body under a panel is pointed at from this side of the panel', () => {
	const target = { x: 140, y: 70 }, p = put(target);
	assert(p);
	assert(Math.hypot(p.x - W / 2, p.y - H / 2) < Math.hypot(target.x - W / 2, target.y - H / 2) - size);
	for (const box of p.boxes) assert(!cross(box, hard[1]));
});
test('a passing banner is avoided while there is room and given up after that', () => {
	const target = { x: -900, y: 360 }, plain = put(target), thin = { l: 0, t: 330, r: 60, b: 390 }, thick = { l: 0, t: 0, r: 500, b: H };
	const beside = put(target, { soft: [thin] });
	for (const box of beside.boxes) assert(!cross(box, thin));
	const over = put(target, { soft: [thick] });
	assert.deepEqual([over.x, over.y], [plain.x, plain.y]);
});
test('no room on the line: null, the renderer falls back to the old way', () => {
	assert.equal(put({ x: 2000, y: 360 }, { hard: [{ l: 700, t: 0, r: W, b: H }] }), null);
});
test('two fallen friends behind an open hand of cards do not cover each other', () => {
	const w = 1280, h = 720, hard = [{ l: 330, t: 558, r: 950, b: 720 }], size = 20, caption = { w: 110, h: 18 }, taken = [];
	const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
	for (const target of [{ x: 700, y: 1160 }, { x: 760, y: 1060 }]) {
		const p = turnedPointer({ w, h, target, caption, size, hard, taken });
		assert(p, 'there is a place beside the line');
		assert(Math.abs(p.ang - Math.atan2(target.y - 360, target.x - 640)) < 1e-9, 'the arrow turns to the target itself');
		assert(Math.abs(p.cap - p.ang) <= .8 + 1e-9);
		for (const b of p.boxes) assert(![...hard, ...taken].some((o) => hit(b, o)));
		taken.push(...p.boxes);
	}
});
test('заэкранная цель за закрытым лучом получает стрелку рядом с героем', () => {
	const target = { x: 640, y: -900 }, hero = { l: 572, r: 708, t: 306, b: 392 };
	const wall = { l: 600, r: 680, t: 0, b: hero.t };
	const p = turnedPointer({ w: W, h: H, target, hero, hard: [wall], caption, size: 42 }, 20);
	assert.equal(p.y, 360);
	assert.equal(Math.abs(p.x - 640), 68 + 3 + 42);
	assert.equal(p.ang, Math.atan2(target.y - p.y, target.x - p.x));
	for (const box of p.boxes) assert.ok(!cross(box, hero) && !cross(box, wall));
});
test('a pointer slides to a new place and appears at once after a break', () => {
	const g = new PointerGlide(), dt = 1 / 60;
	let now = 10, p = g.move('a', 100, 100, now);
	assert.deepEqual(p, { x: 100, y: 100 });
	for (let i = 0; i < 60; i++) {
		now += dt;
		const q = g.move('a', 500, 100, now);
		assert(Math.abs(q.x - p.x) <= 24, `a jump of ${q.x - p.x}`);
		p = q;
	}
	assert(Math.abs(p.x - 500) < 1);
	assert.deepEqual(g.move('a', 900, 300, now + 1), { x: 900, y: 300 });
	g.sweep(now + 5);
	assert.equal(g.at.size, 0);
});
if (failed) process.exit(1);
