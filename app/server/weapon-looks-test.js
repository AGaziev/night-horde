import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { Room } from './game.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { SHOP_ITEMS } from '../public/shared/shop.js';
const source = fs.readFileSync(new URL('../public/js/game.js', import.meta.url), 'utf8')
	.replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('К18–К19: два автора, полный и дельта-снимок, возврат, большой и неизвестный выстрел', () => {
	const wire = [];
	const r = new Room('LOOK', (pid, msg, json) => { if (json && pid === 51) wire.push(JSON.parse(json)); });
	for (const [pid, hero, weapon, facet] of [[51,'knight','w_knife_feather','copper'],[78,'ranger','w_knife_office','lunar']]) {
		r.addPlayer(pid, 'Игрок', hero, null, null, null, null, null, { weapon, facets: { weapon: facet } });
	}
	r.start();
	const g = new Game({}), decoder = new SnapshotDecoder();
	g.begin(r.startMsg());
	const snap = () => {
		r.snapshot();
		const data = decoder.decode(wire.at(-1));
		for (const ev of data.fx) g.shotEvent(ev);
	};
	for (const h of r.heroes.values()) r.addProjectile(h, 'knife', 0, 300, 10, 1, 1, null);
	snap();
	assert.deepEqual([...g.shots.values()].map(s => [s.owner,s.authorPid,s.look?.facet]), [[null,51,'copper'],[null,78,'lunar']]);
	r.time = .1;
	r.addProjectile(r.heroes.get(78), 'knife', 0, 300, 10, 1, 1, null, .4);
	r.addProjectile(r.heroes.get(51), 'bolt', 0, 300, 10, 1, 1, null, 0, { big: 1 });
	snap();
	const [back, big] = [...g.shots.values()].slice(-2);
	assert.deepEqual([back.owner, back.turn, back.look.facet], [78,.5,'lunar']);
	assert.deepEqual([big.owner, big.turn, big.big, big.look], [null,Infinity,1,null]);
	g.shotEvent(['shot', 999, 1, 0, 0, 10, 0, 1, -1, 0, 42]);
	assert.equal(g.shots.get(999).look, null);
});

test('К18: вид закрепляется только за подходящей атакой, без влияния на физику', () => {
	for (const it of SHOP_ITEMS.filter(i => i.attack)) for (const facet of ['native', ...it.facets]) {
		const r = new Room('LOOK', () => {});
		r.addPlayer(51, 'Игрок', 'knight', null, null, null, null, null, { weapon: it.id, facets: { weapon: facet } });
		r.start();
		const g = new Game({});
		g.begin(r.startMsg());
		assert.equal(g.looks.get(51).sheet, it.sheet);
		assert.equal(g.looks.get(51).facet, facet);
		if (it.attack === 'orbit') continue;
		for (const out of [0,.5]) {
			r.addProjectile(r.heroes.get(51), it.attack, .25, 300, 10, 1, 1, null, out, { big: it.attack === 'bolt' ? 1 : 0 });
			const ev = r.fx.at(-1);
			g.shotEvent(ev);
			const shot = g.shots.get(ev[1]);
			assert.equal(shot.look.sheet, it.sheet);
			assert.equal(shot.owner, out ? 51 : null);
			assert.equal(ev.length, out ? 12 : it.attack === 'bolt' ? 14 : 11);
		}
	}
});

test('К18: одна и та же пара авторов у соседа, опоздавшего и после переподключения', () => {
	const clients = new Map([[1, new Game({})], [2, new Game({})]]);
	const r = new Room('LATE', (pid, msg) => {
		const g = clients.get(pid);
		if (msg.t === 'start') g.begin(msg);
		if (msg.t === 'late-joined' && msg.arena) g.registerLook(msg);
	});
	r.lateJoin = true;
	r.addPlayer(1, 'Алан', 'knight', null, null, null, null, null, { weapon: 'w_knife_feather', facets: { weapon: 'copper' } });
	r.start();
	assert.equal(r.beginLateJoin(2, 'Вера', 'ranger', null, null, null, null, null, { weapon: 'w_knife_office', facets: { weapon: 'lunar' } }), null);
	assert.equal(r.heroes.size, 2);
	const check = () => {
		for (const h of r.heroes.values()) {
			r.addProjectile(h, 'knife', 0, 300, 10, 1, 1, null);
			const ev = r.fx.at(-1);
			for (const g of clients.values()) {
				g.shotEvent(ev);
				assert.equal(g.shots.get(ev[1]).look.facet, h.pid === 1 ? 'copper' : 'lunar');
			}
		}
	};
	check();
	for (const pid of clients.keys()) {
		clients.set(pid, new Game({}));
		r.resync(pid);
	}
	check();
});
