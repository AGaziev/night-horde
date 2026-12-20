import { patterns, patternPower } from './living-patterns.js';
import { geometry, strikeScale } from './living-geometry.js';
import { LIVING_STATS, livingDashCooldown } from './living-stats.js';
import { schools, schoolOf, points, tier, burnHit, burnSplash, fracture, freeze,
	lightning, staticCharge, venom, instantTicks } from './living-schools.js';

export const fmt = n => String(+n.toFixed(2)).replace('.',',');
export function perkText(key, rank) {
	switch (key) {
		case 'fire': return 'По горящим +'+burnHit[rank]+'% удара'+(burnSplash[rank]?' · соседям '+burnSplash[rank]+'%':'');
		case 'cold': return 'Каждый 2-й удар +'+fracture[rank]+'%'+(freeze[rank]?' · заморозка '+fmt(freeze[rank])+' с':'');
		case 'shock': return 'Урон разряда +'+lightning[rank]+'%'+(rank>=2?' · радиус 165 → 245':'');
		case 'poison': return 'Яд +'+venom[rank]+'%'+(instantTicks[rank]?' · ещё '+instantTicks[rank]+' тика сразу':'');
	}
}

export function schoolHint(id,b,n) {
	const key = schoolOf[id];
	if (!key) return null;
	const before = points(b,key), after = before + n - (b[id] || 0);
	const rank = tier(after), unlock = rank > tier(before);
	const next = !unlock && rank < 3;
	const label = schools[key].name+' '+before+' → '+after;
	const bonus = next ? 'За '+(2*rank+2)+' · '+perkText(key,rank+1) : perkText(key,rank);
	return {key,label,bonus,unlock};
}

const span = (a,b) => fmt(a)+' → '+fmt(b);
function lines(g,b) {
	const arcs=b.crescent || 1;
	const unit=g.burst>1?'На нож · ':g.kind==='spark'?'На искру · ':'';
	return unit+arcs*g.count+' вперёд'+(g.returns?' · '+arcs*g.returns+' назад':'');
}

export function volleyText(hero,b) {
	let strikes=0;
	for (const id in patterns) if (b[id]) strikes+=patterns[id].strokes.length;
	return [lines(geometry(hero,b),b), strikes && '+'+strikes+' за залп', b.echo && 'эхо ×'+b.echo,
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
	const toxin = 1 + venom[tier(points(after,'poison'))] / 100;
	const pierces=hero!=='witch' && hero!=='ranger';
	const stats={
		power:(hero==='witch'?'За искру ':'Базовый урон ')+value(g.damage*g.shotScale,next.damage*next.shotScale),
		rate:value(g.rate,next.rate)+' атак/с',
		width:'Ширина '+value(g.width,next.width),
		range:'Дальность '+value(g.range,next.range),
		crit:'Шанс крита '+stat(5,10)+'%',
		ferocity:'Крит ×'+stat(2,.3)+' · шанс '+chance+'%',
		close:'Вблизи +'+20*n+'%',
		aim:'По сильнейшему +'+15*n+'%',
		finish:'При 50% здоровья цели +'+15*n+'%',
		vitality:'Здоровье '+stat(LIVING_STATS[hero].hp,15),
		armor:'Снижение на '+value(100-100/(1+.12*before),100-100/(1+.12*n))+'%',
		regen:stat(0,.5)+' здоровья в секунду',
		speed:'Скорость +'+7*n+'%',
		recovery:'Рывок раз в '+value(livingDashCooldown(before),livingDashCooldown(n))+' с',
		magnet:'Радиус сбора '+stat(36,9),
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
		poison:fmt(4*n*toxin)+'% удара каждые '+step,
		bleed:(8*n+(b.repeat?4:0))+'% каждые '+step+' в течение '+seconds(3+.5*(b.repeat||0)),
		static:'Заряд '+staticCharge(n)+'% · цель и до '+(1+n)+' соседей',
		rain:'Лужа на '+seconds((hero==='alchemist'?2.4:1.5)+.5*n)+' · радиус '+fmt((hero==='alchemist'?55:42)*area+10*n),
		fork:lines(next,after), back:lines(next,after),
		barb:seconds(next.hold)+' · '+16*n+'% удара каждые '+interval,
		vise:'По выбранной цели +'+22*n+'%',
		crescent:'Дуг на каждый удар · '+n,
		echo:'Повторов · '+n+' с шагом '+seconds(next.delay),
		jump:'Прыжков за удар · '+n,
		thread:seconds(Math.max(next.hold,.55+.4*n))+' · '+12*n+'% каждые '+interval,
		orbit:'Оборотов · '+n+' по '+seconds(.68/next.clock),
		homing:['arc','thunder','hammer','flask'].includes(g.kind)?'Смещение до '+24*n+' за шаг':'Доворот до '+fmt((.4*n+(hero==='witch' ? .7 : 0))*180/Math.PI)+'°',
		ricochet:'Отскоков за удар · '+n,
		mirror:'Перехватов · '+n+' с ответом на '+50*n+'%',
		furnace:'Огонь · '+6*n+'% удара каждые '+step,
		permafrost:'Замедление на '+seconds(.6+.25*n),
		winding:'Заряд · '+12*n+'% удара'+(b.static?' · со Статикой сразу два':''),
		vitriol:fmt(2.7*n*(1+.25*(b.poison||0))*toxin)+'% удара каждые '+step,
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
	if (patterns[id]) {
		const pattern=patterns[id], power=patternPower(id,n);
		const delay=pattern.strokes[1]?.delay;
		stats[id]=(pattern.strokes.length>1?'По ':'')+power+'% базового залпа'+(delay?' · шаг '+seconds(delay/next.clock):'');
	}
	let action=c.desc;
	if(id==='back' && hero==='smith') action='От места удара молот летит к вам. Бирюзовая волна бьёт всех вокруг вас.';
	if((id==='rift' || id==='trail') && hero==='smith') action='На пути молота земля трескается. Раскалённые трещины ранят врагов.';
	if(id==='crescent' && ['hammer','thunder','flask'].includes(g.kind)) action='Каждая дуга расширяет удар вбок. Центр остаётся на цели.';
	if(id==='barb' && b.back) action='Бьёт по месту перед возвратом. Рывок сразу отзывает оружие.';
	if(id==='fork' && b.vise) action='Тиски направят два новых удара в ближайшую цель в секторе.';
	if(id==='echo' && b.counter) action='Эхо бьёт с другого конца пути за 50% урона.';
	if(id==='pierce') action=pierces?'Ваше оружие уже бьёт насквозь. Прокол усиливает эти удары.':'После попадания атака летит дальше и может поразить ещё одного врага.';
	if(id==='vise' && next.count===1) action='Бьёт по ближайшей цели в секторе и добавляет удар в 45% силы, пока нет веера.';
	if(id==='rain' && (b.heat || b.furnace)) action='Лужа замедляет на 30%. Огонь в ней обжигает паром всех рядом.';
	if(id==='rain' && (b.permafrost || b.frost)) action='Лужа замедляет на 30%. Холод в ней останавливает обычных врагов на 0,35 с.';
	if(id==='vitriol' && b.poison) action='Новая порция яда на 4 с. Ваш Яд уже усиливает её на '+25*b.poison+'%.';
	if(id==='winding' && b.static) action='Со Статикой каждый удар даёт два заряда. Три за 3 с бьют молнией.';
	if(id==='leech' && b.bloodshield) action='Лечит после 6 попаданий. Излишек питает взрывы Кровавого щита.';
	if(id==='galvanism' && b.poison) action='Крит яда или удара даёт заряд. Три заряда за 3 с бьют молнией по группе.';
	// Price the actual next offer, including both copies from the forge.
	let cost = '';
	if (c.group==='form' || id==='counter') {
		const unit=hero==='witch'?'искры':hero==='ranger'?'ножа':'удара';
		const base=before===n?{...b,[id]:0}:b;
		const loss=100*(1-strikeScale(after)/strikeScale(base));
		cost='Урон '+unit+' '+value(g.damage*g.shotScale,next.damage*next.shotScale)+' (−'+fmt(loss)+'%)';
	}
	return {action,value:stats[id],cost};
}

// Explain concrete interactions in the player's inventory, in attack order.
export function interactions(hero,b) {
	const g=geometry(hero,b), notes=[];
	const arcs=b.crescent || 1;
	if (b.fork && b.back) {
		notes.push('Развилка и Веретено. '+(hero==='witch'?'На искру':hero==='ranger'?'На нож':'За залп')+' '+g.count*arcs+' вперёд и '+g.returns*arcs+' обратно к вам.');
	}
	if (b.scissors && b.cross) notes.push('Ножницы пересекаются перед вами на 40% дальности оружия. Перекрёсток бьёт в этой точке.');
	if (b.phalanx && b.thread) notes.push('Нить соединяет концы двух боковых ударов Фаланги и режет врагов поперёк строя.');
	if (b.vise && b.fork) notes.push('Тиски сводят веер в ближайшего врага в секторе. Второй удар по боссу сохраняет '+fmt(100*(2+b.vise)/(3+b.vise))+'% силы вместо 66,67%.');
	if (b.barb && b.back) notes.push('Зазубрина удерживает удар на месте '+fmt(g.hold)+' с. Рывок возвращает его раньше.');
	if (b.counter && b.echo) notes.push('Встречный огонь переносит Эхо в конец пути. Оттуда следуют удары по 32% силы ('+b.counter+'), затем по 50% ('+b.echo+').');
	if (b.poison && b.vitriol) notes.push('Купорос накладывает вторую порцию яда. Ваш Яд усиливает её на '+25*b.poison+'%.');
	if (b.galvanism && (b.poison || b.vitriol || b.heat || b.bleed || b.furnace)) notes.push('Гальванизм собирает заряды даже с критов яда, огня и ран. Три заряда за 3 с вызывают молнию. Слабый крит даёт слабый заряд.');
	if (b.winding && b.static) notes.push('Обмотка и Статика вместе дают два заряда за попадание. Для первого разряда хватит двух ударов.');
	if ((b.rain || hero==='alchemist') && (b.frost || b.permafrost)) notes.push('Холод в луже останавливает врагов на 0,35 с. Боссы получают дополнительный урон.');
	if ((b.rain || hero==='alchemist') && (b.heat || b.furnace)) notes.push('Огонь в луже обжигает паром всех рядом с целью.');
	if (b.detonator && (b.poison || b.bleed || b.heat || b.vitriol || b.furnace)) notes.push('Детонатор переносит '+fmt(100*b.detonator/(4+b.detonator))+'% оставшегося урона состояний в ближайший взрыв. Эта часть расходуется сразу.');
	if (b.leech && b.bloodshield) notes.push('Когда здоровье полное, Пиявка заряжает Кровавый щит. Удар тратит половину щита на взрыв.');
	return notes;
}
