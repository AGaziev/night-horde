import assert from 'node:assert/strict';
import { crc32, inflateSync } from 'node:zlib';

export function* pngChunks(buf) {
	assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'a PNG file');
	for (let start = 8; start < buf.length;) {
		const end = start + 8 + buf.readUInt32BE(start);
		const kind = buf.toString('ascii', start + 4, start + 8);
		assert.equal(crc32(buf.subarray(start + 4, end)), buf.readUInt32BE(end), kind + ' CRC');
		yield { kind, data: buf.subarray(start + 8, end) };
		start = end + 4;
	}
}

export function predictor(filter, left, above, corner) {
	switch (filter) {
		case 0: return 0;
		case 1: return left;
		case 2: return above;
		case 3: return (left + above) >> 1;
		case 4: {
			const p = left + above - corner;
			const a = Math.abs(p - left), b = Math.abs(p - above), c = Math.abs(p - corner);
			if (a <= b && a <= c) return left;
			return b <= c ? above : corner;
		}
		default: throw new Error('Неизвестный фильтр PNG ' + filter);
	}
}

export function decodePng(buf) {
	let header, palette, trns;
	const idat = [];
	for (const { kind, data } of pngChunks(buf)) {
		if (kind === 'IHDR') header = data;
		if (kind === 'PLTE') palette = data;
		if (kind === 'tRNS') trns = data;
		if (kind === 'IDAT') idat.push(data);
	}
	const width = header.readUInt32BE(0), height = header.readUInt32BE(4);
	const depth = header[8], type = header[9], channels = { 2: 3, 3: 1, 6: 4 }[type];
	assert.deepEqual([...header.subarray(10)], [0, 0, 0], 'обычный PNG без чересстрочной развёртки');
	assert.ok(channels && (type === 3 ? [1, 2, 4, 8].includes(depth) : depth === 8), 'RGB, RGBA или палитра');
	const stride = Math.ceil(width * channels * depth / 8);
	const raw = inflateSync(Buffer.concat(idat));
	assert.equal(raw.length, height * (stride + 1), 'размер строк PNG');
	const px = Buffer.alloc(width * height * 4);
	let prev = Buffer.alloc(stride);
	for (let y = 0; y < height; y++) {
		const start = y * (stride + 1), filter = raw[start];
		const line = raw.subarray(start + 1, start + 1 + stride);
		for (let i = 0; i < stride; i++) {
			const left = i >= channels ? line[i - channels] : 0;
			const corner = i >= channels ? prev[i - channels] : 0;
			line[i] += predictor(filter, left, prev[i], corner);
		}
		for (let x = 0; x < width; x++) {
			const out = (y * width + x) * 4;
			if (type === 3) {
				const bit = x * depth;
				const index = (line[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
				assert.ok(index * 3 + 2 < palette.length, 'индекс в пределах палитры');
				palette.copy(px, out, index * 3, index * 3 + 3);
				px[out + 3] = trns?.[index] ?? 255;
			} else {
				const i = x * channels;
				line.copy(px, out, i, i + channels);
				if (type === 2) {
					const clear = trns && line[i] === trns.readUInt16BE(0)
						&& line[i + 1] === trns.readUInt16BE(2) && line[i + 2] === trns.readUInt16BE(4);
					px[out + 3] = clear ? 0 : 255;
				}
			}
		}
		prev = line;
	}
	return { width, height, px };
}
