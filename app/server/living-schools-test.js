import assert from 'node:assert/strict';
import { Room } from './game.js';
import { HEROES } from '../public/shared/content.js';
import { livingTick } from './living-combat.js';
import { contact, tickEffects } from './living-effects.js';
import { schools, mastery } from '../public/shared/living-schools.js';
import { CARDS } from '../public/shared/living.js';
import { geometry } from '../public/shared/living-geometry.js';

function setup(hero, build) {
	const room = new Room('FOCUS',()=>{});
	room.setRuleset('living');
	room.addPlayer(1, 'Hero', hero);
	room.start();
	const h = room.heroes.get(1);
	h.build = build;
	h.level = 6;
	h.liveAim = {x:1, y:0};
	room.recalcMods(h);
	const e = room.spawnEnemy('ghoul', [h], 1, [h.x + 72, h.y]);
	e.hp = e.maxHp = 1e8;
	e.boss = true;
	room.rebuildGrid();
	return { room, h, e };
}

function damage(hero, build) {
	const { room, h, e } = setup(hero, build);
	for (let i=0; i<300; i++) {
		room.time += 1/30;
		room.fx.length = 0;
		livingTick(room,h,1/30);
	}
	return e.maxHp - e.hp;
}

const focused = {
	fire:{heat:2,furnace:2}, cold:{frost:2,permafrost:2},
	shock:{static:2,winding:2}, poison:{poison:2,vitriol:2},
};
const original = Math.random;
try {
	Math.random = () => .79; // no critical hits, identical positions
	for (const hero in HEROES) {
		const mixed = damage(hero,{heat:1,poison:1,static:1,frost:1});
		const ratios = {};
		for (const [school, build] of Object.entries(focused)) {
			const total = damage(hero,build);
			ratios[school] = +(total / mixed).toFixed(3);
			assert(total > mixed * 1.05 && total < mixed * 2, hero+' '+school+' '+ratios[school]);
		}
		console.log(hero, ratios);
	}
} finally { Math.random = original; }

for (const [key, school] of Object.entries(schools)) {
	for (const id of school.ids) assert(CARDS[id]);
	for (const n of [0,1,2,3,4,5,6,9]) {
		const ranks = mastery({ [school.ids[0]]: n });
		assert.equal(ranks[key], Math.min(3, Math.floor(n/2)));
		assert.equal(Object.values(ranks).reduce((a,b)=>a+b),ranks[key]);
	}
}

function strike(build, spacing = 42) {
	const {room,h,e} = setup('ranger',build);
	e.boss = false;
	const other = room.spawnEnemy('ghoul',[h],1,[e.x,e.y+spacing]);
	other.hp = 1e6;
	room.rebuildGrid();
	const hits = [];
	room.hurtEnemy = (target,p,owner,src) => {
		hits.push([src.cause,target.id,p,owner.pid]);
		return p;
	};
	const hit = () => {
		const root = { room,h,b:build,g:geometry(h.hero,build),at:room.time,targets:new Set(),damage:0 };
		contact({root,kind:'knife',power:100},e);
	};
	return {room,h,e,other,hits,hit};
}
try {
	Math.random=()=>.79;
	const f = strike({heat:2,furnace:2});
	f.hit();
	assert(!f.hits.some(([id])=>id==='flare'));
	f.hit();
	assert.deepEqual(f.hits.filter(([id])=>['flare','scorch'].includes(id)),
		[['flare',f.e.id,100,1],['scorch',f.other.id,60,1]]);
	assert(!f.h.liveMarks.has(f.other),'splash cannot start its own burn');
	const c = strike({permafrost:4});
	c.hit(); c.hit();
	assert.equal(c.e.rootT,.4);
	c.e.boss = true;
	c.e.rootT = 0;
	c.hit(); c.hit();
	assert.equal(c.e.rootT,0);
	assert.equal(c.hits.filter(([id])=>id==='fracture').length,2);
	for (const n of [3,4]) {
		const q = strike({winding:n},220);
		q.hit(); q.hit(); q.hit();
		assert.equal(q.hits.some(([id,pid])=>id==='discharge' && pid===q.other.id),n===4);
	}
	const p = strike({poison:6});
	p.hit();
	p.room.time = 4;
	tickEffects(p.room,p.h);
	const dose = p.hits.filter(([id])=>id==='poison');
	assert.equal(dose.length,8);
	assert.equal(p.hits.find(([id])=>id==='toxin')[2],4*dose[0][2]);
	assert.deepEqual(mastery({heat:2,static:2,vitriol:2,frost:2}),{fire:1,cold:1,shock:1,poison:1});
} finally { Math.random=original; }
console.log('PASS complementary effects, crowd limits, thresholds and simultaneous schools');
