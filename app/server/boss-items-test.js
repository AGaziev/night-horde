import assert from 'node:assert/strict';
import test from 'node:test';
import { Room } from './game.js';
import { activateAegis, tickBossFields, tickBossHands, tickRise } from './boss-items.js';
import { AIRBORNE, nextMoment, stepMoment } from './evolution-moment.js';
import { HEROES } from '../public/shared/content.js';

function party(n) {
	// Получив запрос сервера в конце рывка, удерживающий кнопку игрок отвечает.
	const room = new Room('LOOT', (pid, msg) => {
		if (msg.t === 'dash-hold') room.handle(pid,msg);
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	for (let i = 0; i < n; i++) room.addPlayer(i + 1, String(i + 1), Object.keys(HEROES)[i]);
	assert.ok(room.start());
	return room;
}
function boss(room) {
	const heroes = [...room.heroes.values()];
	const e = room.spawnBoss(room.bossPlan[0], heroes, 0);
	room.killEnemy(e, heroes[0]);
}
function pick(room, h, i) {
	room.handle(h.pid, { t: 'boss-pick', id: h.bossItems.hand.id, i });
}

for (const n of [1, 4, 8]) test('Четыре босса, независимые тройки и лимит Аегиса, игроков ' + n, () => {
	const room = party(n);
	for (let round = 1; round <= 4; round++) {
		boss(room);
		tickBossHands(room, .03);
		assert.equal(room.frozen, false);
		for (const h of room.heroes.values()) {
			const { options } = h.bossItems.hand;
			assert.equal(new Set(options).size, 3);
			assert.ok(options.every(id => !h.bossItems.ids.includes(id)));
			if (round === 1) assert.ok(!options.includes('aegis'));
			if (n === 1) assert.ok(!options.includes('camp'));
			pick(room, h, Math.max(0, options.indexOf('aegis')));
			assert.equal(h.smithyPower, 0);
			assert.equal(h.bossItems.ids.length, round);
		}
		assert.ok(room.aegisTaken <= Math.ceil(n / 3));
	}
});
test('Обрыв сохраняет первую тройку, вторая ждёт, неверный и повторный ответ безвредны', () => {
	const room = party(4), h = room.heroes.get(1);
	boss(room);
	tickBossHands(room, .03);
	const first = h.bossItems.hand;
	room.setOffline(1, true);
	boss(room);
	tickBossHands(room, 13);
	assert.equal(h.bossItems.hand, first);
	room.setOffline(1, false);
	room.resync(1);
	pick(room, h, -1);
	assert.equal(h.bossItems.hand, first);
	tickBossHands(room, 12);
	assert.deepEqual(h.bossItems.ids, [first.options[first.index]]);
	assert.notEqual(h.bossItems.hand.id, first.id);
	room.handle(1, { t: 'boss-pick', id: first.id, i: 0 });
	assert.equal(h.bossItems.ids.length, 1);
});
test('Потерянный ответ на выбор: повтор закрывает руку на экране и не берёт второй предмет', () => {
	const room = party(1), h = room.heroes.get(1), sent = [];
	boss(room);
	tickBossHands(room, .03);
	room.send = (pid, msg) => { if (msg.t === 'boss-hand') sent.push(msg); };
	const { id } = h.bossItems.hand;
	pick(room, h, 0);
	const taken = [...h.bossItems.ids];
	assert.equal(taken.length, 1);
	sent.length = 0;
	room.handle(1, { t: 'boss-focus', id, i: 1 });
	assert.deepEqual(sent, []);
	room.handle(1, { t: 'boss-pick', id, i: 1 });
	assert.deepEqual(sent, [{ t: 'boss-hand', hand: null }]);
	assert.deepEqual(h.bossItems.ids, taken);
});
test('Восемь секунд перед Владыкой проходят без соло-паузы', () => {
	const room = party(1);
	room.time = room.finPlan.lord - 2;
	boss(room);
	tickBossHands(room, .03);
	assert.equal(room.heroes.get(1).bossItems.hand.left, 8);
	assert.equal(room.frozen, false);
});

test('Пять рун Оберега, граница вспышки, неуязвимая цель и восемь секунд отдыха', () => {
	const r = party(1), h = r.heroes.get(1);
	h.bossItems.ids.push('ward');
	const e = r.spawnEnemy('ghoul', [h], 1, [h.x + 221, h.y]);
	const immune = r.spawnEnemy('ghoul', [h], 1, [h.x + 100, h.y]);
	immune.immuneT = 99;
	e.hp = 10000;
	for (const at of [1, 1.1, 2, 3, 4]) { r.time = at; r.hurtPlayer(h, 2); }
	assert.equal(h.bossItems.runes, 4);
	assert.equal(e.hp, 10000);
	r.time = 5;
	r.hurtPlayer(h, 2);
	assert.ok(e.hp < 10000);
	assert.equal(immune.hp, immune.maxHp);
	assert.equal(h.bossItems.ready.ward, 13);
	const before = h.hp;
	r.hurtPlayer(h, 2);
	assert.ok(before - h.hp >= 1);
	assert.equal(h.bossItems.runes, 0);
});

test('Аегис защищает две секунды, поднимает только рядом и тратится один раз', () => {
	const r = party(4), [h, close, far] = [...r.heroes.values()];
	h.bossItems.ids.push('aegis');
	close.bossItems.ids.push('aegis');
	close.st = far.st = 1;
	far.x = h.x + 321;
	r.hurtPlayer(h, 1e5);
	assert.equal(h.st, 0);
	assert.ok(h.bossItems.spent);
	assert.equal(close.hp, close.maxHp * .4);
	assert.ok(!close.bossItems.spent);
	assert.equal(far.st, 1);
	r.hurtPlayer(h, 1e5);
	assert.equal(h.st, 0);
	r.time = 2;
	tickRise(r, h);
	assert.equal(h.hp, h.maxHp * .6);
	r.hurtPlayer(h, 1e5);
	assert.equal(h.st, 1);
});

test('Часы предшествуют Аегису, останавливают выстрел и сохраняют чужой заряд', () => {
	const r = party(2), [h, ally] = [...r.heroes.values()];
	h.bossItems.ids.push('sand', 'aegis'); ally.bossItems.ids.push('sand');
	const shot = { id: 700, x: h.x + 80, y: h.y, vx: 10, vy: 0, life: 4, dmg: 1 };
	r.hostile.push(shot);
	const e = r.spawnEnemy('ghoul', [h], 1, [h.x + 160, h.y]);
	const boss = r.spawnBoss('ram', [h], 1); boss.x = h.x + 200; boss.y = h.y;
	r.hurtPlayer(h, 1e5);
	assert.equal(h.hp, 1);
	assert.ok(!h.bossItems.spent);
	assert.equal(e.frozenT, 3);
	assert.equal(boss.slow, .5);
	r.hurtPlayer(ally, ally.hp * .95);
	assert.equal(ally.bossItems.ready.sand, undefined);
	const start = shot.x;
	r.time = 1; r.updateHostile(.1);
	assert.equal(shot.x, start); assert.equal(shot.life, 4);
	r.time = 3.1; r.updateHostile(.1);
	assert.ok(shot.x > start);
});

test('Соль, костёр и помощь напарнику соблюдают радиусы и исключения', async () => {
	const { tickBossFields } = await import('./boss-items.js');
	const r = party(4), [h, ally, other] = [...r.heroes.values()];
	h.bossItems.ids.push('salt','camp'); other.bossItems.ids.push('camp');
	ally.x = other.x = h.x; ally.y = other.y = h.y; ally.st = 1; h.hp -= 10;
	const regular = r.spawnEnemy('ghoul',[h],1,[h.x,h.y]);
	const elite = r.spawnEnemy('ghoul',[h],1,[h.x,h.y]); r.setElite(elite,'fast');
	r.time = .8; tickBossFields(r, .03);
	assert.deepEqual(h.bossItems.ready, { salt: 16.8, camp: 30.8 });
	const hp = h.hp;
	r.updateCamps(.2);
	assert.equal(h.hp, hp+1); assert.ok(regular.x-h.x >= 150); assert.equal(elite.x,h.x);
	elite.x += 1;
	r.updateSalts(); assert.ok(elite.x-h.x >= 130);
	assert.ok(r.fx.some(e => e[0] === 'saltTouch' && e[1] === Math.round(h.x + 130)));
	assert.equal(r.campMul(ally), 2);
});

test('Рывок оставляет якорь и дым, десять убийств возвращают единственную плату', () => {
	const r = party(1), h = r.heroes.get(1);
	h.bossItems.ids.push('anchor','smoke','debt');
	const pack = Array.from({length: 10}, (_,i) => r.spawnEnemy('ghoul',[h],1,[h.x+100+i,h.y]));
	const dash = i => r.handle(h.pid,{t:'dash', run:r.runLog.id, request:i, expiresAt:Date.now()+1000, x:1, y:0});
	const hp = h.hp;
	dash(1); assert.ok(h.dash); assert.equal(h.hp,hp);
	assert.ok(pack.every(e => e.chain?.x1 === h.x)); assert.equal(r.smokes[0].x,h.x);
	const readyAt = h.dashReadyAt;
	r.hostile.push({id:900,x:h.x+50,y:h.y,life:1,vx:0,vy:0}); r.updateSmokes(); assert.equal(r.hostile[0].life,0);
	h.dash = null; r.time = .2; dash(2); assert.equal(h.dash,null);
	r.time = .36; dash(3); assert.ok(h.dash); assert.equal(h.dashReadyAt,readyAt);
	assert.equal(h.hp, hp-h.maxHp*.06);
	assert.equal(r.smokes.length,1);
	for (const e of pack) r.killEnemy(e,h);
	assert.equal(h.hp,hp); assert.equal(h.bossItems.debts.length,0);
});

test('Аегис берут лёжа, одновременные смертельные удары расходуют один щит', () => {
	const r = party(4), [a,b] = [...r.heroes.values()];
	b.bossItems.ids.push('aegis');
	a.st=1; a.hp=0; a.bossItems.hand = {id:'лежит', options:['aegis'], index:0, left:8};
	pick(r,a,0); assert.equal(a.st,0); assert.equal(a.bossItems.spent,true);
	r.hurtPlayer(b,1e5); assert.equal(b.st,0); assert.equal(b.hp,b.maxHp*.4); assert.ok(!b.bossItems.spent);
});

test('Догоняющие карты и эволюция имеют приоритет, отсутствующая награда исчезает у Владыки', () => {
	const r = party(2), [h] = [...r.heroes.values()];
	h.level = 8; r.bossChests = 3;
	assert.equal(r.beginLateJoin(3, '3', 'smith', null, '3'), null);
	const late = r.heroes.get(3);
	tickBossHands(r,.03);
	assert.ok(!late.bossItems.hand); assert.equal(late.bossItems.queue.length,2);
	while (late.smithyChoice) r.handle(late.pid,{t:'smithy', id:late.smithyChoice.id, i:0});
	tickBossHands(r,.03); assert.ok(late.bossItems.hand);
	r.setOffline(3,true);
	boss(r);
	// После догоняющего входа у исходного героя настоящая рука эволюции.
	h.level=1;
	while (!h.smithyChoice || h.evoTurn < 0) {
		if (h.smithyChoice) r.handle(h.pid,{t:'smithy', id:h.smithyChoice.id, i:0});
		r.addXp(h,r.xpNeed(h));
	}
	tickBossHands(r,.03); assert.ok(!h.bossItems.hand);
	r.handle(h.pid,{t:'smithy',id:h.smithyChoice.id,i:0});
	r.time=.9; tickBossHands(r,.03); assert.ok(!h.bossItems.hand);
	r.time=1; tickBossHands(r,.03); assert.ok(h.bossItems.hand);
	r.finaleLord([h],4);
	assert.equal(late.bossItems.hand,null); assert.deepEqual(late.bossItems.queue,[]);
});


test('Старую вкладку просят обновиться: остановленный выстрел она рисует не там', async () => {
	const { Hub } = await import('./game.js');
	const { clientProto, PROTO } = await import('./snapshot-codec.js');
	const messages=[];
	const hub=new Hub((pid,m)=>messages.push(m),{smithy:true, forgeItems:true, forgeLevels:true});
	hub.addPlayer(3001,'Герой');
	hub.handle(3001,{t:'create',hero:'ranger'});
	const room=hub.players.get(3001).room;
	try {
		clientProto.set(3001,69); assert.ok(room.start());
		assert.ok(!room.smithyClock,'своя партия старой вкладки идёт без кузни и предметов');
		room.toLobby();
		clientProto.set(3001,PROTO); assert.ok(room.start()); assert.ok(room.smithyClock.forgeLevels);
		for (const version of [67,68,69,70,71]) {
			clientProto.set(3001,version);
			assert.equal(room.canResumeEvents(3001,version),false);
			hub.welcome(3001); assert.equal(messages.findLast(m=>m.t==='welcome').v,PROTO);
		}
	} finally {clientProto.delete(3001);}
});

test('Две половины Двуликого дают один выбор, поглощение и гибель Владыки не добавляют выборов', () => {
	const r=party(2), hs=[...r.heroes.values()];
	const twin=r.spawnBoss('twin',hs,1);
	r.splitTwin(twin);
	const [left,right]=r.bosses;
	r.killEnemy(left,hs[0]); assert.equal(hs[0].bossItems.queue.length,0);
	r.killEnemy(right,hs[0]); assert.equal(hs[0].bossItems.queue.length,1);
	r.spawnBoss('brood',hs,2);
	r.finaleLord(hs,4);
	assert.equal(hs[0].bossItems.queue.length,1);
	r.killEnemy(r.fin.lord,hs[0]); assert.equal(hs[0].bossItems.queue.length,1);
});

test('После приземления и секунды ожидания возвращается та же рука с тем же фокусом', () => {
	const r=party(2), h=r.heroes.get(1);
	boss(r); tickBossHands(r,.03);
	const hand=h.bossItems.hand;
	r.handle(1,{t:'boss-focus',id:hand.id,i:2});
	assert.equal(hand.index,2);
	h.flight={until:10}; tickBossHands(r,4);
	assert.equal(h.bossItems.suspended,true);
	pick(r,h,0); assert.equal(h.bossItems.ids.length,0);
	h.flight=null; h.flightPose=[1,0,3,h.x,h.y,160];
	r.time=3.99; tickBossHands(r,.03); assert.equal(hand.left,12);
	r.time=4; tickBossHands(r,.03); assert.equal(h.bossItems.suspended,false);
	tickBossHands(r,12);
	assert.deepEqual(h.bossItems.ids,[hand.options[2]]);
});

test('Частый рывок сохраняет прежние пять срабатываний дыма за минуту и отдельный заряд якоря', () => {
	const r = party(1), h = r.heroes.get(1);
	h.bossItems.ids.push('anchor', 'smoke');
	let request = 0;
	const dash = at => {
		r.time = at;
		r.handle(h.pid, { t: 'dash', run: r.runLog.id, request: ++request, expiresAt: Date.now() + 1000, x: 1, y: 0 });
		assert.equal(h.dashAcceptedRequest, request);
		h.dash = null;
	};
	for (let at = 0; at < 60; at += 3) {
		dash(at);
		assert.equal(h.bossItems.ready.anchor, undefined);
		assert.equal(r.smokes.length, Math.floor(at / 12) + 1);
	}
	assert.equal(r.smokes.length, 5);
	assert.equal(h.bossItems.ready.smoke, 60);
	h.arsenal.dash = 2;
	for (let i = 0; i < 5; i++) r.spawnEnemy('ghoul', [h], 1, [h.x + 20 + i, h.y]);
	dash(63);
	assert.equal(h.bossItems.ready.anchor, 63 + 11.52);
	assert.equal(h.bossItems.ready.smoke, h.bossItems.ready.anchor);
});

test('Бесплатный ход к кольцу сохраняет здоровье, приём и предметы рывка', () => {
	const r = party(1), h = r.heroes.get(1);
	h.bossItems.ids.push('anchor', 'smoke', 'debt');
	r.fin = { cx: 0, cy: 0, r: 440 };
	h.x = 424; h.y = 0;
	const hp = h.hp;
	r.handle(h.pid, { t: 'dash', run: r.runLog.id, request: 1, expiresAt: Date.now()+1000, x: 1, y: 0 });
	assert.equal(h.dashAcceptedRequest, 1);
	assert.equal(h.dashCooldown, 0);
	assert.equal(h.dashReadyAt, r.time);
	assert.deepEqual(h.bossItems.ready, {});
	assert.equal(h.hp, hp);
	assert.equal(h.dashMoveReadyAt, undefined);
	assert.equal(r.smokes.length, 0);
});

test('Рывок в долг и Скороходы: приём идёт в обычном ритме, плата берётся только за нехватку', () => {
	const r = party(1), h = r.heroes.get(1);
	h.bossItems.ids.push('debt');
	let casts = 0;
	const start = r.onDashStart.bind(r);
	r.onDashStart = hero => { casts++; start(hero); };
	let request = 0;
	const dash = at => {
		r.time = at;
		r.handle(1, { t: 'dash', run: r.runLog.id, request: ++request, expiresAt: Date.now() + 1000, x: 1, y: 0 });
		const accepted = h.dashAcceptedRequest === request, plain = h.dash?.plain === true;
		h.dash = null;
		return accepted ? plain ? 'движение' : 'приём' : 'отказ';
	};
	const hp = h.hp, price = h.maxHp * .06;
	assert.equal(dash(1), 'приём');
	const readyAt = h.dashReadyAt;
	assert.equal(dash(1.2), 'отказ');
	assert.equal(dash(1.4), 'движение');
	assert.equal(h.hp, hp - price);
	assert.equal(h.dashReadyAt, readyAt);
	assert.equal(casts, 1);

	h.findHand = { kind: 'boots', until: readyAt + 7 };
	const at = readyAt + .01;
	assert.equal(dash(at), 'приём');
	assert.equal(dash(at + .2), 'отказ'); // долг тоже ждёт 0,35 с
	assert.equal(dash(at + .36), 'движение');
	assert.equal(dash(at + .6), 'отказ');
	assert.equal(dash(at + .72), 'движение');
	assert.equal(h.hp, hp - price); // Скороходы успевают сами
	assert.equal(casts, 2);
	assert.equal(dash(at + h.findProcAt - at + .01), 'приём');
});

test('Взлёт ждёт конца подъёма Аегиса, выбор предмета ждёт приземления', () => {
	const r = party(2), h = r.heroes.get(1);
	r.handle(1, { t: 'evolution-ready' });
	const at = nextMoment(r, h);
	h.bossItems.ids.push('aegis');
	r.time = at - .5;
	h.hp = 0;
	assert.equal(activateAegis(r, h), true);
	r.time = at;
	assert.equal(stepMoment(r, h), false);
	r.time = h.bossItems.riseAt;
	tickRise(r, h);
	assert.equal(h.hp, h.maxHp * .6);
	assert.equal(stepMoment(r, h), true);
	assert.equal(h.st, AIRBORNE);
	boss(r);
	tickBossHands(r, .03);
	assert.equal(h.bossItems.hand, undefined);
	assert.ok(r.heroes.get(2).bossItems.hand);
	r.handle(1, { t: 'evolution-pick', id: h.flight.id, i: 0 });
	assert.equal(h.st, 0);
	r.time += .5; tickBossHands(r, .03); assert.equal(h.bossItems.hand, undefined);
	r.time += .5; tickBossHands(r, .03); assert.equal(h.bossItems.hand.options.length, 3);
});

test('Напарник в воздухе не зажигает костёр как упавший', () => {
	const r = party(2), [h, ally] = [...r.heroes.values()];
	h.bossItems.ids.push('camp');
	r.camps = [];
	ally.x = h.x + 40; ally.y = h.y;
	r.time = 5; h.movedT = 5;
	ally.st = AIRBORNE; tickBossFields(r, 1 / 30);
	assert.equal(r.camps.length, 0);
	ally.st = 1; tickBossFields(r, 1 / 30);
	assert.equal(r.camps.length, 1);
});

// Ниже только целые такты комнаты: порядок шагов внутри такта тоже проверяется.
const DT = 1 / 30;
const calm = room => { room.spawn = () => {}; room.enemies.length = room.hostile.length = 0; };
let request = 0;
const dash = (room, x) => room.handle(1, { t: 'dash', x, y: 0, run: room.runLog.id, request: ++request, expiresAt: Date.now() + 1500 });

for (const n of [1, 3]) for (const seconds of [12, 8]) test(`Бой идёт, пока открыта рука: игроков ${n}, секунд ${seconds}`, () => {
	const room = party(n), h = room.heroes.get(1);
	room.time = seconds === 8 ? room.finPlan.lord - 10 : 125;
	for (const o of room.heroes.values()) { o.iframes = 60; o.x = o.pid * 40; o.y = 0; }
	boss(room);
	calm(room);
	room.step(DT);
	const { hand } = h.bossItems, from = room.time;
	assert.equal(hand.left, seconds);
	assert.equal(room.frozen, false);
	for (let i = 0; i < 30; i++) room.step(DT);
	assert.ok(Math.abs(room.time - from - 1) < 1e-6);
	assert.ok(Math.abs(hand.left - (seconds - 1)) < 1e-6);
	const x = h.x;
	room.handle(1, { t: 'pos', x: x + 6, y: h.y, fx: 1, fy: 0, epoch: h.moveEpoch ?? 0, run: room.runLog.id });
	room.step(DT);
	assert.ok(h.x > x, 'герой идёт');
	const before = h.x;
	h.dashReadyAt = 0;
	dash(room, 1);
	for (let i = 0; i < 10; i++) room.step(DT);
	assert.ok(h.x > before + 60, 'рывок сработал');
	assert.equal(h.bossItems.hand, hand);
	while (room.time < from + seconds + .1) room.step(DT);
	assert.equal(h.bossItems.hand, null);
	assert.deepEqual(h.bossItems.ids, [hand.options[hand.index]]);
});

for (const seconds of [12, 8]) test('Меню в соло держит оставшееся время руки, секунд ' + seconds, () => {
	const room = party(1), h = room.heroes.get(1);
	room.time = seconds === 8 ? room.finPlan.lord - 10 : 125;
	h.iframes = 60;
	boss(room);
	calm(room);
	for (let i = 0; i < 31; i++) room.step(DT);
	const { hand } = h.bossItems, { left, index } = hand, at = room.time;
	room.handle(1, { t: 'pause', v: true });
	for (let i = 0; i < 30 * 20; i++) room.step(DT);
	assert.equal(room.time, at);
	assert.equal(h.bossItems.hand, hand);
	assert.equal(hand.left, left);
	room.handle(1, { t: 'boss-focus', id: hand.id, i: (index + 1) % 3 });
	pick(room, h, 1);
	assert.equal(hand.index, index, 'под меню карточка не переключается');
	assert.deepEqual(h.bossItems.ids, [], 'под меню предмет не выбирается');
	room.handle(1, { t: 'pause', v: false });
	for (let i = 0; i < 30; i++) room.step(DT);
	assert.ok(Math.abs(left - hand.left - 1) < .05);
	pick(room, h, 1);
	assert.deepEqual(h.bossItems.ids, [hand.options[1]]);
});

for (const evolution of [false, true]) test('Выстрел в миг конца Аегиса не роняет героя, эволюция ' + evolution, () => {
	const room = party(1), h = room.heroes.get(1);
	if (evolution) room.handle(1, { t: 'evolution-ready' });
	room.time = evolution ? nextMoment(room, h) - .5 : 20;
	h.bossItems.ids.push('aegis');
	h.iframes = 0;
	calm(room);
	room.hurtPlayer(h, 1e4, 'ghoul');
	const { riseAt } = h.bossItems;
	while (room.time + DT < riseAt) room.step(DT);
	assert.equal(h.hp, 1);
	h.iframes = 0;
	const shot = { id: 901, x: h.x, y: h.y, vx: 0, vy: 0, r: 8, life: 1, dmg: 10, kind: 'spit' };
	room.hostile.push(shot);
	room.step(DT);
	assert.ok(room.time >= riseAt);
	assert.notEqual(h.st, 1);
	assert.ok(h.hp > h.maxHp * .4);
	assert.equal(!!h.flight, evolution, 'взлёт не ждёт лишнего такта');
	if (!evolution) assert.ok(h.hp < h.maxHp * .6, 'выстрел попал уже после подъёма');
});

test('Аегис успевает вернуть здоровье до взлёта и после посадки', () => {
	const room = party(1), h = room.heroes.get(1);
	room.handle(1, { t: 'evolution-ready' });
	const at = nextMoment(room, h);
	room.time = at - .5;
	h.bossItems.ids.push('aegis');
	h.iframes = 0;
	calm(room);
	room.hurtPlayer(h, 1e4, 'ghoul');
	const { riseAt } = h.bossItems;
	assert.equal(h.hp, 1);
	while (!h.flight && room.time < at + 5) room.step(DT);
	assert.ok(room.time >= riseAt, 'взлёт после подъёма');
	assert.ok(h.hp >= h.maxHp * .6);
	const { hp } = h;
	room.handle(1, { t: 'evolution-pick', id: h.flight.id, i: 0 });
	assert.equal(h.st, 0);
	assert.ok(h.hp >= hp);
	h.iframes = 0;
	room.hurtPlayer(h, 3, 'ghoul');
	assert.equal(h.st, 0);
	assert.ok(h.hp > h.maxHp * .5);
});

function itemDash(r,h,held=true,x=1,y=0) {
	const msg = {t:'dash', run:r.runLog.id, request:(h.dashRequest ?? 0)+1, expiresAt:Date.now()+1000, held,x,y};
	r.handle(h.pid,msg);
	return msg;
}

for (const mode of ['отпустил','держал','мимо','обрыв']) test('Трос, обычный рывок до последнего такта: '+mode, () => {
	const r=party(2), [h,ally]=[...r.heroes.values()];
	h.x=h.y=0; ally.x=400; ally.y=mode==='мимо'?300:0;
	h.bossItems.ids.push('rope');
	const msg=itemDash(r,h);
	for(let i=0;i<4;i++) r.step(1/30);
	assert.equal(h.x,160); assert.equal(h.bossItems.ready.rope,undefined);
	if(mode==='отпустил') r.handle(h.pid,{...msg,t:'dash-release'});
	if(mode==='обрыв') { r.setOffline(h.pid,true); r.setOffline(h.pid,false); r.manualRevive(h,[]); }
	r.step(1/30);
	assert.equal(h.x,180);
	for(let i=0;i<8;i++) r.step(1/30);
	assert.equal(h.x,mode==='держал'?400:180);
	if(mode==='держал') {
		assert.ok(h.bossItems.shieldUntil>r.time && ally.bossItems.shieldUntil>r.time);
		assert.equal(h.bossItems.ready.rope,8+5/30);
	}
});

test('Фонарь берёт только свои близкие души. Волна идёт от конца рывка', () => {
	const r=party(2),[h,ally]=[...r.heroes.values()];
	h.x=h.y=0; h.bossItems.ids.push('lantern');
	const spawn=x=>r.spawnEnemy('ghoul',[h],1,[x,0]);
	for(let i=0;i<32;i++) r.killEnemy(spawn(20),h);
	r.killEnemy(spawn(20),ally); r.killEnemy(spawn(301),h);
	assert.equal(h.bossItems.souls,30);
	const foe=spawn(500); foe.hp=foe.maxHp=10000; foe.speed=0;
	itemDash(r,h);
	for(let i=0;i<5;i++) r.step(1/30);
	assert.equal(h.bossItems.souls,0); assert.equal(h.bossItems.wave.x,180);
	assert.equal(foe.hp,10000);
	r.time+=1; tickBossFields(r,1);
	assert.ok(foe.hp<10000); assert.equal(h.bossItems.wave,undefined);
});

test('Свеча оставляет тело. Дух идёт к живому герою и встаёт через две секунды',()=>{
	const r=party(2),[h,ally]=[...r.heroes.values()];
	h.x=h.y=ally.y=0; ally.x=430; h.bossItems.ids.push('candle');
	r.hurtPlayer(h,1e6);
	const start=h.bossItems.spirit.start;
	for(let i=0;i<62 && h.st===1;i++) {
		r.handle(h.pid,{t:'spirit',run:r.runLog.id,start,x:1,y:0});
		r.step(1/30);
		if(i<59) assert.equal(h.x,0);
	}
	assert.equal(h.st,0); assert.ok(h.x>=402); assert.equal(h.hp,h.maxHp*.4);
	assert.equal(h.bossItems.spirit,undefined);
	const x = h.x;
	r.handle(h.pid,{t:'pos',epoch:0,x:x+6,y:0});
	assert.equal(h.x,x);
	r.handle(h.pid,{t:'pos',epoch:1,x:x+6,y:0});
	assert.equal(h.x,x+6);
});

for (const hero of Object.keys(HEROES)) test(hero+' — Рога, Рой, Труба и Второе лицо', async()=>{
	const { castArsenal } = await import('./arsenal-combat.js');
	const r=new Room('TROPHY',()=>{},{smithy:true,forgeItems:true,forgeLevels:true});
	r.addPlayer(1,'1',hero); r.start(); const h=r.heroes.get(1); h.x=h.y=0;
	const spawn=(type,x,y=0)=>r.spawnEnemy(type,[h],1,[x,y]);
	for(const [type,id] of Object.entries({ram:'horns',brood:'swarm',gunner:'pipes',twin:'face'})) {
		const boss=r.spawnBoss(type,[h],0);
		r.killEnemy(boss,h); tickBossHands(r,0);
		assert.equal(h.bossItems.hand.options[0],id); pick(r,h,0);
	}
	for(let i=0;i<5;i++) r.hostile.push({id:r.nextId++,from:'spitter',x:35,y:0,vx:-300,vy:0,r:2,life:2,dmg:5});
	r.updateHostile(1/30); assert.equal(h.bossItems.bats,0); assert.equal(r.hostile.length,0);
	r.time=5; tickBossFields(r,1/30); assert.equal(h.bossItems.bats,1);
	const bat=spawn('bat',0); r.updatePlayers(.01,[h]); assert.equal(h.hp,h.maxHp); bat.dead=true;
	const row=Array.from({length:14},()=>spawn('brute',60));
	const target=spawn('brute',356); target.hp=target.maxHp=1e6;
	itemDash(r,h);
	const {stepMobility}=await import('./mobility.js');
	for(let i=0;i<7;i++) {r.time+=1/30;stepMobility(r,1/30);}
	assert.equal(Math.round(h.x),252); assert.equal(row.filter(e=>e.hornCarrier).length,12);
	for(let i=0;i<11;i++) {r.time+=1/30;tickBossFields(r,1/30);}
	assert.equal(row.filter(e=>e.hornCarrier).length,0); assert.ok(target.hp<target.maxHp);
	r.rebuildGrid();
	for(let i=0;i<6;i++) castArsenal(r,h,h.startWeapon,{t:0},1/30,1,r.srcOf(h.startWeapon));
	const pipe=r.bossFields.filter(f=>f.id==='pipes');
	assert.equal(pipe.length,1); assert.equal(pipe[0].weapon,h.startWeapon);
	assert.equal(h.bossItems.echoes.length,6);
	const from=h.x; h.x+=90; r.time+=1.5;tickBossFields(r,1/30);
	const echoes=r.bossFields.filter(f=>f.id==='face');
	assert.equal(echoes.length,6); assert.ok(echoes.every(f=>f.x===from && f.weapon===h.startWeapon));
	assert.equal(h.bossItems.pipes,0); assert.equal(h.bossItems.echoes.length,0);
});

test('Взятый трофей заменяется общей картой, в соло нет отрядных и в четвёртом выборе нет Фонаря',()=>{
	const r=party(1),h=r.heroes.get(1);
	for(let i=0;i<4;i++) {
		r.killEnemy(r.spawnBoss('ram',[h],1),h); r.step(1/30);
		const hand=h.bossItems.hand;
		assert.equal(hand.options.includes('horns'),i===0);
		assert.ok(!hand.options.some(id=>['camp','rope','candle'].includes(id)));
		if(i===3) assert.ok(!hand.options.includes('lantern'));
		pick(r,h,0);
	}
});

test('Два встречных троса меняют героев местами, заряд закрывает один удар',()=>{
	const r=party(2),[h,ally]=[...r.heroes.values()];
	h.x=h.y=ally.y=0;ally.x=550;
	for(const o of [h,ally])o.bossItems.ids.push('rope');
	itemDash(r,h);itemDash(r,ally,true,-1,0);
	for(let i=0;i<16;i++)r.step(1/30);
	assert.equal(h.x,550);assert.equal(ally.x,0);
	for(const o of [h,ally]){
		const hp=o.hp;r.hurtPlayer(o,10);assert.equal(o.hp,hp);
		r.hurtPlayer(o,10);assert.ok(o.hp<hp);
	}
});

test('Свечу можно погасить обычным подъёмом, её свет заканчивается через 12 секунд',()=>{
	for(const manual of [false,true]){
		const r=party(2),[h,ally]=[...r.heroes.values()];
		h.x=h.y=ally.y=0;ally.x=manual?10:500;
		h.bossItems.ids.push('candle');r.hurtPlayer(h,10000);
		if(manual){r.updateRevive(10);assert.equal(h.st,0);}
		r.time=12;tickBossFields(r,1/30);assert.equal(h.bossItems.spirit,undefined);
		assert.equal(h.st,manual?0:1);assert.equal(h.bossItems.ready.candle,90);
	}
});

test('Трос упирается в сужающееся кольцо, особая атака проходит во время перелёта', async () => {
	const {stepMobility} = await import('./mobility.js');
	const {PLAYER_RADIUS} = await import('../public/shared/content.js');
	const r=party(2), [h, ally]=[...r.heroes.values()];
	h.x=h.y=ally.y=0; ally.x=500; h.bossItems.ids.push('rope');
	itemDash(r,h);
	for(let i=0;i<6;i++) { r.time+=1/30; stepMobility(r,1/30); }
	assert.ok(h.dash?.ferry);
	const hp=h.hp;
	r.hurtPlayer(h,10,'ghoul'); assert.equal(h.hp,hp);
	r.hurtPlayer(h,10,'boss:dark'); assert.ok(h.hp<hp);
	r.fin={cx:0,cy:0,r:290};
	for(let i=0;i<12;i++) { r.time+=1/30; stepMobility(r,1/30); }
	assert.equal(h.x,290-PLAYER_RADIUS);
	assert.equal(ally.bossItems.shieldUntil,undefined);
	assert.equal(h.dash,null);
});

test('Рога встречных героев сталкивают две цели, босс закрывает врага позади него', async () => {
	const {stepMobility} = await import('./mobility.js');
	const r=party(2),[h,ally]=[...r.heroes.values()];
	h.x=h.y=ally.y=0;ally.x=720;
	for(const o of [h,ally]) o.bossItems.ids.push('horns');
	const brute=x=>{
		const e=r.spawnEnemy('brute',[h],1,[x,0]);e.hp=e.maxHp=1e5;return e;
	};
	const left=brute(54),right=brute(666);
	itemDash(r,h);itemDash(r,ally,true,-1,0);
	const step=()=>{r.time+=1/30; stepMobility(r,1/30); tickBossFields(r,1/30);};
	for(let i=0;i<14;i++)step();
	assert.ok(left.hp<left.maxHp && right.hp<right.maxHp);
	const hp=left.hp;for(let i=0;i<8;i++)step();assert.equal(left.hp,hp);
	h.x=2000;h.dashReadyAt=0;
	const behind=brute(h.x+70);
	const boss=r.spawnBoss('ram',[h],0);boss.x=h.x+42;boss.y=h.y;
	itemDash(r,h);step();
	assert.equal(h.dash,null);assert.equal(behind.hornCarrier,undefined);
	assert.ok(boss.hp<boss.maxHp);
});

test('У двух владельцев независимы души, свечи, мыши, трубы и повторы', async () => {
	const {castArsenal}=await import('./arsenal-combat.js');
	const r=party(3),[a,b,ally]=[...r.heroes.values()];
	a.x=b.x=a.y=b.y=0;ally.x=400;ally.y=0;
	for(const h of [a,b]) h.bossItems.ids.push('lantern','candle','swarm','pipes','face');
	const brute=r.spawnEnemy('brute',[a],1,[40,0]);brute.hp=brute.maxHp=1e5;
	r.rebuildGrid();
	for(const h of [a,b]) {
		const n=h===a?6:2;
		for(let i=0;i<n;i++)castArsenal(r,h,h.startWeapon,{t:0},1/30,1,r.srcOf(h.startWeapon));
	}
	assert.equal(a.bossItems.pipes,0);assert.equal(b.bossItems.pipes,2);
	assert.equal(a.bossItems.echoes.length,6);assert.equal(b.bossItems.echoes.length,2);
	r.killEnemy(brute,a);
	assert.equal(a.bossItems.souls,1);assert.equal(b.bossItems.souls,undefined);
	for(const h of [a,b])h.bossItems.bats=5;
	r.hostile.push({id:r.nextId++,from:'spitter',x:35,y:0,vx:-300,vy:0,r:2,life:2,dmg:5});
	r.updateHostile(1/30);
	assert.deepEqual([a.bossItems.bats,b.bossItems.bats].sort(),[4,5]);
	for(const h of [a,b])r.hurtPlayer(h,1e6);
	const start=a.bossItems.spirit.start;
	r.handle(a.pid,{t:'spirit',run:r.runLog.id,start,x:1,y:0});
	tickBossFields(r,1/30);
	assert.ok(a.bossItems.spirit.x>0);assert.equal(b.bossItems.spirit.x,0);
});

test('Обычный нетопырь кружит рядом с владельцем Роя даже с израсходованными мышами', () => {
	const r = party(1), h = r.heroes.get(1);
	h.x = h.y = 0;
	h.bossItems.ids.push('swarm'); h.bossItems.bats = 0;
	const bat = r.spawnEnemy('bat',[h],1,[0,0]);
	const positions = [];
	for (let i = 0; i < 240; i++) {
		r.time += 1/30;
		r.moveEnemies(1/30,[h]); r.updatePlayers(1/30,[h]);
		if (i % 60 === 59) positions.push([bat.x,bat.y]);
	}
	assert.equal(h.hp,h.maxHp);
	assert.ok(positions.every(([x,y]) => Math.hypot(x,y) > 20 && Math.hypot(x,y) < 120));
	assert.ok(positions.slice(1).every(([x,y],i) => Math.hypot(x-positions[i][0],y-positions[i][1]) > 20));
});
