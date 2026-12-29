// Из корня репозитория: node sprites/repack.mjs (Node 24).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { constants, crc32, deflateSync } from 'node:zlib';
import { decodePng, pngChunks, predictor } from '../app/server/test-png.js';

function chunk(kind, data) {
	const buf = Buffer.alloc(12 + data.length);
	buf.writeUInt32BE(data.length);
	buf.write(kind, 4, 4, 'ascii');
	data.copy(buf, 8);
	buf.writeUInt32BE(crc32(buf.subarray(4, -4)), buf.length - 4);
	return buf;
}

function indexed({ width, height, px }) {
	const colors = new Map();
	for (let i = 0; i < px.length; i += 4) {
		const rgba = px.readUInt32BE(i);
		if (!colors.has(rgba)) colors.set(rgba, colors.size);
		if (colors.size > 256) return null;
	}
	const depth = [1, 2, 4, 8].find(bits => colors.size <= 2 ** bits);
	const stride = Math.ceil(width * depth / 8);
	const pixels = Buffer.alloc(stride * height);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const bit = x * depth, color = colors.get(px.readUInt32BE((y * width + x) * 4));
			pixels[y * stride + (bit >> 3)] |= color << (8 - depth - (bit & 7));
		}
	}
	const palette = Buffer.alloc(colors.size * 3), alpha = Buffer.alloc(colors.size);
	let alphaLength = 0;
	for (const [rgba, i] of colors) {
		palette.writeUIntBE(rgba >>> 8, i * 3, 3);
		alpha[i] = rgba & 255;
		if (alpha[i] !== 255) alphaLength = i + 1;
	}
	const chunks = [chunk('PLTE', palette)];
	if (alphaLength) chunks.push(chunk('tRNS', alpha.subarray(0, alphaLength)));
	return { type: 3, depth, bpp: 1, pixels, stride, chunks };
}

function compress({ pixels, stride, bpp }, height) {
	// Пять постоянных фильтров и шестой поток с выбором фильтра для каждой строки.
	const streams = Array.from({ length: 6 }, () => Buffer.alloc((stride + 1) * height));
	for (let y = 0; y < height; y++) {
		const start = y * (stride + 1);
		let lowest = Infinity, selected = 0;
		for (let filter = 0; filter < 5; filter++) {
			const raw = streams[filter];
			raw[start] = filter;
			let cost = 0;
			for (let x = 0; x < stride; x++) {
				const i = y * stride + x;
				const left = x >= bpp ? pixels[i - bpp] : 0, above = y ? pixels[i - stride] : 0;
				const corner = y && x >= bpp ? pixels[i - stride - bpp] : 0;
				const residual = (pixels[i] - predictor(filter, left, above, corner)) & 255;
				raw[start + 1 + x] = residual;
				cost += Math.min(residual, 256 - residual);
			}
			if (cost < lowest) { lowest = cost; selected = filter; }
		}
		streams[selected].copy(streams[5], start, start, start + stride + 1);
	}
	let best;
	for (const raw of streams) {
		for (const strategy of [constants.Z_DEFAULT_STRATEGY, constants.Z_FILTERED, constants.Z_RLE]) {
			const packed = deflateSync(raw, { level: 9, memLevel: 9, strategy });
			if (!best || packed.length < best.length) best = packed;
		}
	}
	return best;
}

function repack(file) {
	const original = readFileSync(file), image = decodePng(original);
	let best = original;
	const metadata = [];
	for (const { kind, data } of pngChunks(original)) {
		if (['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'].includes(kind)) continue;
		// Профиль цвета, плотность и текст сохраняются. Незнакомый блок может зависеть от палитры.
		if (!['sRGB', 'gAMA', 'cHRM', 'iCCP', 'pHYs', 'tEXt', 'iTXt', 'zTXt'].includes(kind)) return 0;
		metadata.push(chunk(kind, data));
	}
	const { width, height, px } = image;
	const rgba = { type: 6, depth: 8, bpp: 4, pixels: px, stride: width * 4, chunks: [] };
	for (const format of [rgba, indexed(image)].filter(Boolean)) {
		const header = Buffer.alloc(13);
		header.writeUInt32BE(width);
		header.writeUInt32BE(height, 4);
		header[8] = format.depth;
		header[9] = format.type;
		const packed = Buffer.concat([original.subarray(0, 8), chunk('IHDR', header), ...metadata,
			...format.chunks, chunk('IDAT', compress(format, height)), chunk('IEND', Buffer.alloc(0))]);
		if (packed.length < best.length) best = packed;
	}
	if (best === original) return 0;
	// Проверяем именно записанные байты до атомарной замены оригинала.
	const temp = file + '.' + process.pid + '.tmp';
	writeFileSync(temp, best, { flag: 'wx' });
	try {
		const result = decodePng(readFileSync(temp));
		assert.ok(result.width === width && result.height === height && result.px.equals(px), file);
		renameSync(temp, file);
	} finally {
		rmSync(temp, { force: true });
	}
	return original.length - best.length;
}

const root = fileURLToPath(new URL('../', import.meta.url));
const names = execFileSync('git', ['ls-tree', '-rz', '--name-only', 'origin/main', 'app/public/sprites'],
	{ cwd: root, encoding: 'utf8' }).split('\0');
let changed = 0, saved = 0;
for (const name of names) {
	if (!name.endsWith('.png') || name.includes('/evo_witch_')) continue;
	if (!existsSync(root + name) && existsSync(root + name.slice(0, -4) + '.webp')) continue;
	// mire.json фиксирует хеш файла, а icons.png поставляется побайтовой копией sprites/out/icons.png.
	if (['app/public/sprites/mire.png', 'app/public/sprites/icons.png'].includes(name)) continue;
	const delta = repack(root + name);
	if (delta) { changed++; saved += delta; }
}
console.log('Перепаковано:', changed, 'PNG. Экономия:', saved, 'байт.');
