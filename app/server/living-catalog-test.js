import assert from 'node:assert/strict';
import { CARDS } from '../public/shared/living.js';
const cards = Object.values(CARDS);
assert.equal(cards.length, 70);
assert.equal(new Set(cards.map(c => c.name)).size, 70);
assert.deepEqual([0,1,2,3].map(r => cards.filter(c => c.rar === r).length), [22,23,17,8]);
assert.deepEqual(['stat','effect','form','rule'].map(g => cards.filter(c => c.group === g).length), [16,20,18,16]);
for (const c of cards) {
	assert.equal(CARDS[c.id], c);
	assert(c.desc && c.name && c.kind === 'living');
	if (c.rar === 3) assert.equal(c.group, 'rule');
}
assert.equal(CARDS.back.name, 'Веретено');
assert.equal(CARDS.galvanism.rar, 3);
console.log('70 living cards OK');

const { cardText, volleyText, interactions } = await import('../public/shared/living-text.js');
import { LIVING_STATS } from '../public/shared/living-stats.js';
for (const hero of ['witch','ranger','knight','smith','alchemist','spearmaiden','stormcaller','herald']) {
	const b = Object.fromEntries(cards.map(c=>[c.id,2]));
	const base=LIVING_STATS[hero].hp;
	assert.equal(cardText(CARDS.vitality,hero,{},1).value,'Здоровье '+base+' → '+(base+15));
	for (const c of cards) {
		const first = cardText(c,hero,{},1);
		const repeat = cardText(c,hero,b,3);
		for (const text of [first,repeat]) {
			assert.ok(text.action && /\d/.test(text.value), c.id);
			assert.doesNotMatch(text.action + text.value,/undefined|NaN|Infinity|\[object/);
		}
		assert.notEqual(first.value,repeat.value,c.id);
	}
}
assert.equal(cardText(CARDS.power,'witch',{},1).value,'За искру 16,2 → 17,82');
assert.match(cardText(CARDS.back,'witch',{fork:1},1).value,/6 назад/);
assert.match(cardText(CARDS.barb,'witch',{back:1},1).action,/рывок/i);
assert.match(cardText(CARDS.galvanism,'witch',{poison:1},1).action,/яд/i);
assert.match(cardText(CARDS.leech,'ranger',{},3).value,/4,5/);
assert.match(volleyText('ranger',{fork:1,back:1}),/На нож .*3 вперёд.*6 назад/);
assert.deepEqual(interactions('ranger', {leech:2}),[]);
const pathNotes = interactions('witch',{fork:1,back:2,barb:3,echo:2,counter:1,vise:1,vitriol:2,galvanism:1,poison:2});
assert.match(pathNotes.join(' '),/12 .*к вам/);
assert.match(pathNotes.join(' '),/Гальванизм/);
assert.match(pathNotes.join(' '),/Встречный огонь/);
assert.doesNotMatch(pathNotes.join(' '),/Смола|Пиявка/);
assert.match(interactions('ranger',{frost:2,rain:1}).join(' '),/0,35/);
assert.match(cardText(CARDS.bleed,'witch',{repeat:1},1).value,/12%/);
assert.match(cardText(CARDS.fork,'witch',{back:1,crescent:2},1).value,/На искру .*6 вперёд.*12 назад/);
console.log('PASS concrete first and repeat descriptions for every living weapon');

assert.match(cardText(CARDS.rear,'witch',{},1).value,/65%/);
assert.match(cardText(CARDS.rear,'witch',{rear:1},3).value,/105%/);
assert.match(volleyText('ranger',{wings: 1, windmill: 1}),/\+6/);
assert.match(interactions('herald',{scissors:1,cross:1}).join(' '),/Ножницы/);

import { schoolHint, perkText } from '../public/shared/living-text.js';
import { schools } from '../public/shared/living-schools.js';
assert.equal(schoolHint('power', {}, 1),null);
assert.equal(schoolHint('heat', {}, 1).label,'Огонь 0 → 1');
assert.match(schoolHint('heat', {}, 1).bonus,/2 .*40%/);
assert.match(schoolHint('heat', {furnace:1}, 1).bonus,/40%/);
assert.equal(schoolHint('heat', {furnace:1,heat:1}, 3).label,'Огонь 2 → 4');
assert.equal(schoolHint('heat', {furnace:1,heat:1}, 3).bonus,perkText('fire',2));
assert.equal(schoolHint('poison', {poison:6}, 7).unlock,false);
assert.match(cardText(CARDS.poison,'witch',{poison:3},4).value,/20,8%/);
for (const key of Object.keys(schools)) for (let rank=1;rank<=3;rank++) {
	const note=perkText(key,rank);
	assert(!/NaN|undefined/.test(note));
	assert(note.length<=68, note);
}
console.log('PASS school offers show current and next bonus, including forge jumps');
