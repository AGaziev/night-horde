import { ROUTES } from '/shared/living-routes.js';
import { visibleAttacks } from './living-visuals.js';
import { icon } from './living-icons.js';
import { CARDS, RARITIES, LIVING, arsenal } from '/shared/living.js';
import { HEROES } from '/shared/content.js';
import { drawAttack, attackIcon, drawAim } from './living-art.js';
import { geometry } from '/shared/living-geometry.js';
import { schools, schoolOf, points, tier } from '/shared/living-schools.js';
import { cardText, volleyText, fmt, interactions, schoolHint, perkText } from '/shared/living-text.js';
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
function schoolBook(b,all) {
	const grid = el('div','live-schools');
	for (const [key,s] of Object.entries(schools)) {
		const n = points(b,key);
		if (!all && !n) continue;
		const section = el('section','live-school');
		section.style.setProperty('--school',s.color);
		const heading = el('b','',s.name+' · '+n);
		heading.prepend(icon(s.ids[0]));
		section.append(heading,el('small','',s.ids.map(id=>CARDS[id].name).join(' · ')));
		for (const rank of [1,2,3]) {
			const row = el('div',rank===tier(n)?'active':'');
			row.append(el('strong','',rank*2),el('span','',perkText(key,rank)));
			section.append(row);
		}
		grid.append(section);
	}
	return grid;
}
function preview(hero,build) {
	const canvas=el('canvas','live-preview');
	canvas.width=208;canvas.height=54;
	const ctx=canvas.getContext('2d');
	const {origin,targets,events,duration}=previewAttack(hero,build);
	ctx.imageSmoothingEnabled=false;
	let start, animation;
	function frame(now) {
		if (!canvas.isConnected) { observer.disconnect(); return; }
		start ??= now;
		const t=((now-start)/1000)%duration;
		ctx.clearRect(0,0,208,54);
		const dummy=sprites.visual('skel'), unit=sprites.get(hero);
		if (unit) {
			blit(ctx,unit,0,origin.x,origin.y+21,.54,false);
		}
		if (dummy) for (const target of targets) {
			const shift=target===targets[0] && build.homing && !build.vise ? Math.min(12,t*30) : 0;
			blit(ctx,dummy,0,target.x,target.y+shift+13,.48,true);
		}
		for (const {ev,at,life,copies} of events) {
			const p=(t-at)/life;
			if (p<0 || p>=1) continue;
			ctx.save();
			drawAttack(ctx,hero,ev,p,true);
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
	const weapon=()=>arsenal[hero][0];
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
			el('p','',arsenal[hero][1]),
			el('p','','Формы и Встречный огонь снижают урон всех ударов, включая дополнительные. В книге процент показывает потерю от всех копий одной карты, при выборе — от новой находки.'),
			el('p','','Первое попадание по каждому врагу наносит полный урон. Повторные удары одного залпа по той же цели слабеют, особенно по боссам.'),
			el('p','','Урон эффектов указан в долях вызвавшего их удара. Следы одного залпа на одном месте бьют раз в 0,32 с.'));
		const grid=schoolBook(b,all);
		if (grid.childElementCount) {
			rules.append(el('p','','Каждая копия даёт очко своей стихии. На 2, 4 и 6 очках действует новый бонус вместо предыдущего. Можно развивать несколько стихий.'),grid,
				el('p','','Собранные стихии не влияют на шанс появления карт.'),
				el('p','','Против Владыки с четвёртого попадания одного залпа Яд и Купорос наносят 40% своего обычного урона. Новый залп начинает отсчёт заново.'),
				el('p','','Огонь вспыхивает при повторном попадании. Заморозка удерживает на месте только рядовых врагов. Ширина увеличивает радиус молнии. Яд сразу наносит дополнительный урон за 2 или 4 тика и продолжает действовать ещё 4 с.'));
		}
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
				const school=schools[schoolOf[c.id]];
				title.append(el('small','',RARITIES[c.rar]+(school?' · '+school.name:'')));
				const {action,value,cost}=cardText(c,hero,b,b[c.id]||1);
				const text=el('span','',action);
				text.append(el('small','live-value',value));
				if(cost) text.append(el('small','live-cost',cost));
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
		button.replaceChildren(attackIcon(hero),el('b','',weapon()+' · '+(hero==='witch'?'2 × ':'')+fmt(g.damage*g.shotScale)+' урона'));
		button.title=volleyText(hero,b)+' · '+fmt(g.rate)+' атак/с. Открыть книгу находок';
		button.append(el('span','live-total','Книга · '+Object.values(b).reduce((a,v)=>a+v,0)));
		$('live-odds').textContent='Следующий босс · '+(game.living?.odds ?? 15)+'% на легендарную';
	}
	function tooltip(c) {
		const b=build();
		const {action,value,cost}=cardText(c,hero,b,(b[c.id]||0)+1);
		const hint=schoolHint(c.id,b,(b[c.id]||0)+1);
		return action+' '+value+(cost?' · '+cost:'')+(hint?' · '+hint.label+' · '+hint.bonus:'');
	}
	function update(snap) {
		const m=game.living;
		if (!m || !snap) return;
		$('live-controls').hidden=snap.tm>20;
		const left=Math.max(0,Math.ceil(m.expires-snap.tm));
		const route=snap.route, def=ROUTES[route?.id];
		const seconds=route && Math.max(0,Math.ceil(route.end-snap.tm));
		const key=[route?.id,route?.done,seconds,m.cargo,m.cargo && left,m.trophies,m.mark,snap.op?.cleared,
			(m.cargo || m.trophies) && Object.values(m.build).join(',')].join('/');
		if(key===lastKey) return;
		lastKey=key;
		const focus=rewards.contains(document.activeElement) ? document.activeElement.dataset.mark : null;
		rewards.replaceChildren();
		if (def) {
			const box=el('div','live-route');
			box.style.setProperty('--route',def.color);
			const heading=el('b','',def.name+(def.count>1?' · '+route.done+'/'+def.count:''));
			heading.append(el('span','',seconds+' с'));
			box.append(heading,el('span','',def.action),el('small','','Каждому — '+def.reward));
			rewards.append(box);
		}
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
	let artwork=[];
	game.drawLiving=(ctx,tm,front=false)=>{
		if (!front) artwork=visibleAttacks(game.livingFx,tm,game.me,game);
		for (const item of artwork) {
			if(item.front!==front) continue;
			const {ev,p,dx,dy,alpha}=item;
			ctx.save();
			ctx.globalAlpha*=alpha;
			ctx.translate(dx,dy);
			drawAttack(ctx,game.meta(ev[1]).hero,ev,p);
			ctx.restore();
		}
		if (front) drawAim(ctx,game);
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
			text.append(el('b','',weapon()),el('span','',arsenal[hero][1]),
				el('small','','WASD — бег · Зажмите стрелки для атаки'));
			training.replaceChildren(preview(hero,{}),text);
		},
		begin(msg) {
			setMode(msg.ruleset===LIVING);
			if(!active) return;
			hero=msg.hero ?? game.meta(state.me).hero;
			game.living=null;
			lastKey=null;
			$('live-controls').hidden=false;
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
		source:s=>ROUTES[s]?.name ?? ({boss:'Сундук босса',gold:'Сундук босса',elite:'Сундук элиты',opener:'Сундук элиты',altar:'Алтарь',curse:'Проклятый сундук'})[s] ?? 'Выберите находку',
		card(c,i) {
			const card=el('button','card live-card live-tier-'+(c.rar ?? 0));
			card.type='button';
			card.dataset.id=c.id;
			const copy=!c.target && c.level>1?' ×'+c.level:'';
			const rarity=RARITIES[c.rar] ?? (c.target ? 'Кузница' : 'Помощь');
			card.append(el('span','card-key',i+1),el('span','live-rarity',rarity),
				el('b','live-name',c.name+copy));
			card.querySelector('b').prepend(icon(c.target ?? c.id));
			const item=CARDS[c.target ?? c.id];
			if (item?.group==='form' || item?.id==='counter' || item?.rar===3)
				card.append(preview(hero,{...build(),[item.id]:c.level}));
			if (item) {
				const {action,value,cost}=cardText(item,hero,build(),c.level);
				const text=c.target ? c.desc+'. '+action : action;
				card.append(el('span','live-desc',text),el('span','live-value',value));
				if(cost) card.append(el('span','live-cost',cost));
				card.title=text+' '+value+(cost?' · '+cost:'');
				const hint=schoolHint(item.id,build(),c.level);
				if(hint) {
					const tag=el('span','live-bonus'+(hint.unlock?' unlocked':''));
					tag.style.setProperty('--school',schools[hint.key].color);
					tag.append(el('b','',hint.label),el('span','',hint.bonus));
					card.append(tag);
					card.title+=' · '+hint.label+' · '+hint.bonus;
				}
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
