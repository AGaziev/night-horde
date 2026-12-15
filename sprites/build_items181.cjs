// #181: append the six supplied 32 px cells verbatim to the #121 atlas.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const sharp = require('sharp');

const size = 32;
const baseWidth = 40 * size;
const items = ['tuning', 'anchor', 'smoke', 'horn', 'cloak', 'totem'].map((id) => 'item:' + id);
const stripWidth = items.length * size;
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

async function pack() {
	const source = readFileSync(join(__dirname, '_generated/items181_icons.png'));
	const { data: strip, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
	assert.deepEqual([info.width, info.height, info.channels], [stripWidth, size, 4], 'expected six 32×32 RGBA cells');
	assert.equal(sha256(source), 'a6dd773c0804f03f971cbe12ea6697364c8e5a2b4b54f1fd703e072571c95684', 'delivered PNG');

	const dir = join(__dirname, 'out');
	const manifest = JSON.parse(readFileSync(join(dir, 'icons.json')));
	assert.deepEqual(manifest.cell, [size, size]);
	if (manifest.order.length === 40) manifest.order.push(...items);
	assert.deepEqual(manifest.order.slice(40), items);

	// Reading only the original cells makes repeated runs replace the same six cells.
	const base = await sharp(join(dir, 'icons.png'))
		.extract({ left: 0, top: 0, width: baseWidth, height: size })
		.ensureAlpha()
		.raw()
		.toBuffer();
	assert.equal(sha256(base), '6200ca0773fe625464b5890303bf9cffd6bdbc4d2ac8ab2f65c2acbac46af9c8', 'original RGBA');
	const rows = [];
	for (let y = 0; y < size; y++) {
		rows.push(
			base.subarray(y * baseWidth * 4, (y + 1) * baseWidth * 4),
			strip.subarray(y * stripWidth * 4, (y + 1) * stripWidth * 4),
		);
	}
	const pixels = Buffer.concat(rows);
	const raw = { width: baseWidth + stripWidth, height: size, channels: 4 };
	const png = await sharp(pixels, { raw }).png({ compressionLevel: 9 }).toBuffer();
	assert.deepEqual(await sharp(png).ensureAlpha().raw().toBuffer(), pixels, 'packed RGBA');

	for (const target of [dir, join(__dirname, '../app/public/sprites')]) {
		writeFileSync(join(target, 'icons.png'), png);
		writeFileSync(join(target, 'icons.json'), JSON.stringify(manifest, null, 2) + '\n');
	}
}

pack().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
