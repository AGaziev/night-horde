// #440: protect the fallen hero and keep neighbouring damage visible.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { afterEach, beforeEach, test } from 'node:test';
import { PointerGlide, pointerBoxes } from '../public/js/edge-pointers.js';
import { Overlay } from '../public/js/display.js';
import { Room } from './game.js';
import { LordCamera } from '../public/js/lord-camera.js';
import { ENEMIES, ENEMY_TYPES, FINALE } from '../public/shared/content.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game, P } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
const { Squad } = await import('../public/js/squad-clarity.js');
hooks.deregister();

const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
beforeEach(() => { globalThis.document = { querySelectorAll: () => [] }; });
afterEach(() => {
	if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
	else delete globalThis.document;
});

const boss = ENEMY_TYPES.indexOf('boss');
function hero(pid, x, y, down = true) {
	return [pid, x, y, down ? 0 : 80, 100, 1, 0, 0, +down, down ? 40 : 0, 1, 0, []];
}
function hit(x, y, v, crit = false, t = 0) {
	return { x, y, v, crit, mine: true, t };
}

function scene(rows) {
	const game = new Game({});
	game.running = true;
	const snap = { p: rows, pMap: new Map(rows.map(row => [row[P.pid], row])) };
	game.view = { a: snap, b: snap, t: 1, et: 1, tm: 12 };
	for (const [pid] of rows) game.players.set(pid, { pid, name: 'P' + pid, hero: 'ranger', color: '#ffffff' });
	const r = Object.assign(Object.create(Renderer.prototype), {
		w: 1280, h: 720, camX: 0, camY: 0, zoom: 1, vx0: -700, vx1: 700, vy0: -420, vy1: 420,
		tmp: {}, heroMotion: new Map(), sprites: new Map(), ecount: {}, ex: {}, ey: {}, game,
	});
	const ink = [], names = [];
	const ctx = {
		beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, rotate() {}, ellipse() {}, arc() {}, stroke() {}, fill() {}, fillRect() {}, strokeText() {},
		save() {}, restore() {}, translate() {}, scale() {},
		measureText(text) {
			const half = String(text).length * 4;
			return { width: half * 2, actualBoundingBoxLeft: half, actualBoundingBoxRight: half,
				actualBoundingBoxAscent: 5, actualBoundingBoxDescent: 5 };
		},
		fillText(text, x, y) {
			if (/^P/.test(text)) names.push([text, x, y]);
			else if (/^\d/.test(text)) ink.push(String(text));
		},
	};
	function draw(numbers) {
		ink.length = names.length = 0;
		game.numbers = numbers;
		r.drawPlayers(ctx, game, 1);
		r.drawEffects(ctx, game);
		return ink.slice();
	}
	return { draw, r, game, names, ctx };
}

test('protect every visible fall, including name and ring, until rising or leaving the screen', () => {
	const a = hero(1, 0, 0), b = hero(2, 300, 10);
	const { draw, r } = scene([a, b]);
	const hits = [hit(0, 4, 10), hit(0, -38, 11), hit(37, 0, 12), hit(300, 10, 13, true), hit(39, 39, 14)];
	const original = structuredClone(hits);
	assert.deepEqual(draw(hits), ['14']);
	a[P.rev] = 0;
	r.camX = 0.75;
	assert.deepEqual(draw(hits), ['14']);
	a[P.st] = 0;
	r.camX = -341;
	assert.deepEqual(draw(hits), ['10', '11', '12', '14', '13!']);
	assert.deepEqual(hits, original);
});

test('crit pop and rise change the overlap, leaving adjacent hits intact', () => {
	const { draw } = scene([hero(1, 0, 0)]);
	assert.deepEqual(draw([hit(48, 0, 15, true), hit(54, 0, 16, true), hit(0, 48, 17)]), ['17', '16!']);
	assert.deepEqual(draw([hit(48, 0, 15, true, 0.4), hit(0, 48, 17, false, 0.6)]), ['15!']);
});

test('apply the Lord gesture offset before testing the final ink, including critical hits', () => {
	const fallen = hero(1, 0, -68);
	const { draw, r, game } = scene([fallen]);
	r.ecount[boss] = 1;
	r.ex[boss] = r.ey[boss] = [0];
	r.sprites.set('lord_slap', {});
	game.lordPoses = [{ kind: 'slap' }];
	const hits = [hit(0, 0, 18), hit(0, 0, 19, true), hit(110, 0, 20)];
	assert.deepEqual(draw(hits), ['20']);
	fallen[P.y] = 0;
	assert.deepEqual(draw(hits), ['18', '20', '19!']);
	r.sprites.clear();
	assert.deepEqual(draw(hits), ['20']);
});

test('coincident helper and fallen keep their names and anchor in either snapshot order', () => {
	const down = hero(1, 120, 10), helper = hero(2, 120, 10, false);
	for (const rows of [[down, helper], [helper, down]]) {
		const { draw, names } = scene(rows);
		draw([]);
		assert.deepEqual(names.map(a => a[0]), ['P2', 'P1']);
		assert.deepEqual(names[1], ['P1', 120, -24]);
		assert.ok(Math.abs(names[0][2] - names[1][2]) >= 14);
	}
});

test('Lord entrance retains every ally through the scaled local layer, then clears on the next frame', () => {
	const me = hero(1, 0, 0, false), atFeet = hero(2, 0, 0), other = hero(3, 140, 0);
	const { draw, r, game, ctx, names } = scene([atFeet, me, other]);
	game.me = 1;
	r.zoom = 0.35;
	r.lordFrame = { zoom: r.zoom };
	const hits = [hit(0, 0, 21), hit(140, 0, 22), hit(230, 0, 23)];
	assert.deepEqual(draw(hits), ['23']);
	r.drawPlayers(ctx, game, 1, true);
	assert.deepEqual(names.map(a => a[0]), ['P3', 'P1', 'P2']);
	const late = [];
	ctx.fillText = text => late.push(String(text));
	r.drawEffects(ctx, game);
	assert.deepEqual(late, ['23']);
	r.lordFrame = null;
	atFeet[P.st] = other[P.st] = 0;
	late.length = 0;
	draw(hits);
	assert.deepEqual(late.slice(-3), ['21', '22', '23']);
});

test('#643: числа у кольца своего героя между снимками падения и подъёма', () => {
	const room = new Room('RING', () => {});
	for (const pid of [1, 2]) room.addPlayer(pid, 'P' + pid, 'ranger');
	room.start();
	const [me, helper] = room.heroes.values();
	me.x = me.y = helper.y = 0;
	helper.x = 40;
	room.time = room.finPlan.lord;
	room.finaleLord([me, helper], 0);
	room.fin.r = room.fin.r1;
	room.downHero(me, 'contact');
	me.rev = 95;
	const previous = room.snapshot();
	room.time += 0.1;
	room.updateRevive(0.1);
	const down = room.snapshot();
	room.time += 0.1;
	room.updateRevive(0.1);
	const up = room.snapshot();

	const { draw, game, r } = scene(down.p);
	game.me = me.pid;
	game.onSnapshot(previous);
	game.onSnapshot(down);
	game.onSnapshot(up);
	// Каждый кадр выбирается по времени отрисовки независимо от предыдущего.
	function displayAt(tm) {
		game.renderTm = null;
		game.updateView(game.clockRef + tm);
	}
	displayAt(previous.tm + 0.001);
	assert.ok(game.isAlive());
	assert.equal(game.view.b.pMap.get(me.pid)[P.st], 1);
	const camera = new LordCamera(FINALE, ENEMIES.boss.r);
	r.lordFrame = camera.frame(game.finale(), 0, [], game.local, r.w, r.h, 1, () => 210);
	r.zoom = r.lordFrame.zoom;
	r.squad = new Squad();
	r.squad.update(game);

	// Кольцо увеличено относительно ног. Числа внутри и снаружи обода должны остаться.
	const scale = 0.78 / r.zoom, radius = 28 * scale, cy = 14 * 0.95 * (1 - scale);
	const hits = [hit(radius, cy, 24), hit(0, cy - radius, 25, true), hit(radius + 20, cy, 26), hit(0, -34, 7)];
	assert.deepEqual(draw(hits), ['26', '7']);
	const allyCrit = { ...hit(radius + 20, cy, 27, true), mine: false };
	assert.deepEqual(draw([allyCrit]), ['27!']);
	displayAt(down.tm - 0.001);
	assert.equal(game.view.b.pMap.get(me.pid)[P.st], 1);
	assert.deepEqual(draw(hits), ['26', '7']);
	displayAt(down.tm + 0.001);
	assert.equal(game.view.b.pMap.get(me.pid)[P.st], 0);
	assert.deepEqual(draw(hits), ['24', '26', '7', '25!']);
});

test('entrance restores the canvas even before the local row arrives', () => {
	const { draw, r, game, ctx } = scene([hero(2, 80, 0)]);
	game.me = 1;
	r.zoom = 0.35;
	r.lordFrame = { zoom: r.zoom };
	let depth = 0;
	ctx.save = () => depth++;
	ctx.restore = () => depth--;
	draw([]);
	r.drawPlayers(ctx, game, 1, true);
	assert.equal(depth, 0);
});

// #695: a fallen teammate is found at a glance.
test('a board stands over every fallen hero in sight, the name above it', () => {
	const down = hero(1, 0, 0), up = hero(2, 200, 0, false), far = hero(3, 3000, 0);
	const { draw, r, game, ctx, names } = scene([down, up, far]);
	const sign = { frames: 4, fps: 5, cw: 48, ch: 80, ax: 24, ay: 78, img: {} };
	r.sprites.set('down_sign', sign);
	draw([]);
	const at = Object.fromEntries(names.map(([name, , y]) => [name, y]));
	assert.ok(at.P1 < -4 - 78 * 0.7 && at.P2 > at.P1, `the name clears the board: ${at.P1}`);
	const asked = [];
	r.visible = (x, y) => { asked.push(x); return Math.abs(x) < 700; };
	r.fallenFor = (pid) => { asked.push('sign ' + pid); return 1; };
	r.calm = () => true;
	ctx.drawImage = () => {};
	r.drawFallenSigns(ctx, game, 5);
	assert.deepEqual(asked, [0, 'sign 1', 3000]);
	asked.length = 0;
	r.fallenHidden = new Set([1]);
	r.drawFallenSigns(ctx, game, 5);
	assert.deepEqual(asked, [0, 3000], 'no board while a pointer shows the way');
});

test('a body cut by the window edge or under a panel is out of sight; the border does not blink', () => {
	const { r } = scene([hero(1, 0, 0)]);
	r.arrowBox = { panels: [{ l: 10, t: 22, r: 270, b: 98 }] };
	const sees = (x, y, pid = 1) => r.seesFallen({ x, y }, pid);
	assert.equal(sees(640, 360), true);
	assert.equal(sees(140, 60), false, 'under the panel');
	assert.equal(sees(640, 712, 2), false, 'cut by the edge');
	assert.equal(sees(640, 698, 2), false, 'still pointed at on the border');
	assert.equal(sees(640, 698, 3), true, 'the same place when he comes from the field');
	assert.equal(sees(640, 690, 2), true);
});

function pointerHud(r) {
	Object.assign(r, { allyArrows: [], arrowBuf: [], itemArrows: [] });
	const rect = (left, top, right, bottom) => ({
		left, top, right, bottom, width: right - left, height: bottom - top,
	});
	const hud = new Map([['.hud-center > *', rect(540, 22, 740, 100)]]);
	globalThis.document = {
		querySelector: () => null,
		querySelectorAll: selectors => selectors.split(', ').filter(s => hud.has(s))
			.map(s => ({ getBoundingClientRect: () => hud.get(s) })),
	};
	r.arrowBox = { at: -1 };
	r.overlay = { mm: { getBoundingClientRect: () => rect(0, 0, 0, 0) } };
	return { hud, rect };
}

test('#733: пузыри учитывают появление и исчезновение баннера между замерами HUD', () => {
	const { r } = scene([]);
	const { hud, rect } = pointerHud(r);
	hud.set('#toasts > *', rect(900, 170, 1260, 206));
	r.updateArrowBox(1);
	const initial = r.arrowBox.bubblePanels;
	const banner = { l: 196, t: 207, r: 1084, b: 282 };
	hud.set('#banner', rect(banner.l, banner.t, banner.r, banner.b));
	r.updateArrowBox(1 + 1 / 60);
	assert.deepEqual(r.arrowBox.bubblePanels, [...r.arrowBox.panels, ...r.arrowBox.passing]);
	assert.ok(r.arrowBox.bubblePanels.some(p => p.t === banner.t && p.b === banner.b));
	hud.delete('#banner');
	r.updateArrowBox(1 + 2 / 60);
	assert.deepEqual(r.arrowBox.bubblePanels, initial);
});

test('#733: указатель аванпоста проходит под полосой босса на прямой к цели', t => {
	const { r, game } = scene([hero(1, 0, 0, false)]);
	game.me = 1;
	game.view.b.it = [];
	game.view.b.op = { status: 'active', posts: [[2, 0, -2582, 3, 6, 0, 6]] };
	const { hud, rect } = pointerHud(r);
	const boss = rect(400, 112, 880, 150);
	function frame(index) {
		const a = r.arrowList(game, 1 + index / 60).find(a => a.kind === 'outpost');
		assert.equal(a.x, 640);
		assert.ok(a.y < 360);
		return pointerBoxes(a.x, a.y, a.cap, r.captionSize(a), a.size);
	}
	const below = boxes => boxes.every(box => box.t > boss.bottom);
	hud.set('#hud-boss', boss);
	assert.ok(below(frame(-60)), 'при входе с уже видимым боссом указатель сразу под полосой');
	hud.delete('#hud-boss');
	const initial = frame(0);
	assert.ok(initial.every(box => box.t < boss.bottom && box.b > boss.top),
		'до появления полосы и стрелка, и подпись занимают её место');
	hud.set('#hud-boss', boss);
	for (let i = 1; i <= 3; i++) assert.ok(below(frame(i)), `полоса свободна в кадре ${i}`);
	const settled = frame(4)[0].t;
	hud.delete('#hud-boss');
	const returning = frame(5)[0].t;
	assert.ok(returning < settled && returning > initial[0].t, 'после исчезновения полосы указатель скользит обратно');
});

test('#733: увеличенная стрелка упавшего сверху освобождает полосу босса в первом кадре', t => {
	const { r, game } = scene([hero(1, 0, 0, false), hero(2, 0, -2582)]);
	game.me = 1;
	game.view.b.it = [];
	const { hud, rect } = pointerHud(r);
	const bar = rect(400, 122, 880, 153);
	const peak = Math.PI / 12;
	const arrowAt = now => r.arrowList(game, now).find(a => a.kind === 'down');
	assert.equal(arrowAt(peak - 1 / 60).x, 640);
	hud.set('#hud-boss', bar);
	const arrow = arrowAt(peak);
	assert.equal(arrow.x, 640);
	assert.equal(arrow.ang, -Math.PI / 2);
	assert.ok(arrow.y < 360 && arrow.pulse > 2);
	// У SVG центр по x равен 3, кончик расположен на 14, снаружи ещё 1 пиксель обводки.
	const tip = arrow.y - (14 - 3 + 1) * arrow.pulse;
	assert.ok(tip >= bar.bottom, `верх стрелки ${tip}, низ полосы ${bar.bottom}`);
});

test('#733: союзник в (640, 148) получает стрелку сразу, в том числе при смещении камеры', t => {
	for (const camX of [0, 50]) {
		const { r, game } = scene([hero(1, 0, 0, false), hero(2, 0, -212), hero(3, 130, 40, false), hero(4, -110, 30, false)]);
		game.me = 1;
		game.view.b.it = [];
		const { hud, rect } = pointerHud(r);
		hud.set('#hud-boss', rect(400, 122, 880, 153));
		r.camX = camX;
		const a = r.arrowList(game, Math.PI / 12).find(a => a.kind === 'down');
		assert.equal(a.x, 640 - camX);
		assert.equal(a.ang, -Math.PI / 2);
		assert.equal(a.size, 42);
		assert.equal(a.y, 222);
	}
});

// Девять букв по обе стороны центра (72 px), обводка 1,5 px; здоровье на y + 22.
function drawNamedPlayer(r, game, ctx, playerY) {
	r.dpr = 1;
	game.me = 1;
	ctx.getTransform = () => ({ a: 1, b: 0, c: 0, d: 1, e: 640, f: playerY });
	game.players.get(1).name = 'Щ'.repeat(18);
	r.drawPlayers(ctx, game, 0);
	return { left: 566.5, right: 713.5, top: playerY - 40.5, bottom: playerY + 32 };
}

test('#733: при падении в (640, 128) стрелка десять кадров указывает на союзника сбоку от своего героя', t => {
	for (const playerY of [360, 420]) {
		const { r, game, ctx } = scene([hero(1, 0, 0, false), hero(2, 0, 128 - playerY),
			hero(3, 130, 40, false), hero(4, -110, 30, false)]);
		r.camY = 360 - playerY;
		game.me = 1;
		game.view.b.it = [];
		const { hud, rect } = pointerHud(r);
		const own = drawNamedPlayer(r, game, ctx, playerY);
		hud.set('#hud-boss', rect(400, 122, 880, 153));
		hud.set('#banner', rect(196, 207, 1084, 282));
		const moves = t.mock.method(PointerGlide.prototype, 'move');
		const positions = [];
		let expectedX = 0;
		for (let i = 0; i < 10; i++) {
			const a = r.arrowList(game, Math.PI / 12 + i / 60).find(a => a.kind === 'down');
			assert.ok(a, `стрелка видна в кадре ${i + 1}`);
			assert.equal(moves.mock.callCount(), i + 1);
			const radius = Math.ceil((Math.hypot(11, 10) + 1) * 1.35 * (1.7 - 0.7 * i / 60 / 1.2) * 1.15);
			assert.equal(a.size, radius);
			const side = Math.sign(a.x - 640);
			const edge = 640 + side * (72 + 1.5 + 3 + radius);
			expectedX = i ? expectedX + (edge - expectedX) * (1 - Math.exp(-14 / 60)) : edge;
			assert.ok(Math.abs(a.x - expectedX) < 0.001);
			assert.equal(a.y, playerY);
			assert.equal(a.ang, Math.atan2(128 - a.y, 640 - a.x));
			for (const b of pointerBoxes(a.x, a.y, a.cap, r.captionSize(a), a.size)) {
				assert.ok(b.r <= own.left - 2.999 || b.l >= own.right + 2.999 || b.t >= own.bottom + 2.999 || b.b <= own.top - 2.999);
				assert.ok(b.t >= 282 + 2.999);
			}
			positions.push(a.x.toFixed(3));
		}
		moves.mock.restore();
		t.diagnostic(`y = ${playerY}, x по кадрам: ${positions.join(', ')}`);
	}
});

function pointerScene(rows) {
	const frame = scene(rows);
	const { r, game } = frame;
	game.me = 1;
	game.view.b.it = [];
	Object.assign(r, { allyArrows: [], arrowBuf: [], itemArrows: [],
		arrowBox: { at: Infinity, w: r.w, h: r.h, l: 28, r: 1252, t: 100, b: 692,
			mmX: Infinity, mmY: Infinity, panels: [], passing: [], obs: [], soft: [] } });
	return frame;
}

test('pointers: the fallen take their places first, every ally has an own one in a steady order', () => {
	const rows = [hero(1, 0, 0, false), hero(2, 1500, 40, false), hero(3, 1500, 0), hero(4, 1500, 90, false), hero(5, -1500, 0, false)];
	const { r, game } = pointerScene(rows);
	const order = [];
	const edge = r.edgeArrow;
	r.edgeArrow = function (s, a) { order.push(a.id); return edge.call(this, s, a); };
	const list = r.arrowList(game, 1);
	assert.deepEqual(order, ['h3', 'h2', 'h4', 'h5']);
	assert.equal(list.at(-1).id, 'h3', 'the fallen is drawn on top');
	assert.equal(list.at(-1).y, 360, 'стрелка упавшего на прямой к цели уже в первом кадре');
	assert.ok(list.at(-1).x > 640, 'упавший справа');
	assert.match(list.at(-1).name, /^P3 · 1500 ед\.$/);
	assert.deepEqual(list.filter((a) => a.kind === 'ally').map((a) => a.name), ['P2', 'P4', 'P5']);
	rows.reverse();
	order.length = 0;
	r.arrowList(game, 1.02);
	assert.deepEqual(order, ['h3', 'h2', 'h4', 'h5'], 'the order of the snapshot changes nothing');
});

// Независимый эталон вырезает из поля занятые прямоугольники. В каждом оставшемся
// прямоугольнике ближайшую точку даёт проекция цели, а на луче — конец отрезка.
function nearestInField(target, size, caption, panels, hero = { left: 608, right: 672, top: 312, bottom: 392 }) {
	const dx = target.x - 640, dy = target.y - 360, distance = Math.hypot(dx, dy);
	const c = distance ? dx / distance : 0, s = distance ? dy / distance : -1;
	const outside = target.x < 0 || target.x > 1280 || target.y < 0 || target.y > 720;
	const edge = outside ? Math.min(612 / Math.abs(c), 332 / Math.abs(s)) : distance;
	const anchor = outside ? { x: 640 + edge * c, y: 360 + edge * s } : target;
	panels = [...panels, hero];
	const offset = Math.min((caption.w / 2 + size) / Math.abs(c), (caption.h / 2 + size) / Math.abs(s));
	const icon = [-size, -size, size, size];
	const label = [-c * offset - caption.w / 2, -s * offset - caption.h / 2,
		-c * offset + caption.w / 2, -s * offset + caption.h / 2];
	let cells = [[Math.max(28, 4 - icon[0], 4 - label[0]), Math.max(28, 4 - icon[1], 4 - label[1]),
		Math.min(1252, 1276 - icon[2], 1276 - label[2]), Math.min(692, 716 - icon[3], 716 - label[3])]];
	function cut(left, top, right, bottom) {
		cells = cells.flatMap(([l, t, r, b]) => {
			if (r <= left || l >= right || b <= top || t >= bottom) return [[l, t, r, b]];
			return [[l, t, left, b], [right, t, r, b], [Math.max(l, left), t, Math.min(r, right), top],
				[Math.max(l, left), bottom, Math.min(r, right), b]].filter(([x, y, X, Y]) => x <= X && y <= Y);
		});
	}
	for (const p of panels) for (const [l, t, r, b] of [icon, label]) {
		cut(p.left - 3 - r, p.top - 3 - b, p.right + 3 - l, p.bottom + 3 - t);
	}
	const body = size + 32;
	cut(target.x - body, target.y - body, target.x + body, target.y + body);
	let ray = Infinity, beside = Infinity, spots = [], hasSide = false;
	const span = (lo, hi, origin, step) => step ? [(lo - origin) / step, (hi - origin) / step].sort((a, b) => a - b)
		: lo <= origin && origin <= hi ? [-Infinity, Infinity] : [Infinity, -Infinity];
	for (const [l, t, r, b] of cells) {
		const x = span(l, r, 640, c), y = span(t, b, 360, s);
		const first = Math.max(0, x[0], y[0]), last = Math.min(edge, x[1], y[1]);
		if (last >= first) ray = Math.min(ray, edge - last);
		const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
		for (const [minX, maxX, side] of [[l, Math.min(r, hero.left - 3 - size), true],
			[Math.max(l, hero.right + 3 + size), r, true], [l, r, false]]) {
			if (minX > maxX || (hasSide && !side)) continue;
			if (side && !hasSide) { beside = Infinity; hasSide = true; }
			const nearest = { x: clamp(640, minX, maxX), y: clamp(360, t, b) };
			const d = Math.hypot(nearest.x - 640, nearest.y - 360);
			if (d < beside - 1e-9) spots = [];
			beside = Math.min(beside, d);
			if (d <= beside + 1e-9) spots.push(nearest);
		}
	}
	// Доли прямого пути, покрытые свободными ячейками, должны сомкнуться от 0 до 1.
	function clearPath(from, to) {
		const spans = cells.map(([l, t, r, b]) => {
			const x = span(l - 1e-9, r + 1e-9, from.x, to.x - from.x);
			const y = span(t - 1e-9, b + 1e-9, from.y, to.y - from.y);
			return [Math.max(0, x[0], y[0]), Math.min(1, x[1], y[1])];
		}).sort((a, b) => a[0] - b[0]);
		let end = 0;
		for (const [lo, hi] of spans) {
			if (lo > end) break;
			end = Math.max(end, hi);
		}
		return end >= 1;
	}
	if (Number.isFinite(ray)) spots = [{ x: anchor.x - ray * c, y: anchor.y - ray * s }];
	return { ray, spots, clearPath };
}

function pointerGrid() {
	const { r, game, ctx } = scene([hero(1, 0, 0, false)]);
	const { hud, rect } = pointerHud(r);
	const own = drawNamedPlayer(r, game, ctx, 360);
	const bar = rect(400, 122, 880, 153), banner = rect(196, 207, 1084, 282);
	const name = 'Аванпост 2 · 2582 ед.', caption = { w: 144, h: 18 };
	r.overlay.labelSizes = new Map([['✦ ' + name, caption]]);
	function panels(state, now) {
		if (state & 1) hud.set('#hud-boss', bar); else hud.delete('#hud-boss');
		if (state & 2) hud.set('#banner', banner); else hud.delete('#banner');
		r.updateArrowBox(now);
	}
	function frame(target, size, now) {
		const a = r.edgeArrow(target, { id: 'post', size, name, icon: '✦' });
		if (a && now != null) r.glideArrows([a], now);
		if (a) for (const b of pointerBoxes(a.x, a.y, a.cap, caption, size)) {
			assert.ok(b.l >= 3.999 && b.t >= 3.999 && b.r <= 1276.001 && b.b <= 716.001);
			for (const p of [...hud.values(), own]) {
				assert.ok(b.r <= p.left - 2.999 || b.l >= p.right + 2.999 || b.b <= p.top - 2.999 || b.t >= p.bottom + 2.999);
			}
		}
		return a;
	}
	return { r, rect, hud, panels, frame, field: (target, size) => nearestInField(target, size, caption, [...hud.values()], own) };
}

test('#733: сетка 1280×720, ближайшая стрелка с подписью при смене полосы и баннера', t => {
	const grid = pointerGrid();
	const counts = { ray: 0, beside: 0, impossible: 0 };
	let cases = 0;
	// Числовая погрешность 0,001 пикселя. Случайных данных нет.
	function check(x, y, size) {
		const target = { x, y }, { ray, spots, clearPath } = grid.field(target, size);
		const a = grid.frame(target, size);
		counts[!spots.length ? 'impossible' : Number.isFinite(ray) ? 'ray' : 'beside']++;
		cases++;
		if (!spots.length) return assert.equal(a, null);
		const ang = Number.isFinite(ray) ? Math.atan2(y - 360, x - 640) : Math.atan2(y - a.y, x - a.x);
		assert.ok(a?.placed && Math.abs(a.ang - ang) < 1e-9 && clearPath(a, a));
		assert.ok(spots.some(p => Math.hypot(a.x - p.x, a.y - p.y) < 0.001), JSON.stringify({ x, y, size }));
	}
	for (let state = 0; state < 4; state++) {
		grid.panels(state, 1 + cases / 1e6);
		for (const size of [19, 42]) {
			for (let y = 0; y <= 720; y += 20) for (let x = 0; x <= 1280; x += 20) check(x, y, size);
			check(640, 128, size);
			check(640, 148, size);
			check(640, 360 - 2582, size);
			check(640 + 1500, 360, size);
		}
	}
	grid.hud.set('#banner', grid.rect(400, 0, 880, 470));
	grid.r.updateArrowBox(2);
	check(640, 128, 42);
	t.diagnostic(JSON.stringify({ cases, ...counts }));
	assert.equal(cases, (65 * 37 + 4) * 8 + 1);
});

test('#733: при смене панелей стрелка скользит по свободному пути или сразу перескакивает через препятствие', t => {
	const grid = pointerGrid();
	let cases = 0, jumps = 0;
	for (let x = 0; x <= 1280; x += 20) for (let y = 0; y <= 720; y += 20) {
		const target = { x, y };
		for (const size of [19, 42]) for (let before = 0; before < 4; before++) for (let after = 0; after < 4; after++) {
			if (before === after) continue;
			grid.panels(before, ++cases);
			const a = grid.frame(target, size, cases);
			grid.panels(after, cases + 1 / 60);
			const b = grid.frame(target, size, cases + 1 / 60), field = grid.field(target, size);
			const where = JSON.stringify({ x, y, size, before, after });
			assert.ok(a?.placed && b?.placed && field.clearPath(b, b), where);
			assert.ok(field.spots.some(p => {
				const dx = p.x - a.x, dy = p.y - a.y, distance = Math.hypot(dx, dy);
				const glide = distance > 0.05 && field.clearPath(a, p);
				const f = glide ? Math.min(1 - Math.exp(-14 / 60), 1300 / 60 / distance) : 1;
				return Math.hypot(a.x + dx * f - b.x, a.y + dy * f - b.y) < 0.001;
			}), where);
			if (!field.clearPath(a, b)) jumps++;
		}
	}
	assert.equal(cases, 65 * 37 * 2 * 12);
	t.diagnostic(`Переходов ${cases}, скрытых кадров 0, переходов через препятствие ${jumps}`);
});

test('#733: если баннер закрыл путь, указатель переходит на луч в том же кадре', t => {
	const { r } = scene([hero(1, 0, 0, false)]);
	const { hud, rect } = pointerHud(r);
	const target = { x: 340, y: 80 }, name = 'Аванпост 2 · 2582 ед.';
	r.overlay.labelSizes = new Map([['✦ ' + name, { w: 144, h: 18 }]]);
	const frame = now => {
		r.updateArrowBox(now);
		const a = r.edgeArrow(target, { id: 'post', size: 42, name, icon: '✦' });
		r.glideArrows(a ? [a] : [], now);
		return a;
	};
	hud.set('#hud-boss', rect(400, 122, 880, 153));
	const first = frame(1);
	assert.ok(first?.placed);
	// Справа от баннера остаётся свободный отрезок луча перед героем.
	hud.set('#banner', rect(196, 207, 455, 282));
	assert.ok(pointerBoxes(first.x, first.y, first.cap, { w: 144, h: 18 }, 42)
		.some(b => b.l < 455 && b.r > 196 && b.b > 207 && b.t < 282));
	const next = frame(1 + 1 / 60);
	const field = nearestInField(target, 42, { w: 144, h: 18 }, [...hud.values()]);
	assert.ok(next?.placed && Number.isFinite(field.ray));
	assert.ok(Math.abs(Math.hypot(next.x - target.x, next.y - target.y) - field.ray) < 0.001);
	assert.ok(frame(1 + 19 / 60)?.placed);
	hud.set('#banner', rect(196, 207, 1084, 282));
	const blocked = nearestInField(target, 42, { w: 144, h: 18 }, [...hud.values()]);
	assert.equal(blocked.ray, Infinity);
	const side = frame(1.8);
	assert.ok(blocked.spots.some(p => Math.hypot(p.x - side.x, p.y - side.y) < 0.001));
	assert.equal(side.ang, Math.atan2(target.y - side.y, target.x - side.x));
	hud.set('#banner', rect(0, 0, 1280, 720));
	assert.equal(frame(2), null);
	hud.delete('#banner');
	assert.ok(frame(2 + 1 / 60)?.placed);
});

test('при смене прямой стрелка скользит, а подпись остаётся рядом на каждом кадре', () => {
	const ally = hero(2, -1042, 353);
	const { r, game } = pointerScene([ally]);
	r.arrowBox.panels.push({ l: 0, t: 350, r: 420, b: 720 });
	const w = 140, h = 18;
	const label = { style: {}, offsetWidth: w, offsetHeight: h, classList: { remove() {} }, removeAttribute() {} };
	const root = { style: {} }, svg = { style: {} };
	const overlay = Object.assign(Object.create(Overlay.prototype), {
		pool: [{ root, svg, label, poly: { setAttribute() {} } }], labelSizes: new Map([['✝ P2 · 1100 ед.', { w, h, kind: 'down' }]]),
	});
	r.overlay = overlay;
	const translation = style => {
		const match = /^translate\(([-\d.]+)px,([-\d.]+)px\)$/.exec(style.transform);
		assert.ok(match, style.transform);
		return { x: Number(match[1]), y: Number(match[2]) };
	};
	function frame(i) {
		const list = r.arrowList(game, i / 60);
		assert.equal(list.length, 1);
		const [a] = list;
		assert.ok(a.placed);
		assert.equal(a.ang, Math.atan2(ally[P.y], ally[P.x]), 'стрелка смотрит на цель');
		overlay.arrows(list);
		const icon = translation(root.style), offset = translation(label.style);
		const cx = offset.x + w / 2, cy = offset.y + h / 2;
		// По одной оси края касаются, по другой проекции пересекаются. CSS округляет до 0,1 px.
		assert.ok(Math.abs(Math.max(Math.abs(cx) - w / 2, Math.abs(cy) - h / 2) - a.size) <= 0.1,
			'подпись касается своей стрелки');
		assert.ok(cx * (640 - icon.x) + cy * (360 - icon.y) > 0, 'подпись с внутренней стороны');
		return { icon, offset, caption: { x: icon.x + offset.x, y: icon.y + offset.y } };
	}
	const start = frame(0);
	ally[P.x] = -1043;
	ally[P.y] = 351;
	let last = start;
	for (let i = 1; i <= 60; i++) {
		const next = frame(i);
		for (const key of ['icon', 'offset', 'caption']) {
			const d = Math.hypot(next[key].x - last[key].x, next[key].y - last[key].y);
			assert.ok(d <= 24, `${key}, кадр ${i}: скачок ${d.toFixed(1)} px`);
		}
		last = next;
	}
	assert.ok(Math.abs(last.icon.y - start.icon.y) > 100, 'стрелка перешла на соседнюю прямую');
	assert.ok(Math.abs(last.offset.y - start.offset.y) > 24, 'подпись повернулась вместе со стрелкой');
});

test('повторное падение после подъёма заново выделяет стрелку', () => {
	const ally = hero(2, 1300, 0);
	const { r, game } = pointerScene([ally]);
	const pulse = t => r.arrowList(game, t)[0].pulse;
	const first = pulse(0);
	const period = Math.PI / 3; // полный период обычной пульсации
	assert.ok(pulse(2 * period) < first);
	ally[P.st] = 0;
	assert.equal(r.arrowList(game, 2 * period + 0.1)[0].kind, 'ally');
	ally[P.st] = 1;
	assert.ok(Math.abs(pulse(3 * period) - first) < 1e-9);
});

test('упавший за видимым списком союзников получает указатель', t => {
	const { r, game } = pointerScene([hero(2, 540, -265)]);
	r.arrowBox.at = -Infinity; // прочитать панели из DOM
	const rect = { left: 1120, top: 22, right: 1270, bottom: 134, width: 150, height: 112 };
	const panel = { getBoundingClientRect: () => rect };
	const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
	t.after(() => {
		if (original) Object.defineProperty(globalThis, 'document', original);
		else delete globalThis.document;
	});
	globalThis.document = { querySelector: () => null,
		querySelectorAll: selector => selector.split(',').some(s => s.trim() === '#hud-allies') ? [panel] : [] };
	r.overlay = { mm: { getBoundingClientRect: () => ({ width: 0 }) } };
	assert.equal(r.arrowList(game, 1)[0]?.kind, 'down');
	panel.hidden = true;
	assert.equal(r.arrowList(game, 2).length, 0);
});

test('игровой кадр рисует табличку над упавшим и убирает её после подъёма', () => {
	const ally = hero(2, 150, 20);
	const { r, game, ctx } = pointerScene([ally]);
	const image = {}, drawn = [];
	r.sprites.set('down_sign', { frames: 1, fps: 1, cw: 48, ch: 80, ax: 24, ay: 78, img: image });
	ctx.drawImage = img => drawn.push(img);
	ctx.setTransform = () => {};
	for (const name of Object.getOwnPropertyNames(Renderer.prototype)) {
		if (name.startsWith('draw') && name !== 'draw' && name !== 'drawFallenSigns') r[name] = () => {};
	}
	Object.assign(r, { ctx, baseZoom: 1, dpr: 1, trackSlowPuddles() {}, updateMinimap() {},
		overlay: { hurt() {}, peak() {}, arrows() {} }, dprCtl: { frame() {} } });
	r.draw(game, 1 / 60);
	assert.deepEqual(drawn, [image]);
	ally[P.st] = 0;
	drawn.length = 0;
	r.draw(game, 1 / 60);
	assert.deepEqual(drawn, []);
});
