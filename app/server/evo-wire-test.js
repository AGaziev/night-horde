import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SnapshotEncoder } from './snapshot-codec.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';

const wire = x => JSON.parse(JSON.stringify(x));
const row = (pid, gear) => [pid, 0, 0, ...Array(13).fill(0), gear];
const bell = [46, -201, 20271, 2, 20350, 261, 1];
const wave = [46, -201, 20350, 261, 1, null, [[34, -197, 20358]]];
const trace = Array.from({ length: 64 }, (_, i) => 500 - i * 18);
const build = (state, bits = 1) => [0, 0, 2, 155, -33, [[-7, 9, -113]], bits, 205.11, state];

test('#685 A changing weapon part never mutates old frames. A key after a gap is independent of every older path', () => {
	const encoder = new SnapshotEncoder({});
	const decoder = new SnapshotDecoder();
	const w = [bell, [wave]];
	const drops = n => build([[n, 32, 20371, 36, 20781], 0, [], trace, [[20309, 4, 165, ...trace]]]);
	const frames = [
		[row(1, build(w)), row(2, drops(12))],
		[row(1, build(w, 2)), row(2, drops(25))],
		[row(1, [0, 0, 0, 0, 0]), row(2, drops(38))],
		[row(1, build([null, []])), row(2, build([0, 2, [], [], []]))],
		[row(2, [0, 1, 0, 0, 0]), row(3, build(w))],
		[row(2, build([0, 0, [], trace, []])), row(3, build([bell, [wave, wave]]))],
		[row(2, build([0, 0, [], [], []]))],
	];
	const history = [];
	for (const [i, p] of frames.entries()) {
		const fx = [['forgefx', 2, 1, 221, -351], ['evo', 4, 2], ['unique-effect', null, { x: 2 }]];
		const msg = encoder.encode({ t: 's', tm: 203.5 + i * .1, p, fx });
		const key = wire(msg.key());
		const independent = new SnapshotDecoder().decode(key);
		assert.deepEqual(independent.p, p);
		assert.deepEqual(independent.fx, fx);
		if (i === 1) assert(JSON.stringify(msg.delta.p).length < JSON.stringify(p).length / 4);
		if (i === 2) continue;
		let current = decoder.decode(wire(msg.isKey ? key : msg.delta));
		if (i === 3) {
			assert.equal(current, null);
			current = decoder.decode(key);
		}
		assert.deepEqual(current.p, p);
		assert.deepEqual(current.fx, fx);
		history.push({ current, original: wire(p) });
	}
	for (const { current, original } of history) assert.deepEqual(current.p, original);
});

test('#685 Abrupt weapon resets and heterogeneous values leave the next player aligned', () => {
	const encoder = new SnapshotEncoder({}), decoder = new SnapshotDecoder();
	for (let i = 1; i < 80; i++) {
		const v = [null, 0, 4.875, 'older', {}, [], [1, null, 2], [[5, 6], [7, 8]]];
		const p = v.map((_, j) => row(j + 1, [i % 3, 0, 0, 0, 0, v[(i + j) % v.length], 0, 0, [v[j], i]]));
		const msg = encoder.encode({ t: 's', tm: i / 10, p, fx: [] });
		const frame = decoder.decode(wire(msg.isKey ? msg.key() : msg.delta));
		assert.deepEqual(frame.p, p);
	}
});
