import { moves, icon } from './living-icons.js';
import { CARDS, RARITIES, LIVING } from '/shared/living.js';
import { HEROES, WEAPONS } from '/shared/content.js';
import { ICON_ATLAS_FILE, iconCell } from '/shared/icon-atlas.js';
import { geometry } from '/shared/living-geometry.js';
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
const nfmt = n => String(+n.toFixed(2)).replace('.',',');
const compare = (a,b,unit='') => nfmt(a)+' → '+nfmt(b)+unit;
function detail(c,hero,b) {
	const n=b[c.id] || 0;
	const g=geometry(hero,b), next=geometry(hero,{...b,[c.id]:n+1});
	const delta = (base,per,suffix='') => compare(base+per*n,base+per*(n+1),suffix);
	const stat = {
		power:'Урон '+compare(g.damage,next.damage), rate:compare(g.rate,next.rate)+' атак/с',
		width:'Ширина '+compare(g.width,next.width), range:'Дальность '+compare(g.range,next.range),
		crit:'Шанс крита '+delta(5,10,'%'),ferocity:'Крит ×'+delta(2,.3),
		close:'Вблизи +'+delta(0,20,'%'),aim:'По сильнейшему +'+delta(0,15,'%'),
		finish:'Добивание до +'+delta(0,30,'%'),vitality:'Здоровье '+delta(HEROES[hero].hp,15),
		armor:'Делитель урона '+delta(1,.12),regen:'Лечение '+delta(0,.5,' ед/с'),
		speed:'Скорость +'+delta(0,7,'%'),recovery:'Заряд рывка +'+delta(0,12,'%'),
		magnet:'Притяжение +'+delta(0,25,'%'),luck:'Вес эпических '+compare(1+1.5*n/(n+5),1+1.5*(n+1)/(n+6)),
		fork:next.count+' вперёд'+(next.returns ? ' · '+next.returns+' назад' : ''),
		back:next.count+' вперёд · '+next.returns+' назад',barb:'Закрепление на '+nfmt(next.hold)+' с',
	};
	if (c.group==='stat') return stat[c.id];
	// Keep the panel below the player on 720p. Full rules stay in the book and tooltip.
	if (c.group==='form') {
		if (c.id==='fork') return stat.fork+' · Возврат делится ещё раз';
		if (c.id==='back') return stat.back+' · Двигайтесь, чтобы вести удар за собой';
		if (c.id==='barb') return stat.barb+' · Рывок отзывает закреплённый удар';
		if (n) return c.repeat;
		const brief = {
			orbit:'Перед выпуском оружие делает оборот, задевая врагов вокруг героя',
			ricochet:'Удар отскакивает от врага, края арены или предела дальности. Угол зависит от позиции героя',
			mirror:'Гасит снаряд и бьёт по стрелку. Без снаряда бьёт первую цель с другой стороны',
			thread:'Режущая нить соединяет концы удара. Один конец тянется за героем',
		};
		return brief[c.id] ?? c.desc;
	}
	const special = c.id==='galvanism' && b.poison ? 'Критический тик яда даёт заряд' :
		c.id==='furnace' && b.rain ? 'Огонь в луже поднимает обжигающий пар' :
		c.id==='winding' && b.static ? 'Сразу два заряда за контакт' :
		c.id==='bloodshield' && b.leech ? 'Излишек лечения Пиявки питает взрыв щита' : '';
	return [stat[c.id] ?? special, n ? c.repeat : c.desc].filter(Boolean).join(' · ');
}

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
function drawAttack(ctx, hero, ev, p, color) {
	const [,,kind,x,y,u,v,r]=ev, dx=u-x, dy=v-y, length=Math.hypot(dx,dy);
	const a=x+dx*p, b=y+dy*p;
	const sprite=(name,x,y,scale,rot=0)=>{
		const s=sprites.get(name);
		if (!s) return;
		ctx.save();ctx.translate(x,y);ctx.rotate(rot);
		blit(ctx,s,Math.min(s.frames-1,Math.floor(p*s.frames)),0,0,scale,false);
		ctx.restore();
	};
	if (kind==='collapse') {
		const radius=length*(1-p), angle=Math.atan2(-dy,-dx)-p*2*Math.PI;
		ring(ctx,u,v,radius,3,'#ffcd72');
		if(hero==='smith') tile(ctx,hero,u+radius*Math.cos(angle),v+radius*Math.sin(angle),32);
		else sprite('gem_spark',u,v,1.4);
	} else if (kind==='pool' || kind==='blast' || kind==='cross' || kind==='wave') {
		const radius=kind==='wave' ? length*p : kind==='pool' ? r : r*p;
		ring(ctx,x,y,radius,3,color);
		if(kind==='pool') {
			ctx.globalAlpha *= .12;
			ring(ctx,x,y,radius/2,radius,'#57bbeb');
		} else sprite('gem_spark',x,y,1.4);
	} else if (kind==='thread' || kind==='trail') {
		segment(ctx,x,y,u,v,3,color);
		sprite('gem_spark',u,v,1.4);
	} else if (kind==='orbit' || kind==='hammer') {
		const angle=Math.atan2(dy,dx)+p*2*Math.PI;
		tile(ctx,hero,x+length*Math.cos(angle),y+length*Math.sin(angle),32);
	} else if (kind==='arc') {
		sprite('blade_steel',u,v,Math.max(.32,length/150),Math.atan2(dy,dx));
	} else if (kind==='barb') {
		ring(ctx,u,v,r,1.8,color);
		tile(ctx,hero,u,v,26);
	} else {
		segment(ctx,x,y,a,b,kind==='storm'?3:1.6,kind==='return'?'#ffcd72':color);
		if(kind==='line' && hero==='ranger' || kind==='shard') sprite('knife',a,b,Math.min(1.6,.8+r/24),Math.atan2(dy,dx));
		else if (kind==='spark') sprite('bolt',a,b,1.3,Math.atan2(dy,dx));
		else tile(ctx,hero,a,b,kind==='shard'?16:26);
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
				const text=el('span','',c.desc);
				if(c.extra) text.append(el('small','',c.extra));
				if(c.group==='stat'||c.repeat) text.append(el('small','',c.repeat?'Повтор · '+c.repeat:detail(c,hero,b)));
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
		const recent=Object.keys(b);
		const button=$('live-build');
		button.replaceChildren(icon(HEROES[hero].weapon,true),el('b','',weapon()+' · '+nfmt(g.damage)));
		button.title='Базовый урон до поправок за размер отряда и свойства цели. Открыть книгу находок';
		for (const id of recent.slice(-4)) {
			const sign=icon(id);
			sign.title=CARDS[id].name+' ×'+b[id];
			button.append(sign);
			if(b[id]>1) button.append(el('span','',b[id]));
		}
		button.append(el('span','live-total','Книга · '+Object.values(b).reduce((a,v)=>a+v,0)));
		$('live-odds').textContent='Следующий босс · '+(game.living?.odds ?? 15)+'% на легендарную';
	}
	function update(snap) {
		const m=game.living;
		if (!m || !snap) return;
		const left=Math.max(0,Math.ceil(m.expires-snap.tm));
		const key=[m.cargo,m.cargo && left,m.trophies,m.mark,snap.op?.cleared].join('/');
		if(key===lastKey) return;
		lastKey=key;
		const focus=rewards.contains(document.activeElement) ? document.activeElement.dataset.mark : null;
		rewards.replaceChildren();
		if (m.cargo && left) {
			const text='Караван · '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
			const row=el('div','live-cargo',text+' · '+CARDS[m.cargo].name);
			row.title=CARDS[m.cargo].desc;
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
				btn.title=c.desc;
				btn.prepend(icon(id));
				btn.onclick=()=>net.send({t:'trophy',i});
				rewards.append(btn);
				if(focus===String(i)) btn.focus({preventScroll:true});
			});
		}
	}
	game.drawLiving=(ctx,tm)=>{
		// In the busiest volleys retain the player's own attack and the
		// boundary of allied pools without stacking dozens of opaque fills.
		const load=Math.min(1,48/Math.max(1,game.livingFx.length));
		let kept=0;
		for (const item of game.livingFx) {
			const {ev,start}=item, mine=ev[1]===game.me;
			const p=(tm-start)*1000/(ev[8]*(mine?1:.72));
			if(p>=1) continue;
			game.livingFx[kept++]=item;
			if(p<0) continue;
			const m=game.meta(ev[1]);
			ctx.save();
			const alpha=mine ? .76+.18*load : .06+.42*load;
			ctx.globalAlpha=alpha*Math.min(1,(1-p)*4);
			drawAttack(ctx,m.hero,ev,p,m.color);
			ctx.restore();
		}
		game.livingFx.length=kept;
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
		subtitle:()=>HEROES[hero].name+' · '+weapon()+' · '+Object.keys(build()).length+' разных находок',
		source:s=>({boss:'Сундук босса',gold:'Сундук босса',elite:'Сундук элиты',opener:'Сундук элиты',altar:'Алтарь',curse:'Проклятый сундук'})[s] ?? 'Выберите находку',
		card(c,i) {
			const card=el('button','card live-card live-tier-'+(c.rar ?? 0));
			card.type='button';
			card.dataset.id=c.id;
			const copy=c.level>1?' ×'+c.level:'';
			const rarity=RARITIES[c.rar] ?? (c.target ? 'Кузница' : 'Помощь');
			card.append(el('span','card-key',i+1),el('span','live-rarity',rarity),
				el('b','live-name',c.name+copy));
			card.querySelector('b').prepend(icon(c.target ?? c.id));
			if (c.group==='form') card.append(preview(hero,{...build(),[c.id]:c.level}));
			card.append(el('span','live-desc',detail(c,hero,build())));
			card.title=[c.desc,c.extra,c.repeat].filter(Boolean).join(' · ');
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
			const box=$('live-result'), g=geometry(hero,s.build);
			const summary=[HEROES[hero].name,weapon(),g.returns && g.returns+' на возврате',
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
