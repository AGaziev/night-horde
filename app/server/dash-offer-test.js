// #398: in a group the run goes on while a hero chooses an upgrade, so the dash works with the offer open; in solo the
// offer pauses the run and the dash is refused. Every refused new request is logged with its reason, a replay is not.
// The layout (the panel keeps clear of «Рывок» on phones) is checked by pm/levelup-dash-browser.mjs and
// levelup-fit-css-test.js.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';
import { dashRefusal } from './mobility.js';

function room(n) {
	const sent = [], r = new Room('DASHOFFER', (pid, m) => sent.push([pid, m]));
	for (let i = 1; i <= n; i++) r.addPlayer(i, 'P' + i, 'spearmaiden');
	r.start();
	r.enemies.length = 0;
	r.spawn = () => {};
	return { r, sent, h: r.heroes.get(1) };
}
let seq = 0;
const ask = (r, pid, extra = {}) => r.handle(pid, { t: 'dash', x: 1, y: 0, run: r.runLog.id, request: ++seq, expiresAt: Date.now() + 1500, ...extra });
const reply = (sent) => sent.filter(([, m]) => m.t === 'dash').at(-1)[1];

test('group: the dash goes with the level-up offer open, and the offer stays', () => {
	const { r, sent, h } = room(2);
	h.offer = r.makeChoices(h);
	const offer = h.offer;
	r.updateFrozen();
	assert.equal(r.frozen, false, 'a group does not pause for an offer');
	assert.equal(dashRefusal(r, h), null);
	ask(r, 1);
	assert.ok(h.dash, 'dashed');
	assert.equal(reply(sent).ok, true);
	assert.equal(h.offer, offer, 'the offer is still open and the same');
	assert.equal(r.runLog.build(r, false).team.find((p) => p.pid === 1).dashRefused, undefined, 'nothing refused');
});

test('solo: the offer pauses the run, the dash is refused as «offer» and logged once per request', () => {
	const { r, sent, h } = room(1);
	h.offer = r.makeChoices(h);
	r.updateFrozen();
	assert.equal(r.frozen, true);
	ask(r, 1);
	assert.equal(h.dash, undefined);
	assert.equal(reply(sent).ok, false);
	r.handle(1, { t: 'dash', x: 1, y: 0, run: r.runLog.id, request: seq, expiresAt: Date.now() + 1500 }); // a replay
	ask(r, 1);
	assert.deepEqual(r.runLog.build(r, false).team[0].dashRefused, { offer: 2 });
});

test('refusals carry their reason: cooldown, trap, down, late', () => {
	const { r, h } = room(2);
	ask(r, 1);
	assert.ok(h.dash);
	h.dash = null;
	ask(r, 1); // the cooldown has not run out
	h.dashReadyAt = 0;
	h.trap = { left: 1 };
	ask(r, 1);
	h.trap = null;
	h.st = 1;
	ask(r, 1);
	h.st = 0;
	ask(r, 1, { expiresAt: Date.now() - 1 });
	ask(r, 1, { run: 'old-run' }); // not this run: not a request of this hero at all
	assert.deepEqual(r.runLog.build(r, false).team.find((p) => p.pid === 1).dashRefused, { cooldown: 1, trap: 1, down: 1, late: 1 });
});
