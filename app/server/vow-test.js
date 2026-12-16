import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHOP_ITEMS } from '../public/shared/shop.js';
import { openBundle, rollBundle, receive, oddsFor, changeVow } from '../public/shared/bundles.js';
import { ProgressStore, progressMsg, playerKey } from './storage.js';

const own = SHOP_ITEMS.map(i => i.id);
const owl = { id: 's_owl', facet: 'dawn' };
const knife = { id: 'w_knife_feather', facet: 'blued' };
const day = '2026-12-16';
const wallet = () => ({ own, fac: { s_owl: 2 }, pick: { s_owl: 'copper' }, wear: { sign: 's_raven' },
	cases: 4, pity: { f: 5, s: 24 }, og: 216, jr: [] });

test('К1–К3. Цель не надевает вещь, не меняет списки и не перебивает Звезду', () => {
	const w = wallet();
	assert.ok(changeVow(w, knife, 0).ok);
	const before = structuredClone(w);
	for (const bad of [undefined, {}, { ...owl, id: '__proto__' }, ...['native','dawn2','blued','copper'].map(facet => ({ ...owl, facet }))]) {
		assert.equal(changeVow(w, bad, 1).code, 'vow');
		assert.deepEqual(w, before);
	}
	assert.deepEqual(oddsFor(w), oddsFor(wallet()));
	assert.deepEqual(rollBundle(w, () => 0), rollBundle(wallet(), () => 0));
	assert.equal(openBundle(w, day, () => 0).content.r, 'star');
	assert.deepEqual(w.vow, knife);
	assert.deepEqual(w.pity, { f: 0, s: 0 });
	const hit = openBundle(w, day, () => .9).content;
	assert.deepEqual(hit, { ...knife, r: 'flame', fulfilled: true });
	assert.equal(w.vow, null);
	assert.equal(w.jr.length, 2);
	assert.equal(w.cases, 2);
	assert.deepEqual(w.pick, before.pick);
	assert.deepEqual(w.wear, before.wear);
});

test('К1. Рассветная ждёт обеих коллекций, последняя база занимает свой свёрток', () => {
	for (const r of ['star','candle']) {
		const w = wallet();
		const last = SHOP_ITEMS.find(i => i.rarity === r && i.id !== owl.id);
		w.own = own.filter(id => id !== last.id);
		assert.equal(changeVow(w, { id: last.id, facet: 'dawn' }, 0).code, 'vow');
		assert.ok(changeVow(w, owl, 0).ok);
		assert.ok(!oddsFor(w).lists.star.some(x => x.id === owl.id));
		w.pity = { f: 0, s: 0 };
		assert.deepEqual(openBundle(w, day, () => r === 'star' ? .999 : .6).content, { id: last.id, r });
		assert.deepEqual(openBundle(w, day, () => .999).content, { ...owl, r: 'star', fulfilled: true });
	}
});

test('К5. Обычная выдача снимает позднюю цель без отметки исполнения', () => {
	const w = wallet();
	const content = rollBundle(w, () => 0);
	assert.ok(changeVow(w, { id: content.id, facet: content.facet }, 0).ok);
	assert.ok(receive(w, content, day));
	assert.equal(w.vow, null);
	assert.ok(!w.jr[0].fulfilled);
	assert.ok(!receive(w, content, day));
	assert.equal(w.jr.length, 1);
});

test('К5–К6. Два устройства, сбой записи, смена после броска и восстановление pendingBundle', async () => {
	const db = new Map([[playerKey('42'), JSON.stringify({ schema: 4, ...wallet() })]]);
	let fail = true;
	const backend = { get: async k => db.get(k) ?? null, put: async (k,v) => {
		if (fail) throw Error('offline');
		db.set(k,v);
	} };
	const start = () => new ProgressStore({ backend, log: {} });
	const store = start();
	const set = (uid, vow, rev) => store.shop(uid, { t: 'vow', vow, rev });
	assert.equal(set('42', owl, 0).code, 'wait');
	const rec = await store.retain('42');
	await store.retain('43');
	assert.equal(rec.vow, null);
	assert.equal(set('43', owl, 0).code, 'vow');
	assert.ok(set('42', owl, 0).ok);
	assert.equal(set('42', knife, 0).code, 'stale');
	assert.ok(store.shop('42', { t: 'wear', slot: 'sign', id: 's_owl' }).ok);
	await store.flush();
	assert.equal(progressMsg(store, rec).vowSave, 'retry');
	assert.equal(JSON.parse(db.get(playerKey('42'))).vow, undefined);
	fail = false;
	await store.flush();
	const loaded = start();
	assert.deepEqual((await loaded.retain('42')).vow, owl);
	const content = rollBundle(loaded.bundleState('42'), () => 0);
	assert.ok(content.fulfilled);
	assert.ok(loaded.bundleOpened('42', content, day, 'fixed'));
	assert.ok(loaded.shop('42', { t: 'vow', vow: knife, rev: 1 }).ok);
	assert.equal(loaded.bundleReceive('42', content, day, null, 'wrong'), false);
	await loaded.flush();
	const final = start();
	const w = await final.retain('42');
	assert.deepEqual(w.vow, knife);
	assert.equal(w.jr.length, 1);
	assert.ok(w.jr[0].fulfilled);
	assert.equal(w.fac.s_owl, 18);
	assert.equal(w.cases, 3);
	assert.equal(final.bundleReceive('42', content, day, null, 'fixed'), false);
	assert.ok(final.shop('42', { t: 'vow', vow: null, rev: 2 }).ok);
	assert.equal(w.vow, null);
	assert.deepEqual(w.pity, { f: 0, s: 0 });
});

test('К5, К7. Свежий снимок, таймаут второго гостя, наблюдатель без награды, досрочное завершение', async () => {
	const { Circle } = await import('./circle.js');
	let check, now = 0;
	const received = [], opened = [];
	const room = {
		members: new Map([1,2,3].map(pid => [pid, { pid, name: String(pid) }])),
		broadcast() {}, send(_, msg) { check = msg.id; },
	};
	const circle = new Circle(room, {
		verifyGuest: true, cases: (_,g) => g.cases, state: (_,g) => g,
		opened(m,c,d,id) { opened.push([m.pid,c,id]); },
		receive(m,c,d,by,id) { received.push([m.pid,c,id]); },
	}, { now: () => now, timers: { set() {}, clear() {} } });
	const put = pid => circle.put(pid, room.members.get(pid), { w: { ...wallet(), vow: knife } });
	put(1);
	circle.take(1);
	assert.equal(circle.laid.size, 0);
	put(1);
	put(2);
	assert.ok(!JSON.stringify(circle.msg()).includes('vow'));
	circle.openCircle(3);
	circle.checked(1, { id: 'wrong', w: wallet() });
	circle.checked(1, { id: check, w: { ...wallet(), vow: owl } });
	assert.equal(opened.length, 0);
	now = 5000;
	circle.completeCheck(check);
	assert.deepEqual(opened, [[1, { ...owl, r: 'star', fulfilled: true }, circle.open.id]]);
	circle.reset();
	circle.finish();
	assert.deepEqual(received, opened);
});
