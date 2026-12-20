// Baked pixel cels. Keep the hammer rigid and anchor its head on the hit.
// Ground decals and the returning wave are drawn below monsters.
const sheet=typeof Image==='function' ? new Image() : null;
if(sheet) sheet.src='/sprites/living-smith.png';
const TAU=Math.PI*2;
function stamp(c,index,x,y,d,a=0,opacity=1,head=false) {
	if(!sheet?.naturalWidth || d<1 || opacity<=0) return;
	c.save();
	c.translate(x,y);
	if(a) c.rotate(a);
	c.globalAlpha*=opacity;
	c.drawImage(sheet,index*96,0,96,96,-d*.5,-d*(head ? .25 : .5),d,d);
	c.restore();
}

export function hammer(c,x,y,u,v,r,p,s,overlay) {
	const side=u<x?-1:1;
	const down=Math.min(1,p/.25), bounce=Math.max(0,(p-.32)/.68);
	// The handle points back toward the wielder while the head descends.
	const a=Math.atan2(v-y,u-x)+Math.PI/2;
	const height=1-down*down;
	const size=83*s;
	const hx=u-side*height*size*.48, hy=v-size*(.91*height+.14*Math.sin(bounce*Math.PI));
	const angle=a-side*(height*1.14+.09*Math.sin(bounce*TAU));
	if(down===1) {
		const t=(p-.25)/.75;
		stamp(c,4+Math.min(3,Math.floor(t*4)),u,v,2.1*r*(.5+.5*Math.sqrt(t)),0,.94);
		stamp(c,3,u+side*24*s*t,v-s*44*t*(1.9-t),56*s,angle+t,.92*(1-t));
	}
	overlay(hx,hy,angle-Math.PI/2);
	stamp(c,down===1&&p<.69?1:0,hx,hy,size,angle,Math.min(1,(1-p)*3),true);
}

export function aftershock(c,x,y,r,p) {
	stamp(c,p<.46?8:9,x,y,1.28*r,0,.76);
	stamp(c,4+Math.min(3,Math.floor(p*4)),x,y,r*(.75+1.4*Math.sqrt(p)),.33,.89);
}

// Tile a horizontal strip along the true damage segment. Rotate by half
// turns for variation. A tiny leftover segment never stretches a tile.
export function fissure(c,x,y,u,v,r,p) {
	const len=Math.hypot(u-x,v-y);
	if(len<1) return;
	c.save();
	c.translate(x,y);
	c.rotate(Math.atan2(v-y,u-x));
	const size=Math.min(92,r*4.5);
	const n=Math.max(1,Math.min(24,Math.ceil(len/(size*.84))));
	const w=len/n, d=Math.min(size,1.31*w);
	for(let i=0;i<n;i++) {
		const heat=(i+.5)/n;
		const hot=p<.28 || Math.abs(heat-p*1.6)<.15;
		stamp(c,hot?10:11,w*(i+.5),0,d,(i%2)*Math.PI,.97-.31*p);
	}
	c.restore();
}

// Recall carries a pale, moving pair of arrowheads. It is visually
// separate from both the outbound projectile and the original wake.
export function recall(c,x,y,u,v,p,s,area=0) {
	const len=Math.hypot(u-x,v-y), angle=Math.atan2(v-y,u-x);
	if(area) {
		if(p<.19) return;
		p=(p-.19)/.81;
		const full=s<1?Math.min(24,len+area):len+area;
		const radius=full*(1-p*p);
		const d=radius*2.15;
		stamp(c,p<.57?12:13,u,v,d,-p*.42,.63);
		for(let i=0;i<4;i++) {
			const a=angle+TAU*i/4;
			stamp(c,14,u+Math.cos(a)*radius,v+Math.sin(a)*radius,Math.min(42*s,radius*.7),a,.94);
		}
	}
	if(len>10*s) {
		const t=area?p*p:p, advance=Math.min(1,t+(area?21:33)*s/len);
		stamp(c,14,x+(u-x)*advance,y+(v-y)*advance,Math.min(45*s,len*.48),angle+Math.PI,.97);
		if(area) stamp(c,2,x+(u-x)*t,y+(v-y)*t,60*s,angle+Math.PI/2+p*TAU,.94,true);
	}
	if(p>.65) stamp(c,15,u,v,54*s*(p-.65)/.35,0,.92);
}
