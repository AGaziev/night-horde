// node pm/issue-34/large.mjs FIELD MIRE > large.jsonl
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { TICK_HZ } from '../../app/public/shared/content.js';

const heroes='knight witch ranger herald smith stormcaller alchemist spearmaiden'.split(' ');
let index=0;
for (const mode of ['night','lunch']) for (let n=5;n<=8;n++,index++) {
	const cell=n+'-human-'+mode;
	const seed=170000+index*1000;
	const row={ cell,seed,k0:0,team:heroes.slice(0,n) };
	for (const [map,dir] of [['field',process.argv[2]],['mire',process.argv[3]]]) {
		const a=JSON.parse(fs.readFileSync(dir+'/'+cell+'/0.json','utf8'));
		assert.deepEqual([a.seed,a.k0,a.exit],[seed,0,0]);
		const {logs:[l],completion:[c],pick,tick}=a.result;
		assert.deepEqual([l.map,l.mode,pick,l.team.map(p=>p.hero)],[map,mode,'human',row.team]);
		assert.deepEqual([c.k,c.terminal,c.state,c.finishCalls,c.logId,c.win,c.runLength],[0,true,'over',1,l.id,l.win,mode==='night'?900:600]);
		assert(c.time<=l.runLength+1/TICK_HZ+1e-6);
		row[map]={time:l.time,grade:l.grade,downs:l.team.map(p=>p.deaths.length),events:l.events.map(e=>e.id),
			lord:l.finale?.at??null, tick:tick??null};
	}
	console.log(JSON.stringify(row));
}
