import assert from 'node:assert/strict';
import { Room } from './game.js';
import { enemyKey, enemyName } from './runlog.js';
import { EVENTS, ST, xpForNext } from '../public/shared/content.js';
import { registerHooks } from 'node:module';

function setup(living = true) {
	const room = new Room('HUNT', () => {});
	if (living) room.setRuleset('living');
	else room.setMode('night');
	room.addPlayer(1, 'R', 'ranger');
	room.addPlayer(2, 'K', 'knight');
	assert(room.start());
	return [room, [...room.heroes.values()]];
}

// Run out the full duration of every event. Even without a single kill, a
// group should see several different hunts as well as the usual discoveries.
for (const living of [true, false]) {
	const [r, team] = setup(living);
	const hunts = [], ordinary = [];
	let current;
	for (let t = 0; t <= 900; t++) {
		r.time = t;
		r.events.tick(team);
		const ev = r.events.active;
		if (t >= r.finPlan.warn) assert(!ev);
		if (!ev || ev === current) continue;
		current = ev;
		if (ev.i < EVENTS.length) {
			ordinary.push(ev.id);
			continue;
		}
		assert(living);
		assert(!r.peaks.some(p => t <= p.at + p.dur && ev.end >= p.at - 4));
		assert(!r.bossAt.some(at => t < at + 12 && ev.end >= at));
		hunts.push(ev.id);
	}
	if (living) {
		assert(hunts.length >= 5, 'at least five hunts before the finale, even at timeout');
		assert.equal(new Set(hunts.slice(0, 3)).size, 3);
		assert.equal(new Set(ordinary.slice(0, 5)).size, 5);
		assert.equal(r.kills, 0);
		assert.equal(r.enemies.filter(e => !e.dead).length, 0);
		assert.equal(team[0].xp, 0);
	} else {
		assert.equal(hunts.length, 0);
		assert(ordinary.length <= 7);
	}
}

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
hooks.deregister();
const [r, team] = setup();
r.time = 60;
r.events.tick(team);
const champion = r.enemies.find(e => r.enemyState(e) & ST.elite);
assert(champion && !champion.boss && !champion.elite);
assert(team.every(h => Math.hypot(h.x - champion.x, h.y - champion.y) >= 180));
const msg = r.snapshot();
assert.equal(msg.boss, null);
assert.equal(msg.ev[3], Math.round(champion.x));
const names = [];
function client(ruleset) {
	const game = new Game({ send() {} });
	game.begin({ ...r.startMsg(), ruleset });
	game.onEvent = (id, def) => { if (id === 'evt' || id === 'evte') names.push(def.name); };
	return game;
}
function render(game, msg) {
	game.onSnapshot(msg);
	game.view.tm = msg.tm;
	game.applyEffects();
}
const classic = client('pve');
render(classic, msg);
assert.equal(classic.event(), null);
const play = client('living');
render(play, msg);
assert.deepEqual(names, [play.event().def.name]);
champion.x += 105;
r.time += 2;
const rejoin = client('living');
rejoin.onSnapshot(r.snapshot());
assert.equal(rejoin.event().x, Math.round(champion.x));
assert.equal(rejoin.event().left, play.event().left - 2);

for (const h of team) h.hp -= 24;
r.killEnemy(champion, team[0]);
r.killEnemy(champion, team[0]);
assert.equal(r.bossKills, 0);
assert.equal(r.bossChests, 0);
assert.equal(r.livingMisses, 0);
assert.equal(r.kills, 1);
assert.equal(r.events.active, null);
assert.equal(r.runLog.events.at(-1).res, 1);
for (const h of team) {
	assert.equal(h.hp, h.maxHp - 12);
	assert.equal(h.xp, .2 * xpForNext(h.level, 2));
	assert.equal(h.offer, null);
}
render(play, r.snapshot());
assert.deepEqual(names, [names[0], names[0]]);
assert.equal(r.snapshot().ev, undefined);
console.log('PASS timed hunts, variety, safe windows, expiry, team payout, reconnect and classic isolation');
for (const id of ['furnace', 'loom', 'swarmkeeper']) {
	const [room, alive] = setup();
	room.time = 60;
	room.events.force = id;
	room.events.tick(alive);
	for (let i = 0; i < 40; i++) {
		room.time += 1 / 30;
		room.moveEnemies(1 / 30, alive);
	}
	const e = room.events.active.champion;
	const name = room.events.active.log.name;
	assert.equal(enemyName(enemyKey(e)), name, 'contact credited to the named mini-boss');
	for (const strike of [...room.blasts, ...room.hostile]) assert(enemyName(strike.from).startsWith(name));
	if (id === 'furnace') assert.equal(room.blasts.length, 3);
	if (id === 'loom') assert.equal(room.hostile.filter(s => s.shooter === e).length, 8);
	if (id === 'swarmkeeper') assert.equal(room.enemies.length, 5);
	room.time = room.events.active.end;
	room.events.tick(alive);
	assert.equal(room.runLog.events.at(-1).res, 0);
	assert(e.dead);
	assert.equal(room.kills, 0);
}
console.log('PASS three empowered attack patterns and non-lethal retreat');
