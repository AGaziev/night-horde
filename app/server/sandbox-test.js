// #708: the sandbox of the lobby. node server/sandbox-test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Hub } from './game.js';
import { runStore } from './runlog.js';
import { PROTO, clientProto } from './snapshot-codec.js';
import { HEROES, TICK_HZ } from '../public/shared/content.js';
import { evolutionBriefs } from '../public/shared/card-brief.js';
import { bagOf, common } from '../public/shared/arsenal.js';
import { evolutionCards, evolutionPairs, evolutionTraits } from '../public/shared/evolutions.js';
import { sandboxCards, sandboxHint, sandboxProof } from '../public/shared/sandbox.js';

const dt = 1 / TICK_HZ;
// Whatever evolutions the heroes have now.
const [[A, A2], [B, B2]] = evolutionPairs('witch'), OTHER = evolutionPairs('knight')[0][0];
function setup() {
	const sent = [], hub = new Hub((pid, msg, json) => sent.push([pid, structuredClone(msg), json]), { smithy: true, forgeItems: true, forgeLevels: true });
	const ends = [];
	hub.onRunEnd = info => { ends.push(info); return new Map(); };
	for (const [pid, name, uid] of [[1, 'Хост', '101'], [2, 'Гость', '102'], [12, 'Гость', '102']]) {
		hub.addPlayer(pid, name, uid);
		clientProto.set(pid, PROTO);
	}
	hub.handle(1, { t: 'create', mode: 'lunch', hero: 'knight' });
	const room = hub.players.get(1).room;
	hub.handle(2, { t: 'join', code: room.code, hero: 'witch', hatBase: { kills: 1e9, revives: 1e9, lordDmg: 1e9 } });
	sent.length = 0;
	const run = sec => { for (let i = 0; i < sec * TICK_HZ; i++) hub.tick(dt); };
	const got = (pid, t) => sent.filter(([p, m]) => p === pid && m.t === t).map(([, m]) => m);
	const row = pid => got(1, 'lobby').at(-1).players.find(p => p.pid === pid);
	const open = (evo = A, grow = false) => { hub.handle(2, { t: 'sandbox', op: 'open', evo, grow }); return room.sandboxes.get(2); };
	return { hub, room, sent, ends, run, got, row, open };
}

test('a player goes to the sandbox and back, the room does not notice', () => {
	const { hub, room, sent, run, got, row, open } = setup();
	hub.handle(2, { t: 'ready', v: true });
	const was = { ...room.members.get(2) };
	const box = open(B, true);
	assert.equal(room.state, 'lobby');
	assert.equal(row(2).sandbox, true, 'the squad sees where he is');
	assert.equal(row(1).sandbox, undefined);
	assert.deepEqual(got(2, 'start').at(-1).sandbox, { evo: B, grow: true, done: [] });
	assert.equal(got(1, 'start').length, 0);
	run(2);
	assert.ok(got(2, 's').length > 10 && !got(1, 's').length, 'only he gets the meadow');
	hub.handle(2, { t: 'chat', text: 'тут весело', cid: 'aaaaaaaa-1111' });
	assert.equal(got(1, 'chat').at(-1).m.text, 'тут весело');
	assert.ok(box.enemies.length);
	hub.handle(2, { t: 'sandbox', op: 'leave' });
	assert.equal(room.sandboxes.size, 0);
	assert.equal(row(2).sandbox, undefined);
	assert.deepEqual(room.members.get(2), was, 'hero, seat and the ready mark are kept');
	sent.length = 0;
	run(1);
	assert.equal(got(2, 's').length, 0);
});

test('every hero can try three evolutions and the development of each', () => {
	for (const hero of Object.keys(HEROES)) {
		const { hub, room, open } = setup();
		if (hero !== 'knight') hub.handle(2, { t: 'hero', hero });
		else { hub.handle(1, { t: 'hero', hero: 'smith' }); hub.handle(2, { t: 'hero', hero }); }
		for (const [evo, next] of evolutionPairs(hero)) for (const grow of [false, true]) {
			hub.handle(2, { t: 'sandbox', op: 'leave' });
			const h = open(evo, grow).heroes.get(2);
			assert.equal(h.hero, hero);
			assert.ok(h.arsenal[evo], evo);
			assert.equal(!!h.arsenal[next], grow, next);
			assert.deepEqual(h.smithy.picks, sandboxCards(evo, grow));
			assert.deepEqual(h.smithy.items, bagOf(h.smithy.picks));
			assert.equal(h.arsenal.edge ?? 0, +grow, 'the forge gives «Заточка» with a development');
		}
		assert.equal(room.sandboxes.size, 1);
	}
	const { room, open } = setup();
	open(OTHER);
	open('nonsense');
	assert.equal(room.sandboxes.size, 0, 'a move of another hero is refused');
});

test('каждому действующему приёму соответствует подсказка, у снятых нет настроек поляны', () => {
	const active = Object.keys(evolutionCards);
	for (const id of Object.keys(evolutionTraits)) assert.ok(active.includes(id), id);
	for (const id of active) {
		const { move, line } = sandboxHint(id);
		assert.ok(move && line, id);
	}
});

test('a switch clears the meadow and leaves the hero where he stands', () => {
	const { hub, run, got, open } = setup();
	const box = open(A);
	run(3);
	const h = box.heroes.get(2), epoch = h.moveEpoch;
	hub.handle(2, { t: 'pos', epoch, seq: 1, x: h.x + 20, y: h.y, fx: 1, fy: 0 });
	assert.ok(box.enemies.length);
	box.changedAt = 0;
	hub.handle(2, { t: 'sandbox', op: 'set', evo: B, grow: true });
	const now = box.heroes.get(2), start = got(2, 'start').at(-1);
	assert.equal(start.sandbox.evo, B);
	assert.equal(box.enemies.length, 0);
	assert.deepEqual([now.x, now.y], [h.x, h.y]);
	assert.ok(now.moveEpoch > epoch);
	assert.ok(!now.arsenal[A] && now.arsenal[B2]);
});

test('the start of the host takes everybody, late messages of the meadow do nothing', () => {
	for (const scheduled of [false, true]) {
		const { hub, room, run, got, open } = setup();
		const box = open(A, true);
		run(2);
		const { moveEpoch } = box.heroes.get(2), old = box.runLog.id;
		if (scheduled) {
			hub.isConnected = () => true;
			assert.ok(hub.scheduleStart(room, 1, Date.now() + 1000));
			hub.tick(dt);
			assert.equal(room.sandboxes.size, 1, 'the countdown is no reason to leave');
			hub.tick(dt, Date.now() + 2000);
		} else hub.handle(1, { t: 'start' });
		assert.equal(room.state, 'play');
		assert.equal(room.sandboxes.size, 0);
		const start = got(2, 'start').at(-1), h = room.heroes.get(2);
		assert.equal(start.sandbox, undefined);
		assert.equal(start.mobilityRun, room.runLog.id);
		assert.equal(start.players.length, 2);
		assert.deepEqual(h.smithy.items, [], 'the cards stay on the meadow');
		const { x, y } = h;
		hub.handle(2, { t: 'pos', epoch: moveEpoch, seq: 9, x: 3000, y: 3000, fx: 1, fy: 0 });
		hub.handle(2, { t: 'dash', run: old, request: 5, expiresAt: Date.now() + 500, x: 1, y: 0 });
		hub.handle(2, { t: 'sandbox', op: 'open', evo: A });
		assert.deepEqual([h.x, h.y, !!h.dash], [x, y, false]);
		assert.equal(room.sandboxes.size, 0);
	}
});

test('a lost connection freezes the meadow, the return puts the player back on it', () => {
	const { hub, sent, run, got, open } = setup();
	const box = open(A);
	run(2);
	hub.setOffline(2, true);
	const { time } = box;
	run(3);
	assert.equal(box.time, time);
	assert.equal(box.heroes.get(2).st, 0);
	sent.length = 0;
	hub.setOffline(2, false);
	hub.welcome(2);
	const kinds = sent.filter(([p]) => p === 2).map(([, m]) => m.t);
	assert.deepEqual(kinds.filter(k => ['lobby', 'circle', 'start'].includes(k)), ['lobby', 'circle', 'start']);
	const mine = got(2, 'lobby')[0].players.find(p => p.pid === 2);
	assert.ok(mine.putKey);
	assert.equal(mine.putKey, hub.players.get(2).room.members.get(2).putKey);
	assert.equal(mine.sandbox, true);
	run(1);
	assert.ok(box.time > time);
	const first = JSON.parse(sent.find(([p, m]) => p === 2 && m.t === 's')[2]);
	assert.ok(first.k !== undefined || first.key, 'the first snapshot is whole');
});

test('another hero, a second tab, other rules and a leave close the sandbox', () => {
	const cases = {
		hero: ({ hub }) => hub.handle(2, { t: 'hero', hero: 'ranger' }),
		tab: ({ hub, room }) => hub.handle(12, { t: 'join', code: room.code }),
		daily: ({ hub }) => hub.handle(1, { t: 'daily', enabled: true }),
		horde: ({ hub }) => hub.handle(1, { t: 'ruleset', id: 'horde' }),
		leave: ({ hub }) => hub.handle(2, { t: 'leave' }),
	};
	for (const [name, act] of Object.entries(cases)) {
		const s = setup();
		s.open(A);
		act(s);
		assert.equal(s.room.sandboxes.size, 0, name);
		assert.ok(!s.got(1, 'lobby').at(-1).players.some(p => p.sandbox), name);
	}
	for (const name of ['daily', 'horde']) {
		const s = setup();
		cases[name](s);
		s.open(A);
		assert.equal(s.room.sandboxes.size, 0, 'nothing to try: ' + name);
	}
});

test('nobody falls and nothing is won', () => {
	const { room, ends, run, got, open } = setup();
	const stored = runStore.runs.length;
	const box = open(A, true), h = box.heroes.get(2);
	h.weapons.get('bolt').t = 0;
	run(60);
	assert.ok(box.kills > 0, 'the hero fights');
	assert.equal(h.level, 1);
	assert.deepEqual([box.gems.length, box.items.length, box.bosses.length], [0, 0, 0]);
	h.iframes = 0;
	box.hurtPlayer(h, 1e6, 'ghoul');
	assert.equal(h.st, 0);
	assert.ok(h.hp >= h.maxHp / 3);
	box.finish(true, 2);
	assert.equal(box.state, 'play');
	assert.equal(ends.length, 0);
	assert.equal(runStore.runs.length, stored);
	const seen = new Set(got(2, 's').flatMap(m => m.fx.map(f => f[0])));
	assert.ok(!seen.has('hat') && !h.hatsNow, 'no hat opens on the meadow');
	for (const t of ['over', 'progress', 'offer']) assert.equal(got(2, t).length, 0, t);
	assert.equal(room.runLog, undefined);
});

test('guests come in small groups and wait for a player who went away', () => {
	const { run, open } = setup();
	const box = open(B), h = box.heroes.get(2);
	h.weapons.clear();
	let most = 0;
	for (let i = 0; i < 40; i++) { run(1); most = Math.max(most, box.enemies.filter(e => !e.dead).length); }
	assert.equal(most, 14, 'two groups of seven');
	run(10);
	box.enemies.length = 0;
	run(20);
	assert.equal(box.enemies.length, 0);
	h.movedT = box.time;
	run(3);
	assert.ok(box.enemies.length >= 7);
});

test('a move that worked is said once at a time and remembered', () => {
	const { hub, run, got, open } = setup();
	const box = open(B, true), h = box.heroes.get(2);
	run(.1);
	h.arsenalStats = { [sandboxProof(B)[0]]: 1 };
	run(.1);
	h.arsenalStats[sandboxProof(B)[0]] = 2;
	run(.1);
	assert.deepEqual(got(2, 'sandbox').map(m => m.done), [B]);
	h.arsenalStats[sandboxProof(B2)[0]] = 1;
	run(.1);
	assert.deepEqual(got(2, 'sandbox').map(m => m.done), [B, B2]);
	box.changedAt = 0;
	hub.handle(2, { t: 'sandbox', op: 'set', evo: A, grow: false });
	assert.deepEqual(got(2, 'start').at(-1).sandbox.done, [B, B2]);
});

test('a knight who stops gets his gate from the ordinary rules', { skip: !evolutionCards.outpost }, () => {
	const { hub, room, run, got } = setup();
	hub.handle(1, { t: 'sandbox', op: 'open', evo: 'outpost' });
	const h = room.sandboxes.get(1).heroes.get(1);
	const box = room.sandboxes.get(1);
	for (let i = 0; i < 100 && !box.enemies.some(e => Math.hypot(e.x - h.x, e.y - h.y) < 220); i++) run(.1);
	// The client goes on sending the place of a hero who stands.
	for (let i = 0; i < 40; i++) { hub.handle(1, { t: 'pos', epoch: h.moveEpoch, seq: i + 1, x: h.x + (i < 20 ? 4 : 0), y: h.y, fx: 1, fy: 0 }); hub.tick(dt); }
	assert.equal(got(1, 'sandbox')[0].done, 'outpost');
});

test('a fault on one meadow ends only this meadow', () => {
	const { hub, room, open } = setup();
	const box = open(A), { error } = console;
	hub.handle(1, { t: 'sandbox', op: 'open', evo: OTHER });
	console.error = () => {};
	try {
		box.moveEnemies = () => { throw new Error('test'); };
		hub.tick(dt);
	} finally { console.error = error; }
	assert.deepEqual([...room.sandboxes.keys()], [1]);
});

test('a pair the sandbox has never heard of is played like any other, whatever its data', () => {
	const pairs = evolutionPairs('witch'), odd = ['newMove', 'newGrowth'];
	const card = (group, needs) => [1, group, 'Новинка', 'Сделай так. И ещё так.', '', 'special', needs, 'witch', 0];
	const clean = () => { for (const id of odd) for (const table of [evolutionCards, common, evolutionBriefs, evolutionTraits]) delete table[id]; };
	pairs.push(odd);
	try {
		for (const [name, brief, trait] of [
			['ordinary', ['dash', 'Что-то будет']], ['no brief, no traits'], ['unknown movement', ['jump', 'Прыгни']], ['empty', [], {}],
			['strange', {}, { needs: 'teeth', proof: 5 }], ['unknown names', ['run', ''], { needs: ['nothing'], proof: ['nobody'] }], ['no proof', ['stop', 'Стой'], { proof: [] }],
		]) for (const grow of [false, true]) {
			clean();
			for (const [i, id] of odd.entries()) {
				evolutionCards[id] = common[id] = card(6 + i, i ? [odd[0]] : null);
				if (brief) evolutionBriefs[id] = brief;
				if (trait) evolutionTraits[id] = trait;
			}
			const { room, run, got, open } = setup(), box = open(odd[0], grow);
			run(4);
			assert.equal(room.sandboxes.get(2), box, name);
			assert.ok(box.enemies.length >= 7, name);
			assert.ok(box.heroes.get(2).arsenal[odd[0]], name);
			if (trait) continue;
			(box.heroes.get(2).arsenalStats ??= {})[odd[+grow]] = 1;
			run(.1);
			assert.equal(got(2, 'sandbox').at(-1).done, odd[+grow], name + ': the counter is named by the card');
		}
	} finally {
		clean();
		pairs.pop();
	}
	assert.equal(evolutionPairs('witch').length, 3);
});

test('a blast on the meadow hurts exactly as in a run with the same cards', { skip: !evolutionCards.cackle }, () => {
	const blast = sandbox => {
		const { hub, room, got, open } = setup();
		const box = sandbox ? open('sabbath', true) : room;
		// Alone in the run as on the meadow: a squad has bonuses of its own.
		if (!sandbox) { hub.handle(1, { t: 'leave' }); hub.handle(2, { t: 'start' }); }
		const h = box.heroes.get(2);
		// The run takes the same two cards through the ordinary choice of the forge.
		if (!sandbox) for (const card of ['sabbath', 'cackle']) {
			h.smithyChoice = { id: 'pick', options: [card] };
			box.handle(2, { t: 'smithy', id: 'pick', i: 0 });
		}
		assert.deepEqual(h.smithy.picks, ['sabbath', 'cackle']);
		h.x = h.y = 0;
		box.spawn = () => {};
		const foe = box.spawnEnemy('ghoul', [h], 1, [-80, 0]), hits = [], hurt = box.hurtEnemy;
		foe.hp = foe.maxHp = 1e5;
		box.hurtEnemy = function (e, dmg, owner, src, ...rest) {
			const before = e.hp, res = hurt.call(this, e, dmg, owner, src, ...rest);
			if (e === foe && src?.arsenalEffect === 'sabbath') hits.push(before - e.hp);
			return res;
		};
		hub.handle(2, { t: 'dash', run: got(2, 'start').at(-1).mobilityRun, request: 1, expiresAt: Date.now() + 1400, x: 1, y: 0 });
		for (let i = 0; i < 100; i++) hub.tick(dt);
		assert.ok(hits.length, 'the blast happened');
		return { items: h.smithy.items, hit: hits[0] };
	};
	const meadow = blast(true), run = blast(false);
	assert.deepEqual(meadow, run);
	assert.ok(Math.abs(run.hit - 72.576) < 1e-6, String(run.hit));
});

test('the sandbox names no evolution in its own code', async () => {
	const { readFileSync } = await import('node:fs');
	for (const file of ['./sandbox.js', '../public/shared/sandbox.js', '../public/js/sandbox.js']) {
		const code = readFileSync(new URL(file, import.meta.url), 'utf8');
		for (const id of Object.keys(evolutionCards)) assert.ok(!new RegExp(`['"]${id}['"]|[{,]\\s*${id}:`).test(code), file + ' ' + id);
	}
	for (const { needs = [] } of Object.values(evolutionTraits)) for (const id of needs) assert.ok(common[id], id);
});
