// Fixed load, equal spawn coordinates. Report process CPU including GC, not network latency.
import assert from 'node:assert/strict';
import { Room } from '../../app/server/game.js';
import { TICK_HZ } from '../../app/public/shared/content.js';
import { mirePoolAt, mapSpeedAt } from '../../app/public/shared/maps.js';

const dt=1/TICK_HZ, center=mirePoolAt(0,0);
function sample(n,map,mode) {
	let seed=34;
	Math.random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32;
	const r=new Room('LOAD',()=>{});
	r.setMode(mode);
	r.setMap(map);
	for (let i=1;i<=n;i++) r.addPlayer(i,'P'+i,'witch');
	r.start();
	r.spawn=()=>{};
	const team=[...r.heroes.values()];
	for (const h of team) {
		h.weapons.clear();
		h.x=center.x; h.y=center.y; h.iframes=100;
	}
	for (let i=0;i<120;i++) {
		const a=i*2*Math.PI/24, radius=100+Math.floor(i/24)*50;
		r.spawnEnemy('ghoul',team,1,[center.x+radius*Math.cos(a),center.y+radius*Math.sin(a)]);
	}
	let wet=0;
	const start=process.cpuUsage();
	for (let i=0;i<300;i++) {
		r.tick(dt);
		if (i%30===0) wet+=r.enemies.filter(e=>mapSpeedAt('mire',e.x,e.y)<1).length;
	}
	const {user,system}=process.cpuUsage(start);
	assert.equal(r.tickNo,300);
	assert.equal(r.enemies.length,120);
	assert(team.every(h=>h.st===0));
	return {cpu:(user+system)/300000,inside:wet/10};
}
for (const mode of ['lunch','night']) for (let n=1;n<=8;n++) {
	const data={field:[],mire:[]};
	for (let i=0;i<7;i++) {
		for (const map of i%2 ? ['field','mire'] : ['mire','field']) {
			const run=sample(n,map,mode);
			if (i) data[map].push(run);
		}
	}
	const summary={mode,n};
	for (const [map,runs] of Object.entries(data)) {
		const sorted=runs.map(x=>x.cpu).sort((a,b)=>a-b);
		summary[map]={cpuMs:+((sorted[2]+sorted[3])/2).toFixed(4),inside:runs[0].inside};
	}
	console.log(JSON.stringify(summary));
}
