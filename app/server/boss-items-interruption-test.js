import assert from 'node:assert/strict';
import test from 'node:test';
import { castArsenal } from './arsenal-combat.js';
import { ENEMIES } from '../public/shared/content.js';
import { Room } from './game.js';
import { nextMoment } from './evolution-moment.js';
import { tickBossFields } from './boss-items.js';

const dt = 1 / 30;
function party(...items) { return makeParty('knight',items); }
function makeParty(hero,items) {
	const room = new Room('TEST', () => {}, { smithy:true, forgeLevels:true, forgeItems:true });
	room.addPlayer(1, '1', hero);
	room.addPlayer(2, '2', 'witch');
	room.start();
	room.spawn = () => {};
	const [h, ally] = [...room.heroes.values()];
	h.x = h.y = ally.y = 0;
	ally.x = 570;
	for (const hero of [h, ally]) for (const weapon of hero.weapons.values()) weapon.t = Infinity;
	h.bossItems.ids.push(...items);
	return { room, h, ally };
}
function dash(room, h, held = false) {
	room.handle(h.pid, { t:'dash', run:room.runLog.id, request:(h.dashRequest ?? 0)+1,
		expiresAt:Date.now()+1500, x:1, y:0, held });
}
function enemy(room, h, type, x, y, hp) {
	const e = room.spawnEnemy(type, [h], 1, [x, y]);
	e.hp = e.maxHp = hp;
	e.speed = 0;
	return e;
}

for (const reason of ['эволюция', 'падение', 'обрыв', 'капкан', 'оглушение', 'конец забега', 'уход']) {
	test('Рога отпускают обе цели — ' + reason, () => {
		const {room, h} = party('horns');
		if (reason === 'эволюция') {
			room.handle(h.pid, {t:'evolution-ready'});
			room.time = nextMoment(room,h) - 2 * dt;
		}
		const foes = [-10, 10].map(y => enemy(room,h,'brute',48,y,1e6));
		dash(room,h);
		room.step(dt);
		assert.ok(foes.every(e => e.hornCarrier === h.pid));
		switch (reason) {
			case 'эволюция':
				room.step(dt);
				assert.ok(h.dash, 'взлёт ждёт броска');
				for (let i=0; i<30; i++) room.step(dt);
				assert.ok(h.flight);
				break;
			case 'падение': room.hurtPlayer(h,1e6); break;
			case 'обрыв': room.setOffline(h.pid,true); break;
			case 'капкан': room.fin = {phase:1}; room.trapHero(h); break;
			case 'оглушение': room.stun(h,dt/2); break;
			case 'конец забега': room.finish(false); break;
			case 'уход': room.removePlayer(h.pid); break;
		}
		assert.ok(foes.every(e => !e.hornCarrier && !e.hornImpacts));
		assert.equal(h.dash,null);
	});
}

test('Трос без подтверждения удержания заканчивает обычный рывок', () => {
	const {room,h} = party('rope');
	dash(room,h,true);
	room.step(dt);
	assert.equal(h.x,40);
	for (let i=0; i<30; i++) room.step(dt);
	assert.equal(h.x,180);
	assert.equal(h.bossItems.ready.rope,undefined);
});

test('Свеча переживает краткие обрывы, останавливает старый ввод и истекает в исходный срок', () => {
	const {room,h} = party('candle');
	room.hurtPlayer(h,1e6);
	const start = h.bossItems.spirit.start;
	const steer = () => room.handle(h.pid,{t:'spirit',run:room.runLog.id,start,x:1,y:0});
	for (const time of [1, 5, 10]) {
		room.time = time;
		steer();
		room.step(dt);
		const before = room.snapshot().bossItems[h.pid].spirit;
		assert.ok(before.x > 0);
		room.setOffline(h.pid,true);
		room.step(dt);
		room.setOffline(h.pid,false);
		room.step(dt);
		assert.deepEqual(room.snapshot().bossItems[h.pid].spirit,before);
		steer();
		room.step(dt);
		assert.ok(h.bossItems.spirit.x > before.x);
	}
	room.setOffline(h.pid,true);
	room.time = start + 12;
	tickBossFields(room,dt);
	room.setOffline(h.pid,false);
	assert.equal(h.bossItems.spirit,undefined);
	assert.equal(h.bossItems.ready.candle,start+90);
});

for (const item of [true,false]) test('Две ступени взрыва — ' + (item?'волна Фонаря':'обычное оружие'), () => {
	const {room,h} = party('lantern','debt','pipes','face','ward');
	room.moveEnemies = () => null;
	const b = h.bossItems;
	b.souls = item ? 10 : 0;
	b.debts = [{paid:6,kills:0,end:3}];
	// Первый взрыв достаёт только второго Раздутого. Десять целей вне волны и первого взрыва.
	const first = enemy(room,h,'bloater',217,35,1);
	const second = enemy(room,h,'bloater',217,90,1);
	const victims = Array.from({length:10}, (_,i) => enemy(room,h,'ghoul',217+i,145,1));
	const survivor = enemy(room,h,'ghoul',217,146,1000);
	room.rebuildGrid();
	dash(room,h);
	for (let i=0; i<5; i++) room.step(dt);
	if (!item) room.hurtEnemy(first,100,h,room.srcOf(h.startWeapon));
	for (let i=0; i<45; i++) room.step(dt);
	assert.ok(first.dead && second.dead && victims.every(e => e.dead));
	assert.equal(h.kills,12);
	assert.equal(survivor.maxHp-survivor.hp,ENEMIES.bloater.blastEnemyDmg);
	assert.equal(h.dmgBy.blast,11+ENEMIES.bloater.blastEnemyDmg);
	assert.equal(b.souls,item ? 0 : 12);
	assert.equal(b.debts[0]?.kills,item ? 1 : undefined);
	assert.equal(b.pipes ?? 0,0);
	assert.equal(b.echoes?.length ?? 0,0);
	assert.equal(b.runes,item ? 0 : 1);
	if (item) {
		room.time = b.ready.lantern + dt;
		dash(room,h);
		for (let i=0; i<5; i++) room.step(dt);
		assert.equal(b.wave,undefined);
		for (let i=0; i<10; i++) room.hurtEnemy(enemy(room,h,'ghoul',h.x,30,1),100,h,room.srcOf(h.startWeapon));
		assert.equal(b.souls,10);
		room.time = h.dashReadyAt + dt;
		const nextBloater=enemy(room,h,'bloater',h.x+217,35,1);
		const outside=enemy(room,h,'ghoul',h.x+217,90,1);
		dash(room,h);
		for (let i=0; i<50; i++) room.step(dt);
		assert.ok(nextBloater.dead && outside.dead);
		assert.equal(b.souls,0);
	}
});

for (const source of ['ward','pipes','face']) test('Взрыв от '+source+' сохраняет автора и не пополняет предметы',()=>{
	const {room,h} = party(source,'lantern','debt');
	room.moveEnemies = () => null;
	const b = h.bossItems;
	const strike = () => castArsenal(room,h,h.startWeapon,{t:0},dt,1,room.srcOf(h.startWeapon));
	const dummy = enemy(room,h,'brute',50,0,1e6);
	room.rebuildGrid();
	// Труба добивает за спиной героя. Второе лицо бьёт с прежнего места.
	const x = source==='ward' ? 220 : source==='pipes' ? -175 : 135;
	if (source==='face') {
		strike();
		h.x = -200;
		for (let i=0;i<43;i++) room.step(dt);
	}
	if (source==='pipes') for (let i=0;i<5;i++) strike();
	const first = enemy(room,h,'bloater',x,0,1);
	const sign = Math.sign(x);
	const next = enemy(room,h,'ghoul',x+sign*55,0,1);
	next.elite = 'volatile';
	const last = enemy(room,h,'ghoul',x+sign*105,0,1);
	if (source==='face') h.x=100;
	const credited = [];
	const kill = room.killEnemy;
	room.killEnemy = function (foe, owner, src, ...rest) {
		credited.push([foe.id, owner?.pid, src.weapon, !!src.bossItem]);
		return kill.call(this,foe,owner,src,...rest);
	};
	b.debts = [{paid:6,kills:0,end:room.time+3}];
	room.rebuildGrid();
	if (source==='ward') {
		b.runes = 4;
		room.hurtPlayer(h,1);
	} else if (source==='pipes') strike();
	for (let i=0;i<51;i++) room.step(dt);
	assert.ok(first.dead && next.dead && last.dead && !dummy.dead);
	assert.deepEqual(credited,[
		[first.id,h.pid,source,true], [next.id,h.pid,'blast',true], [last.id,h.pid,'blast',true],
	]);
	assert.equal(h.dmgBy.blast,2);
	assert.equal(h.kills,3);
	assert.equal(b.souls ?? 0,0);
	assert.equal(b.debts[0].kills,0);
	assert.equal(b.pipes ?? 0,0);
	assert.equal(b.echoes?.length ?? 0,0);
	assert.equal(b.runes,0);
});

test('Подтверждение Троса действует один раз и только на свой незакрытый рывок',()=>{
	const {room,h} = party('rope');
	const requests = [];
	room.send=(_pid,msg)=>{ if (msg.t==='dash-hold') requests.push(msg); };
	dash(room,h,true);
	for (let i=0;i<5;i++) room.step(dt);
	const [first]=requests;
	assert.ok(first);
	room.handle(h.pid,{...first,t:'dash-release'});
	room.handle(h.pid,first);
	assert.equal(h.bossItems.ready.rope,undefined);
	h.x=0; h.dashReadyAt=0;
	dash(room,h,true);
	for (let i=0;i<5;i++) room.step(dt);
	const second=requests[1];
	room.handle(h.pid,first);
	room.handle(h.pid,{...second,run:'другой'});
	assert.equal(h.bossItems.ready.rope,undefined);
	room.handle(h.pid,second);
	const ferry=h.dash;
	assert.ok(ferry.ferry);
	room.handle(h.pid,second);
	assert.equal(h.dash,ferry);
});

for (const item of ['lamp','pin-doll','catcher-glove','duo-chain','strange-hide']) {
	for (const firstKind of ['bloater','volatile']) test(item+' — две ступени взрыва, первая '+firstKind,()=>{
		const {room,h,ally}=makeParty('stormcaller',[item,'debt','lantern','ward','pipes']);
		room.moveEnemies=()=>null;
		ally.x=item==='duo-chain'?240:570;
		const kit=h.bossItems;
		const x=item==='catcher-glove'?290:item==='lamp'?150:95;
		const first=enemy(room,h,firstKind==='bloater'?'bloater':'brute',x,0,1000);
		first.hp=1;
		// Кукла выбирает элиту. Предметный удар добивает её в пределах бюджета.
		if (firstKind==='volatile') first.elite='volatile';
		else if (item==='pin-doll') first.elite='armored';
		room.rebuildGrid();
		if (item==='lamp') {
			kit.flames=3;
			h.weapons.get(h.startWeapon).t=0;
		} else if (item==='catcher-glove') {
			room.hostile.push({id:room.nextId++,x:35,y:0,vx:0,vy:0,r:3,life:2,dmg:1,from:'spitter'});
			dash(room,h);
		} else if (item==='pin-doll' || item==='strange-hide') {
			const fodder=enemy(room,h,'ghoul',x-36,0,1);
			if (item==='strange-hide') kit.hide={kind:'volatile',start:0,end:25};
			room.step(dt);
			room.hurtEnemy(fodder,2,item==='pin-doll'?ally:h);
		}
		for (let i=0;i<30 && !first.dead;i++) room.step(dt);
		assert.ok(first.dead,'первичный удар');
		assert.ok(h.dmgBy[item==='lamp'?h.startWeapon:item]>0);
		h.weapons.get(h.startWeapon).t=Infinity;
		const beyond=d=>item==='lamp'?[x+d,0]:[x,d];
		const second=enemy(room,h,firstKind==='bloater'?'brute':'bloater',...beyond(55),1);
		if (firstKind==='bloater') second.elite='volatile';
		const last=enemy(room,h,'ghoul',...beyond(110),1);
		const witness=enemy(room,h,'brute',...beyond(111),1000);
		// Только взрывы достают за пределы рывка, кукольной связи и шнура.
		const kills=h.kills, souls=kit.souls ?? 0, pipes=kit.pipes ?? 0;
		ally.bossItems.ids.push('ward');
		[ally.x,ally.y]=beyond(12);
		ally.iframes=0;
		const taken=ally.taken;
		kit.debts=[{paid:6,kills:9,end:room.time+3}];
		for (let i=0;i<52;i++) room.step(dt);
		assert.ok(second.dead && last.dead);
		assert.equal(h.kills,kills+2);
		assert.equal(witness.maxHp-witness.hp,ENEMIES.bloater.blastEnemyDmg);
		assert.equal(h.dmgBy.blast,2+ENEMIES.bloater.blastEnemyDmg);
		assert.equal(kit.souls ?? 0,souls);
		assert.equal(kit.debts[0]?.kills,9);
		assert.equal(kit.pipes ?? 0,pipes);
		assert.ok(ally.taken>taken,'взрыв задел носителя Оберега');
		assert.equal(ally.bossItems.runes,0);
	});
}

for (const item of ['duo-chain','strange-hide']) for (const reason of ['взлёт','падение','обрыв']) test(item+' при прерывании рывка — '+reason,()=>{
	const {room,h,ally}=party(item);
	const chainOwner=item==='duo-chain'?h:ally, partner=chainOwner===h?ally:h;
	if (chainOwner===ally) ally.bossItems.ids.push('duo-chain');
	ally.x=170;
	if (reason==='взлёт') {
		room.handle(h.pid,{t:'evolution-ready'});
		room.time=nextMoment(room,h)-3*dt;
	}
	if (item==='strange-hide') h.bossItems.hide={kind:'blink',start:room.time,end:room.time+25};
	room.step(dt);
	dash(room,h);
	room.step(dt);
	assert.ok(h.dash && chainOwner.bossItems.partner===partner.pid);
	const x=h.x, end=h.bossItems.hide?.end;
	if (reason==='взлёт') {
		room.step(dt); assert.ok(h.flight);
		room.handle(h.pid,{t:'evolution-pick',id:h.flight.id,i:0});
	} else {
		if (reason==='падение') room.hurtPlayer(h,1e6,'boss:shot');
		else { room.setOffline(h.pid,true); room.setOffline(h.pid,false); }
		assert.equal(h.st,1);
		room.manualRevive(h,[ally]);
	}
	room.step(dt);
	assert.equal(h.dash,null);
	assert.equal(h.x,x);
	assert.ok(!chainOwner.bossItems.partner);
	const key=room.snapshot().bossItems[h.pid];
	assert.equal(key.hide?.end,end);
	for (let i=0;i<62;i++) room.step(dt);
	assert.equal(chainOwner.bossItems.partner,partner.pid);
});
