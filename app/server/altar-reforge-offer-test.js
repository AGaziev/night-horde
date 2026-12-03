import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';

// #79: a legendary reforge of an artifact while the Altar swap is open refreshes the listed levels and the epoch.
function fixed(value, action) { const old = Math.random; Math.random = () => value; try { return action(); } finally { Math.random = old; } }

const MAXED = ['crit', 'mail', 'area', 'regen', 'magnet'];

// Co-op room: hero 1 has six artifacts, only «Сила» III can be reforged, no weapons; the last outpost guard is alive.
function encounter(weapons = new Map(), might = 3) {
	const sent = [], r = new Room('ALTAR-REFORGE', (pid, msg) => sent.push({ pid, msg: structuredClone(msg) }));
	r.addPlayer(1, 'One', 'knight'); r.addPlayer(2, 'Two', 'witch'); r.start();
	const hs = [...r.heroes.values()], h = hs[0]; r.time = 600; fixed(0, () => r.updateOutposts(hs));
	let last;
	for (const post of r.outposts.posts) {
		h.x = post.x; h.y = post.y;
		while (post.spawned < post.total || r.enemies.some(e => e.outpost === post && !e.dead && e !== last)) {
			r.updateOutposts(hs);
			const guards = r.enemies.filter(e => e.outpost === post && !e.dead && e !== last);
			for (const e of guards) {
				if (post === r.outposts.posts.at(-1) && post.spawned === post.total && e === guards.at(-1)) last = e;
				else r.killEnemy(e, h);
			}
			r.compactEnemies();
		}
	}
	assert.equal(r.outposts.status, 'active'); assert.ok(last && !last.dead);
	h.weapons = weapons; h.passives = new Map([['might', might], ...MAXED.map(id => [id, 5])]); h.pval = {};
	h.forgeUsed = true; h.offer = null; h.queue = 0;
	r.recalcMods(h); r.updateCombos(h);
	r.offerAltarSwap(h); h.queue = 1;
	assert.ok(h.offer.length > 0 && h.offer.every(c => c.kind === 'swap'));
	const lvl = () => sent.findLast(x => x.pid === h.pid && x.msg.t === 'lvl').msg;
	return { r, h, last, sent, lvl };
}
const level = (card, id) => card.replace.find(r => r.id === id)?.level;
function state(h) {
	return { passives: [...h.passives], pval: { ...h.pval }, queue: h.queue, epoch: h.offerEpoch, offer: structuredClone(h.offer),
		swapUsed: h.swapUsed, swapPending: h.swapPending };
}

function checkRefreshed({ h, lvl }, first) {
	const fresh = lvl();
	assert.deepEqual(fresh.choices.map(c => c.id), first.choices.map(c => c.id), 'the offered artifacts stay the same');
	for (const c of fresh.choices) assert.equal(level(c, 'might'), 4, `«Сила» IV in the list of ${c.id}`);
	for (const c of fresh.choices) for (const id of MAXED) assert.equal(level(c, id), 5);
	assert.notEqual(fresh.offerEpoch, first.offerEpoch, 'the changed list replaces the offer identity');
	assert.equal(fresh.pending, 1, 'the queue is kept');
	assert.equal(h.offerEpochRequired, true);
	return fresh;
}

test('#79: a real outpost reward under an open Altar swap refreshes «Сила» III→IV and the epoch', () => {
	const ctx = encounter(), { r, h, last, sent, lvl } = ctx;
	const first = lvl();
	for (const c of first.choices) assert.equal(level(c, 'might'), 3);

	fixed(0, () => r.killEnemy(last, h));
	assert.equal(h.lastReforge.source, 'outposts');
	assert.deepEqual([h.lastReforge.result.id, h.lastReforge.result.kind, h.lastReforge.result.from, h.lastReforge.result.to],
		['might', 'passive', 3, 4]);
	const fresh = checkRefreshed(ctx, first);

	// The pick sent for the old list is rejected and the current list is sent again.
	const before = state(h), count = sent.length;
	r.handle(h.pid, { t: 'pick', i: 0, drop: 'might', offerEpoch: first.offerEpoch });
	assert.deepEqual(state(h), before, 'a stale pick changes nothing');
	const replies = sent.slice(count).filter(x => x.pid === h.pid).map(x => x.msg);
	assert.ok(replies.some(m => m.t === 'ps' && m.levels.might === 4));
	const reopened = replies.findLast(m => m.t === 'lvl');
	assert.equal(reopened.offerEpoch, fresh.offerEpoch); assert.equal(level(reopened.choices[0], 'might'), 4);

	// Resync sends the same refreshed offer without a new epoch.
	r.resync(h.pid);
	const again = lvl();
	assert.equal(again.offerEpoch, fresh.offerEpoch); assert.equal(level(again.choices[0], 'might'), 4);
	assert.equal(h.offerEpoch, fresh.offerEpoch);

	// The current pick removes the explicitly chosen «Сила» IV and keeps the other artifacts.
	const chosen = h.offer[0].id;
	r.handle(h.pid, { t: 'pick', i: 0, drop: 'might', offerEpoch: h.offerEpoch });
	assert.ok(!h.passives.has('might')); assert.ok(!Object.hasOwn(h.pval, 'might'));
	assert.equal(h.passives.get(chosen), 1);
	for (const id of MAXED) assert.equal(h.passives.get(id), 5);
	assert.equal(h.swapUsed, true); assert.equal(h.swapPending, false); assert.equal(h.queue, 0);
	assert.ok(h.offer?.length && h.offer.every(c => c.kind !== 'swap'), 'the queued draw opens as a regular offer');
});

test('#79: the shared reforge primitive refreshes the swap for any source (caravan)', () => {
	const ctx = encounter(), { r, h, lvl } = ctx;
	const first = lvl(), offer = h.offer;
	const result = fixed(0, () => r.legendaryReforge(h, 'caravans'));
	assert.equal(result.id, 'might'); assert.equal(result.to, 4);
	checkRefreshed(ctx, first);
	assert.notEqual(h.offer, offer, 'a new array, the old cards are not mutated');
	for (const c of offer) assert.equal(level(c, 'might'), 3);
});

test('#79: a weapon reforge keeps the swap list and its epoch', () => {
	const ctx = encounter(new Map([['whip', { lvl: 3, t: 0 }]]), 5), { r, h, lvl } = ctx;
	const first = lvl(), before = structuredClone(h.offer);
	const result = fixed(0, () => r.legendaryReforge(h, 'outposts'));
	assert.equal(result.kind, 'weapon'); assert.equal(result.id, 'whip');
	assert.equal(h.offerEpoch, first.offerEpoch, 'nothing in the swap changed');
	assert.deepEqual(h.offer, before);
});
