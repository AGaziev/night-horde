import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { specs } from '../public/shared/arsenal.js';
import { Room } from './game.js';
import { smithyTick } from './smithy.js';

const hooks = registerHooks({ resolve(name, ctx, next) {
	return next(name.startsWith('/shared/') ? new URL('../public' + name, import.meta.url).href : name, ctx);
} });
const { Game, E_STRIDE } = await import('../public/js/game.js');
const { Net } = await import('../public/js/net.js');
const { SnapshotDecoder } = await import('../public/js/snapshot-codec.js');
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();

function field(rank, me = 1) {
	const wire = [];
	const r = new Room('GRZA', (pid, m, json) => {
		if (pid === me && m.t === 's') wire.push(json);
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	r.addPlayer(1, 'Гроза', 'stormcaller');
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
		const w = h.weapons.get('lightning');
		w.t = 0;
		r.updateWeapon(h, 'lightning', w, 1 / 30);
	};
	r.fx.length = 0;
	return { r, h, foes, wire, fire };
}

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
	game.view.tm = 10.0999; game.applyEffects();
	assert.equal(game.zaps.length, 0);
	game.view.tm = 10.1; game.applyEffects();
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
	net.receive(packet); game.applyEffects();
	assert.equal(game.zaps.length, confirmed.length + 1);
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
