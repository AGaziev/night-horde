import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Room } from './game.js';

test('CEO55-2 requests are bound to current run, monotonic identity and a short wall-clock deadline', () => {
 const sent = [], r = new Room('REQUEST', (pid,m) => sent.push(m)); r.addPlayer(1, 'P', 'witch'); r.start();
 const h = r.heroes.get(1), run = r.runLog.id;
 const request = { t: 'dash', x: 1, y: 0, run, request: 1, expiresAt: Date.now()+1500 };
 r.handle(1, { ...request, expiresAt: Date.now()-1 }); assert.equal(h.dash, undefined);
 r.handle(1, { ...request, run: 'old-run' }); assert.equal(h.dash, undefined);
 r.handle(1, { ...request, expiresAt: Date.now()+99999 }); assert.equal(h.dash, undefined);
 r.handle(1, request); assert.ok(h.dash); assert.equal(sent.at(-1).run, run); assert.equal(sent.at(-1).request, 1);
 h.dash = null; h.dashReadyAt = 0; r.handle(1, request); assert.equal(h.dash, null, 'duplicate cannot replay after cooldown');
 r.start(); const next = r.heroes.get(1); assert.notEqual(r.runLog.id, run);
 r.handle(1, { ...request, expiresAt: Date.now()+1500 }); assert.equal(next.dash, undefined, 'same sid cannot carry an old POST into a new run');
});
test('CEO55-6 reconnect returns last authoritative facing and the next request sequence', () => {
 const r = new Room('FACE', () => {}); r.addPlayer(1, 'P', 'witch'); r.start(); const h = r.heroes.get(1);
 Object.assign(h, {fx: -1, fy: 0, dashRequest: 7});
 const msg = r.startMsg(); assert.equal(msg.players[0].fx, -1); assert.equal(msg.players[0].fy, 0); assert.equal(msg.players[0].dashRequest, 7);
 assert.equal(msg.mobilityRun, r.runLog.id); assert.ok(msg.serverNow <= Date.now());
});

test('#411 resync keeps refused dash IDs distinct from new attempts, per hero and run', () => {
 const sent = [], r = new Room('RESUME', (pid, m) => sent.push(m));
 r.addPlayer(1, 'P', 'witch'); r.addPlayer(2, 'Q', 'ranger'); r.start();
 const log = () => r.runLog.build(r, false).team.find(p => p.pid === 1).dashRefused;
 const late = request => ({ t: 'dash', run: r.runLog.id, request, expiresAt: Date.now() - 1 });
 const first = late(1);
 r.handle(1, first);
 r.handle(1, { ...first });
 assert.deepEqual(log(), { late: 1 });
 r.resync(1);
 const players = sent.findLast(m => m.t === 'start').players;
 assert.equal(players.find(p => p.pid === 2).dashRequest, 0);
 const next = late(players.find(p => p.pid === 1).dashRequest + 1);
 r.handle(1, next);
 r.handle(1, first);
 r.handle(1, { ...next });
 assert.deepEqual(log(), { late: 2 });
 assert.equal(r.heroes.get(1).moveEpoch ?? 0, 0);
 r.start();
 r.handle(1, next);
 assert.equal(log(), undefined);
 assert.equal(r.startMsg().players[0].dashRequest, 0);
 r.handle(1, late(1));
 assert.deepEqual(log(), { late: 1 });
});

test('#411 refused requests do not advance the acceptance gate or rewind the resume sequence', () => {
 const r = new Room('RETRY', () => {});
 r.addPlayer(1, 'P', 'witch'); r.start();
 const send = request => r.handle(1, { t: 'dash', run: r.runLog.id, request, expiresAt: Date.now() + 1500 });
 const h = r.heroes.get(1);
 send(1);
 h.dash = null;
 send(2); send(3);
 r.time = h.dashReadyAt;
 send(2);
 assert.equal(h.moveEpoch, 2, 'a refusal did not consume the valid retry');
 assert.equal(r.startMsg().players[0].dashRequest, 3);
 send(4); send(3); send(4);
 assert.deepEqual(r.runLog.build(r, false).team[0].dashRefused, { cooldown: 2, dashing: 1 });
});
