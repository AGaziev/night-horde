// node pm/issue-34/compare.mjs FIELD MIRE [REPLAY] > pairs.jsonl
// node pm/issue-34/compare.mjs pairs.jsonl > tables.md
// node pm/issue-34/compare.mjs FIELD --audit REPLAY
// node pm/issue-34/compare.mjs pairs.jsonl --recheck FIELD1 MIRE1
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { HEROES, DUOS, EVOS, FORGE_RECIPES, TICK_HZ } from '../../app/public/shared/content.js';

const [field,mire,control] = process.argv.slice(2);
const audit = mire === '--audit';
const heroes = 'knight witch ranger herald smith stormcaller alchemist spearmaiden'.split(' ');
const cells = ['night','lunch'].flatMap(m => ['1-human','2-human','3-human','4-human','1-smart'].map(c => c+'-'+m));
const read = f => fs.readFileSync(f,'utf8').trim();
const json = f => JSON.parse(read(f));
const sum = a => a.reduce((x,y) => x+y,0);
const mean = a => sum(a)/a.length;
const fmt = n => Number.isFinite(n) ? n.toFixed(1) : '—';

// Same replay rules as pm/balance-summary.mjs (#507), validated against every final inventory.
function slots(p,until) {
	const w = new Set([HEROES[p.hero].weapon]);
	for (const [t,,op,id,kind] of p.picks) {
		if (t>until) break;
		if (op!=='pick') continue;
		if (kind==='weapon') w.add(id);
		if (kind==='duo') {
			for (const part of DUOS[id].parts) w.delete(part);
			w.add(id);
		}
		if (kind==='evo' && w.delete(EVOS[id].from)) w.add(id);
		if (kind==='imprint') {
			const recipe=Object.values(FORGE_RECIPES).map(Object.keys).find(ids=>ids.includes(id));
			w.delete(recipe.find(x=>x!==id));
		}
	}
	return [...w].sort();
}
function load(dir,map,cell,i,seed,team) {
	const path = dir+'/'+cell+'/'+i+'.json';
	const {exit,seed:s,k0,result}=json(path);
	const [n,bot,mode]=cell.split('-');
	assert.deepEqual([exit,s,k0],[0,seed,i],path);
	assert.equal(result.logs.length,1);
	assert.equal(result.completion.length,1);
	const l=result.logs[0], c=result.completion[0];
	assert.deepEqual([l.map,l.mode,result.N,result.pick,l.team.map(p=>p.hero)],[map,mode,+n,bot,team],path);
	assert.deepEqual([c.k,c.terminal,c.state,c.finishCalls,c.logId,c.win,c.runLength],[i,true,'over',1,l.id,l.win,mode==='night'?900:600],path);
	assert(l.runLength===c.runLength && c.time<=l.runLength+1/TICK_HZ+1e-6 && Math.abs(c.time-l.time)<0.051,path);
	for (const p of l.team) assert.deepEqual(slots(p,Infinity),p.build.weapons.map(x=>x.replace(/\d+$/,'')).sort(),path);
	return {
		win:+l.win, grade:l.grade, time:l.time, ticks:c.iterations,
		downs:l.team.flatMap(p=>p.deaths.map(d=>[d.t,d.from])),
		mid:l.time>=l.runLength/2 ? l.team.map(p=>slots(p,l.runLength/2).length) : [],
		boss:l.bosses.map(b=>[b.type,b.dmg,b.killedAt!=null]),
		final:l.finale?.at??null, events:l.events.map(e=>[e.id,e.at,e.end,e.res]),
	};
}
function pair() {
	for (const dir of [field,audit ? null : mire,control].filter(Boolean)) {
		const m=json(dir+'/manifest.json');
		assert.deepEqual([m.cells,m.runs,m.seed0,m.node],[cells,dir===control?1:60,150000,process.version]);
	}
	const previous = read(new URL('../issue-15/attempts.csv',import.meta.url)).split('\n').slice(1);
	assert.equal(previous.length,600);
	for (const [index,cell] of cells.entries()) for (let i=0;i<60;i++) {
		const seed=150000+index*1000+i, n=Number(cell[0]);
		const team=Array.from({length:n},(_,j)=>heroes[(i*n+j)%heroes.length]);
		const a=load(field,'field',cell,i,seed,team);
		const expected=[cell,i,seed,i,team.join('+'),true,a.win,a.time,a.grade,a.downs.length];
		assert.equal(previous[index*60+i].split(',').slice(1).join(),expected.join());
		if (control && !i) assert.deepEqual(load(control,'field',cell,i,seed,team),a);
		if (audit) continue;
		const b=load(mire,'mire',cell,i,seed,team);
		console.log(JSON.stringify({cell,seed,k0:i,team,field:a,mire:b}));
	}
}
function wilson(k,n) {
	const p=k/n, z=1.96, q=z*z/n;
	const h=z*Math.sqrt((p*(1-p)+q/4)/n);
	return [p+q/2-h,p+q/2+h].map(x=>fmt(100*x/(1+q))).join('…');
}
function row(...a) { console.log('| '+a.join(' | ')+' |'); }
function header(...a) { row(...a); row(...a.map(()=>'---')); }
function counts(values,limit) {
	const groups=Object.entries(Object.groupBy(values,x=>x));
	return groups.sort((a,b)=>b[1].length-a[1].length).slice(0,limit).map(([k,a])=>k+' × '+a.length).join(', ');
}
function report() {
	const data=read(field).split('\n').map(s=>JSON.parse(s));
	assert.equal(data.length,600);
	console.log('# Парные исходы\n\nВ каждой строке 60 пар. Победы и 95% ДИ Уилсона, разница в п. п. с парным 95% ДИ. Последние два столбца показывают пары с разным исходом.\n');
	header('Ячейка','Поле','Топь','Δ Топь − Поле','Только поле','Только Топь');
	for (const cell of cells) {
		const pairs=data.filter(x=>x.cell===cell), n=pairs.length;
		assert.equal(n,60);
		const wins=k=>{
			const w=sum(pairs.map(p=>p[k].win));
			return w+'/60 · '+fmt(100*w/n)+'% ['+wilson(w,n)+']';
		};
		const d=pairs.map(p=>p.mire.win-p.field.win), m=mean(d);
		const h=1.96*Math.sqrt(sum(d.map(x=>(x-m)**2))/(n*(n-1)));
		row(cell,wins('field'),wins('mire'),fmt(100*m)+' ['+fmt(100*(m-h))+'…'+fmt(100*(m+h))+']',
			d.filter(x=>x<0).length,d.filter(x=>x>0).length);
	}
	console.log('\n## Ход забегов\n\nПадения включают повторные. Минуты и причины показаны по трём самым частым значениям. Слоты считаются на игрока среди доживших команд. Урон по всем боссам в среднем за попытку, Владыка включён. Финал учитывает появление Владыки, его гибель и рассвет с живым Владыкой.\n');
	header('Ячейка','Карта','Падения','Минуты','Причины','Слоты (игроков)','Урон','Финал / убит / рассвет');
	for (const cell of cells) for (const map of ['field','mire']) {
		const a=data.filter(x=>x.cell===cell).map(x=>x[map]);
		const downs=a.flatMap(x=>x.downs), mid=a.flatMap(x=>x.mid);
		row(cell,map,downs.length,counts(downs.map(([t])=>Math.floor(t/60)+1),3),counts(downs.map(([,cause])=>cause),3),
			fmt(mean(mid))+' ('+mid.length+')',Math.round(mean(a.map(x=>sum(x.boss.map(b=>b[1]))))),
			[a.filter(x=>x.final!=null).length,...[2,1].map(g=>a.filter(x=>x.grade===g).length)].join(' / '));
	}
}
function recheck() {
	const rows=read(field).split('\n').map(s=>JSON.parse(s)).filter(p=>p.k0===0);
	assert.deepEqual(rows.map(p=>p.cell),cells);
	for (const p of rows) {
		for (const [map,dir] of [['field',control],['mire',process.argv[5]]]) {
			assert.deepEqual(load(dir,map,p.cell,0,p.seed,p.team),p[map],map+' '+p.cell);
		}
	}
	console.log('20/20 controls match');
}
if (mire==='--recheck') recheck();
else if (mire) pair();
else report();
