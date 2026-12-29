import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './game.js';
import { tickBossFields, hideKind } from './boss-items.js';
import { castArsenal, nativeItemStrike } from './arsenal-combat.js';
import { nextMoment } from './evolution-moment.js';
import { HEROES } from '../public/shared/content.js';

function arena(n, send = () => {}) {
	const r = new Room('LOOT', send, {smithy:true,forgeItems:true,forgeLevels:true});
	Object.keys(HEROES).slice(0,n).forEach((id,i)=>r.addPlayer(i+1,String(i+1),id));
	r.start();
	const party=[...r.heroes.values()];
	for (const h of party) Object.assign(h,{x:0,y:0,ward:0});
	return {r,h:party[0],party};
}
test('Лампада растёт с момента выбора, рана гасит два языка, ключ помнит оставшиеся',()=>{
	const {r,h}=arena(1);
	const base=nativeItemStrike(r,h).power;
	h.bossItems.ids.push('lamp');
	tickBossFields(r,.03);
	for (const at of [5,10,15,20,25]) {r.time=at;tickBossFields(r,.03);}
	assert.equal(h.bossItems.flames,4);
	assert.ok(Math.abs(nativeItemStrike(r,h).power/base-1.48)<1e-10);
	r.hurtPlayer(h,10);
	assert.equal(r.snapshot().bossItems[h.pid].flames,2);
});
test('Шкура достаётся за четверть и добивание, сменяется и истекает',()=>{
	const {r,h,party}=arena(2);
	for (const p of party) p.bossItems.ids.push('strange-hide');
	const elite=r.spawnEnemy('brute',party,1,[90,0]);
	elite.elite='fast';
	r.hurtEnemy(elite,elite.maxHp*.3,h);
	r.hurtEnemy(elite,elite.maxHp,party[1]);
	for(const p of party) assert.equal(hideKind(r,p),'fast');
	const next=r.spawnEnemy('ghoul',party,1,[60,0]);next.elite='armored';r.killEnemy(next,h);
	assert.equal(hideKind(r,h),'armored');r.time=25;
	assert.equal(hideKind(r,party[1]),null);
});
test('Восемь гвоздей делят запрет босса, не тратятся на иммунитет и предметный урон',()=>{
	const {r,h,party}=arena(8), boss=r.spawnBoss('ram',party,0);
	boss.hp=boss.maxHp=1e5;
	for(const p of party) p.bossItems.ids.push('coffin-nail');
	boss.immuneT=1;r.hurtEnemy(boss,2,h,r.srcOf(h.startWeapon));assert.equal(boss.nail,undefined);
	r.time=1;
	const {src}=nativeItemStrike(r,h);r.hurtEnemy(boss,2,h,src);assert.equal(boss.nail,undefined);
	boss.bs='dash';
	for(const p of party)r.hurtEnemy(boss,2,p,r.srcOf(p.startWeapon));
	assert.equal(boss.nail.end,4);assert.equal(boss.bs,'rest');
	assert.equal(party.filter(p=>p.bossItems.ready['coffin-nail']).length,1);
	r.time=15.9;r.hurtEnemy(boss,2,party[1],r.srcOf(party[1].startWeapon));assert.equal(boss.nail.end,4);
	r.time=16;r.hurtEnemy(boss,2,party[1],r.srcOf(party[1].startWeapon));assert.equal(boss.nail.end,19);
});

test('Узел приходит после гибели рядового от союзника, общие пределы восьми Кукол',()=>{
	const {r,h,party}=arena(8),boss=r.spawnBoss('ram',party,0);
	Object.assign(boss,{x:180,y:0,hp:200,maxHp:200});
	for(const p of party) p.bossItems.ids.push('pin-doll');
	for(let i=0;i<12;i++) {
		const mob=r.spawnEnemy('ghoul',party,1,[80,0]);
		tickBossFields(r,.03);r.killEnemy(mob,h);
		const prev=boss.hp;
		r.time+=.01;tickBossFields(r,.01);assert.equal(boss.hp,prev);
		r.time+=1;tickBossFields(r,.03);
		assert.ok((boss.itemLimits?.times.length || 0)<=5);
	}
	assert.equal(boss.hp,120);
	assert.ok([...boss.itemLimits.shares.values()].every(v=>v<=50));
});
test('Перчатка ловит восемь выстрелов на пути, выпускает все и делит шесть ударов по боссу',()=>{
	const {r,h,party}=arena(1),boss=r.spawnBoss('gunner',party,0);
	h.bossItems.ids.push('catcher-glove');Object.assign(boss,{x:350,y:0,hp:1e6,maxHp:1e6});
	r.handle(h.pid,{t:'dash',run:r.runLog.id,request:1,expiresAt:Date.now()+1000,x:1,y:0});
	for(let i=0;i<9;i++)r.hostile.push({id:r.nextId++,x:50+i,y:0,vx:0,vy:0,life:4,dmg:1,from:'boss:shot'});
	for(let i=0;i<10;i++)r.step(1/30);
	assert.equal(r.bossFields.filter(f=>f.id==='catcher-glove').length,8);
	r.time+=1;tickBossFields(r,.03);
	const {src,power}=nativeItemStrike(r,h);
	assert.ok(Math.abs(h.dmgBy['catcher-glove']-6*power*src.smithy.boss)<1e-6);
});
test('Цепи замыкаются треугольником, рвутся на дистанции, падении, обрыве и выходе',()=>{
	for(const action of ['distance','down','offline','leave']) {
		const {r,h,party:[,b,c]}=arena(3);
		h.x=-140;b.x=120;c.x=0;c.y=200;
		for (const p of [h,b,c]) p.bossItems.ids.push('duo-chain');
		tickBossFields(r,.03);
		const pairs=new Set([h,b,c].map(p=>[p.pid,p.bossItems.partner].sort().join('-')));
		assert.equal(pairs.size,3);assert.ok(![h,b,c].some(p=>!p.bossItems.partner));
		const mate=r.heroes.get(h.bossItems.partner);
		if(action==='distance')mate.x+=800;
		if(action==='down')mate.st=1;
		if(action==='offline')r.setOffline(mate.pid,true);
		if(action==='leave')r.removePlayer(mate.pid);
		tickBossFields(r,.03);assert.ok(![...r.heroes.values()].some(p=>p.bossItems.partner===mate.pid));
		if(action==='leave')continue;
		if(action==='distance')mate.x-=800;
		if(action==='offline')r.setOffline(mate.pid,false);
		mate.st=0;
		tickBossFields(r,.03);assert.equal(h.bossItems.partner,undefined);
		r.time+=2;tickBossFields(r,.03);assert.ok(h.bossItems.partner);
	}
});
test('Два Венца уводят ближнюю толпу, Рой исключает мышь, Призрачный защищён в рывке',()=>{
	const {r,h,party:[,b,c]}=arena(3);h.x=200;b.x=-350;c.x=1;
	h.bossItems.ids.push('cursed-crown','swarm','strange-hide');b.bossItems.ids.push('cursed-crown');
	const mob=r.spawnEnemy('ghoul',[h],1,[0,0]),bat=r.spawnEnemy('bat',[h],1,[0,0]);
	r.rebuildGrid();r.moveEnemies(.1,[h,b,c]);assert.ok(mob.x>0);assert.ok(bat.x<0);
	for(let i=0;i<25;i++)r.spawnEnemy('ghoul',[h],1,[h.x+i,h.y]);
	tickBossFields(r,.03);assert.ok(h.bossItems.pack>=25);
	h.bossItems.hide={kind:'blink',start:0,end:25};h.dash={left:.1};
	const hp=h.hp;r.hurtPlayer(h,20);assert.equal(h.hp,hp);
	delete h.dash;r.hurtPlayer(h,20);assert.ok(h.hp<hp);
});

const newer=['lamp','strange-hide','coffin-nail','pin-doll','catcher-glove','duo-chain','cursed-crown'];
for(const item of newer) for(const other of ['horns','rope','face','anchor']) test(item+' вместе с '+other+' в Room.step',()=>{
	let hold;
	const {r,h,party:[,ally]}=arena(2,(pid,msg)=>{ if (pid===1 && msg.t==='dash-hold') hold=msg; }), b=h.bossItems;
	b.ids.push(item,other);
	r.time=10;ally.x=320;h.iframes=ally.iframes=30;
	const boss=r.spawnBoss('gunner',[h,ally],1);
	Object.assign(boss,{x:290,y:0,hp:1e6,maxHp:1e6});
	const crowd=Array.from({length:8},(_,i)=>{
		const mob=r.spawnEnemy('brute',[h],1,[60+i*4,0]);
		mob.hp=mob.maxHp=1e4;return mob;
	});
	if(item==='lamp') b.nextFlame=r.time;
	if(item==='strange-hide') {const e=crowd.pop();e.elite='fast';r.killEnemy(e,h);}
	tickBossFields(r,.03);
	if(item==='pin-doll') r.killEnemy(b.threads[0],ally);
	if(item==='coffin-nail') r.hurtEnemy(boss,1,h,r.srcOf(h.startWeapon));
	r.hostile.push({id:r.nextId++,x:65,y:0,vx:0,vy:0,life:3,dmg:1,from:'boss:shot'});
	r.handle(h.pid,{t:'dash',run:r.runLog.id,request:1,expiresAt:Date.now()+1000,x:1,y:0,held:true});
	const actions=new Set();
	let linked=false, taunted=false, carried=false;
	for(let i=0;i<75;i++){
		r.step(1/30);
		if (hold) { r.handle(h.pid,hold); hold=null; }
		for(const f of r.bossFields) if(f.pid===h.pid) actions.add(f.id);
		linked ||= !!b.partner; taunted ||= b.pack>=5; carried ||= crowd.some(e=>e.hornCarrier);
	}
	if(other==='horns') assert.ok(carried && actions.has('horns'));
	if(other==='rope') assert.ok(b.shieldUntil>r.time && actions.has('rope'));
	if(other==='face') assert.ok(b.shade && actions.has('face'));
	if(other==='anchor')assert.ok(b.ready.anchor>r.time && actions.has('anchor'));
	if(item==='lamp')assert.ok(b.flames>=1);
	if(item==='strange-hide')assert.equal(hideKind(r,h),'fast');
	if(item==='coffin-nail')assert.ok(actions.has(item) && b.ready[item]>r.time);
	if(item==='pin-doll' || item==='catcher-glove')assert.ok(actions.has(item) && h.dmgBy[item]>0);
	if(item==='duo-chain')assert.ok(linked && h.dmgBy[item]>0);
	if(item==='cursed-crown')assert.ok(taunted);
	for(const e of crowd) assert.ok(!e.hornCarrier && !e.chain && !(e.stunT>r.time && other==='anchor'));
});

test('Взлёт на такте рывка: Рога бросают рядового, Перчатка выпускает выстрел, эволюция и рука сохраняются',()=>{
	const {r,h,party}=arena(2);
	h.bossItems.ids.push('horns','catcher-glove');
	r.handle(h.pid,{t:'evolution-ready'});
	r.time=nextMoment(r,h)-1/30;
	const reward=r.spawnBoss('ram',party,0);r.killEnemy(reward,h);
	const body=r.spawnEnemy('brute',party,1,[45,0]);body.hp=body.maxHp=1e5;
	r.hostile.push({id:r.nextId++,x:30,y:0,vx:0,vy:0,life:4,dmg:1,from:'spitter'});
	r.handle(h.pid,{t:'dash',run:r.runLog.id,request:1,expiresAt:Date.now()+1000,x:1,y:0});
	for(let i=0;i<20;i++)r.step(1/30);
	assert.ok(h.flight);assert.ok(h.dmgBy['catcher-glove']>0);
	assert.ok(!body.hornCarrier);assert.ok(h.bossItems.queue.length || h.bossItems.hand);
	r.handle(h.pid,{t:'evolution-pick',id:h.flight.id,i:0});
	for(let i=0;i<33;i++)r.step(1/30);
	assert.equal(h.st,0);assert.ok(h.bossItems.hand);
	r.handle(h.pid,{t:'boss-pick',id:h.bossItems.hand.id,i:0});
	assert.equal(h.bossItems.ids.length,3);
});

test('Предел Куклы у Владыки общий для восьмерых и учитывает усиленный урон',()=>{
	const {r,h,party}=arena(8), boss=r.spawnBoss('ram',party,0);
	Object.assign(boss,{x:90,y:0,hp:500,maxHp:500,finLord:true,by:new Map()});
	for(const p of party)p.bossItems.ids.push('pin-doll');
	for(let i=0;i<10;i++){
		const m=r.spawnEnemy('ghoul',party,1,[30,0]);
		tickBossFields(r,.03);r.killEnemy(m,h);r.time+=1;tickBossFields(r,.03);
	}
	assert.equal(boss.hp,450);assert.equal(boss.itemLimits.total,50);
});
test('Вспыльчивая шкура не запускает соседнюю Куклу, Трубу или Гвоздь',()=>{
	const {r,h,party}=arena(1), b=h.bossItems;
	b.ids.push('strange-hide','pin-doll','pipes','coffin-nail','lantern');
	b.hide={kind:'volatile',start:0,end:25};b.pipes=5;
	const boss=r.spawnBoss('ram',party,0);
	Object.assign(boss,{x:80,y:0,hp:5e4,maxHp:5e4});
	const a=r.spawnEnemy('ghoul',party,1,[30,0]), second=r.spawnEnemy('ghoul',party,1,[45,0]);
	second.hp=1;tickBossFields(r,.03);r.killEnemy(a,h);
	assert.ok(second.dead);assert.equal(b.missiles.length,1);assert.equal(b.pipes,5);
	assert.equal(boss.nail,undefined);assert.equal(b.souls,1);
});
test('Кровопийца лечит максимум четыре в секунду, Броня снимает 35% входящего урона',()=>{
	const {r,h,party}=arena(1),b=h.bossItems;
	b.ids.push('strange-hide');
	const elite=r.spawnEnemy('brute',party,1,[90,0]);elite.elite='leech';r.killEnemy(elite,h);
	const target=r.spawnEnemy('brute',party,1,[90,0]);target.hp=1e5;h.hp=30;
	for(let i=0;i<40;i++)r.hurtEnemy(target,1,h,r.srcOf(h.startWeapon));
	assert.equal(h.hp,34);
	r.time=1;for(let i=0;i<10;i++)r.hurtEnemy(target,1,h,r.srcOf(h.startWeapon));
	assert.equal(h.hp,36);
	h.hp=h.maxHp;const max=h.hp;r.hurtPlayer(h,10);const base=max-h.hp;
	h.hp=max; b.hide={kind:'armored',start:1,end:26};r.hurtPlayer(h,10);
	assert.ok(Math.abs(max-h.hp-base*.65)<1e-7);
});

test('Две половины продолжают общий предел Гвоздей и Кукол из первой фазы',()=>{
	const {r,h,party}=arena(8), twin=r.spawnBoss('twin',party,0);
	Object.assign(twin,{x:120,y:0,hp:400,maxHp:400});
	for(const p of party)p.bossItems.ids.push('coffin-nail','pin-doll');
	r.hurtEnemy(twin,1,h,r.srcOf(h.startWeapon));
	function killAt(target) {
		for(const p of party) {p.x=target.x;p.y=target.y;}
		const m=r.spawnEnemy('ghoul',party,1,[target.x+45,target.y]);
		tickBossFields(r,.03);r.killEnemy(m,h);r.time+=1;tickBossFields(r,.03);
	}
	killAt(twin);r.splitTwin(twin);
	const [left,right]=r.bosses;
	r.hurtEnemy(right,1,party[1],r.srcOf(party[1].startWeapon));
	assert.equal(right.nail,undefined);
	for(let i=0;i<10;i++)killAt(i%2?right:left);
	assert.equal(left.itemLimits.total,160);
	assert.equal(right.itemLimits,twin.itemLimits);
});

test('Ближняя Перчатка перехватывает один замороженный выстрел, волна Владыки проходит',async()=>{
	const {r,h,party:[,b]}=arena(2);
	const {stepMobility}=await import('./mobility.js');
	for(const p of [h,b])p.bossItems.ids.push('catcher-glove');
	h.x=0;b.x=30;
	for(const p of [h,b])r.handle(p.pid,{t:'dash',run:r.runLog.id,request:1,expiresAt:Date.now()+1000,x:1,y:0});
	const shot={id:r.nextId++,x:65,y:0,vx:100,vy:0,r:2,life:2,dmg:1,sandAt:0,sandUntil:3};
	const wave={...shot,id:r.nextId++,pct:.1,from:'boss:fan'};
	r.hostile.push(shot,wave);r.time=1/30;stepMobility(r,1/30);r.updateHostile(1/30);
	assert.equal(b.dash.glove.count,1);assert.equal(h.dash.glove.count,0);
	assert.deepEqual(r.hostile,[wave]);assert.ok(r.fx.some(e=>e[0]==='epend' && e[1]===shot.id && e[3]===65));
});
test('Гвоздь Владыки держит секунду и допускает следующий из восьми через двадцать',()=>{
	const {r,h,party}=arena(8),boss=r.spawnBoss('gunner',party,0);
	Object.assign(boss,{finLord:true,by:new Map(),hp:1e5,maxHp:1e5});
	for(const p of party)p.bossItems.ids.push('coffin-nail');
	r.time=1;for(const p of party)r.hurtEnemy(boss,1,p,r.srcOf(p.startWeapon));
	assert.equal(boss.nail.end,2);
	r.time=20.99;r.hurtEnemy(boss,1,party[1],r.srcOf(party[1].startWeapon));assert.equal(boss.nail.end,2);
	r.time=21;r.hurtEnemy(boss,1,party[1],r.srcOf(party[1].startWeapon));assert.equal(boss.nail.end,22);
	assert.equal(h.bossItems.ready['coffin-nail'],26);
});

for (const flames of [0, 4]) test('Второй тик лужи и взрыв за её краем, языков Лампады ' + flames, () => {
	const room = new Room('TICK', () => {}, {smithy:true, forgeItems:true, forgeLevels:true});
	room.addPlayer(1, '1', 'alchemist');
	room.start();
	room.spawn = () => {};
	room.moveEnemies = () => {};
	const h = room.heroes.get(1);
	Object.assign(h, {x:0, y:0, hp:40, iframes:100});
	h.mods.regen = 0;
	for (const w of h.weapons.values()) w.t = Infinity;
	Object.assign(h.bossItems, {ids:flames ? ['lamp','lantern','debt'] : ['lantern','debt'],
		flames, nextFlame:100, souls:0, debts:[{paid:6,kills:8,end:4}]});
	const step = n => { for (let i = 0; i < n; i++) room.step(1/30); };
	const enemy = (type, x, y, hp) => {
		const e = room.spawnEnemy(type, [h], 1, [x,y]);
		e.hp = e.maxHp = hp;
		return e;
	};
	enemy('brute', 140, 0, 1e6);
	room.rebuildGrid();
	castArsenal(room, h, h.startWeapon, {t:0}, 1/30, 1, room.srcOf(h.startWeapon));
	step(9);
	const z = room.puddles.find(p => p.tag === 'mixture');
	const tick = 7.83 * (1 + .12 * flames);
	assert.ok(Math.abs(z.dmg - tick) < 1e-8);
	const bloater = enemy('bloater', z.x, z.y + z.r - 1, tick * 1.45);
	const outside = enemy('ghoul', z.x, z.y + z.r + 29, 1);
	// Между броском и добиванием усиление уже погасло.
	h.bossItems.flames = 0;
	const hits = [], hurt = room.hurtEnemy;
	room.hurtEnemy = function(e, amount, owner, src, ...args) {
		const damage = hurt.call(this, e, amount, owner, src, ...args);
		if ((e === bloater || e === outside) && damage > 0)
			hits.push([e.id, owner.pid, src.weapon, +damage.toFixed(4), !!src.lampBoost, !!src.bossItem]);
		return damage;
	};
	step(45);
	assert.equal(bloater.dead && outside.dead, true);
	assert.deepEqual([h.bossItems.souls, h.hp, h.bossItems.debts.length], flames ? [1,40,1] : [2,46,0]);
	const poolHit = [bloater.id, h.pid, 'flask', +tick.toFixed(4), !!flames, false];
	assert.deepEqual(hits, [poolHit, poolHit, [outside.id,h.pid,'blast',30,false,!!flames]]);
});

for (const [flames, stormBoost] of [[0,false],[4,false],[0,true]])
	test('Разряд лужи от молнии напарницы, языков у Алхимика ' + flames + ', усилена молния: ' + stormBoost, () => {
		const room = new Room('BOLT', () => {}, {smithy:true, forgeItems:true, forgeLevels:true});
		room.addPlayer(1, '1', 'alchemist');
		room.addPlayer(2, '2', 'stormcaller');
		room.start();
		room.spawn = () => {};
		room.moveEnemies = () => {};
		const h = room.heroes.get(1), ally = room.heroes.get(2);
		for (const hero of [h, ally]) {
			Object.assign(hero, {x:0, y:0, hp:40, iframes:100});
			hero.mods.regen = 0;
			for (const w of hero.weapons.values()) w.t = Infinity;
		}
		Object.assign(h.bossItems, {ids:flames ? ['lamp','lantern','debt'] : ['lantern','debt'],
			flames, nextFlame:100, souls:0, debts:[{paid:6,kills:8,end:4}]});
		const step = n => { for (let i = 0; i < n; i++) room.step(1/30); };
		const brute = room.spawnEnemy('brute', [h], 1, [140,0]);
		brute.hp = brute.maxHp = 1e6;
		room.rebuildGrid();
		castArsenal(room, h, h.startWeapon, {t:0}, 1/30, 1, room.srcOf(h.startWeapon));
		step(9);
		const z = room.puddles.find(p => p.tag === 'mixture');
		assert.equal(z.lab, true);
		brute.x = 1000;
		const bloater = room.spawnEnemy('bloater', [h], 1, [z.x, z.y+z.r-1]);
		const outside = room.spawnEnemy('ghoul', [h], 1, [z.x, z.y+z.r+29]);
		bloater.hp = bloater.maxHp = 1000;
		outside.hp = outside.maxHp = 1;
		room.hurtEnemy(bloater, 1, ally, {...room.srcOf(ally.startWeapon), tags:['shock'], lampBoost:stormBoost});
		assert.equal(z.charged, true);
		const bolt = z.dmg * 2.4;
		bloater.hp = bolt * .95;
		h.bossItems.flames = 0;
		const hits = [], hurt = room.hurtEnemy;
		room.hurtEnemy = function(e, amount, owner, src, ...args) {
			const damage = hurt.call(this, e, amount, owner, src, ...args);
			if ((e === bloater || e === outside) && damage > 0)
				hits.push([e.id, owner.pid, src.weapon, +damage.toFixed(4), !!src.lampBoost, !!src.bossItem]);
			return damage;
		};
		step(45);
		assert.equal(bloater.dead && outside.dead, true);
		assert.deepEqual(hits, [[bloater.id,h.pid,'flask',+bolt.toFixed(4),!!flames,false],
			[outside.id,h.pid,'blast',30,false,!!flames]]);
		assert.deepEqual([h.bossItems.souls, h.hp, h.bossItems.debts.length], flames ? [1,40,1] : [2,46,0]);
	});

for (const hero of Object.keys(HEROES)) test(hero + ' — каждый контакт выпущенного оружия помнит огонь', () => {
	for (const flames of [0,4]) {
		const r = new Room('CAST', () => {}, {smithy:true,forgeItems:true,forgeLevels:true});
		r.addPlayer(1,'1',hero); r.start();
		r.spawn = () => {}; r.moveEnemies = () => {};
		const h = r.heroes.get(1);
		h.x = h.y = 0; h.iframes = 100;
		for (const w of h.weapons.values()) w.t = Infinity;
		Object.assign(h.bossItems, {ids:['lamp'],flames,nextFlame:100});
		Object.assign(h.arsenal,{special:1,teeth:1,scythe:1,pin:1,blast:1});
		for (const x of [35,65,95]) {
			const target=r.spawnEnemy('brute',[h],1,[x,0]);
			target.hp=target.maxHp=1e6;
		}
		r.rebuildGrid();
		const contacts=[], hurt=r.hurtEnemy;
		r.hurtEnemy=function(e,amount,owner,src,...args) {
			const dealt=hurt.call(this,e,amount,owner,src,...args);
			if (dealt>0 && owner===h) contacts.push([r.time,src]);
			return dealt;
		};
		castArsenal(r,h,h.startWeapon,{t:0},1/30,1,r.srcOf(h.startWeapon));
		h.bossItems.flames=4-flames;
		for (let i=0; i<78; i++) r.step(1/30);
		assert.ok(contacts.some(([time,src])=>time>0 && src.weapon===h.startWeapon));
		for (const [,src] of contacts) {
			// У сети собственный урон от уровня, он не входит в удар родной молнии.
			if (hero === 'stormcaller' && src.weapon === 'verb_stormcaller') {
				assert.equal(!!src.lampBoost,false);
				continue;
			}
			assert.equal(src.weapon,h.startWeapon);
			assert.equal(!!src.lampBoost,!!flames,src.arsenalEffect ?? hero);
		}
	}
});

test('Горение, переходящий жар и соседний взрыв помнят источник сильнейшего огня', () => {
	for (const lampBoost of [false,true]) {
		const {r,h}=arena(1);
		const mob = x => r.spawnEnemy('bloater',[h],1,[x,0]);
		const e=mob(90);
		const src={...r.srcOf(h.startWeapon),lampBoost};
		r.time=2;
		r.burn(e,h,20,4,undefined,src);
		r.burn(e,h,1,2,undefined,{...src,lampBoost:!lampBoost});
		e.hp=1;
		r.burnTick(e,1);
		assert.equal(e.dead,true);
		assert.equal(!!r.blasts.at(-1).src.bossItem,lampBoost);
		const hot=mob(40), next=mob(50);
		r.addHeat(hot,h,80,src);
		r.rebuildGrid();
		r.jumpHeat(hot);
		assert.ok(next.heat>0);
		next.hp=1;
		r.heatTick(next,1);
		assert.equal(next.dead,true);
		assert.equal(!!r.blasts.at(-1).src.bossItem,lampBoost);
	}
});

test('Жар меняет происхождение вместе с владельцем большей доли', () => {
	const {r,h,party:[,ally]}=arena(2);
	const e=r.spawnEnemy('bloater',[h],1,[20,0]);
	r.addHeat(e,h,40,{lampBoost:true});
	r.addHeat(e,ally,4,{});
	assert.equal(e.heatOwner,h);
	assert.equal(e.heatSource.lampBoost,true);
	r.addHeat(e,ally,60,{});
	assert.equal(e.heatOwner,ally);
	e.hp=1;
	r.heatTick(e,1);
	assert.equal(e.dead,true);
	assert.equal(!!r.blasts.at(-1).src.bossItem,false);
});
