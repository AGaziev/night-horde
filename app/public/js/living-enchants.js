// The generated strip has 18 form silhouettes, 4 elemental wakes,
// a prismatic bloom and a gold star. Paint behind the native cel.
const sheet = typeof Image==='function' ? new Image() : null;
if(sheet) sheet.src='/sprites/living-enchants.png';

const tints = [
	null, ['#ffe987','#ff6827'], ['#d3fcff','#42caff'],
	['#f5cbff','#b366ff'], ['#e7ff70','#86db24'],
];
// Detonator, Contagion, Galvanism, Repeat, Cross, Glass, Blood Shield, Time.
const relics = [0,24,22,21,6,16,23,13,9];
export function attackColors(flags,fallback) {
	return tints[(flags>>10)&7] || fallback;
}

function stamp(c,cell,x,y,size,angle,alpha) {
	if(!cell || size<=0 || alpha<=0) return;
	c.save();
	c.translate(x,y);
	if(angle) c.rotate(angle);
	c.globalAlpha*=alpha;
	c.drawImage(sheet,(cell-1)*64,0,64,64,-size/2,-size/2,size,size);
	c.restore();
}

// Each casting uses its own clock. Local rotation and scale are uniform
// so a travelling knife and a 400-unit ray never stretch the same sprite.
export function adorn(c,flags,x,y,a,size,frame,impact=false) {
	if(!(flags>>5) || !sheet?.naturalWidth) return;
	const form=flags>>5&31, school=flags>>10&7, rank=flags>>13&3;
	const jewel=relics[flags>>15&15];
	const phase=frame*Math.PI/4;
	const beat=Math.sin(phase);
	c.save();
	c.translate(x,y);
	c.rotate(a);
	if(impact) {
		const t=Math.min(1,frame/8);
		if(jewel) stamp(c,jewel,0,0,size*(.85+1.25*Math.sqrt(t)),.8*t,1-t*t);
		else if(school && rank>=2) stamp(c,18+school,0,0,size*(.8+t),phase*.25,.85*(1-t));
		c.restore();
		return;
	}
	if(school) {
		const length=size*(1+.11*rank);
		const offset=form ? .73:.51;
		stamp(c,18+school,-size*offset,0,length,.09*beat,.8);
		// At higher mastery the wake separates into two drifting tongues.
		if(rank>=2) stamp(c,18+school,-size*(offset+.48),size*.13*beat,
			length*.76,.16*Math.cos(phase),.5);
		if(rank===3) stamp(c,24,-size*(offset+.81),size*.23*Math.cos(phase),
			size*(.32+.09*beat),phase*.25,.9);
	}
	if(form && form<=18) {
		const angle=form===17?phase*.5:form===9?phase:form===2 ? .18*beat:0;
		const lift=form===6||form===15||form===18;
		stamp(c,form,-size*(lift ? .52:.16),0,size*(1.14+.07*beat),angle,.98);
	}
	if(jewel) {
		// A gold item gilds the attack itself, including contact-free paths.
		const length=size*(form ? .9:1.26);
		const spin=jewel===9 || jewel===23 || jewel===24;
		stamp(c,jewel,-size*(form ? .62:.18),0,length,spin?phase*.45:-.1*beat,.85);
	}
	c.restore();
}

// Animated highlights travelling along a beam, wake or thread. The origin
// and last point always match the attack in the world.
export function inlay(c,flags,length,size,p) {
	if(!(flags>>5) || !sheet?.naturalWidth || length<12) return;
	const form=flags>>5&31, school=flags>>10&7, jewel=relics[flags>>15&15];
	const cell=school?18+school:form||jewel;
	const n=Math.max(1,Math.min(5,Math.floor(length/(size*1.35))));
	for(let i=0;i<n;i++) {
		const t=(i+p)/n;
		stamp(c,i%2 && form?form:cell,length*t,0,size,0,.78*Math.sin(t*Math.PI));
	}
}
