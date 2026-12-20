import { motifIndex } from '../shared/living-enchants.js';
import { FIXED_ORIGIN } from '../shared/living-patterns.js';
import { hammer, aftershock, fissure, recall } from './living-smith.js';
import { attackColors, adorn, inlay } from './living-enchants.js';
import { nativeArt, palette, weapon } from './living-cels.js';
export { nativeArt };

const TAU=Math.PI*2;
const white='#fffde9';
const iconOrder=Object.values(nativeArt);
export function attackIcon(hero) {
	const n=document.createElement('span');
	n.className='live-icon live-weapon';
	n.style.backgroundImage='url(/sprites/living-attacks.png)';
	n.style.backgroundSize='1600% 100%';
	n.style.backgroundPosition=iconOrder.indexOf(nativeArt[hero])*100/15+'% 0';
	n.setAttribute('aria-hidden','true');
	return n;
}

// Reuse a small light texture. No per-particle gradients or shadow filters.
const lights=new Map();
function halo(c,x,y,r,color,strength=.55) {
	let light=lights.get(color);
	if(!light) {
		light=document.createElement('canvas');
		light.width=light.height=64;
		const ctx=light.getContext('2d'), g=ctx.createRadialGradient(32,32,0,32,32,32);
		g.addColorStop(0,color);
		g.addColorStop(.4,color+'77');
		g.addColorStop(1,color+'00');
		ctx.fillStyle=g;
		ctx.fillRect(0,0,64,64);
		lights.set(color,light);
	}
	const alpha=c.globalAlpha;
	c.globalAlpha=alpha*strength;
	c.drawImage(light,x-r,y-r,2*r,2*r);
	c.globalAlpha=alpha;
}
function stroke(c,color,w,opacity=1) {
	const alpha=c.globalAlpha;
	c.globalAlpha=opacity*alpha;
	c.strokeStyle=color;
	c.lineWidth=w;
	c.stroke();
	c.globalAlpha=alpha;
}
function ring(c,x,y,r,color,w,opacity=1) {
	c.beginPath();
	c.arc(x,y,r,0,TAU);
	stroke(c,color,w,opacity);
}
function flare(c,x,y,r,color) {
	c.fillStyle=color;
	c.beginPath();
	for(let i=0;i<8;i++) {
		const d=i%2?r*.18:i%4?r*.8:r;
		c.lineTo(x+d*Math.cos(i*TAU/8),y+d*Math.sin(i*TAU/8));
	}
	c.fill();
	c.fillStyle=white;
	c.fillRect(x-1,y-1,2,2);
}
function burst(c,x,y,r,p,light,deep,count=9) {
	const t=Math.sqrt(p);
	halo(c,x,y,r*(.5+t*.65),deep,.7*(1-p));
	ring(c,x,y,r*(.22+.78*t),light,Math.max(1,4*(1-p)),.7*(1-p));
	flare(c,x,y,r*(1-p)*.67,white);
	for(let i=0;i<count;i++) {
		const a=i*2.4+.22, d=(.5+.48*(i%3)/2)*r;
		const ax=Math.cos(a)*d,ay=Math.sin(a)*d;
		c.beginPath();
		c.moveTo(x+ax*t,y+ay*t+5*p*p);
		c.lineTo(x+ax*(.46+.76*t),y+ay*(.46+.76*t)+5*p*p);
		stroke(c,i%3?light:white,i%3?2:3,1-p);
	}
}
function bolt(c,x,y,u,v,phase,light,deep,scale) {
	const len=Math.hypot(u-x,v-y);
	if(len<2) return;
	const n=Math.min(18,Math.max(4,Math.ceil(len/(16*scale))));
	c.save();
	c.translate(x,y);
	c.rotate(Math.atan2(v-y,u-x));
	c.lineJoin='round';
	c.beginPath();
	c.moveTo(0,0);
	for(let j=1;j<=n;j++) {
		const a=len*j/n, b=j===n?0:Math.sin(phase*3.1+j*7.7)*11*scale;
		c.lineTo(a,b);
		if(j%3===1 && j<n-1) {
			const side=(j%2?-1:1)*scale;
			c.lineTo(a+6*scale,b+12*side);
			c.lineTo(a+3*scale,b+16*side);
			c.lineTo(a+12*scale,b+23*side);
			c.moveTo(a,b);
		}
	}
	stroke(c,deep,13*scale,.24);
	stroke(c,deep,7*scale,.65);
	stroke(c,light,4*scale);
	stroke(c,white,1.8*scale);
	c.restore();
}

// A tapered wake tracks the head. Never scale the weapon to the length of a hit.
function wake(c,x,y,a,len,w,light,deep) {
	c.save();
	c.translate(x,y);
	c.rotate(a);
	c.beginPath();
	c.moveTo(-len,0);
	c.lineTo(0,-w);
	c.lineTo(0,w);
	c.closePath();
	c.fillStyle=deep+'60';
	c.fill();
	c.beginPath();
	c.moveTo(-len*.86,0);
	c.lineTo(0,0);
	stroke(c,light,1.6,.68);
	c.fillStyle=light;
	for(let i=1;i<=4;i++) c.fillRect(-i*len*.18,(i%2?1:-1)*w*(.38+i*.15),2,2);
	c.restore();
}

function projectile(c,id,x,y,angle,s,frame,flags,trail=1) {
	const [light,deep]=attackColors(flags,palette(id));
	const size=({lance:69,hammer:49,flask:37,arc:41,knife:43})[id] || 38;
	const d=size*s;
	const twist=id==='flask'?frame*.42:id==='hammer'?-.62:0;
	if(trail) wake(c,x,y,angle,d*1.6*trail,.15*d,light,deep);
	halo(c,x,y,d*.73,deep,.53);
	adorn(c,flags,x,y,angle,Math.min(47*s,d),frame);
	weapon(c,id,x,y,d,angle+twist,frame);
}

function slash(c,x,y,a,len,p,light,deep,flags,s) {
	const t=1-(1-p)**3;
	const end=a-1.18+2.42*t;
	const start=Math.max(a-1.24,end-1.82);
	const r=len*(.83+t*.14);
	// The arc is swept around the wrist. The leading edge carries the blade.
	for(let j=0;j<3;j++) {
		c.beginPath();
		c.arc(x,y,r*(.74+j*.13),start,end);
		stroke(c,j===2?light:deep,1+j,.65);
	}
	c.beginPath();
	c.arc(x,y,r,start,end);
	c.arc(x,y,r*.79,end,start,true);
	c.fillStyle=deep+'54';
	c.fill();
	c.beginPath();
	c.arc(x,y,r*.94,Math.max(start,end-1.15),end);
	stroke(c,white,3);
	const u=x+r*Math.cos(end), v=y+r*Math.sin(end);
	halo(c,u,v,len*.34,deep);
	adorn(c,flags,u,v,end+Math.PI/2,Math.min(len*.64,68*s),p*8);
	weapon(c,'arc',u,v,Math.min(len*.64,94*s),end,p*8);
	flare(c,u,v,len*.14,white);
}

function pool(c,x,y,r,p) {
	const phase=TAU*p;
	halo(c,x,y,r*1.22,'#76dc33',.37);
	for(let k=0;k<2;k++) {
		c.beginPath();
		for(let i=0;i<32;i++) {
			const a=i*TAU/32;
			const d=r*(.92-.24*k+.042*Math.sin(5*a+phase)+.055*Math.cos(8*a-phase));
			c.lineTo(x+d*Math.cos(a),y+d*Math.sin(a));
		}
		c.closePath();
		c.fillStyle=k?'#96eb3840':'#17964870';
		c.fill();
		stroke(c,k?'#c2ff76':'#8cf054',k?1:2,.7);
	}
	for(let i=0;i<8;i++) {
		const t=(5*p+.37*i)%1;
		const a=i*2.4, d=r*(.3+.16*(i%4));
		const u=x+Math.cos(a)*d,v=y+Math.sin(a)*d-r*t*.24;
		ring(c,u,v,r*(.018+.046*t),'#cbff66',1.5,1-t);
		c.fillStyle='#edffbf';
		c.fillRect(u-1,v-1,2,2);
	}
}

function ray(c,x,y,a,len,r,p,light,deep,flags,s) {
	c.save();
	c.translate(x,y);
	c.rotate(a);
	const w=r*(1-.65*p);
	c.beginPath();
	c.moveTo(0,0);
	c.lineTo(len,0);
	stroke(c,deep,2*w,.22);
	stroke(c,deep,w,.81);
	stroke(c,light,.57*w);
	stroke(c,white,Math.max(1,w*.26));
	for(const side of [-1,1]) {
		c.beginPath();
		c.moveTo(0,0);
		c.quadraticCurveTo(len*.42,side*w*1.8,len,0);
		stroke(c,light,1.5,.87);
	}
	const n=Math.min(16,Math.ceil(len/58));
	for(let i=0;i<n;i++) {
		const t=(i+2*p)%n/n;
		flare(c,t*len,(i%2?-1:1)*w*.77,Math.min(w*.44,6),light);
	}
	const size=Math.min(54,2.1*r);
	inlay(c,flags,len,Math.min(54*s,w*2.7),p);
	adorn(c,flags,len,0,0,50*s,p*8);
	weapon(c,'beam',Math.min(size*.56,len*.3),0,size,0,p*8);
	halo(c,len,0,w*2.2,deep);
	flare(c,len,0,w*1.65,white);
	c.restore();
}

function thread(c,x,y,u,v,r,p,light,deep,thin,flags,s) {
	const a=Math.atan2(v-y,u-x),len=Math.hypot(u-x,v-y);
	c.save();
	c.translate(x,y);
	c.rotate(a);
	c.beginPath();
	c.moveTo(0,0);
	c.lineTo(len,0);
	stroke(c,deep,Math.min(14,r*1.55),thin ? .44:.25);
	stroke(c,light,thin?1.7:2.5,thin ? .95:.53);
	inlay(c,flags,len,25*s,p);
	const n=Math.min(14,Math.max(1,Math.ceil(len/36)));
	for(let i=0;i<n;i++) {
		const t=(i+2*p)%n/n,d=thin?Math.sin(4*p+i)*3:Math.sin(7*p+i)*r*.7;
		flare(c,len*t,d,thin?3:4,light);
	}
	c.restore();
}

// Shared by the book, camp, offers and the battlefield. Age is continuous
// across snapshot boundaries even when the path changes direction.
export function drawAttack(c,hero,ev,p,mini=false) {
	const [,,kind,x,y,u,v,r,life=260,,start=0,flags=0,born=start]=ev;
	const dx=u-x, dy=v-y, len=Math.hypot(dx,dy), a=Math.atan2(dy,dx);
	const s=mini ? .52:1, id=nativeArt[hero] || 'knife', [light,deep]=attackColors(flags,palette(id));
	const age=(start-born+p*life)/1000, frame=flags&8?age*28:p*8;
	const ax=x+dx*p, ay=y+dy*p;
	c.imageSmoothingEnabled=false;
	// A hammer or a sky strike normally has no travelling blade. Trace
	// the approach briefly to distinguish crossing and parallel attacks.
	if ((flags & FIXED_ORIGIN) && (kind==='hammer' || kind==='thunder')) {
		wake(c,u,v,a,len*(1-p*p),7*s*(1-p),light,deep);
	}
	switch(kind) {
		case 'pool':
			pool(c,x,y,r,p);
			break;
		case 'trail':
			if(hero==='smith') fissure(c,x,y,u,v,r,p);
			else thread(c,x,y,u,v,r,p,light,deep,false,flags,s);
			break;
		case 'thread':
			thread(c,x,y,u,v,r,p,light,deep,true,flags,s);
			break;
		case 'arc':
			slash(c,x,y,a,len,p,light,deep,flags,s);
			break;
		case 'flank':
			slash(c,x,y,a,r,p,light,deep,flags,s);
			break;
		case 'hammer': {
			// Secondary pattern heads leave the full footprint but keep the main swing visible.
			const size=flags & FIXED_ORIGIN ? s*.72:s;
			hammer(c,x,y,u,v,r,p,size,(hx,hy,angle)=>adorn(c,flags,hx,hy,angle,69*size,frame));
			break;
		}
		case 'aftershock':
			aftershock(c,u,v,r,p);
			break;
		case 'beam':
			ray(c,x,y,a,len,r,p,light,deep,flags,s);
			break;
		case 'line':
		case 'thrust': {
			const t=Math.min(1,p*4.4), d=len*t;
			const tx=x+Math.cos(a)*d, ty=y+Math.sin(a)*d;
			wake(c,tx,ty,a,d,Math.min(r,14*s),light,deep);
			if(t===1) flare(c,u,v,18*s*(1-p),white);
			const head=kind==='thrust'?'lance':id;
			projectile(c,head,tx,ty,a,s,frame,flags,0);
			break;
		}
		case 'thunder':
		case 'storm': {
			const sky=kind==='thunder';
			const top=mini?34:148;
			if(sky) adorn(c,flags,u+6*s,v-top*(.63-.48*p),Math.PI/2,59*s,frame);
			bolt(c,sky?u+15*s:x,sky?v-top:y,u,v,Math.floor(frame*.66),light,deep,sky?s:s*.6);
			burst(c,u,v,sky?r:17*s,p,light,deep,sky?10:4);
			break;
		}
		case 'flask': {
			const z=4*p*(1-p)*(mini?14:Math.min(83,22+len*.22));
			ring(c,u,v,r,light,1.5,.26+.36*p);
			c.fillStyle='#110e2390';
			c.beginPath();
			c.ellipse(ax,ay+3*s,10*s,4*s,0,0,TAU);
			c.fill();
			for(let j=1;j<=4;j++) {
				const t=Math.max(0,p-j*.04);
				const b=mini?14:Math.min(83,22+len*.22);
				c.fillStyle=j%2?light:deep;
				c.fillRect(x+dx*t,y+dy*t-4*t*(1-t)*b,5-j,5-j);
			}
			projectile(c,id,ax,ay-z,a,s*1.17,frame,flags,0);
			break;
		}
		case 'barb':
			ring(c,x,y,Math.min(17*s,r),light,1.3,.76);
			halo(c,x,y,23*s,deep);
			adorn(c,flags,x,y-9*s,Math.PI*.6,34*s,frame*4);
			weapon(c,id,x,y-9*s,29*s,Math.PI*.6,frame*4);
			break;
		case 'wave':
			ring(c,x,y,len*p,deep,8*s,.5);
			ring(c,x,y,len*p,light,2*s);
			break;
		case 'collapse':
			recall(c,x,y,u,v,p,s,r);
			break;
		case 'orbit': {
			const phase=a+TAU*p;
			c.beginPath();
			c.arc(x,y,len,phase-.85,phase);
			stroke(c,deep,6*s,.37);
			stroke(c,light,1.5*s,.9);
			const heading=phase+Math.PI*.5*Math.min(1,(1-p)*6);
			const radius=len*Math.min(1,.24+p*10);
			projectile(c,id,x+radius*Math.cos(phase),y+radius*Math.sin(phase),heading,s,frame*2,flags,0);
			break;
		}
		case 'ember': {
			// A flash with short upward curls, distinct from hostile red circles.
			const t=Math.sqrt(p);
			halo(c,x,y,r*(.5+.7*t),'#ff5726',.64*(1-p));
			for (let i=0;i<10;i++) {
				const a=i*TAU/10+.24*p, d=r*(.36+.56*t)*(i%2?.66:1);
				const xx=x+d*Math.cos(a), yy=y+d*Math.sin(a)-15*p;
				const height=(1-p)*(i%2?14:22);
				c.beginPath();
				c.moveTo(xx,yy);
				c.quadraticCurveTo(xx-7,yy-height*.4,xx+4,yy-height);
				stroke(c,'#f65018',5*(1-p)+1,.8);
				stroke(c,'#ffde65',2.4*(1-p)+.5);
			}
			break;
		}
		case 'ice': {
			halo(c,x,y,r*1.35,'#30b9ff',.62*(1-p));
			c.translate(x,y);
			c.rotate(p*.35);
			for (let i=0;i<6;i++) {
				c.rotate(TAU/6);
				const d=r*p*.8, size=r*(1-p);
				c.fillStyle=i%2?'#aaf4ff':'#6ac8ff';
				c.beginPath();
				c.moveTo(d,0);
				c.lineTo(d+size*.45,-3);
				c.lineTo(d+size,0);
				c.lineTo(d+size*.45,3);
				c.closePath();
				c.fill();
				stroke(c,'#eefeff',1,.75);
			}
			break;
		}
		case 'toxin': {
			halo(c,x,y-10*p,r,'#6ebc2e',.6*(1-p));
			for(let i=0;i<5;i++) {
				const xx=x+(i-2)*7+3*Math.sin(p*7+i), yy=y+5-(17+i%3*12)*p;
				const radius=1+(i%2?3:5)*Math.sin(Math.PI*p);
				ring(c,xx,yy,radius,'#99ec58',1.8);
				flare(c,xx-radius*.45,yy-radius*.6,2,'#eeffaf');
			}
			break;
		}
		case 'contact':
			adorn(c,flags,u,v,a,44*s,frame,true);
			burst(c,u,v,r,p,light,deep,5);
			break;
		case 'blast':
		case 'cross':
		case 'impact':
			adorn(c,flags,u,v,a,Math.min(r,65*s),frame,true);
			burst(c,u,v,r,p,light,deep);
			if(kind==='impact') {
				for(let i=0;i<6;i++) {
					const d=r*p,w=2.4*i;
					ring(c,u+d*Math.cos(w),v+d*Math.sin(w)-4*p*(1-p)*16*s,3*s,light,1.6);
				}
			}
			break;
		case 'shard':
		case 'return':
		case 'knife':
		case 'spark': {
			const shard=kind==='shard', back=kind==='return';
			const t=shard ? .68:back ? .9:1;
			const k=flags&8?Math.min(1,age*16):1;
			if(back && ((flags>>5)&31)===motifIndex.back) recall(c,x,y,u,v,p,s);
			if(flags&2 && p>.68) c.globalAlpha*=1-.56*(p-.68)/.32;
			projectile(c,id,ax,ay,a,s*t*(.75+.25*k),frame,flags,k*t);
			break;
		}
	}
}

// A hollow bracket cannot be confused with a second projectile.
export function drawAim(ctx,game) {
	const aim=game.liveAim;
	if (!aim || !game.local || game.frozen) return;
	const [light]=palette(nativeArt[game.meta(game.me).hero]);
	ctx.save();
	ctx.translate(game.local.x,game.local.y);
	ctx.rotate(Math.atan2(aim.y,aim.x));
	ctx.beginPath();
	ctx.moveTo(36,-10);
	ctx.lineTo(43,-5);
	ctx.moveTo(43,5);
	ctx.lineTo(36,10);
	stroke(ctx,'#100d22',4);
	stroke(ctx,light,2);
	ctx.restore();
}
