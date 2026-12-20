// The combat simulation keeps every path. Sample only friendly artwork here,
// never enemy attacks, pickups or danger indicators.
const limits = {pool:8,trail:10,thread:6,barb:9,blast:5,cross:4,storm:7,shard:8};
const ground = new Set(['pool','trail','thread','barb']);
const accents = new Set(['blast','cross','shard','storm']);

export function visibleAttacks(queue,tm,me,game) {
	let kept=0;
	for(const item of queue) {
		const {ev,start}=item;
		const p=(tm*1000-start*1000)/ev[8];
		if(p>=1-1e-8 || tm>=item.until) continue;
		item.p=p;
		queue[kept++]=item;
	}
	queue.length=kept;
	const layers=[[],[],[]], seen=new Set(), totals=new Map();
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
		const phase=kind==='knife' || kind==='orbit' || kind==='spark' ? item.start : 0;
		const key=type+':'+phase+','+Math.round(u/cell)+','+Math.round(v/cell)+','+Math.round(x/cell)+','+Math.round(y/cell);
		if(seen.has(key)) continue;
		seen.add(key);
		totals.set(type,count+1);
		if(!mine) allies++;
		const brightness=mine ? [0.62+.26*load,.5+.36*load,.97][layer] : .12+.42*load;
		let dx=0,dy=0;
		const flags=ev[11] || 0;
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
		layers[layer].push({ev,p,dx,dy,alpha:brightness*fade});
	}
	return layers[0].concat(layers[1],layers[2]);
}
