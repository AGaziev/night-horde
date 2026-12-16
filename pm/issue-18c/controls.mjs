// Short fixtures only. Never run outside the series clock.
import assert from 'node:assert/strict';
import { Room } from '../../app/server/game.js';
import { runStore } from '../../app/server/runlog.js';
import { seedHistory } from '../issue-18b/policy.mjs';
import { OfferWindow } from './window.mjs';

const p = globalThis.probe18;
seedHistory(runStore);
function start(mode = 'lunch') {
	const r = new Room('CTRL', () => {});
	r.setMode(mode);
	r.setMap('field');
	for (const i of [1,2]) r.addPlayer(i, 'Guard', i === 1 ? 'knight' : 'ranger', null, 'sim' + i);
	r.start();
	p.bind(r);
	const h = r.heroes.get(1);
	h.level = 8;
	h.xp = 0;
	return [r, h];
}
const weapon = id => ({ id, kind: 'weapon', level: 1 });
function draw(r, h, expected, id = 'bomb', value = .49, calls = 1) {
	const out = [weapon(id)], used = new Set(['weapon' + id]);
	let count = 0;
	r.preferNovelWeapons(h, out, used, [weapon('prism')], () => { count++; return value; });
	assert.equal(count, calls);
	assert.equal(out[0].id, expected);
	assert.deepEqual([...used], ['weapon' + expected]);
	return out[0];
}
function publish(r, h, cards, spin = false) {
	h.offer = cards;
	h.offerSpin = spin;
	r.sendOffer(h);
}
const [r,h] = start();
draw(r, h, 'bomb', 'bomb', .50);
// Place the repeated card at the actual slot overwritten by makeChoices.
// The remaining v65 filters, rarity and publication run unchanged.
function fixed(room, hero, reason) {
	const rotate = room.preferNovelWeapons;
	hero.hp = reason === 'heal' ? 1 : hero.maxHp;
	hero.mods.fortune = reason === 'forge' ? 30 : -1;
	hero.offerRelics = reason === 'item' ? ['horn'] : null;
	room.preferNovelWeapons = (player, out) => {
		out.splice(0, out.length, weapon('whip'), weapon('orbit'), weapon('bomb'));
		rotate(player, out, new Set(out.map(c => 'weapon'+c.id)), [weapon('prism')], () => .49);
		assert.equal(out[2].id, 'prism');
	};
	try { return room.makeChoices(hero, true); }
	finally { room.preferNovelWeapons = rotate; }
}
const healed = fixed(r,h,'heal');
assert.equal(healed[2].kind, 'heal');
publish(r,h,healed);
assert.equal(p.spent.size, 0);
r.nextOffer(h);
const chest = fixed(r,h,'spin');
publish(r,h,chest,true);
assert.equal(chest[2].from, 0);
assert.deepEqual([...p.spent.get('sim1')], ['bomb']);
assert.equal(p.open(h), false);
r.resync(1);
r.handle(1,{ t: 'skip', offerEpoch: h.offerEpoch });
assert.ok(!h.offer);
r.resync(1);
draw(r,h,'bomb');
draw(r,h,'bomb');
assert.equal(p.trace.events.filter(e => e.debit).length, 1);
assert.equal(p.trace.events.filter(e => e.type === 'reveal').length, 0);
assert.equal(p.trace.events.filter(e => e.prevent).length, 2);
console.log(JSON.stringify({ chain: p.trace.events }));
draw(r,h,'prism','frost');
const second = r.heroes.get(2);
second.recent = new Set(['bomb']);
draw(r,second,'prism');
for (const k of [8970,8999,9000,9001]) {
	r.time = k/30;
	draw(r,h,k < 9000 ? 'bomb' : 'prism');
}
for (const reason of ['item','forge']) {
	const [room, hero] = start();
	const cards = fixed(room,hero,reason);
	assert.equal(cards[2].id, reason === 'item' ? 'horn' : 'forge');
	publish(room,hero,cards);
	assert.equal(p.spent.size, 0);
	assert.ok(p.trace.events.some(e => e.reason === reason));
}
// Exercise #464 itself. Two offers with a vacancy, once with a duplicate
// alternative, once with a surviving alternative moved into the vacancy.
for (const duplicate of [true,false]) {
	const [room,hero] = start();
	hero.weapons.get('whip').lvl = 4;
	const kept = weapon(duplicate ? 'prism' : 'orbit');
	publish(room,hero,[kept,weapon('whip')],true);
	const instance = p.tag(kept).id;
	room.makeChoices = () => {
		hero.offerSpin = false;
		const replacement = draw(room,hero,'prism');
		return [replacement,weapon('lightning')];
	};
	room.legendaryReforge(hero,'caravan');
	assert.equal(p.tag(hero.offer[0]).id,instance);
	assert.equal(hero.offer[1].id,duplicate ? 'lightning' : 'prism');
	assert.equal(!!p.spent.get('sim1')?.has('bomb'),!duplicate);
}
const firstEvent = p.trace.events.length;
const [fresh,guard] = start();
const lost = draw(fresh,guard,'prism');
publish(fresh,guard,[{...lost}]); // unrelated instance with the same ID
assert.equal(p.spent.size,0);
const alt = draw(fresh,guard,'prism');
publish(fresh,guard,[weapon('whip'),p.copy(alt,{...alt})],true);
fresh.resync(1);
fresh.time = 18/30;
p.open(guard);
fresh.resync(1);
p.open(guard);
const resyncEvents = p.trace.events.slice(firstEvent);
assert.equal(resyncEvents.filter(e => e.type === 'reveal' && e.pid === 1).length,1);
assert.deepEqual(resyncEvents.filter(e => e.debit).map(e => e.slot),[1]);
draw(fresh,guard,'bomb');
fresh.start();
draw(fresh,fresh.heroes.get(1),'prism');
for (const kind of ['daily','horde','late','empty','guest','night']) {
	const [room,hero] = start(kind === 'night' ? 'night' : 'lunch');
	if (kind === 'daily') room.daily = {mods:{}};
	if (kind === 'horde') room.ruleset = 'horde';
	if (kind === 'late') hero.lateJoin = true;
	if (kind === 'guest') room.members.get(1).uid = null;
	if (kind === 'empty') hero.recent.clear();
	if (['daily','horde','guest'].includes(kind)) hero.recent = room.recentWeapons(room.members.get(1));
	if (kind === 'late') hero.recent = new Set();
	const active = kind === 'night';
	for (let n=0; n<2; n++) publish(room,hero,[draw(room,hero,active?'prism':'bomb','bomb',.49,+active)]);
	assert.ok(!p.spent.get('sim1')?.size);
}
function prefix(arm) {
	const [room,hero] = start();
	p.arm = arm;
	const random = Math.random;
	let state = 1234;
	const draws = [];
	Math.random = () => {
		state = (Math.imul(1664525,state)+1013904223) >>> 0;
		draws.push(state);
		return state / 2**32;
	};
	const cards = [];
	try {
		for (let i=0; i<32; i++) cards.push(room.makeChoices(hero));
		return {cards,draws};
	} finally { Math.random = random; }
}
assert.deepEqual(prefix('B'),prefix('C'));
const ui = new OfferWindow();
const opened = [];
ui.show({choices:[weapon('bomb'),weapon('frost')],spin:1},8980);
for (let k=8980; k<=9016; k++) ui.advance(k,false,(_,i) => { opened[i] ??= k; });
assert.deepEqual(opened,[8998,9016]);
console.log('K10 OK');
