import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Room } from './game.js';
import { TICK_HZ } from '../public/shared/content.js';

// #147: the duo card shows what its parts deal right now; 20 s after a fusion the player gets the duo's measured dps.
const dt = 1 / TICK_HZ;
function room(players = 1) {
	const sent = [];
	const r = new Room('DUOREP', (pid, msg) => sent.push([pid, msg]));
	for (let i = 1; i <= players; i++) r.addPlayer(i, 'P' + i, 'knight');
	r.start();
	for (const o of r.heroes.values()) { o.hp = o.maxHp = 1e9; o.weapons = new Map(); }
	r.spawn = () => {};
	r.nextEliteT = r.nextInvasionT = Infinity;
	r.peaks = [];
	r.bossAt = [];
	const h = r.heroes.get(1);
	h.hp = h.maxHp = 1e9;
	h.verb.off = true;
	const e = r.spawnEnemy('brute', [h], 1);
	Object.assign(e, { x: 80, y: 0, hp: 1e9, maxHp: 1e9, speed: 0, dmg: 0, shotT: 1e9 });
	const run = (secs) => {
		for (let i = 0; i < secs * TICK_HZ; i++) {
			h.x = h.y = 0;
			h.movedT = r.time;
			r.tick(dt);
			e.dead = false; e.hp = 1e9; e.x = 80; e.y = 0;
			r.fx.length = 0;
		}
	};
	return { r, h, sent, run };
}

{
	const { r, h, sent, run } = room();
	h.weapons = new Map([['whip', { lvl: 3, t: 0 }], ['lightning', { lvl: 4, t: 0 }]]);
	assert.equal(r.duoCard(h, { id: 'thunderslash', a: 'whip', b: 'lightning' }).now, undefined, 'no number before the window has data');
	run(10);
	const card = r.duoCard(h, { id: 'thunderslash', a: 'whip', b: 'lightning' });
	assert.equal(card.level, 1);
	assert.ok(card.now > 0, `parts dps on the card: ${card.now}`);
	const expect = ((h.dmgBy.whip ?? 0) + (h.dmgBy.lightning ?? 0) - h.dmgWin[0].by.whip - h.dmgWin[0].by.lightning) / (r.time - h.dmgWin[0].t);
	assert.equal(card.now, Math.round(expect), 'the card number is the window dps of exactly the two parts');
	assert.deepEqual(r.currentDuoCard(h, { id: 'thunderslash', parts: ['whip', 'lightning'], level: 1 }).now, card.now, 'a rebuilt card keeps the number');

	assert.ok(r.fuseDuo(h, { id: 'thunderslash', parts: ['whip', 'lightning'], level: 1 }));
	assert.equal(h.duoRep.before, card.now);
	run(19);
	assert.equal(sent.filter(([, m]) => m.t === 'duorep').length, 0, 'no report before 20 s');
	run(1.5);
	const reps = sent.filter(([, m]) => m.t === 'duorep');
	assert.equal(reps.length, 1, 'exactly one report');
	const [pid, rep] = reps[0];
	assert.equal(pid, h.pid);
	assert.equal(rep.id, 'thunderslash');
	assert.equal(rep.before, card.now);
	assert.ok(rep.after > rep.before, `3+4 → I with full lineage beats its parts on one target: ${rep.before} → ${rep.after}`);
	assert.equal(h.duoRep, null);
	run(25);
	assert.equal(sent.filter(([, m]) => m.t === 'duorep').length, 1, 'never repeated');
}

{
	// A down in the window cancels the report: the number would be a lie (co-op, so the run goes on).
	const { r, h, sent, run } = room(2);
	h.weapons = new Map([['whip', { lvl: 3, t: 0 }], ['lightning', { lvl: 3, t: 0 }]]);
	run(8);
	assert.ok(r.fuseDuo(h, { id: 'thunderslash', parts: ['whip', 'lightning'], level: 1 }));
	run(5);
	h.st = 1;
	run(3);
	assert.ok(r.time > h.duoRep.seen + 1, 'the room kept running while the hero was down');
	h.st = 0;
	run(20);
	assert.equal(sent.filter(([, m]) => m.t === 'duorep').length, 0);
	assert.equal(h.duoRep, null);
}

{
	// Too early to measure the parts: the report still comes, without «before».
	const { r, h, sent, run } = room();
	h.weapons = new Map([['whip', { lvl: 3, t: 0 }], ['lightning', { lvl: 3, t: 0 }]]);
	run(1);
	assert.ok(r.fuseDuo(h, { id: 'thunderslash', parts: ['whip', 'lightning'], level: 1 }));
	run(21);
	const rep = sent.find(([, m]) => m.t === 'duorep')?.[1];
	assert.ok(rep && rep.after > 0 && !('before' in rep));
}

{
	// The run log keeps the measured gain for later live analysis.
	const { r, h, run } = room();
	const logged = [];
	assert.ok(r.runLog, 'a started room keeps a run log');
	const real = r.runLog.duoGain.bind(r.runLog);
	r.runLog.duoGain = (room, hero, id, before, after) => { logged.push([id, before, after]); real(room, hero, id, before, after); };
	h.weapons = new Map([['whip', { lvl: 3, t: 0 }], ['lightning', { lvl: 3, t: 0 }]]);
	run(8);
	assert.ok(r.fuseDuo(h, { id: 'thunderslash', parts: ['whip', 'lightning'], level: 1 }));
	run(21);
	assert.equal(logged.length, 1);
	assert.equal(logged[0][0], 'thunderslash');
	assert.deepEqual(r.runLog.p.get(h.pid).duoGain.map((x) => x.slice(1)), logged);
}

// Сверяем карточку и оба отчёта со счётчиками боя в момент отправки баннера.
for (const [id, a, b, catalyst] of [
	['thunderslash', 'whip', 'lightning', false],
	['spectral', 'prism', 'tuning', true],
]) {
	const { r, h, run } = room();
	h.weapons.set(a, { lvl: 3, t: 0 });
	if (catalyst) assert.ok(r.takeRelic(h, b));
	else h.weapons.set(b, { lvl: 3, t: 0 });
	h.weapons.set('knives', { lvl: 3, t: 0 });
	run(10);
	r.updateCombos(h);
	const card = r.duoCard(h, h.combos.find(c => c.id === id && c.ready));
	const oldest = h.dmgWin[0];
	const delta = (source, by) => (h.dmgBy[source] ?? 0) - (by[source] ?? 0);
	assert.ok(delta(a, oldest.by) > 0 && delta(b, oldest.by) > 0);
	const before = Math.round((delta(a, oldest.by) + delta(b, oldest.by)) / (r.time - oldest.t));
	assert.equal(card.now, before);
	const at = r.time, by = { ...h.dmgBy };
	h.offer = [card];
	r.handle(h.pid, { t: 'pick', i: 0 });
	assert.ok(h.weapons.has(id));
	let after;
	const send = r.send;
	r.send = (pid, msg) => {
		if (msg.t === 'duorep') {
			const duoDamage = delta(id, by);
			const itemDamage = catalyst ? delta(b, by) : 0;
			assert.ok(duoDamage > 0 && delta('knives', by) > 0);
			if (catalyst) assert.ok(h.relics.has(b) && itemDamage > 0);
			after = Math.round((duoDamage + itemDamage) / (r.time - at));
			assert.equal(msg.before, before);
			assert.equal(msg.after, after, id);
		}
		send(pid, msg);
	};
	run(21);
	assert.ok(after > 0);
	assert.deepEqual(r.runLog.p.get(h.pid).duoGain.map(entry => entry.slice(1)), [[id, before, after]]);
}

// Текст отчёта из клиентского модуля с теми же справочниками, что и в игре.
{
	const hooks = registerHooks({
		resolve(id, context, next) {
			return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
		},
	});
	const mod = await import('../public/js/ui.js');
	hooks.deregister();
	assert.equal(mod.duoReportText('Громовой разрез', 410, 640), 'Громовой разрез: 640 урона/с — было 410 (+56%)');
	assert.equal(mod.duoReportText('Громовой разрез', 400, 300), 'Громовой разрез: 300 урона/с — было 400 (−25%)');
	assert.equal(mod.duoReportText('Громовой разрез', undefined, 640), 'Громовой разрез: 640 урона/с');
	assert.equal(mod.fmtDps(12345), '12 тыс.');
}

console.log('duo fusion report: card shows parts dps now, one honest report 20 s after a fusion, cancelled by a down');
