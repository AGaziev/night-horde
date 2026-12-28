import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Room } from './game.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';

const hooks = registerHooks({ resolve(id, context, next) {
	return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
} });
const { Game } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();

const manifest = JSON.parse(readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));
function scene(lite = false) {
	const game = new Game({}), decoder = new SnapshotDecoder();
	const room = new Room('SALT', (pid, msg, json) => {
		if (pid === 1 && msg.t === 'start') game.begin(msg);
		if (pid === 1 && msg.t === 's') game.onSnapshot(decoder.decode(JSON.parse(json)));
	});
	room.addPlayer(1, 'P1', 'knight');
	room.addPlayer(2, 'P2', 'ranger');
	room.start();
	const [hero, ally] = room.heroes.values();
	Object.assign(hero, { x: 30, y: 20 });
	assert.ok(room.takeRelic(hero, 'salt'));
	const renderer = Object.assign(Object.create(Renderer.prototype), {
		lite, vx0: -200, vx1: 200, vy0: -200, vy1: 200,
		sprites: { ready: true, get(id) {
			const m = manifest[id];
			return m && { img: id, cw: m.cell[0], ch: m.cell[1], ax: m.anchor[0], ay: m.anchor[1],
				body: m.bodyRadius, frames: m.frames, fps: m.fps };
		} },
	});
	let turn, center, clip, path;
	const stack = [];
	const ctx = { save() { stack.push(clip); }, restore() { clip = stack.pop(); },
		beginPath() { path = []; }, moveTo() {}, clip() { clip = path.slice(); }, closePath() {},
		translate(...xy) { center = xy; }, rotate(a) { turn = a; }, arc(...args) { path.push(args); arcs.push(args); },
		drawImage(id, sx, sy, sw, sh, x, y, w, h) { calls.push({ id, sx, x, y, w, h, center, turn, clip }); } };
	const calls = [], arcs = [];
	function draw(tm) {
		calls.length = arcs.length = 0;
		game.view.tm = tm;
		game.applyEffects();
		renderer.drawItemZones(ctx, game, tm);
		renderer.drawSaltSparks(ctx, game);
		return calls.slice();
	}
	function snapshot(tm) {
		room.time = tm;
		room.snapshot();
	}
	snapshot(10);
	return { game, room, hero, ally, draw, arcs, snapshot };
}

test('Применение между снимками открывает и закрывает круг в серверные моменты, с усиленным радиусом', () => {
	const { game, room, hero, draw, arcs, snapshot } = scene();
	Object.assign(hero.mods, { areaMul: 1.2, durMul: 1.25 });
	room.time = 10.033;
	room.handle(1, { t: 'use' });
	const [field] = room.salts;
	snapshot(10.1);
	assert.equal(game.snaps.length, 2);
	assert.equal(draw(10.032).length, 0);
	assert.equal(draw(10.033)[0].id, 'salt_ring');
	assert.ok(arcs.some(row => row[4] - row[3] > 0 && row[4] - row[3] < Math.PI * 2));
	snapshot(11);
	const [base] = draw(11);
	assert.equal(game.salts.length, 1);
	assert.deepEqual(base.center, [field.x, field.y]);
	assert.equal(base.w * manifest.salt_ring.bodyRadius / manifest.salt_ring.cell[0], field.r);
	assert.equal(field.r, 156);
	assert.equal(game.salts[0].end, field.t);
	snapshot(15.1);
	assert.ok(draw(field.t - 0.001)[0].sx > base.sx);
	assert.equal(draw(field.t).length, 0);
	room.updateSalts();
	assert.equal(room.salts.length, 0);
});

test('Часы интерполяции ведут четыре секунды защиты через ключ и дельты', t => {
	let now = 100_000;
	t.mock.method(performance, 'now', () => now);
	const { game, room, hero, draw, snapshot } = scene();
	const born = 10 + 2 / 30, end = born + 4;
	let visibleFrames = 0;
	for (let frame = 1; frame <= 270; frame++) {
		now = 100_000 + frame * 1000 / 60;
		room.time = 10 + frame / 60;
		if (frame === 4) room.handle(hero.pid, { t: 'use' });
		if (frame % 6 === 0) snapshot(room.time);
		game.updateView(now / 1000);
		const tm = game.view.tm;
		const ring = draw(tm).find(call => call.id === 'salt_ring');
		assert.equal(!!ring, tm >= born && tm < end, 'время поля ' + tm);
		if (ring) {
			visibleFrames++;
			assert.equal(ring.w * manifest.salt_ring.bodyRadius / manifest.salt_ring.cell[0], 130);
		}
	}
	assert.ok(visibleFrames >= 239 && visibleFrames <= 241);
});

test('Возвращённая соль видна с тем же поворотом у края экрана, следующее применение меняет поворот', () => {
	const { game, room, hero, draw, arcs, snapshot } = scene();
	hero.x = 280;
	room.time = 10.03;
	room.useSalt(hero);
	snapshot(10.1);
	const turn = draw(11)[0].turn;
	game.salts.length = 0;
	game.restoreRelicField(room.resumeRelicField().rows, 11);
	assert.equal(draw(11)[0].turn, turn);
	assert.equal(arcs.length, 0);
	assert.ok(draw(14.029)[0].sx > 0);
	assert.equal(draw(14.03).length, 0);
	room.time = 40;
	room.useSalt(hero);
	snapshot(40.1);
	assert.notEqual(draw(41)[0].turn, turn);
});

for (const lite of [false, true]) {
	test('С первого кадра соль замкнута на серверном радиусе, а сверху растёт насыпь, lite=' + lite, () => {
		const { room, hero, draw, snapshot } = scene(lite);
		hero.mods.areaMul = 1.2;
		room.time = 10.02;
		room.useSalt(hero);
		const { r } = room.salts[0];
		const enemy = room.spawnEnemy('ghoul', [hero], 1);
		Object.assign(enemy, { x: hero.x - r, y: hero.y });
		room.time = 10.05;
		room.updateSalts();
		snapshot(10.1);
		assert.equal(draw(10.019).length, 0);
		let swept = 0;
		for (const tm of [10.02, 10.05, 10.30]) {
			const [ring, ...rest] = draw(tm);
			assert.equal(ring.id, 'salt_ring');
			assert.equal(ring.sx, 0);
			const [sector, outer, inner] = ring.clip;
			const angle = sector[4] - sector[3];
			assert.ok(sector[2] > outer[2]);
			assert.ok(angle > swept && angle < 2 * Math.PI);
			swept = angle;
			assert.deepEqual(outer, [0, 0, r + 2 * r / 130, 0, 2 * Math.PI]);
			assert.deepEqual(inner, [0, 0, r - 2 * r / 130, 0, -2 * Math.PI, true]);
			assert.equal(rest.some(row => row.id === 'salt_spark'), tm === 10.05);
		}
		assert.equal(draw(10.35)[0].clip, undefined);
	});

	test('Искра в точке серверного вытеснения, с пределом на толпу, lite=' + lite, () => {
		const { room, hero, ally, game, draw, snapshot } = scene(lite);
		room.time = 10.02;
		room.useSalt(hero);
		const spawn = (type, dx) => {
			const e = room.spawnEnemy(type, [hero], 1);
			Object.assign(e, { x: hero.x + dx, y: hero.y });
			return e;
		};
		const large = spawn('brute', 0);
		large.x = hero.x + 130 + large.r + 0.2; // Округлённый снимок выглядит как касание.
		const boss = spawn('boss', -80);
		boss.immuneT = 20;
		assert.ok(room.hurtEnemy(large, 1, ally) > 0);
		room.updateSalts();
		snapshot(10.1);
		assert.equal(draw(10.15).length, lite ? 2 : 3);
		assert.equal(game.saltSparks.length, 0);

		room.time = 11.033;
		large.x -= 0.5;
		for (let i = 0; i < 8; i++) spawn('ghoul', -125);
		room.updateSalts();
		assert.equal(large.x, hero.x + 130 + large.r);
		assert.equal(boss.x, hero.x - 80);
		snapshot(11.1);
		const sparks = tm => draw(tm).filter(row => row.id === 'salt_spark');
		assert.equal(sparks(11.032).length, 0);
		const first = sparks(11.033);
		assert.equal(first.length, lite ? 1 : 3);
		assert.equal(first[0].x + first[0].w / 2, hero.x + 130);
		assert.equal(first[0].y + first[0].h / 2, hero.y);
		assert.ok(sparks(11.18)[0].w < first[0].w);
		room.time = 11.13;
		large.x -= 1;
		room.updateSalts();
		snapshot(11.3);
		assert.equal(sparks(11.28).length, 0);
		room.time = 12;
		large.x -= 1;
		room.updateSalts();
		snapshot(12.1);
		assert.equal(sparks(12.1).length, 1);
	});
}
