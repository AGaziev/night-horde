// Transparent attack strip. Each cell has the same 64px pitch. Crops remove
// padding so the visible edge of a slash or puddle matches its hit area.
const sheet=new Image();
sheet.src='/sprites/living-attacks.png';
const frames={
	arc:[0,21,5,36,55], spark:[1,1,18,59,31], knife:[2,1,22,59,21],
	beam:[3,2,24,60,17], hammer:[4,3,6,56,48], thunder:[5,5,1,54,60],
	flask:[6,5,11,52,43], lance:[7,1,20,60,28], shard:[8,2,16,59,30],
	barb:[9,2,2,58,57], cross:[10,2,3,60,57], blast:[11,5,6,54,50],
	pool:[12,1,2,60,53], thread:[13,1,18,60,25], trail:[14,1,18,60,24],
	wave:[15,1,1,60,60],
};
export const nativeArt={knight:'arc',witch:'spark',ranger:'knife',herald:'beam',smith:'hammer',
	stormcaller:'thunder',alchemist:'flask',spearmaiden:'lance'};

function stamp(ctx,id,x,y,w,h,angle=0) {
	if (!sheet.naturalWidth || !(w>0 && h>0)) return;
	const [index,left,top,width,height]=frames[id];
	ctx.save();
	ctx.translate(x,y);
	ctx.rotate(angle);
	ctx.drawImage(sheet,index*64+left,top,width,height,-w/2,-h/2,w,h);
	ctx.restore();
}
export function attackIcon(hero) {
	const n=document.createElement('span');
	n.className='live-icon live-weapon';
	n.style.backgroundImage='url('+sheet.src+')';
	n.style.backgroundSize='1600% 100%';
	n.style.backgroundPosition=frames[nativeArt[hero]][0]*100/15+'% 0';
	n.setAttribute('aria-hidden','true');
	return n;
}

// Use the same attack art in the camp, upgrade previews and world.
export function drawAttack(ctx,hero,ev,p,mini=false) {
	const [,,kind,x,y,u,v,r]=ev, dx=u-x, dy=v-y, length=Math.hypot(dx,dy);
	const a=x+dx*p, b=y+dy*p, angle=Math.atan2(dy,dx);
	const size=mini ? .53 : 1;
	const flash=(id,x,y,d)=>stamp(ctx,id,x,y,d,d,p*.35);
	const span=(id,d)=>stamp(ctx,id,(x+u)/2,(y+v)/2,length,d,angle);
	const head=nativeArt[hero] || 'knife';
	ctx.imageSmoothingEnabled=false;
	if(kind==='pool') {
		ctx.globalAlpha*=.54;
		stamp(ctx,'pool',x,y,r*2,r*2.08,.12*p);
	} else if(kind==='trail' || kind==='thread') {
		ctx.globalAlpha*=kind==='trail' ? .42 : .73;
		span(kind,Math.min(r*1.65,mini?6:15));
	} else if(kind==='blast' || kind==='cross' || kind==='aftershock' || kind==='impact') {
		ctx.globalAlpha*=.85*(1-p);
		const d=2*r*(.4+.6*Math.sqrt(p));
		flash(kind==='impact'?'pool':kind==='blast'?'blast':'cross',u,v,d);
	} else if(kind==='flank') {
		stamp(ctx,'arc',u,v,r*1.35,r*2,angle);
	} else if(kind==='barb') {
		stamp(ctx,'barb',u,v-6*size,30*size,32*size);
	} else if(kind==='wave' || kind==='collapse') {
		const back=kind==='collapse', radius=length*(back?1-p:p);
		ctx.globalAlpha*=.56;
		stamp(ctx,'pool',back?u:x,back?v:y,2*radius,2*radius);
		if(back) stamp(ctx,head,a,b,34*size,29*size,angle);
	} else if(kind==='orbit') {
		const phase=angle+p*2*Math.PI;
		stamp(ctx,head,x+length*Math.cos(phase),y+length*Math.sin(phase),30*size,23*size,phase+Math.PI/2);
	} else if(kind==='arc') {
		const distance=length*(.6+.3*p);
		const sweep=angle+(p-.5)*1.25;
		const h=mini?43:Math.min(length*1.6,310);
		stamp(ctx,'arc',x+Math.cos(sweep)*distance,y+Math.sin(sweep)*distance,h*.58,h,sweep);
	} else if(kind==='beam' || kind==='thrust') {
		if(kind==='beam') {
			span('beam',Math.max(4,r*(1.15-.75*p)));
			flash('wave',u,v,24*size*(1-p));
		} else {
			const t=Math.min(1,p*4);
			stamp(ctx,'lance',x+dx*t*.56,y+dy*t*.56,length*t*.91,24*size,angle);
			flash('cross',x+dx*t,y+dy*t,30*size*(1-p));
		}
	} else if(kind==='hammer') {
		const swing=Math.sin(p*Math.PI)*.52;
		stamp(ctx,'hammer',u,v-16*size,56*size,49*size,angle+swing);
		ctx.globalAlpha*=.55*(1-p);
		flash('blast',u,v,1.9*r);
	} else if(kind==='thunder') {
		const height=mini?33:118;
		stamp(ctx,'thunder',u,v-height*.4,height*.67,height,p*.06);
		flash('cross',u,v,r*1.9*(1-p));
	} else if(kind==='storm') {
		if(length>5) stamp(ctx,'thunder',(x+u)/2,(y+v)/2,19*size,length,angle-Math.PI/2);
		flash('wave',u,v,18*size*(1-p));
	} else if(kind==='flask') {
		const height=mini?16:Math.min(86,24+length*.22);
		ctx.save();ctx.globalAlpha*=.56;
		stamp(ctx,'pool',u,v,r*2,r*2);
		ctx.restore();
		stamp(ctx,'flask',a,b-4*p*(1-p)*height,30*size,27*size,p*5);
	} else if(kind==='shard') {
		stamp(ctx,'shard',a,b,20*size,10*size,angle);
	} else {
		const back=kind==='return';
		if(back) flash('wave',a,b,21*size);
		const width=(head==='lance'?60:head==='knife'?34:38)*size;
		const height=(head==='knife'?14:head==='spark'?21:26)*size;
		stamp(ctx,head,a,b,width,height,angle);
	}
}

export function drawAim(ctx,game) {
	const aim=game.liveAim;
	if (!aim || !game.local || game.frozen) return;
	const {x,y}=game.local;
	const angle=Math.atan2(aim.y,aim.x);
	ctx.save();
	ctx.imageSmoothingEnabled=false;
	stamp(ctx,'shard',x+aim.x*44,y+aim.y*44,23,12,angle);
	ctx.restore();
}
