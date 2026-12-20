// Controlled 10 s damage comparison. Real server drafts and contact resolution,
// same level, same number of cards, stationary target, no allied buffs.
import assert from 'node:assert/strict';
import { Room } from '../app/server/game.js';
import { livingTick } from '../app/server/living-combat.js';
import { collect, draw } from '../app/server/living-draft.js';
import { CARDS } from '../app/public/shared/living.js';

function rng(seed) {
	return () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2**32;
}
function build(seed, focused) {
	const h = { build: {}, banned: new Set(), hp: 100, maxHp: 100 };
	const random = rng(seed);
	const wants = ['fork','back','echo','shards','vise','power','crit','rate','ferocity','pulse','finish','close','aim','poison'];
	for (let i=1; i<=55; i++) {
		const source = i===44 ? 'gold' : i===17 || i===31 ? 'boss' : 'level';
		const cards = draw(h,source,random).filter(c => CARDS[c.id]);
		let id = cards[Math.floor(random()*cards.length)].id;
		if (focused) id = wants.find(id => cards.some(c => c.id===id)) ?? id;
		collect(h,id);
	}
	assert.equal(Object.values(h.build).reduce((a,b)=>a+b),55);
	return {seed,build:h.build};
}
function attack({build}, real = false) {
	const room = new Room('DPS',()=>{});
	room.setRuleset('living');
	room.addPlayer(1,'Hero','ranger');
	room.start();
	const h = room.heroes.get(1);
	h.level = 53;
	h.build = build;
	room.recalcMods(h);
	room.time = 540;
	const boss = room.finaleLord([h],4);
	boss.x = h.x + 95;
	boss.y = h.y;
	room.rebuildGrid();
	if (!real) boss.maxHp = boss.hp = 1e10;
	const hp = boss.hp;
	for (let i=0; i<300; ++i) {
		room.time = boss.immuneT + i/30;
		room.fx.length = 0;
		livingTick(room,h,1/30);
		if (boss.dead) return {hp,seconds:(i+1)/30};
	}
	return {damage:hp-boss.hp};
}
const original = Math.random;
try {
	const measure = b => { Math.random = rng(541); return attack(b).damage; };
	const ordinary = Array.from({length:61},(_,i)=>measure(build(i+1,false))).sort((a,b)=>a-b);
	const median = ordinary[30];
	// Report the strongest of 61 drafts, rather than a hand-picked inventory.
	const focused = Array.from({length:61},(_,i)=>build(i+1,true));
	const ranked = focused.map(cards=>({cards,damage:measure(cards)})).sort((a,b)=>a.damage-b.damage);
	const {cards} = ranked.at(-1);
	const damage = measure(cards);
	Math.random = rng(541);
	const lord = attack(cards,true);
	console.log(JSON.stringify({cards,median,focusedMedian:ranked[30].damage,damage,ratio:damage/median,lord},null,2));
	assert(damage >= 3 * median);
	assert(lord.seconds <= 5);
} finally { Math.random = original; }
