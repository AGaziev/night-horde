import assert from 'node:assert/strict';
import test from 'node:test';
import { BUBBLE, bubbleLayout, placeBubbles } from '../public/js/chat-bubbles.js';

const view = { w: 1280, h: 720, top: 80 };
const { visible } = bubbleLayout(view.w, view.h);
const group = (x, y) => [1, 2, 3, 4].map(pid => ({
	pid, born: pid, x: x + pid - 4, y, w: 100, h: 26, dotW: 22, dotH: 14,
}));
const intersects = (a, b) => a.left < b.left + b.w && a.left + a.w > b.left
	&& a.top < b.top + b.h && a.top + a.h > b.top;

function checkGroup(placed, dots) {
	assert.equal(placed.length, 4);
	assert.equal(placed.filter(p => p.dot).length, dots);
	assert.equal(placed[0].pid, 4);
	assert.equal(placed[0].dot, false);
	assert.equal(placed[0].top, placed[0].y - BUBBLE.tail - placed[0].h);
	for (const [i, p] of placed.entries()) {
		assert.ok(p.top >= view.top && p.top + p.h <= p.y - BUBBLE.tail);
		assert.ok(p.left >= BUBBLE.margin && p.left + p.w <= view.w - BUBBLE.margin);
		for (const q of placed.slice(i + 1)) {
			assert.ok(!intersects(p, q), `Реплики ${p.pid} и ${q.pid} перекрываются`);
		}
	}
}

test('Четыре героя рядом в центре — три пузыря и отдельная точка', () => {
	checkGroup(placeBubbles(group(640, 310), view, [], visible), 1);
});

test('У верхнего HUD видны свежая реплика и все три точки, в том числе у края экрана', () => {
	for (const x of [640, 12, 1268]) {
		checkGroup(placeBubbles(group(x, 118), view, [], visible), 3);
	}
});

for (const warning of [
	{ kind: 'warn', x0: 561, y0: 86, x1: 589, y1: 114, cx: 575, cy: 100, r: 14 },
	{ kind: 'bline', x0: 550, y0: 80, x1: 589, y1: 140 },
]) {
	test(`Точки обходят ${warning.kind} с одной стороны и кнопку с другой`, () => {
		const button = { l: 692, t: 80, r: 736, b: 135 };
		const result = placeBubbles(group(640, 118), { ...view, panels: [button] }, [warning], visible);
		checkGroup(result, 3);
		for (const p of result.filter(p => p.dot)) {
			assert.equal(p.ghost, false);
			if (warning.r) {
				const x = Math.max(p.left, Math.min(warning.cx, p.left + p.w));
				const y = Math.max(p.top, Math.min(warning.cy, p.top + p.h));
				assert.ok(Math.hypot(warning.cx - x, warning.cy - y) >= warning.r);
			} else {
				assert.ok(!intersects(p, { left: warning.x0, top: warning.y0, w: warning.x1 - warning.x0, h: warning.y1 - warning.y0 }));
			}
			assert.ok(!intersects(p, { left: button.l, top: button.t, w: button.r - button.l, h: button.b - button.t }));
		}
	});
}

test('Точка учитывает даже более старый пузырь, которому хватает места для текста', () => {
	const items = group(640, 118);
	items[0].x = 548;
	items[0].w = 70;
	const result = placeBubbles(items, view, [], visible);
	checkGroup(result, 2);
	assert.equal(result.find(p => p.pid === 1).dot, false);
});

test('Если предупреждение заняло всю ширину, точки видны в режиме призрака', () => {
	const warning = { x0: 0, y0: 80, x1: 1280, y1: 120 };
	const result = placeBubbles(group(640, 118), view, [warning], visible);
	checkGroup(result, 3);
	assert.ok(result.every(p => p.ghost));
});

test('При занятом ряде точка помещается выше панели', () => {
	const panel = { l: 0, r: 1280, t: 296, b: 308 };
	const items = group(640, 291);
	items[0].y = 310;
	const placed = placeBubbles(items, { ...view, panels: [panel] }, [], visible);
	checkGroup(placed, 1);
	const dot = placed.find(p => p.dot);
	assert.ok(dot.top + dot.h <= panel.t);
});

test('Свежая реплика сохраняет текст на высоте головы рядом с кнопкой', () => {
	const button = { l: 692, t: 80, r: 736, b: 135 };
	const placed = placeBubbles(group(714, 118), { ...view, panels: [button] }, [], visible);
	checkGroup(placed, 3);
	for (const p of placed) {
		assert.ok(!intersects(p, { left: button.l, top: button.t, w: button.r - button.l, h: button.b - button.t }));
	}
});

test('При обходе кнопки свежая реплика занимает свободную сторону без предупреждения', () => {
	const button = { l: 692, t: 80, r: 736, b: 135 };
	const warn = { cx: 608, cy: 99, r: 16, x0: 592, x1: 624, y0: 83, y1: 115 };
	const placed = placeBubbles(group(714, 118), { ...view, panels: [button] }, [warn], visible);
	checkGroup(placed, 3);
	assert.equal(placed[0].left, button.r + BUBBLE.gap);
	for (const p of placed) {
		assert.ok(p.left >= button.r || p.left + p.w <= button.l);
		assert.equal(p.ghost, false);
	}
});

test('Точка поднимается над широкой полосой bline, прежде чем стать полупрозрачной', () => {
	const lane = { x0: -220, y0: 276, x1: 1500, y1: 334 };
	const placed = placeBubbles(group(640, 310), view, [lane], visible);
	checkGroup(placed, 1);
	const dot = placed.find(p => p.dot);
	assert.ok(dot.top + dot.h <= lane.y0);
	assert.equal(dot.ghost, false);
});
