import { disableEvents } from './test-support/events.js';
// #391: one hero — one player in the room, in the lobby and in the run.
// node server/unique-heroes-test.js
import assert from 'node:assert/strict';
import { Hub, Room } from './game.js';
import { HEROES, MAX_PLAYERS, START_HEROES } from '../public/shared/content.js';
import { HORDE_MAX_HEROES } from '../public/shared/horde-content.js';

const ALL = Object.keys(HEROES);
const to = (sent, pid, t) => sent.filter(([p, m]) => p === pid && m.t === t).map(([, m]) => m);
const last = (sent, pid, t) => to(sent, pid, t).at(-1);

function hub(n) {
	const sent = [];
	const h = new Hub((pid, msg) => sent.push([pid, msg]));
	h.onRunEnd = () => new Map();
	for (let i = 1; i <= n; i++) h.addPlayer(i, 'Игрок' + i, 'u' + i);
	return { hub: h, sent };
}
const heroesOf = (room) => [...room.members.values()].filter((m) => m.role !== 'director').map((m) => m.hero);
const unique = (list) => new Set(list).size === list.length;

// --- 1. race: two players press the same free hero at once — the first wins, the second is refused ---
{
	const { hub: h, sent } = hub(2);
	h.handle(1, { t: 'create', hero: 'knight', heroes: ALL });
	const room = h.players.get(1).room;
	h.handle(2, { t: 'join', code: room.code, hero: 'witch', heroes: ALL });
	sent.length = 0;
	h.handle(1, { t: 'hero', hero: 'ranger' });
	h.handle(2, { t: 'hero', hero: 'ranger' });
	assert.equal(room.members.get(1).hero, 'ranger', 'the first request takes the hero');
	assert.equal(room.members.get(2).hero, 'witch', 'the second keeps his hero');
	assert.match(last(sent, 2, 'err').msg, /Следопыт уже в отряде: его взял Игрок1/);
	const lobby = last(sent, 2, 'lobby');
	assert.equal(lobby.players.find((p) => p.pid === 1).hero, 'ranger', 'the refused player sees who took the hero');
	assert.equal(to(sent, 1, 'err').length, 0);
	// The holder may «re-pick» his own hero.
	h.handle(1, { t: 'hero', hero: 'ranger' });
	assert.equal(to(sent, 1, 'err').length, 0);
}

// --- 2. a hero is freed when the holder changes it or leaves ---
{
	const { hub: h, sent } = hub(3);
	h.handle(1, { t: 'create', hero: 'knight', heroes: ALL });
	const room = h.players.get(1).room;
	h.handle(2, { t: 'join', code: room.code, hero: 'witch', heroes: ALL });
	h.handle(3, { t: 'join', code: room.code, hero: 'ranger', heroes: ALL });
	h.handle(1, { t: 'hero', hero: 'smith' });
	h.handle(2, { t: 'hero', hero: 'knight' });
	assert.equal(room.members.get(2).hero, 'knight', 'a changed hero is free at once');
	sent.length = 0;
	h.handle(3, { t: 'leave' });
	h.handle(1, { t: 'hero', hero: 'ranger' });
	assert.equal(room.members.get(1).hero, 'ranger', 'the hero of a player who left is free');
	assert.equal(to(sent, 1, 'err').length, 0);
}

// --- 3. joining the lobby with a taken hero: the server gives a free open one ---
{
	const { hub: h, sent } = hub(3);
	h.handle(1, { t: 'create', hero: 'knight', heroes: ALL });
	const room = h.players.get(1).room;
	h.handle(2, { t: 'join', code: room.code, hero: 'knight', heroes: ALL });
	assert.notEqual(room.members.get(2).hero, 'knight');
	h.handle(3, { t: 'join', code: room.code, hero: 'knight', heroes: ['knight', 'witch', 'alchemist'] });
	assert.ok(START_HEROES.includes(room.members.get(3).hero) && room.members.get(3).hero !== 'knight', 'an own free hero first');
	assert.equal(room.members.get(3).loan, false);
	assert.ok(unique(heroesOf(room)), `no twins in the lobby: ${heroesOf(room)}`);
	assert.equal(to(sent, 2, 'err').length + to(sent, 3, 'err').length, 0, 'entering is not refused');
}

// --- 4. invariant: there are at least as many heroes as seats, so a free hero always exists ---
assert.ok(ALL.length >= MAX_PLAYERS, `heroes ${ALL.length} < seats ${MAX_PLAYERS}: «Герой на одну ночь» would run dry`);
assert.ok(ALL.length >= HORDE_MAX_HEROES);

// --- 5. «Герой на одну ночь»: a newcomer whose three start heroes are held borrows a free locked one ---
{
	const { hub: h, sent } = hub(4);
	h.handle(1, { t: 'create', hero: 'knight', heroes: ALL });
	const room = h.players.get(1).room;
	h.handle(2, { t: 'join', code: room.code, hero: 'witch', heroes: ALL });
	h.handle(3, { t: 'join', code: room.code, hero: 'alchemist', heroes: ALL });
	sent.length = 0;
	h.handle(4, { t: 'join', code: room.code, hero: 'knight', heroes: START_HEROES });
	const m = room.members.get(4);
	assert.ok(!START_HEROES.includes(m.hero), `a borrowed hero: ${m.hero}`);
	assert.equal(m.loan, true);
	assert.ok(unique(heroesOf(room)));
	const swap = last(sent, 4, 'hero-swap');
	assert.deepEqual(swap, { t: 'hero-swap', want: 'knight', hero: m.hero, loan: true }, 'he learns what he got');
	assert.equal(last(sent, 4, 'lobby').players.find((p) => p.pid === 4).loan, true, 'the lobby labels the loan');
	// He may pick another locked free hero for the night, but not a held one.
	const other = ALL.find((id) => !heroesOf(room).includes(id) && !START_HEROES.includes(id));
	h.handle(4, { t: 'hero', hero: other });
	assert.equal(m.hero, other);
	assert.equal(m.loan, true);
	// His own hero is freed: he keeps the loan, but other locked heroes are closed again; his own one is open.
	h.handle(2, { t: 'hero', hero: 'ranger' });
	const third = ALL.find((id) => !heroesOf(room).includes(id) && !START_HEROES.includes(id));
	sent.length = 0;
	h.handle(4, { t: 'hero', hero: third });
	assert.equal(m.hero, other, 'with an own hero free the other locked ones are closed');
	assert.equal(last(sent, 4, 'err').msg, 'Этот герой ещё не открыт');
	h.handle(4, { t: 'hero', hero: 'witch' });
	assert.equal(m.hero, 'witch');
	assert.equal(m.loan, false, 'back on an own hero');
	// The run counts in full: the results carry the label only.
	room.members.get(4).hero = other; room.members.get(4).loan = true; room.members.get(2).hero = 'witch';
	room.start();
	assert.ok(unique([...room.heroes.values()].map((x) => x.hero)), 'no twins in the run');
	room.finish(false, 0, 'wipe');
	const st = last(sent, 4, 'over').stats.find((x) => x.pid === 4);
	assert.equal(st.loan, true);
	assert.ok(st.ach, 'a borrowed hero still feeds the totals and unlock counters');
}

// --- 6. a latecomer gets only a hero nobody in the run holds (a drafting latecomer included) ---
{
	const { hub: h, sent } = hub(4);
	h.handle(1, { t: 'create', mode: 'night', hero: 'knight', heroes: ALL });
	const room = h.players.get(1).room;
	h.handle(2, { t: 'join', code: room.code, hero: 'witch', heroes: ALL });
	room.start();
	room.enemies.length = 0;
	disableEvents(room);
	room.spawn = () => {};
	room.time = 200;
	for (const x of room.heroes.values()) x.level = 10;
	sent.length = 0;
	h.handle(3, { t: 'join', code: room.code, hero: 'witch', heroes: ALL });
	assert.equal(to(sent, 3, 'err').length, 0, 'the latecomer is let in');
	assert.ok(room.lateDrafts.has(3), 'drafting');
	const late = last(sent, 3, 'late');
	assert.notEqual(late.hero, 'witch', 'not the hero an ally holds');
	assert.equal(late.hero, room.members.get(3).hero);
	assert.equal(last(sent, 3, 'hero-swap').want, 'witch');
	// A second latecomer while the first is still drafting does not get the drafter's hero either.
	h.handle(4, { t: 'join', code: room.code, hero: late.hero, heroes: START_HEROES });
	const m4 = room.members.get(4);
	assert.ok(![...room.heroes.values()].some((x) => x.hero === m4.hero) && m4.hero !== late.hero, `free: ${m4.hero}`);
	assert.equal(m4.loan, true, 'his start heroes are held: knight, witch and the drafter\'s alchemist');
	assert.equal(last(sent, 4, 'late').loan, true);
	assert.ok(unique(heroesOf(room)), `no twins among run and drafts: ${heroesOf(room)}`);
}

// --- 7. eight players: eight different heroes; guests with every hero open ---
{
	const { hub: h } = hub(MAX_PLAYERS);
	h.handle(1, { t: 'create', hero: 'knight', heroes: ALL });
	const room = h.players.get(1).room;
	for (let pid = 2; pid <= MAX_PLAYERS; pid++) h.handle(pid, { t: 'join', code: room.code, hero: 'knight', heroes: pid % 2 ? ALL : START_HEROES });
	assert.equal(room.size, MAX_PLAYERS);
	assert.ok(unique(heroesOf(room)), `eight different heroes: ${heroesOf(room)}`);
	room.start();
	assert.equal(new Set([...room.heroes.values()].map((x) => x.hero)).size, MAX_PLAYERS);
}

// --- 8. the Horde: the director holds no hero; a director who becomes a hero gets a free one ---
{
	const room = new Room('HRD1', () => {});
	room.addPlayer(1, 'Полководец', 'ranger', new Set(ALL), 'h1');
	room.addPlayer(2, 'Два', 'witch', new Set(ALL), 'h2');
	assert.equal(room.setRuleset('horde'), null);
	assert.equal(room.directorPid, 1);
	room.handle(2, { t: 'hero', hero: 'ranger' });
	assert.equal(room.members.get(2).hero, 'ranger', 'the director\'s old hero is free in the Horde');
	assert.equal(room.setRole(1, 'hero'), null);
	assert.notEqual(room.members.get(1).hero, 'ranger', 'the hero keeps his hero, the former director gets another');
	assert.ok(unique(heroesOf(room)));
	// Back to the director and to PvE: the former director becomes a hero without a twin.
	assert.equal(room.setRole(1, 'director'), null);
	room.members.get(1).hero = 'ranger';
	assert.equal(room.setRuleset('pve'), null);
	assert.equal(room.members.get(2).hero, 'ranger');
	assert.notEqual(room.members.get(1).hero, 'ranger');
	assert.ok(unique(heroesOf(room)));
}

// --- 9. the list of open heroes comes after entering (a portal user's object read later) ---
{
	const room = new Room('LATEU', () => {});
	room.addPlayer(1, 'Один', 'knight', new Set(ALL), 'a');
	room.addPlayer(2, 'Два', 'spearmaiden', null, 'b');
	assert.equal(room.members.get(2).hero, 'spearmaiden', 'no list yet: any free hero');
	room.handle(2, { t: 'heroes', heroes: START_HEROES });
	assert.ok(START_HEROES.includes(room.members.get(2).hero), 'his own free hero once the list is known');
	assert.equal(room.members.get(2).loan, false);
	// A borrowed hero stays when a new list arrives (e.g. a hero opened at the end of a run).
	room.addPlayer(3, 'Три', 'witch', new Set(ALL), 'c');
	room.addPlayer(4, 'Четыре', 'alchemist', new Set(ALL), 'd');
	const borrowed = room.members.get(2);
	room.setHero(borrowed, 'ranger');
	borrowed.unlocked = new Set(START_HEROES);
	borrowed.loan = true;
	room.removePlayer(4);
	room.handle(2, { t: 'heroes', heroes: START_HEROES });
	assert.equal(borrowed.hero, 'ranger', 'the loan is not taken away when an own hero is free again');
	assert.equal(borrowed.loan, true);
}

// --- 10. a hero for one night lasts one run: after the run the borrower gets his own hero back if it is free ---
{
	const { hub: h, sent } = hub(4);
	h.handle(1, { t: 'create', hero: 'knight', heroes: ALL });
	const room = h.players.get(1).room;
	h.handle(2, { t: 'join', code: room.code, hero: 'witch', heroes: ALL });
	h.handle(3, { t: 'join', code: room.code, hero: 'alchemist', heroes: ALL });
	h.handle(4, { t: 'join', code: room.code, hero: 'knight', heroes: START_HEROES });
	const m = room.members.get(4), borrowed = m.hero;
	assert.equal(m.loan, true);
	// Before the first start the loan stays even when an own hero frees up.
	h.handle(3, { t: 'hero', hero: 'smith' });
	assert.equal(m.hero, borrowed);
	h.handle(3, { t: 'hero', hero: 'alchemist' });
	room.start();
	room.finish(false, 0, 'wipe');
	for (const pid of [2, 3]) h.handle(pid, { t: 'leave' });
	assert.equal(m.loan, true, 'the results still show the night\'s hero');
	const m4 = m;
	sent.length = 0;
	h.handle(1, { t: 'again' });
	assert.equal(room.state, 'lobby');
	assert.ok(START_HEROES.includes(m4.hero) && m4.hero !== 'knight', `own hero back: ${m4.hero}`);
	assert.equal(m4.loan, false);
	assert.equal(last(sent, 4, 'lobby').players.find((p) => p.pid === 4).loan, false);
	room.start();
	assert.equal(room.heroes.get(4).hero, m4.hero, 'the second run starts on the own hero');
	// The shortage is still on after «Снова»: the borrower keeps the night's hero.
	const r2 = hub(4);
	r2.hub.handle(1, { t: 'create', hero: 'knight', heroes: ALL });
	const room2 = r2.hub.players.get(1).room;
	r2.hub.handle(2, { t: 'join', code: room2.code, hero: 'witch', heroes: ALL });
	r2.hub.handle(3, { t: 'join', code: room2.code, hero: 'alchemist', heroes: ALL });
	r2.hub.handle(4, { t: 'join', code: room2.code, hero: 'knight', heroes: START_HEROES });
	const kept = room2.members.get(4).hero;
	room2.start(); room2.finish(false, 0, 'wipe');
	r2.hub.handle(1, { t: 'again' });
	assert.equal(room2.members.get(4).hero, kept);
	assert.equal(room2.members.get(4).loan, true);
}

// --- 11. two borrowers: one's return frees the other's own hero; both are back on own heroes for the next run ---
{
	const { hub: h, sent } = hub(4);
	h.handle(1, { t: 'create', hero: 'knight', heroes: ALL });
	const room = h.players.get(1).room;
	h.handle(2, { t: 'join', code: room.code, hero: 'witch', heroes: ALL });
	// Зоя (pid 3, first in the room order) owns only Звонарь; Яша (pid 4) owns only Кузнец and borrows Звонарь.
	h.handle(3, { t: 'join', code: room.code, hero: 'herald', heroes: ['herald'] });
	h.handle(4, { t: 'join', code: room.code, hero: 'smith', heroes: ['smith'] });
	const zoya = room.members.get(3), yasha = room.members.get(4);
	// The shortage set up by hand: the host on Кузнец, Яша on Звонарь for the night, Зоя on Следопыт for the night.
	room.setHero(yasha, 'herald');
	room.setHero(room.members.get(1), 'smith');
	room.setHero(zoya, 'ranger');
	assert.equal(zoya.loan, true); assert.equal(yasha.loan, true);
	assert.ok(unique(heroesOf(room)));
	room.start();
	room.finish(false, 0, 'wipe');
	h.handle(1, { t: 'leave' }); // Кузнец is free now; Звонарь is still Яша's borrowed hero
	sent.length = 0;
	h.handle(2, { t: 'again' });
	assert.equal(room.state, 'lobby');
	assert.equal(yasha.hero, 'smith'); assert.equal(yasha.loan, false);
	assert.equal(zoya.hero, 'herald', 'Яша\'s return freed Звонарь: Зоя gets her own hero too');
	assert.equal(zoya.loan, false);
	room.start();
	assert.equal(room.heroes.get(3).hero, 'herald');
	assert.equal(room.heroes.get(4).hero, 'smith');
}

console.log('unique heroes: ok');
