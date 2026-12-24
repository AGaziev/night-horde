'use strict';

// node sprites/moves692/build.cjs (Node 24)
const fs = require('node:fs');
const { crc32, deflateSync } = require('node:zlib');

// Золото и ветер из брифа #692, контур, дерево, кожа и блики из PALETTE.md.
const colors = {
	'.': 0x00000000,
	'#': 0x151320ff,
	'*': 0xf6f2e7ff,
	G: 0xffe0a2ff,
	g: 0xdfab59ff,
	s: 0x472a29ff,
	b: 0x9b6244ff,
	l: 0xd19e7cff,
	h: 0xf9d9bdff,
	t: 0x7ad9deff,
};

const run = [
	'................',
	'..#####.........',
	'.#G*GGg#........',
	'.#sgblb#.##.....',
	'..#blb###GG#....',
	'..#sgGlbhgg#....',
	'..#sbbbggg#.....',
	'..#ggs####......',
	'...###.....#....',
	'..........#G#...',
	'..#########GG#..',
	'.#gGGGGGGGGGGG#.',
	'..#########gg#..',
	'..........#g#...',
	'...........#....',
	'................',
];

const turn = [
	'................',
	'.....#..........',
	'....#G#.........',
	'...#GG####......',
	'..#GGGGGGG##....',
	'.#G*GGGGGGGg#...',
	'..#GGgggggGGg#..',
	'...#Gg####gGGg#.',
	'....#g#...#GGg#.',
	'.....#....#GGg#.',
	'.........#gGGg#.',
	'.....####gGGg#..',
	'....#GGGGGGg#...',
	'....#ggggg##....',
	'.....#####......',
	'................',
];

const stop = [
	'................',
	'................',
	'...###....###...',
	'..#G*G#..#G*G#..',
	'..#sgg#..#ggs#..',
	'...#lb#..#bl#...',
	'...#bb#..#bb#...',
	'...#Gg#..#gG#...',
	'..#hbs#..#sbh#..',
	'.#Glbb#..#bblG#.',
	'.#gbbs#..#sbbg#.',
	'.#gg#g#..#g#gg#.',
	'..############..',
	'.#gGGGGGGGGGGg#.',
	'..############..',
	'................',
];

const dash = [
	'................',
	'..........####..',
	'.........#G*GG#.',
	'..####..#gGGgg#.',
	'.#tttt#.#blhb#..',
	'..####..#blb#...',
	'.......#blhb#...',
	'..###..#gGg#....',
	'.#ttt#.#blb##...',
	'..###.#blbbhG#..',
	'......#ggsbblg#.',
	'..###..###gggg#.',
	'.#ttt#....####..',
	'..###...........',
	'................',
	'................',
];

const moves = [run, turn, stop, dash];
for (const grid of moves) {
	if (grid.length !== 16 || grid.some(row => row.length !== 16)) throw Error('Нужна сетка 16×16');
	grid.forEach((row, y) => [...row].forEach((key, x) => {
		if (!(key in colors)) throw Error('Неизвестный цвет ' + key);
		if (key !== '.' && (x === 0 || y === 0 || x === 15 || y === 15)) throw Error('Занято поле');
		if (key !== '.' && key !== '#' && [row[x-1], row[x+1], grid[y-1][x], grid[y+1][x]].includes('.')) {
			throw Error(`Разрыв контура в ${x},${y}`);
		}
	}));
}

// PNG RGBA8, без фильтра в начале каждой строки.
function chunk(type, data) {
	const block = Buffer.alloc(12 + data.length);
	block.writeUInt32BE(data.length);
	block.write(type, 4);
	data.copy(block, 8);
	block.writeUInt32BE(crc32(block.subarray(4, -4)), block.length - 4);
	return block;
}

function writePNG(file, width, height, scale, pixel) {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width * scale);
	header.writeUInt32BE(height * scale, 4);
	header.set([8, 6], 8);
	const stride = 1 + width * scale * 4;
	const raw = Buffer.alloc(stride * height * scale);
	for (let y = 0; y < height * scale; y++) {
		for (let x = 0; x < width * scale; x++) {
			raw.writeUInt32BE(pixel(Math.floor(x / scale), Math.floor(y / scale)), y * stride + 1 + 4 * x);
		}
	}
	fs.writeFileSync(file, Buffer.concat([
		Buffer.from('89504e470d0a1a0a', 'hex'),
		chunk('IHDR', header),
		chunk('IDAT', deflateSync(raw, { level: 9 })),
		chunk('IEND', Buffer.alloc(0)),
	]));
}

writePNG(__dirname + '/../../app/public/sprites/evo_moves.png', 64, 16, 2,
	(x, y) => colors[moves[Math.floor(x / 16)][y][x % 16]]);

// Один столбец на движение. Ряды 16, 32 и 16 (силуэт вместе с контуром).
const background = 0x251c17ff;
writePNG(__dirname + '/preview.png', 144, 80, 8, (x, y) => {
	const grid = moves[Math.floor(x / 36)];
	const large = y >= 24 && y < 56;
	const top = large ? 24 : y < 24 ? 4 : 60;
	const size = large ? 32 : 16;
	const u = x % 36 - (36 - size) / 2;
	const v = y - top;
	if (u < 0 || u >= size || v < 0 || v >= size) return background;
	const key = large ? grid[v >> 1][u >> 1] : grid[v][u];
	if (key === '.') return background;
	return y >= 60 ? colors.G : colors[key];
});
