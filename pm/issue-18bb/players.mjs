// #18, K6–K8. Node 24, node --random-seed=18 pm/issue-18bb/players.mjs
// In-memory protocol probes. Set time and ally levels directly, no simulation or server.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { Hub } from '../../app/server/game.js';
import { RunStore, runStore } from '../../app/server/runlog.js';

const uid = 'late';
const pid = 3;
const history = ['bomb', 'frost'];

function seedStore() {
	assert.equal(runStore.dir, null);
	Object.assign(runStore, new RunStore());
	for (const [i, id] of ['traps', 'frost', 'bomb'].entries()) {
		const builds = { [uid]: [id] };
		if (i === 2) Object.assign(builds, { ranger: ['bomb'], witch: ['traps'] });
		runStore.add({ id: 'prior' + i, at: new Date(i * 1000).toISOString(), team: [] },
			Object.keys(builds), null, builds);
	}
}

// Use a separate card array. No changes to the player's offer or RNG.
function control(room, hero, id, expected) {
	const card = id => ({ id, kind: 'weapon', level: 1 });
	const out = [card(id)];
	room.preferNovelWeapons(hero, out, new Set(['weapon' + id]), [card(id), card('prism')], () => 0.49);
	assert.equal(out[0].id, expected, hero.hero + ' at ' + room.time);
}

function checkPlayers(room, late) {
	assert.equal(late.hero, 'knight');
	assert.equal(late.lateJoin, true);
	assert.deepEqual([...room.recentWeapons(room.members.get(pid))], history);
	assert.equal(late.recent?.size ?? 0, 0);
	control(room, late, 'bomb', 'bomb');
	for (const [seat, hero, id] of [[1, 'ranger', 'bomb'], [2, 'witch', 'traps']]) {
		const ally = room.heroes.get(seat);
		assert.equal(ally.hero, hero);
		assert.deepEqual([...ally.recent], [id]);
		control(room, ally, id, 'prism');
	}
}

function start(hub, mode, a, b) {
	for (const [seat, user] of [a, b]) hub.addPlayer(seat, user, user);
	hub.handle(a[0], { t: 'create', hero: a[2], map: 'field', mode });
	const room = hub.players.get(a[0]).room;
	hub.handle(b[0], { t: 'join', hero: b[2], code: room.code });
	hub.handle(a[0], { t: 'start' });
	assert.equal(room.state, 'play');
	assert.equal(room.mode, mode);
	assert.equal(room.runMap, 'field');
	assert.equal(room.heroes.size, 2);
	return room;
}

function finish(room, build) {
	const writes = mock.method(runStore, 'add'); // count even duplicate writes hidden by RunStore.remember
	try {
		room.finish(false);
		assert.equal(room.state, 'over');
		assert.equal(writes.mock.callCount(), 1);
	} finally {
		writes.mock.restore();
	}
	const records = runStore.runs.filter(r => r.log.id === room.lastLog.id);
	assert.equal(records.length, 1);
	assert.equal(records[0].uids.includes(uid), !!build);
	assert.deepEqual(records[0].builds[uid], build);
	assert.equal(runStore.runs.filter(r => Object.hasOwn(r.builds, uid)).length, build ? 4 : 3);
}

function probe(mode, level, expire = false) {
	seedStore();
	const messages = [];
	const hub = new Hub((seat, msg) => {
		if (seat === pid) messages.push(structuredClone(msg));
	});
	const received = t => messages.filter(m => m.t === t);
	const last = t => received(t).at(-1);
	const room = start(hub, mode, [1, 'ranger', 'ranger'], [2, 'witch', 'witch']);
	for (const h of room.heroes.values()) h.level = level;
	room.time = 120;
	hub.addPlayer(pid, uid, uid);
	hub.handle(pid, { t: 'join', code: room.code, hero: 'knight' });
	const picks = level === 6 ? 3 : 0;
	const epochs = [], picksSent = [];
	if (picks) {
		assert.equal(last('late').picks, picks);
		assert.equal(last('late').time, 120);
	} else {
		assert.equal(received('late').length, 0);
		assert.equal(received('lvl').length, 0);
	}
	for (let n = 0; n < picks; n++) {
		const draft = room.lateDrafts.get(pid);
		assert.ok(draft);
		assert.equal(room.heroes.has(pid), false);
		assert.equal(received('start').length, 0);
		assert.equal(Object.hasOwn(room.runBuilds(), uid), false);
		checkPlayers(room, draft);
		const before = last('lvl');
		const count = received('lvl').length;
		hub.welcome(pid); // actual reconnect -> Room.resync
		assert.equal(received('lvl').length, count + 1);
		assert.equal(last('late').picks, picks - n);
		assert.deepEqual(last('lvl'), before);
		assert.equal(room.lateDrafts.get(pid), draft);
		assert.equal(room.heroes.has(pid), false);
		checkPlayers(room, draft);
		const { choices, offerEpoch } = last('lvl');
		assert.ok(Number.isSafeInteger(offerEpoch) && !epochs.includes(offerEpoch));
		epochs.push(offerEpoch);
		picksSent.push(choices[0].id);
		if (expire && n === picks - 1) room.time = room.lateUntil();
		hub.handle(pid, { t: 'pick', i: 0, offerEpoch });
	}
	assert.equal(room.lateDrafts.has(pid), false);
	assert.equal(received('err').length, 0);
	const accepted = room.runLog.p.get(pid).picks.filter(p => p[2] === 'pick').map(p => p[3]);
	assert.deepEqual(accepted, picksSent);
	const result = { mode, level, epochs, accepted };
	if (expire) {
		assert.equal(room.time, room.lateUntil());
		assert.equal(received('late-closed').length, 1);
		assert.equal(received('start').length, 0);
		assert.equal(room.heroes.has(pid), false);
		assert.equal(room.members.has(pid), false);
		assert.equal(Object.hasOwn(room.runBuilds(), uid), false);
		finish(room);
		assert.deepEqual(runStore.recentWeapons(uid, 2), history);
		return { ...result, closedAt: room.time, writesForUid: 0 };
	}

	assert.equal(received('late-closed').length, 0);
	assert.equal(received('start').length, 1);
	const late = room.heroes.get(pid);
	assert.equal(late.level, picks + 1);
	assert.equal(late.joinT, 120);
	checkPlayers(room, late);
	hub.welcome(pid);
	assert.equal(received('start').length, 2);
	assert.ok(last('start').players.some(p => p.pid === pid && p.hero === 'knight'));
	assert.equal(room.heroes.get(pid), late);
	assert.equal(room.lateDrafts.has(pid), false);
	checkPlayers(room, late);
	room.time = room.runLength - 0.01;
	checkPlayers(room, late);
	const build = [...late.weapons.keys()];
	assert.ok(build.includes('whip') && !build.includes('frost') && !build.includes('bomb'));
	assert.deepEqual(room.runBuilds()[uid], build);
	finish(room, build);

	const next = start(new Hub(() => {}), mode, [4, uid, 'knight'], [pid, 'stranger', 'ranger']);
	const recent = [...next.heroes.get(4).recent];
	assert.deepEqual(recent, [...build, 'bomb']);
	control(next, next.heroes.get(4), 'bomb', 'prism');
	assert.equal(next.heroes.get(pid).recent.size, 0);
	control(next, next.heroes.get(pid), 'bomb', 'bomb');
	return { ...result, build, writesForUid: 1, recent };
}

for (const mode of ['lunch', 'night']) {
	console.log(JSON.stringify(probe(mode, 6)));
	console.log(JSON.stringify(probe(mode, 1)));
	console.log(JSON.stringify(probe(mode, 6, true)));
}
