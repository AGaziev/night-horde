// The combat simulation keeps every path. Sample only friendly artwork here,
// never enemy attacks, pickups or danger indicators.
import { MOTION, SECOND_SPARK } from '../shared/living-enchants.js';
const limits = {ember:3,ice:4,toxin:4,contact:4,pool:8,trail:10,thread:6,barb:9,blast:5,cross:4,storm:7,shard:8};
const ground = new Set(['pool','trail','thread','barb']);
const accents = new Set(['ember','ice','toxin','blast','cross','shard','storm','contact']);
const overhead = new Set(['ember','ice','toxin','contact','shard','storm','thunder','knife','spark','return','orbit','flask','line','thrust','arc','hammer']);
const fromHand = new Set(['beam','line','thrust','arc','flask']);

// The server resolves a slam and its recall together. Show the head landing
// before the return, preserving the server timestamp for combat and replays.
export const collapseLife = .34;

export function visibleAttacks(queue,tm,me,game) {
	let kept=0;
	for(const item of queue) {
		const {ev,start}=item;
		const life=ev[2]==='collapse'?collapseLife*1000:ev[8];
		const p=(tm*1000-start*1000)/life;
		if(p>=1-1e-8 || tm>=item.until) continue;
		item.p=p;
		queue[kept++]=item;
	}
	queue.length=kept;
	const layers=[[],[],[]], seen=new Map(), totals=new Map();
	const load=Math.min(1,36/Math.max(1,kept));
	let allies=0;
	for (let i=kept-1;i>=0;i--) {
		const item=queue[i], {ev,p}=item;
		const [,owner,kind,x,y,u,v]=ev, mine=owner===me;
		if(p<0 || (!mine && allies>=13)) continue;
		const layer=ground.has(kind)?0:accents.has(kind)?1:2;
		const type=kind+(mine?'self':'team');
		const count=totals.get(type)||0;
		if(count>=(limits[kind]??14)) continue;
		const cell=kind==='pool'?44:layer===2?12:26;
		// Consecutive knives share a path, but must remain visible as a burst.
		const phase=kind==='spark' ? item.start+':'+owner+':'+(ev[11]&SECOND_SPARK)
			: kind==='knife' || kind==='orbit' ? item.start : 0;
		// The return may trace exactly the same fissure in reverse. Keep its
		// most recent lifetime. Parallel lanes and allies stay independent.
		const trail=kind==='trail';
		const key=trail
			? [kind,owner,ev[7],...(x<u || x===u&&y<v?[x,y,u,v]:[u,v,x,y])].join(',')
			: type+':'+phase+','+Math.round(u/cell)+','+Math.round(v/cell)+','+Math.round(x/cell)+','+Math.round(y/cell);
		const previous=seen.get(key);
		if(previous) {
			// Use small satellites for guided shots travelling together. Never
			// write the display count back into a network event.
			if(kind==='spark'){
				if(!previous.copied) {
					previous.ev=previous.ev.slice();
					previous.copied=true;
				}
				previous.ev[9]=(previous.ev[9]||1)+(ev[9]||1);
			}
			continue;
		}
		totals.set(type,count+1);
		if(!mine) allies++;
		const brightness=mine ? [0.62+.26*load,.5+.36*load,.97][layer] : .12+.42*load;
		let dx=0,dy=0;
		const flags=ev[11] & MOTION;
		if (game && kind==='orbit') {
			const actor=game.playerPos(owner,{});
			if(actor) { dx=actor.x-x; dy=actor.y-y; }
		} else if (game && mine && (flags & 4)) {
			// Project the first frame from the locally predicted hand. A released
			// blade never inherits subsequent player motion.
			item.hand ??= game.playerPos(owner,{});
			if (item.hand) {
				dx=(item.hand.x-ev[13])*(1-p);
				dy=(item.hand.y-ev[14])*(1-p);
			}
		}
		const continuous=kind==='orbit' || (flags & 8);
		const fade=continuous ? 1 : Math.min(1,(1-p)*4);
		// A straight ray adjusts only its origin. Spell targets and ground
		// marks must stay in server space even when the owner is moving.
		let draw=ev;
		if (mine && game && fromHand.has(kind) && !flags) {
			item.hand ??= game.playerPos(owner,{});
			if (item.hand && Math.hypot(item.hand.x-x,item.hand.y-y)<54) {
				draw=ev.slice();
				draw[3]=item.hand.x;
				draw[4]=item.hand.y;
			}
		}
		const sprite={ev:draw,p,dx,dy,alpha:brightness*fade,front:overhead.has(kind)};
		seen.set(key,sprite);
		layers[layer].push(sprite);
	}
	return layers[0].concat(layers[1],layers[2]);
}
