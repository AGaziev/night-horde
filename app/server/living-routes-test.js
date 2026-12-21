import assert from 'node:assert/strict';
import { Room } from './game.js';
import { xpForNext } from '../public/shared/content.js';
import { ROUTES } from '../public/shared/living-routes.js';
import { tickRoute } from './living-routes.js';

function setup(n=1,living=true) {
	const room = new Room('ROAM',()=>{});
	if (living) room.setRuleset('living');
	else room.setMode('night');
	for(let i=1;i<=n;i++) room.addPlayer(i,'P'+i,'ranger');
	assert(room.start());
	const team=[...room.heroes.values()];
	assert.equal(team.length,n);
	const tick=t=>{room.time=t;tickRoute(room,team);return room.snapshot().route;};
	return {room,team,tick};
}

for (const n of [1,2,3,4]) {
	const {room,team,tick}=setup(n);
	assert(!tick(0));
	const seen=[];
	for (const at of [30,225,555]) {
		let event=tick(at);
		assert(event && ROUTES[event.id]);
		seen.push(event.id);
		const before=team.map(h=>[h.rerolls,h.bans,h.xp]);
		assert(event.points.every(p=>team.every(h=>Math.hypot(p.x-h.x,p.y-h.y)>900)));
		let steps=0;
		const end=event.end;
		while(event) {
			const p=event.points.at(-1), h=team[steps%n];
			h.x=p.x; h.y=p.y;
			event=tick(at+(++steps)*.1);
			if(event) {
				assert.equal(event.done,steps);
				assert.equal(event.end,end);
				assert(event.points.every(q=>Math.hypot(h.x-q.x,h.y-q.y)>650));
			}
			assert(steps<=3);
		}
		const def=ROUTES[seen.at(-1)];
		assert.equal(steps,def.count);
		assert(!tick(end+1));
		for(const [i,h] of team.entries()) {
			if(def.id==='seals') {
				assert.deepEqual([h.rerolls,h.bans,h.xp],[before[i][0]+1,before[i][1]+1,before[i][2]+.5*xpForNext(1,n)]);
			} else {
				assert.equal(h.livingDeal.source,def.id);
				assert(h.offer.some(c=>c.group===def.group));
				assert(h.offer.every(c=>c.rar<3));
				room.handle(h.pid,{t:'pick',i:0,offerEpoch:h.offerEpoch});
				assert(!h.offer);
			}
		}
	}
	assert.equal(new Set(seen).size,3);
	assert.equal(room.runLog.events.length,3);
	assert(!tick(815));
}
{
	const {room,tick}=setup();
	for(const t of [30,225,555]) {
		const e=tick(t);
		assert(e.points.length);
		for(let s=t+1;s<e.end;s++) assert(tick(s));
		assert(!tick(e.end));
	}
	assert(room.runLog.events.every(e=>e.res===0));
	assert(!room.heroes.get(1).offer);
}
{
	const {room}=setup(1,false);
	room.time=30;
	assert(!room.snapshot().route);
	assert(!room.routes);
}
for(const id of Object.keys(ROUTES)) {
	const {room,team,tick}=setup(2);
	room.routes.bag=[id];
	const [a,b]=team;
	for(const h of team) {h.x=99999; h.y=-99999;}
	const e=tick(30);
	assert(e.points.every(p=>Math.max(Math.abs(p.x),Math.abs(p.y))<1e5));
	if(id==='seals') {
		Object.assign(a,e.points[0]); Object.assign(b,e.points[1]);
		assert(!tick(30.1));
		assert.equal(room.runLog.events.at(-1).done,2);
	} else if(id==='beacons') {
		const [p]=e.points;
		a.x=p.x+22; a.y=p.y+49;
		a.dashPath={x:p.x-16,y:a.y};
		assert.equal(tick(30.1).done,1);
	} else {
		const next=tick(32).points[0];
		assert.notDeepEqual(next,e.points[0]);
		room.queueLiving(a,'level');
		const epoch=a.offerEpoch;
		Object.assign(a,next);
		assert(!tick(32.1));
		assert.equal(a.offerEpoch,epoch);
		assert.deepEqual(a.livingQueue,['wisp']);
		room.handle(a.pid,{t:'pick',i:0,offerEpoch:epoch});
		assert.equal(a.offer[2].group,'rule');
		room.handle(a.pid,{t:'reroll',offerEpoch:a.offerEpoch});
		assert.equal(a.offer[2].group,'rule');
	}
}
{
	const {room,team,tick}=setup();
	team[0].x=99999;
	team[0].y=0;
	room.routes.bag=['wisp'];
	const random=Math.random;
	try {
		Math.random=()=>1-Math.acos(-.08)/(2*Math.PI);
		for(let i=0;i<320;i++) {
			const p=tick(30+i/10).points[0];
			assert(Math.max(Math.abs(p.x),Math.abs(p.y))<1e5,'wisp stays inside the world');
		}
	} finally { Math.random=random; }
}
console.log('PASS three distant timed Living objectives, team rewards, expiry and isolation');
