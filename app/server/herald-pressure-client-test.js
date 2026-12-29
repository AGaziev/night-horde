// #848. Проверяем команды Canvas без браузера, подставляя тот же формат снимков.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { Room } from './game.js';
import { half } from './evo-herald-street.js';
import sheets from '../public/sprites/manifest.json' with { type: 'json' };
import { ENEMY_TYPES } from '../public/shared/content.js';

registerHooks({ resolve(name, context, next) {
	return next(name.startsWith('/shared/') ? new URL('../public' + name, import.meta.url).href : name, context);
} });
const { draw, skins, bendBellGrass } = await import('../public/js/evo-herald.js');

function scene(lite = false) {
	const calls = [], turns = [], stack = [];
	const ctx = { globalAlpha: 1, save() { stack.push(this.globalAlpha); }, restore() { this.globalAlpha = stack.pop(); }, translate() {}, rotate(a) { turns.push(a); },
		drawImage(img, ...args) { calls.push({ img, args, alpha: this.globalAlpha }); } };
	const sprites = { get: img => ({ img, cw: sheets[img].cell[0], ch: sheets[img].cell[1], frames: sheets[img].frames }) };
	const e = Array.from({ length: 36 }, (_, i) => [i, ENEMY_TYPES.indexOf('ghoul'), 174, 0, 80, 0]).flat();
	return { calls, turns, ctx, renderer: { sprites, lite }, tm: 1.25, now: 1.25, own: true,
		x: 0, y: 0, events: [], layer: 'ground', row: [1], game: { snaps: [], view: { a: { eIdx: new Map() }, b: { e }, et: 1 } } };
}

for (const lite of [false, true]) {
	test('Кромка первого и третьего Набата идёт по земле со скоростью удара, lite=' + lite, () => {
		for (const kind of [5, 7]) {
			const v = scene(lite);
			v.state = [null, [[0, 0, 100, 312, kind]]];
			draw(v);
			const crest = v.calls.find(c => c.img === 'evo_herald_swell');
			assert.ok(crest);
			assert.equal(crest.args[0], (kind - 5) * sheets.evo_herald_swell.cell[0]);
			assert.deepEqual(crest.args.slice(-4), [-160, -160, 320, 320]);
			const lights = v.calls.filter(c => c.img === 'evo_herald_spark');
			assert.equal(lights.length, 0);
			assert.ok(v.calls.length <= (lite ? 4 : 8));
			v.calls.length = 0;
			v.layer = 'front';
			draw(v);
			assert.equal(v.calls.length, 0);
		}
	});

	test('Улица сохраняет открытый торец и направление при расширении, lite=' + lite, () => {
		for (const angle of [0, 785]) {
			for (const tm of [1.6, 2.1, 2.5]) {
				const width = half({ steps: 1, was: 62, beat: 2 }, tm);
				const v = scene(lite);
				v.tm = tm;
				v.extra = [0, 0, [0, 0, angle, 100, 600, 420, 62, 100, 200, 1]];
				draw(v);
				const walls = v.calls.filter(c => c.img === 'evo_herald_walls');
				assert.ok(walls.length >= 3 && walls.length <= 6);
				assert.ok(v.turns.includes(angle / 1000));
				assert.equal(Math.min(...walls.map(c => c.args.at(-3))), -width);
				assert.equal(Math.max(...walls.map(c => c.args.at(-3) + c.args.at(-1))), width);
				assert.ok(v.calls.length <= (lite ? 18 : 30));
				v.calls.length = 0;
				v.tm = 6;
				draw(v);
				assert.equal(v.calls.length, 0);
			}
		}
	});
}

test('Рука и гребень начинают удар по времени волны между двумя снимками', () => {
	const v = scene(), start = 1.04;
	// Поздний ответ большого колокола в той же строке состояния.
	v.state = [null, [[0, 0, 104, 312, 7], [100, 0, 116, 202, 7]]];
	v.row[16] = [];
	v.row[16][8] = v.state;
	v.prevExtra = [0, 3];
	const event = ['forgefx', 1, 52, 0, 0, 2];
	v.game.view.b.tm = 1.1;
	v.game.snaps = [{ tm: 1.1, fx: [event], pMap: new Map([[1, v.row]]) }];
	const hand = (_, skin) => skin.over(v.ctx, 0, 0, { fx: 1 });
	for (const tm of [1.03, start, 1.05, 1.099, 1.1, 1.11, 1.16, 1.45, 1.47]) {
		v.tm = tm;
		v.calls.length = v.turns.length = 0;
		v.events = tm >= 1.1 ? [{ data: event.slice(2), age: tm - 1.1 }] : [];
		skins(v, () => {}, hand);
		const held = v.calls.find(c => c.img === 'evo_herald_hand');
		if (tm < start) assert.equal(held.args.at(-1), 60);
		else if (tm < start + .42) {
			assert.equal(held.args.at(-1), 92);
			assert.ok(Math.abs(v.turns[0] + 1.5 * (1 - (tm - start) / .42)) < 1e-9);
		} else assert.equal(held, undefined);
		draw(v);
		const wave = v.calls.find(c => c.img === 'evo_herald_swell');
		if (tm <= start) assert.equal(wave, undefined);
		else assert.ok(Math.abs(wave.args.at(-1) - 1280 * (tm - start)) < 1e-9);
	}
});

test('Пересечение с Улицей и падение здоровья от другого героя не зажигают блик', () => {
	const v = scene(), { a, b } = v.game.view, type = ENEMY_TYPES.indexOf('ghoul');
	v.extra = [0, 0, [0, 0, 0, 100, 600, 420, 62, 100, 200, 1]];
	a.e = [1,type,120,90,100,0];
	b.e = [1,type,120,76,80,0];
	a.eIdx = new Map([[1,0]]);
	b.fx = [['hit',120,76,20,1,2]];
	for (const tm of [1.05, 2.01, 3]) {
		v.tm = tm;
		draw(v);
		skins(v, () => assert.fail('вздрагивание у стены'), () => {});
		assert.equal(v.calls.some(c => c.img === 'evo_herald_spark'), false);
	}
});

test('Золото сменяется тонкой медью на предельном радиусе, затем весь гребень исчезает', () => {
	const v = scene();
	v.state = [null, [[0, 0, 100, 160, 7]]];
	v.tm = 1.33;
	draw(v);
	assert.deepEqual(v.calls.map(c => c.args[0]), [1024, 1536]);
	assert.ok(v.calls[0].alpha < v.calls[1].alpha);
	for (const c of v.calls) assert.deepEqual(c.args.slice(-4), [-160, -160, 320, 320]);
	v.calls.length = 0;
	v.tm = 1.42;
	draw(v);
	assert.equal(v.calls.length, 0);
});

test('Край элиты, Владыка при появлении и чужой удар не получают сигнал Набата', () => {
	const v = scene();
	let snapshot;
	const room = new Room('BELL', (_, msg) => { if (msg.t === 's') snapshot = msg; },
		{ smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, 'Звонарь', 'herald');
	room.addPlayer(2, 'Страж', 'knight');
	assert.ok(room.start());
	const herald = room.heroes.get(1), ally = room.heroes.get(2);
	herald.x = herald.y = ally.x = ally.y = 0;
	room.time = v.tm;
	const spawn = (type, x) => room.spawnEnemy(type, [herald], 1, [x, 0]);
	const elite = spawn('brute', 0);
	room.setElite(elite, 'fast');
	elite.x = 160 + elite.r;
	assert.ok(elite.r > elite.def.r);
	const lord = spawn('boss', 200);
	lord.immuneT = room.time + 1;
	assert.equal(room.hurtEnemy(lord, 20, herald), 0);
	assert.equal(lord.hp, lord.maxHp);
	const other = spawn('ghoul', 174);
	assert.ok(room.hurtEnemy(other, 10, ally) > 0);
	room.snapshot();
	const ids = snapshot.e.filter((_, i) => i % 6 === 0);
	assert.ok([elite, lord, other].every(e => ids.includes(e.id)));
	assert.ok(snapshot.fx.some(e => e[0] === 'hit' && e[1] === 174));
	v.game.view.b = snapshot;
	for (const kind of [5, 7]) {
		v.state = [null, [[0,0,100,312,kind]]];
		draw(v);
		assert.equal(v.calls.some(c => c.img === 'evo_herald_spark'), false);
		skins(v, () => assert.fail('вздрагивание на краю волны'), () => {});
	}
});

test('Два гребня бегут вдоль боков, центр дальнего торца свободен на каждом кадре', () => {
	const v = scene(), cw = sheets.evo_herald_walls.cell[0], heads = [];
	v.extra = [0, 0, [0, 0, 0, 100, 600, 420, 62, 100, 200, 1]];
	for (const tm of [2.28, 2.36, 2.44]) {
		v.calls.length = 0;
		v.tm = tm;
		draw(v);
		const crests = v.calls.filter(c => c.img === 'evo_herald_walls' && c.args[0] === cw);
		assert.equal(crests.length, 2);
		const [x, , w] = crests[0].args.slice(-4);
		assert.equal(crests[1].args.at(-4), x);
		assert.equal(crests[1].args.at(-2), w);
		heads.push(x + w);
		for (const c of v.calls.filter(c => c.img === 'evo_herald_walls')) {
			const [left, top, width, height] = c.args.slice(-4);
			assert.ok(left + width < 420 || top > 0 || top + height < 0);
		}
	}
	assert.ok(heads[0] < heads[1] && heads[1] < heads[2]);
});

test('Трава под давлением смещается наружу и восстанавливается после прохода', () => {
	const v = scene(), scales = [], fills = [], edges = [], grass = {};
	const ctx = { ...v.ctx, beginPath() {}, arc(x,y,r) { edges.push(r); }, moveTo() {}, rect() {},
		scale(x) { scales.push(x); }, fill() { fills.push(this.fillStyle); }, createPattern: img => img };
	const gear = [], row = [];
	row[16] = gear;
	v.game.meta = () => ({ hero: 'herald' });
	v.game.view.b.p = [row];
	gear[8] = [null, [[0,0,100,160,7]]];
	v.game.view.tm = 1.25;
	bendBellGrass(ctx, v.game, grass, .5);
	assert.equal(edges[0], 160);
	assert.ok(edges[1] < edges[0] && scales[0] > .5);
	v.game.view.tm = 1.42;
	bendBellGrass(ctx, v.game, grass, .5);
	assert.deepEqual(fills, [grass]);
	gear[8] = null;
	gear[9] = [0, 0, [0,0,0,100,600,420,62,62,100,0]];
	v.game.view.tm = 1.16;
	bendBellGrass(ctx, v.game, grass, .5);
	assert.deepEqual(fills.slice(1), [grass, grass]);
});

test('Первый и третий удары вызывают прежний голос по одному разу', () => {
	for (const n of [0, 2]) {
		const v = scene(), calls = [];
		v.game.sound = { ready: () => true, at: () => ({ out: {}, t: 10 }),
			bell: (_, ...args) => calls.push(['bell', ...args]), thump: (_, ...args) => calls.push(['thump', ...args]),
			tone: () => calls.push(['tone']) };
		v.events = [{ data: [52,0,0,n], age: 0 }];
		draw(v);
		v.layer = 'front';
		draw(v);
		assert.deepEqual(calls, [['bell', 10, 53 - 5*n, 1.2, .8], ['thump', 10, 150, 45, .2, .9]]);
	}
});

for (const lite of [false, true]) {
	test('Бюджет одного приёма с деформацией травы и толпой, lite=' + lite, () => {
		const v = scene(lite), gear = [], row = [], grass = {};
		row[16] = gear;
		v.game.view.b.p = [row];
		v.game.meta = () => ({ hero: 'herald' });
		const ctx = Object.assign(v.ctx, { beginPath() {}, arc() {}, moveTo() {}, rect() {},
			scale() {}, fill() { v.calls.push({ img: 'ground' }); }, createPattern: () => grass });
		for (const move of ['toll', 'street']) {
			v.state = gear[8] = move === 'toll' ? [null, [[0,0,100,312,7]]] : null;
			v.extra = gear[9] = move === 'street' ? [0,0,[0,0,0,100,600,420,62,176,200,3]] : null;
			const limit = move === 'toll' ? (lite ? 4 : 8) : (lite ? 18 : 30);
			for (let i = 0; i <= 300; i++) {
				v.tm = v.game.view.tm = 1 + i / 60;
				v.calls.length = 0;
				bendBellGrass(ctx, v.game, grass, .5);
				draw(v);
				assert.ok(v.calls.length <= limit, move + ' ' + i + ' ' + v.calls.length);
			}
		}
	});
}

test('Без PNG волны первый видимый гребень берётся из готового базового кольца на том же радиусе', () => {
	const v = scene(false), get = v.renderer.sprites.get;
	v.renderer.sprites.get = id => id === 'evo_herald_swell' ? null : get(id);
	v.tm = 1.25;
	v.state = [null, [[0, 0, 100, 320, 5]]];
	draw(v);
	const crest = v.calls.find(c => c.img === 'evo_smith_ring');
	assert.ok(crest);
	assert.deepEqual(crest.args.slice(-4), [-160, -160, 320, 320]);
});

test('Большой звон и ответ Эха идут по земле от прежней точки даже после ухода героя', () => {
	const v = scene(), origins = [];
	v.ctx.translate = (x, y) => origins.push([x, y]);
	v.x = 240;
	v.tm = 1.5;
	v.state = [null, [[-45, 28, 100, 620, 1, null, 2, 135]]];
	draw(v);
	assert.deepEqual(origins, [[-45, 28], [-45, 28]]);
	assert.deepEqual(v.calls.map(c => c.img), ['path_peal', 'path_peal_large']);
	assert.equal(v.calls[1].args.at(-1), 465);
	const get = v.renderer.sprites.get;
	v.renderer.sprites.get = id => id === 'path_peal_large' ? null : get(id);
	v.calls.length = 0;
	draw(v);
	assert.deepEqual(v.calls.map(c => c.img), ['path_peal', 'path_peal']);
	v.calls.length = 0;
	v.layer = 'front';
	draw(v);
	assert.equal(v.calls.length, 0);
});

test('Первый активный кадр у колокола и у источника Эха показывает удар', () => {
	for (const kind of [1, 4]) {
		const v = scene();
		v.state = [null, [[24, 32, 100, 180, kind]]];
		v.tm = .999;
		draw(v);
		assert.equal(v.calls.length, 0);
		v.tm = 1;
		draw(v);
		assert.deepEqual(v.calls.map(c => c.img), ['path_peal_strike']);
		assert.equal(v.calls[0].args[0], kind === 4 ? 88 : 0);
	}
});

test('Обычный звон и дальний удар берут близкий размер, включая увеличенную область и камеру ПК', () => {
	for (const zoom of [1, 1.1]) {
		const v = scene();
		v.ctx.scale = () => {};
		v.renderer.zoom = zoom;
		// Путь необязателен. Такая же строка приходит от прежнего сервера.
		v.state = [null, [[0, 0, 100, 1700, 1]]];
		for (let r = 15; r <= 1700; r++) {
			v.calls.length = 0;
			v.tm = 1 + r / 465;
			draw(v);
			const layers = v.calls.filter(c => c.img !== 'path_peal_strike');
			assert.ok(layers.length === 1 || layers.length === 4);
			for (const c of layers) {
				assert.ok(c.img.startsWith('path_peal'));
				const [sx,sy,sw,sh,,,w,h] = c.args;
				const {cell, frames} = sheets[c.img];
				assert.ok(sx + sw <= cell[0] * frames && sy + sh <= cell[1]);
				assert.ok(w * zoom <= sw * 1.25 && h * zoom <= sh * 1.25);
				assert.ok(Math.abs(w - (layers.length === 4 ? r : 2*r)) < 1e-8);
			}
		}
	}
});

test('Серпы поворачиваются, затем остаются огоньки на том же фронте для обеих камер', () => {
	for (const own of [true, false]) {
		const v = scene(), radius = 300;
		v.own = own;
		v.state = [null, [[10, 20, 100, radius, 1]]];
		let previousTurn;
		for (const [part, phase] of [[.72, 0], [.8, 0], [.9, 1], [.98, 2]]) {
			v.calls.length = v.turns.length = 0;
			v.tm = 1 + part * radius / 465;
			draw(v);
			assert.equal(v.calls.length, 1);
			const [{ img, args, alpha }] = v.calls;
			assert.equal(args[1], phase * sheets[img].cell[0]);
			assert.ok(Math.abs(args.at(-1) - 2 * radius * part) < 1e-8);
			assert.ok(alpha > 0 && alpha <= (own ? 1 : .52));
			assert.notEqual(v.turns[0], previousTurn);
			previousTurn = v.turns[0];
		}
	}
});

test('При отказе всех PNG звона удар и движущийся гребень сохраняются', () => {
	const v = scene(), get = v.renderer.sprites.get;
	v.renderer.sprites.get = id => id.startsWith('path_peal') ? null : get(id);
	v.state = [null, [[0, 0, 100, 620, 1]]];
	v.tm = 1;
	draw(v);
	assert.deepEqual(v.calls.map(c => c.img), ['evo_alchemist_strike']);
	v.calls.length = 0;
	v.tm = 1.9;
	draw(v);
	assert.ok(v.calls.some(c => c.img === 'evo_herald_crest' && c.alpha > 0));
});

test('Блики Звонницы лежат на обоих гребнях, в том числе после задержки второго колокола', () => {
	for (const delay of [0, 18]) {
		const v = scene(), positions = [];
		let origin;
		v.ctx.translate = (x, y) => { origin = [x, y]; };
		const drawImage = v.ctx.drawImage;
		v.ctx.drawImage = function(img, ...args) {
			if (img === 'evo_herald_spark') positions.push(origin);
			drawImage.call(this, img, ...args);
		};
		v.state = [null, [[0,0,100,220,1,null,1],[110,0,100+delay,220,1,null,1]], [[110,0,100,1,100,0,1]]];
		v.tm = 1.02;
		draw(v);
		assert.equal(positions.length, 0);
		v.tm = 1.34;
		draw(v);
		assert.equal(positions.length, 2);
		for (const [x,y] of positions) for (const q of v.state[1]) {
			const radius = (v.tm - q[2]/100) * 465;
			assert.ok(Math.abs(Math.hypot(x-q[0],y) - (radius - 1 - .36 * Math.min(.46 * radius, 14 + .038 * radius, 44))) < 1e-8);
		}
	}
});

test('Трава приподнимается у движущейся кромки обычного звона и Эха и восстанавливается позади', () => {
	const v = scene(), grass = {}, row = [], edges = [], scales = [];
	const ctx = { ...v.ctx, beginPath() {}, arc(x, y, r) { edges.push(r); }, moveTo() {},
		scale(x) { scales.push(x); }, fill() {}, createPattern: () => grass };
	v.game.meta = () => ({ hero: 'herald' });
	v.game.view.b.p = [row];
	row[16] = [];
	for (const [kind, speed] of [[1, 465], [4, 370]]) {
		row[16][8] = [null, [[10, 20, 100, 100, kind]]];
		v.game.view.tm = 1.125;
		bendBellGrass(ctx, v.game, grass, .5);
		assert.equal(edges[0], speed / 8);
		assert.ok(edges[1] > 0 && edges[1] < edges[0]);
		assert.ok(scales[0] > .5);
		edges.length = scales.length = 0;
		v.game.view.tm = 1.4;
		bendBellGrass(ctx, v.game, grass, .5);
		assert.equal(edges.length, 0);
	}
});
