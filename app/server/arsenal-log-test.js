import { MOVES } from '../public/shared/smithy.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Room } from './game.js';
import { RunStore, logText } from './runlog.js';
import { smithyTick } from './smithy.js';

function start(options) {
	const r = new Room('LOG', () => {}, options);
	r.setMode('lunch');
	r.addPlayer(1, 'Первая', 'spearmaiden');
	r.addPlayer(2, 'Второй', 'ranger');
	assert.ok(r.start());
	return r;
}

test('#672 personal cards and repeat ranks survive results, storage and rebuilding an uncached card', t => {
	const dir = mkdtempSync(join(tmpdir(), 'horde-levels-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const store = new RunStore();
	store.persist(dir);
	const r = start({ smithy: true, forgeItems: true, forgeLevels: true });
	const tokens = [];
	for (const h of r.heroes.values()) {
		const own = h.pid === 1 ? 'teeth' : 'special';
		// Only the third hand taken on time promises both personal cards, whatever the seed. In a queue due evolutions
		// take its place (#693), and a long run may never show the personal cards. The other 55 levels wait in the queue.
		for (let n = 0; n < 3; n++) r.addXp(h, r.xpNeed(h));
		for (let n = 0; n < 57; n++) {
			if (n === 3) for (let k = 0; k < 55; k++) r.addXp(h, r.xpNeed(h));
			const { id, options } = h.smithyChoice;
			if (n === 2) assert.ok(options.includes(own), own + ' is in the third hand');
			tokens.push(id);
			r.handle(h.pid, { t: 'smithy', id, i: Math.max(0, options.indexOf(own)) });
		}
		tokens.push(h.smithyChoice.id);
	}
	r.finish(false);
	const { log, card } = r.overMsg;
	assert.ok(!tokens.some(id => JSON.stringify(r.overMsg).includes(id)));
	for (const [i, h] of [...r.heroes.values()].entries()) {
		const p = log.team[i];
		assert.equal(p.smithyRewards.filter(([, type]) => type === 'level').length, 58);
		assert.equal(p.smithyRewards.filter(([, type]) => type === 'pick').length, 57);
		assert.equal(p.build.smithy.stage, 57);
		assert.equal(p.build.smithy.levels, true);
		assert.deepEqual(p.build.smithy, { ...h.smithy, moves: MOVES });
		assert.deepEqual(card.players[i].smithy, p.build.smithy);
		const line = log.summary.find(s => s.trimStart().startsWith(`${p.name}: кузня · `));
		assert.match(line, i === 0 ? /Двузубец/ : /Ножны/);
		assert.match(line, /×[2-9]|×[1-9]\d/);
		assert.doesNotMatch(line, /57\/8|undefined|пропуск/);
	}
	assert.match(logText(log), /Двузубец/);
	store.add(log, ['1'], card);
	store.add({ ...log, id: 'TEST01' }, ['1']);
	const previous = [];
	for (const options of [{}, { smithy: true }, { smithy: true, forgeItems: true }]) {
		const old = start(options);
		if (old.smithyClock) {
			old.time = 550;
			smithyTick(old);
		}
		old.finish(false);
		store.add(old.overMsg.log, ['1']);
		previous.push(old.overMsg.log.id);
	}
	const restored = new RunStore();
	restored.persist(dir);
	assert.equal(restored.history('1').mine.length, 5);
	for (const key of [log.id, 'TEST01']) {
		const saved = restored.getCard(key);
		for (const [i, p] of card.players.entries()) assert.deepEqual(saved.players[i].smithy, p.smithy);
	}
	assert.equal(restored.getCard(previous[0]).players[0].smithy, undefined);
	assert.equal(restored.getCard(previous[1]).players[0].smithy.items, undefined);
	const old = restored.getCard(previous[2]).players[0].smithy;
	assert.equal(old.levels, undefined);
	assert.equal(old.items.length, 8);
	assert.match(logText(restored.get(previous[2])), /кузня 8\/8/);
});

test('Повторное открытие архива читает названия старой Кузни и три ступени нового пути', t => {
	const dir = mkdtempSync(join(tmpdir(), 'horde-path-log-'));
	t.after(() => rmSync(dir, {recursive:true,force:true}));
	const store = new RunStore();
	store.persist(dir);
	const ids = [];
	for (const paths of [false,true]) {
		const r = new Room('GRZA', () => {}, {smithy:true,forgeItems:true,forgeLevels:true});
		r.addPlayer(1, 'Гроза', 'stormcaller');
		r.handle(1,{t:'weapon-paths',enabled:paths});
		assert(r.start());
		const h = r.heroes.get(1);
		for (const level of paths ? [2,4,7] : [2]) {
			r.time += 2; smithyTick(r);
			while (h.level < level) r.addXp(h,r.xpNeed(h));
			const hand = h.smithyChoice;
			r.handle(1,{t:'smithy',id:hand.id,i:paths ? hand.options.findIndex(id=>id.startsWith('chainStorm:')) : 0});
		}
		r.finish(false);
		const log = r.overMsg.log;
		ids.push(log.id);
		store.add(log,['1']);
	}
	const restored = new RunStore();
	restored.persist(dir);
	assert.match(logText(restored.get(ids[0])),/Шнур/);
	assert.deepEqual(restored.getCard(ids[0]).players[0].smithy.picks,['cord']);
	assert.match(logText(restored.get(ids[1])),/Цепная гроза III/);
	assert.deepEqual(restored.getCard(ids[1]).players[0].smithy.picks,['chainStorm:1','chainStorm:2','chainStorm:3']);
});
