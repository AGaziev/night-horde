import { visibleAttacks } from './living-visuals.js';
import { moves, icon } from './living-icons.js';
import { CARDS, RARITIES, LIVING } from '/shared/living.js';
import { HEROES, WEAPONS } from '/shared/content.js';
import { ICON_ATLAS_FILE, iconCell } from '/shared/icon-atlas.js';
import { geometry } from '/shared/living-geometry.js';
import { cardText, volleyText, fmt, interactions } from '/shared/living-text.js';
import { previewAttack } from './living-preview.js';
import { sprites, blit } from './sprites.js';

const $ = id => document.getElementById(id);
function el(tag, cls, text) {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text != null) n.textContent = text;
	return n;
}
const groups = {stat:'Характеристики', effect:'Эффекты', form:'Форма атаки', rule:'Правила'};
const atlas = new Image();
atlas.src = ICON_ATLAS_FILE;
function tile(ctx,hero,x,y,d) {
	const cell = iconCell('weapon',HEROES[hero].weapon);
	if (cell >= 0 && atlas.naturalWidth) ctx.drawImage(atlas,32*cell,0,32,32,x-d/2,y-d/2,d,d);
}
function segment(ctx,x,y,x2,y2,width,color) {
	ctx.strokeStyle=color;
	ctx.lineWidth=width;
	ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x2,y2); ctx.stroke();
}
function ring(ctx,x,y,r,width,color) {
	ctx.strokeStyle=color; ctx.lineWidth=width;
	ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.stroke();
}
function pulse(ctx,x,y,r,color) {
	if (r<=0) return;
	const light=ctx.createRadialGradient(x,y,0,x,y,r);
	light.addColorStop(0,color+'c0');
	light.addColorStop(.38,color+'45');
	light.addColorStop(1,color+'00');
	ctx.fillStyle=light;
	ctx.fillRect(x-r,y-r,2*r,2*r);
}
function pool(ctx,x,y,r,p) {
	const water=ctx.createRadialGradient(x,y,0,x,y,r);
	water.addColorStop(0,'#2cbfad10');
	water.addColorStop(.70,'#19b4ac28');
	water.addColorStop(.92,'#66f8d84d');
	water.addColorStop(1,'#297b9800');
	ctx.fillStyle=water;
	ctx.fillRect(x-r,y-r,2*r,2*r);
	ctx.lineWidth=1.5;
	for(let i=0;i<5;i++) {
		const angle=x*.03+y*.01+1.257*i+p*.5;
		ctx.strokeStyle=i%2?'#7af3e293':'#49bdca8a';
		ctx.beginPath(); ctx.arc(x,y,r*.92,angle,angle+.87); ctx.stroke();
		const cycle=(p*3+i*.37)%1;
		const dist=r*(.28+.12*i);
		ring(ctx,x+dist*Math.cos(angle),y+dist*Math.sin(angle)-cycle*7,1.3+cycle,1,'#a5fff2aa');
	}
}
function drawAttack(ctx, hero, ev, p, color) {
	const [,,kind,x,y,u,v,r]=ev, dx=u-x, dy=v-y, length=Math.hypot(dx,dy);
	const a=x+dx*p, b=y+dy*p, angle=Math.atan2(dy,dx);
	const sprite=(name,x,y,scale,rot=0)=>{
		const s=sprites.get(name);
		if (!s) return;
		ctx.save();ctx.translate(x,y);ctx.rotate(rot);
		blit(ctx,s,Math.min(s.frames-1,Math.floor(p*s.frames)),0,0,scale,false);
		ctx.restore();
	};
	if(kind==='pool') {
		pool(ctx,x,y,r,p);
	} else if (kind==='collapse' || kind==='wave') {
		const back=kind==='collapse', radius=length*(back?1-p:p);
		const cx=back?u:x, cy=back?v:y, light=back?'#ffd18d':color;
		ring(ctx,cx,cy,radius,2,light);
		if(hero==='smith') {
			const phase=angle+Math.PI-p*2*Math.PI;
			tile(ctx,hero,cx+radius*Math.cos(phase),cy+radius*Math.sin(phase),32);
		} else {
			ctx.globalAlpha*=.26;
			ring(ctx,cx,cy,radius,9,light);
		}
	} else if (kind==='blast' || kind==='cross') {
		const radius=r*Math.sqrt(p);
		ctx.globalAlpha*=1-p;
		pulse(ctx,x,y,radius,'#ffc177');
		for(let i=0;i<7;i++) {
			const theta=i*.898+x*.027;
			const vx=radius*Math.cos(theta), vy=radius*Math.sin(theta);
			segment(ctx,x+.7*vx,y+.7*vy,x+vx,y+vy,2,'#ffe1a0');
		}
	} else if (kind==='trail' || kind==='thread') {
		const thread=kind==='thread';
		ctx.globalAlpha*=thread ? .75 : .62*(1-p);
		segment(ctx,x,y,u,v,thread?4:Math.min(r,10),thread?'#be79ef52':'#f078302b');
		if(!thread) ctx.setLineDash([3,5,1,7]);
		segment(ctx,x,y,u,v,thread?1:2,thread?'#efc1ff':'#ffb25d');
		if(thread) pulse(ctx,a,b,9,'#edafff');
	} else if (kind==='orbit' || kind==='hammer') {
		const theta=angle+p*2*Math.PI;
		tile(ctx,hero,x+length*Math.cos(theta),y+length*Math.sin(theta),32);
	} else if (kind==='arc') {
		sprite('blade_steel',u,v,Math.max(.32,length/150),angle);
	} else if (kind==='barb') {
		pulse(ctx,u,v,Math.min(24,r+9),'#bc82ff');
		const tilt=Math.sin(p*15)*.15;
		sprite(hero==='witch'?'bolt':'knife',u,v,1.2,2+tilt);
		segment(ctx,u-6,v+5,u+6,v+5,1.5,'#efd2ff');
	} else if (kind==='storm') {
		pulse(ctx,u,v,16,'#a8ecff');
		if(length<5) return;
		ctx.beginPath();ctx.moveTo(x,y);
		const steps=Math.ceil(length/19);
		for(let i=1;i<steps;i++) {
			const zig=Math.sin(81*i+x+Math.floor(p*4))*6;
			ctx.lineTo(x+dx*i/steps-dy/length*zig,y+dy*i/steps+dx/length*zig);
		}
		ctx.lineTo(u,v);
		ctx.strokeStyle='#7ed6fa55';ctx.lineWidth=4;ctx.stroke();
		ctx.strokeStyle='#d5faff';ctx.lineWidth=1;ctx.stroke();
	} else {
		const back=kind==='return', shard=kind==='shard';
		const tint=back?'#ffd47d':shard?'#c5edff':hero==='witch'?'#d3a1ff':'#85e8ff';
		const tail=Math.min(p,(shard?22:57)/Math.max(1,length));
		const tx=a-dx*tail, ty=b-dy*tail;
		const glow=ctx.createLinearGradient(tx,ty,a,b);
		glow.addColorStop(0,tint+'00');glow.addColorStop(1,tint+'d8');
		segment(ctx,tx,ty,a,b,shard?2:4,glow);
		pulse(ctx,a,b,shard?8:17,tint);
		if(shard || hero==='ranger') sprite('knife',a,b,shard ? .72 : 1.04,angle);
		else if(hero==='spearmaiden') sprite('spear',a,b,1.45,angle);
		else if(hero==='witch' || hero==='stormcaller') sprite('bolt',a,b,1.4,angle);
		else tile(ctx,hero,a,b,24);
	}
}
// Keep the full halo and hammer sweep inside the shallow preview, including
// the collapsing final leg. A ricochet or a jump still retraces its own line.
function previewPart(ctx,hero,ev,p,origin) {
	const [,,kind,x,y,u,v,r]=ev;
	const back=kind==='return' && u===origin.x && v===origin.y;
	const color=back?'#ffcd72':'#76e3f6';
	const wave=kind==='wave' || (back && hero==='herald');
	const hammer=kind==='hammer' || (back && hero==='smith');
	if (wave || hammer) {
		const cx=back?u:x, cy=back?v:y;
		const angle=back?Math.atan2(y-v,x-u):Math.atan2(v-y,u-x);
		const len=Math.hypot(u-x,v-y);
		const radius=wave?len*(back?1-p:p):len;
		const sweep=angle+(back?-1:1)*p*2*Math.PI;
		ctx.beginPath();
		ctx.ellipse(cx,cy,radius,Math.min(17,radius*.3),0,wave?0:sweep-.7,wave?Math.PI*2:sweep+.7);
		ctx.lineWidth=Math.max(2,r*.46);
		ctx.strokeStyle=color;
		ctx.stroke();
		if(hammer) tile(ctx,hero,cx+radius*Math.cos(sweep),cy+17*Math.sin(sweep),19);
		else tile(ctx,hero,cx+radius*Math.cos(angle),cy+17*Math.sin(angle),13);
		return;
	}
	if (kind==='arc') {
		const s=sprites.get('blade_steel');
		if (s) blit(ctx,s,Math.floor(p*s.frames),u,v,.28,false);
		return;
	}
	drawAttack(ctx,hero,ev,p,color);
}

function preview(hero,build) {
	const canvas=el('canvas','live-preview');
	canvas.width=208;canvas.height=54;
	const ctx=canvas.getContext('2d');
	const {origin,twin,targets,events,duration}=previewAttack(hero,build);
	ctx.imageSmoothingEnabled=false;
	let start, animation;
	function frame(now) {
		if (!canvas.isConnected) { observer.disconnect(); return; }
		start ??= now;
		const t=((now-start)/1000)%duration;
		ctx.clearRect(0,0,208,54);
		const dummy=sprites.visual('skel'), unit=sprites.get(hero);
		if (unit) {
			blit(ctx,unit,0,origin.x,origin.y+21,.7,false);
			if (twin) {
				ctx.globalAlpha=.6;
				blit(ctx,unit,0,twin.x,twin.y+17,.5,false);
				ctx.globalAlpha=1;
			}
		}
		if (dummy) for (const target of targets) {
			const shift=target===targets[0] && build.homing && !build.vise ? Math.min(12,t*30) : 0;
			blit(ctx,dummy,0,target.x,target.y+shift+13,.48,true);
		}
		for (const {ev,at,life,copies} of events) {
			const p=(t-at)/life;
			if (p<0 || p>=1) continue;
			ctx.save();
			previewPart(ctx,hero,ev,p,origin);
			if (copies>1) {
				ctx.fillStyle='#ffe29e';
				ctx.font='bold 11px system-ui';
				ctx.fillText('×'+copies,ev[3]+(ev[5]-ev[3])*p,12);
			}
			ctx.restore();
		}
		animation=requestAnimationFrame(frame);
	}
	const observer=new IntersectionObserver(entries=>{
		cancelAnimationFrame(animation);
		if (!canvas.isConnected) observer.disconnect();
		else if (entries.at(-1).isIntersecting) animation=requestAnimationFrame(frame);
	});
	observer.observe(canvas);
	return canvas;
}

export function setupLiving({net,game,ui,sound,state,unlocked,ach}) {
	let active=false, hero='knight', previous, lastKey;
	const book=$('live-book'), pages=$('live-pages'), rewards=$('live-rewards');
	const weapon=()=>WEAPONS[HEROES[hero].weapon].name;
	const build=()=>game.living?.build ?? {};
	const setMode=(on)=>{
		if (on===active) return;
		document.body.classList.toggle('live-mode',on);
		if (on) previous=state.hero;
		else {
			state.hero=previous;
			game.living=null;
			book.close();
			$('live-training').replaceChildren();
			$('live-result').replaceChildren();
			rewards.replaceChildren();
		}
		active=on;
		ui.setUnlocks(on ? new Set(Object.keys(HEROES)) : unlocked(),ach.stats);
	};
	function list(box, all) {
		const b=build();
		box.replaceChildren();
		const rules=el('div','live-guide');
		rules.append(el('b','',weapon()+' · '+volleyText(hero,b)),
			el('p','','Первое попадание по каждому врагу наносит полный урон. Повторные удары одного залпа по той же цели слабеют, особенно по боссам.'),
			el('p','','Урон эффектов указан в долях вызвавшего их удара. Следы одного залпа на одном месте бьют раз в 0,32 с.'));
		const notes=interactions(hero,b);
		if (notes.length) {
			const list=el('ul','live-links');
			for(const note of notes) list.append(el('li','',note));
			rules.append(el('b','','Как работают ваши связки'),list);
		}
		box.append(rules);
		for (const [group,name] of Object.entries(groups)) {
			const choices=Object.values(CARDS).filter(c=>c.group===group && (all || b[c.id]));
			if (!choices.length) continue;
			box.append(el('h3','',name));
			for (const c of choices) {
				const row=el('div','live-row live-tier-'+c.rar);
				const count=b[c.id]?' ×'+b[c.id]:'';
				const title=el('b','',c.name+count);
				title.prepend(icon(c.id));
				title.append(el('small','',RARITIES[c.rar]));
				const {action,value}=cardText(c,hero,b,b[c.id]||1);
				const text=el('span','',action);
				text.append(el('small','live-value',value));
				if(c.id==='risk') text.append(el('small','','С полным здоровьем пройдите рывком сквозь врага или выстрел. Бонус действует 1,2 с.'));
				if(c.id==='leech') text.append(el('small','','Максимум щита · '+(8+4*(b.bloodshield||0))));
				if(c.id==='galvanism') text.append(el('small','','Сила заряда зависит от урона, который вызвал крит.'));
				row.append(title,text);
				box.append(row);
			}
		}
	}
	for (const btn of document.querySelectorAll('[data-living-book]')) btn.addEventListener('click',()=>{
		list(pages,ui.screen!=='game' || !Object.keys(build()).length);
		book.showModal();
		book.scrollTop=0;
	});
	$('live-close').onclick=()=>book.close();

	function renderStatus() {
		const b=build(), g=geometry(hero,b);
		const button=$('live-build');
		button.replaceChildren(icon(HEROES[hero].weapon,true),el('b','',weapon()+' · '+fmt(g.damage)+' урона'));
		button.title=volleyText(hero,b)+' · '+fmt(g.rate)+' атак/с. Открыть книгу находок';
		button.append(el('span','live-total','Книга · '+Object.values(b).reduce((a,v)=>a+v,0)));
		$('live-odds').textContent='Следующий босс · '+(game.living?.odds ?? 15)+'% на легендарную';
	}
	function tooltip(c) {
		const b=build();
		const {action,value}=cardText(c,hero,b,(b[c.id]||0)+1);
		return action+' '+value;
	}
	function update(snap) {
		const m=game.living;
		if (!m || !snap) return;
		const left=Math.max(0,Math.ceil(m.expires-snap.tm));
		const key=[m.cargo,m.cargo && left,m.trophies,m.mark,snap.op?.cleared,
			(m.cargo || m.trophies) && Object.values(m.build).join(',')].join('/');
		if(key===lastKey) return;
		lastKey=key;
		const focus=rewards.contains(document.activeElement) ? document.activeElement.dataset.mark : null;
		rewards.replaceChildren();
		if (m.cargo && left) {
			const text='Караван · '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
			const row=el('div','live-cargo',text+' · '+CARDS[m.cargo].name);
			row.title=tooltip(CARDS[m.cargo]);
			rewards.append(row);
		}
		if (m.trophies) {
			const p=snap.op;
			rewards.append(el('strong','','Аванпосты · '+(p?.cleared ?? 0)+' из '+(p?.total ?? '…')));
			m.trophies.forEach((id,i)=>{
				const c=CARDS[id], n=1+(m.build[id]??0);
				const btn=el('button','live-trophy',c.name+(n>1?' ×'+n:''));
				btn.type='button';
				btn.dataset.mark=i;
				btn.setAttribute('aria-pressed',String(m.mark===i));
				btn.title=tooltip(c);
				btn.prepend(icon(id));
				btn.onclick=()=>net.send({t:'trophy',i});
				rewards.append(btn);
				if(focus===String(i)) btn.focus({preventScroll:true});
			});
		}
	}
	game.drawLiving=(ctx,tm)=>{
		for (const {ev,p,alpha} of visibleAttacks(game.livingFx,tm,game.me)) {
			const m=game.meta(ev[1]);
			ctx.save();
			ctx.globalAlpha*=alpha;
			drawAttack(ctx,m.hero,ev,p,m.color);
			ctx.restore();
		}
	};
	return {
		reset:()=>setMode(false),
		lobby(msg) {
			setMode(msg.ruleset===LIVING);
			if(!active) return;
			hero=msg.players.find(p=>p.pid===state.me)?.hero ?? state.hero;
			game.living=null;
			const training=$('live-training');
			if(training.dataset.hero===hero && training.childElementCount) return;
			training.dataset.hero=hero;
			const text=el('div');
			text.append(el('b','',weapon()+' · Босс 15%'),el('span','',moves[hero]));
			training.replaceChildren(preview(hero,{}),text);
		},
		begin(msg) {
			setMode(msg.ruleset===LIVING);
			if(!active) return;
			hero=msg.hero ?? game.meta(state.me).hero;
			game.living=null;
			lastKey=null;
			book.close();
			rewards.replaceChildren();
			renderStatus();
		},
		accept(m) {
			if(!active) return;
			const previous=game.living;
			game.living=m;
			if(previous && m.gold.length>previous.gold.length) {
				const reward=m.gold.at(-1);
				ui.toast('◆ '+CARDS[reward.id].name,'info');
				sound.legendary();
			}
			renderStatus();
			update(game.latest());
		},
		update,
		subtitle:()=>weapon()+' · '+volleyText(hero,build()),
		source:s=>({boss:'Сундук босса',gold:'Сундук босса',elite:'Сундук элиты',opener:'Сундук элиты',altar:'Алтарь',curse:'Проклятый сундук'})[s] ?? 'Выберите находку',
		card(c,i) {
			const card=el('button','card live-card live-tier-'+(c.rar ?? 0));
			card.type='button';
			card.dataset.id=c.id;
			const copy=!c.target && c.level>1?' ×'+c.level:'';
			const rarity=RARITIES[c.rar] ?? (c.target ? 'Кузница' : 'Помощь');
			card.append(el('span','card-key',i+1),el('span','live-rarity',rarity),
				el('b','live-name',c.name+copy));
			card.querySelector('b').prepend(icon(c.target ?? c.id));
			if (c.group==='form') card.append(preview(hero,{...build(),[c.id]:c.level}));
			const item=CARDS[c.target ?? c.id];
			if (item) {
				const {action,value}=cardText(item,hero,build(),c.level);
				const text=c.target ? c.desc+'. '+action : action;
				card.append(el('span','live-desc',text),el('span','live-value',value));
				card.title=text+' '+value;
			} else card.append(el('span','live-desc',c.desc));
			return card;
		},
		result(msg) {
			setMode(msg.ruleset===LIVING);
			if(!active) return;
			book.close();
			const s=msg.stats.find(p=>p.pid===state.me);
			if (!s) return;
			hero=s.hero;
			game.living={build:s.build};
			const box=$('live-result');
			const summary=[HEROES[hero].name,weapon(),volleyText(hero,s.build),
				s.best && s.best.targets+' целей за атаку'].filter(Boolean).join(' · ');
			const compare=el('div','live-compare');
			compare.append(preview(hero,{}),el('b','','→'),preview(hero,s.build));
			box.replaceChildren(el('b','',summary),compare);
			const from={caravan:'Караван',outposts:'Аванпосты',boss:'Босс'};
			for(const reward of s.gold ?? []) box.append(el('p','live-cargo',from[reward.source]+' · '+CARDS[reward.id].name));
			const details=el('details'), body=el('div');
			details.append(el('summary','','Все находки · '+Object.keys(s.build).length),body);
			list(body,false);
			box.append(details);
		},
	};
}
