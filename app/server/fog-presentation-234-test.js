// #234. Count the drops at death, even when nobody collected the gems.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Room } from './game.js';
import { RunStore, runStore } from './runlog.js';
import { EVENTS, EVENT_INDEX } from '../public/shared/content.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { renderResults } = await import('../public/js/results.js');
hooks.deregister();
const fog = EVENTS[EVENT_INDEX.fog];
const done = [fog.name, 200, fog.done[0], null];

class Element {
	children = [];
	style = { setProperty() {} };
	dataset = {};
	classList = { toggle() {}, add() {} };
	set textContent(value) { this.children = [String(value)]; }
	get textContent() { return this.children.map(n => n.textContent ?? n).join(''); }
	appendChild(n) { this.children.push(n); return n; }
	append(...nodes) { this.children.push(...nodes); }
	replaceChildren(...nodes) { this.children = nodes; }
	setAttribute() {}
	addEventListener() {}
}

function results(t) {
	const document = globalThis.document, observer = globalThis.ResizeObserver;
	globalThis.document = { createElement: () => new Element(), createTextNode: String };
	globalThis.ResizeObserver = class { observe() {} disconnect() {} };
	t.after(() => { globalThis.document = document; globalThis.ResizeObserver = observer; });
	return card => {
		const root = new Element();
		const players = card.players?.map(p => ({ ...p, dpm: [] })) ?? [{ pid: 1, weapons: [] }];
		renderResults(root, { id: 'test', ...card, players }, 1);
		return root.textContent;
	};
}

function roomAtEventTime() {
	const r = new Room('FOG', () => {});
	r.addPlayer(1, 'One', 'knight');
	r.start();
	r.enemies.length = 0;
	r.time = 200;
	const h = r.heroes.get(1);
	h.verb.off = true;
	return { r, h };
}

function scene() {
	const { r, h } = roomAtEventTime();
	r.events.force = 'fog';
	r.events.next = 0;
	r.events.tick([h]);
	const { x, y } = r.events.active;
	function kill(enemy, hero, marked = false, gold = false) {
		Object.assign(h, { x: x + hero, y });
		const e = Object.assign(r.spawnEnemy('ghoul', [h], 1), { x: x + enemy, y, xp: 2, beaconT: marked ? 201 : 0 });
		const random = Math.random;
		try {
			Math.random = () => gold ? 0 : 0.9;
			r.hurtEnemy(e, e.hp + 1, h, { weapon: 'test', tags: [] });
		} finally { Math.random = random; }
	}
	return { r, h, kill };
}

test('only the enemy centre at death matters, the boundary is outside', () => {
	const { r, kill } = scene();
	for (const [enemy, hero, delta] of [[299, 500, 4], [300, 0, 0], [301, 0, 0], [299, 0, 4]]) {
		const before = r.runLog.fogXp;
		kill(enemy, hero);
		assert.equal(r.runLog.fogXp - before, delta);
	}
	kill(299, 500, true, true);
	assert.equal(r.gems.at(-1).xp, 30);
	assert.equal(r.runLog.fogXp, 38);
});

for (const pickup of [false, true]) test('two ordinary drops, collected=' + pickup, t => {
	const text = results(t);
	const { r, h, kill } = scene();
	kill(299, 500);
	kill(299, 500);
	if (pickup) for (const g of r.gems.splice(0)) r.collectGem(h, g.xp);
	r.finish(true);
	const card = r.overMsg.card;
	assert.equal(card.fogXp, 8);
	assert.equal(card.xp[2], pickup ? 0 : 8);
	assert.match(text(card), /В круге выпало 8 опыта · ×2 уже учтено/);
});

test('one total per run, neutral history for an unknown total', t => {
	const text = results(t);
	const events = [done, done];
	const amount = /В круге выпало|Опыт из тумана/;
	for (const v of ['v50', 'v50.1', 'v64', 'v91.1', 'v91.10']) {
		assert.match(text({ v, events, fogXp: 0 }), /В круге выпало 0 опыта · ×2 уже учтено/);
	}
	for (const v of ['v49', 'v49.999', undefined, 64, '64', 'v64x', null, 'v050.1', 'v50.0', 'v50.01', 'v50.1.1']) {
		const output = text({ v, events, fogXp: 0 });
		assert.ok(output.includes(fog.done[0]));
		assert.doesNotMatch(output, amount);
	}
	for (const fogXp of [undefined, null, '8', -1, NaN, Infinity]) {
		assert.doesNotMatch(text({ v: 'v64', fogXp, events }), amount);
		assert.doesNotMatch(text({ v: 'v64', fogXp }), /Боссы и события/);
	}
	assert.doesNotMatch(text({ v: 'v64', fogXp: 0 }), /Боссы и события/);
	assert.equal(text({ events, fogXp: 8 }).split('В круге выпало 8 опыта · ×2 уже учтено').length, 2);
	const { r } = scene();
	r.finish(true);
	const log = { ...r.lastLog, v: 'v49', events: [{ id: 'fog', at: 200, res: 0 }] };
	delete log.fogXp;
	const rebuilt = RunStore.prototype.getCard.call({ getRecord: () => ({ log }) }, log.id);
	assert.equal(rebuilt.fogXp, 0);
	assert.ok(text(rebuilt).includes(fog.done[0]));
	assert.doesNotMatch(text(rebuilt), amount);
	const minorLog = { ...log, v: 'v91.1', fogXp: 0 };
	const minor = RunStore.prototype.getCard.call({ getRecord: () => ({ log: minorLog }) }, log.id);
	assert.equal(minor.v, 'v91.1');
	assert.match(text(minor), /В круге выпало 0 опыта · ×2 уже учтено/);
});

for (const state of ['прерван', 'рассеялся', 'без тумана']) {
	test('#306: итоги и история при поражении — ' + state, t => {
		const text = results(t);
		const dir = mkdtempSync(join(tmpdir(), 'fog-history-'));
		const previousDir = runStore.dir;
		runStore.dir = dir;
		t.after(() => { runStore.dir = previousDir; rmSync(dir, { recursive: true, force: true }); });

		const { r, h } = roomAtEventTime();
		if (state !== 'без тумана') {
			r.events.begin(EVENT_INDEX.fog, [h]);
			if (state === 'рассеялся') {
				r.time = r.events.active.end;
				r.events.tick([h]);
			}
		}
		r.time++;
		r.downHero(h, 'ghoul');
		assert.ok(r.checkAllDown());
		const { card, runId } = r.overMsg;
		const history = new RunStore();
		history.persist(dir);
		const log = history.get(runId);
		const saved = history.getCard(runId);
		history.add(log); // Восстановление только по журналу, без сохранённой карточки.
		for (const c of [card, saved, history.getCard(runId)]) {
			assert.equal(c.fogXp, 0);
			const shown = text(c);
			if (state === 'без тумана') {
				assert.doesNotMatch(shown, /Красный туман|В круге выпало/);
			} else {
				assert.match(shown, /В круге выпало 0 опыта · ×2 уже учтено/);
				const outcome = state === 'прерван' ? 'Забег закончился во время тумана' : fog.done[0];
				assert.deepEqual(c.events, [[fog.name, 200, outcome, null]]);
				assert.ok(shown.includes(outcome));
			}
		}
		if (state === 'прерван') {
			assert.equal(log.events[0].res, null);
			assert.equal(log.events[0].end, null);
		}
	});
}
