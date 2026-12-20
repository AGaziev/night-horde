// Eight 48 px cels per weapon, drawn once at native pixel resolution.
// Motion changes the silhouette, highlights and material inside each cel.
export const nativeArt = {
	knight:'arc', witch:'spark', ranger:'knife', herald:'beam',
	smith:'hammer', stormcaller:'thunder', alchemist:'flask', spearmaiden:'lance',
};

const ink='#170f28', white='#fffde6', gold='#ffc452', shade='#b45728';
const colors = {
	arc:['#84d8ff','#3477fe'], spark:['#f7acff','#a953ff'], knife:['#95ffea','#16c4ac'],
	beam:['#ffe983','#ff9222'], hammer:['#ffa354','#f04923'], thunder:['#78faff','#168aff'],
	flask:['#d4ff64','#6bda25'], lance:['#ff9997','#f83564'],
};
const pitch=48, images=new Map();
export const palette = id => colors[id] || colors.knife;

function drawCel(ctx,id,f) {
	const [light,deep]=palette(id);
	const t=f*Math.PI/4, swing=Math.round(Math.sin(t)*3);
	const box=(color,x,y,w=1,h=1)=>{
		ctx.fillStyle=color;
		ctx.fillRect(Math.round(x),Math.round(y),w,h);
	};
	function line(color,x,y,u,v,size=1) {
		const steps=Math.max(1,Math.abs(u-x),Math.abs(v-y));
		for(let i=0;i<=steps;i++) box(color,x+(u-x)*i/steps,y+(v-y)*i/steps,size,size);
	}
	function gem(x,y,r,c) {
		for(let i=-r;i<=r;i++) box(c,x-r+Math.abs(i),y+i,2*(r-Math.abs(i))+1);
	}
	function star(x,y,r=2) {
		box(white,x-r,y,2*r+1,1);
		box(white,x,y-r,1,2*r+1);
	}
	function ribbon(x,y,length,size) {
		for(let i=0;i<length;i++) {
			const py=y+Math.round(i/length*(3+4*Math.sin(t+i*.38)));
			box(ink,x-i,py-1,1,size+2);
			box(deep,x-i,py,1,size);
			box(light,x-i,py);
		}
	}
	function vial() {
		const cx=22, cy=26;
		for(let i=-12;i<=12;i++) {
			const w=Math.round(Math.sqrt(156-i*i));
			box(ink,cx-w-1,cy+i,2*w+3,1);
			box(i<2?'#a1ebff':'#3988a9',cx-w,cy+i,2*w+1,1);
			if(w<3) continue;
			for(let j=2-w;j<w-1;j++) {
				const surface=-3+2*Math.sin(t+j*.32);
				const c=i<surface?'#283252':i<surface+1.4?white:i<surface+4?light:
					Math.abs(j)+i>9?'#207044':'#6dc826';
				box(c,cx+j,cy+i);
			}
		}
		line(ink,23,14,30,7,10);
		line('#6995a3',24,15,31,8,8);
		line('#304264',26,15,33,8,5);
		line(ink,28,8,36,16,4);
		line(gold,29,9,37,17,2);
		line(shade,32,7,39,14,2);
		line(white,15,20,13,24,2);
		for(let i=0;i<5;i++) {
			const n=(f+3*i)%9;
			gem(16+(i*7)%14,32-n,1,n>6?white:light);
			if(i<3) gem(35+(3*i+f)%8,12-((f+3*i)%8),i%2,light);
		}
		star(14,22,1+(f%4===0?2:0));
	}
	switch(id) {
		case 'knife':
		case 'lance': {
			const spear=id==='lance', guard=spear?24:16;
			const half=spear?6:[5,4,3,2,3,4,5,6][f];
			ribbon(guard,26,guard-3,3);
			if(spear) ribbon(guard,20,18,2);
			box(ink,2,21,guard,7);
			box('#824e44',3,22,guard,5);
			box(gold,3,22,guard,1);
			for(let x=5;x<guard;x+=4) line('#32253f',x,23,x-1,26,1);
			box(ink,guard-2,16,5,17);
			box(shade,guard-1,17,3,15);
			box(gold,guard,17,2,14);
			gem(guard,17,1,white);
			for(let x=guard+1;x<=46;x++) {
				const k=(x-guard)/(46-guard);
				const h=Math.max(0,Math.round(half*Math.min(1,(1-k)*1.5,k*5)));
				box(ink,x,23-h,1,2*h+3);
				box(f>2 && f<6?'#86a2cc':'#c6e7ff',x,24-h,1,2*h+1);
				if(h) box(spear?'#8f475f':'#476a94',x,25,1,h);
				box(white,x,24-h);
				if(k<.63) box(spear?gold:light,x,24);
				if(Math.abs(k-f/7)<.075) box(white,x,24-h,1,h*2+1);
			}
			gem(guard,24,5,ink);
			gem(guard,24,4,gold);
			gem(guard,24,3,deep);
			gem(guard,23,1,white);
			if (f>1 && f<7) star(guard+Math.round((45-guard)*f/7),23-half, f===5?3:1);
			break;
		}
		case 'spark': {
			for(let i=-1;i<=1;i++) for(let x=2;x<34;x++) {
				const a=t+x*.36+i*2, y=24+Math.sin(a)*(1-x/34)*6+5*i;
				const w=Math.round((x/34)*3);
				box(deep,x,y-w,1,2*w+1);
				box(light,x,y);
			}
			for(let n=0;n<3;n++) {
				const x=30+n*3, r=12-3*n+Math.round(Math.sin(t+n));
				for(let y=-r;y<=r;y++) {
					const w=Math.round(Math.sqrt(r*r-y*y));
					box([deep,light,white][n],x-w,24+y,2*w+1,1);
				}
			}
			gem(36,24,3,'#ffb0fb');
			star(36,24,2);
			star(28+Math.cos(t)*12,24+Math.sin(t)*14,2);
			break;
		}
		case 'beam': {
			for(let i=0;i<8;i++) {
				const a=(i+f/8)*Math.PI/4;
				line(light,25+Math.cos(a)*11,24+Math.sin(a)*11,25+Math.cos(a)*17,24+Math.sin(a)*17,2);
			}
			gem(27,24,13,deep);
			gem(27,24,11,white);
			gem(27,24,8,shade);
			gem(27,24,6,gold);
			box(light,2,22,44,5);
			box(white,5,23,42,3);
			star(27,24,7+swing);
			break;
		}
		case 'arc': {
			for(let i=-21;i<=21;i++) {
				const x=34-Math.round(i*i*.043), w=Math.round((8+swing*.55)*(1-i*i/450));
				if(i%4 || f%2) box(deep,x-w-6,24+i,4);
				box('#3187c5',x-w,24+i,w+2);
				box(light,x-Math.floor(w*.6),24+i,Math.floor(w*.6)+2);
				box(white,x,24+i,3);
			}
			const y=f*5-17;
			star(34-y*y*.043,24+y,4);
			break;
		}
		case 'hammer': {
			line(ink,5,36,26,15,7);
			line(shade,6,37,27,16,5);
			line(gold,6,37,27,16,2);
			for(let i=0;i<4;i++) line(ink,9+4*i,34-4*i,12+4*i,37-4*i);
			for(let i=-13;i<=13;i++) {
				const x=28+i, y=18+i, rim=Math.abs(i)>8;
				const w=(rim?9:7)-Math.max(0,Math.abs(i)-11);
				line(ink,x-w-1,y+w+1,x+w+1,y-w-1,2);
				line(rim?shade:'#4d4269',x-w,y+w,x+w,y-w,2);
				box(rim?gold:'#b4bad0',x+w,y-w,2,2);
				if(rim) line(f%4<2?deep:gold,x-w+2,y+w-2,x+w,y-w,1);
			}
			gem(28,18,8,ink);
			gem(28,18,6,deep);
			gem(28,18,3+Math.round(Math.sin(t)),gold);
			star(28,18,3);
			for(let j=0;j<5;j++) gem(15+j*6,7+j*3-(f+j)%6,1,j%2?light:deep);
			break;
		}
		case 'thunder': {
			let x=2,y=25;
			for(let i=1;i<=6;i++) {
				const u=2+i*7, v=i===6?24:Math.round(24+Math.sin(i*2.7+t)*8);
				line(deep,x-2,y-2,u-2,v-2,5);
				line(light,x-1,y-1,u-1,v-1,3);
				line(white,x,y,u,v);
				if(i%2) line(light,x,y,x-5,y+(i===3?-12:11));
				x=u;
				y=v;
			}
			star(x,y,3);
			break;
		}
		case 'flask': vial(); break;
	}
}

function strip(id) {
	if (images.has(id)) return images.get(id);
	const canvas=document.createElement('canvas');
	canvas.width=8*pitch;
	canvas.height=pitch;
	const ctx=canvas.getContext('2d');
	for(let f=0;f<8;f++) {
		ctx.save();
		ctx.translate(f*pitch,0);
		ctx.beginPath();
		ctx.rect(0,0,pitch,pitch);
		ctx.clip();
		drawCel(ctx,id,f);
		ctx.restore();
	}
	images.set(id,canvas);
	return canvas;
}

export function weapon(ctx,id,x,y,size,angle,frame) {
	ctx.save();
	ctx.translate(x,y);
	ctx.rotate(angle);
	ctx.drawImage(strip(id),(Math.floor(frame)&7)*pitch,0,pitch,pitch,-size/2,-size/2,size,size);
	ctx.restore();
}
