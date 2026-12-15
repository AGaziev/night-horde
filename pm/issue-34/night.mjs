// Fixed-step PvE scenarios, independent of the bot matrix. Run in a fresh Node process.
import assert from 'node:assert/strict';
import { Room } from '../../app/server/game.js';
import { CARAVAN } from '../../app/server/caravans.js';
import { OUTPOST } from '../../app/server/outposts.js';
import { EVENTS, TICK_HZ } from '../../app/public/shared/content.js';
import { MAP_IDS, mapSpeedAt, mirePoolAt } from '../../app/public/shared/maps.js';

const dt = 1/TICK_HZ;
const pool = mirePoolAt(0,0);
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const round = x => +x.toFixed(3);
function setup(n,mode,map) {
	let seed = n + (mode==='night' ? 3400 : 3500);
	Math.random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
	const starts = new Map(), ends = new Set();
	const r = new Room('TEST', (pid,msg) => {
		if (msg.t === 'start') starts.set(pid,msg.map);
		if (msg.t === 'over') ends.add(pid);
	});
	r.setMode(mode);
	r.setMap(map);
	for (let i=1;i<=n;i++) r.addPlayer(i,'P'+i,'witch');
	assert(r.start());
	const team = [...r.heroes.values()];
	assert.equal(team.length,n);
	for (const h of team) {
		assert.equal(starts.get(h.pid),map);
		assert.equal(mapSpeedAt(map,h.x,h.y),1);
		h.weapons.clear();
	}
	starts.clear();
	for (const h of team) {
		r.resync(h.pid);
		assert.equal(starts.get(h.pid),map);
	}
	return { r, team, ends };
}
function skip(r,h) {
	for (let k=0;h.offer;k++) {
		assert(k < 100);
		r.handle(h.pid,{t:'skip',offerEpoch:h.offerEpoch});
	}
}
function move(r,h,target) {
	const d = distance(h,target);
	if (d < 0.001) return;
	const f = Math.min(1, h.speed*h.mods.speedMul*mapSpeedAt(r.runMap,h.x,h.y)*dt/d);
	r.handle(h.pid,{ t:'pos', epoch:h.moveEpoch, x:h.x+(target.x-h.x)*f, y:h.y+(target.y-h.y)*f });
}
function pause(r,h,n) {
	for (const kind of ['pause','offer']) {
		if (kind === 'pause') r.handle(h.pid,{t:'pause',v:true});
		else { r.grantOffer(h); r.updateFrozen(); }
		assert.equal(r.frozen,n===1);
		const t=r.time;
		for (let i=0;i<TICK_HZ;i++) r.tick(dt);
		assert(Math.abs(r.time-t-(n===1 ? 0 : 1)) < 1e-6);
		r.handle(h.pid,{t:'pause',v:false});
		skip(r,h);
		r.tick(dt);
		assert(!r.frozen);
	}
}
function play(n,mode,map) {
	const {r,team,ends}=setup(n,mode,map);
	const h=team[0], limit=mode==='night'?900:600;
	assert.equal(r.runLength,limit);
	pause(r,h,n);
	// Saturate the regular-wave cap only. Keep the real event, boss, caravan and post logic.
	r.ordinaryEnemyCount = () => 1e6;
	const times = {}, visits = new Set();
	// Shielded, no weapons. Walk one hero to the moving caravan, all posts, then the pool.
	let maxEnemies=0, wetSteps=0;
	const cpu0 = process.cpuUsage(), startTick = r.tickNo;
	for (let i=0; r.state==='play'; i++) {
		assert(i<=limit*TICK_HZ+1);
		for (const p of team) { p.hp=p.maxHp; p.iframes=9; skip(r,p); }
		const c=r.caravan, posts=r.outposts?.posts;
		let target=pool;
		if (c && c.status==='guarded' && !times.intercept) {
			if (!times.caravan) {
				times.caravan=round(r.time);
				assert(team.every(p=>Math.hypot(p.x-c.ax,p.y-c.ay)>=CARAVAN.minDistance));
			}
			target=c;
			if (distance(h,c)<75) times.intercept=round(r.time);
		}
		if (posts && !r.fin) {
			if (!times.posts) {
				times.posts=round(r.time);
				assert.equal(posts.length,n+1);
				for (const q of posts) assert(team.every(p=>distance(p,q)>=OUTPOST.minDistance));
			}
			const next = posts.filter(q=>!visits.has(q.id)).sort((a,b)=>distance(h,a)-distance(h,b))[0];
			if (next) {
				target=next;
				if (distance(h,next)<65) {
					assert(next.activated);
					visits.add(next.id);
					times.lastVisit=round(r.time);
				}
			}
		}
		if (!r.fin) for (const p of team) move(r,p,p===h?target:pool);
		if (mapSpeedAt(map,h.x,h.y)<1) wetSteps++;
		r.tick(dt);
		maxEnemies=Math.max(maxEnemies,r.enemies.length);
		if (r.fin && !times.pre) {
			assert(!r.events.active);
			assert.equal(r.outposts.status,'closed');
			assert.equal(r.caravan.status,'expired');
			assert.equal(r.fin.cx,pool.x);
			assert.equal(r.fin.cy,pool.y);
			times.pre=round(r.time);
		}
	}
	const {user,system} = process.cpuUsage(cpu0);
	const cpuMs=round((user+system)/1000/(r.tickNo-startTick));
	assert.equal(r.state,'over');
	assert.equal(ends.size,n);
	assert.equal(r.grade,1);
	assert(r.fin.lord.hp>0);
	assert(Math.abs(r.time-limit)<=dt+1e-6);
	assert(times.intercept<CARAVAN.until*limit);
	assert.equal(visits.size,n+1);
	assert(times.lastVisit<r.finPlan.pre);
	assert.equal(wetSteps>0,map==='mire');
	const {events,finale}=r.lastLog;
	assert(events.length && events.every(e=>e.end<=times.pre));
	assert(Math.abs(finale.at-r.finPlan.lord)<0.1);
	return { mode,n,map,visits:visits.size,wetSteps,...times,lord:finale.at,end:round(r.time),grade:r.grade,
		events:events.map(e=>e.id),maxEnemies,cpuMs };
}

// Exercise each event on each map independent of random scheduling.
function eventProbe(n,mode,map) {
	const {r,team}=setup(n,mode,map);
	const results=[];
	r.spawn = () => {};
	for (const h of team) { h.x=pool.x; h.y=pool.y; }
	for (const {id} of EVENTS) {
		for (const h of team) skip(r,h);
		r.events.force=id;
		r.events.next=r.time;
		r.tick(dt);
		const ev=r.events.active;
		assert.equal(ev?.id,id);
		let nearest=Infinity;
		while (r.events.active) {
			assert(r.time-ev.at<60);
			for (const h of team) {
				h.iframes=9;
				skip(r,h);
				if (['altar','cursed','gold','star'].includes(id)) move(r,h,ev);
			}
			nearest=Math.min(nearest,distance(team[0],ev));
			r.tick(dt);
		}
		if (['altar','star','cursed'].includes(id)) assert.equal(ev.log.res,1,id);
		if (id==='gold') assert(nearest<80);
		assert(r.time<r.finPlan.pre);
		results.push([id,ev.log.res,round(r.time-ev.at)]);
	}
	assert.equal(results.length,6);
	return results;
}
for (const mode of ['lunch','night']) for (let n=1;n<=8;n++) for (const map of MAP_IDS) {
	if (process.argv[2] && process.argv[2] !== [mode,n,map].join('-')) continue;
	const probes=eventProbe(n,mode,map);
	console.log(JSON.stringify({ ...play(n,mode,map), probes }));
}
