import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { specs } from '../public/shared/arsenal.js';
import { tickArsenal } from './arsenal-combat.js';
import { Room } from './game.js';
import { enemyFrame } from './test-enemy-frame.js';
import { tickBossFields } from './boss-items.js';
import { smithyTick } from './smithy.js';

const hooks = registerHooks({ resolve(name, ctx, next) {
	return next(name.startsWith('/shared/') ? new URL('../public' + name, import.meta.url).href : name, ctx);
} });
const { Game, E_STRIDE } = await import('../public/js/game.js');
const { Net } = await import('../public/js/net.js');
const { SnapshotDecoder } = await import('../public/js/snapshot-codec.js');
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();

function field(rank, me = 1, hero = 'stormcaller') {
	const wire = [];
	const r = new Room('GRZA', (pid, m, json) => {
		if (pid === me && m.t === 's') wire.push(json);
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.addPlayer(1, 'Герой', hero);
	r.addPlayer(2, 'Страж', 'knight');
	r.handle(1, {t: 'weapon-paths', enabled: true});
	assert(r.start());
	const h = r.heroes.get(1);
	for (const level of [2, 4, 7].slice(0,rank)) {
		r.time += 2; smithyTick(r);
		while (h.level < level) r.addXp(h, r.xpNeed(h));
		const hand = h.smithyChoice;
		const i = hand.options.findIndex(key => key.startsWith('chainStorm:'));
		r.handle(1, { t: 'smithy', id: hand.id, i });
	}
	const foes = Array.from({ length: 9 }, (_, i) => {
		const e = r.spawnEnemy('ghoul', [h], 1, [h.x + 65 + i * 51, 0]);
		e.hp = e.maxHp = i ? 10000 : 20000;
		return e;
	});
	r.rebuildGrid();
	const fire = () => {
		const w = h.weapons.get(h.startWeapon);
		w.t = 0;
		r.updateWeapon(h, h.startWeapon, w, 1 / 30);
	};
	r.fx.length = 0;
	return { r, h, foes, wire, fire };
}

test('Костяная труба выбирает цели за пределами исходной Цепной грозы', () => {
	const { r, h, foes, fire } = field(3);
	for (const e of foes.slice(7)) e.x = h.x - 100;
	r.rebuildGrid();
	h.bossItems.ids.push('pipes');
	h.bossItems.pipes = 5;
	fire();
	const zaps = r.fx.filter(f => f[0] === 'zap');
	const chain = zaps.filter(f => f.length >= 9).map(f => [f[3], f[4]]);
	const copies = zaps.filter(f => f.length === 6);
	assert.equal(chain.length, 7);
	assert.ok(copies.length);
	for (const f of copies) assert.ok(!chain.some(([x,y]) => x === f[3] && y === f[4]));
});

test('Первый удар после реального выбора бьёт 3, 5, 7 целей. Вершина повторяет 70% урона по тем же семи', () => {
	for (const rank of [0,1,2,3]) {
		const { r, h, foes, fire } = field(rank), before = foes.map(e => e.hp);
		h.mods.critChance = 0;
		fire();
		const damage = foes.map((e, i) => before[i] - e.hp), struck = damage.filter(n => n > 0);
		assert.equal(struck.length, [3,5,7,7][rank]);
		const bolts = r.fx.filter(f => f[0] === 'zap');
		assert.equal(bolts.length, struck.length);
		if (rank) assert(bolts.every(f => f[5] === h.pid && f[8] === 1));
		r.fx.length = 0;
		r.time += .27; r.updateTimers();
		const second = r.fx.filter(f => f[0] === 'zap');
		assert.equal(second.length, rank === 3 ? 7 : 0);
		if (rank === 3) {
			assert.deepEqual(second[0].slice(1,3), bolts.at(-1).slice(3,5));
			for (let i=0; i<7; i++) {
				assert.equal(second[i][7], bolts[i][7]);
				assert(Math.abs(before[i] - foes[i].hp - damage[i] * 1.7) < 1e-8);
			}
		}
	}
});

test('Повтор пропускает погибшего, неуязвимого и новую цель, пережившие получают свой удар', () => {
	const { r, foes, fire } = field(3);
	foes[2].hp = 1;
	foes[4].immuneT = r.time + 8;
	fire();
	const first = r.fx.filter(f => f[0] === 'zap');
	assert(foes[2].dead && first.some(f => f[7] === foes[2].id));
	assert(!first.some(f => f[7] === foes[4].id));
	foes[0].immuneT = r.time + 8;
	r.fx.length = 0; r.time += .27; r.updateTimers();
	const second = r.fx.filter(f => f[0] === 'zap');
	assert.deepEqual(second.map(f => f[7]), first.map(f => f[7]).filter(id => id !== foes[0].id && id !== foes[2].id));
});

function connect(r, me) {
	const net = Object.assign(Object.create(Net.prototype), { outbox: [], handlers: new Map(), snapDec: new SnapshotDecoder() });
	net.resetSnapshots();
	const game = new Game(net);
	game.me = me; game.begin(r.startMsg());
	net.on('s', m => game.onSnapshot(m));
	return { game, net };
}

for (const me of [1,2]) for (const key of [false,true]) test('Очередь снимков, камера '+me+', '+(key?'ключ':'дельта'), () => {
	const { r, h, foes, fire, wire } = field(2, me);
	const { game, net } = connect(r, me);
	const origin = h.x;
	h.x = 99998;
	r.heroes.get(2).x = 99900;
	for (const e of foes) e.x = h.x - (e.x - origin);
	r.rebuildGrid();
	r.time = 10; r.snapshot(); net.receive(wire.at(-1));
	const prev = game.latest();
	// В одном пакете есть добитая цель, изменившийся вид, уход с края,
	// иммунный крупный враг и чужой разряд, заработанный отдельно.
	r.time = 10.035;
	foes[1].hp = 1;
	foes[3].boss = true; foes[3].immuneT = 99; foes[3].r = 75;
	fire();
	const confirmed = r.fx.filter(f => f[0] === 'zap');
	assert(!confirmed.some(f => f[7] === foes[3].id));
	assert(confirmed.some(f => f[7] === foes[5].id));
	assert(confirmed.some(f => f[7] === foes[1].id));
	const struck = foes[2];
	struck.goldUntil = 30;
	foes[5].x -= 2000;
	r.hurtEnemy(foes[8], 5, r.heroes.get(2), r.srcOf('whip'));
	assert(!confirmed.some(f => f[7] === foes[8].id));
	r.fx.push(['zap', 0, 0, 20, 20, 2]);
	r.onPos(1, { x: h.x + 15, y: h.y, fx: 1, fy: 0 });
	assert.equal(h.x, 100000);
	if (key) r.needKey.add(me);
	r.time = 10.1; r.snapshot();
	const packet = wire.at(-1);
	assert.equal(JSON.parse(packet).K === 1, key);
	net.receive(packet);
	const snap = game.latest();
	assert(snap.beforeBreakEnemies.some((v,i) => i % E_STRIDE === 0 && v === foes[1].id));
	const oldState = prev.e[prev.eIdx.get(struck.id) + 5];
	assert.equal(snap.beforeBreakEnemies[snap.eIdx.get(struck.id) + 5], oldState);
	assert.notEqual(snap.e[snap.eIdx.get(struck.id) + 5], oldState);
	const before = enemyFrame(Renderer, game, prev, snap, 10.0999);
	assert.ok(before.standing.has(foes[1].id));
	assert.deepEqual([game.zaps.length, game.numbers.length, game.enemyFalls.length], [0,0,0]);
	const frame = enemyFrame(Renderer, game, prev, snap, 10.1);
	assert.ok(!frame.standing.has(foes[1].id) && frame.images.includes('fall_ghoul'));
	assert.ok(game.numbers.length > 0);
	assert.deepEqual(game.enemyFalls.map(f => f.id), [foes[1].id]);
	const links = game.zaps.filter(z => z.born !== undefined);
	assert.equal(links.length, confirmed.length);
	for (const [i,z] of links.entries()) {
		assert.deepEqual(z.pts, confirmed[i].slice(1,5));
		assert.equal(z.by, h.pid);
		assert(Math.abs(z.t - .065) < 1e-8);
	}
	const strokes = [];
	const ctx = { save(){}, restore(){}, translate(){}, rotate(){}, beginPath(){}, moveTo(){}, lineTo(){}, stroke(){strokes.push(this.strokeStyle);} };
	Renderer.prototype.drawChainStorm.call({ sprites:{ get:()=>null } },ctx,game);
	assert.equal(strokes.length, confirmed.length, 'Каждое звено видно при заблокированном листе');
	assert.equal(links[0].branch, false);
	assert(links.slice(1).every(z => z.branch), 'Перескоки тоньше ствола');
	net.receive(packet); game.applyEffects();
	assert.equal(game.zaps.length, confirmed.length + 1);
	game.view.tm = 10.44;
	game.updateEffects(.34);
	assert.equal(game.zaps.length, confirmed.length, 'Весь путь ещё светится, старый разряд уже погас');
	game.view.tm = 10.53;
	game.updateEffects(.09);
	assert.equal(game.zaps.length, 0);
});

test('В восьмёрке повтор через раз скрыт, каждый из семи получает оба удара', () => {
	const { r, h, foes, fire } = field(3);
	for (let pid=3; pid<=8; pid++) assert.equal(r.beginLateJoin(pid, 'Союзник', 'witch'), null);
	h.mods.critChance = 0;
	for (let i=0; i<2; i++) {
		fire(); const hp = foes.map(e=>e.hp);
		r.fx.length = 0; r.time += .27; r.updateTimers();
		const repeat = r.fx.filter(e => e[0] === 'zap');
		assert.equal(repeat.length,7);
		assert(repeat.every(e => !!(e[8]&4) === !!i));
		assert.equal(foes.filter((e,j)=>e.hp<hp[j]).length,7);
	}
});

test('Край крупной цели за пределом захвата не получает сигнал, убитые одним ударом остаются привязаны к координатам контакта', () => {
	const { r, h, foes, fire, wire } = field(1);
	const { game, net } = connect(r, 2);
	for (const e of foes) e.dead = true;
	const boss = foes[0]; boss.dead = false; boss.boss = true; boss.r = 90;
	boss.x = h.x + specs(h.hero, {}).range + boss.r / 2; r.rebuildGrid();
	fire(); assert(!r.fx.some(ev=>ev[0]==='zap'));
	for (const [i,e] of foes.entries()) {
		e.dead = false; e.boss = false;
		e.hp = 1; e.x = h.x+70+45*i;
	}
	r.rebuildGrid(); r.time = 10; r.snapshot(); net.receive(wire.at(-1));
	r.time = 10.035; fire();
	const hits = r.fx.filter(ev=>ev[0]==='zap');
	assert.equal(hits.length,5);
	assert(hits.every(f=>foes.find(e=>e.id===f[7]).dead));
	r.time = 10.1; r.snapshot(); net.receive(wire.at(-1));
	const snap = game.latest();
	for (const f of hits) {
		assert(!snap.eIdx.has(f[7]));
		assert(snap.beforeBreakEnemies.some((id,i) => i % E_STRIDE === 0 && id === f[7]));
	}
	game.view.tm = 10.099; game.applyEffects(); assert.equal(game.zaps.length, 0);
	game.view.tm = 10.1; game.applyEffects();
	assert.deepEqual(game.zaps.map(z => z.pts), hits.map(f => f.slice(1,5)));
});

test('Стволы делят до двенадцати разных тел, гром гремит до шести раз и дважды задевает одно тело', () => {
	for (const [forkedStorm, trunks] of [[1, 2], [2, 3], [3, 5]]) {
		const { r, h, foes, fire } = field(2);
		Object.assign(h.smithy.paths, { forkedStorm, thunderclap: 2 });
		for (let i = 0; i < 21; i++) {
			const a = i * 2 * Math.PI / 21;
			r.spawnEnemy('brute', [h], 5, [h.x + 95 * Math.cos(a), h.y + 95 * Math.sin(a)]);
		}
		r.rebuildGrid();
		foes[0].immuneT = r.time + 30;
		fire();
		const links = r.fx.filter(ev => ev[0] === 'zap' && ev[5] === h.pid);
		assert.equal(links.length, 12);
		assert.equal(new Set(links.map(ev => ev[7])).size, 12);
		assert.equal(links.filter(ev => ev[1] === Math.round(h.x) && ev[2] === Math.round(h.y)).length, trunks);
		const claps = links.filter(ev => ev[9]);
		assert.equal(claps.length, Math.min(6, trunks * 2));
		const victims = claps.flatMap(ev => ev[10]);
		assert(!victims.includes(foes[0].id));
		for (const id of new Set(victims)) assert(victims.filter(other => other === id).length <= 2);
	}
});

for (const camera of [1, 2]) for (const key of [false, true]) {
	test('Раскат через снимки, камера ' + camera + ', ' + (key ? 'ключ' : 'дельта'), () => {
		const { r, h, foes, fire, wire } = field(0, camera), { game, net } = connect(r, camera);
		h.smithy.paths.thunderclap = 3;
		foes[3].x = foes[1].x; foes[3].y = foes[1].y + 51;
		foes[3].hp = 1;
		r.rebuildGrid();
		r.time = 10; r.snapshot(); net.receive(wire.at(-1));
		r.time = 10.035; fire();
		const claps = r.fx.filter(ev => ev[0] === 'zap' && ev[9]);
		assert.equal(claps.length, 3);
		assert(foes[3].dead);
		const fall = r.fx.find(f => f[0] === 'die' && f[1] === Math.round(foes[3].x) && f[2] === Math.round(foes[3].y));
		assert.deepEqual(fall.slice(4), [0, 127], 'Падение направлено от центра раската к телу');
		if (key) r.needKey.add(camera);
		r.time = 10.1; r.snapshot(); net.receive(wire.at(-1));
		game.view.tm = 10.0999; game.applyEffects();
		assert.equal(game.zaps.length, 0);
		game.view.tm = 10.1; game.applyEffects();
		assert.deepEqual(game.zaps.map(z => z.thunder), claps.map(f => f[9]));
		assert(game.zaps.every(z => Math.abs(z.t - .065) < 1e-8));
		const calls = [], ctx = { save(){}, restore(){}, translate(){}, rotate(){}, drawImage(img){calls.push(img);} };
		const fallback = { img: 'стопа', cw: 64, ch: 64, frames: 4 };
		const sprites = { get: id => id === 'path_thunder' ? null : id === 'evo_stormcaller_foot' ? fallback : { ...fallback, img: 'жила' } };
		Renderer.prototype.drawChainStorm.call({ sprites }, ctx, game);
		assert.equal(calls.filter(img => img === 'стопа').length, 3);
		net.receive(wire.at(-1)); game.applyEffects(); assert.equal(game.zaps.length, 3);
	});
}

for (const attack of ['stormcaller', 'smith', 'herald', 'longChain']) for (const me of [1, 2]) for (const key of [false, true]) {
	test('Подтверждённые контакты ' + attack + ', камера ' + me + ', ' + (key ? 'ключ' : 'дельта'), () => {
		const hero = attack === 'longChain' ? 'smith' : attack;
		const { r, h, foes, fire, wire } = field(0, me, hero), { game, net } = connect(r, me);
		h.x = 99998; h.y = 0;
		r.heroes.get(2).x = 99960;
		for (const [i, e] of foes.entries()) {
			e.x = h.x - [24, 57, 90, 130, 180, 230, 280, 340, 680][i];
			e.y = 0;
			e.speed = 0;
		}
		const [dying, changed, immune] = foes;
		immune.boss = true; immune.immuneT = 30; immune.r = 50;
		dying.hp = 1;
		r.rebuildGrid();
		r.time = 9.90;
		let before = 10;
		if (hero === 'stormcaller') {
			h.arsenal = { stormcallerPet: 1 };
			h.smithy.paths.stormcallerPet = 1;
			tickArsenal(r, 1 / 30);
			Object.assign(h.arsenalState.stormcallerPet, { mode: 1, x: dying.x, y: dying.y, goal: dying, left: 3, n: 6, next: 10.02 });
		} else if (hero === 'herald') {
			// До 10.0 колокол успевает опуститься, фронт ещё не дошёл до первого тела.
			r.time = 10 - .13 - (24 - dying.r - 1) / 465;
			h.smithy.paths.greatBell = 1;
			fire();
		} else if (attack === 'longChain') {
			h.smithy.paths.longChain = 3;
			for (const e of foes.slice(3)) e.y = 140;
			r.rebuildGrid();
			dying.hp = dying.maxHp;
			fire();
			const q = h.arsenalState.evo[0];
			before = Math.floor((q.at + q.out + .23) * 100) / 100;
			while (r.time + 1/30 < before) {
				r.time += 1/30;
				tickArsenal(r, 1/30);
			}
			dying.hp = 1;
			r.fx.length = 0;
		} else h.smithy.paths.heavyHammer = 1;
		r.time = before;
		r.snapshot(); net.receive(wire.at(-1));
		const previous = game.latest(), oldHealth = previous.e[previous.eIdx.get(changed.id) + 4];
		if (attack === 'smith') fire();
		for (let i = 1; i <= 3; i++) {
			r.time = before + i / 30;
			if (attack === 'longChain') r.moveEnemies(1/30, [...r.heroes.values()]);
			tickArsenal(r, 1 / 30);
		}
		assert(dying.dead && changed.hp < changed.maxHp, 'одна цель погибла, вторая получила урон');
		assert.equal(immune.hp, immune.maxHp);
		if (attack === 'longChain') {
			assert(changed.chain && Math.abs(changed.y) > changed.r);
			assert(!immune.chain && !dying.chain);
		}
		const ids = hero === 'herald' ? h.arsenalState.evo.waves.flatMap(q => (q.hits ?? []).map(hit => hit[3])) :
			hero === 'smith' ? r.fx.filter(f => f[0] === 'forgefx' && f[2] === 1).map(f => f[5]) :
			r.fx.filter(f => f[0] === 'pathContact').flatMap(f => f[4]);
		assert(ids.includes(changed.id) && ids.includes(dying.id));
		assert(!ids.includes(immune.id));
		const outside = foes.at(-1);
		r.hurtEnemy(outside, 2, r.heroes.get(2), r.srcOf('whip'));
		assert(!ids.includes(outside.id));
		changed.goldUntil = 30;
		r.onPos(1,{x:100012,y:0,fx:1,fy:0});
		assert.equal(h.x,100000);
		if (me === 2) changed.x -= 2200;
		if (key) r.needKey.add(me);
		r.snapshot();
		const packet = wire.at(-1);
		assert.equal(JSON.parse(packet).K === 1,key);
		net.receive(packet);
		const current = game.latest(), rows = current.beforeBreakEnemies;
		const stale = rows.findIndex((x,i) => i % E_STRIDE === 0 && x === changed.id);
		assert(stale >= 0);
		assert.equal(rows[stale+4],oldHealth);
		assert(rows.some((x,i) => i % E_STRIDE === 0 && x === dying.id));
		const beforeFrame = enemyFrame(Renderer, game, previous, current, current.tm - .0001);
		assert(!current.applied && beforeFrame.standing.has(dying.id));
		assert.deepEqual([game.numbers.length, game.enemyFalls.length], [0,0]);
		const frame = enemyFrame(Renderer, game, previous, current, current.tm);
		assert(current.applied && !frame.standing.has(dying.id) && frame.images.includes('fall_ghoul'));
		assert.ok(game.numbers.length > 0);
		assert.deepEqual(game.enemyFalls.map(f => f.id), [dying.id]);
		if (hero !== 'herald') {
			const flash = game.forgeFx.get(1).find(f => f.data[0] === (hero === 'smith' ? 1 : 71));
			assert(flash.start < current.tm && flash.start > previous.tm);
		}
		const count = game.forgeFx.get(1)?.length ?? 0;
		net.receive(packet); game.applyEffects();
		assert.equal(game.forgeFx.get(1)?.length ?? 0,count);
	});
}

test('Снимок сохраняет все контакты Раската и передаёт только связанные с ними самоцветы', () => {
	const { r, h, foes, fire, wire } = field(0);
	h.bossItems.ids.push('lamp');
	h.smithy.paths.thunderclap = 3;
	const extra = foes[3], unrelated = foes.at(-1);
	extra.x = foes[1].x;
	extra.y = foes[1].y + 51;
	extra.hp = unrelated.hp = 1;
	r.rebuildGrid();
	fire();
	r.hurtEnemy(unrelated, 5, r.heroes.get(2), r.srcOf('whip'));
	const zaps = r.fx.filter(f => f[0] === 'zap');
	const geometry = zaps.map(f => f.slice(0, 10));
	const contacts = new Set(zaps.flatMap(f => [f[7], ...f[10]]));
	assert.ok(contacts.has(extra.id) && !contacts.has(unrelated.id));
	assert.ok(zaps.some(f => f[10].includes(f[7])));
	// У взмаха Рыцаря в том же поле стоит дальность. Совпадение с ID не делает его ударом молота.
	const swing = ['forgefx', 2, 1, 100, 0, unrelated.id, 1, 0, 0, 0];
	r.fx.push(swing);
	r.snapshot();
	const decoded = new SnapshotDecoder().decode(JSON.parse(wire.at(-1)));
	assert.deepEqual(decoded.bossItems[h.pid].ids, ['lamp']);
	const game = new Game({});
	game.begin(r.startMsg());
	game.effect(swing, decoded);
	assert.equal(game.forgeFx.get(2).at(-1).start, decoded.tm);
	const hits = decoded.fx.filter(f => f[0] === 'zap');
	assert.deepEqual(hits.map(f => f.slice(0, 10)), geometry);
	const sent = hits.flatMap(f => [f[7], ...(f[10] ?? [])]);
	assert.deepEqual(new Set(sent), contacts);
	assert.equal(sent.length, contacts.size);
	assert.deepEqual(decoded.stormDrops.filter((_, i) => i % 2 === 0), [extra.id]);
});

for (const camera of [1, 2]) for (const key of [false, true]) {
	test('Два ствола сходятся на последней доступной цели · камера ' + camera + ' · ключ ' + key, () => {
		const { r, h, foes, fire, wire } = field(0, camera);
		const { game, net } = connect(r, camera);
		h.smithy.paths.forkedStorm = 2;
		h.mods.critChance = 0;
		for (const foe of foes.slice(2)) foe.dead = true;
		r.time = 10;
		fire();
		assert.ok(r.fx.filter(ev => ev[0] === 'zap').every(ev => !(ev[8] & 8)));
		r.snapshot(); net.receive(wire.at(-1));
		game.view.tm = 10; game.applyEffects();
		foes[1].immuneT = 20;
		foes[0].hp = 1;
		r.time = 10.035;
		fire();
		assert.ok(foes[0].dead);
		const [zap] = r.fx.filter(ev => ev[0] === 'zap');
		assert.equal(zap[7], foes[0].id);
		if (key) r.needKey.add(camera);
		r.time = 10.1; r.snapshot(); net.receive(wire.at(-1));
		game.view.tm = 10.099; game.applyEffects();
		assert.ok(!game.zaps.some(z => z.focused));
		game.view.tm = 10.1; game.applyEffects();
		net.receive(wire.at(-1)); game.applyEffects();
		const focused = game.zaps.filter(z => z.focused);
		assert.equal(focused.length, 1);
		assert.deepEqual(focused[0].pts, zap.slice(1, 5));
		assert.equal(focused[0].by, h.pid);
		assert.ok(Math.abs(focused[0].t - .065) < 1e-8);
		const widths = [];
		const ctx = { save(){}, restore(){}, translate(){}, rotate(){}, beginPath(){}, moveTo(){}, lineTo(){}, stroke(){widths.push(this.lineWidth);} };
		Renderer.prototype.drawChainStorm.call({ sprites: { get: () => null } }, ctx, { ...game, zaps: focused });
		assert.deepEqual(widths, [10]);
	});
}

for (const camera of [1, 2]) for (const key of [false, true]) {
	test('Подтверждённое эхо по боссу в очереди снимков · камера ' + camera + ' · ключ ' + key, () => {
		const { r, h, foes, wire, fire } = field(0, camera, 'herald');
		const { game, net } = connect(r, camera);
		h.smithy.paths.bellEcho = 3;
		h.x = 99998;
		r.heroes.get(2).x = 99970;
		for (const e of foes) e.dead = true;
		r.time = 10;
		const boss = r.spawnEnemy('ram', [h], 1, [h.x - 50, h.y]);
		r.rebuildGrid();
		fire();
		let echo;
		for (let i = 0; i < 30 && !echo; i++) {
			r.time += 1/30;
			tickArsenal(r, 1/30);
			echo = h.arsenalState.evo.waves.find(q => q.soloBoss);
		}
		assert.equal(echo?.soloBoss, boss);
		const waves = () => game.latest().pMap.get(h.pid)[16][8][1];
		const start = Math.round(echo.start * 100);
		r.time = echo.start - .03;
		r.snapshot(); net.receive(wire.at(-1));
		assert.ok(!waves().some(w => w[4] === 4 && w[2] === start));
		boss.hp = 1;
		r.time = echo.start + .01;
		tickArsenal(r, 1/30);
		assert.ok(boss.dead);
		r.onPos(1, {x:100016,y:h.y,fx:1,fy:0});
		assert.equal(h.x, 100000);
		r.time += .06;
		if (key) r.needKey.add(camera);
		r.snapshot();
		const packet = wire.at(-1);
		net.receive(packet);
		const snap = game.latest();
		assert.ok(!snap.eIdx.has(boss.id));
		const replies = waves().filter(w => w[4] === 4 && w[2] === start);
		assert.equal(replies.length, 1);
		assert.deepEqual(replies[0][5], [[Math.round(boss.x), Math.round(boss.y), Math.round((echo.start + .01) * 100), boss.id]]);
		game.view.tm = snap.tm - .0001; game.applyEffects();
		assert.ok(!snap.applied);
		game.view.tm = snap.tm; game.applyEffects();
		assert.ok(snap.applied);
		const count = game.snaps.length;
		net.receive(packet); game.applyEffects();
		assert.equal(game.snaps.length, count);
	});
}

test('Свободные стволы возвращают часть урона одинокому рядовому на каждой ступени', () => {
	for (const rank of [1, 2, 3]) {
		const { r, h, foes, fire } = field(0);
		h.smithy.paths.forkedStorm = rank;
		h.mods.critChance = 0;
		const target = foes[0];
		fire();
		const split = target.maxHp - target.hp;
		assert.ok(split > 0);
		for (const other of foes.slice(1)) other.immuneT = r.time + 5;
		const hp = target.hp;
		fire();
		const solo = hp - target.hp;
		assert.ok(solo > split && solo < split * [0,2,3,5][rank]);
	}
});

for (const [hero, path] of [['smith', 'heavyHammer'], ['stormcaller', 'chainStorm'], ['herald', 'greatBell']]) {
	test('Личина · ' + path + ' · смертельное число копии между снимками', () => {
		const { r, h, foes, fire, wire } = field(0, 2, hero);
		const { game, net } = connect(r, 2);
		h.smithy.paths[path] = 2;
		h.bossItems.ids = ['face'];
		h.mods.critChance = 0;
		r.time = 10;
		fire();
		for (let i=1; i<45; i++) {
			r.time = 10 + i/30;
			tickArsenal(r, 1/30);
		}
		const [dead, neighbour] = foes;
		dead.hp = 1;
		neighbour.x = dead.x + 1;
		r.rebuildGrid();
		r.snapshot(); net.receive(wire.at(-1));
		const previous = game.latest();
		game.view.tm = previous.tm; game.applyEffects();
		const numbers = game.numbers.length;
		r.time = 11.5;
		tickBossFields(r, 1/30);
		for (let i=0; i<=5; i++) {
			r.time = 11.5 + i/30;
			tickArsenal(r, 1/30);
		}
		const hit = r.fx.find(ev => ev[0] === 'hit' && ev[7] === 'face' && ev[1] === Math.round(dead.x));
		assert.ok(hit && dead.dead && !neighbour.dead);
		const at = hit[6];
		r.time = 11.7;
		r.snapshot(); net.receive(wire.at(-1));
		const snap = game.latest();
		const before = enemyFrame(Renderer, game, previous, snap, at - .001);
		assert.ok(before.standing.has(dead.id));
		assert.equal(game.numbers.length, numbers);
		const frame = enemyFrame(Renderer, game, previous, snap, at);
		assert.ok(!frame.standing.has(dead.id) && frame.standing.has(neighbour.id));
		assert.ok(frame.images.includes('fall_ghoul') && !frame.images.includes('ghoul'));
		assert.ok(game.numbers.length > numbers);
		assert.deepEqual(game.enemyFalls.map(f => [f.id, f.born]), [[dead.id, at]]);
	});
}
