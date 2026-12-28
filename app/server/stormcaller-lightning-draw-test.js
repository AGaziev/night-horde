// Проверяем места рисунков в мировых координатах после преобразований Canvas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import zlib from 'node:zlib';
import { registerHooks } from 'node:module';

registerHooks({ resolve: (name, ctx, next) => next(name.startsWith('/shared/') ? new URL('../public' + name, import.meta.url).href : name, ctx) });
const { draw } = await import('../public/js/evo-stormcaller.js');

const sheets = JSON.parse(readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));
const enemies = [[120, 66], [338, 72], [361, 90], [401, 97], [455, 53], [477, 71], [552, 80], [609, 84]];
const all = enemies.map((_, i) => i + 1);
const sprite = name => 'evo_stormcaller_' + name;

function paint({ hold, events = [], own = true, lite = false, tm = 10, face = 1 } = {}) {
	const images = [], stack = [];
	let layer;
	let x = 0, y = 0, angle = 0, mirror = 1;
	const ctx = {
		globalAlpha: 1, globalCompositeOperation: 'source-over',
		save() { stack.push([x, y, angle, mirror, this.globalAlpha, this.globalCompositeOperation]); },
		restore() { [x, y, angle, mirror, this.globalAlpha, this.globalCompositeOperation] = stack.pop(); },
		translate(px, py) { x += px; y += py; },
		rotate(a) { angle += a; },
		scale(sx) { mirror *= sx; },
		drawImage(img, u, v, cw, ch, left, top, width, height) {
			const point = dx => [Math.round(x + Math.cos(angle) * dx * mirror), Math.round(y + Math.sin(angle) * dx * mirror)];
			images.push({ layer, img, frame: u / cw, a: point(left), b: point(left + width), x, y, height, alpha: this.globalAlpha, blend: this.globalCompositeOperation });
		},
	};
	const sprites = { get(id) {
		const { cell: [cw, ch], frames } = sheets[id];
		return { img: id, cw, ch, frames };
	} };
	const row = []; row[10] = face;
	const view = { ctx, renderer: { sprites, lite }, game: {
		local: { fx: face }, enemyPos(id) { const pos = enemies[id - 1]; return pos && { x: pos[0], y: pos[1] }; },
	}, own, row, tm, t: 1, x: 10, y: 70, extra: [0, hold], events };
	for (layer of ['ground', 'front']) draw({ ...view, layer });
	return images;
}

const of = (images, key) => images.filter(pic => pic.img === sprite(key));
const endsAt = (p, xy) => [p.a, p.b].some(end => String(end) === String(xy));

test('Одна непрерывная жила от руки к плечу и дальше между плечами, включая дальнюю цель и выпавший ID', () => {
	const images = paint({ hold: [0, 1, 99, 2, 3] });
	const veins = of(images, 'vein'), contacts = of(images, 'contact');
	assert.equal(veins.length, 3);
	assert.equal(contacts.length, 3);
	let from = [26, 62];
	for (const [i, vein] of veins.entries()) {
		const [x, y] = enemies[i], shoulder = [x - 4, y - 8];
		assert(endsAt(vein, from) && endsAt(vein, shoulder));
		assert.deepEqual([contacts[i].x, contacts[i].y], shoulder);
		from = shoulder;
	}
	assert(veins[1].height < veins[0].height);
	for (const own of [true, false]) {
		const left = of(paint({ hold: [0, 1], own, face: -1 }), 'vein')[0];
		assert(endsAt(left, [-6, 62]));
	}
});

test('Заряд от одной до трёх секунд меняет рисунок, жар и толщину независимо от числа целей', () => {
	for (const lite of [false, true]) {
		const run = paint({ hold: [0, 1], lite });
		assert.equal(of(run, 'vein').length, 1);
		assert.equal(of(run, 'star').length, 0);
		let prevHeight = 0, prevHand = 0;
		for (let sec = 1; sec <= 3; sec++) {
			const frame = paint({ hold: [1000 - sec * 100, 1], lite });
			const beam = of(frame, 'charge')[0], hand = of(frame, 'star')[0];
			assert.ok(beam, 'в стойке нужен отдельно нарисованный ствол');
			assert.equal(beam.frame, sec - 1);
			assert(endsAt(beam, [26, 62]) && endsAt(beam, [116, 58]));
			assert(beam.height > prevHeight && hand.height > prevHand);
			assert.deepEqual([hand.x, hand.y], [26, 62]);
			if (sec === 3) assert(beam.height >= 100, 'полный ствол на первой связи');
			prevHeight = beam.height;
			prevHand = hand.height;
		}
	}
});

test('Восемь плеч, один сгусток у руки, импульс идёт к следующей цели и чужая цепь тише', () => {
	for (const lite of [false, true]) {
		const hold = [700, ...all], own = paint({ hold, lite }), ally = paint({ hold, lite, own: false });
		assert.equal(own.length, 17);
		const beams = of(own, 'charge');
		assert.equal(beams.length, 8);
		assert(beams.every(beam => beam.layer === 'ground'));
		assert(of(own, 'contact').every(arc => arc.layer === 'front'));
		assert(beams.slice(1).every(p => p.height < beams[0].height));
		assert(ally.every((pic, i) => pic.alpha === own[i].alpha * .5));
		const contacts = t => of(paint({ hold, lite, tm: t }), 'contact').map(p => p.height);
		const a = contacts(10), b = contacts(10.15);
		assert.notEqual(a.indexOf(Math.max(...a)), b.indexOf(Math.max(...b)));
	}
});

test('При импульсе плечо приподнимается вместе с целью, в лёгком режиме остаётся на месте', () => {
	const hold = [700, ...all];
	const full = of(paint({ hold }), 'contact'), lite = of(paint({ hold, lite: true }), 'contact');
	assert.equal(full[0].y, lite[0].y - 3);
	assert(full.slice(1).every((p, i) => p.y === lite[i + 1].y));
	const later = of(paint({ hold, tm: 10.15 }), 'contact');
	assert.equal(later[0].y, lite[0].y);
	assert(later[1].y < lite[1].y);
});

test('При обрыве разом вспыхивают все связи и плечи, свет гаснет по порядку до возврата бегущей цепи', () => {
	const data = [74, 2, 46, 165, ...enemies.flat()];
	for (const lite of [false, true]) {
		const frame = age => paint({ lite, events: Array.from({ length: 48 }, () => ({ data, age })) });
		const first = frame(.04), beams = of(first, 'charge'), contacts = of(first, 'contact');
		assert.equal(first.length, 16);
		assert(beams.every(beam => beam.frame === 3));
		assert.equal(beams.length, 8);
		assert.equal(contacts.length, 8);
		let from = [18, 38];
		for (const [i, beam] of beams.entries()) {
			const [x, y] = enemies[i], shoulder = [x - 4, y - 8];
			assert(endsAt(beam, from) && endsAt(beam, shoulder));
			assert.deepEqual([contacts[i].x, contacts[i].y], shoulder);
			from = shoulder;
		}
		const tail = of(frame(.22), 'contact');
		assert(tail.length > 0 && tail.length < 8);
		assert.equal(tail.at(-1).x, enemies.at(-1)[0] - 4);
		assert.equal(frame(.30).length, 0);
	}
});

test('Жила из тучи и падающей стрелы доходит до места их удара', () => {
	for (const [data, feet] of [
		[[26, 40, 80, 2, 120, 66, 338, 72], [[120, 66], [338, 72]]],
		[[71, 40, 80, 8, 120, 66], [[120, 66]]],
		[[75, 90, 130, 2], [[90, 130]]],
		[[77, 90, 130, 100, 2], [[76, -90], [90, 134]]],
	]) {
		const veins = of(paint({ events: [{ data, age: .05 }] }), 'vein');
		assert.equal(veins.length, feet.length);
		for (const [i, foot] of feet.entries()) assert(endsAt(veins[i], foot));
	}
});

// Читаем пиксели выбранной игрой клетки, включая собственную альфу рисунка.
function decodePng(buf) {
	assert.equal(buf.toString('latin1', 1, 4), 'PNG');
	let pos = 8, width = 0, height = 0;
	const idat = [];
	while (pos < buf.length) {
		const len = buf.readUInt32BE(pos), kind = buf.toString('latin1', pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
		if (kind === 'IHDR') {
			width = data.readUInt32BE(0); height = data.readUInt32BE(4);
			assert.deepEqual([data[8], data[9], data[12]], [8, 6, 0], 'RGBA 8 bit, not interlaced');
		} else if (kind === 'IDAT') idat.push(data);
		pos += 12 + len;
	}
	const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * 4, px = Buffer.alloc(stride * height);
	for (let y = 0; y < height; y++) {
		const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), o = y * stride;
		for (let x = 0; x < stride; x++) {
			const a = x >= 4 ? px[o + x - 4] : 0, b = y ? px[o - stride + x] : 0, c = x >= 4 && y ? px[o - stride + x - 4] : 0;
			const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
			const pred = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
			px[o + x] = (row[x] + pred) & 255;
		}
	}
	return { width, height, px };
}
const cores = new Map(), meanLight = new Map();
function trunkColors(pic) {
	const key = pic.img + pic.frame;
	if (cores.has(key)) return cores.get(key);
	const { file, cell: [cw, ch], frames } = sheets[pic.img];
	const { width, height, px } = decodePng(readFileSync(new URL('../public/sprites/' + file, import.meta.url)));
	assert.deepEqual([width, height], [cw * frames, ch]);
	const colors = new Set();
	let totalLight = 0;
	for (let x = cw / 4; x < cw * .75; x += 4) {
		let brightest = -1, sample;
		for (let y = 0; y < ch; y++) {
			const i = (y * width + pic.frame * cw + x) * 4;
			const light = (px[i] + 2 * px[i + 1] + px[i + 2]) * px[i + 3];
			totalLight += light;
			if (light > brightest) {
				brightest = light;
				sample = i;
			}
		}
		assert(brightest > 0, 'разрыв в середине ствола');
		colors.add(px.readUInt32BE(sample));
	}
	const result = [...colors].map(c => [c >>> 24, c >>> 16 & 255, c >>> 8 & 255, (c & 255) / 255]);
	cores.set(key, result);
	meanLight.set(key, totalLight / (cw * ch));
	return result;
}

// Тёмная трава. Белый центр имеет все каналы ≥235, у цветного синий
// не слабее зелёного и превосходит красный минимум на 35% от синего.
function assertLight(pic, whiteOnly = false) {
	for (const [r, g, b, coverage] of trunkColors(pic)) {
		const a = pic.alpha * coverage;
		const red = 17 + (r - 17) * a, green = 30 + (g - 30) * a, blue = 23 + (b - 23) * a;
		const white = Math.min(red, green, blue) >= 235;
		assert(white || (!whiteOnly && blue >= green && blue - red >= blue * .35),
			`${pic.img}[${pic.frame}] α=${pic.alpha}: RGB ${[red, green, blue].map(Math.round)}`);
	}
}

test('Белое ядро сохраняется во всех фазах мерцания каждой ступени заряда', () => {
	for (const lite of [false, true]) for (const sec of [1, 2, 3]) {
		for (let ms = 0; ms < 1000; ms += 7) {
			const beams = of(paint({ lite, hold: [100, ...all], tm: 1 + sec + ms / 1000 }), 'charge');
			assert.equal(beams.length, 8);
			for (const beam of beams) assertLight(beam, true);
		}
	}
});

test('Цвет ствола над травой при угасании обрыва, тучи и стрелы', () => {
	const cases = [
		[[74, 10, 70, 165, ...enemies.flat()], 'charge', 180],
		[[26, 40, 80, 2, 120, 66, 180, 80], 'vein', 300],
		[[71, 40, 80, 8, 120, 66], 'vein', 300],
		[[72, 40, 80, 100], 'vein', 300],
		[[75, 90, 130, 2], 'vein', 220],
		[[77, 90, 130, 100, 2], 'vein', 340],
	];
	for (const own of [true, false]) for (const [data, sheet, life] of cases) {
		for (let ms = 0; ms < life; ms++) {
			const beams = of(paint({ own, events: [{ data, age: ms / 1000 }] }), sheet);
			assert(beams.length > 0);
			for (const beam of beams) assertLight(beam);
		}
	}
});

test('Обрыв ярче и шире стойки все первые 60 мс, затем остаются синие нити и искры', () => {
	const held = of(paint({ hold: [700, ...all], lite: true }), 'charge');
	const snap = age => paint({ events: [{ data: [74, 10, 70, 85, ...enemies.flat()], age }] });
	for (let ms = 0; ms < 60; ms++) {
		const beams = of(snap(ms / 1000), 'charge');
		assert.equal(beams.length, held.length);
		assert(beams.every((b, i) => b.height > held[i].height * 1.10));
		assert(beams.every(b => b.frame === 3));
		for (const pic of [beams[0], held[0]]) trunkColors(pic);
		assert(meanLight.get(beams[0].img + beams[0].frame) > meanLight.get(held[0].img + held[0].frame));
	}
	const cyan = of(snap(.09), 'charge')[0], blue = of(snap(.17), 'charge')[0];
	assert(blue.height < cyan.height && cyan.height < held[0].height);
	for (const [r, g, b] of trunkColors(cyan)) assert(b > r && g > 145);
	for (const [r, g, b] of trunkColors(blue)) assert(b > 2 * r && b < 160 && g < 90);
	assert.equal(of(snap(.18), 'charge').length, 0);
	assert(of(snap(.18), 'contact').length > 0);
});

test('Семь чужих цепей на одном месте оставляют насыщенное ядро даже в миг обрыва', () => {
	const data = [74, 10, 70, 165, ...enemies.flat()];
	for (const age of [0, .059, .09, .14, .17]) {
		const beams = of(paint({ events: [{ data, age }], own: false }), 'charge');
		assert.equal(beams.length, 8);
		for (const beam of beams) {
			assert.equal(beam.blend, 'source-over');
			assert.equal(beam.layer, 'ground');
			assert.equal(beam.alpha, .5);
			// Семь одинаковых верхних пикселей над одним пикселем травы.
			assertLight({ ...beam, alpha: 1 - (1 - beam.alpha) ** 7 });
			for (const [red, , blue] of trunkColors(beam)) assert(red < .65 * blue);
		}
	}
});
