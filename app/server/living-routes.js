import { ROUTES, ROUTE_RADIUS } from '../public/shared/living-routes.js';
import { RUN_SECONDS, xpForNext } from '../public/shared/content.js';
import { segmentDistance2 } from '../public/shared/mobility.js';

const windows = [30,225,555];
const wispSpeed = 55;
export const WISP_SWAY = 115;
const away = (p,q,min) => (p.x-q.x)**2+(p.y-q.y)**2 >= min*min;
const offset = (p,a,d) => ({x:Math.round(p.x+Math.cos(a)*d),y:Math.round(p.y+Math.sin(a)*d)});

export function wispPoint(origin, angle, speed, elapsed) {
	return offset(offset(origin, angle, speed * elapsed), angle + Math.PI/2, WISP_SWAY * Math.sin(elapsed * .68));
}

// Rotate the whole route until it is in bounds and clear of every hero.
// A hero near a corner can always reach a route facing into the field.
function place(id,heroes) {
	const startIndex=Math.floor(Math.random()*heroes.length);
	const start=Math.random()*2*Math.PI;
	const turn=Math.random()<.5 ? 1 : -1;
	for(let j=0;j<heroes.length*2;j++) for(let i=0;i<32;i++) {
		const anchor=heroes[(startIndex+Math.floor(j/2))%heroes.length];
		const side=j%2 ? -turn : turn;
		const a=start+i*Math.PI/16;
		const first=offset(anchor,a,1250);
		const path=[first];
		if(id==='seals') path.push(offset(anchor,a+side*1.15,1250));
		if(id==='beacons') {
			path.push(offset(first,a+side*.96,900));
			path.push(offset(path[1],a-side*.42,900));
		}
		const inside=p=>Math.max(Math.abs(p.x),Math.abs(p.y))<99900;
		if(!path.every(inside)) continue;
		if(id==='wisp') {
			// Reserve the full lateral sweep plus rounding at both ends.
			const end=offset(first,a,wispSpeed*ROUTES.wisp.duration);
			if([first,end].some(p=>Math.max(Math.abs(p.x),Math.abs(p.y))+WISP_SWAY+2>=100000)) continue;
			if(heroes.some(h=>segmentDistance2(h.x,h.y,first.x,first.y,end.x,end.y)<(1000+WISP_SWAY+2)**2)) continue;
		}
		if(!path.every(p=>heroes.every(h=>away(p,h,1000)))) continue;
		return {path,a};
	}
}

function finish(room,active,won) {
	const {id,at,done}=active;
	room.routes.active=null;
	room.fx.push(['routeEnd',id,+won]);
	room.runLog?.event(room,{id,name:ROUTES[id].name,at,end:Math.round(room.time*10)/10,res:+won,done});
	if(!won) return;
	for(const h of room.heroes.values()) {
		if(id==='seals') {
			h.rerolls++;
			h.bans++;
			room.addXp(h,.5*xpForNext(h.level,room.heroes.size));
			if(h.offer) room.sendOffer(h);
		} else room.queueLiving(h,id);
	}
}

export function touches(h,p, radius = ROUTE_RADIUS) {
	if(h.st || h.offline) return false;
	const d=h.dashPath;
	return !away(h,p,radius) || !!d && segmentDistance2(p.x,p.y,d.x,d.y,h.x,h.y)<radius**2;
}

export function tickRoute(room,alive) {
	const state=room.routes, now=room.time;
	if(!state || room.fin) return;
	if(!state.active) {
		const at=windows[state.next];
		if(at===undefined || now<at || !alive.length) return;
		const index=Math.floor(Math.random()*state.bag.length), id=state.bag[index];
		if(now>=at+ROUTES[id].duration) { state.next++; return; }
		const placed=place(id,alive);
		if(!placed) return;
		state.bag.splice(index,1);
		state.next++;
		state.active={id,at,end:at+ROUTES[id].duration,done:0,...placed};
		room.fx.push(['routeStart',id]);
	}
	const active=state.active, {id,path,a}=active;
	if(now>=active.end) return finish(room,active,false);
	if(id==='wisp') {
		const t=now-active.at;
		active.origin ??= path[0];
		path[0]=wispPoint(active.origin,a,wispSpeed,t);
	}
	for(let i=id==='seals'?path.length-1:0; i>=0; i--) {
		const p=path[i];
		if(!alive.some(h=>touches(h,p))) continue;
		path.splice(i,1);
		active.done++;
		room.fx.push(['blink',p.x,p.y]);
		if(!path.length) return finish(room,active,true);
	}
}

export function routeSnapshot(room) {
	const active=room.routes?.active;
	if(!active || room.fin) return;
	const {id,end,done,path}=active;
	return {id,end,done,points:path.slice(0,id==='seals'?2:1)};
}

export const newRoutes = room => room.isLiving && room.runLength===RUN_SECONDS ?
	{next:0,bag:Object.keys(ROUTES),active:null} : null;
