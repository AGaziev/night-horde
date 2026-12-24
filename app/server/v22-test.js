// v22 checks: progress in the app storage — migration merge, storage failures, guests, write queue, weekly records.
// The storage is a stub; nothing goes to the network. node server/v22-test.js
import assert from 'node:assert/strict';
import { Room } from './game.js';
import {
	ProgressStore, bitrixUid, mergeProgress, sanitizeAch, isoWeek, playerKey, boardKey, ACH_LIMITS, SCHEMA, progressMsg,
	PLAYER_MIN_INTERVAL_MS, BOARD_MIN_INTERVAL_MS, unlockedOf, vibeBackend,
} from './storage.js';
import { GAME_VERSION, START_HEROES, TICK_HZ } from '../public/shared/content.js';
import { PROTO } from './snapshot-codec.js';

const quiet = { warn() {} };
const tick = () => new Promise((r) => setImmediate(r));
async function settle(n = 5) {
	for (let i = 0; i < n; i++) await tick();
}

// Stub storage: objects in a Map; `fail` makes calls throw; `gate` holds puts until released; counts concurrency.
function stub(initial = {}) {
	const s = {
		data: new Map(Object.entries(initial)), fail: false, gets: 0, puts: [], inflight: 0, maxInflight: 0, gate: null,
		async get(key) {
			s.gets++;
			await tick();
			if (s.fail) throw new Error('503');
			return s.data.has(key) ? s.data.get(key) : null;
		},
		async put(key, text) {
			s.inflight++;
			s.maxInflight = Math.max(s.maxInflight, s.inflight);
			try {
				if (s.gate) await s.gate.promise;
				await tick();
				if (s.fail) throw new Error('503');
				s.data.set(key, text);
				s.puts.push(key);
			} finally {
				s.inflight--;
			}
		},
	};
	return s;
}
const gate = () => {
	let release;
	const promise = new Promise((r) => (release = r));
	return { promise, release };
};
function makeStore(backend, t0 = Date.UTC(2026, 10, 10, 12)) {
	const clock = { t: t0 };
	const st = new ProgressStore({ backend, log: quiet, now: () => clock.t });
	return { st, clock };
}

assert.equal(GAME_VERSION, 'v100');
assert.equal(PROTO, 59); // #730 the gallop
