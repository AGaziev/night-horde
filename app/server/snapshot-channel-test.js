// #546: both channel layouts must keep their exact delta bytes without reading offsets per field.
import assert from 'node:assert/strict';
import { CHANNELS } from '../public/js/snapshot-codec.js';
import { encodeChannel } from './snapshot-codec.js';

function check(channel, width, prev, cur, rec, next) {
	const reads = { x: 0, y: 0 };
	const cfg = {
		get x() { reads.x++; return CHANNELS[channel].x; },
		get y() { reads.y++; return CHANNELS[channel].y; },
	};
	const result = encodeChannel(prev, cur, width, cfg, 0);
	assert.equal(JSON.stringify(result.rec), JSON.stringify(rec), channel + ' wire delta');
	assert.deepEqual(result.next, next, channel + ' next delta base');
	assert.deepEqual(reads, { x: 1, y: 1 }, channel + ' coordinate offsets read once per channel');
}

// Moved with damage, absolute move, deletion, insertion. Retained IDs keep their previous order.
check('e', 6,
	[11, 4, 0, 0, 100, 0, 12, 3, 7, 9, 65, 1, 13, 2, 5, 6, 40, 0],
	[12, 3, -80, 9, 65, 1, 11, 4, 2, 1, 90, 0, 14, 4, 3, 8, 90, 0],
	{ m: 'YX~!', c: 'Wm5qXi4_o', a: 'yecm5qW' },
	[11, 4, 2, 1, 90, 0, 12, 3, -80, 9, 65, 1, 14, 4, 3, 8, 90, 0]);

// Flattened player rows use different offsets and an array in the side table.
check('p', 4,
	[1, 5, 7, [1], 2, 8, 8, [3]],
	[1, 5, 7, [1], 2, 9, 8, [4]],
	{ m: '.XW', c: 'Xe~', v: [[4]] },
	[1, 5, 7, [1], 2, 9, 8, [4]]);

console.log('snapshot channel offsets and deltas: ok');
