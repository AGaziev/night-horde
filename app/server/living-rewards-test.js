import assert from 'node:assert/strict';
import { Room } from './game.js';
import { CARDS } from '../public/shared/living.js';
import { updateCaravan, claimCaravan } from './caravans.js';

for (const n of [1,2,3,4]) {
	const sent=[];
	const r = new Room('GOLD',(pid,m)=>sent.push([pid,m]));
	r.setRuleset('living');
	for (let i=1;i<=n;i++) r.addPlayer(i,'P'+i,'knight');
	r.start();
	const team=[...r.heroes.values()];
	assert.equal(team.length,n);
	r.time=314.99;
	updateCaravan(r,team,1/30);
	assert.equal(r.snapshot().cv,null);
	r.time=315;
	updateCaravan(r,team,1/30);
	const {cv}=r.snapshot();
	assert.equal(cv.status,'guarded');
	assert.equal(cv.total,32 + 4*(n-1));
	assert.equal(cv.expires,495);
	const cargo=r.caravan.cargo;
	sent.length=0;
	r.resync(1);
	const restored=sent.find(([pid,m])=>pid===1 && m.t==='living')[1];
	assert.equal(restored.cargo,cargo);
	assert.equal(restored.expires,495);
	assert.equal(CARDS[cargo]?.rar,3);
	for(const e of r.enemies) r.killEnemy(e,team[0]);
	assert.equal(r.snapshot().cv.status,'open');
	team[0].x=r.caravan.x;
	team[0].y=r.caravan.y;
	updateCaravan(r,team,1/30);
	assert.equal(r.caravan.status,'claimed');
	assert.equal(r.snapshot().cv,null);
	assert(!claimCaravan(r));
	for (const h of team) {
		assert.equal(h.build[cargo],1);
		assert.deepEqual(h.gold,[{id:cargo,source:'caravan',at:315}]);
		assert(!h.offer);
	}
	r.time=599.99;
	r.updateOutposts(team);
	assert.equal(r.snapshot().op,null);
	r.time=600;
	r.updateOutposts(team);
	const {op}=r.snapshot();
	assert.equal(op.status,'active');
	assert.equal(op.total,n+1);
	assert.equal(op.posts.length,n+1);
	assert.equal(op.guards,(n+1)*40);
	for(const h of team) {
		assert.notEqual(h.trophies[0],cargo);
		assert.equal(h.trophies[1],cargo);
		if(h.pid%2) r.handle(h.pid,{t:'trophy',i:1});
		sent.length=0;
		r.resync(h.pid);
		const state=sent.findLast(([pid,m])=>pid===h.pid && m.t==='living')[1];
		assert.equal(state.mark,h.pid%2);
		assert.deepEqual(state.trophies,h.trophies);
		assert.equal(state.cargo,null);
	}
	for (const p of r.outposts.posts) {
		assert(team.every(h=>h.gold.length===1));
		team[0].x=p.x;
		team[0].y=p.y;
		for(let i=0;i<32 && p.killed<p.total;i++) {
			r.updateOutposts(team);
			for(const e of r.enemies.filter(e=>e.outpost===p&&!e.dead)) r.killEnemy(e,team[0]);
		}
		assert.equal(p.killed,p.total);
	}
	assert.equal(r.snapshot().op.status,'won');
	for (const h of team) {
		r.handle(h.pid,{t:'trophy',i:1-h.pid%2});
		assert.equal(h.gold.length,2);
		assert.equal(h.gold[1].id,h.trophies[h.pid%2]);
		assert.equal(h.gold[1].source,'outposts');
		assert.equal(h.gold[1].at,600);
		assert.equal(h.weapons.size,1);
		assert(h.victoryBanner);
	}
}
{
	const r=new Room('GONE',()=>{});
	r.setRuleset('living');
	r.addPlayer(1,'P','witch');
	r.start();
	const team=[...r.heroes.values()];
	const tickAt = time => { r.time=time-1/30; r.tick(1/30); };
	tickAt(315);
	assert.equal(r.snapshot().cv.status,'guarded');
	tickAt(494.9);
	assert.equal(r.snapshot().cv.status,'guarded');
	tickAt(495);
	assert.equal(r.caravan.status,'expired');
	assert.equal(r.snapshot().cv,null);
	tickAt(600);
	assert.equal(r.snapshot().op.status,'active');
	tickAt(815);
	assert.equal(r.snapshot().op.status,'closed');
	assert.deepEqual(team[0].build,{});
	assert.deepEqual(team[0].gold,[]);
}
console.log('Living events: personal marks, single awards, expiry and incomplete network OK');

import { EVENT_INDEX } from '../public/shared/content.js';
const r=new Room('CURSE',()=>{});
r.setRuleset('living');
r.addPlayer(1,'P','witch');
r.start();
const team=[...r.heroes.values()];
r.time = 515;
r.events.begin(EVENT_INDEX.cursed,team);
r.events.openCursed(r.events.cur,team[0],team);
r.time += 19.9;
r.lateJoin=true;
assert.equal(r.beginLateJoin(2,'New','ranger'),null);
r.time += .1;
r.events.step([...r.heroes.values()]);
assert.equal(team[0].livingDeal.source,'curse');
assert.equal(r.heroes.get(2).offer,null);
r.livingAward(team[0],'bloodshield','boss');
r.events.starShard();
assert(team[0].guard>0);
r.handle(1,{t:'ban',i:0,offerEpoch:team[0].offerEpoch});
r.handle(1,{t:'skip',offerEpoch:team[0].offerEpoch});
r.finish(false);
assert.deepEqual(r.lastLog.team[0].rarity.took,[0,0,0,0]);

// Same XP tape and pickup times, including choices already in the queue.
function tape(living) {
	const room = new Room('TAPE',()=>{});
	if (living) room.setRuleset('living');
	else room.setMode('night');
	room.addPlayer(1,'Hero','ranger');
	room.start();
	const h = room.heroes.get(1);
	const trace = [];
	for (const [time, xp, chest] of [[4,7],[20,103],[27,0,true],[71,260],[90,31,true]]) {
		room.time = time;
		room.addXp(h,xp);
		if (chest) room.grantOffer(h,true,1,false,true);
		trace.push([time,h.level,h.xp,h.queue,!!h.offer]);
	}
	while (h.offer) {
		const level = h.level, queue = h.queue;
		room.handle(1,{t:'pick',i:0,offerEpoch:h.offerEpoch});
		assert(h.queue < queue || !h.offer);
		trace.push([level,queue]);
	}
	return trace;
}
assert.deepEqual(tape(true),tape(false));

// One boss roll per complete twin. Winning a roll counts even if its card is declined.
const duo = new Room('TWIN',()=>{});
duo.setRuleset('living');
duo.addPlayer(1,'One','knight');
duo.addPlayer(2,'Two','ranger');
duo.start();
const players = [...duo.heroes.values()];
duo.livingMisses = 2;
duo.time = 720;
duo.splitTwin(duo.spawnBoss('twin',players,3));
const [left,right] = duo.bosses;
duo.killEnemy(left,players[0]);
assert.equal(duo.livingMisses,2);
assert(players.every(h=>!h.offer));
duo.killEnemy(right,players[1]);
assert.equal(duo.bossChests,1);
assert.equal(duo.livingMisses,0);
for (const h of players) {
	assert.equal(h.offer[2].rar,3);
	const old = h.offerEpoch, first = h.offer[2].id;
	duo.handle(h.pid,{t:'ban',i:0,offerEpoch:old});
	assert.equal(h.offer[2].id,first);
	duo.handle(h.pid,{t:'reroll',offerEpoch:h.offerEpoch});
	assert.equal(h.offer[2].rar,3);
	assert.notEqual(h.offer[2].id,first);
	duo.handle(h.pid,{t:'pick',i:2,offerEpoch:old});
	assert.equal(h.gold.length,0);
	duo.resync(h.pid);
	assert.deepEqual(h.goldOffers,[720]);
	duo.handle(h.pid,{t:'skip',offerEpoch:h.offerEpoch});
	assert.equal(h.gold.length,0);
}
assert.equal(duo.livingMisses,0);
console.log('PASS XP and chest tape, twin reward and authoritative gold redraws');
