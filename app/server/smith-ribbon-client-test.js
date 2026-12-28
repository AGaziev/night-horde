import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { decodePng } from './test-png.js';

const atlas = JSON.parse(readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));
const hooks = registerHooks({ resolve(id, ctx, next) {
	return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, ctx);
} });
const { draw } = await import('../public/js/evo-smith.js');
hooks.deregister();

const ribbon = 'evo_smith_ribbon', flame = 'evo_smith_flame';
function picture(q, tm, { own = true, lite = false, missing = false, previous, snaps, x = 0, y = 0 } = {}) {
	const cuts = [], heads = [], stack = [];
	let matrix, pos;
	const ctx = {
		globalAlpha: 1,
		save() { stack.push(this.globalAlpha); },
		restore() { this.globalAlpha = stack.pop(); },
		transform(...m) { matrix = m; },
		translate(x, y) { pos = [x, y]; },
		scale() {}, rotate() {},
		drawImage(id, sx, sy, sw) {
			if (id === ribbon || id === flame) {
				const [dx, dy, nx, ny, px, py] = matrix;
				cuts.push({ id, sx, sw, width: Math.hypot(nx, ny), from: [px, py], to: [px + dx, py + dy], opacity: this.globalAlpha });
			}
			if (id === 'evo_smith_hammer') heads.push(pos);
		},
	};
	const sprites = { get(id) {
		const m = atlas[id];
		return m && !(missing && id === ribbon) ? { img: id, cw: m.cell[0], ch: m.cell[1], ax: m.anchor[0], ay: m.anchor[1] } : null;
	} };
	draw({ ctx, renderer: { sprites, lite }, game: { snaps }, row: [1], layer: 'front', tm, t: previous ? .5 : 1,
		own, x, y, extra: [q], prevExtra: previous && [previous] });
	assert.deepEqual(stack, []);
	return { cuts, heads };
}

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' ≈ ' + b);
const point = (p, other) => p.forEach((v, i) => near(v, other[i]));
const cast = [0, 0, 1, 126, 0, 100, 1800, 12566, 0, 2000, 172, 0, 472, 0, 330];

test('Один лист покрывает пройденную дугу до бойка в обоих направлениях', () => {
	for (const side of [-1, 1]) for (const lite of [true, false]) {
		const tm = 1.8, q = [0, 0, side, 26, 0, 100];
		const { cuts, heads } = picture(q, tm, { lite });
		near(cuts[0].sx, 0);
		const last = cuts.at(-1);
		near(last.sx + last.sw, atlas[ribbon].cell[0]);
		point(last.to, heads[0]);
		for (let i = 1; i < cuts.length; i++) {
			point(cuts[i].from, cuts[i - 1].to);
			near(cuts[i].sx, cuts[i - 1].sx + cuts[i - 1].sw);
		}
		for (const { from: [x, y] } of cuts) {
			assert.ok(x > 0 && side * y < 0);
			assert.ok(Math.hypot(x, y) <= 172.000001);
		}
	}
});

test('До рождения и на новом повороте хвост предыдущей раскрутки исчезает', () => {
	const old = [0, 0, 1, 126, 0, 100], next = [200, 0, -1, 126, 0, 100];
	assert.equal(picture(next, 1.9).cuts.length, 0);
	assert.deepEqual(picture(next, 1.99, { previous: old }), picture(old, 1.99));
	assert.equal(picture(next, 2, { previous: old }).cuts.length, 0);
	const { cuts } = picture(next, 2.01, { previous: old });
	const [x, y] = cuts[0].from;
	point([x, y], [126, 0]);
});

test('На сходе остаётся общая точка дуги и броска, затем остаётся прямой отрезок', () => {
	const q = [...cast];
	q[6] = 1700; q[7] = 11868; q[8] = 6981;
	const snap = (tm, x) => ({ tm, pMap: new Map([[1, [1, x, 0]]]) });
	const opts = { x: 100, snaps: [snap(1.7, 70), snap(2, 100), snap(2.1, 100)] };
	const { cuts, heads } = picture(q, 2.04, opts);
	const firstFlight = cuts.findIndex(c => Math.abs(c.from[0] - 172) < 1e-7 && Math.abs(c.from[1]) < 1e-7);
	assert.ok(firstFlight > 0);
	assert.ok(cuts.slice(0, firstFlight).some(c => c.from[1] < -1));
	for (const cut of cuts.slice(firstFlight)) near(cut.to[1], 0);
	point(cuts.at(-1).to, heads[0]);
	const straight = picture(q, 2.22, opts);
	assert.equal(straight.cuts.length, 1);
	point(straight.cuts[0].to, straight.heads[0]);
	assert.equal(picture(q, 2.67, opts).cuts.length, 0);
});

test('Второй молот сохраняет свою половину дуги при отпускании первого', () => {
	const q = [...cast];
	q[4] = 4;
	q.push(2000, Math.round((12.566 + Math.PI) * 1000), 4000);
	const { heads, cuts } = picture(q, 2.045);
	assert.equal(heads.length, 2);
	const second = cuts.slice(cuts.findLastIndex(c => c.sx === 0));
	point(second.at(-1).to, heads[1]);
	assert.ok(second.every(c => c.from[0] < -100));
});

test('Возврат к одному времени, редкий снимок и запасной лист сохраняют геометрию', () => {
	const q = [0, 0, -1, 126, 4, 100], at = .8;
	const full = picture(q, at);
	picture(q, at + 3);
	assert.deepEqual(picture(q, at), full);
	const fallback = picture(q, at, { own: false, missing: true });
	assert.deepEqual(fallback.heads, full.heads);
	assert.deepEqual(fallback.cuts.map(c => c.to), full.cuts.map(c => c.to));
	assert.ok(fallback.cuts.every(c => c.id === flame && c.opacity === .42));
});

test('Полная дуга охватывает около четверти круга, а за летящим бойком видно 1–1,5 головки', () => {
	for (const lite of [false, true]) {
		const { cuts } = picture(cast.slice(0, 6), 1.8, { lite });
		const [x, y] = cuts[0].from;
		const arc = -Math.atan2(y, x);
		assert.ok(arc >= 80 * Math.PI / 180 && arc <= Math.PI / 2);
		const headLength = 76; // Длина металла в горячем кадре листа молота.
		const flight = picture(cast, 2.22, { lite }).cuts;
		assert.equal(flight.length, 1);
		const [{ from, to, width }] = flight;
		const exposed = Math.hypot(to[0] - from[0], to[1] - from[1]) - headLength / 2;
		assert.ok(exposed >= headLength && exposed <= 1.5 * headLength);
		assert.ok(width >= .45 * headLength && width <= .65 * headLength);
	}
});

test('Горячая половина рисунка заполнена сплошным огнём', () => {
	const { width, height, px } = decodePng(readFileSync(new URL('../public/sprites/' + atlas[ribbon].file, import.meta.url)));
	for (let x = Math.floor(width / 2); x < width * .95; x++) {
		let run = 0, longest = 0;
		for (let y = 0; y < height; y++) {
			const alpha = px[4 * (y * width + x) + 3];
			run = alpha >= 220 ? run + 1 : 0;
			longest = Math.max(longest, run);
		}
		assert.ok(longest >= height / 2, 'Плотный поперечник у бойка');
	}
});
