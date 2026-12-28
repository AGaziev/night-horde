import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { stepMobility } from './mobility.js';
import { Room } from './game.js';
import { DASH, HERO_VERBS } from '../public/shared/content.js';
import { generator } from '../public/shared/arsenal.js';

const hooks = registerHooks({ resolve(id, ctx, next) {
	return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, ctx);
} });
const { Game } = await import('../public/js/game.js');
const art = await import('../public/js/evo-spearmaiden.js');
hooks.deregister();
const manifest = JSON.parse(readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));

test('Таран раздвигает двух упырей, сохраняя общий луч другого оружия', () => {
	const random = Math.random;
	Math.random = generator(849);
	try {
		const room = new Room('RAM', () => {});
		room.addPlayer(1, 'Копейщица', 'spearmaiden');
		assert.ok(room.start());
		const h = room.heroes.get(1);
		h.mods.critChance = 0;
		const enemies = [[80, -12], [160, 12], [100, 100]].map(([dx, dy]) => {
			const e = room.spawnEnemy('ghoul', [h], 1, [h.x + dx, h.y + dy]);
			e.maxHp = e.hp = 1000;
			return e;
		});
		room.rebuildGrid();
		const [left, right, outside] = enemies, y = h.y;
		const other = ['buildbeam', h.x, y, h.x + HERO_VERBS.spearmaiden.reach, y];
		room.fx.push(other);
		room.handle(1, { t: 'dash', x: 1, y: 0, run: room.runLog.id, request: 1, expiresAt: Date.now() + 1400 });
		assert.ok(left.y < y - 12 && right.y > y + 12);
		assert.ok(right.hp < left.hp && left.hp < 1000);
		assert.equal(outside.hp, 1000);
		assert.equal(outside.y, y + 100);
		assert.deepEqual(room.fx.filter(ev => ev[0] === 'buildbeam'), [other, [...other, h.pid]]);
	} finally { Math.random = random; }
});

test('По снимку союзника таран не повторяется после возврата отката, Призма остаётся лучом', () => {
	const g = new Game({});
	g.begin({ players: [{ pid: 2, hero: 'spearmaiden' }] });
	const row = [2, 0, 0, 100, 100, 1, 0, 10, 0, 0, -.6, .8];
	g.onSnapshot({ tm: 10, p: [row], mob: [[2, 0, 0, 0, 12]] });
	g.onSnapshot({ tm: 10.05, p: [[2, -36, 48, ...row.slice(3)]], fx: [['buildbeam', 0, 0, -155, 207], ['buildbeam', 0, 0, -156, 208]], mob: [[2, 1, 20.6, .1, 10.6]] });
	assert.equal(g.spearRams.size, 1);
	const ram = g.spearRams.get(2);
	assert.ok(Math.hypot(ram.x, ram.y) < 1e-10);
	assert.deepEqual([ram.ux,ram.uy], [-.6,.8]);
	g.view.tm = 10.06;
	assert.equal(art.ramPose(g, 2), ram);
	g.onSnapshot({ tm: 10.1, p: [[2, -72, 96, ...row.slice(3)]], mob: [[2, 1, 19.9, .05, 9.9]] });
	assert.equal(g.spearRams.get(2), ram);
	g.applyEffects();
	assert.deepEqual(g.zaps.map(z => z.pts), [[0, 0, -155, 207]]);
	g.effect(['buildbeam', 0, 0, -156, 208], g.latest());
	assert.deepEqual(g.zaps[1].pts, [0, 0, -156, 208]);
	g.view.tm = 10.25;
	assert.equal(art.ramPose(g, 2), null);
	g.reset();
	assert.equal(g.spearRams.size, 0);
});

test('На пике острие доходит до конца удара, при возврате сохраняет толщину в обоих режимах', () => {
	const { reach } = HERO_VERBS.spearmaiden;
	const renderer = { tmp: {}, sprites: { get(id) {
		const [cw, ch] = manifest[id].cell;
		return { img: id, cw, ch };
	} } };
	for (const lite of [false, true]) {
		renderer.lite = lite;
		for (const age of [.056, .13, DASH.duration, .22]) {
			const ram = { x: 0, y: 0, ux: 1, uy: 0, start: 2 };
			const x = Math.min(1, age / DASH.duration) * DASH.distance;
			const game = { me: 1, view: { tm: 2 + age }, playerPos: () => ({ x, y: 0 }), spearRams: new Map([[1, ram]]) };
			const calls = [], ctx = { save() {}, restore() {}, translate() {}, rotate() {}, globalAlpha: 1,
				drawImage(...args) { calls.push(args); } };
			art.drawRamTurf(ctx, renderer, game);
			assert.equal(calls[0][0], 'ram_turf');
			art.drawRamSpear(ctx, renderer, game, ram, x, 0, true);
			const tip = calls.at(-1);
			assert.equal(tip[0], 'ram_pike');
			assert.deepEqual(tip.slice(3,5), [56, 32]);
			assert.equal(tip[7], 56 * 1.1);
			const end = x - 26 + tip[5] + tip[7];
			if (age <= DASH.duration) assert.ok(Math.abs(end - reach) < 1e-9);
			else assert.ok(end < reach);
			assert.ok(calls.length <= 5, 'след и пика вместе — до пяти штампов');
		}
	}
});

test('У края поля союзник упирается ногами в границу, след начинается с настоящего старта', () => {
	const g = new Game({});
	g.begin({ players: [{ pid: 2, hero: 'spearmaiden' }] });
	const row = [2, 99989, 0, 100, 100, 1, 0, 10, 0, 0, 1, 0];
	g.onSnapshot({ tm: 9.9, p: [row], mob: [[2, 0, 0, 0, 12]] });
	g.onSnapshot({ tm: 10.1, p: [[2, 100000, ...row.slice(2)]], fx: [['buildbeam', 99989, 0, 100249, 0, 2]], mob: [[2, 1, 22, .05, 12]] });
	assert.equal(g.spearRams.get(2).x, 99989);
	g.view.tm = 10.39;
	g.updateEffects(0);
	assert.equal(g.spearRams.size, 0);
});

test('Свой таран получает точный старт из подтверждения, отказ и обычный рывок Орды 2.0 его не показывают', () => {
	for (const [ruleset, ok, expected] of [['pve', true, 1], ['pve', false, 0], ['living', true, 0]]) {
		const g = new Game({ send() {} });
		g.me = 1;
		g.begin({ ruleset, mobilityRun: 'ram', serverNow: Date.now(), players: [{ pid: 1, hero: 'spearmaiden' }] });
		g.onSnapshot({ tm: 9.9, p: [[1, 310.6, -24.8, 100, 100, 1, 0, 10, 0, 0, 1, 0]] });
		g.view.b = g.latest();
		g.view.tm = 9.9;
		assert(g.requestDash({ vector: () => ({ x: -.8, y: -.6 }) }));
		g.acceptDash({ run: 'ram', request: g.pendingDash, ok, epoch: 1, x: 310.6, y: -24.8,
			dx: -.8, dy: -.6, readyAt: 22, cooldown: 12 });
		assert.equal(g.spearRams.size, expected);
		assert.equal(art.ramPose(g, 1), null);
		if (expected) {
			g.view.tm = 10.06;
			assert.deepEqual(art.ramPose(g, 1), { epoch: 1, x: 310.6, y: -24.8, ux: -.8, uy: -.6, start: 10 });
		}
	}
});

test('Диагональный удар доходит до серверного конца линии, задевает край элиты и щадит неуязвимого босса', () => {
	const room = new Room('EDGE', () => {});
	room.addPlayer(1, 'Копейщица', 'spearmaiden');
	assert(room.start());
	const h = room.heroes.get(1), ux = -.6, uy = .8;
	const { reach, width } = HERO_VERBS.spearmaiden;
	function target(kind, along, side, elite = false) {
		const e = room.spawnEnemy(kind, [h], 1, [h.x, h.y]);
		if (elite) room.setElite(e, 'armored');
		e.x += ux * along - uy * (width + e.r + side);
		e.y += uy * along + ux * (width + e.r + side);
		return e;
	}
	const edge = target('brute', reach - 1, -1, true);
	const wide = target('brute', reach - 1, 1, true);
	const far = target('ghoul', reach + 1, -width);
	const boss = target('boss', 140, -width);
	boss.immuneT = room.time + 1;
	const untouched = [wide, far, boss].map(e => [e.hp, e.x, e.y]);
	room.rebuildGrid();
	room.handle(1, { t: 'dash', run: room.runLog.id, request: 1, expiresAt: Date.now() + 1000, x: ux, y: uy });
	assert(edge.hp < edge.maxHp);
	assert.deepEqual([wide, far, boss].map(e => [e.hp, e.x, e.y]), untouched);

	const ram = { ux, uy, x: h.x, y: h.y, start: room.time };
	const sheet = { cw: manifest.ram_pike.cell[0], ch: manifest.ram_pike.cell[1] };
	let origin, angle, tip;
	const ctx = { save() {}, restore() {}, scale() {}, globalAlpha: 1,
		translate(x, y) { origin = [x, y]; }, rotate(a) { angle = a; },
		drawImage(...args) { tip = args[5] + args[7]; } };
	// Интерполяция героя может дать поперечное смещение относительно линии.
	art.drawRamSpear(ctx, { sprites: { get: () => sheet } }, { view: { tm: ram.start + .08 } },
		ram, h.x + ux * 96 - uy * 3, h.y + uy * 96 + ux * 3, true);
	assert(Math.hypot(origin[0] + Math.cos(angle) * tip - (h.x + ux * reach),
		origin[1] + Math.sin(angle) * tip - (h.y + uy * reach)) < 1e-9);
});

test('Отмена до подтверждения, чужой рывок и поздний снимок после разворота не создают выпад', () => {
	const g = new Game({ send() {} });
	g.me = 1;
	g.begin({ mobilityRun: 'ram', players: [{ pid: 1, hero: 'spearmaiden' }, { pid: 2, hero: 'knight' }] });
	const p = [1, 0, 0, 100, 100, 1, 0, 10, 0, 0, 1, 0];
	g.onSnapshot({ tm: 10, p: [p] });
	assert(g.requestDash({ vector: () => ({ x: 1, y: 0 }) }));
	const msg = { run: 'ram', request: g.pendingDash, ok: true, epoch: 1, x: 0, y: 0, dx: 1, dy: 0, readyAt: 22, cooldown: 12 };
	g.cancelDash();
	g.acceptDash(msg);
	g.onSnapshot({ tm: 10.05, p: [[2, ...p.slice(1)]], mob: [[2, 1, 22, .1, 12]] });
	g.onSnapshot({ tm: 10.15, p: [[1, 180, 0, ...p.slice(3, 10), 0, -1]], mob: [[1, 1, 22, 0, 12]] });
	assert.equal(g.spearRams.size, 0);
});

test('Повтор ответа и снимка не начинает таран второй раз, в том числе после конца позы', () => {
	const g = new Game({ send() {} });
	g.me = 1;
	g.begin({ mobilityRun: 'ram', players: [{ pid: 1, hero: 'spearmaiden' }] });
	const p = [1, 0, 0, 100, 100, 1, 0, 10, 0, 0, 1, 0];
	g.onSnapshot({ tm: 9.9, p: [p] });
	assert(g.requestDash({ vector: () => ({ x: 1, y: 0 }) }));
	const msg = { run: 'ram', request: g.pendingDash, ok: true, epoch: 1, x: 0, y: 0, dx: 1, dy: 0, readyAt: 22, cooldown: 12 };
	g.view.tm = 10.12;
	g.acceptDash(msg);
	const ram = g.spearRams.get(1);
	assert.equal(ram.start, 10);
	const snap = { tm: 10.1, p: [[1, 120, ...p.slice(2)]], mob: [[1, 1, 22, .05, 12]] };
	g.onSnapshot(snap);
	g.acceptDash(msg);
	g.onSnapshot(snap);
	assert.equal(g.spearRams.get(1), ram);
	g.view.tm = 10.4;
	g.updateEffects(0);
	g.onSnapshot({ tm: 12, p: [p], mob: [[1, 1, 22, 0, 12]] });
	g.acceptDash(msg);
	g.onSnapshot(snap);
	assert.equal(g.spearRams.size, 0);
});

test('Сервер отказал Копейщице в капкане, а удар и рывок Стража не дают ей позу тарана', () => {
	const g = new Game({ send() {} });
	const room = new Room('CANCEL', (pid, m) => { if (pid === 1 && m.t === 'dash') g.acceptDash(m); });
	room.addPlayer(1, 'Копейщица', 'spearmaiden');
	room.addPlayer(2, 'Страж', 'knight');
	assert(room.start());
	g.me = 1;
	g.begin(room.startMsg());
	g.onSnapshot(room.snapshot());
	const h = room.heroes.get(1), guard = room.heroes.get(2);
	const enemy = room.spawnEnemy('brute', [guard], 1, [guard.x + 30, guard.y]);
	assert(g.requestDash({ vector: () => ({ x: 1, y: 0 }) }));
	// Капкан сработал между отправкой запроса и его обработкой.
	h.trap = { x: h.x, y: h.y };
	const move = { t: 'dash', x: 1, y: 0, run: room.runLog.id, request: 1, expiresAt: Date.now() + 1000 };
	room.handle(1, move);
	assert.equal(g.pendingDash, 0);
	assert.equal(h.moveEpoch ?? 0, 0);
	h.trap = null;
	room.handle(2, move);
	assert.equal(guard.moveEpoch, 1);
	room.rebuildGrid();
	const blade = guard.weapons.get('whip');
	blade.t = 0;
	room.castWeapon(guard, 'whip', blade, 1 / 30);
	assert(enemy.hp < enemy.maxHp);
	room.time += .05;
	const snap = room.snapshot();
	g.onSnapshot(snap);
	assert.equal(g.spearRams.size, 0);
	assert.deepEqual(snap.fx.filter(ev => ev[0] === 'buildbeam'), []);
});

for (const wall of [false, true]) {
	test(wall ? 'Подход к стене между снимками: обе камеры показывают линию от 99975'
		: 'Первый кадр урона: острие на 260, живая цель на 259, сосед погиб', () => {
		const tabs = new Map(), keys = new Map();
		let request, ack;
		const room = new Room('LINE', (pid, msg, json) => {
			const tab = tabs.get(pid);
			if (!tab) return;
			if (msg.t === 'dash') {
				ack = msg;
				tab.game.acceptDash(msg);
			}
			if (msg.t === 's') {
				const wire = JSON.parse(json);
				keys.set(pid, !!wire.K);
				tab.game.onSnapshot(tab.decoder.decode(wire));
			}
		});
		room.addPlayer(1, 'Копейщица', 'spearmaiden');
		room.addPlayer(2, 'Напарник', 'knight');
		assert(room.start());
		const [h, partner] = room.heroes.values();
		const origin = wall ? 99975 : 30;
		h.x = origin - 30; h.y = 0;
		partner.x = h.x - 45; partner.y = 70;
		h.mods.critChance = 0;
		for (const pid of [1, 2]) {
			const game = new Game({ send(msg) { request = msg; } });
			game.me = pid;
			game.begin(room.startMsg());
			tabs.set(pid, { game, decoder: new SnapshotDecoder() });
		}
		const far = room.spawnEnemy('ghoul', [h], 1, [origin + 259, 0]);
		far.hp = far.maxHp = 200;
		const second = room.spawnEnemy('ghoul', [h], 1, [origin + 260, 4]);
		second.hp = 1;
		const gone = room.spawnEnemy('ghoul', [h], 1, [origin + 260, 2]);
		gone.hp = gone.maxHp = 1000;
		const twin = room.spawnEnemy('twin', [h], 1, [origin + 260, 8]);
		twin.maxHp = 1000;
		twin.hp = 501;
		room.time = 9.9;
		room.snapshot();
		room.time = 10;
		room.handle(1, { t: 'pos', epoch: 0, seq: 1, x: origin, y: 0, fx: 1, fy: 0 });
		assert.equal(h.x, origin);
		room.rebuildGrid();
		assert(tabs.get(1).game.requestDash({ vector: () => ({ x: 1, y: 0 }) }));
		room.handle(1, request);
		assert(ack.ok && second.dead && far.hp < 200 && gone.hp < 1000);
		// Эта цель уже за пределами видимости, а другая погибла в том же пакете.
		gone.y += 10000;
		assert(twin.hp <= twin.maxHp / 2);
		room.bossTick(twin, h, 260, -1, 0, 0, 0);
		assert(twin.split && twin.dead);
		if (wall) for (let i = 0; i < 3; i++) {
			room.time += 1 / 30;
			stepMobility(room, 1 / 30);
		}
		assert.equal(h.x, wall ? 100000 : origin);
		room.needKey.add(2);
		const impact = room.snapshot();
		assert.deepEqual([...keys.values()], [false, true]);
		const contact = impact.fx.find(ev => ev[0] === 'hit' && ev[1] === origin + 259);
		assert.equal(contact[3], HERO_VERBS.spearmaiden.dmg);
		for (const { game } of tabs.values()) {
			const frame = tm => {
				game.clockRef = 0;
				game.renderTm = null;
				game.updateView(tm);
				game.applyEffects();
			};
			frame(9.9995);
			assert.equal(game.numbers.length, 0);
			assert.equal(art.ramPose(game, 1), null);
			frame(impact.tm);
			const ram = art.ramPose(game, 1);
			assert.deepEqual(ram, { epoch: ack.epoch, start: ack.readyAt - ack.cooldown, x: ack.x, y: ack.y, ux: ack.dx, uy: ack.dy });
			assert(!game.enemyPos(second.id, {}) && !game.enemyPos(gone.id, {}));
			assert.equal(game.enemyPos(twin.id, {}), null);
			assert.equal(room.bosses.filter(e => e.bk === 'half' && game.enemyPos(e.id, {})).length, 2);
			assert.equal(game.enemyPos(far.id, {}).y, Math.round(far.y));
			assert.notEqual(far.y, 0);
			assert(game.numbers.some(n => n.v === contact[3]));
			assert.equal(game.zaps.length, 0);
			const pos = game.playerPos(1, {});
			let tail, tip;
			const ctx = { save() {}, restore() {}, rotate() {}, translate(x) { tail = x; },
				drawImage(...args) { tip = tail + args[5] + args[7]; }, globalAlpha: 1 };
			for (const age of wall ? [.1] : [0, .016, .033, .055]) {
				frame(10 + age);
				art.drawRamSpear(ctx, { sprites: { get: () => ({ cw: 240, ch: 32 }) } }, game, ram, pos.x, pos.y, game.me === 1);
				assert.equal(tip, origin + 260);
			}
			const count = game.numbers.length;
			game.onSnapshot(impact);
			game.applyEffects();
			assert.equal(game.numbers.length, count);
			assert.equal(game.spearRams.get(1), ram);
			assert.equal(game.zaps.length, 0);
		}
	});
}

test('Рывок в упор в кольцо не рисует таран ни по ответу, ни по чужому лучу в снимке', () => {
	const g = new Game({ send() {} });
	g.me = 1;
	g.begin({ mobilityRun: 'wall', players: [{ pid: 1, hero: 'spearmaiden' }] });
	const p = [1, 426, 0, 100, 100, 1, 0, 10, 0, 0, 1, 0];
	g.onSnapshot({ tm: 10, p: [p] });
	assert(g.requestDash({ vector: () => ({ x: 1, y: 0 }) }));
	g.acceptDash({ run: 'wall', request: g.pendingDash, ok: true, epoch: 1, x: 426, y: 0, dx: 1, dy: 0, readyAt: 10, cooldown: 0 });
	g.onSnapshot({ tm: 10.05, p: [p], mob: [[1, 1, 10, .1, 0]], fx: [['buildbeam', 426, 0, 686, 0]] });
	assert.equal(g.spearRams.size, 0);
});
