import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { Room } from './game.js';
import { tickArsenal } from './arsenal-combat.js';
import { gearOf } from '../public/shared/arsenal.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { Net } from '../public/js/net.js';
import { ENEMY_TYPES } from '../public/shared/content.js';

const hooks = registerHooks({
	resolve(name, context, next) {
		return next(name.startsWith('/shared/') ? new URL('../public' + name, import.meta.url).href : name, context);
	},
});
const { Renderer } = await import('../public/js/render.js');
const { Game, P } = await import('../public/js/game.js');
const { collectSkins, drawWeapons } = await import('../public/js/evo-weapons.js');
hooks.deregister();
const manifest = JSON.parse(readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));
const BROOM = 'evo_witch_broom', GHOUL = 'evo_witch_ghoul_rider';

function fight(side, lite, own = side === 1) {
	const game = new Game({ send() {} });
	game.me = own ? 1 : 2;
	game.begin({
		smithy: true, forgeItems: true, forgeLevels: true,
		players: [
			{ pid: 1, hero: 'witch', x: 100, y: 100, fx: side, fy: 0 },
			{ pid: 2, hero: 'ranger', x: 160, y: 100, fx: 1, fy: 0 },
		],
	});
	const sheets = new Map(Object.entries(manifest).map(([id, m]) => [id, {
		id, img: id, flip: id, cw: m.cell[0], ch: m.cell[1], ax: m.anchor[0], ay: m.anchor[1], frames: m.frames,
	}]));
	const renderer = {
		drawHeroSprite(ctx, art, x, y) {
			ctx.drawImage(art.img, 0, 0, art.cw, art.ch, x - art.ax / 2, y + 13 - art.ay / 2, art.cw / 2, art.ch / 2);
		},
		lite, apart: true, tmp: {}, skins: new Map(), heroSkins: new Map(),
		sprites: { ready: true, get: id => sheets.get(id), tinted: id => sheets.get(id) } };
	const draws = [], shadows = [], stack = [];
	let matrix = [1, 0, 0, 1, 0, 0];
	const ctx = {
		globalAlpha: 1,
		save() { stack.push([matrix.slice(), this.globalAlpha]); },
		restore() { [matrix, this.globalAlpha] = stack.pop(); },
		translate(x, y) {
			const [a, b, c, d] = matrix;
			matrix[4] += a*x + c*y;
			matrix[5] += b*x + d*y;
		},
		scale(x, y) {
			matrix[0] *= x; matrix[1] *= x;
			matrix[2] *= y; matrix[3] *= y;
		},
		rotate(angle) {
			const [a, b, c, d, x, y] = matrix, cos = Math.cos(angle), sin = Math.sin(angle);
			matrix = [a*cos + c*sin, b*cos + d*sin, c*cos - a*sin, d*cos - b*sin, x, y];
		},
		drawImage(id, sx, sy, sw, sh, dx, dy, w, h) {
			const art = sheets.get(id);
			// Экранная точка середины хвата в рисунках, независимо от сдвига холста.
			const x = dx + art.ax * w / sw, y = dy + art.ay * h / sh;
			const [a, b, c, d, tx, ty] = matrix;
			draws.push({ id, pose: [a, b, c, d, tx + a*x + c*y, ty + b*x + d*y], scale: Math.hypot(a, b) * w / sw });
		},
		ellipse(x, y, r) { shadows.push([x, y, r]); },
		beginPath() {}, fill() {}, moveTo() {}, lineTo() {}, closePath() {},
	};
	const snap = (tm, broom, fx = [], hat = 0) => {
		const row = [1, 100, 100, 10, 10, 1, 0, 10, 0, 0, side, 0, []];
		row[P.arsenal] = Array(9).fill(0).concat([[broom, hat, 0, []]]);
		game.onSnapshot({ tm, p: [row, [2, 160, 100, 10, 10, 1, 0, 10, 0, 0, 1, 0, []]], e: [7, ENEMY_TYPES.indexOf('ghoul'), 100, 100, 100, 0], fx });
	};
	function showAt(tm) {
		// Часы стенда совпадают с серверными: кадр на границе попадает ровно во время снимка.
		game.clockRef = 0;
		game.renderTm = null;
		game.updateView(tm);
		game.applyEffects();
	}
	function frame(tm) {
		showAt(tm);
		game.updateEffects(0);
		draws.length = shadows.length = 0;
		collectSkins(renderer, game);
		drawWeapons(ctx, renderer, game, tm, 'ground');
		for (const skin of [renderer.heroSkins.get(1), renderer.skins.get(7)]) {
			if (!skin) continue;
			const y = 100 - (skin.lift || 0), info = { fx: side, fy: 0, foot: 13, moving: true };
			skin.under?.(ctx, 100, y, info);
			skin.over?.(ctx, 100, y, info);
		}
		drawWeapons(ctx, renderer, game, tm, 'front');
		return draws.filter(d => d.id === BROOM);
	}
	return { game, renderer, snap, showAt, frame, draws, shadows };
}

test('Своя Ведьма сохраняет пешую позу до загрузки общей маски', () => {
	const f = fight(1, false);
	const get = f.renderer.sprites.get;
	f.renderer.sprites.get = id => id.endsWith('_rim') ? null : get(id);
	f.snap(1, [2, 200, 80]);
	f.frame(1.02);
	assert.equal(f.renderer.heroSkins.has(1), false, 'обычный проход рисует пешую Ведьму');
	f.renderer.sprites.get = get;
	f.frame(1.04);
	assert.ok(f.draws.some(d => d.id === 'evo_witch_ride_rim'));
});

for (const own of [true, false]) for (const side of [-1, 1]) for (const lite of [false, true]) {
	test(`Обводка и высота всадницы, своя=${own}, направление ${side}, lite=${lite}`, () => {
		for (const hat of [0, [1]]) {
			const f = fight(side, lite, own);
			const pose = hat ? 'evo_witch_ride_bare' : 'evo_witch_ride';
			f.snap(1, [1, 112, 124, 90], [], hat);
			f.snap(1.1, [2, 130, 110], [['forgefx', 1, 10, 112, 124]], hat);
			// Между соседними отсчётами в 1 мс опора смещается меньше одного пикселя.
			const [before] = f.frame(1.099);
			assert.ok(!f.draws.some(d => d.id.endsWith('_rim')));
			const [seated] = f.frame(1.1);
			assert.ok(Math.hypot(before.pose[4] - seated.pose[4], before.pose[5] - seated.pose[5]) < 1);
			for (const tm of [1.1, 1.12, 1.20, 1.28, 1.38]) {
				// Последний отсчёт проходит после ожидаемого спешивания, пока его снимок запаздывает.
				const [broom] = f.frame(tm);
				const rider = f.draws.filter(d => d.id === pose), rims = f.draws.filter(d => d.id.endsWith('_rim'));
				assert.equal(rider.length, 1);
				assert.deepEqual(rider[0].pose, broom.pose);
				assert.equal(Math.sign(broom.pose[0]), side);
				assert.equal(rims.length, Number(own));
				if (own) {
					assert.equal(rims[0].id, pose + '_rim');
					assert.deepEqual(rims[0].pose, broom.pose);
					assert.ok(Math.abs(rims[0].scale - .5) <= Number.EPSILON, `масштаб контура ${rims[0].scale}`);
					assert.ok(f.draws.indexOf(rims[0]) < f.draws.indexOf(broom));
				}
				const { cell, anchor } = manifest[pose + '_rim'];
				const [, b, , d, , y] = broom.pose;
				for (const ex of [0, cell[0]]) for (const ey of [0, cell[1]]) {
					const bottom = y + .5 * (b * (ex - anchor[0]) + d * (ey - anchor[1]));
					assert.ok(bottom < 122, 'весь рисунок выше полосы жизни');
				}
				assert.equal(f.renderer.heroSkins.get(1).nameBelow, true);
				assert.deepEqual([f.game.playerPos(1, {}).x, f.game.playerPos(1, {}).y], [100, 100]);
			}
			assert.deepEqual(f.shadows[0].slice(0, 2), [100, 113]);
		}
	});
}

for (const side of [1, -1]) for (const lite of [false, true]) {
	test(`Метла и руки в очереди снимков, направление ${side}, lite=${lite}`, () => {
		const f = fight(side, lite);
		f.snap(1, [1, 100, 100, 90]);
		f.snap(1.1, [2, 270, 110], [['forgefx', 1, 10, 100, 100]]);
		const ground = f.frame(1.05);
		assert.equal(ground.length, 1, 'метла ещё лежит');
		assert.ok(Math.abs(ground[0].scale - .5) < 1e-9);
		assert.ok(!f.draws.some(d => d.id === 'evo_witch_ride'));
		for (const t of [1.105, 1.25]) {
			const [broom] = f.frame(t);
			assert.ok(Math.abs(broom?.scale - .5) < 1e-9);
			assert.equal(Math.sign(broom.pose[0]), side);
			assert.deepEqual(f.draws.find(d => d.id === 'evo_witch_ride')?.pose, broom.pose, 'общая опора и наклон');
		}
		assert.equal(f.draws.filter(d => d.id === 'evo_witch_leaves').length, 1);
		f.snap(1.4,[3, 100, 100, 164, 7], [['forgefx', 1, 11, 100, 100, 1]]);
		assert.ok(f.frame(1.35).length && f.draws.some(d => d.id === 'evo_witch_ride'));
		f.frame(1.41);
		assert.equal(f.draws.filter(d => d.id === 'witch').length, 1, 'при спешивании сразу видна пешая Ведьма');
		assert.ok(!f.draws.some(d => d.id === 'evo_witch_ride'));
		assert.equal(f.draws.filter(d => d.id === 'evo_witch_landing').length, 1);
		f.snap(1.65,[4, 100, 100,side === 1 ? 0 : 314, 7], [['forgefx', 1, 13, 100, 100]]);
		const [broom] = f.frame(1.8);
		assert.ok(Math.abs(broom?.scale - .5) < 1e-9);
		assert.deepEqual(f.draws.find(d => d.id === GHOUL)?.pose, broom.pose);
		assert.equal(Math.sign(broom.pose[0]), side);
		assert.equal(f.shadows.length, 1);
		assert.equal(f.draws.filter(d => d.id === 'evo_witch_leaves').length, 1);
		assert.deepEqual(f.shadows[0].slice(0, 2), [100, 113]);
		assert.ok(f.draws.filter(d => d.id === 'evo_witch_dust').length <= (lite ? 1 : 3));
	});
}

for (const lite of [false, true]) {
	test(`Одна тень и ограниченное число рисунков в толпе, lite=${lite}`, () => {
		const f = fight(1, lite);
		const hits = Array.from({ length: 35 }, (_, i) => ['forgefx', 1, 12, 100 + i, 100, 0]);
		f.snap(2, [4, 100, 100, 0, 7], [['forgefx', 1, 13, 100, 100], ...hits]);
		const brooms = f.frame(2.02);
		assert.equal(brooms.length, 1);
		assert.equal(f.draws.filter(d => d.id === 'evo_witch_straw').length, lite ? 1 : 4);
		assert.ok(f.draws.length <= (lite ? 6 : 10));
		const shadow = f.shadows[0];
		f.frame(2.19);
		assert.deepEqual(f.shadows[0].slice(0, 2), shadow.slice(0, 2));
		assert.ok(f.shadows[0][2] < shadow[2], 'тень сужается при подъёме');
	});
}

test('Посадка у границы карты в очереди напарника, когда состав толпы изменился', () => {
	const f = fight(-1, false), packets = [];
	const room = new Room('BROOM', (pid, msg, wire) => {
		if (pid === 2 && msg.t === 's') packets.push(JSON.parse(wire));
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'Ведьма', 'witch');
	room.addPlayer(2, 'Следопыт', 'ranger');
	assert.ok(room.start());
	const h = room.heroes.get(1), partner = room.heroes.get(2);
	h.x = 99972; h.y = 0;
	partner.x = h.x - 100; partner.y = 0;
	h.arsenal = gearOf(['witchBroom', 'witchThief']);
	const foes = [30, 100, 300, 400].map(dx => room.spawnEnemy('ghoul', [h], 10, [h.x - dx, 0]));
	room.rebuildGrid();
	const net = Object.assign(Object.create(Net.prototype), { snapDec: new SnapshotDecoder(), handlers: new Map() });
	net.resetSnapshots();
	net.on('s', msg => f.game.onSnapshot(msg));
	f.game.begin(room.startMsg());
	room.time = 1;
	tickArsenal(room, .1);
	Object.assign(h.arsenalState.witchBroom, { x: 99980, y: 0, at: 1, look: 3 });
	room.needKey.add(2);
	room.snapshot();
	const first = packets.at(-1);
	assert.equal(first.K, 1);
	net.onSnapshot(first);
	room.time = 1.1;
	room.onPos(1, { x: 99982, y: 0, fx: 1, fy: 0 });
	tickArsenal(room, .1);
	assert.equal(h.arsenalState.witchBroom.st, 2);
	room.snapshot();
	const mounted = packets.at(-1);
	assert.ok(!mounted.K);
	net.onSnapshot(mounted);
	f.frame(1.11);
	assert.ok(f.draws.some(d => d.id === 'evo_witch_ride'));

	// Одна цель погибла, другая превратилась, третья ушла за край видимости. Четвёртая осталась.
	room.time = h.arsenalState.witchBroom.until;
	room.onPos(1, { x: 100005, y: 0, fx: 1, fy: 0 });
	assert.equal(h.x, 100000);
	foes[0].dead = true;
	foes[1].type = ENEMY_TYPES.indexOf('wisp');
	foes[2].x -= 10000;
	room.rebuildGrid();
	tickArsenal(room, .1);
	room.snapshot();
	const landing = packets.at(-1);
	net.onSnapshot(landing);
	net.onSnapshot(mounted);
	net.onSnapshot(landing);
	f.frame(landing.tm - .01);
	assert.ok(!f.draws.some(d => d.id === 'evo_witch_landing'));
	f.frame(landing.tm + .001);
	const bursts = f.draws.filter(d => d.id === 'evo_witch_landing');
	assert.equal(bursts.length, 1);
	assert.equal(bursts[0].pose[4], h.x);
	const b = f.game.view.b;
	assert.equal(b.eIdx.has(foes[0].id), false);
	assert.equal(b.e[b.eIdx.get(foes[1].id) + 1], ENEMY_TYPES.indexOf('wisp'));
	assert.equal(b.eIdx.has(foes[2].id), false);
	assert.ok(b.eIdx.has(foes[3].id));
	assert.deepEqual(f.game.forgeFx.get(1).filter(e => e.data[0] === 11).map(e => e.start), [landing.tm]);
});

for (const own of [true, false]) for (const lite of [false, true]) {
	test(`Порядок всадницы в кадре боя, своя=${own}, lite=${lite}`, () => {
		const { game, renderer: { sprites }, snap, showAt } = fight(1, lite, own);
		const calls = [], noop = () => {};
		const ctx = new Proxy({
			drawImage(id) { calls.push(id); },
			fillText(value) { if (value === 437) calls.push('урон'); },
			fillRect(x, y, w, h) { if (w === 19 && h === 19) calls.push('частица'); },
			globalAlpha: 1,
		}, { get: (obj, key) => obj[key] ?? noop });
		const r = Object.create(Renderer.prototype);
		for (const method of Object.getOwnPropertyNames(Renderer.prototype)) {
			if (method.startsWith('draw') && !['draw', 'drawPlayers', 'drawEffects'].includes(method)) r[method] = noop;
		}
		Object.assign(r, {
			ctx, sprites, tmp: {}, skins: new Map(), heroSkins: new Map(), heroMotion: new Map(), warmed: true,
			w: 1280, h: 720, dpr: 1, baseZoom: 1, squad: { update: noop, thin: noop }, ecount: [],
			overlay: { hurt: noop, peak: noop, arrows: noop }, dprCtl: { frame: noop },
			trackSlowPuddles: noop, arrowList: noop, updateMinimap: noop,
			drawPlayers(ctx, game, now, ownLayer) {
				if (ownLayer) calls.push('свой герой');
				Renderer.prototype.drawPlayers.call(this, ctx, game, now, ownLayer);
			},
			drawHeroSprite(ctx, art) { calls.push(art.id); },
			drawWarnEdges() { calls.push('кромка'); },
			drawHostile() { calls.push('снаряды'); },
			drawVerbBar(ctx, pid) { if (pid === 1) calls.push('полоса'); },
		});
		game.visual.effects = lite ? 'lite' : 'full';
		game.running = true;
		snap(1, [1, 100, 100, 90]);
		snap(1.1, [2, 130, 110]);
		snap(1.4, [3, 100, 100, 164, 0], [['forgefx', 1, 11, 100, 100, 1]]);
		game.numbers.push({ x: 100, y: 58, v: 437, t: 0 });
		game.particles.push({ x: 100, y: 58, size: 19, color: '#ffc82e', t: 0, life: .4 });
		for (const tm of [1.099, 1.1, 1.25, 1.399, 1.4]) {
			showAt(tm);
			calls.length = 0;
			r.draw(game, 1/60);
			const mounted = tm >= 1.1 && tm < 1.4;
			const pose = mounted ? 'evo_witch_ride' : 'witch';
			const rim = 'evo_witch_ride_rim';
			const count = id => calls.filter(c => c === id).length;
			assert.equal(count('witch') + count('evo_witch_ride'), 1, `одна фигура в ${tm}`);
			assert.equal(count(pose), 1);
			assert.equal(count(BROOM), 1);
			assert.equal(count(rim), Number(mounted && own));
			if (!mounted) continue;
			const mount = own ? [rim, BROOM, pose] : [BROOM, pose];
			const order = own
				? ['кромка', 'частица', 'урон', 'свой герой', ...mount, 'полоса', 'снаряды']
				: [...mount, 'кромка', 'полоса', 'частица', 'урон', 'свой герой', 'снаряды'];
			assert.deepEqual(calls.filter(c => order.includes(c)), order);
		}
	});
}
