import assert from 'node:assert/strict';
import { Hub, Room } from './game.js';
const sent=[];
const hub = new Hub((pid,m)=>sent.push([pid,m]));
let writes=0;
hub.onRunEnd=()=>writes++;
for (let i=1;i<=8;i++) hub.addPlayer(i,'Hero '+i);
hub.handle(1,{t:'create',ruleset:'living',mode:'night',hero:'ranger',heroes:['knight']});
const room=hub.players.get(1).room;
assert.equal(room.ruleset,'living');
assert.equal(room.runLength,600);
assert.equal(room.members.get(1).hero,'ranger');
assert.equal(hub.roomList()[0].ruleset,'living');
room.handle(1,{t:'ruleset',id:'horde'});
room.handle(1,{t:'mode',mode:'night'});
room.handle(1,{t:'daily',on:true});
assert.equal(room.mode,'lunch');
assert.equal(room.dailySelected,false);
assert.equal(room.ruleset,'living');
hub.handle(2,{t:'join',code:room.code,hero:'ranger'});
assert.equal(room.size,2);
assert.notEqual(room.members.get(2).hero,'ranger');
assert(room.start());
const h=room.heroes.get(1);
room.addXp(h,200);
assert(h.offer && h.queue>0);
const before=h.queue, epoch=h.offerEpoch, first=structuredClone(h.offer);
room.resync(1);
assert.deepEqual(h.offer,first);
assert.equal(h.offerEpoch,epoch);
room.handle(1,{t:'pick',i:0});
assert.deepEqual(h.build,{});
const pick={t:'pick',i:0,offerEpoch:epoch};
room.handle(1,pick);
room.handle(1,pick);
assert.equal(h.build[first[0].id],1);
assert.equal(h.queue,before-1);
const choose=(hero,act='pick')=>room.handle(hero.pid,{t:act,i:0,offerEpoch:hero.offerEpoch});
while(h.offer) choose(h);
assert.equal(h.weapons.size,1);
assert.equal(h.passives.size,0);
room.grantOffer(h);
const xp=h.xp, level=h.level;
choose(h,'skip');
assert(h.xp===xp+10 || h.level>level);
h.level=12;
room.heroes.get(2).level=12;
room.lateJoin=true;
assert.equal(room.beginLateJoin(3,'Late','witch'),null);
const late=room.lateDrafts.get(3);
assert.equal(late.queue,8);
room.resync(3);
while(late.offer) choose(late,'skip');
assert.equal(late.xp,0);
assert.equal(room.heroes.get(3),late);
room.finish(true);
assert.equal(writes,0);
assert.equal(room.lastLog.ranked,false);
assert.equal(room.lastLog.ruleset,'living');
assert(!room.overMsg.stats.some(p=>p.og || p.ach || p.bf));
assert.deepEqual(room.overMsg.stats[0].build,h.build);
room.toLobby();
assert(room.start());
assert.deepEqual(room.heroes.get(1).build,{});
const classic = new Room('ORIG',()=>{});
classic.addPlayer(1,'One','knight');
assert(classic.setRuleset('living'));
assert.equal(classic.ruleset,'pve');
console.log('Living room, one weapon, authoritative offers, late entry, replay and progression isolation OK');

const [a,b]=room.heroes.values();
room.time=534;
const lord=room.finaleLord([a,b],4);
assert.equal(room.hurtEnemy(lord,1e9,a),0);
room.time=lord.immuneT+.01;
room.hurtEnemy(lord,1e9,a);
assert.equal(room.hurtEnemy(lord,1e9,b),0);
assert.equal(room.bossKills,1);
room.tick(1/30);
assert.equal(room.overMsg.grade,2);
assert(room.overMsg.win);
assert.equal(writes,0);

// No inventory ceiling. This tests offers, recalculation and the actual
// reconnect message independently of the 8 × 70 real-time scenario.
import { CARDS } from '../public/shared/living.js';
import { draw } from './living-draft.js';
import { geometry } from '../public/shared/living-geometry.js';
const deep = new Room('DEEP', (pid,m) => { if (m.t === 'living') restored = structuredClone(m); });
let restored;
deep.setRuleset('living');
deep.addPlayer(1, 'Hero', 'ranger');
deep.start();
const holder = deep.heroes.get(1);
for (let i=0; i<11; ++i) {
	for (const id of Object.keys(CARDS)) deep.livingAward(holder,id,'test');
}
assert.equal(Object.values(holder.build).reduce((a,b)=>a+b),704);
assert.equal(geometry(holder.hero,holder.build).returns,3036);
const old = geometry(holder.hero,holder.build).damage;
restored = null;
deep.resync(1);
assert.deepEqual(restored.build,holder.build);
assert.equal(holder.weapons.size,1);
const possible = new Set();
let seed = 121;
const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2**32;
for (let i=0; i<4000 && possible.size<64; i++) {
	const source = ['gold','boss','level'][i%3];
	for (const card of draw(holder,source,random)) if (CARDS[card.id]) {
		assert.equal(card.level,12);
		possible.add(card.id);
	}
}
assert.equal(possible.size,64);
deep.livingAward(holder,'power','level');
deep.resync(1);
assert.equal(restored.build.power,12);
assert(geometry(holder.hero,restored.build).damage>old);
console.log('PASS 704 cards, reconnect and every next copy remains available');

{
	const r = new Room('BELL', () => {});
	r.setRuleset('living');
	r.addPlayer(1, 'Bell', 'herald');
	r.addPlayer(2, 'Ally', 'ranger');
	assert.ok(r.start());
	const [a, b] = r.heroes.values();
	b.x = a.x;
	b.y = a.y;
	b.build.bloodshield = 1;
	function ring() {
		a.verb.bell = 40;
		a.dash = { x: 1, y: 0 };
		r.onDashStart(a);
		assert.equal(a.verb.bell, 0);
	}
	ring();
	assert.equal(b.guard, 4);
	assert.equal(b.verbHasteT, 4);
	assert.equal(a.support.healing, 0);
	b.hp -= 1;
	ring();
	assert.equal(b.hp, b.maxHp);
	assert.equal(b.guard, 7);
	assert.equal(a.support.healing, 1);
	assert.equal(a.verb.stats.healed, 1);
	b.offline = true;
	b.hp -= 2;
	ring();
	assert.equal(r.healSupport(a, b, 4), 0);
	assert.equal(b.hp, b.maxHp - 2);
	assert.equal(b.guard, 7);
	assert.equal(a.support.healing, 1);
}

import { logText } from './runlog.js';
{
	const r = new Room('TEXT', () => {});
	r.setRuleset('living');
	r.addPlayer(1, 'Hero', 'ranger');
	assert.ok(r.start());
	r.heroes.get(1).dmgBy.knives = 100;
	r.livingAward(r.heroes.get(1), 'power', 'level', 2);
	r.time = 514;
	r.livingAward(r.heroes.get(1), 'galvanism', 'outposts');
	r.livingAward(r.heroes.get(1), 'fuse', 'level');
	r.livingAward(r.heroes.get(1), 'bloodshield', 'boss');
	r.finish(true);
	const classic = new Room('CLASSIC', () => {});
	classic.addPlayer(1, 'Hero', 'ranger');
	classic.setMode('lunch');
	assert.ok(classic.start());
	classic.finish(true);
	const normal = logText(classic.lastLog);
	assert.match(normal, /режим «Обед»/);
	assert.match(normal, /слоты 6 \+ 4/);
	assert.match(r.lastLog.summary[0], /Орда 2\.0/);
	for (const log of [r.lastLog, { ...r.lastLog, summary: classic.lastLog.summary }, { ...r.lastLog, summary: [r.lastLog.summary[0]] }]) {
		const text = logText(log);
		assert.match(text.split('\n')[0], /Орда 2\.0.*10:00/);
		assert.match(text, /Три ножа · Сила ×2/);
		assert.match(text, /Три ножа 100%/);
		assert.doesNotMatch(text, /Ножи 100%/);
		assert.match(text, /Легендарные находки.*Гальванизм.*аванпосты.*8:34.*Кровавый щит.*босс/);
		assert.match(text, /Выбор из троек/);
		assert.doesNotMatch(text.split('\n\n')[0], /Легендарные находки.*Запал/);
		assert.doesNotMatch(text, /режим «Обед»|слоты 6 \+ 4|разгоны: предложено|Эволюций и связок/);
	}
}
