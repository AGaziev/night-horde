import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { Room } from './game.js';
import { AIRBORNE, LANDING_RADIUS } from './evolution-moment.js';
import { evolutionCards, evolutionPairs } from '../public/shared/evolutions.js';
import { HEROES } from '../public/shared/content.js';
import { drawEvolutionLanding, drawFlightLight, flightHeight } from '../public/js/evo-sprites.js';
import { tickArsenal } from './arsenal-combat.js';
import { hold } from './evo-puppet.js';
import { dashRefusal } from './mobility.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';

const hooks = registerHooks({ resolve(id, context, next) {
	return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
} });
const { Renderer } = await import('../public/js/render.js');
const { Game, lerpEnemy } = await import('../public/js/game.js');
const { EvolutionPanel } = await import('../public/js/evolution-moment.js');
hooks.deregister();

function battle(n, mode = 'lunch') {
	const packets = [];
	const room = new Room('EVOL', (pid, msg, json) => {
		if (pid === 1) packets.push(json ? JSON.parse(json) : structuredClone(msg));
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode(mode);
	for (const [i, hero] of Object.keys(HEROES).slice(0, n).entries()) room.addPlayer(i + 1, hero, hero);
	assert(room.start());
	const heroes = [...room.heroes.values()];
	for (const h of heroes) room.handle(h.pid, { t: 'evolution-ready' });
	return { room, heroes, packets };
}

function milestone(room, at) {
	room.time = at - 1 / 30;
	room.tick(1 / 30);
}
function pick(room, h, i) { room.handle(h.pid, { t: 'evolution-pick', id: h.flight.id, i }); }

for (const mode of ['lunch', 'night']) for (const size of [1, 4, 8]) {
	test(mode + ', героев ' + size + ' — четыре общие отметки, очередь и выбор каждого', () => {
		const { room, heroes } = battle(size, mode);
		for (const h of heroes) for (let i = 0; i < 5; i++) room.addXp(h, room.xpNeed(h));
		const clock = mode === 'night' ? 1.5 : 1;
		for (const at of [60, 180, 300, 420]) {
			const hands = heroes.map(h => h.smithyChoice);
			milestone(room, at * clock);
			assert.equal(room.state, 'play');
			for (const [i, h] of heroes.entries()) {
				assert.equal(h.st, AIRBORNE);
				assert.equal(h.flight.until, at * clock + 10);
				const choice = h.flight.options[Math.min(i % 3, h.flight.options.length - 1)];
				assert(evolutionPairs(h.hero).some(pair => pair.includes(choice)));
				const id = h.flight.id;
				room.handle(h.pid, { t: 'smithy', id: hands[i].id, i: 0 });
				pick(room, h, h.flight.options.indexOf(choice));
				room.handle(h.pid, { t: 'evolution-pick', id, i: 0 });
				assert.equal(h.arsenal[choice], 1);
				assert.equal(h.st, 0);
				assert.deepEqual(h.smithyChoice.options, hands[i].options);
				assert.notEqual(h.smithyChoice.id, hands[i].id);
			}
		}
		for (const h of heroes) {
			assert.equal(h.smithy.items.filter(id => evolutionCards[id]).length, 4);
			assert.equal(h.smithy.stage, 0);
			for (let i = 0; i < 5; i++) {
				assert(h.smithyChoice.options.every(id => !evolutionCards[id]));
				room.handle(h.pid, { t: 'smithy', id: h.smithyChoice.id, i: 0 });
			}
			assert.equal(h.smithy.stage, 5);
			assert.equal(h.smithyChoice, null);
		}
	});
}

test('десять секунд над толпой, выстрел проходит насквозь, замах босса заканчивается', () => {
	const { room, heroes: [h] } = battle(1);
	h.hp -= 15;
	const hp = h.hp;
	h.dash = { x: 1, y: 0, left: .1 };
	h.trap = { at: 59, x: h.x, y: h.y };
	const gun = room.spawnEnemy('gunner', [h], 1, [h.x + 150, h.y]);
	gun.bs = 'wind'; gun.bt = gun.windT = .15;
	const brood = room.spawnEnemy('brood', [h], 1, [h.x + 200, h.y]);
	brood.bs = 'call'; brood.bt = brood.windT = .15; brood.tx = h.x + 300; brood.ty = h.y;
	const originalIds = new Set(room.enemies.map(e => e.id));
	const ghoul = room.spawnEnemy('ghoul', [h], 1, [h.x, h.y]);
	milestone(room, 60);
	const spot = [h.x, h.y];
	assert.equal(h.trap, null);
	assert.equal(h.dash, null);
	assert(dashRefusal(room, h));
	room.onPos(1, { x: h.x + 150, y: h.y });
	const chosen = h.flight.options[2];
	room.handle(1, { t: 'evolution-focus', id: h.flight.id, i: 2 });
	for (let i = 1; i < 300; i++) {
		room.tick(1 / 30);
		assert.equal(h.hp, hp);
		assert.deepEqual([h.x, h.y], spot);
		assert.equal(h.st, AIRBORNE);
	}
	assert.notEqual(gun.bs, 'wind');
	assert.notEqual(brood.bs, 'call');
	assert(room.enemies.some(e => !originalIds.has(e.id) && Math.abs(Math.hypot(e.x - brood.tx, e.y - brood.ty) - brood.def.call.ring) < 1));
	assert.deepEqual([ghoul.x, ghoul.y], spot);
	room.tick(1 / 30);
	assert.equal(h.st, 0);
	assert.equal(h.arsenal[chosen], 1);
	assert(Math.hypot(ghoul.x - h.x, ghoul.y - h.y) > LANDING_RADIUS - 10);
});

test('напарник, упавший и отключившийся сохраняют личные сроки', () => {
	const { room, heroes: [h, down, mate, off], packets } = battle(4);
	room.downHero(down, 'test');
	down.rev = 40;
	milestone(room, 60);
	assert.equal(down.flight, undefined);
	const foe = room.spawnEnemy('ghoul', [mate], 1, [mate.x + 100, mate.y]);
	pick(room, mate, 0);
	const d = Math.hypot(mate.x - foe.x, mate.y - foe.y);
	room.tick(1 / 30);
	assert(Math.hypot(mate.x - foe.x, mate.y - foe.y) < d);
	assert.equal(down.st, 1);
	const selected = off.flight.options[1];
	room.handle(off.pid, { t: 'evolution-focus', id: off.flight.id, i: 1 });
	room.setOffline(off.pid, true);
	assert.equal(off.st, 1);
	assert.equal(off.arsenal[selected], 1);
	room.manualRevive(down, [mate]);
	room.tick(1 / 30);
	assert.equal(down.st, AIRBORNE);
	assert(down.flight.until > h.flight.until);
	room.resync(h.pid);
	assert.equal(packets.findLast(m => m.t === 'smithy').flight.id, h.flight.id);
});

test('последнее соединение замораживает срок, опоздавший начинает со следующей отметки', () => {
	const { room, heroes: [h] } = battle(1);
	milestone(room, 60);
	room.setOffline(1, true);
	room.tick(1);
	assert.equal(room.time, 60);
	room.setOffline(1, false);
	assert.equal(h.flight.until, 70);
	pick(room, h, 0);
	room.time = 80;
	assert.equal(room.beginLateJoin(2, 'Страж', 'knight', null, 'late'), null);
	const late = room.heroes.get(2);
	room.handle(2, { t: 'evolution-ready' });
	room.tick(1 / 30);
	assert(!late.flight);
	milestone(room, 180);
	assert.equal(late.flight.until, 190);
});

test('ключ, дельта, край цели, превращение и гибель, взгляд союзника, повтор пакета', () => {
	const { room, heroes: [h, mate], packets } = battle(4);
	const game = new Game({ send() {} }), decoder = new SnapshotDecoder();
	game.me = mate.pid;
	game.begin(room.startMsg());
	const feed = () => {
		room.snapshot();
		const wire = packets.at(-1), decoded = decoder.decode(wire);
		assert(decoded);
		game.onSnapshot(decoded);
		return wire;
	};
	h.x = 99990;
	room.time = 59.9;
	feed();
	room.onPos(h.pid, { x: 100020, y: h.y });
	assert.equal(h.x, 100000);
	mate.x = 99989;
	milestone(room, 60);
	pick(room, mate, 0);
	tickArsenal(room, 1 / 30);
	const edge = room.spawnEnemy('brute', [h], 1, [h.x - LANDING_RADIUS - 4, h.y]);
	const immune = room.spawnEnemy('gunner', [h], 1, [h.x - 15, h.y]);
	immune.immuneT = 80;
	const doomed = room.spawnEnemy('ghoul', [h], 1, [h.x - 10, h.y]);
	const gold = room.spawnEnemy('ghoul', [h], 1, [h.x - 20, h.y]);
	const owned = room.spawnEnemy('ghoul', [mate], 1, [h.x - 30, h.y]);
	const lost = room.spawnEnemy('bat', [h], 1, [h.x - 5, h.y]);
	room.needKey.add(1);
	assert.equal(feed().K, 1);
	const before = game.latest();
	room.time = 60.05;
	assert(hold(room, mate, owned, 'test', 1));
	gold.goldFrom = room.time; gold.goldUntil = 80;
	pick(room, h, 0);
	assert.equal(room.landingPushes.some(j => j[0] === edge.id), true);
	assert.equal(room.landingPushes.some(j => [immune.id, gold.id, owned.id].includes(j[0])), false);
	assert.equal(immune.x, 99985);
	room.hurtEnemy(doomed, doomed.hp + 100, mate, { weapon: 'bolt', tags: [], raw: true });
	assert(doomed.dead);
	lost.x -= 5000;
	room.time = 60.1;
	const delta = feed();
	assert(!delta.K);
	const after = game.latest(), i = after.eIdx.get(edge.id);
	const translations = [];
	const canvas = { globalAlpha: 1, save() {}, restore() {}, rotate() {}, drawImage() {},
		translate(x, y) { translations.push([x, y]); } };
	const renderer = Object.assign(Object.create(Renderer.prototype), { tmp: {}, visible: x => x > 99980,
		sprites: { get: id => ({ img: id, cw: 64, ch: 64 }) } });
	for (const tm of [60.04, 60.05, 60.1]) {
		game.view = { a: before, b: after, tm, t: (tm - 60) * 10, et: (tm - 60) * 10 };
		game.applyEffects();
		translations.length = 0;
		renderer.drawEvolutionLights(canvas, game);
		assert.equal(translations.length, tm < 60.05 ? 3 : 0);
		if (translations.length) assert.equal(translations[0][0], 100000);
		const p = lerpEnemy(game.view, i, {});
		assert.equal(p.x, tm < 60.05 ? before.e[before.eIdx.get(edge.id) + 2] : Math.round(edge.x));
	}
	assert(!after.eIdx.has(doomed.id) && !after.eIdx.has(lost.id));
	assert.equal(after.flights.find(f => f[0] === h.pid)[2], 60.05);
	assert.equal(decoder.decode(delta), null);
});

test('прежняя вкладка сохраняет обычную выдачу и заканчивает Обед', () => {
	const room = new Room('OLD', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.setMode('lunch'); room.addPlayer(1, 'Страж', 'knight'); room.start();
	const h = room.heroes.get(1);
	milestone(room, 60);
	assert.equal(h.flight, undefined);
	milestone(room, 600);
	assert.equal(room.state, 'over');
});

test('кольцо удерживает героя в полёте, поставленное оружие отзывается', () => {
	const { room, heroes } = battle(8);
	for (const h of heroes) h.arsenalState = { evo: { placed: true } };
	milestone(room, 60);
	for (const h of heroes) assert.equal(h.arsenalState, null);
	const [h] = heroes;
	room.startFinale(heroes);
	const f = room.fin;
	h.x = f.cx + f.r + 100;
	room.finaleWall();
	assert(h.x < f.cx + f.r && h.x > f.cx);
	pick(room, h, 0);
	assert.equal(h.flightPose[3], h.x);
});

test('без PNG земли запасной рисунок совпадает с тактом и полным радиусом толчка', () => {
	const drawn = [], requested = [];
	const ctx = { save() {}, restore() {}, translate() {}, globalAlpha: 1, drawImage(...args) { drawn.push(args); } };
	const sprites = { get(id) {
		requested.push(id);
		return id === 'evo_herald_dust' ? { img: 'dust', frames: 1, cw: 64, ch: 64 } : null;
	} };
	const flights = [[1, 60, 65, 20, 10, LANDING_RADIUS]];
	for (const tm of [64.999, 65, 66]) drawEvolutionLanding(ctx, sprites, flights, tm);
	assert.deepEqual(requested, ['evolution_earth', 'evo_herald_dust']);
	assert.equal(drawn.length, 1);
	assert.equal(drawn[0][0], 'dust');
	assert.equal(drawn[0][7], LANDING_RADIUS * 2);
});

test('взлёт сохраняет столб и два луча при недоступных листах', () => {
	const drawn = [];
	const ctx = { save() {}, restore() {}, rotate() {}, translate() {}, globalAlpha: 1,
		drawImage(img, sx, sy, sw, sh, x, y, width, height) { drawn.push({ img, width, height }); } };
	const available = new Set(['evo_smith_flame', 'evo_stormcaller_spark']);
	const sprites = { get(id) { return available.has(id) ? { img: id, cw: 64, ch: 64 } : null; } };
	assert.equal(flightHeight(0), 0);
	const lift = flightHeight(.4);
	for (const side of [-1, 1]) {
		drawn.length = 0;
		drawFlightLight(ctx, sprites, 30, 40, lift, .4, 36, 40 - lift, side);
		assert.deepEqual(drawn.map(d => d.img), ['evo_smith_flame', 'evo_stormcaller_spark', 'evo_stormcaller_spark']);
		assert(drawn[0].height >= lift && lift >= 130);
		assert(drawn.slice(1).every(d => d.width > 100));
	}
});

test('три заранее загруженных фильма, таймер, мышь, стрелки, цифры и пробел', () => {
	class Element {
		style = {};
		children = [];
		attrs = {};
		hidden = true;
		append(...nodes) { this.children.push(...nodes); }
		replaceChildren() { this.children = []; }
		setAttribute(name, val) { this.attrs[name] = val; }
		removeAttribute(name) { delete this[name]; }
		focus() { this.onfocus?.(); }
		contains() { return false; }
		load() { this.loaded = true; }
		play() { this.playing = true; return Promise.resolve(); }
		pause() { this.playing = false; }
	}
	const elements = new Map(), sent = [];
	const panel = new EvolutionPanel({ createElement: () => new Element(), getElementById(id) {
		if (!elements.has(id)) elements.set(id, new Element());
		return elements.get(id);
	} }, msg => sent.push(msg));
	panel.prepare('knight');
	const options = evolutionPairs('knight').map(([root]) => root);
	for (const id of options) {
		const v = panel.videos.get(id);
		assert(v.loaded && v.loop && v.muted && v.playsInline);
		assert.equal(v.src, '/reels/' + id + '.mp4');
	}
	panel.sync({ nextFlight: 60 }, 10);
	assert.equal(panel.next.textContent, 'Эволюция в 1:00');
	const flight = { id: 'one', index: 0, until: 70, options };
	panel.sync({ flight }, 60);
	assert.equal(panel.list.children.length, 3);
	assert.equal(panel.clock.textContent, '10 с');
	for (const v of panel.videos.values()) assert(v.playing);
	assert(panel.key({ code: 'ArrowUp' }));
	assert.equal(sent.at(-1).i, 2);
	assert(panel.key({ code: 'Space' }));
	assert.deepEqual(sent.at(-1), { t: 'evolution-pick', i: 2, id: 'one' });
	panel.list.children[0].onpointerenter();
	panel.list.children[0].onclick();
	assert.equal(sent.at(-1).i, 0);
	for (let i = 1; i <= 3; i++) {
		assert(panel.key({ code: 'Digit' + i }));
		assert.equal(sent.at(-1).i, i - 1);
	}
	panel.sync({ flight }, 69.8);
	assert.equal(panel.clock.textContent, '1 с');
	panel.sync({ nextFlight: 180 }, 70);
	assert(panel.panel.hidden);
	for (const v of panel.videos.values()) assert(!v.playing);
});
