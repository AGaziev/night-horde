// Append the approved Codex strip without painting or resampling either source.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { PNG } = require('pngjs');
const { ICON_ORDER } = require('../app/public/shared/icon-atlas.js');

const read = file => PNG.sync.read(readFileSync(join(__dirname, file)));
const digest = data => createHash('sha256').update(data).digest('hex');
const original = read('out/icons.png');
const extra = read('icons351.png');
const manifest = JSON.parse(readFileSync(join(__dirname, 'out/icons.json')));
const baseWidth = 46 * 32;
assert.deepEqual(manifest.order, ICON_ORDER.slice(0, manifest.order.length));
assert.ok([46, 114].includes(manifest.order.length));
assert.deepEqual([original.width, original.height], [manifest.order.length * 32, 32]);
assert.deepEqual([extra.width, extra.height], [68 * 32, 32]);
assert.equal(digest(extra.data), '9ff70af60c61fa3a3b7b9d1279ab0fba1e8ecef21e30e23d57c383dc760c5d46');
const result = new PNG({ width: 114 * 32, height: 32 });
PNG.bitblt(original, result, 0, 0, baseWidth, 32, 0, 0);
PNG.bitblt(extra, result, 0, 0, extra.width, 32, baseWidth, 0);
assert.equal(digest(result.data), '10d87fdd0b8b83060449136d5029ee9c6f3ee79af3990d2c7d1ce9a818998456');
assert.equal(ICON_ORDER.length * 32, result.width);
const png = PNG.sync.write(result, { filterType: 0, deflateStrategy: 0 });
assert.deepEqual(PNG.sync.read(png).data, result.data);
for (const dir of ['out', '../app/public/sprites']) {
	writeFileSync(join(__dirname, dir, 'icons.png'), png);
	writeFileSync(join(__dirname, dir, 'icons.json'), JSON.stringify({ ...manifest, order: ICON_ORDER }, null, 2) + '\n');
}
