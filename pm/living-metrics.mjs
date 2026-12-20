// node pm/living-metrics.mjs <living matrix> [classic matrix]
// Measure observed choices, never reconstruct deleted offer lists.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { CARDS } from '../app/public/shared/living.js';
import { ROUTES } from '../app/public/shared/living-routes.js';
const [dir,classic] = process.argv.slice(2);
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const median = values => {
	const v = values.toSorted((a,b)=>a-b);
	return v.length ? (v[Math.floor(v.length/2)] + v[Math.floor((v.length-1)/2)])/2 : null;
};
function checked(root, cell, file) {
	const { seed, k0, exit, result } = read(join(root,cell,file));
	assert.equal(exit,0);
	assert.equal(result.logs.length,1);
	const [log]=result.logs, [c]=result.completion;
	assert(c.terminal && c.state==='over' && c.finishCalls===1 && c.logId===log.id);
	return {seed,k0,log,dodges:c.dodges};
}
const {cells,runs} = read(join(dir,'manifest.json'));
for (const cell of cells) {
	const files = readdirSync(join(dir,cell)).filter(f=>f.endsWith('.json'));
	assert.equal(files.length,runs,cell);
	const counts = [];
	const logs = files.map(file => {
		const {seed,k0,log,dodges} = checked(dir,cell,file);
		if (dodges) counts.push(dodges);
		assert.equal(log.ruleset,'living');
		for (const h of log.team) assert.equal(h.build.weapons.length,1);
		if (classic) {
			const base = checked(classic,cell,file);
			assert.deepEqual([seed,k0,log.team.map(h=>h.hero)],
				[base.seed,base.k0,base.log.team.map(h=>h.hero)]);
		}
		return log;
	});
	assert(!counts.length || counts.length===runs,'dash telemetry missing in part of the sample');
	const dodges = counts.length ? Object.fromEntries(Object.keys(counts[0]).map(k=>
		[k,counts.reduce((sum,c)=>sum+c[k],0)])) : undefined;
	const tasks = {};
	for (const {id,count} of Object.values(ROUTES)) {
		const outcomes = logs.flatMap(l=>(l.events??[]).filter(e=>e.id===id));
		const won = outcomes.filter(e=>e.res===1);
		assert(won.every(e=>e.done===count));
		tasks[id] = { completed:won.length, expired:outcomes.length-won.length,
			seconds:won.length ? median(won.map(e=>Math.round((e.end-e.at)*10)))/10 : null };
	}
	const heroes = logs.flatMap(l=>l.team);
	const choices = heroes.map(h=>h.picks.filter(x=>x[2]==='pick'));
	const offers = choices.flat().filter(x=>x.length===8 && !x[7].includes('…'));
	const formOffers = offers.filter(x=>x[7].split(',').some(t=>CARDS[t.replace(/\*\d+$/,'').replace(/\d+$/,'')]?.group==='form'));
	const forms = new Set(heroes.map(h=>[h.hero,...Object.keys(h.living).filter(k=>CARDS[k]?.group==='form').sort()].join(',')));
	const gold=heroes.flatMap(h=>h.gold);
	const source = id => {
		const t=gold.filter(r=>r.source===id).map(r=>r.at);
		return {count:t.length,median:median(t)};
	};
	const opportunities=heroes.flatMap(h=>h.goldOffers);
	const events = {};
	for (const l of logs) {
		const route=[...new Set(l.team.flatMap(h=>h.gold.map(r=>r.source)).filter(s=>s!=='boss'))].sort().join('+') || 'none';
		const row=events[route] ??= {n:0,wins:0,damage:0};
		row.n++;
		row.wins+=Number(l.win);
		row.damage+=l.team.reduce((n,h)=>n+h.dmg,0);
	}
	for (const v of Object.values(events)) v.damage = Math.round(v.damage/v.n);
	const noGold=logs.filter(l=>l.team.every(h=>!h.gold.length));
	const deaths=heroes.flatMap(h=>h.deaths), causes={};
	for (const d of deaths) causes[d.from]=(causes[d.from] || 0)+1;
	console.log(JSON.stringify({cell,runs,wins:logs.filter(l=>l.win).length,heroes:heroes.length,
		first:median(choices.filter(x=>x.length).map(x=>x[0][0])),
		between:median(choices.flatMap(v=>v.slice(1).map((x,i)=>+(x[0]-v[i][0]).toFixed(1)))),
		picks:median(choices.map(v=>v.length)), cards:median(heroes.map(h=>Object.values(h.living).reduce((a,b)=>a+b,0))),
		forms:formOffers.length,complete:offers.length,all:choices.flat().length,patterns:forms.size,
		forkBack:heroes.filter(h=>h.living.fork && h.living.back).length,
		bossDamage:Math.round(logs.reduce((sum,l)=>sum+l.bosses.reduce((n,b)=>n+b.dmg,0),0)/runs),
		downMinute:Math.floor(median(deaths.map(d=>d.t))/60)+1,
		causes:Object.entries(causes).sort((a,b)=>b[1]-a[1]).slice(0,3),
		offered:opportunities.length,offerTime:median(opportunities),boss:source('boss'),
		caravan:source('caravan'),outposts:source('outposts'),events,
		dodges,tasks,killedLord:logs.filter(l=>l.grade===2).length,
		survived:logs.filter(l=>l.grade===1).length,
		noGold:noGold.length,wonWithoutGold:noGold.filter(l=>l.win).length}));
}
