import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { weaponLevel } from '../public/shared/content.js';
import { smithyOrbitCode, smithyOrbitRadius } from '../public/shared/smithy-weapons.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game, P } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
const { Squad } = await import('../public/js/squad-clarity.js');
hooks.deregister();

test('#662: Path accelerates prediction until the run ends, including a reconnect to classical rules', () => {
	const g = new Game({});
	g.begin({ smithy: true });
	assert.equal(g.speedMul(), 1);
	g.smithy = { gear: ['path'] };
	assert.equal(g.speedMul(), 1.10);
	g.begin({});
	assert.equal(g.speedMul(), 1);
	assert.equal(g.smithy, null);
});

test('#662: the return pulse visibly travels inward, ordinary rings still expand', () => {
	const g = new Game({});
	g.effect(['buildring', 300, 400, 100, 1, 1]);
	g.effect(['buildring', 300, 400, 100, 1]);
	assert.deepEqual(g.rings.map(r => [r.r0, r.r1]), [[100, 12], [25, 100]]);
});

// События проходят тем же путём, что и эффекты из сетевого снимка.
function blastScene(size, forgeLevels = true) {
	const g = new Game({});
	g.forgeLevels = forgeLevels;
	const snap = { p: Array.from({ length: size }, (_, i) => [i + 1]) };
	const hit = (x, r = 100) => g.effect(['buildring', x, 0, r, 3, 2], snap);
	return { g, hit, snap };
}

test('#842: соседние подрывы дают одну вспышку, дальний и более крупный сохраняют свой радиус', () => {
	const { g, hit } = blastScene(8);
	for (const x of [0, 5, -12, 25, 240]) hit(x);
	hit(0, 200);
	assert.deepEqual(g.rings.map(r => [r.x, r.r0, r.r1]), [[0, 25, 100], [240, 25, 100], [0, 50, 200]]);
	const single = blastScene(1);
	single.hit(0);
	for (const key of ['life', 'fill', 'color', 'r0', 'r1']) assert.equal(g.rings[0][key], single.g.rings[0][key]);
});

test('#842: повторный удар не продлевает яркую вспышку, на исходе вспышки загорается новая', () => {
	const { g, hit } = blastScene(8);
	hit(0);
	g.rings[0].t = .10;
	hit(0);
	assert.equal(g.rings.length, 1);
	assert.equal(g.rings[0].t, .10);
	g.rings[0].t = .25;
	hit(0);
	assert.deepEqual(g.rings.map(r => r.t), [.25, 0]);
});

test('#842: сливаются только подрывы меток в большом отряде Кузни', () => {
	for (const [size, forge, expected] of [[1, true, 2], [4, true, 2], [8, false, 2], [5, true, 1], [8, true, 1]]) {
		const { g, hit, snap } = blastScene(size, forge);
		g.effect(['buildring', 0, 0, 100, 1], snap);
		g.effect(['buildring', 0, 0, 100, 3, 1], snap);
		hit(0);
		hit(0);
		g.effect(['boom', 0, 0, 60, 1]);
		assert.equal(g.rings.length, expected + 3);
		assert.ok(g.rings[1].r0 > g.rings[1].r1);
		assert.equal(g.rings.at(-1).color, '#ef9a9a');
	}
});

test('#842: одиночная Петарда в большом отряде сохраняет полную вспышку', () => {
	const { g, hit } = blastScene(8);
	hit(10, 55);
	assert.equal(g.rings.length, 1);
	const { x, y, t, life, r0, r1, color, fill } = g.rings[0];
	assert.deepEqual([x, y, t, life, r0, r1, color, fill], [10, 0, 0, .33, 13.75, 55, '#ff9d55', true]);
});

test('#842: Петарда после «Кипения» видна на той же цели', () => {
	const { g, hit, snap } = blastScene(5);
	g.effect(['buildring', 0, 0, 51, 3], snap);
	g.updateEffects(.2);
	hit(0, 55);
	assert.deepEqual(g.rings.map(q => [q.r1, q.t]), [[51, .2], [55, 0]]);
});

// Все эти события приходят без признака подрыва. Их вид совпадает с обычным
// кольцом в записях прежней версии и не даёт права объединять вспышки.
for (const [source, radius] of [
	['Кипение', 51], ['Огненная лужа Полевой лаборатории', 42], ['Жар Ореола', 22],
	['Пепельная печать', 66], ['Удар молота', 100], ['Перековка', 100], ['Первичный взрыв прежней Кузни', 62],
]) {
	test(`#842: ${source} после Петарды сохраняет своё кольцо`, () => {
		const { g, hit, snap } = blastScene(5);
		hit(0, 100);
		g.updateEffects(.2);
		g.effect(['buildring', 0, 0, radius, 3], snap);
		assert.deepEqual(g.rings.map(q => [q.r1, q.t]), [[100, .2], [radius, 0]]);
	});
}

// Подмена холста записывает реальные вызовы атласа, включая кадр и размер.
function paintBlasts(g, layers = [false, true]) {
	const calls = [];
	let transform;
	const ctx = { setTransform(...matrix) { transform = matrix; }, drawImage(...args) { calls.push({ args, transform }); } };
	const art = { cw: 96, ch: 96, ax: 48, ay: 48, img: {} };
	const renderer = Object.assign(Object.create(Renderer.prototype), {
		sprites: { get: id => id === 'forge_firecracker' ? art : null },
		k: 1, ox: 0, oy: 0, vx0: -1000, vx1: 1000, vy0: -500, vy1: 500,
	});
	for (const front of layers) renderer.drawFirecrackers(ctx, g.rings, g.view.tm, front);
	return calls;
}

for (const effects of ['full', 'lite']) for (const loaded of [true, false]) {
	test(`#842: залп со своей и чужой Петардой, ${effects}, лист ${loaded ? 'есть' : 'отсутствует'}`, () => {
		const { g, hit, snap } = blastScene(5);
		g.me = 1;
		g.visual.effects = effects;
		snap.tm = 10;
		snap.p = snap.p.map(([pid], i) => [pid, i * 240, 0]);
		snap.pMap = new Map(snap.p.map(row => [row[0], row]));
		Object.assign(g.view, { a: snap, b: snap, et: 1, tm: 10 });
		for (const x of [0, 3, 240, 245]) hit(x);
		g.effect(['buildring', 80, 0, 50, 1], snap);
		const calls = [];
		let x;
		const ctx = {
			beginPath() {}, arc(cx) { x = cx; }, fill() {},
			stroke() { assert.ok(this.globalAlpha > 0); calls.push(['кольцо', x]); },
		};
		const renderer = Object.assign(Object.create(Renderer.prototype), {
			game: g, squad: new Squad(), lite: effects === 'lite',
			vx0: -640, vx1: 640, vy0: -360, vy1: 360,
			sprites: { get: id => loaded && id === 'forge_firecracker' ? { cw: 96 } : null },
			rotBlit(ctx, sheet, frame, x) { calls.push(['спрайт', x]); }, endRot() {},
		});
		renderer.squad.update(g);
		assert.deepEqual(g.rings.filter(r => r.blastCount).map(r => [r.by, r.blastCount]), [[1, 2], [2, 2]]);
		for (const age of [-.01, 0, .15]) {
			g.view.tm = snap.tm + age;
			g.updateEffects(0);
			calls.length = 0;
			for (const front of [false, true]) renderer.drawFirecrackers(ctx, g.rings, g.view.tm, front);
			const blasts = calls.slice().sort((a, b) => a[1] - b[1]);
			const kind = loaded ? 'спрайт' : 'кольцо';
			assert.deepEqual(blasts, age < 0 ? [] : [[kind, 0], [kind, 240]]);
			// Общий проход после красной кромки рисует только соседний приём.
			renderer.drawRings(ctx, g, g.rings);
			assert.deepEqual(calls.slice(blasts.length), [['кольцо', 80]]);
		}
	});
}

test('#842: от события до углей, сгущение усиливает пик с пределом', () => {
	const { g, hit, snap } = blastScene(5);
	snap.tm = 10;
	g.view.tm = 10.065;
	hit(0);
	const single = paintBlasts(g);
	assert.equal(single.length, 1);
	assert.equal(single[0].args[1], 0);
	for (let n = 0; n < 3; n++) hit(0);
	const peak = paintBlasts(g);
	assert.ok(peak[0].args[7] > single[0].args[7]);
	for (let n = 0; n < 100; n++) hit(0);
	assert.deepEqual(paintBlasts(g), peak);
	for (const [age, frame] of [[.125, 1], [.180, 2], [.220, 2]]) {
		g.view.tm = 10 + age;
		g.updateEffects(.001);
		assert.equal(paintBlasts(g)[0].args[1], frame * 96);
	}
	// Снимок в прошлом уже остыл, даже если принят только сейчас.
	const late = blastScene(8);
	late.snap.tm = 20;
	late.g.view.tm = 20.20;
	late.hit(0);
	assert.equal(paintBlasts(late.g)[0].args[1], 192);
	late.g.view.tm = 21;
	late.hit(500);
	assert.equal(late.g.rings.length, 1);
	const future = blastScene(8);
	future.snap.tm = 1;
	future.g.view.tm = .9;
	future.hit(0);
	assert.equal(paintBlasts(future.g).length, 0);
	future.g.view.tm = 1;
	future.g.updateEffects(.001);
	assert.equal(paintBlasts(future.g).length, 1);
});

test('#842: в очереди снимков число урона ждёт первого кадра сердцевины', () => {
	const { g, snap } = blastScene(8);
	const fx = [['hit', 12, 30, 9], ['buildring', 12, 30, 55, 3, 2]];
	g.visual.numbers = 'all';
	for (let i = 0; i < 3; i++) g.onSnapshot({ ...snap, tm: 12 + i * .1, fx: i === 0 ? fx : [] });
	g.view.tm = 11.9995;
	g.applyEffects();
	assert.equal(g.numbers.length, 0);
	assert.equal(paintBlasts(g).length, 0);
	g.view.tm = 12;
	g.applyEffects();
	assert.equal(g.numbers.length, 1);
	assert.equal(paintBlasts(g, [true]).length, 1);
});

test('#842: только большая Кузня рисует спрайты, за кадр не больше 48', () => {
	for (const size of [1, 4, 5]) {
		const { g, hit, snap } = blastScene(size);
		hit(0);
		g.effect(['buildring', 10, 5, 50, 3], snap);
		assert.equal(paintBlasts(g).length, size === 5 ? 1 : 0);
	}
	const { g, hit } = blastScene(8);
	for (let i = 0; i < 80; i++) hit(i * 15 - 600, 12);
	hit(5000, 12);
	const wave = paintBlasts(g);
	assert.equal(wave.length, 10);
	assert.ok(new Set(wave.map(q => q.transform[0])).size > 1, 'разный поворот');
	for (const [i, ring] of g.rings.entries()) ring.t = i % 2 ? .14 : .060;
	const tails = paintBlasts(g, [false]), cores = paintBlasts(g, [true]);
	assert.equal(tails.length, 38);
	assert.equal(cores.length, 10);
	assert.deepEqual(paintBlasts(g), [...tails, ...cores]);
	assert.deepEqual(new Set(tails.map(q => q.args[1])), new Set([96, 192]), 'соседние фазы расходятся');
	assert.ok(cores.every(q => q.args[1] === 0 && q.args[7] > 1.6 * 12));
	const { g: outside, hit: distant } = blastScene(8);
	distant(5000);
	assert.equal(paintBlasts(outside).length, 0);
	const code = Renderer.prototype.draw.toString();
	const ground = code.indexOf('this.drawFirecrackers(ctx, game.rings, tm, false)');
	const front = code.indexOf('this.drawFirecrackers(ctx, game.rings, tm, true)');
	assert.ok(ground >= 0 && ground < code.indexOf('this.drawWarns('));
	assert.ok(code.indexOf('this.drawEnemies(') > ground && code.indexOf('this.drawEnemies(') < front);
	for (const layer of ['drawWarnEdges', 'drawPlayers', 'drawHostile']) assert.ok(code.indexOf('this.' + layer + '(') > front, layer);
	const atlas = new URL('../public/sprites/', import.meta.url);
	const meta = JSON.parse(readFileSync(new URL('manifest.json', atlas))).forge_firecracker;
	const png = readFileSync(new URL(meta.file, atlas));
	assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [meta.cell[0] * meta.frames, meta.cell[1]]);
});

test('#842: на 90 мс жар уходит под тела. Острые кончики достигают радиуса подрыва', () => {
	const { g, hit } = blastScene(8);
	hit(0); hit(80); hit(250);
	for (const t of [.030, .060, .089, .090, .130, .180]) {
		for (const q of g.rings) q.t = t;
		const cores = paintBlasts(g, [true]), tails = paintBlasts(g, [false]);
		assert.equal(cores.length, t < .09 ? 2 : 0);
		assert.equal(tails.length, t < .09 ? 0 : 3);
		if (t === .060) assert.ok(cores.every(q => q.args[7] >= 2 * 100));
		if (t === .180) assert.ok(tails.every(q => q.args[1] === 192));
	}
});

test('#662: another hero’s aura and both hammer skins use the authoritative radius and sweep', () => {
	const g = new Game({});
	const renderer = Object.create(Renderer.prototype);
	const row = [2];
	g.view.b = { p: [row] };
	g.meta(2).hero = 'smith';
	g.playerPos = () => ({ x: 0, y: 0 });
	const radii = [];
	const ctx = {
		save() {}, restore() {}, rotate() {}, fillRect() {}, rect() {}, beginPath() {}, closePath() {},
		fill() {}, stroke() {}, moveTo() {}, lineTo() {}, setLineDash() {},
		translate(x, y) { radii.push(Math.hypot(x, y)); },
		arc(x, y, r) { radii.push(r); },
	};
	row[P.w] = [['aura', 5, 0, 0, 0, 0, 1430]];
	renderer.drawAuras(ctx, g, 0);
	assert.equal(radii.pop(), weaponLevel('aura', 5).radius * 1.43);
	const code = smithyOrbitCode(['prism', 'sickle'], true, false);
	const def = weaponLevel('orbit', 5);
	row[P.w] = [['orbit', 5, 0, 0, 0, code, 1170]];
	renderer.sprites = { get: () => ({ frames: 1, fps: 1 }) };
	renderer.rotBlit = (_, sheet, frame, x, y) => radii.push(Math.hypot(x, y));
	renderer.endRot = () => {};
	for (const skin of [false, true]) {
		if (skin) g.looks.set(2, { attack: 'orbit', row: 0 });
		for (const tm of [0.25 / def.rps, 0.75 / def.rps]) {
			renderer.drawOrbits(ctx, g, tm);
			assert.equal(radii.length, def.count);
			radii.forEach((r, i) => assert.ok(Math.abs(r - smithyOrbitRadius(tm, def.rps, i, def.radius * 1.17, code)) < 1e-8));
			radii.length = 0;
		}
	}
});
