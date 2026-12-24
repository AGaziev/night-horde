// A reaction, not a buff: the bot sends a regular dash request and the
// server still checks cooldown, moves the body and resolves swept contacts.
import { DASH, PLAYER_RADIUS, HOSTILE_R, FINALE } from '../app/public/shared/content.js';
import { clipDash, segmentDistance2 } from '../app/public/shared/mobility.js';

const dirs = Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4), Math.sin(i*Math.PI/4)]);
const dist2 = (a,b) => (a.x-b.x)**2 + (a.y-b.y)**2;
function nearShot(h, p, shot) {
	const t = Math.min(shot.life, DASH.duration);
	const x = shot.x + shot.vx*t, y = shot.y + shot.vy*t;
	const q = Math.min(shot.life, .34);
	const rr = (PLAYER_RADIUS + (shot.r ?? HOSTILE_R) + 3)**2;
	// Compare relative motion during the dash, then the short path after landing.
	return segmentDistance2(0,0,shot.x-h.x,shot.y-h.y,
		x-h.x-(p.x-h.x)*t/DASH.duration,y-h.y-(p.y-h.y)*t/DASH.duration)<rr ||
		segmentDistance2(p.x,p.y,x,y,shot.x+shot.vx*q,shot.y+shot.vy*q)<rr;
}

// Count the landing hero once. A standing hero already contributes to the
// server's occupancy check, while a future position does not.
function islandFull(room,h,p) {
	for (const {at,life,ev} of room.fin.tele) {
		const [kind,x,y,r,,cap]=ev;
		if (kind!=='light' || at+life<=room.time || (p.x-x)**2+(p.y-y)**2>r*r) continue;
		let others=0;
		for (const o of room.heroes.values()) {
			if (o!==h && !o.st && !o.offline && (o.x-x)**2+(o.y-y)**2<=r*r) others++;
		}
		return others>=cap;
	}
	return false;
}

export function tryLivingDash(room,h,walk,human) {
	if (!room.isLiving || h.st || h.dash || h.trap || h.offline || room.frozen || room.paused ||
		room.time < (h.dashReadyAt ?? 0)) return null;
	const f = room.fin, now = room.time;
	const mobs = room.enemies.filter(e=>!e.dead && dist2(h,e)<310**2);
	const shots = room.hostile.filter(s=>s.life>0 && (!human || s.id%4!==0) && dist2(h,s)<(human?90:120)**2);
	// Read only imminent, telegraphed ground shapes, like finale-dancer.
	// Pairs and marks involve other players and are not static geometry.
	const hits = f?.hits.filter(p=>!p.pair && !p.marked && p.t>now && p.t<=now+.48) ?? [];
	const blasts = room.blasts.filter(b=>b.pdmg>0 && b.kind!==0 && b.t>now && b.t<=now+.48);
	const midnight=room.heroes.size>FINALE.atk.midnight.cap && hits.some(p=>p.kind==='midnight');
	const danger = p => {
		if (midnight && islandFull(room,h,p)) return 'lord';
		if (hits.some(hit=>hit.test(p)) || f?.pools.some(z=>z.until>now && dist2(p,z)<(FINALE.atk.pincer.r+PLAYER_RADIUS)**2)) return 'lord';
		if (blasts.some(b=>dist2(p,b)<(b.r+PLAYER_RADIUS)**2)) return 'blast';
		if (shots.some(s=>nearShot(h,p,s))) return 'shot';
		return null;
	};
	const pressure = p => {
		let n=0;
		for (const e of mobs) {
			const d=dist2(p,e);
			if (d < (e.r+PLAYER_RADIUS+26)**2) n+=5;
			else if (d<100**2) n++;
		}
		return n;
	};
	const reason = danger(h), near = pressure(h);
	if (!reason && near<(human?5:3)) return null;
	const ring = f ? {cx:f.cx,cy:f.cy,r:f.r-PLAYER_RADIUS} : null;
	let best, cost=Infinity;
	for (const [x,y] of dirs) {
		const p=clipDash(h.x,h.y,x,y,DASH.duration,ring);
		if (p.duration<DASH.duration-.001 || danger(p)) continue;
		// Avoid crossing a body even if the endpoint is clear. A dash gives no immunity.
		const risk=pressure(p);
		if (risk>=5 || (!reason && risk>=near)) continue;
		let score=risk - .35*(walk[0]*x + walk[1]*y);
		for (const e of mobs) {
			const rr=(e.r+PLAYER_RADIUS)**2;
			if (dist2(h,e)>rr && segmentDistance2(e.x,e.y,h.x,h.y,p.x,p.y)<rr) score+=8;
		}
		if (ring && (p.x-ring.cx)**2+(p.y-ring.cy)**2>(ring.r-36)**2) score++;
		if (score<cost) { cost=score; best={x,y}; }
	}
	if (!best || cost>=7) return null;
	const request=(h.dashRequest??0)+1;
	room.handle(h.pid,{t:'dash',run:room.runLog.id,request,expiresAt:Date.now()+1000,...best});
	return h.dashAcceptedRequest===request ? reason ?? 'crowd' : null;
}
