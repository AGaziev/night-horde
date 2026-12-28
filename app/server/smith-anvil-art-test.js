import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { decodePng } from './test-png.js';
import { radius } from './evo-smith-anvil.js';

const hooks = registerHooks({ resolve(id, ctx, next) {
	return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, ctx);
} });
const { draw } = await import('../public/js/evo-smith.js');
const { Renderer } = await import('../public/js/render.js');
const { Game, P } = await import('../public/js/game.js');
hooks.deregister();
const dir = new URL('../public/sprites/', import.meta.url);
const atlas = JSON.parse(readFileSync(new URL('manifest.json', dir)));
function render(options) {
	const images = [], stack = [];
	const ctx = {
		globalAlpha: 1, save() { stack.push(this.globalAlpha); }, restore() { this.globalAlpha = stack.pop(); },
		scale(...values) {
			assert.ok(values.every(Number.isFinite), 'видимый масштаб холодного железа');
			options.scales?.push(values);
		},
		rotate() {}, translate() {}, beginPath() {}, ellipse() {}, fill() {},
		drawImage(id, sx, sy, sw, sh, x, y, w, h) { images.push({ id, sx, sy, sw, sh, x, y, w, h, smooth: this.imageSmoothingEnabled, alpha: this.globalAlpha }); },
	};
	const sprites = { get(id) {
		const m = atlas[id];
		return m && { img: id, cw: m.cell[0], ch: m.cell[1], ax: m.anchor[0], ay: m.anchor[1], frames: m.frames };
	} };
	draw({ ctx, game: { local: { x: 0, y: 0 } }, renderer: { sprites, lite: options.lite }, own: true,
		layer: 'ground', row: [1], t: 1, tm: 10, now: 10, ...options });
	return images;
}
const strike = (age, r, heat, options) => render({ events: [{ data: [30, 0, 0, r, heat], age, heard: true }], ...options });
const cold = 'evo_smith_ring', hot = 'evo_smith_ring_hot';
const ringSheets = [cold, 'evo_smith_ring_copper', 'evo_smith_ring_orange', 'evo_smith_ring_gold', hot];
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' ≈ ' + b);

test('Целый гребень доходит до серверного радиуса за 0,22 с, в том числе в лёгком режиме', () => {
	for (const heat of [0, 4]) for (const lite of [false, true]) {
		const r = Math.round(radius({ area: heat ? 4 : 1 }, heat));
		for (const age of [.01, .055, .11, .18, .22, .27]) {
			const [edge] = strike(age, r, heat, { lite }).filter(i => i.id === (heat ? hot : cold));
			const diameter = 2 * r * Math.min(age / .22, 1);
			near(edge.w, diameter); near(edge.h, diameter);
			near(edge.x, -diameter / 2); near(edge.y, -diameter / 2);
			assert.equal(edge.smooth, false);
			assert.equal(edge.sw, edge.sh);
			const cell = atlas[edge.id].cell;
			const level = Math.max(0, Math.round(Math.log2(cell[1] / (2 * diameter))));
			assert.equal(edge.sw, cell[1] >> level);
			assert.equal(edge.sx % cell[0], level ? cell[1] : 0);
			assert.equal(edge.sy, level ? cell[1] - 2 * edge.sh : 0);
		}
	}
});

test('На каждом миллисекундном кадре жизни волны есть краска по всей кромке', () => {
	const sheets = new Map(), minima = new Map();
	function minimumAlpha({ id, sx, sy, sw }) {
		const key = [id, sx, sy, sw].join('/');
		if (minima.has(key)) return minima.get(key);
		if (!sheets.has(id)) sheets.set(id, decodePng(readFileSync(new URL(atlas[id].file, dir))));
		const { width, px } = sheets.get(id);
		// Одна и та же окружность во всех фазах. На мелких копиях берём крайний ряд пикселей.
		const r = Math.max(0, sw / 2 - Math.max(.5, sw / 512));
		const rays = Math.ceil(2 * Math.PI * sw);
		let alpha = 255;
		for (let ray = 0; ray < rays; ray++) {
			const angle = 2 * Math.PI * ray / rays;
			const x = sx + Math.floor(sw / 2 + r * Math.cos(angle));
			const y = sy + Math.floor(sw / 2 + r * Math.sin(angle));
			alpha = Math.min(alpha, px[4 * (y * width + x) + 3]);
		}
		minima.set(key, alpha);
		return alpha;
	}
	for (let heat = 0; heat < 5; heat++) for (const lite of [false, true]) {
		const end = 380 + 45 * heat;
		const frames = [.001, ...Array.from({ length: end - 1 }, (_, i) => i + 1), end - .001];
		for (const ms of frames) {
			const calls = strike(ms / 1000, radius({ area: 1 }, heat), heat, { lite, own: false });
			const crest = calls.filter(c => c.id.startsWith('evo_smith_ring'));
			assert.ok(crest.some(c => Math.round(c.alpha * minimumAlpha(c)) > 0),
				`разрыв гребня: ${ms} мс, жар ${heat}, lite=${lite}`);
		}
	}
});

function hue([r, g, b]) {
	const hi = Math.max(r, g, b), range = hi - Math.min(r, g, b);
	if (!range) return NaN;
	const sector = hi === r ? (g - b) / range : hi === g ? 2 + (b - r) / range : 4 + (r - g) / range;
	return (sector * 60 + 360) % 360;
}

function warningHues() {
	// Берём заливки и обводки из настоящих проходов под толпой и над ней.
	const colors = new Set();
	const ctx = {
		fill() { colors.add(this.fillStyle); }, stroke() { colors.add(this.strokeStyle); },
		beginPath() {}, arc() {}, moveTo() {}, lineTo() {}, setLineDash() {},
	};
	const game = { blines: [], warns: [{ x: 0, y: 0, r: 90, t: .4, life: 1 }],
		spokes: [{ x: 0, y: 0, a0: 0, n: 4, len: 120, t: .4, life: 1 }] };
	const renderer = Object.create(Renderer.prototype);
	renderer.drawWarns(ctx, game, 0);
	renderer.drawWarnEdges(ctx, game, 0);
	return [...colors].map(color => {
		const rgb = /^rgba\((\d+),(\d+),(\d+),/.exec(color);
		assert.ok(rgb, 'цвет предупреждения ' + color);
		return rgb.slice(1).map(Number);
	}).filter(rgb => Math.max(...rgb) >= 64).map(hue);
}

function crestColor(png, sx, side) {
	const sum = [0, 0, 0];
	let count = 0;
	for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
		const i = 4 * (y * png.width + sx + x);
		if (png.px[i + 3] < 128) continue;
		for (let c = 0; c < 3; c++) sum[c] += png.px[i + c];
		count++;
	}
	assert.ok(count > 0);
	return sum.map(channel => channel / count);
}

test('Оттенок каждой ступени отличается от предупреждений врага, соседние ступени различимы', t => {
	const warnings = warningHues(), previous = [];
	assert.ok(warnings.length > 0);
	for (const [heat, id] of ringSheets.entries()) {
		let nearest = 180;
		const { cell: [stride, side], file, frames } = atlas[id];
		const png = decodePng(readFileSync(new URL(file, dir)));
		for (let phase = 0; phase < frames; phase++) {
			const rgb = crestColor(png, phase * stride, side), tone = hue(rgb);
			for (const warning of warnings) {
				const gap = Math.abs(tone - warning);
				const distance = Math.min(gap, 360 - gap);
				nearest = Math.min(nearest, distance);
				assert.ok(distance >= 15,
					`ступень ${heat + 1}, фаза ${phase}: волна ${tone.toFixed(1)}°, опасность ${warning.toFixed(1)}°`);
			}
			if (heat) {
				const distance = Math.hypot(...rgb.map((v, c) => v - previous[phase][c]));
				assert.ok(distance >= 50, `ступени ${heat} и ${heat + 1}, фаза ${phase}: RGB ${distance.toFixed(1)}`);
			}
			previous[phase] = rgb;
		}
		t.diagnostic(`Ступень ${heat + 1}, минимальное расстояние до тона предупреждения: ${nearest.toFixed(1)}°`);
	}
});

test('На всех пяти ступенях гребень замыкается и истончается, хвост пропускает поле', () => {
	for (const id of ringSheets) {
		const m = atlas[id], [cw, side] = m.cell, png = decodePng(readFileSync(new URL(m.file, dir)));
		assert.deepEqual([png.width, png.height, m.frames], [4 * cw, side, 4]);
		// Непрерывный блик идёт по одному радиусу во всех фазах.
		const rays = Math.ceil(2 * Math.PI * side);
		for (let i = 0; i < rays; i++) {
			const theta = 2 * Math.PI * i / rays, r = side / 2 - 2;
			const y = Math.floor(side / 2 + r * Math.sin(theta)), x = Math.floor(side / 2 + r * Math.cos(theta));
			for (const phase of [0,1,2,3]) assert.ok(png.px[4 * (y * png.width + phase * cw + x) + 3] >= 128);
		}
		const coverage = [], widths = [];
		for (let phase = 0; phase < 4; phase++) {
			let covered = 0, tail = 0, width = 0;
			for (let i = 0; i < 720; i++) {
				const theta = i * Math.PI / 360;
				const at = r => {
					const x = Math.floor(side / 2 * (1 + r * Math.cos(theta)));
					const y = Math.floor(side / 2 * (1 + r * Math.sin(theta)));
					return png.px[4 * (y * png.width + phase * cw + x) + 3];
				};
				assert.equal(at(.65), 0);
				assert.equal(at(0), 0);
				for (let n = 1; n <= 64; n++) if (at(1 - n / 256) >= 64) width++;
				if ([.998,.995,.99,.985,.981].some(r => at(r) >= 128)) covered++;
				for (const r of [.77,.8,.84]) {
					const alpha = at(r);
					if (alpha > 8 && alpha < 245) tail++;
					if (phase === 1) assert.equal(alpha, 0, 'в лёгком режиме только гребень');
				}
			}
			if (phase === 0) assert.ok(tail > 720 * 3 * .10, 'широкий полупрозрачный хвост');
			coverage.push(covered);
			widths.push(width);
		}
		assert.deepEqual(coverage, [720,720,720,720], id + ' целая передняя кромка');
		assert.ok(widths[0] > widths[2] && widths[2] > widths[3], 'гребень истончается к последней фазе');
	}
});

test('Холодный старт, все пять степеней и остывание выбирают видимый кадр железа', () => {
	for (const [rang, heat, tm, frame] of [[0, 0, 10, 0], ...[0, 1, 2, 3, 4].map(h => [1000, h, 10.05, h]),
		[1000, 4, 14, 4], [1000, 4, 14.01, 3], [1000, 4, 18, 0]]) {
		const [iron] = render({ layer: 'front', tm, extra: [0, 0, [800, 0, 0, rang, heat]] });
		assert.equal(iron.sx / iron.sw, frame);
	}
});

test('Напарник тише, в лёгком режиме видна та же граница, всплеск искр короче', () => {
	const own = strike(.12, 165, 4), ally = strike(.12, 165, 4, { own: false });
	const simple = strike(.12, 165, 4, { lite: true });
	const edge = list => list.find(i => i.id === hot);
	near(edge(ally).alpha / edge(own).alpha, .4);
	for (const [heat, id] of ringSheets.entries()) {
		const colors = strike(.12, 165, heat).filter(i => ringSheets.includes(i.id));
		assert.deepEqual(colors.map(i => [i.id, i.alpha]), [[id, 1]]);
	}
	near(edge(simple).w, edge(own).w);
	assert.ok(strike(.19, 165, 4, { layer: 'front' }).length);
	assert.equal(strike(.19, 165, 4, { layer: 'front', lite: true }).length, 0);
	const phase = i => Math.floor(i.sx / atlas[i.id].cell[0]);
	assert.equal(phase(edge(simple)), 1);
	assert.deepEqual([.12,.39,.54].map(age => phase(edge(strike(age,165,4)))), [0,2,3]);
	assert.equal(strike(.42, 165, 0).length, 0);
	assert.ok(edge(strike(.42, 229, 4)));
	for (const [heat, id] of ringSheets.entries()) {
		for (let ms = 1; ms < 380 + 45 * heat; ms++) {
			const calls = strike(ms / 1000, 200, heat);
			assert.ok(calls.some(i => i.id === id));
			assert.ok(2 * calls.length <= 6, 'не более шести отрисовок на две волны с пылью и искрами');
		}
	}
});

test('Окалина вылетает за край волны и гаснет, в лёгком режиме остаётся гребень', () => {
	const motes = age => strike(age, 200, 2).find(i => i.id === 'evo_smith_scale');
	assert.equal(motes(.22), undefined);
	const middle = motes(.34), last = motes(.46);
	assert.ok(middle.w > 400 && last.w > middle.w);
	assert.ok(last.alpha > 0 && last.alpha < middle.alpha);
	assert.ok(strike(.34, 200, 2, { lite: true }).every(i => i.id !== 'evo_smith_scale'));
});

test('При интерполяции наковальня меняет жар в момент контакта молота', () => {
	const scene = { layer: 'front', t: .5, prevExtra: [0,0,[600,0,0,900,2]], extra: [0,0,[600,0,0,1100,3]] };
	for (const [tm, frame] of [[10.99,2],[11,3]]) {
		const [iron] = render({ ...scene, tm });
		assert.equal(iron.sx / iron.sw, frame);
	}
});

test('После контакта железо отскакивает, над ним видны искры, по земле идёт гребень', () => {
	const age = .016, tm = 10 + age, events = [{ data: [30, 0, 0, 165, 0], age, heard: true }];
	const scales = [];
	const front = render({ layer: 'front', extra: [0, 0, [700, 0, 0, 1000, 1]], tm, events, scales });
	assert.deepEqual(front.map(i => i.id), ['evo_smith_anvil', 'evo_smith_sparks']);
	assert.ok(scales[0][0] > .5 && scales[0][1] < .5, 'железо сжимается от удара');
	const crest = render({ tm, events }).find(i => i.id === cold);
	near(crest.w / 2, 12);
});

test('Пыль и комья появляются при касании земли, дрожь срабатывает один раз', () => {
	const game = { local: { x: 0, y: 0 }, shake: 0 };
	const e = { data: [32,0,0], age: .1, heard: true };
	assert.deepEqual(render({ events: [e], game }), []);
	e.age = .17;
	assert.deepEqual(render({ events: [e], game }).map(i => i.id), ['evo_smith_dust','evo_smith_clods']);
	assert.ok(game.shake > 0);
	game.shake = 0;
	render({ events: [e], game });
	assert.equal(game.shake, 0);
	const lite = render({ events: [{ ...e, landed: false }], game, lite: true });
	assert.deepEqual(lite.map(i => i.id), ['evo_smith_clods']);
	assert.equal(game.shake, 0);
});

test('Волна и падение берут время с железа в том же снимке, даже между тактами сети', () => {
	const game = new Game({});
	game.forgeLevels = true;
	game.players.set(1, { hero: 'smith' });
	const row = [];
	row[P.arsenal] = Array(9).fill(0).concat([[0, 0, [700, 100, 200, 1000, 1]]]);
	const snap = { tm: 10.067, pMap: new Map([[1, row]]) };
	const hit = ['forgefx', 1, 30, 100, 200, 165, 0];
	game.effect(hit, snap);
	assert.equal(game.forgeFx.get(1)[0].start, 10);
	game.effect(['forgefx', 1, 32, 100, 200], { ...snap, tm: 7.067 });
	assert.equal(game.forgeFx.get(1)[1].start, 7);
	// Рывок уже переставил наковальню. Волну старого события оставляем на его часах.
	game.effect(['forgefx', 1, 30, 80, 200, 165, 0], snap);
	assert.equal(game.forgeFx.get(1)[2].start, snap.tm);
});

for (const replaceIron of [false, true]) {
	test('Очередь показывает гребень с первого кадра контакта' + (replaceIron ? ' при смене наковальни' : ''), () => {
		const game = new Game({});
		game.forgeLevels = true;
		game.players.set(1, { hero: 'smith' });
		const packet = (tm, iron, fx) => {
			const row = [1];
			row[P.arsenal] = Array(9).fill(0).concat([[0, 0, iron]]);
			game.onSnapshot({ tm, p: [row], fx });
		};
		const old = [700, 100, 200, 0, 0];
		const hit = ['forgefx', 1, 30, 100, 200, 165, 0, 10000];
		const drop = ['forgefx', 1, 32, 130, 200];
		packet(9.967, old, []);
		packet(10.067, replaceIron ? [1003, 130, 200, 0, 0] : [700, 100, 200, 1000, 1], replaceIron ? [hit, drop] : [hit]);
		for (const tm of [9.999, 10, 10.016, 10.033, 10.067, 10.22]) {
			game.view.tm = tm;
			game.applyEffects();
			game.updateEffects(.016);
			const events = game.forgeFx.get(1) ?? [];
			const waves = events.filter(e => e.data[0] === 30);
			assert.equal(waves.length, tm < 10 ? 0 : 1);
			if (tm < 10) continue;
			const [wave] = waves;
			assert.deepEqual(wave.data.slice(1, 3), [100, 200]);
			assert.equal(wave.start, 10);
			const [crest] = render({ tm, events }).filter(i => i.id === cold);
			if (tm > 10) near(crest.w / 2, 165 * (tm - 10) / .22);
			else assert.equal(crest, undefined);
			if (tm <= 10.016) assert.ok(render({ tm, events, layer: 'front' }).some(i => i.id === 'evo_smith_sparks'));
			if (replaceIron && tm >= 10.067) {
				const drops = events.filter(e => e.data[0] === 32);
				assert.deepEqual(drops.map(e => [e.start, ...e.data.slice(1)]), [[10.03, 130, 200]]);
			}
		}
	});
}
