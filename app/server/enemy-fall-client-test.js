import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import { icefortressTick } from './duo-wave1.js';
import { Room } from './game.js';
import { packFx } from './snapshot-codec.js';
import { PROTO, SnapshotDecoder, unpackFx } from '../public/js/snapshot-codec.js';
import { DUOS, ENEMIES, ENEMY_TYPES, orbitAngle, ST } from '../public/shared/content.js';

const hooks = registerHooks({
	resolve(id, context, next) {
		return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
	},
});
const { Game } = await import('../public/js/game.js');
const { Renderer } = await import('../public/js/render.js');
hooks.deregister();

const atlas = JSON.parse(readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));
const regular = ENEMY_TYPES.filter(type => !ENEMIES[type].boss && !ENEMIES[type].special);
const snapshot = { p: [[1, -40, 0], [2, 40, 0]] };

function draw(game, camX = 0) {
	const renderer = Object.assign(Object.create(Renderer.prototype), {
		vx0: camX - 700, vx1: camX + 700, vy0: -420, vy1: 420,
		sprites: { get(id) {
			const m = atlas[id];
			return m && { img: id, flip: id + '-left', cw: m.cell[0], ch: m.cell[1],
				ax: m.anchor[0], ay: m.anchor[1], fps: m.fps, frames: m.frames, walk: m.frames };
		} },
	});
	const images = [];
	const ctx = { globalAlpha: 1, drawImage(...args) { images.push({ args, alpha: this.globalAlpha }); } };
	renderer.drawEnemyFalls(ctx, game, 1);
	assert.equal(ctx.globalAlpha, 1);
	return images;
}

for (const mode of ['full', 'lite']) {
	test(mode + ' · три фазы одного вида видны с обоих мест в отряде', () => {
		for (const type of regular) {
			for (const me of [1, 2]) {
				const g = new Game({});
				g.me = me;
				g.setVisual({ effects: mode, numbers: 'off' });
				g.effect(['die', -30, 7, ENEMY_TYPES.indexOf(type), 1, 0], snapshot);
				assert.deepEqual([g.particles.length, g.rings.length], [0, 0]);
				const m = atlas['fall_' + type];
				for (const [dt, frame] of [[0,3],[.065,0],[.075,1],[.12,2]]) {
					g.updateEffects(dt);
					const images = draw(g), image = images[0];
					assert.deepEqual(image.args.slice(0, 5), ['fall_' + type + '-left', frame * m.cell[0], 0, ...m.cell]);
					if (frame === 3) {
						assert.equal(image.args[5] + m.anchor[0] / 2, -30);
						assert.equal(image.args[6] + m.anchor[1] / 2, 7 + ENEMIES[type].r * .85);
					} else {
						assert.ok(image.args[5] + m.anchor[0] / 2 > -30);
						assert.ok(mode === 'lite' ? images.length === 1 : images.length >= 3);
					}
					if (frame === 2) assert.ok(image.alpha > 0 && image.alpha < 1);
				}
				g.updateEffects(.075);
				assert.deepEqual(draw(g), []);
			}
		}
	});
}

test('пик смертей ограничен также при переключении режима и новом забеге', () => {
	const g = new Game({});
	for (let i = 0; i < 2000; i++) g.effect(['die', 25, 0, 1], snapshot);
	assert.equal(draw(g).length, 24);
	g.setVisual({ effects: 'lite', numbers: 'off' });
	assert.equal(draw(g).length, 8);
	g.updateEffects(.31);
	for (let i = 0; i < 2000; i++) g.effect(['die', 25, 0, 0], snapshot);
	assert.equal(draw(g).length, 8);
	assert.equal(draw(g)[0].args[0], 'fall_bat');
	g.reset();
	assert.deepEqual(draw(g), []);
});

test('за камерой, на живой цели и при гибели особого врага обычное тело не рисуется', () => {
	const g = new Game({});
	g.effect(['die', 900, 0, 1], snapshot);
	g.effect(['hit', 0, 0, 2], snapshot);
	for (const type of ENEMY_TYPES.filter(t => !regular.includes(t))) {
		g.effect(['die', 5, 0, ENEMY_TYPES.indexOf(type)], snapshot);
	}
	assert.deepEqual(draw(g), []);
	assert.equal(g.rings.length, ENEMY_TYPES.length - regular.length);
});

test('исчезнувшее из снимка тело доигрывает шаг до контакта, рядом остаётся живой того же вида', () => {
	const g = new Game({});
	g.begin({players:[]});
	g.onSnapshot({tm:1, p:[], e:[19,1,6,10,100,0, 20,1,9,10,100,0]});
	g.onSnapshot({tm:1.1, p:[], e:[20,1,8,10,100,0], fx:[['die', 10,10,1]]});
	const [a,b] = g.snaps;
	Object.assign(g.view,{a,b,t:.5,tm:1.05});
	const [body] = draw(g);
	assert.equal(body.args[0], 'ghoul');
	assert.equal(body.args[5]+16, 8);
	g.view.tm = b.tm;
	g.applyEffects();
	assert.deepEqual(draw(g).map(i=>i.args[0]), ['fall_ghoul']);
});

test('стеклянное тело при разбитии не возвращается в обычном облике', () => {
	const g = new Game({});
	g.begin({players:[]});
	g.onSnapshot({tm:2, p:[], e:[19,1,6,10,100,ST.glass]});
	g.onSnapshot({tm:2.1, p:[], e:[], fx:[['die', 6,10,1]]});
	const [a,b] = g.snaps;
	Object.assign(g.view,{a,b,t:1,tm:b.tm});
	g.applyEffects();
	assert.deepEqual(draw(g), []);
});

test('в кадре боя предупреждение, опыт, живые враги и герои рисуются поверх падения', () => {
	const game = new Game({});
	game.begin({players:[]});
	game.onSnapshot({tm:1, p:[], e:[], fx:[['die',0,0,1]]});
	game.view.b = game.snaps[0];
	game.view.tm = 1;
	game.applyEffects();
	const calls = [];
	const renderer = Object.create(Renderer.prototype);
	for (const name of Object.getOwnPropertyNames(Renderer.prototype)) {
		if (name.startsWith('draw') && name !== 'draw') renderer[name] = () => calls.push(name);
	}
	Object.assign(renderer, {
		w:1280, h:720, baseZoom:1, dpr:1, ctx:{setTransform() {}},
		updateLordFrame() {}, trackSlowPuddles() {}, updateMinimap() {}, arrowList() {},
		dprCtl:{frame() {}}, overlay:{hurt() {}, peak() {}, arrows() {}},
	});
	renderer.draw(game, 1/60);
	const start = calls.indexOf('drawEnemyFalls');
	assert.ok(start > calls.indexOf('drawGround'));
	for (const method of ['drawWarns', 'drawGems', 'drawEnemies', 'drawPlayers']) {
		assert.ok(start < calls.indexOf(method), method);
	}
});

test('боковой удар отбрасывает тело минимум на радиус даже навстречу ближнему герою', () => {
	const g = new Game({});
	g.begin({players:[]});
	const type = ENEMY_TYPES.indexOf('ghoul');
	g.onSnapshot({tm:2, p:[[1,50,0]], e:[12,type,40,0,100,0]});
	g.onSnapshot({tm:2.1, p:[[1,50,0]], e:[], fx:[['boom',0,0,70,0], ['die',40,0,type,1,0]]});
	const [a,b] = g.snaps;
	Object.assign(g.view,{a,b,t:1,tm:b.tm});
	g.applyEffects();
	g.updateEffects(.1);
	const image = draw(g).find(i => i.args[1] === 64);
	assert.ok(image);
	assert.ok(image.args[5] + 16 >= 40 + ENEMIES.ghoul.r);
	assert.ok(image.args[6] + 30 < ENEMIES.ghoul.r * .85, 'тело ещё в воздухе');
	assert.deepEqual(a.e, [12,type,40,0,100,0]);
	assert.deepEqual(b.e, []);
});

test('новый опыт и его свечение ждут 150 мс, лежащий рядом опыт остаётся виден', () => {
	const g = new Game({});
	g.begin({players:[]});
	g.onSnapshot({tm:2, p:[], e:[12,1,40,0,100,0], g:[80,38,0,0]});
	const gems = [80,38,0,0, 81,40,0,1];
	g.onSnapshot({tm:2.1, p:[], e:[], g:gems, fx:[['die',40,0,1]]});
	g.onSnapshot({tm:2.2, p:[], e:[], g:[80,38,0,0, 81,42,0,1]});
	g.onSnapshot({tm:2.3, p:[], e:[], g:[80,38,0,0, 81,44,0,1]});
	const renderer = Object.assign(Object.create(Renderer.prototype), {
		tmp:{}, visible:()=>true, sprites:{get:id=>id==='gems' ? {img:'gems',cw:32,ch:32,ax:16,ay:16}:null}
	});
	for (const [pair,tm,xs] of [[0,2.05,[38]], [0,2.1,[38]], [1,2.19,[38]], [2,2.249,[38]], [2,2.25,[38,43]]]) {
		const glow=[],sprites=[];
		const ctx={beginPath(){},moveTo(){},fill(){},arc(x){glow.push(x)},drawImage(...v){sprites.push(v[5]+v[7]/2)}};
		const [a,b] = g.snaps.slice(pair);
		renderer.drawGems(ctx,{a,b,t:(tm-a.tm)/(b.tm-a.tm),tm},0);
		assert.deepEqual(glow,xs);
		assert.deepEqual(sprites,xs);
	}
	assert.deepEqual(g.snaps[1].g,[80,38,0,0, 81,40,0,1]);
});

test('32 громилы разлетаются от одного взрыва, пределы вспышек и обломков действуют каждый кадр', () => {
	for (const [mode, limit, lights] of [['full',24,4], ['lite',8,2]]) {
		const g = new Game({});
		g.begin({players:[]});
		g.setVisual({effects:mode,numbers:'off'});
		const type = ENEMY_TYPES.indexOf('brute'), fx = [['boom',0,0,80,0]];
		for (let i=0; i<32; i++) {
			const a = 2*Math.PI*i/32;
			const x = Math.round(45*Math.cos(a)), y = Math.round(45*Math.sin(a));
			fx.push(['die',x,y,type,x,y]);
		}
		g.onSnapshot({tm:1, e:[], p:[], fx});
		g.view.tm = 1;
		g.applyEffects();
		assert.equal(draw(g).length,limit);
		for (const f of g.enemyFalls) {
			const d = Math.hypot(f.x,f.y);
			assert.equal(f.dx,f.x/d);
			assert.equal(f.dy,f.y/d);
		}
		const frameNos = () => draw(g).map(i=>i.args[1]/96);
		assert.equal(frameNos().filter(k=>k===3).length,lights);
		g.updateEffects(.04);
		assert.equal(frameNos().filter(k=>k===3).length,lights);
		g.updateEffects(.011);
		assert.ok(!frameNos().includes(3));
		g.updateEffects(.14);
		assert.equal(frameNos().filter(k=>k===5).length,mode==='full'?limit:0);
		assert.equal(frameNos().length,mode==='full'?96:8);
		g.updateEffects(.12);
		assert.equal(frameNos().filter(k=>k===2).length,mode==='full'?2*limit:limit);
		g.updateEffects(.02);
		assert.deepEqual(draw(g),[]);
	}
});

function battle() {
	const room = new Room('FALL', () => {});
	room.addPlayer(1, 'Герой 1', 'knight');
	room.addPlayer(2, 'Герой 2', 'ranger');
	assert.ok(room.start());
	const [left, right] = room.heroes.values();
	Object.assign(left, { x: -40, y: 0 });
	Object.assign(right, { x: 40, y: 0 });
	const enemy = room.spawnEnemy('ghoul', [left, right], 1, [0, 0]);
	room.grid.insert(enemy);
	room.time = 1;
	const g = new Game({});
	g.begin({ players: [] });
	g.onSnapshot(room.snapshot());
	return { room, g, left, right, enemy };
}

function display(g, tm) {
	g.view.tm = tm;
	g.applyEffects();
	g.advanceShots();
}

for (const [mode, limit] of [['full', 24], ['lite', 8]]) {
	test(mode + ' · удалённая пачка и смерти за краем экрана оставляют место падению у героя', () => {
		const g = new Game({});
		g.begin({ players: [] });
		g.setVisual({ effects: mode, numbers: 'off' });
		const fx = Array.from({length: limit}, (_, i) => ['die', 3000+i, 0, 1]);
		fx.push(...Array.from({length: limit}, () => ['die', 695, 0, 1]), ['die', 0, 0, 0]);
		g.onSnapshot({tm:1, p:[[1,0,0],[2,3000,0]], e:[], fx});
		display(g, 1);
		assert.deepEqual(draw(g).map(i => i.args[0]), ['fall_bat']);
		assert.equal(draw(g, 3000).length, limit);
	});
}

function freezeWithBlades(room, hero, enemy) {
	const level = DUOS.icefortress.levels[0];
	const angle = orbitAngle(room.time, level.rps, 0, level.count);
	hero.x = enemy.x - Math.cos(angle) * level.radius * hero.mods.areaMul;
	hero.y = enemy.y - Math.sin(angle) * level.radius * hero.mods.areaMul;
	hero.mods.critChance = 0;
	room.rebuildGrid();
	icefortressTick(room, hero, {}, level);
	assert.ok(room.enemyState(enemy, room.time) & ST.statue);
}

for (const key of [false, true]) {
	test((key ? 'ключ' : 'дельта') + ' · статуя разбивается между снимками, соседний упырь падает', () => {
		const { room, left, right, enemy } = battle();
		const neighbour = room.spawnEnemy('ghoul', [left, right], 1, [35, 0]);
		const game = new Game({});
		game.begin({ players: [] });
		const decoder = new SnapshotDecoder();
		let wire;
		room.send = (pid, msg, json) => { if (pid === right.pid && msg.t === 's') wire = JSON.parse(json); };
		room.needKey.add(right.pid);
		room.snapshot();
		game.onSnapshot(decoder.decode(wire));

		room.time = 1.07;
		freezeWithBlades(room, left, enemy);
		room.killEnemy(enemy, right);
		room.killEnemy(neighbour, right);
		room.time = 1.1;
		if (key) room.needKey.add(right.pid);
		room.snapshot();
		assert.equal(wire.K === 1, key);
		const packet = decoder.decode(wire);
		assert.deepEqual(packet.fx.map(ev => ev[0]).slice(-4), ['statue', 'icesh', 'die', 'die']);
		game.onSnapshot(packet);
		const [a, b] = game.snaps;
		Object.assign(game.view, { a, b, t: .5 });
		display(game, 1.05);
		assert.deepEqual(draw(game).map(i => i.args[0]), ['ghoul', 'ghoul']);
		assert.equal(game.duoFx.length, 0);

		display(game, 1.1);
		game.onSnapshot(packet);
		display(game, 1.1);
		assert.deepEqual(game.duoFx.map(f => [f.kind, f.x, f.y]), [['icesh', enemy.x, enemy.y]]);
		assert.deepEqual(game.enemyFalls.map(f => f.id), [neighbour.id]);
		assert.deepEqual(draw(game).map(i => i.args[0]), ['fall_ghoul']);
	});
}

test('физический раскол убивает соседа раньше статуи, обычное тело остаётся у соседа', () => {
	const { room, g, left, right, enemy } = battle();
	const neighbour = room.spawnEnemy('ghoul', [left, right], 1, [35, 0]);
	room.time = 1.02;
	g.onSnapshot(room.snapshot());
	room.time = 1.07;
	freezeWithBlades(room, left, enemy);
	room.hurtEnemy(enemy, 1000, right, room.srcOf('whip'));
	room.time = 1.1;
	const packet = room.snapshot();
	const wire = packFx(packet.fx, 1100);
	packet.fx = unpackFx(wire.f, wire.fv, wire.fn, 1100);
	assert.deepEqual(packet.fx.filter(ev => ev[0] === 'die').map(ev => ev[1]), [neighbour.x, enemy.x]);
	g.onSnapshot(packet);
	display(g, 1.1);
	assert.equal(g.duoFx.filter(f => f.kind === 'icesh').length, 1);
	assert.deepEqual(g.enemyFalls.map(f => f.id), [neighbour.id]);
});

test('камера напарника у границы карты видит падения, вошедшие из-за правой рамки', () => {
	const { room, g, left, right } = battle();
	const boundary = -100000;
	left.st = 1;
	right.x = boundary + 10;
	const targets = [645, 670].map(dx => room.spawnEnemy('ghoul', [right], 1, [boundary + dx, 0]));
	g.me = left.pid;
	g.setVisual({ effects: 'lite', numbers: 'off' });
	room.time = 1.02;
	g.onSnapshot(room.snapshot());
	assert.ok(g.spectateStep(1));
	room.time = 1.1;
	room.onPos(right.pid, { x: boundary - 10, y: 0 });
	assert.equal(right.x, boundary);
	for (const target of targets) room.killEnemy(target, right, undefined, -1, 0);
	const packet = room.snapshot();
	const wire = packFx(packet.fx, 1100);
	g.onSnapshot({ ...packet, fx: unpackFx(wire.f, wire.fv, wire.fn, 1100) });
	const [a,b] = g.snaps.slice(-2);
	Object.assign(g.view, { a, b, t: 1, et: 1 });
	display(g, 1.1);
	g.updateEffects(.15);
	const camera = g.cameraAnchor({});
	assert.equal(camera.x, boundary);
	const images = draw(g, camera.x);
	assert.equal(images.length, 2);
	const rightEdge = camera.x + 640;
	const [inside, partial] = images.map(i => i.args);
	assert.ok(inside[5] + inside[7] / 2 < rightEdge);
	assert.ok(partial[5] < rightEdge && partial[5] + partial[7] / 2 > rightEdge);
});

test('после слабого взрыва слева тело отлетает от добившего справа', () => {
	const { room, g, left, right, enemy } = battle();
	room.time = 1.1;
	room.explode({x:-40, y:0, r:90, edmg:1, pdmg:0, kind:0, owner:left});
	assert.equal(enemy.dead, false);
	right.mods.critChance = 1;
	room.hurtEnemy(enemy, 300, right);
	assert.equal(enemy.dead, true);
	g.onSnapshot(room.snapshot());
	display(g, 1.1);
	assert.deepEqual(g.enemyFalls.map(f => [f.dx, f.dy]), [[-1, 0]]);
});

test('одиночный взрыв на краю громилы сохраняет источник, неуязвимый босс остаётся жив', () => {
	const { room, g, right } = battle();
	const at = [20, 90], heroes = [...room.heroes.values()];
	const brute = room.spawnEnemy('brute', heroes, 1, at);
	const boss = room.spawnEnemy('boss', heroes, 1, at);
	boss.immuneT = 3;
	room.rebuildGrid();
	room.time = 1.1;
	room.explode({x:-39, y:90, r:50, edmg:100000, pdmg:0, kind:0, owner:right});
	assert.equal(boss.dead, false);
	assert.equal(brute.dead, true);
	const packet = room.snapshot();
	const wire = packFx(packet.fx, 1100);
	assert.equal(PROTO, 66);
	const fx = unpackFx(wire.f, wire.fv, wire.fn, 1100);
	assert.deepEqual(fx, packet.fx);
	g.onSnapshot({...packet, fx});
	display(g, 1.1);
	assert.deepEqual(g.enemyFalls.map(f => [f.type, f.dx, f.dy]), [['brute', 1, 0]]);
});

test('сектор и молния направляют падение только поражённой цели', () => {
	for (const kind of ['arc', 'zap']) {
		const { room, g, left, enemy } = battle();
		room.time = 1.1;
		const src = room.srcOf(kind === 'arc' ? 'blade' : 'bolt');
		if (kind === 'arc') {
			room.bladeArc(left, Math.PI, 90, 80, 300, src);
			assert.equal(enemy.dead, false);
			room.bladeArc(left, 0, 90, 80, 300, src);
		} else room.strikeAt(left, enemy, 300, 0, src);
		g.onSnapshot(room.snapshot());
		display(g, 1.1);
		assert.deepEqual(g.enemyFalls.map(f => [f.dx, f.dy]), [kind === 'arc' ? [1,0] : [0,1]]);
	}
});

test('скорость смертельной стрелы сохраняется после конца полёта между снимками', () => {
	const { room, g, left, right, enemy } = battle();
	left.x = -300;
	right.x = 0;
	right.y = 40;
	room.addProjectile(right, 'bolt', 0, 240, 300, 1, .9, null, 0, {x:-12, y:0, src:room.srcOf('bolt')});
	const shot = room.projectiles[0].id;
	room.time = 1.01;
	g.onSnapshot(room.snapshot());
	display(g, 1.01);
	assert.ok(g.shots.has(shot));
	room.time = 1.033;
	room.updateProjectiles(1/30);
	assert.equal(enemy.dead, true);
	room.time = 1.1;
	const packet = room.snapshot();
	assert.ok(packet.fx.some(ev => ev[0] === 'pend' && ev[1] === shot && ev[4] === 1.033));
	g.onSnapshot(packet);
	display(g, 1.085);
	assert.equal(g.shots.has(shot), false);
	assert.equal(g.enemyFalls.length, 0);
	display(g, 1.1);
	assert.deepEqual(g.enemyFalls.map(f => [f.dx, f.dy]), [[1, 0]]);
});

test('при неизвестном источнике падение остаётся на месте даже рядом с чужой атакой', () => {
	for (const attack of [['boom',-30,0,80,0], ['arc',1,0,90,80,-30,0,0], ['zap',0,-60,0,0], ['hit',0,0,40,1,2]]) {
		const g = new Game({});
		g.begin({players:[]});
		g.onSnapshot({tm:1, e:[], p:[[1,0,10],[2,50,0]], fx:[attack,['die',0,0,1]]});
		display(g, 1);
		assert.deepEqual(g.enemyFalls.map(f => [f.dx, f.dy]), [[0, 0]]);
		g.updateEffects(.15);
		assert.equal(draw(g)[0].args[5] + 16, 0);
	}
});

test('повтор пакета и снимок с пропуском не повторяют падение', () => {
	const g = new Game({});
	g.begin({players:[]});
	const packet = {tm:1, e:[], p:[], fx:[['die',0,0,1,1,0]]};
	g.onSnapshot(packet);
	g.onSnapshot(packet);
	display(g, 1);
	g.onSnapshot({...packet, tm:1.1, gap:true});
	display(g, 1.1);
	assert.equal(g.enemyFalls.length, 1);
});

test('опыт, подобранный за время падения, не появляется позже в точке гибели', () => {
	const g = new Game({});
	g.begin({ players:[] });
	g.onSnapshot({ tm:1, p:[], e:[17,1,0,0,100,0], g:[] });
	g.onSnapshot({ tm:1.1, p:[], e:[], g:[20,0,0,0], fx:[['die',0,0,1]] });
	g.onSnapshot({ tm:1.2, p:[], e:[], g:[] });
	const [,a,b] = g.snaps;
	const renderer = Object.create(Renderer.prototype);
	for (const tm of [1.18,1.26,1.5]) {
		const ctx = { drawImage(){ assert.fail('Подобранный кристалл нарисован'); } };
		renderer.drawGems(ctx,{a,b,t:1,tm},0);
	}
	assert.equal(b.gemReveal, undefined);
});
