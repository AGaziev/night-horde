import assert from 'node:assert/strict';
import { HEROES } from '../public/shared/content.js';
import { geometry, returnCount, fanAngle, elements, bounce, crossing } from '../public/shared/living-geometry.js';

for (const [fork, back, out, incoming] of [
	[0, 0, 1, 0], [0, 1, 1, 1], [1, 1, 3, 6], [2, 1, 5, 15], [2, 2, 5, 30], [4, 1, 9, 45], [11, 11, 23, 3036],
]) {
	assert.equal(returnCount(fork, back), incoming);
	const g = geometry('ranger', { fork, back });
	assert.equal(g.count, out);
	assert.equal(g.returns, incoming);
}
assert.equal(fanAngle(1, 3), 0);
assert.equal(fanAngle(0, 3), -fanAngle(2, 3));
for (const hero in HEROES) {
	const plain = geometry(hero, {});
	const boosted = geometry(hero, { power: 1, range: 1, rate: 1, width: 1 });
	for (const prop of ['damage', 'range', 'rate', 'width']) assert(boosted[prop] > plain[prop]);
}
for (const build of [{ furnace: 1, winding: 2 }, { winding: 2, furnace: 1 }]) {
	assert.deepEqual(elements('phys', build, 120), { phys: 48, fire: 24, shock: 48 });
	assert.deepEqual(elements('shock', build, 120), { shock: 96, fire: 24 });
}
assert.deepEqual(bounce(3, 4, 0, -1), { x: 3, y: -4 });
assert.deepEqual(crossing({ x: 0, y: 0 }, { x: 3, y: 3 }, { x: 2, y: 0 }, { x: 0, y: 2 }), { x: 1, y: 1 });
assert.deepEqual(crossing({ x: 0, y: 0 }, { x: 3, y: 0 }, { x: 2, y: 0 }, { x: 4, y: 0 }), { x: 2, y: 0 });
console.log('PASS geometry, normalised elements, fan count up to 3036');

import { livingTick, livingDash } from './living-combat.js';
import { livingHeal } from './living-effects.js';

function battle(hero, build = {}, points = [[70, 0]]) {
	const h = { hero, build, x: 0, y: 0, mvx: 1, mvy: 0, movedT: 0, liveAim: { x: 1, y: 0 }, st: 0, pid: 1,
		hp: 100, maxHp: 100, guard: 0, level: 1, verb: null, mods: { dmgMul: 1 } };
	const enemies = points.map(([x, y], i) => ({ id: i + 1, x, y, hp: 1e6, maxHp: 1e6, r: 12 }));
	const room = {
		time: 0, enemies, fx: [], hostile: [], heroes: new Map([[h.pid, h]]), hits: [],
		grid: { query: () => enemies }, maxEnemyR: 12, knock() {}, stun(e, duration) { e.stunT = room.time + duration; },
		hurtEnemy(e, damage, attacker, src) {
			assert.ok(Number.isFinite(damage) && damage > 0);
			assert.equal(src.weapon, HEROES[attacker.hero].weapon);
			room.hits.push({ e, damage, attacker, src, t: room.time });
			e.hp -= damage;
			if (e.hp <= 0) e.dead = true;
			return damage;
		},
	};
	function run(n) {
		for (let i = 0; i < n; i++) {
			room.time += 1 / 30;
			livingTick(room, h, 1 / 30);
		}
	}
	return { room, h, run, e: enemies[0] };
}

for (const hero in HEROES) {
	const { h, run, room } = battle(hero);
	run(12);
	assert.ok(room.hits.length, hero);
	assert.ok(room.fx.some(row => row[0] === 'living' && row[1] === h.pid));
	assert.equal(h.livingBest.targets, 1);
}
{
	const { room, h } = battle('smith', { bloodshield: 1 });
	h.hp = 99;
	assert.equal(livingHeal(room, h, 3), 1);
	assert.equal(h.guard, 2);
}
{
	for (const hero in HEROES) {
		const { room, h, run } = battle(hero);
		h.dash = { x: 1, y: 0 };
		h.liveAim = null;
		livingDash(room, h);
		run(3);
		assert.equal(room.hits.length, 0, hero + ' dash has no native passive damage');
		assert.equal(h.verb, null);
	}
}
console.log('PASS native attacks, dash, combat stats and healing');

import { contact, tickEffects, reserve, expireDamage } from './living-effects.js';
function direct(build, points) {
	const battleRoom = battle('ranger', build, points);
	const { room, h, e } = battleRoom;
	const root = { room, h, b: build, g: geometry(h.hero, build), at: 0, targets: new Set(), damage: 0 };
	const path = { root, start: h, end: e, kind: 'line', power: 20, primary: true };
	return { ...battleRoom, root, path };
}

const originalRandom = Math.random;
{
	Math.random = () => .99;
	const { room, root, h, path, e } = direct({ poison: 1 }, [[30, 0], [60, 0]]);
	e.boss = true;
	for (let i=0; i<10; i++) contact(path,e);
	contact(path,room.enemies[1]);
	contact(path,room.enemies[1]);
	assert.equal(room.hits.at(-1).damage,20/1.2);
	const hits = room.hits.map(hit => hit.damage);
	assert.equal(hits[0],20);
	assert.ok(hits[1] < hits[0] && hits[9] < hits[1] && hits[9] > 0);
	assert.ok(hits.slice(0,10).reduce((a,b)=>a+b) < 90);
	assert.equal(hits[10],20, 'a spread shot keeps its first hit on each new target');
	const dots = h.liveMarks.get(e).dots;
	assert.equal(dots.length,10);
	assert.ok(dots[9].damage < dots[0].damage);
	assert.equal(path.power,20);
	assert.equal(root.targets.size,2);
	const secondary = {...path, limited:true, power:3};
	contact(secondary,e);
	assert.equal(room.hits.at(-1).damage,3,'weapon and secondary hits have separate falloff');
	contact({...secondary,limited:false,shard:true},e);
	assert.equal(room.hits.at(-1).damage,2);
	const focus = direct({vise:2});
	focus.e.boss = true;
	focus.path.focus = focus.e;
	contact(focus.path,focus.e);
	contact(focus.path,focus.e);
	assert.equal(focus.room.hits[1].damage,16,'two Vise copies halve the overlap penalty on their target');
}
{
	Math.random = () => .99;
	const {room, path, e, h} = direct({ weight: 4, heat: 1 });
	contact(path,e);
	for(let i=1;i<=180;i++){
		room.time=i/2;
		tickEffects(room,h);
		contact({...path,root:{...path.root,at:room.time}},e);
	}
	const burn = room.hits.filter(hit=>hit.src.cause==='burn').map(hit=>hit.damage);
	assert(Math.max(...burn)<5,'a refreshed burn never gets decades of projectile travel time');
}
{
	Math.random = () => 0;
	const {room,h,e,path}=direct({ poison: 1, galvanism: 1 });
	contact(path,e);
	room.time=1;
	tickEffects(room,h);
	const arc = room.hits.find(hit=>hit.src.cause==='discharge');
	assert(arc && arc.damage < 10,'galvanism charges from the poison tick, not its parent strike');
}
{
	Math.random = () => .99;
	const {room,h,root,path,e} = direct({trail:1,poison:1},[[72,0]]);
	bindZones(root);
	for(let i=0;i<4;i++) root.trace(path,{x:i*36,y:0},{x:(i+1)*36,y:0});
	tickZones(room,h);
	assert.equal(h.liveMarks.get(e).dots.length,1,'an enemy at a steering seam gets one dose');
	room.time=.34; tickZones(room,h);
	assert.equal(room.hits.length,2,'one burning path has one tick per enemy per interval');
	const spikes = { ...path, root: { ...root, at: room.time } };
	for(let i=0;i<8;i++) root.zone(spikes, 'barb', e, e, 10, 1, .2);
	tickZones(room,h);
	assert.equal(room.hits.filter(hit => hit.src.cause==='barb').length,1,'overlapping pins tick once');

	Math.random = originalRandom;
}
Math.random = () => 0.99;
{
	const { room, h, path, e } = direct({ poison: 1 });
	contact(path, e);
	room.time = 1;
	tickEffects(room, h);
	contact(path, e);
	room.time = 4;
	tickEffects(room, h);
	assert.equal(h.liveMarks.get(e).dots.length, 1);
	room.time = 5;
	tickEffects(room, h);
	assert.equal(room.hits.filter(hit => hit.src.cause === 'poison').length, 16);
}
{
	const { room, h, path, e } = direct({ heat: 1, bleed: 1, poison: 1, tar: 1, frost: 1, repeat: 1 });
	contact(path, e);
	const s = h.liveMarks.get(e);
	assert.equal(s.dots.length, 3);
	assert.equal(s.tar, true);
	assert.equal(s.frost, true);
	const remaining = reserve(s);
	assert.equal(expireDamage(s, 0.5), remaining / 2);
	assert.equal(reserve(s), remaining / 2);
	assert.equal(expireDamage(s, 1), remaining / 2);
	assert.equal(expireDamage(s, 1), 0);
	room.time = 4;
	tickEffects(room, h);
	assert.equal(room.hits.length, 1);
}
{
	const { room, h, path, e } = direct({ contagion: 1, poison: 1 }, [[10, 0], [20, 0]]);
	e.hp = 1;
	contact(path, e);
	assert.equal(h.liveMarks.get(room.enemies[1]).dots.length, 2, 'new doses transfer on killing blow');
}
{
	const { room, h, path, e } = direct({ static: 1, winding: 1, galvanism: 1, crit: 10, tar: 1, repeat: 1 });
	contact(path, e);
	assert.equal(room.hits.filter(hit => hit.src.cause === 'discharge').length, 1);
	assert.equal(h.liveMarks.get(e).charges.length, 0);
	assert.ok(h.liveMarks.get(e).tar, 'one mixed hit sets exactly one mark');
	room.time = 0.5;
	tickEffects(room, h);
	assert.equal(room.hits.filter(hit => hit.src.cause === 'tar').length, 1);
	assert.equal(room.hits.filter(hit => hit.src.cause === 'discharge').length, 2);
}
{
	const { room, h, path, e } = direct({ bleed: 1 });
	contact(path, e);
	e.x += 20;
	room.time = 0.1;
	tickEffects(room, h);
	assert.equal(room.hits.at(-1).src.cause, 'movement');
	e.x += 600;
	room.time = 0.2;
	tickEffects(room, h);
	assert.equal(room.hits.length, 2, 'warp excluded');
}
{
	const { room, path, h, e } = direct({ bloodshield: 1, leech: 1 });
	contact(path, e);
	assert(h.guard > 0);
	assert.equal(room.hits.length, 1);
	contact(path, e);
	assert.equal(room.hits.filter(hit => hit.src.cause === 'shield').length, 1);
	assert(h.guard > 0 && h.guard < 1);
}
Math.random = originalRandom;
console.log('PASS parallel doses, depletion, transfer, charge ownership, movement, shields');

function oneCast(hero, build, points) {
	const state = battle(hero, build, points);
	state.run(1);
	state.h.liveAim = null;
	return state;
}
function permutations(keys) {
	return keys.length ? keys.flatMap(k => permutations(keys.filter(i => i !== k)).map(rest => [k, ...rest])) : [[]];
}
const frames = (room, kind) => room.fx.filter(f => f[0] === 'living' && f[2] === kind);
const countFx = (room, kind) => frames(room, kind).reduce((sum, f) => sum + f[9], 0);
for (const hero in HEROES) {
	const { h, run, room } = battle(hero, { pulse: 1 }, [[-65, 0], [65, 0]]);
	h.liveAim = null;
	run(180);
	assert.equal(room.hits.length, 0, hero + ' cannot attack from movement alone');
	assert.ok(!room.fx.some(f => f[0] === 'living'), hero + ' cannot cast without arrows');
	h.liveAim = { x: -1, y: 0 };
	run(1);
	assert.equal(h.livePulse, 1, hero + ' cannot bank casts while idle');
}
for (const build of [{}, { vise: 1 }, { homing: 1 }]) {
	const { h, run, room } = battle('spearmaiden', { ...build, echo: 1 }, [[30, 0], [-170, -170]]);
	h.liveAim = { x: -Math.SQRT1_2, y: -Math.SQRT1_2 };
	run(1);
	h.liveAim = null;
	run(80);
	assert.ok(room.hits.length >= 2, 'delayed shots finish after key release');
	assert.ok(room.hits.every(hit => hit.e.id === 2), 'movement and nearby enemies cannot override diagonal aim');
}
for (const hero of ['witch', 'stormcaller', 'ranger', 'alchemist']) {
	const { h, run, room } = battle(hero, { vise: 1, homing: 2, echo: 1 }, [[-150, 0]]);
	run(1);
	h.liveAim = { x: -1, y: 0 };
	h.livingCd = Infinity;
	run(28);
	assert.ok(room.hits.length > 0, hero + ' redirects queued echoes');
	assert.ok(room.hits.every(hit => hit.t > .08), 'the first attack never turns back');
}
console.log('PASS idle gating, diagonal aim, assisted targeting and pending echoes');

{
	const { room, run } = battle('knight', { echo: 1 }, [[95, 86], [216, 0], [60, 0]]);
	run(56);
	const contacts = kind => room.hits.filter(hit => hit.src.cause === kind).map(hit => hit.e.id);
	assert.deepEqual(contacts('arc'), [3, 1, 3, 1, 3, 1], 'each other volley sweeps the flank, including echoes');
	assert.deepEqual(contacts('thrust'), [3, 2, 3, 2], 'the thrust and its echo reach further in a narrow lane');
}
{
	const { room, h, run } = battle('witch', {}, [[160, 90], [-70, 0]]);
	run(8);
	assert.deepEqual(frames(room, 'spark').map(row => row[4]), [-12, 12]);
	assert.deepEqual(room.hits.map(hit => hit.e.id), [1, 1], 'both sparks can turn within the aimed sector');
}
{
	const { room, h, run } = oneCast('herald', { back: 1, barb: 1 }, [[70, 0], [0, 85], [-88, 0], [360, 0]]);
	assert.deepEqual(room.hits.filter(hit => hit.src.cause === 'beam').map(hit => hit.e.id), [1, 4]);
	assert.equal(countFx(room, 'beam'), 1);
	livingDash(room, h);
	run(3);
	assert.equal(countFx(room, 'collapse'), 0);
	assert.deepEqual(room.hits.filter(hit => hit.src.cause === 'return').map(hit => hit.e.id), [4, 1]);
}
{
	Math.random = () => .99;
	const { room } = oneCast('spearmaiden', {}, [[290, 0], [176, 0], [100, 0], [-60, 0]]);
	Math.random = originalRandom;
	assert.deepEqual(room.hits.map(hit => hit.e.id), [3, 2, 1]);
	const [first, second, third] = room.hits.map(hit => hit.damage);
	assert.ok(third > second && second > first, 'piercing increases spear damage in contact order');
}

{
	const { room, h, run } = battle('ranger', { pulse: 1 }, [[155, 0], [-155, 0]]);
	run(1);
	h.x = 24;
	h.liveAim = { x: -1, y: 0 };
	run(3);
	h.x = 40;
	h.liveAim = null;
	run(60);
	assert.deepEqual(room.hits.map(hit => hit.e.id), [1, 2, 2]);
	assert.deepEqual(frames(room, 'knife').map(f => f[3]), [0, 24, 40], 'each knife starts at the current hand');
	assert.equal(countFx(room, 'knife'), 3);
	assert.equal(h.livePulse, 1);
	assert.ok(room.hits[1].t < room.hits[2].t && room.hits[2].t - room.hits[0].t <= .28);
}

{
	const { room, h, e, run } = oneCast('ranger', {}, [[330, 0]]);
	assert.equal(room.hits.length, 0, 'long shots travel before dealing damage');
	const launch = frames(room, 'knife')[0];
	assert.ok(launch[5] < 60 && launch[8] <= 34);
	const first = launch.slice();
	room.fx = [];
	h.x = 130;
	run(2);
	assert.deepEqual(launch, first, 'sent packets remain immutable');
	assert.deepEqual(frames(room, 'knife')[0].slice(3,5), first.slice(5,7));
	e.y = 95;
	run(7);
	assert.equal(room.hits.length, 0, 'an enemy can leave the flight path');
	e.y = 0;
	run(18);
	assert.equal(h.livePaths.length, 0);
}
for (const hero of ['ranger','witch']) {
	const { room, h, run } = oneCast(hero, { crescent: 1 }, hero === 'witch' ? [[430, -12]] : [[342, 44]]);
	assert.equal(room.hits.length, 0, 'a curved projectile cannot hit at launch');
	const kind = geometry(hero).kind;
	assert.equal(countFx(room, kind), hero==='ranger'?1:2);
	const first=frames(room,kind)[0];
	assert.ok(first[5]<40, 'only the first leg appears');
	run(21);
	assert.ok(room.hits.some(hit => hit.t > .25), hero+' completes the arc');
	assert.ok(!h.livePaths.length);
}
{
	const { room, run, e } = oneCast('witch',{trail:1},[[395,0]]);
	for (let i=0;i<7;i++) { e.y += 165/30; run(1); }
	const o={id:2,x:215,y:7,r:8,hp:500,maxHp:500};
	room.enemies.push(o);
	for (let i=0;i<9;i++) { e.y += 165/30; run(1); }
	assert.ok(room.hits.some(hit=>hit.e===o && hit.src.cause==='trail'),
		'the damaging trail follows the turn of a guided spark');
}
for (const range of [0, 4]) {
	const { room, h, run } = oneCast('smith', { range, tar: 1 }, [[24, 0], [115, 0], [-65, 0], [0, 100]]);
	assert.deepEqual(room.hits.map(hit => hit.e.id), [1, 2], 'the slam covers close enemies in front');
	h.x = 330;
	room.enemies[1].y = 290;
	room.enemies[2].x = 100;
	run(5);
	assert.equal(room.hits.length, 2, 'the second impact is delayed');
	run(4);
	const again = room.hits.filter(hit => hit.src.cause === 'aftershock');
	assert.deepEqual(again.map(hit => hit.e.id), [1, 3], 'the second impact checks who is at the original point now');
	assert.ok(room.hits.some(hit => hit.src.cause === 'tar'));
	assert.deepEqual(frames(room, 'aftershock')[0].slice(3, 5), frames(room, 'hammer')[0].slice(5, 7));
	assert.equal(h.livePaths.length, 0);
}

for (const [roll, expected] of [[.99, 2], [0, 1]]) {
	Math.random = () => roll;
	const { room, h } = oneCast('stormcaller', {}, [[85, 0], [300, 0], [-60, 0], [100, 140], [405, 0]]);
	Math.random = originalRandom;
	assert.deepEqual(room.hits.map(hit => hit.e.id), [expected], 'only the randomly chosen strike point takes damage');
	assert.deepEqual(frames(room, 'thunder')[0].slice(5, 7), [expected === 1 ? 85 : 300, 0]);

}
{
	const { room, h, run } = oneCast('alchemist', {}, [[66, 0], [280, 0], [-115, 0]]);
	assert.equal(room.hits.length, 0, 'throwing a flask does not hit enemies along the way');
	assert.equal(h.liveWater?.length || 0, 0);
	const flight = frames(room, 'flask')[0];
	assert.deepEqual(flight.slice(5, 7), [280, 0]);
	h.x = 150;
	room.enemies[1].y = 120;
	room.enemies[2].x = 260;
	run(8);
	assert.equal(room.hits.length, 0, 'nothing is applied until landing');
	run(3);
	assert.equal(h.liveWater?.length || 0, 1);
	assert.deepEqual(frames(room, 'impact')[0].slice(3, 5), [280, 0]);
	assert.ok(room.hits.some(hit => hit.src.cause === 'flask'));
	assert.ok(room.hits.every(hit => hit.e.id === 3 && hit.t >= 1 / 30 + flight[8] / 1000));
}
for (const [hero,distance,flank] of [['stormcaller',300,60], ['alchemist',300,88], ['smith',90,125]]) {
	for (const vise of [0,1]) {
		Math.random = () => 0;
		const {room,run}=oneCast(hero,{crescent:1,vise},[[distance,0],[hero==='alchemist'&&!vise?distance-16:distance,flank]]);
		Math.random = originalRandom;
		if (hero==='alchemist') assert.equal(room.hits.length,0);
		run(18);
		const kind=geometry(hero).kind;
		const hits=room.hits.filter(hit=>hit.src.cause===kind);
		assert(hits.some(hit=>hit.e.id===1),hero+' keeps the central impact');
		assert(hits.some(hit=>hit.e.id===2),hero+' crescent reaches the flank');
		assert.deepEqual(frames(room,kind)[0].slice(5,7),[distance,0]);
	}
}
console.log('PASS eight aimed weapons, staggered burst, moving targets and point impacts');

for (const order of permutations(['barb', 'fork', 'back'])) {
	for (const dash of [false, true]) {
		const { room, h, run } = oneCast('ranger', Object.fromEntries(order.map(id => [id, 1])), []);
		run(18);
		assert.equal(countFx(room, 'barb'), 9);
		assert.equal(countFx(room, 'return'), 0);
		if (dash) {
			h.dash = { x: 1, y: 0 };
			livingDash(room, h);
		}
		run(dash ? 20 : 80);
		assert.equal(countFx(room, 'return'), 18);
		assert.equal(h.livePaths.length, 0);
	}
}
{
	const { room, h, run } = oneCast('witch', { back: 1, barb: 1 });
	h.dash = { x: 1, y: 0 };
	h.x = 15;
	livingDash(room, h);
	h.x = 200;
	run(80);
	assert.equal(countFx(room, 'return'), 2);
	assert.ok(frames(room, 'return').every(f => f[5] === 200), 'both bursts return to the moving hero');
}
{
	const { room, h, run } = oneCast('ranger', { jump: 2, thread: 1, barb: 1, back: 1 },
		[[40, 0], [100, 0], [150, 0]]);
	livingDash(room, h);
	assert.equal(countFx(room, 'thread'), 0);
	run(12);
	assert.equal(countFx(room, 'thread'), 3);
	assert.equal(countFx(room, 'barb'), 3);
	assert.equal(countFx(room, 'return'), 0);
	livingDash(room, h);
	run(45);
	assert.equal(h.livePaths.length, 0);
	assert.deepEqual(room.hits.filter(hit => hit.src.cause === 'return').map(hit => hit.e.id), [3, 2, 3, 2, 3, 2, 1, 1, 1]);
}
{
	const { room, h, run } = oneCast('ranger', { mirror: 1, orbit: 2, homing: 1 });
	run(7);
	livingDash(room, h);
	run(24);
	assert.ok(countFx(room, 'knife') > 0, 'dash ends orbit early');
	assert.equal(h.livePaths.length, 0);
}
{
	const { room, h, run, e } = battle('ranger', { mirror: 2, fork: 2 });
	const shot = { x: 25, y: 0, vx: -1, vy: 0, life: 3, shooter: e };
	room.hostile.push({ ...shot }, { ...shot }, { ...shot }, { ...shot, from: 'boss:shot' });
	run(3);
	assert.equal(room.hostile.filter(s => !s.life).length, 2);
	assert.equal(room.hostile[3].life, 3);
	assert(room.fx.some(row=>row[2]==='return' && (row[11]>>5&31)===12),'interception carries mirror facets');
}
{
	const {room,run}=oneCast('ranger',{mirror:1,back:1});
	run(16);
	const skins=room.fx.filter(row=>row[2]==='return').map(row=>row[11]>>5&31);
	assert(skins.includes(12) && skins.includes(2),'mirror reply and regular return are distinguishable');
}
{
	const { room, run } = oneCast('ranger', { pierce: 1, ricochet: 1 }, [[40, 0], [120, 0]]);
	run(10);
	const first = room.hits.slice(0, 3).map(hit => hit.e.id);
	assert.deepEqual(first, [1, 2, 1], 'spend pierce, bounce, come back through the first enemy');
}
console.log('PASS six pick orders, early release, witch anchor, jump chain and mirror budget');

{
	const { room, h, run } = battle('knight', { echo: 1 }, Array.from({ length: 12 }, () => [70, 0]));
	h.movedT = -1;
	run(12);
	assert.equal(room.hits.filter(hit => hit.src.cause === 'gate').length, 0);
}
{
	const { room, h, e } = oneCast('stormcaller', { static: 1 });
	livingDash(room, h);
	assert.equal(room.hits.filter(hit => hit.src.cause === 'net').length, 0);
	assert.equal(h.liveMarks.get(e).charges.length, 1, 'dash preserves the card charge');
}
{
	const { room, h, run } = battle('witch', { ambush: 1, echo: 1 });
	h.movedT = -2;
	run(14);
	assert.equal(countFx(room, 'spark'), 6, 'two origins, one ambush and one echo from each');
}
{
	const { room, run } = oneCast('ranger', { echo: 1, counter: 1, fork: 1, back: 1 });
	run(30);
	assert.equal(countFx(room, 'knife'), 27);
	assert.equal(countFx(room, 'return'), 54);
}
{
	const { room, h, run } = oneCast('ranger', { glass: 1, repeat: 1, tar: 1, shards: 1, crit: 10, detonator: 1 });
	run(90);
	assert.ok(frames(room, 'shard').length >= 4, 'first contact, shards and glass on tar');
	assert.equal(h.livePaths.length, 0);
	assert.ok(room.hits.length < 50, 'shards cannot re-seed the same fan');
}
{
	const { room, h, run } = battle('ranger', { risk: 1, rush: 1, pulse: 1, echo: 1 }, [[70, 0], [-70, 0]]);
	h.dash = { x: 1, y: 0 };
	livingDash(room, h);
	run(3);
	assert.ok(frames(room, 'knife').some(f => f[7] > 10));
	assert.equal(h.livePulse, 1);
	assert.ok(room.hits.every(hit => hit.src.cause !== 'chase' && hit.e.id === 1));
}
console.log('PASS weapon-only combat and bounded copies, shards, glass, counter shots');

{
	const { room, h, run, e } = battle('ranger', { rain: 1, winding: 1, static: 1, furnace: 1, permafrost: 1 },
		[[40, 0], [60, 35], [70, -35], [80, 20]]);
	run(1);
	assert.ok(e.slowT > 0 && e.rootT > 0, 'pool before final contact');
	assert.ok(room.hits.some(hit => hit.src.cause === 'steam'));
	assert.equal(new Set(room.hits.filter(hit => hit.src.cause === 'water').map(hit => hit.e)).size, 3);
	assert.equal(h.liveMarks.get(e).charges.length, 2);
}
{
	const { room, h, run } = oneCast('alchemist', {}, [[50, 0]]);
	run(12);
	assert.ok(room.hits.some(hit => hit.src.cause === 'pool'));
	assert.ok(h.liveWater?.length > 0);
	run(120);
	assert.equal(h.liveWater?.length || 0, 0);
}
{
	const { h, run, room } = oneCast('ranger', { trail: 1, rift: 1, cross: 1, poison: 1, glass: 1 });
	run(20);
	assert.ok(room.hits.some(hit => hit.src.cause === 'cross'));
	assert.ok(room.hits.some(hit => hit.src.cause === 'trail'));
	const n = h.liveMarks.get(room.enemies[0]).dots.length;
	run(8);
	assert.equal(h.liveMarks.get(room.enemies[0]).dots.length, n, 'zone only doses on first contact');
	run(150);
	assert.equal(h.liveZones.length, 0);
}
{
	const { h, room, run } = oneCast('ranger', { barb: 1, thread: 1, back: 1, tar: 1 });
	run(1);
	assert.equal(h.liveZones.length, 2);
	livingDash(room, h);
	run(1);
	assert.equal(h.liveZones.length, 0);
}
{
	const { room, h, run } = battle('ranger', { glass: 1, repeat: 1, tar: 1 });
	run(1);
	h.livingCd = Infinity;
	const n = countFx(room, 'shard');
	run(16);
	assert.ok(countFx(room, 'shard') > n, 'eligible delayed tick creates glass through tar');
}
console.log('PASS wet reactions and finite pools, traces, cross, delayed glass');

{
	const { h, run } = oneCast('ranger', { fork: 2, orbit: 1, trail: 1, cross: 1 }, []);
	run(19);
	// A rotating volley leaves one ring per path, not a stack of duplicated blunt ends at every frame.
	assert.equal(h.liveZones.filter(z => z.kind === 'trail').length, 15);
}
{
	const { room, run } = oneCast('ranger', { fork: 2, back: 2, jump: 2, shards: 1, orbit: 1, echo: 2, trail: 1, cross: 1, thread: 1 });
	for (let i = 0; i < 80; i++) {
		room.fx = [];
		run(3);
		assert(room.fx.filter(row => row[0] === 'living').length <= 32, 'visual detail adapts to saturated volleys');
	}
}

import { CARDS } from '../public/shared/living.js';
import { weight } from './living-draft.js';
import { Hub } from './game.js';
// These targets stand at the tip of a new strike. A warrior must use the
// native weapon there, including its impact effects, even after key release.
const formationTips = {
	rear: [-1, 0], wings: [0, -1], phalanx: [.95, .36],
	scissors: [.8, -.36], windmill: [-.64, .64], cascade: [1.2, 0],
};
function livingTeam(ids) {
	const hub = new Hub(() => {});
	let live;
	for (const [i, hero] of ids.entries()) {
		hub.addPlayer(i + 1, 'Hero' + i);
		hub.handle(i + 1, { t: i ? 'join' : 'create', code: live?.code, ruleset: 'living', hero });
		live = hub.players.get(i + 1).room;
	}
	assert.ok(live.start());
	assert.equal(live.heroes.size, ids.length);
	return live;
}
const ids = Object.keys(HEROES);
for (const live of [livingTeam(ids.slice(0, 4)), livingTeam(ids.slice(4))]) for (const h of live.heroes.values()) {
	const read = {
		vitality: () => h.maxHp,
		regen: () => h.mods.regen,
		speed: () => h.mods.speedMul,
		magnet: () => h.mods.magnetMul,
		luck: () => weight(2, h.build.luck),
		recovery: () => -live.dashCooldown(h),
		armor: () => {
			h.hp = 100;
			h.iframes = 0;
			live.hurtPlayer(h, 10);
			return h.hp;
		},
	};
	for (const [id, check] of Object.entries(read)) {
		let previous = check();
		for (let copy = 0; copy < 2; copy++) {
			live.livingAward(h, id, 'level');
			const value = check();
			assert.ok(value > previous, h.hero + ' ' + id);
			previous = value;
		}
	}
	const combat = Object.keys(CARDS).filter(id => !Object.hasOwn(read, id));
	assert.equal(combat.length, 63);
	for (const id of combat) {
		const results = [];
		for (let n = 0; n <= 2; n++) {
			const build = n ? { [id]: n } : {};
			const context = {
				ferocity: { crit: 10 }, galvanism: { crit: 10, poison: 1 }, detonator: { crit: 10 }, time: { poison: 1, rate: 3 },
				contagion: { poison: 1 }, jump: {}, crit: {},
			};
			const points = formationTips[id] ? [formationTips[id].map(c => c * geometry(h.hero).range)] :
				id === 'homing' ? [[geometry(h.hero).range * 0.8, 0]] : id === 'static' ? [[65, 0]] : id === 'range' ? [[geometry(h.hero).range * 1.05, 0]] : [[65, 0], [75, 4], [85, -4], [105, 10]];
			const { room, h: actor, run, e } = battle(h.hero, { ...context[id], ...build }, points);
			actor.hp = 50;
			actor.movedT = -5;
			for (const o of room.enemies) o.hp = o.maxHp * 0.40;
			if (id === 'contagion') e.hp = 1;
			if (id === 'rush') actor.liveRush = 1;
			let roll = 0;
			Math.random = () => ++roll % 20 / 20;
			run(1);
			if (id === 'homing') { e.x = Math.max(12, e.x - 80); e.y += 190; }
			run(1);
			if (id === 'range') e.x *= 1.1;
			if (id === 'pulse' || id === 'fuse') room.enemies[3].x = geometry(h.hero, {}, id === 'pulse').range - 10;
			run(118);
			const duration = room.hits.map(hit => [hit.t, hit.e.id, hit.damage, hit.src.cause]);
			results.push(JSON.stringify([duration, room.fx, actor.hp, actor.guard, actor.livingCd, e.slowT, e.rootT,
				actor.liveWater?.map(z => [z.r, z.until]), actor.liveMarks?.get(e)?.dots.map(d => d.end)]));
		}
		Math.random = originalRandom;
		assert.equal(new Set(results).size, 3, h.hero + ' ' + id);
	}
}
console.log('PASS 8 × 70 first copy and repeat in combat or real room stats');

{
	const { room, h, run, e } = battle('alchemist', {}, [[50, 0], [65, 34]]);
	run(12);
	const other = battle('ranger', { winding: 1, rain: 1 }).h;
	other.pid = 2;
	room.heroes.set(other.pid, other);
	livingTick(room, other, 1 / 30);
	room.time += 1 / 30;
	livingTick(room, other, 1 / 30);
	const reactions = room.hits.filter(hit => hit.src.cause === 'water');
	assert.equal(reactions.length, 1, 'overlapping pools conduct once');
	assert.equal(reactions[0].attacker, other);
	assert.equal(h.verb, null);
	assert.equal(h.liveMarks.get(e).charges.length, 0);
	assert.equal(other.liveMarks.get(e).charges.length, 1);
}
function finite(build, points) {
	let roll = 0;
	Math.random = () => ++roll % 20 / 20;
	const { h, run, room } = oneCast('ranger', build, points);
	run(360);
	const totals = room.hits.map(hit => [hit.t, hit.e.id, hit.damage, hit.src.cause]);
	assert.ok(totals.length > 0);
	assert.equal(h.livePaths.length, 0);
	assert.equal(h.liveZones?.length || 0, 0);
	run(60);
	assert.equal(room.hits.length, totals.length);
	Math.random = originalRandom;
	return totals;
}
const rules = Object.values(CARDS).filter(c => c.group === 'rule').map(c => c.id);
const crowd = [[65, 0], [72, 0], [95, 4], [135, -4]];
for (const [i, id] of rules.entries()) {
	for (const other of rules.slice(i + 1)) {
		const pair = { [id]: 1, [other]: 1, crit: 10, tar: 1, bleed: 1, poison: 1, rain: 1 };
		const normal = finite(pair, crowd);
		assert.deepEqual(finite(Object.fromEntries(Object.entries(pair).reverse()), crowd), normal);
	}
}
const examples = [
	['poison galvanism crit rain conductor', 'thread'],
	['bleed pull detonator', 'fuse'],
	['orbit trail cross', 'crescent'],
	['tar repeat glass', 'homing'],
	['fork echo counter back', 'vise'],
];
for (const [start, next] of examples) {
	for (const targets of [crowd.slice(0, 1), crowd]) {
		for (const build of [start, start + ' ' + next]) {
			const entries = build.split(' ').map(id => [id, 1]);
			const first = finite(Object.fromEntries(entries), targets);
			assert.deepEqual(finite(Object.fromEntries(entries.reverse()), targets), first);
		}
	}
}
console.log('PASS ally pool attribution, 120 rule pairs and five build paths in both orders');

import { bindZones, tickZones } from './living-effects-zones.js';
{
	const { root, path, room } = direct({ rain: 1 }, [[0, 0], [45, 0], [100, 0]]);
	bindZones(root);
	const [a, b, c] = room.enemies;
	let queries = 0;
	room.grid.query = () => { queries++; return room.enemies; };
	root.pool(path, { x: 0, y: 0 });
	assert.deepEqual([...root.network(b)], [a, b]);
	assert.deepEqual([...root.network(a)], [a, b]);
	assert.equal(queries, 1, 'overlapping discharges share one search per pool per step');
	root.pool(path, { x: 95, y: 0 });
	assert.deepEqual([...root.network(b)], [a, b, c], 'a new pool joins in this step');
	assert.equal(queries, 2);
	room.time += 1 / 30;
	c.x = 300;
	assert.deepEqual([...root.network(b)], [a, b]);
	room.time += 3;
	assert.equal(root.network(b).size, 0, 'expired pools have no targets');
}

{
	const { root, path, room, h } = direct({ rain: 1 }, [[420, 0], [420, 90]]);
	const [a, b] = room.enemies;
	bindZones(root);
	root.pool(path, { x: 420, y: 0 });
	assert.deepEqual([...root.network(a)], [a]);
	assert.equal(root.network(b).size, 0);
	// A beam pulls the second target into the existing pool in this same tick.
	h.hero = 'herald';
	h.build = { pull: 1 };
	livingTick(room, h, 1 / 30);
	assert.ok(b.y < 60);
	assert.deepEqual([...root.network(a)], [a, b]);
	assert.deepEqual([...root.network(b)], [a, b]);
}

{
	const { root, path, room } = direct({ conductor: 1, trail: 1 }, [[0, 0], [90, 0]]);
	bindZones(root);
	const [a, b] = room.enemies;
	root.trace(path, { x: 90, y: 0 }, { x: 95, y: 0 }, 100);
	const first = root.network(a);
	assert.equal(first.size, 0);
	assert.equal(root.network(a), first, 'reuse an unchanged network for the same target');
	root.trace(path, { x: 95, y: 0 }, { x: 0, y: 0 }, 100);
	assert.deepEqual([...root.network(a)], [b], 'extending a ring changes reach without adding a wire');
}

{
	const { root, path, room } = direct({ conductor: 1 }, [[0, 0], [200, 0], [400, 0]]);
	bindZones(root);
	const add = (a, b) => root.zone(path, 'trail', { x: a, y: 0 }, { x: b, y: 0 }, 5, 1, 0.1);
	add(0, 100);
	add(200, 400);
	assert.equal(root.network(room.enemies[0]).size, 1);
	assert.equal(root.network(room.enemies[2]).size, 2);
	add(100, 200);
	assert.equal(root.network(room.enemies[0]).size, 3, 'a new wire joins cached networks in the same tick');
}

{
	const { room, h, run } = oneCast('ranger', { fork: 2, back: 2, tar: 1, vein: 1 }, [[80, 0]]);
	run(23);
	// Each of three fans has three central hits. Each of the two returns splits into three.
	assert.equal(room.hits.filter(hit => hit.src.cause === 'return').length, 54);
	assert.equal(countFx(room, 'return'), 90);
	assert.equal(room.hits.filter(hit => hit.src.cause === 'tar').length, 31);
}
{
	const { room, h, run } = oneCast('ranger', { fork: 1, vise: 1, homing: 1, orbit: 1 }, [[200, 0], [0, 130]]);
	room.enemies[1].dead = true;
	run(35);
	assert.equal(room.hits.filter(hit => hit.e === room.enemies[0]).length, 9, 'all branches converge on the target');
}
{
	const { room, h, run } = oneCast('ranger', { jump: 2, thread: 1, barb: 1 });
	run(20);
	assert.equal(countFx(room, 'barb'), 3);
	livingDash(room, h);
	assert(h.livePaths[0].hold, 'no spindle means no recall');
}
{
	const { room, h, run } = oneCast('ranger', { jump: 1, shards: 1 }, [[70, 0], [190, 0]]);
	run(30);
	assert.ok(room.hits.some(hit => hit.src.cause === 'shard' && hit.e.id === 2));
	assert.equal(h.livePaths.length, 0);
}
{
	const { room, h, run } = oneCast('ranger', { jump: 1, shards: 1 }, [[410, 80]]);
	run(30);
	assert.ok(room.hits.some(hit => hit.src.cause === 'shard'), 'jump may deliver first contact');
	assert.equal(h.livePaths.length, 0);
}

{
	const { room, root, h, path, e } = direct({ cross: 1 }, [[60, 0]]);
	bindZones(root);
	path.group = { size: 2 };
	root.trace(path, { x: 60, y: -100 }, { x: 60, y: 100 });
	const second = { ...path, root: { ...root, at: 0.05 }, lineId: 0, crossed: null };
	room.time = 0.05;
	root.trace(second, { x: 0, y: 0 }, { x: 120, y: 0 });
	root.trace(second, { x: 120, y: 0 }, { x: 0, y: 0 });
	assert.equal(room.hits.length, 1, 'a pair of paths flashes only at the first intersection');
	const unrelated = { ...path, root: { ...root, h: { ...h, liveLines: undefined, pid: 3 } }, lineId: 0, crossed: null };
	root.trace(unrelated, { x: 0, y: 0 }, { x: 120, y: 0 });
	assert.equal(room.hits.length, 1, 'allies do not create a shared crossing');
	room.time = 1;
	root.trace({ ...second, lineId: 0, crossed: null }, { x: 0, y: 0 }, { x: 120, y: 0 });
	assert.equal(room.hits.length, 1, 'expired traces cannot intersect');
}
{
	// Cross cells on both sides of zero. Short, disjoint lines sharing
	// those cells must not mask or duplicate the real intersections.
	const { room, root, path } = direct({ cross: 1 }, [[0, 0]]);
	bindZones(root);
	path.group = { size: 2 };
	const trace = (a, b) => root.trace({ ...path }, a, b);
	for (let i = 1; i <= 40; ++i) trace({ x: i, y: 51 }, { x: i, y: 60 });
	trace({ x: -216, y: -216 }, { x: 216, y: 216 });
	trace({ x: 216, y: -216 }, { x: -216, y: 216 });
	trace({ x: 0, y: -216 }, { x: 0, y: 216 });
	assert.equal(room.hits.length, 3, 'one hit per pair of long paths in overlapping grid cells');
}

{
	const { room, h, run } = battle('ranger', { counter: 1, ambush: 1, echo: 1 });
	h.movedT = -5;
	run(1);
	h.livingCd = Infinity;
	run(26);
	assert.equal(countFx(room, 'knife'), 12, 'ambush cannot spawn a second counter or echo');
	assert.equal(room.hits.length, 12, 'counter contacts the target at its origin');
	assert.equal(frames(room, 'knife').filter(f => f[3] === 70 && f[5] === 0).reduce((n, f) => n + f[9], 0), 6);
}
{
	Math.random = () => 0.99;
	const { room, h, run } = oneCast('ranger', { fork: 5, back: 1, barb: 1, shards: 1 }, []);
	run(20);
	room.enemies.push({ id: 1, x: 220, y: 0, r: 12, hp: 10000, maxHp: 10000 });
	livingDash(room, h);
	run(10);
	Math.random = originalRandom;
	assert.equal(room.hits.filter(hit => hit.src.cause === 'return').length, 18);
	assert.equal(room.hits.filter(hit => hit.src.cause === 'shard').length, 36, 'each of eighteen first contacts releases a fan');
}
{
	const { room, h, run } = oneCast('ranger', { fork: 1, back: 1, barb: 1, pull: 1 }, []);
	run(11);
	const enemy = { id: 1, x: 80, y: 0, r: 12, hp: 10000, maxHp: 10000 };
	room.enemies.push(enemy);
	livingDash(room, h);
	run(1);
	assert.equal(room.hits.filter(hit => hit.src.cause === 'pull').length, 6);
	assert.ok(Math.abs(enemy.x - 80 * 0.6 ** 6) < 1e-8);
}
{
	const { room, run } = oneCast('ranger', { ricochet: 1, homing: 1 }, [[150, 0]]);
	room.enemies.push({ id: 2, x: 50, y: 30, r: 12, hp: 10000, maxHp: 10000 });
	run(10);
	assert.ok(room.hits.some(hit => hit.e.id === 2), 'homing resumes after straight exit from ricochet');
	assert.ok(frames(room, 'knife').some(f => f[3] >= 125 && f[3] <= 150 && f[4] === 0 && f[5] === f[3] - 24 && f[6] === 0));
}
{
	const { room, run } = oneCast('ranger', { jump: 1, homing: 1 }, [[50, 0], [100, 0], [70, 90]]);
	room.enemies[1].dead = true;
	run(8);
	assert.ok(room.hits.some(hit => hit.e.id === 3), 'jump replaces a dead preferred target');
}
for (const build of [{ thread: 1 }, { barb: 1, back: 1 }]) {
	const { room, h, run } = oneCast('ranger', { ...build, cross: 1 }, []);
	run(20);
	room.enemies.push({ id: 1, x: 200, y: 0, hp: 10000, maxHp: 10000, r: 12 });
	const probe = () => {
		const root = { room, h, b: { cross: 1 }, g: geometry('ranger'), at: room.time, targets: new Set(), damage: 0 };
		bindZones(root);
		root.trace({ root, power: 10, group: { size: 2 } }, { x: 200, y: -90 }, { x: 200, y: 90 });
	};
	probe();
	assert.equal(room.hits.filter(hit => hit.src.cause === 'cross').length, 3, 'each live knife pin or thread keeps the crossing');
	if (build.back) livingDash(room, h);
	run(30);
	const n = room.hits.filter(hit => hit.src.cause === 'cross').length;
	probe();
	assert.equal(room.hits.filter(hit => hit.src.cause === 'cross').length, n, 'recall or expiry removes the crossing');
}
{
	const { room, h, run } = oneCast('smith', { back: 1, barb: 1 }, [[70, 0], [0, 85], [-88, 0]]);
	livingDash(room, h);
	run(3);
	const hits = room.hits.filter(hit => hit.src.cause === 'return');
	assert.ok(countFx(room, 'collapse') >= 1, 'distinguish the full returning area from a line');
	assert.deepEqual(hits.map(hit => hit.e.id).sort(), [1, 2, 3], 'the returning hammer collapses across the full area');
}
{
	const tracks = [];
	Math.random = () => 0.99;
	for (const homing of [0, 1, 2]) {
		const { h, run, e, room } = oneCast('ranger', { homing }, [[220, 0]]);
		assert.equal(e.hp, e.maxHp, 'knives cannot hit a distant target at spawn');
		assert.equal(h.livePaths.length, 3);
		e.y = 95;
		run(1);
		tracks.push(frames(room, 'knife').at(-1)[6]);
		run(30);
		assert.equal(h.livePaths.length, 0);
		assert.equal(room.hits.length, homing ? 3 : 0);
	}
	Math.random = originalRandom;
	assert.ok(tracks[2] > tracks[1] && tracks[1] > tracks[0], 'each homing copy turns harder after launch');
}
{
	const { room, run } = oneCast('witch', { shards: 1, ricochet: 1 }, [[70, -12]]);
	// One shard strikes two neighbours on the short straight reflected leg.
	// An unmodified spark may turn towards the nearer one again, without
	// dealing a second hit. Only the additional homing card skips both.
	const angle = 0.02, ux = Math.cos(angle), uy = Math.sin(angle);
	for (const [id, along, side] of [[2, 81, -7], [3, 80, 8]]) {
		room.enemies.push({ id, x: 70 + along * ux - side * uy, y: -12 + along * uy + side * ux, r: 12, hp: 10000, maxHp: 10000 });
	}
	const shown = [];
	for (const steps of [2,3,3]) {
		run(steps);
		shown.push(...frames(room, 'shard'));
		room.fx = [];
	}
	const exit = shown.find(f => f[3] === 146 && f[4] === -10);
	assert.ok(exit && exit[6] < -19, 'native spark keeps its original reflected turn');
}

try {
	Math.random = () => .99;
	for (const hero in HEROES) {
		const { range, kind } = geometry(hero);
		for (const [id, [x, y]] of Object.entries(formationTips)) {
			const results = [];
			for (const n of [1, 2]) {
				const { room, run, e, h } = oneCast(hero, { [id]: n, heat: 1 }, [[x * range, y * range]]);
				run(40);
				const strikes = room.hits.filter(hit => hit.src.cause === kind);
				assert.ok(strikes.length, hero + ' ' + id + ' native damage');
				assert.ok(room.hits.some(hit => hit.src.cause === 'burn' || hit.src.cause === 'ignite'), hero + ' ' + id + ' on-hit');
				// Travelling blades may stop at first contact with the target's edge.
				const tolerance = kind === 'knife' || kind === 'spark' ? 27 : 2;
				assert.ok(frames(room, kind).some(f => Math.hypot(f[5]-e.x, f[6]-e.y) < tolerance), hero + ' ' + id + ' tip');
				if (hero === 'smith') assert.ok(frames(room,'aftershock').length > 1);
				if (hero === 'alchemist') assert.ok(h.liveWater.some(z => Math.hypot(z.a.x-e.x,z.a.y-e.y)<2));
				results.push(strikes.reduce((sum, hit) => sum + hit.damage, 0));
			}
			assert.ok(results[1] > results[0], hero + ' ' + id + ' repeat');
		}
	}
} finally { Math.random = originalRandom; }
{
	const { room, run } = oneCast('herald', { scissors: 1, cross: 1, thread: 1, back: 1 }, [[168,0]]);
	run(25);
	assert.ok(room.hits.some(hit => hit.src.cause === 'cross'), 'scissors cross over a target');
	assert.ok(frames(room,'thread').some(f => f[4] > 0 && f[6] < 0));
	assert.equal(countFx(room,'return'), 3);
}
{
	const { room, run } = oneCast('herald', { fork: 1, echo: 1, wings: 11, rear: 1 }, []);
	run(25);
	assert.equal(countFx(room,'beam'), 9, 'two 3-way fans plus three independent strikes');
}
{
	const { h, room, run } = battle('herald',{windmill: 1, cascade: 1},[]);
	h.liveAim = {x:0,y:-1};
	run(1);
	h.liveAim = null;
	h.x = 80;
	run(25);
	const rows = frames(room,'beam');
	assert.equal(rows.length, 8);
	assert.equal(new Set(rows.filter(f=>f[5]!==0).map(f=>f[10])).size,4,'sequential diagonal sweep');
	assert.deepEqual(rows.filter(f=>f[5]===0 && f[6]!==-420).map(f=>f.slice(3,7)),
		[[0,0,0,-168],[0,-168,0,-336],[0,-336,0,-504]], 'the cascade keeps its launch position and aim');
}
console.log('PASS six formations, eight native weapons, repeat strength, status effects and interactions');

// A fixed stroke has no player aim. If its jump target dies while the
// blade pauses, it must finish the short jump, never start a fresh cast.
{
	const {room, h, run} = oneCast('ranger',{cascade:1,jump:1,homing:1},[[170,0],[450,0]]);
	for (let i=0;i<12 && !h.livePaths.some(p=>p.patternRange && p.to?.id);i++) run(1);
	assert(h.livePaths.some(p=>p.patternRange && p.to?.id === 1));
	room.enemies[0].dead = true;
	run(55);
	assert.equal(h.livePaths.length,0);
	assert.ok(room.fx.filter(e=>e[0]==='living').every(e=>e.slice(3,9).every(Number.isFinite)));
}

{
	// Both ingredients are one application per contact. Secondary hits
	// share the same volley, while another caster or volley starts fresh.
	Math.random=()=>.99;
	try {
		const {room,root,path,e,h}=direct({poison:3,vitriol:6});
		e.boss=e.finLord=true;
		for(let i=0;i<4;i++) contact(i===3?{...path,limited:true}:path,e);
		const dots=h.liveMarks.get(e).dots;
		assert.equal(dots.length,8);
		for(const j of [0,1]) {
			assert(Math.abs(dots[4+j].damage/dots[j].damage-.5)<1e-8);
			assert(Math.abs(dots[6+j].damage/dots[j].damage-.4)<1e-8);
		}
		const burst=room.hits.filter(hit=>hit.src.cause==='toxin');
		assert(Math.abs(burst[6].damage/burst[0].damage-.4)<1e-8);
		contact({...path,root:{room,h,g:root.g,b:root.b,at:0,targets:new Set(),damage:0}},e);
		assert.equal(dots[8].damage,dots[0].damage);
		const regular=direct({poison:3,vitriol:6});
		regular.e.boss=true;
		for(let i=0;i<4;i++) contact(i===3?{...regular.path,limited:true}:regular.path,regular.e);
		const ordinary=regular.h.liveMarks.get(regular.e).dots;
		assert.equal(ordinary[6].damage,ordinary[0].damage);
	} finally { Math.random=originalRandom; }
	console.log('PASS Lord repeat poison versus poison on regular bosses and a fresh volley');
}
