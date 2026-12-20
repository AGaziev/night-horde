import { geometry } from './living-geometry.js';
import { DASH, HEROES } from './content.js';

export const fmt = n => String(+n.toFixed(2)).replace('.',',');
const span = (a,b) => fmt(a)+' → '+fmt(b);
const lines = g => g.count+' вперёд'+(g.returns?' · '+g.returns+' назад':'');

export function volleyText(hero,b) {
	return [lines(geometry(hero,b)), b.crescent && 'дуги ×'+b.crescent, b.echo && 'эхо ×'+b.echo,
		b.counter && 'встречные ×'+b.counter].filter(Boolean).join(' · ');
}

// n is the resulting stack, including both copies from the forge. Book
// entries use the current stack, so they never promise a future upgrade.
export function cardText(c,hero,b,n) {
	const id=c.id, before=b[id] || 0, after={...b,[id]:n};
	const g=geometry(hero,b), next=geometry(hero,after);
	const value=(a,z)=>before===n ? fmt(z) : span(a,z);
	const stat=(base,step)=>value(base+step*before,base+step*n);
	const seconds=t=>fmt(t)+' с';
	const chance=5+10*(b.crit||0);
	const step=seconds(.5/next.clock);
	const trail=n+(b[id==='rift'?'trail':'rift']||0);
	const interval=seconds(.32);
	const area=next.width/next.baseWidth;
	const pierces=hero!=='witch' && hero!=='ranger';
	const stats={
		power:'Базовый урон '+value(g.damage,next.damage),
		rate:value(g.rate,next.rate)+' атак/с',
		width:'Ширина '+value(g.width,next.width),
		range:'Дальность '+value(g.range,next.range),
		crit:'Шанс крита '+stat(5,10)+'%',
		ferocity:'Крит ×'+stat(2,.3)+' · шанс '+chance+'%',
		close:'Вблизи +'+20*n+'%',
		aim:'По сильнейшему +'+15*n+'%',
		finish:'При 50% здоровья цели +'+15*n+'%',
		vitality:'Здоровье '+stat(HEROES[hero].hp,15),
		armor:'Снижение на '+value(100-100/(1+.12*before),100-100/(1+.12*n))+'%',
		regen:stat(0,.5)+' здоровья в секунду',
		speed:'Скорость +'+7*n+'%',
		recovery:'Рывок раз в '+value(DASH.cooldown/(1+.12*before),DASH.cooldown/(1+.12*n))+' с',
		magnet:'Радиус сбора +'+25*n+'%',
		luck:'Вес редких +'+fmt(50*n/(n+5))+'% · эпических +'+fmt(150*n/(n+5))+'%',
		frost:fmt((45+15*(b.permafrost||0))*n)+'% удара · радиус '+fmt(70*area),
		heat:10*n+'% удара каждые '+step,
		tar:55*n+'% удара · радиус '+fmt(60*area),
		vein:20*n+'% удара · одиночная цель тоже получает урон',
		pierce:pierces?'Сквозной удар +'+13*n+'%':'Дополнительных целей по пути · '+n,
		shards:'Осколков · '+(n+1)+' по 25% удара',
		pull:18*n+'% удара · радиус '+fmt((90+15*n)*area),
		rift:'Радиус '+fmt(area*(8+n*3))+' · '+fmt(8.5*trail)+'% каждые '+interval,
		leech:'+'+fmt(1.5*n)+' здоровья · пауза 2 с',
		weight:'Урон от +'+8*n+'% до +'+23*n+'%',
		rush:'Ширина до +'+40*n+'%',
		ambush:'Второй залп · '+35*n+'% урона',
		reap:42*n+'% удара · радиус '+fmt((62+20*n)*area),
		pulse:60*n+'% удара · радиус '+fmt(76*area),
		ripple:'Волн · '+n+' по 30% удара',
		risk:'До +'+45*n+'% · рывок сквозь врага при полном здоровье +'+60*n+'%',
		poison:4*n+'% удара каждые '+step,
		bleed:8*n+'% каждые '+step+' в течение '+seconds(3+.5*(b.repeat||0)),
		static:'Цель и до '+(1+n)+' соседей',
		rain:'Лужа на '+seconds((hero==='alchemist'?2.4:1.5)+.5*n)+' · радиус '+fmt((hero==='alchemist'?55:42)*area+10*n),
		fork:lines(next), back:lines(next),
		barb:seconds(next.hold)+' · '+16*n+'% удара каждые '+interval,
		vise:'По выбранной цели +'+22*n+'%',
		crescent:'Дуг на каждый удар · '+n,
		echo:'Повторов · '+n+' с шагом '+seconds(next.delay),
		jump:'Прыжков за удар · '+n,
		thread:seconds(Math.max(next.hold,.55+.4*n))+' · '+12*n+'% каждые '+interval,
		orbit:'Оборотов · '+n+' по '+seconds(.68/next.clock),
		homing:['arc','wave','hammer','flask'].includes(g.kind)?'Смещение до '+24*n+' за шаг':'Доворот до '+fmt((.4*n+(hero==='witch' ? .25 : 0))*180/Math.PI)+'°',
		ricochet:'Отскоков за удар · '+n,
		mirror:'Перехватов · '+n+' с ответом на '+50*n+'%',
		furnace:'Огонь · '+6*n+'% удара каждые '+step,
		permafrost:'Замедление на '+seconds(.6+.25*n),
		winding:'Заряд · '+12*n+'% удара'+(b.static?' · со Статикой сразу два':''),
		vitriol:fmt(2.7*n*(1+.25*(b.poison||0)))+'% удара каждые '+step,
		detonator:18*n+'% удара и '+fmt(100*n/(4+n))+'% остатка',
		contagion:'Новых целей до '+n+' · радиус 200',
		conductor:'Урон разрядов +'+20*n+'%',
		galvanism:'Шанс крита у эффектов '+value(chance+8*before,chance+8*n)+'%',
		repeat:'Срабатываний на эффект · '+n,
		fuse:'За попадание +'+9*n+'% удара',
		trail:seconds(.48+.3*trail)+' · '+fmt(8.5*trail)+'% каждые '+interval,
		cross:16*n+'% удара · радиус '+fmt(area*(22+8*n)),
		counter:'Встречных ударов · '+n+' по 32%',
		glass:'От взрыва или разряда · '+(n+(b.shards||0))+' по 25%',
		bloodshield:'Лечение +'+fmt(1.5*n)+' · щит до '+(8+4*n),
		time:'Атаки +'+8*n+'% · эффекты ×'+fmt(next.clock),
	};
	let action=c.desc;
	if(id==='back' && hero==='witch') action='Атака возвращается к двойнику или к вам и снова ранит врагов.';
	if(id==='barb' && b.back) action='Бьёт по месту перед возвратом. Рывок сразу отзывает оружие.';
	if(id==='fork' && b.vise) action='Тиски направят два новых удара в ближайшую цель.';
	if(id==='echo' && b.counter) action='Эхо бьёт с другого конца пути за 50% урона.';
	if(id==='pierce') action=pierces?'Ваше оружие уже бьёт насквозь. Прокол усиливает эти удары.':'После попадания атака летит дальше и может поразить ещё одного врага.';
	if(id==='vise' && next.count===1) action='Бьёт по ближайшей цели и добавляет удар в 45% силы, пока нет веера.';
	if(id==='galvanism' && b.poison) action='Крит яда или удара даёт заряд. Три заряда за 3 с бьют молнией по группе.';
	return {action,value:stats[id]};
}
