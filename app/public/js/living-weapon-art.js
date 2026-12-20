// Transparent, square cels. A weapon is rotated around its centre, never
// stretched across the trajectory. The path itself stays in server space.
const sheet=typeof Image==='function' ? new Image() : null;
if(sheet) sheet.src='/sprites/living-relics.png';
export function cel(c,i,x,y,size,angle=0,alpha=1) {
	if(!sheet?.naturalWidth || size<1 || alpha<=0) return false;
	c.save();
	c.translate(x,y);
	if(angle) c.rotate(angle);
	c.globalAlpha*=alpha;
	c.drawImage(sheet,i*96,0,96,96,-size/2,-size/2,size,size);
	c.restore();
	return true;
}

export function sword(c,x,y,angle,d,p) {
	// Keep the hilt by the wrist. The outer, luminous crest carries the
	// rest of an extended swing when the player has extra reach.
	const offset=.44*d;
	return cel(c,p<.17?0:p<.48?1:p<.8?2:1,x+Math.cos(angle)*offset,y+Math.sin(angle)*offset,d,angle);
}

export function twin(c,x,y,a,scale,frame,second,copies) {
	// Each head is inset from its cel's right edge. Offset the two cores
	// within the hit disc, leaving their tails slightly out of phase.
	const size=52*scale;
	const side=second?1:-1;
	const phase=frame*.56+side*.64;
	const bend=side*(.14+.09*Math.sin(phase));
	const lift=side*scale*(6+1.6*Math.cos(phase));
	const dx=Math.cos(a+bend),dy=Math.sin(a+bend);
	const u=x-.275*size*dx-lift*Math.sin(a), v=y-.275*size*dy+lift*Math.cos(a);
	for(let i=1;i<Math.min(3,copies);i++){
		const d=scale*side*(9*i+1.6*Math.cos(phase+i));
		cel(c,second?9:8,u-13*scale*dx-d*Math.sin(a),v-13*scale*dy+d*Math.cos(a),size*.69,a+bend,.88);
	}
	return cel(c,second?9:8,u,v,size*(1+.07*Math.sin(phase)),a+bend);
}

export function ripples(c,x,y,r,p,school) {
	const i=school===1?5:school===2?6:school===3?7:4;
	const beat=Math.sin(p*Math.PI*8);
	cel(c,i,x,y,r*(2.22+.04*beat),p*.84,.68);
	if(i===4) {
		for(const side of [-1,1]) {
			const t=(p*4+(side===1 ? .5 : 0))%1;
			cel(c,10,x+.46*r*side,y-r*(.28*t+.12*side),r*(.32+.3*t),0,.92*(1-t*t));
		}
	}
}
