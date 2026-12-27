// #440: protect the fallen hero and keep neighbouring damage visible.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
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
	assert.match(list.at(-1).name, /^P3 · 1500 ед\.$/);
	assert.deepEqual(list.filter((a) => a.kind === 'ally').map((a) => a.name), ['P2', 'P4', 'P5']);
	rows.reverse();
	order.length = 0;
	r.arrowList(game, 1.02);
	assert.deepEqual(order, ['h3', 'h2', 'h4', 'h5'], 'the order of the snapshot changes nothing');
});

test('при смене прямой стрелка скользит, а подпись остаётся рядом на каждом кадре', () => {
	const ally = hero(2, -1042, 353);
	const { r, game } = pointerScene([ally]);
	r.arrowBox.panels.push({ l: 0, t: 350, r: 420, b: 720 });
	const w = 140, h = 18;
	const label = { style: {}, offsetWidth: w, offsetHeight: h, classList: { remove() {} }, removeAttribute() {} };
	const root = { style: {} }, svg = { style: {} };
	const overlay = Object.assign(Object.create(Overlay.prototype), {
		pool: [{ root, svg, label, poly: { setAttribute() {} } }], labelSizes: new Map([['✝ P2 · 1100 ед.', { w, h }]]),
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
