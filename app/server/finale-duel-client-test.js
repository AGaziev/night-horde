import assert from 'node:assert/strict';
import fs from 'node:fs';

// #42 the finale duel on the client: the Lord's needle spokes are a telegraph like lanes and warn circles (they count
// the windup down, wait over a pause, go with clearTelegraphs), the snapshot's duel phase and window reach finale(),
// a phase roar shakes the screen and reaches the UI, and an older server's six-field `fin` still reads.
const file = new URL('../public/js/game.js', import.meta.url);
const source = fs.readFileSync(file, 'utf8').replaceAll("'/shared/", "'" + new URL('../public/shared/', import.meta.url).href);
const { Game } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const events = [];
const g = new Game({ send() {} }); g.me = 1;
g.onEvent = (...a) => events.push(a);
g.begin({ players: [{ pid: 1, hero: 'knight', name: 'One', x: 0, y: 0 }] });

// Spokes: [x, y, a0, n, len, delay].
g.effect(['lspk', 100, 50, 0.25, 16, 572, 1.2]);
assert.equal(g.spokes.length, 1, 'spokes are kept');
assert.deepEqual([g.spokes[0].x, g.spokes[0].y, g.spokes[0].a0, g.spokes[0].n, g.spokes[0].len, g.spokes[0].life], [100, 50, 0.25, 16, 572, 1.2]);
g.updateEffects(0.5);
g.setPause(true, false);
for (let i = 0; i < 120; i++) g.updateEffects(1 / 60);
assert.ok(g.spokes.length === 1 && Math.abs(g.spokes[0].t - 0.5) < 1e-9, 'they wait over a pause');
g.setPause(false);
g.updateEffects(0.69);
assert.equal(g.spokes.length, 1, 'shown for the whole windup');
g.updateEffects(0.02);
assert.equal(g.spokes.length, 0, 'gone when the needles fly');
g.effect(['lspk', 0, 0, 0, 999, 500, 1.2]);
assert.equal(g.spokes[0].n, 64, 'the spoke count is bounded');
g.clearTelegraphs();
assert.equal(g.spokes.length, 0, 'cleared with the other telegraphs (reconnect, new run)');

// The phase roar.
g.shake = 0;
g.effect(['finph', 2, 1.4, 0, 0]);
assert.ok(g.shake >= 10 && g.evoFlash, 'shake and flash');
assert.deepEqual(events.at(-1), ['finph', 2, 0]);
g.effect(['finph', 3, 1.4, 0, 0, 1]);
assert.deepEqual(events.at(-1), ['finph', 3, 1], 'the rage says the ring closed on the group');

// finale(): the duel phase and the window from the snapshot; an older server sends six fields.
const snap = (fin) => ({ at: performance.now() / 1000, fin });
g.latest = () => snap([2, 40, 0, 0, 440, 440, 2, 1.5]);
const f = g.finale();
assert.ok(f.duel === 2 && f.open > 1.4 && f.open <= 1.5 && f.phase === 2 && f.r1 === 440, JSON.stringify(f));
g.latest = () => snap([3, 40, 0, 0, 440, 440]);
const old = g.finale();
assert.ok(old.duel === 0 && old.open === 0 && old.phase === 3, 'older server: no duel fields');
console.log('Finale duel (client): needle spokes as a telegraph, phase roar, duel phase and window in finale(), older fin: OK');
