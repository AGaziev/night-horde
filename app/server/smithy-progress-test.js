import { disableEvents } from './test-support/events.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Hub, Room } from './game.js';
import { HEROES, MAX_LEVEL, TICK_HZ, xpForNext, ALTAR_DEALS, bossTimes, peakSchedule, finaleDmgMul } from '../public/shared/content.js';
import { claimCaravan } from './caravans.js';
import { verbReport } from './hero-verbs.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';

const dt = 1 / TICK_HZ;
function party(heroes = ['knight'], mode = 'lunch', smithy = true) {
	const inbox = [];
	const r = new Room('FIRE', (pid, msg) => {
		if (msg.t !== 's') inbox.push({ pid, ...structuredClone(msg) });
	}, { smithy });
	r.setMode(mode);
	heroes.forEach((hero, i) => r.addPlayer(i + 1, hero, hero, null, String(i + 1)));
	assert.equal(r.start(), true);
	const last = (pid = 1) => inbox.findLast(m => m.pid === pid && m.t === 'smithy');
	// Test the real clock, offer and reward paths without random kills or boss interference.
	r.spawn = () => {};
	disableEvents(r);
	r.nextEliteT = r.nextInvasionT = Infinity;
	r.peaks = [];
	r.bossAt = [];
	const at = time => { r.time = time - dt; r.tick(dt); };
	return { r, inbox, h: r.heroes.get(1), last, at };
}

function oneWeapon(h) {
	assert.deepEqual([...h.weapons.keys()], [HEROES[h.hero].weapon]);
	assert.equal(h.passives.size + h.relics.size, 0);
	assert.equal(h.offer, null);
	assert.equal(h.queue + h.boostQueue + h.spinQueue + h.eliteQueue + h.trophyQueue.length, 0);
}

test('#662 regular room advertises the same rules in the menu, lobby, start and private state', () => {
	const messages = [];
	const hub = new Hub((_, msg) => messages.push(msg), { smithy: true });
	hub.addPlayer(1, 'Страж');
	hub.welcome(1);
	hub.handle(1, { t: 'create', mode: 'lunch', hero: 'knight' });
	hub.handle(1, { t: 'start' });
	for (const t of ['welcome', 'lobby', 'start']) assert.equal(messages.find(m => m.t === t).smithy, true, t);
	const initial = messages.find(m => m.t === 'smithy');
	assert.equal(initial.stage, 0);
	assert.deepEqual(initial.pair, []);
	assert.equal(initial.choice, null);
	assert.equal(initial.reward, null);
});

for (const [mode, scale] of [['lunch', 1], ['night', 1.5]]) {
	test('#662 ' + mode + ': five changes, three finds, no choices needed for any hero', () => {
		const { r, inbox, at, last } = party(Object.keys(HEROES), mode);
		const windows = [[10, 20], [65, 85], [125, 145], [255, 275], [385, 405]];
		const options = [4, 3, 2, 2, 2];
		for (const [i, [early, late]] of windows.entries()) {
			at(early * scale - dt);
			assert.equal(last().stage, i);
			at(late * scale);
			for (const h of r.heroes.values()) {
				assert.equal(h.smithy.stage, i + 1);
				const choice = last(h.pid).choice;
				assert.equal(choice.options.length, options[i]);
				assert.equal(new Set(choice.options).size, options[i]);
				assert.ok(choice.options[choice.index]);
				assert.ok(choice.until > r.time);
				oneWeapon(h);
			}
			at(last().choice.until + dt);
			assert.equal(last().choice, null);
			assert.equal(r.frozen, false);
		}
		at(450 * scale);
		for (const h of r.heroes.values()) {
			const b = h.smithy;
			assert.deepEqual(b.gear, ['path', 'guard', 'strike']);
			assert.equal(new Set(b.pair).size, 2);
			assert.ok(b.pair.includes(b.temper));
			assert.ok(['hunt', 'guard'].includes(b.technique));
			assert.ok(['double', 'reverse'].includes(b.mastery));
			assert.equal(last(h.pid).next, null);
			assert.equal(inbox.filter(m => m.pid === h.pid && m.reward === 'forge').length, 5);
			assert.equal(inbox.filter(m => m.pid === h.pid && m.reward === 'gear').length, 3);
		}
		assert.ok(!inbox.some(m => m.t === 'lvl'));
	});
}

test('#662 the current owner can change each ordered pair, technique, temper and mastery exactly once', () => {
	const pairs = new Set();
	for (let first = 0; first < 4; first++) for (let second = 0; second < 3; second++) {
		const { r, at, h, last } = party(['spearmaiden']);
		const selected = [];
		for (const [stage, t] of [20, 85, 145, 275, 405].entries()) {
			at(t);
			const { id, options } = last().choice;
			const i = [first, second, 1, 0, 1][stage];
			selected.push(options[i]);
			r.handle(h.pid, { t: 'smithy', id, i });
			assert.equal(last().choice, null);
			const after = structuredClone(h.smithy);
			r.handle(h.pid, { t: 'smithy', id, i: (i + 1) % options.length });
			assert.deepEqual(h.smithy, after);
		}
		assert.deepEqual(h.smithy.pair, selected.slice(0, 2));
		assert.deepEqual([h.smithy.technique, h.smithy.temper, h.smithy.mastery], selected.slice(2));
		pairs.add(h.smithy.pair.join('/'));
	}
	assert.equal(pairs.size, 12);
});

test('#662 unattended weapons cover the path of fragile heroes and bring back a split spear', () => {
	const { r, at } = party(['spearmaiden', 'stormcaller', 'alchemist', 'knight']);
	at(145);
	const [spear, storm, flask, knight] = [...r.heroes.values()].map(h => h.smithy);
	assert.deepEqual(spear.pair, ['sickle', 'prism']);
	assert.equal(spear.technique, 'hunt');
	assert.equal(storm.technique, 'guard');
	assert.equal(flask.technique, 'guard');
	assert.equal(knight.technique, 'hunt');
});

test('#662 mastery mail heals the same health fraction even after repeated stat rebuilds', () => {
	const { r, at } = party(Object.keys(HEROES));
	at(165);
	for (const h of r.heroes.values()) assert.equal(h.mods.regen, 0.6);
	at(405);
	for (const h of r.heroes.values()) {
		for (let i = 0; i < 3; i++) {
			assert.ok(Math.abs(h.mods.regen / h.maxHp - 0.0084) < 1e-10, h.hero);
			r.recalcMods(h);
		}
	}
});

test('#662 solo pause, reconnect and a late ally preserve the original deadline and ownership', () => {
	const { r, inbox, at, h, last } = party();
	at(20);
	const { id, until } = last().choice;
	r.handle(1, { t: 'smithy-open', id, v: true });
	r.tick(dt);
	assert.equal(r.time, 20);
	assert.equal(r.frozen, true);
	r.setOffline(1, true);
	r.setOffline(1, false);
	r.resync(1);
	assert.equal(inbox.findLast(m => m.t === 'start').smithyOpen, true);
	assert.equal(last().choice.id, id);
	assert.equal(last().reward, null);
	assert.equal(r.beginLateJoin(2, 'Ведьма', 'witch', null, '2'), null);
	assert.equal(r.frozen, false);
	assert.equal(r.lateDrafts.size, 0);
	assert.equal(last(2).choice.until, until);
	assert.notEqual(last(2).choice.id, id);
	assert.equal(last(2).reward, null);
	r.handle(1, { t: 'smithy-open', id, v: true });
	r.tick(dt);
	assert.ok(r.time > 20);
	const original = structuredClone(r.heroes.get(2).smithy);
	r.handle(2, { t: 'smithy', id, i: 0 });
	assert.deepEqual(r.heroes.get(2).smithy, original);
	assert.ok(last(2).choice);
	assert.equal(r.runAchievements(r.heroes.get(2), true), null);
	for (const i of [undefined, null, true, '0', -1, 1.5, 4, Infinity]) r.handle(1, { t: 'smithy', id, i });
	assert.equal(last().choice.id, id);
	const before = structuredClone(h.smithy);
	at(until);
	r.handle(1, { t: 'smithy', id, i: 1 });
	assert.deepEqual(h.smithy, before);
	assert.equal(last().choice, null);
	at(85);
	const next = last().choice.id;
	r.handle(1, { t: 'smithy', id, i: 1 });
	assert.equal(last().choice.id, next);
	r.finish(false);
	assert.ok(!JSON.stringify(r.overMsg).includes(next));
	r.handle(1, { t: 'again' });
	r.handle(1, { t: 'start' });
	at(20);
	assert.notEqual(last().choice.id, id);
});

test('#662 taking a choice closes its solo pause but does not close the Esc menu', () => {
	const { r, at, last } = party();
	at(20);
	const { id } = last().choice;
	r.handle(1, { t: 'smithy-open', id, v: true });
	assert.ok(r.frozen);
	r.handle(1, { t: 'smithy', id, i: 1 });
	assert.equal(r.frozen, false);
	at(85);
	r.handle(1, { t: 'pause', v: true });
	r.handle(1, { t: 'smithy', id: last().choice.id, i: 0 });
	r.tick(dt);
	assert.equal(r.time, 85);
	assert.equal(r.paused, true);
	r.handle(1, { t: 'pause', v: false });
	r.tick(dt);
	assert.ok(r.time > 85);
});

test('#662 shared XP speeds the forge, powers a downed ally, stays useful after mastery and never opens cards', () => {
	const { r, h, at, last, inbox } = party(['knight', 'witch']);
	const ally = r.heroes.get(2);
	r.downHero(ally, 'offline');
	r.collectGem(h, 35);
	at(10);
	assert.equal(h.smithy.stage, 1);
	assert.equal(ally.smithy.stage, 1);
	assert.ok(ally.level > 1 && ally.level === h.level);
	assert.ok(h.mods.dmgMul > 1 && h.mods.dmgMul === ally.mods.dmgMul);
	at(40);
	assert.ok(h.mods.speedMul > 1 && h.mods.magnetMul > 1);
	at(165);
	assert.ok(h.maxHp > h.baseHp && h.mods.armor > 0);
	assert.equal(ally.hp, 0);
	at(310);
	assert.ok(h.mods.critChance > 0 && h.mods.cdMul < 1);
	at(430);
	while (h.level < 41) r.addXp(h, xpForNext(h.level, 2) - h.xp);
	assert.ok(inbox.some(m => m.pid === 1 && m.reward === 'burst'));
	assert.equal(h.weapons.get(h.startWeapon).lvl, MAX_LEVEL);
	assert.equal(last().level, 41);
	const dmg = h.mods.dmgMul;
	r.addXp(h, xpForNext(41, 2));
	assert.ok(h.mods.dmgMul > dmg);
	oneWeapon(h);
	oneWeapon(ally);
	assert.ok(!inbox.some(m => m.t === 'lvl'));
});

test('#662 elite and boss chests, altar, caravan and outposts upgrade the native attack', () => {
	const { r, h, inbox } = party(['knight', 'witch']);
	const reward = f => {
		const before = h.mods.dmgMul;
		f();
		assert.ok(h.mods.dmgMul > before);
		r.handle(1, { t: 'pick', i: 0 });
		r.handle(1, { t: 'skip' });
		for (const hero of r.heroes.values()) oneWeapon(hero);
	};
	reward(() => r.useItem(h, r.dropItem('chest', 0, 0), [h]));
	reward(() => r.events.deal(h, ALTAR_DEALS[0]));
	r.caravan = { status: 'open', expires: 10 };
	reward(() => assert.equal(claimCaravan(r), true));
	const post = { killed: 0, total: 1 };
	r.outposts = { posts: [post], status: 'active', target: 1 };
	reward(() => r.guardKilled({ outpost: post }));
	reward(() => r.grantOffer(h, false, 2, true));
	assert.ok(!inbox.some(m => m.t === 'lvl' || m.t === 'reforge'));
});

test('#662 disable flag, Horde and daily all keep their former choices', () => {
	const { r, h, inbox } = party(['knight'], 'lunch', false);
	r.addXp(h, 5);
	assert.ok(h.offer?.length && !h.smithy);
	assert.ok(!inbox.some(m => m.t === 'smithy'));
	for (const mode of ['horde', 'daily']) {
		const room = new Room('OLD', () => {}, { smithy: true });
		room.addPlayer(1, 'One', 'knight');
		if (mode === 'horde') {
			room.addPlayer(2, 'Two', 'witch');
			room.setRuleset(mode);
		} else room.handle(1, { t: 'daily', enabled: true });
		assert.equal(room.start(), true);
		assert.ok(!room.startMsg().smithy);
		const hero = [...room.heroes.values()][0];
		room.grantOffer(hero);
		assert.ok(!hero.smithy && hero.offer.length);
	}
});

test('#662 guard restores an injured hero on a burst and grows once at mastery, including for a downed ally', () => {
	const { r, at, h, last } = party(['witch', 'herald']);
	const ally = r.heroes.get(2);
	at(165);
	const before = { hp: h.maxHp, armor: h.mods.armor, regen: h.mods.regen };
	r.downHero(ally, 'offline');
	h.hp = 5;
	while (h.level < 5) r.addXp(h, xpForNext(h.level, 2));
	assert.ok(last().heal > 0);
	assert.ok(Math.abs(h.hp - 5 - last().heal) < 1e-8);
	const hp = h.hp;
	r.resync(1);
	assert.equal(h.hp, hp);
	assert.ok(!last().heal);
	at(405);
	assert.ok(h.maxHp > before.hp && h.mods.armor > before.armor && h.mods.regen > before.regen);
	assert.equal(ally.hp, 0);
	assert.equal(ally.maxHp, h.maxHp - h.baseHp + ally.baseHp);
	const applied = [h.hp, h.maxHp, h.mods.armor, h.mods.regen];
	r.handle(1, { t: 'smithy', id: last().choice.id, i: 1 });
	r.recalcMods(h);
	assert.deepEqual([h.hp, h.maxHp, h.mods.armor, h.mods.regen], applied);
});

for (const [mode, seconds, heroes] of [['lunch', 600, ['knight']], ['night', 900, ['knight', 'witch']]]) {
	test('#662 ' + mode + ': dawn with a living Lord at exactly ' + seconds * 30 + ' active ticks', () => {
		const { r } = party(heroes, mode);
		assert.equal(TICK_HZ, 30);
		r.bossAt = bossTimes(r.runLength);
		r.bossIdx = r.bossAt.length - 1;
		r.peaks = peakSchedule(r.runLength, r.bossAt).filter(p => p.id === 'dawn');
		// Isolate the clock from random waves. Keep the actual finale, Lord and results.
		r.spawn = (dt, alive) => { if (r.fin) Room.prototype.spawn.call(r, dt, alive); };
		r.castWeapon = () => {};
		for (const h of r.heroes.values()) h.iframes = seconds + 10;
		r.handle(1, { t: 'pause', v: true });
		r.tick(dt);
		assert.equal(r.tickNo, heroes.length === 1 ? 0 : 1);
		r.handle(1, { t: 'pause', v: false });
		for (let i = r.tickNo; i < seconds * TICK_HZ - 1; i++) r.tick(dt);
		assert.equal(r.state, 'play');
		assert.ok(r.fin?.lord?.hp > 0);
		assert.equal(r.fin.last, true);
		r.tick(dt);
		assert.equal(r.state, 'over');
		assert.equal(r.tickNo, seconds * TICK_HZ);
		assert.equal(r.time, seconds);
		assert.equal(r.overMsg.time, seconds);
		assert.equal(r.overMsg.grade, 1);
		assert.equal(r.overMsg.fin.killedAt, null);
		assert.ok(r.overMsg.fin.hpLeft > 0);
	});
}

test('#662 solo F5 restores the frozen field and decision without waiting for another live tick', () => {
	for (const menu of [false, true]) {
		const { r, at, last } = party();
		at(20);
		const { id } = last().choice;
		r.handle(1, menu ? { t: 'pause', v: true } : { t: 'smithy-open', v: true, id });
		r.setOffline(1, true);
		r.setOffline(1, false);
		const frames = [], send = r.send;
		r.send = (pid, msg, json) => {
			if (msg.t === 's') frames.push(new SnapshotDecoder().decode(JSON.parse(json)));
			else send(pid, msg);
		};
		r.resync(1);
		assert.equal(r.frozen, true);
		assert.equal(last().choice.id, id);
		assert.equal(frames.length, 1);
		assert.equal(frames[0].tm, 20);
		assert.equal(frames[0].p[0][0], 1);
		assert.equal(r.time, 20);
	}
});

test('#662 an ally arriving before the open request does not leave the owner waiting for a pause', () => {
	const { r, at, inbox, last } = party();
	at(20);
	const { id } = last().choice;
	assert.equal(r.beginLateJoin(2, 'Игрок', 'witch'), null);
	inbox.length = 0;
	r.handle(1, { t: 'smithy-open', v: true, id });
	assert.deepEqual(inbox, [{ pid: 1, t: 'pause', on: false, menu: false, smithy: false }]);
	r.handle(1, { t: 'smithy', id, i: 0 });
	assert.equal(last().reward, 'pick');
	assert.equal(r.frozen, false);
});

test('#662 late arrival after mastery gets one usable build and no past rewards or choices', () => {
	const { r, h, at, last } = party();
	while (h.level < 35) r.addXp(h, xpForNext(h.level, 1) - h.xp);
	at(385);
	at(398);
	assert.equal(h.smithy.stage, 5);
	assert.equal(r.beginLateJoin(2, 'Игрок', 'witch'), null);
	const ally = r.heroes.get(2);
	oneWeapon(ally);
	assert.equal(ally.level, h.level - 2);
	assert.equal(ally.smithy.stage, 5);
	assert.equal(ally.hp, ally.maxHp);
	assert.deepEqual(ally.smithy.gear, h.smithy.gear);
	assert.equal(ally.mods.armor, h.mods.armor);
	assert.equal(last(2).choice, null);
	assert.equal(last(2).reward, null);
	assert.deepEqual(ally.smithyRewards, []);
	assert.equal(r.runAchievements(ally, true), null);
	at(400);
	assert.ok(r.beginLateJoin(3, 'Игрок', 'ranger'));
});

test('#662 the smith results count empowered rotations only in the new rules', () => {
	const { r, h } = party(['smith']);
	h.verb.reforge = 1;
	h.weapons.get(h.startWeapon).t = 0;
	r.tick(dt);
	assert.match(verbReport(r, h).line, /усиленных оборотов 1/);
	const old = party(['smith'], 'lunch', false);
	assert.match(verbReport(old.r, old.h).line, /перековок 0/);
});

test('#662 on the final tick, slaying the Lord beats a simultaneous wipe, which otherwise beats dawn', () => {
	for (const mode of ['lunch', 'night']) for (const slay of [false, true]) {
		const { r, h } = party(['knight'], mode);
		r.time = r.finPlan.lord;
		const lord = r.finaleLord([h], 4);
		r.fin.phase = 3;
		r.time = r.runLength - dt;
		r.after(0, () => {
			if (slay) r.hurtEnemy(lord, lord.maxHp * 2, h, r.srcOf(h.startWeapon));
			r.downHero(h, 'boss:bow');
		});
		r.tick(dt);
		assert.equal(r.state, 'over');
		assert.equal(r.time, r.runLength);
		assert.equal(r.overMsg.grade, slay ? 2 : 0);
		assert.equal(r.overMsg.win, slay);
		assert.equal(r.overMsg.fin.killedAt, slay ? r.runLength : null);
	}
});

test('#662 from two to eight heroes, a fallen ally keeps team gains and revives during a choice', () => {
	for (let n = 2; n <= 8; n++) {
		const { r, at, h, last } = party(Object.keys(HEROES).slice(0, n));
		const ally = r.heroes.get(2);
		at(275);
		r.downHero(ally, 'ghoul');
		const { id } = last().choice, allyId = last(2).choice.id;
		r.handle(1, { t: 'pause', v: true });
		r.handle(1, { t: 'smithy-open', v: true, id });
		const heroes = [...r.heroes.values()];
		const boss = r.spawnBoss(r.bossPlan[0], heroes.filter(o => !o.st), 0);
		r.killEnemy(boss, h, r.srcOf(h.startWeapon));
		r.dropItem('feather', h.x, h.y);
		assert.equal(r.gems.at(-1).gold, true);
		r.collectGem(h, 35);
		assert.equal(ally.hp, 0);
		ally.x = h.x;
		ally.y = h.y;
		ally.rev = 99.99;
		r.tick(dt);
		assert.equal(r.frozen, false);
		assert.ok(r.time > 275);
		assert.equal(ally.st, 0);
		assert.ok(ally.hp > 0 && h.revives === 1);
		assert.equal(last().choice.id, id);
		assert.equal(last(2).choice.id, allyId);
		for (const hero of heroes) {
			assert.ok(hero.level > 1 && hero.level === h.level);
			assert.ok(hero.smithyPower > 0 && hero.smithyPower === h.smithyPower);
			assert.equal(hero.smithyRewards.filter(([, kind]) => kind === 'chest').length, 1);
			oneWeapon(hero);
		}
	}
});

test('#662 Lord damage has its own final multipliers at spawn and when an ally leaves', () => {
	const expected = { night: [0.51, 0.79, 0.94, 1], lunch: [0.49, 0.73, 0.90, 0.90] };
	for (const mode of ['lunch', 'night']) for (const smithy of [true, false]) {
		const value = n => {
			const i = Math.min(3, n - 1);
			if (smithy) return expected[mode][i];
			return [0.8, 1.2, 1.1, 1][i] * (mode === 'lunch' ? [0.9, 1, 1.12, 0.9][i] : 1);
		};
		for (let n = 1; n <= 8; n++) {
			const { r, h } = party(Object.keys(HEROES).slice(0, n), mode, smithy);
			assert.equal(finaleDmgMul(n, mode, smithy), value(n));
			if (!smithy) assert.equal(finaleDmgMul(n, mode), value(n));
			r.time = r.finPlan.lord;
			r.finaleLord([...r.heroes.values()], 4);
			assert.equal(r.finDmg, value(n));
			assert.equal(r.waltzDmg(h, 0.25), 0.25 * h.maxHp * value(n));
			if (n > 1) {
				r.removePlayer(n);
				assert.equal(r.finDmg, value(n - 1));
				assert.equal(r.waltzDmg(h, 0.25), 0.25 * h.maxHp * value(n - 1));
			}
		}
	}
});
