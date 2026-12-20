import assert from 'node:assert/strict';
import { Room } from './game.js';
import { SnapshotEncoder } from './snapshot-codec.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';
import { CARDS } from '../public/shared/living.js';
import { castArt, paintFlags, motifs, MOTION, jewels, SECOND_SPARK } from '../public/shared/living-enchants.js';
import { previewAttack } from '../public/js/living-preview.js';
import { visibleAttacks } from '../public/js/living-visuals.js';

assert.equal(castArt({power:2}),0);
assert.deepEqual(motifs.slice(1),Object.values(CARDS).filter(c=>c.group==='form').map(c=>c.id));
assert.deepEqual(jewels.slice(1),Object.values(CARDS).filter(c=>c.rar===3).map(c=>c.id));
for (const [i,key] of motifs.entries()) if(i) {
	const {events}=previewAttack('ranger',{[key]:1});
	assert(events.some(({ev})=>(ev[11]>>5&31)===i),key);
}
for (const [i,key] of jewels.entries()) if(i) assert.equal(castArt({[key]:1})>>15,i);
const art=castArt({heat:2,furnace:2,frost:1,glass:1,fork:1});
assert.equal(art>>10&7,1);
assert.equal(art>>13&3,2);
assert.equal(art>>5&31,1);
assert.equal(paintFlags(art,'return')>>5&31,2);
const spell={ev:['living',1,'flask',0,10,200,10,45,330,1,1300,art],start:1.3};
assert.equal(visibleAttacks([spell],1.3,1,{playerPos:()=>({x:20,y:10})})[0].ev[3],20);
const twins=previewAttack('witch',{}).events;
assert.deepEqual(twins.map(({ev})=>ev[11]&SECOND_SPARK),[0,SECOND_SPARK]);
const same=twins.map(({ev})=>({ev:[...twins[0].ev.slice(0,11),ev[11]],start:1}));
assert.equal(visibleAttacks(same,1.1,0).length,2,'converging sparks keep both heads');
const cluster=visibleAttacks([...same,same[1],same[1]],1.15,0);
assert.deepEqual(cluster.map(s=>s.ev[9]).sort(),[1,3]);
assert.equal(same[1].ev[9],1,'satellites never accumulate in the original event');
const room=new Room('GEMS',()=>{});
room.setRuleset('living');
room.addPlayer(1,'A','ranger');
room.addPlayer(2,'B','herald');
room.addPlayer(3,'C','witch');
assert(room.start());
const [a,b,c]=room.heroes.values();
a.build={heat:6,glass:1,fork:1,wings:1};
b.build={poison:1,back:1};
const encoding=new SnapshotEncoder({}), decoding=new SnapshotDecoder();
for(const h of [a,b,c]) h.liveAim={x:1,y:0};
const expected=castArt(a.build);
for(let i=0;i<2;i++) {
	room.tick(1/30);
	const snap=room.snapshot();
	const packed=encoding.encode(snap);
	const read=decoding.decode(i?packed.delta:packed.key());
	const fx=read.fx.filter(ev=>ev[0]==='living');
	assert.deepEqual(fx,snap.fx.filter(ev=>ev[0]==='living'));
	assert.deepEqual(fx.filter(ev=>ev[2]==='spark').map(ev=>ev[11]&SECOND_SPARK),[0,SECOND_SPARK]);
	const tip=fx.find(ev=>ev[1]===1 && ev[2]==='knife' && (ev[11]&~MOTION)===expected);
	assert(tip && Number.isFinite(tip[12]),'knife keeps launch palette and birth time');
	if(!i) {
		assert(fx.some(ev=>ev[1]===2 && ev[2]==='beam' && ev[11]===castArt(b.build)));
		assert(fx.some(ev=>ev[1]===1 && (ev[11]>>5&31)===14));
		assert.equal(tip.length,15);
		a.build={poison:2};
	}
}
console.log('PASS 18 motifs, 8 jewels, mastery, hand offsets and multiplayer FX across snapshots');
