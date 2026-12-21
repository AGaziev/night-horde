import assert from 'node:assert/strict';
import { inviteCapacity } from './lobby-invites.js';
import { LIVING_SEATS, MAX_PLAYERS, TICK_HZ } from '../public/shared/content.js';
import { Hub, Room } from './game.js';
const sent=[];
const hub = new Hub((pid,m)=>sent.push([pid,m]));
let writes=0;
hub.onRunEnd=()=>writes++;
for (let i=1;i<=8;i++) hub.addPlayer(i,'Hero '+i);
hub.handle(1,{t:'create',ruleset:'living',mode:'lunch',hero:'ranger',heroes:['knight']});
const room=hub.players.get(1).room;
assert.equal(room.ruleset,'living');
assert.equal(room.runLength,900);
assert.equal(room.members.get(1).hero,'ranger');
assert.equal(hub.roomList()[0].ruleset,'living');
room.handle(1,{t:'ruleset',id:'horde'});
room.handle(1,{t:'mode',mode:'lunch'});
room.handle(1,{t:'daily',enabled:true});
assert.equal(room.mode,'night');
assert.equal(room.lobbyMsg().daily,null);
assert.equal(room.dailySelected,false);
assert.equal(room.ruleset,'living');
hub.handle(2,{t:'join',code:room.code,hero:'ranger'});
assert.equal(room.size,2);
assert.notEqual(room.members.get(2).hero,'ranger');
assert(room.start());
assert.equal(room.daily,null);
assert.equal(room.tscale,1);
assert.equal(room.xpMul,1);
assert.deepEqual(room.bossAt,[180,360,540,720,825]);
assert.deepEqual(room.finPlan,{warn:811,pre:815,lord:825,fight:75});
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
room.time=599;
room.lateJoin=true;
assert.equal(room.beginLateJoin(3,'Late','witch'),null);
const late=room.lateDrafts.get(3);
assert.equal(late.queue,8);
assert.equal(late.verb,null);
sent.length=0;
room.resync(3);
const restoredLate=sent.find(([pid,m])=>pid===3 && m.t==='late')[1];
assert.equal(restoredLate.mode,'night');
assert.equal(restoredLate.len,900);
assert.equal(restoredLate.until,600);
assert.equal(restoredLate.time,599);
while(late.offer) choose(late,'skip');
assert.equal(late.xp,0);
assert.equal(room.heroes.get(3),late);
room.time=600;
assert.match(room.beginLateJoin(4,'Too late','herald'),/присоединиться нельзя/);
sent.length=0;
room.resync(3);
const restoredStart=sent.find(([pid,m])=>pid===3 && m.t==='start')[1];
assert.equal(restoredStart.mode,'night');
assert.equal(restoredStart.len,900);
assert.equal(restoredStart.ruleset,'living');
// Jump between scheduled boundaries. The room still advances each one itself.
const tickAt = time => { room.time=time-1/30; room.tick(1/30); };
tickAt(815);
assert.ok(room.fin && !room.fin.lord);
tickAt(825);
assert.ok(room.fin.lord.hp>0);
tickAt(899);
assert.equal(room.state,'play');
tickAt(900);
assert.equal(room.overMsg.win,true);
assert.equal(room.overMsg.grade,1);
assert.equal(room.overMsg.fin.killedAt,null);
assert.equal(room.overMsg.time,900);
assert.equal(room.lastLog.runLength,900);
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
room.time=825;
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
assert.equal(Object.values(holder.build).reduce((a,b)=>a+b),770);
assert.equal(geometry(holder.hero,holder.build).returns,3036);
const old = geometry(holder.hero,holder.build).damage;
restored = null;
deep.resync(1);
assert.deepEqual(restored.build,holder.build);
assert.equal(holder.weapons.size,1);
const possible = new Set();
let seed = 121;
const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2**32;
// Gold and boss chests only offer epic forms. Include all the ordinary
// reward sources when checking that every rare form can be drawn again.
const sources = ['gold','boss','level','elite','altar','curse'];
for (let i=0; i<4000 && possible.size<70; i++) {
	const source = sources[i % sources.length];
	for (const card of draw(holder,source,random)) if (CARDS[card.id]) {
		assert.equal(card.level,12);
		possible.add(card.id);
	}
}
assert.deepEqual(possible,new Set(Object.keys(CARDS)));
deep.livingAward(holder,'power','level');
deep.resync(1);
assert.equal(restored.build.power,12);
assert(geometry(holder.hero,restored.build).damage>old);
console.log('PASS 770 cards, reconnect and every next copy remains available');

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
	b.hp -= 1;
	a.dash = { x: 1, y: 0 };
	r.onDashStart(a);
	assert.equal(b.hp, b.maxHp - 1);
	assert.equal(b.guard, 0);
	assert.equal(b.verbHasteT, undefined);
	assert.equal(a.support.healing, 0);
	// Shared upgrades still work for the same heroes.
	a.build.rush = 1;
	r.onDashStart(a);
	assert.equal(a.liveRush, 1);
	r.healLiving(b, 4);
	assert.equal(b.hp, b.maxHp);
	assert.equal(b.guard, 3);
}

import { logText } from './runlog.js';
{
	const r = new Room('TEXT', () => {});
	r.setRuleset('living');
	r.addPlayer(1, 'Hero', 'ranger');
	assert.ok(r.start());
	r.heroes.get(1).dmgBy.knives = 100;
	r.livingAward(r.heroes.get(1), 'power', 'level', 2);
	r.time = 674;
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
		assert.match(text.split('\n')[0], /Орда 2\.0.*15:00/);
		assert.match(text, /Три ножа · Сила ×2/);
		assert.match(text, /Три ножа 100%/);
		assert.doesNotMatch(text, /Ножи 100%/);
		assert.match(text, /Легендарные находки.*Гальванизм.*аванпосты.*11:14.*Кровавый щит.*босс/);
		assert.match(text, /Выбор из троек/);
		assert.doesNotMatch(text.split('\n\n')[0], /Легендарные находки.*Запал/);
		assert.doesNotMatch(text, /режим «Обед»|слоты 6 \+ 4|разгоны: предложено|Эволюций и связок/);
	}
}

// Let the server accumulate all 27,000 steps. Setting time to 900 - dt
// before the last tick hides rounding errors that allow a post-dawn hit.
for (const size of [1, 2]) {
	const r = new Room('DAWN', () => {}, { smithy: true });
	r.setRuleset('living');
	for (let pid = 1; pid <= size; pid++) r.addPlayer(pid, 'Hero' + pid, pid === 1 ? 'knight' : 'smith');
	assert.ok(r.start());
	const dt = 1 / TICK_HZ;
	// Keep the real Lord and deadline, without random XP offers freezing solo play.
	r.events.tick = () => {};
	r.nextEliteT = r.nextInvasionT = Infinity;
	r.peaks = r.peaks.filter(p => p.id === 'dawn');
	r.bossIdx = r.bossAt.length - 1;
	r.spawn = (step, alive) => { if (r.fin) Room.prototype.spawn.call(r, step, alive); };
	for (const h of r.heroes.values()) h.iframes = 910;
	r.handle(1, { t: 'pause', v: true });
	r.tick(dt);
	assert.equal(r.tickNo, size === 1 ? 0 : 1);
	r.handle(1, { t: 'pause', v: false });
	for (let i = r.tickNo; i < 26999; i++) r.tick(dt);
	assert.equal(r.tickNo, 26999);
	assert.equal(r.state, 'play');
	assert.ok(r.fin?.lord?.hp > 0);
	r.tick(dt);
	assert.equal(r.state, 'over');
	assert.equal(r.tickNo, 27000);
	assert.equal(r.time, 900);
	assert.equal(r.overMsg.grade, 1);
	assert.ok(r.overMsg.fin.hpLeft > 0);
	r.tick(dt);
	assert.equal(r.tickNo, 27000);
}

for (const [ruleset, capacity] of [['living', 4], ['pve', 8], ['horde', 5]]) {
	const replies = [];
	const hub = new Hub((pid, msg) => replies.push({ pid, msg }));
	for (let pid = 1; pid <= capacity + 2; pid++) hub.addPlayer(pid, 'Hero ' + pid);
	hub.handle(1, { t: 'create', ruleset });
	const room = hub.players.get(1).room;
	assert.equal(room.ruleset, ruleset);
	assert.equal(room.maxMembers, capacity);
	const join = pid => hub.handle(pid, { t: 'join', code: room.code });
	for (let pid = 2; pid <= capacity; pid++) {
		assert.equal(inviteCapacity(room, MAX_PLAYERS), capacity - pid + 1);
		join(pid);
	}
	const extra = capacity + 1;
	hub.handle(extra, { t: 'create' });
	const reject = pid => {
		const original = hub.players.get(pid).room;
		replies.length = 0;
		join(pid);
		assert.equal(room.size, capacity);
		assert.equal(inviteCapacity(room, MAX_PLAYERS), 0);
		assert.equal(hub.players.get(pid).room, original);
		assert.ok(replies.some(({ pid: recipient, msg }) => recipient === pid && msg.t === 'err' && /заполнена/.test(msg.msg)));
	};
	reject(extra);
	if (ruleset !== 'living') continue;
	assert.deepEqual([...room.members.values()].map(m => m.seat).sort(), [...LIVING_SEATS]);
	assert.equal(new Set(LIVING_SEATS).size, capacity);
	hub.setOffline(4, true);
	reject(extra);
	hub.setOffline(4, false);
	join(4);
	assert.equal(room.size, 4);
	assert.ok(room.start());
	room.lateJoin = true;
	reject(extra);
	hub.leaveRoom(4);
	for (const h of room.heroes.values()) h.level = 12;
	join(extra);
	assert.ok(room.lateDrafts.has(extra));
	reject(extra + 1);
	hub.leaveRoom(extra);
	join(extra + 1);
	assert.equal(hub.players.get(extra + 1).room, room);
	assert.ok(room.lateDrafts.has(extra + 1));
}
console.log('PASS room capacity by ruleset, invites, reconnect and late draft reservations');
