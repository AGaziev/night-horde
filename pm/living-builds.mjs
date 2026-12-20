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
function build(seed, strategy) {
	const h = { build: {}, banned: new Set(), hp: 100, maxHp: 100 };
	const random = rng(seed);
	const wants = ['fork','back','echo','shards','vise','power','crit','rate','ferocity','pulse','finish','close','aim','poison'];
	for (let i=1; i<=55; i++) {
		const source = i===44 ? 'gold' : i===17 || i===31 ? 'boss' : 'level';
		const cards = draw(h,source,random).filter(c => CARDS[c.id]);
		let id = cards[Math.floor(random()*cards.length)].id;
		// Keep first among equal rarities, and consume the same draft RNG as random.
		if (strategy === 'rarity') id = cards.toSorted((a,b)=>CARDS[b.id].rar - CARDS[a.id].rar)[0].id;
		if (strategy === 'focused') id = wants.find(id => cards.some(c => c.id===id)) ?? id;
		collect(h,id);
	}
	assert.equal(Object.values(h.build).reduce((a,b)=>a+b),55);
	return {seed,build:h.build};
}
function attack({build, hero='ranger', level=53}, real = false) {
	const room = new Room('DPS',()=>{});
	room.setRuleset('living');
	room.addPlayer(1,'Hero',hero);
	room.start();
	const h = room.heroes.get(1);
	h.level = level;
	h.liveAim = {x:1,y:0};
	h.build = build;
	room.recalcMods(h);
	room.time = room.finPlan.lord;
	const boss = room.finaleLord([h],4);
	boss.x = h.x + 95;
	boss.y = h.y;
	room.rebuildGrid();
	if (!real) boss.maxHp = boss.hp = 1e10;
	const hp = boss.hp;
	const ticks = real ? Math.floor((room.runLength-boss.immuneT)*30) : 300;
	for (let i=0; i<ticks; ++i) {
		room.time = boss.immuneT + i/30;
		room.fx.length = 0;
		livingTick(room,h,1/30);
		if (boss.dead) return {hp,seconds:(i+1)/30};
	}
	return {damage:hp-boss.hp,guard:h.guard,hp,seconds:null};
}
const original = Math.random;
try {
	const measure = b => { Math.random = rng(541); return attack(b).damage; };
	const sample = strategy => Array.from({length:61},(_,i)=>measure(build(i+1,strategy))).sort((a,b)=>a-b);
	const ordinary = sample('random'), rarity = sample('rarity');
	const median = ordinary[30];
	// Report the strongest of 61 drafts, rather than a hand-picked inventory.
	const focused = Array.from({length:61},(_,i)=>build(i+1,'focused'));
	const ranked = focused.map(cards=>({cards,damage:measure(cards)})).sort((a,b)=>a.damage-b.damage);
	const {cards} = ranked.at(-1);
	const damage = measure(cards);
	Math.random = rng(541);
	const lord = attack(cards,true);
	// Same number of picks, same initial seeds, same HP threshold. This
	// compares damage totals, not room wins or the time to find the build.
	const clears = values => values.filter(x=>x>=lord.hp).length;
	const aboveHp={random:clears(ordinary),rarity:clears(rarity),focused:clears(ranked.map(x=>x.damage))};
	const half = values => values.filter(x=>x>=lord.hp/2).length;
	const aboveHalf={random:half(ordinary),rarity:half(rarity),focused:half(ranked.map(x=>x.damage))};
	// End-of-run inventory from a solo Witch. A fresh cast once inherited
	// the full primary hit on every poison crit and stacked unlimited guard.
	Math.random = rng(541);
	const witch = attack({hero:'witch',level:58,build:{
		counter:1,vitriol:2,barb:3,power:3,pulse:2,armor:1,ripple:1,poison:2,permafrost:4,static:1,
		shards:1,weight:4,rain:2,vise:1,leech:3,ferocity:3,risk:1,crit:4,bleed:1,conductor:1,trail:1,
		regen:2,jump:1,ricochet:1,frost:2,range:2,finish:2,echo:2,fork:1,winding:1,homing:1,recovery:1,
		heat:1,furnace:1,back:2,rift:2,width:1,tar:1,galvanism:1,
	}});
	// Inventory from a level 59 Stormcaller before the directional combat update.
	const storm = {hero:'stormcaller',level:59,build:{
		counter:3,regen:2,fork:2,poison:2,crit:1,armor:3,barb:2,furnace:4,rate:4,pulse:4,rift:1,ricochet:2,
		jump:2,width:3,risk:1,back:1,close:1,fuse:1,heat:3,shards:2,static:1,cross:1,speed:1,leech:2,
		tar:1,power:1,pull:1,luck:1,thread:1,vise:2,vitality:1,vein:1,bleed:1,galvanism:1,conductor:3,
		reap:1,rush:1,homing:1,ripple:1,finish:1,
	}};
	const stormDamage = measure(storm);
	Math.random = rng(541);
	const stormLord = attack(storm,true);
	console.log(JSON.stringify({stormDamage,stormLord,cards,median,rarityMedian:rarity[30],focusedMedian:ranked[30].damage,
		damage,ratio:damage/median,lord,aboveHp,aboveHalf,witch},null,2));
	assert(witch.damage > median && witch.damage < lord.hp*2 && witch.guard <= 8);
	assert(aboveHp.rarity === 0 && aboveHp.random === 0);
	assert(aboveHalf.focused > aboveHalf.rarity && aboveHalf.rarity < 4);
	assert(stormLord.seconds > 10 && stormLord.seconds < 40);
	assert(ranked[30].damage > 1.5 * rarity[30]);
	assert(damage >= 3 * median);
	assert(lord.seconds && lord.seconds < 30);
} finally { Math.random = original; }
