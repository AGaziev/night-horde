import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { Room } from './game.js';
import { sandRows, stopTime } from './boss-items.js';
import { SnapshotEncoder } from './snapshot-codec.js';
import { SnapshotDecoder } from '../public/js/snapshot-codec.js';

const hooks = registerHooks({ resolve(id, context, next) {
	return next(id.startsWith('/shared/') ? new URL('../public' + id, import.meta.url).href : id, context);
} });
const { Game } = await import('../public/js/game.js');
const { drawBossFields, bossSheets } = await import('../public/js/boss-items.js');
hooks.deregister();
const soft = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };

for (const key of [false, true]) test('Оберег между снимками: смерть, живой край, чужой удар и повтор, ключ ' + key, () => {
	const r = new Room('WIRE', () => {}, {smithy:true, forgeItems:true, forgeLevels:true});
	r.addPlayer(1, '1', 'ranger'); r.addPlayer(2, '2', 'witch'); r.start(); r.time = 10;
	const [h, ally] = [...r.heroes.values()];
	h.x=99990; h.y=0; ally.x=99900; ally.y=0;
	h.bossItems.ids.push('ward'); h.bossItems.runes=4;
	const foe = (type,x) => r.spawnEnemy(type,[h],1,[x,0]);
	const dead=foe('ghoul',99980), edge=foe('brute',99760), immune=foe('ram',99950), other=foe('bat',99680);
	dead.hp=1; edge.hp=edge.maxHp=1e5; immune.immuneT=20;
	const enc = new SnapshotEncoder({e:6,g:4,z:4,tr:6,it:4}), dec = new SnapshotDecoder();
	const g = new Game({}); g.me = ally.pid; g.begin(r.startMsg()); g.setVisual({numbers:'all'});
	function packet(isKey) {
		const packed=enc.encode(r.snapshot());
		return dec.decode(JSON.parse(JSON.stringify(isKey ? packed.key() : packed.delta)));
	}
	g.onSnapshot(packet(true));
	r.time=10.05; r.hurtPlayer(h,3,'ghoul');
	assert.equal(dead.dead,true); assert.ok(edge.hp < edge.maxHp);
	assert.equal(immune.hp,immune.maxHp);
	r.hurtEnemy(other,1e5,ally); // добивание другого героя в том же пакете
	r.time=10.1; h.x=100000;
	const msg=packet(key);
	g.onSnapshot(msg);
	const [a,b]=g.snaps;
	const sprites={get(name) {return {img:name,cw:96,ch:96,frames:4,body:96};}};
	const touches = [];
	const paint=(tm,blocked=false) => {
		touches.length = 0;
		Object.assign(g.view,{tm,a,b,t:(tm-a.tm)/(b.tm-a.tm)});
		g.applyEffects();
		const names=[];
		drawBossFields({...soft,save(){},restore(){},globalAlpha:1,drawImage(img, sx, sy, sw, sh, x, y, w, h) {
			names.push(img);
			if (img === 'bi_fx_rune' && y + h/2 === 0) touches.push([x+w/2,y+h/2]);
		}},
			{sprites:blocked?{get:id=>id.startsWith('bi_fx_')?null:sprites.get(id)}:sprites, vx0:99300,vx1:100600,vy0:-350,vy1:350},g);
		return names;
	};
	assert.deepEqual(paint(10.049),[]); assert.equal(g.numbers.length,0);
	assert.ok(paint(10.05).includes('bi_fx_ward'));
	assert.deepEqual(touches, [[99980,0],[99760,0]]);
	assert.equal(g.numbers.length,2);
	assert.ok(paint(10.05,true).includes('item_horn'));
	g.onSnapshot(msg); paint(10.05);
	assert.deepEqual(touches, [[99980,0],[99760,0]]);
	assert.equal(g.numbers.length,2);
	paint(10.1);
	assert.ok(g.numbers.length>2);
	assert.equal(b.bossFields[0].x,99990);
	assert.deepEqual(paint(10.56),[]);
});

test('Превращение Двуликого и уход цели из снимка сохраняют точки попадания', () => {
	const room = new Room('WIRE', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, '1', 'ranger'); room.start(); room.time = 10;
	const hero = room.heroes.get(1);
	hero.x = 0; hero.y = 0;
	hero.bossItems.ids.push('ward'); hero.bossItems.runes = 4;
	const twin = room.spawnBoss('twin', [hero], 1);
	twin.x = 120; twin.y = 0;
	const edge = room.spawnEnemy('ghoul', [hero], 1, [190, 0]);
	edge.hp = edge.maxHp = 5000;
	const enc = new SnapshotEncoder({ e:6, g:4, z:4, tr:6, it:4 }), dec = new SnapshotDecoder();
	const g = new Game({}); g.me = hero.pid; g.begin(room.startMsg()); g.setVisual({ numbers:'all' });
	const first = enc.encode(room.snapshot());
	g.onSnapshot(dec.decode(JSON.parse(JSON.stringify(first.key()))));
	room.time = 10.04;
	room.hurtPlayer(hero, 3, 'ghoul');
	room.splitTwin(twin);
	edge.x = 5000;
	room.time = 10.1;
	const next = enc.encode(room.snapshot());
	g.onSnapshot(dec.decode(JSON.parse(JSON.stringify(next.delta))));
	const [a,b] = g.snaps;
	assert.ok(a.eIdx.has(twin.id) && a.eIdx.has(edge.id));
	assert.ok(!b.eIdx.has(twin.id) && !b.eIdx.has(edge.id));
	assert.ok(room.bosses.every(half => b.eIdx.has(half.id)));
	Object.assign(g.view, { a, b, tm:10.04, t:.4 }); g.applyEffects();
	assert.equal(g.numbers.length, 2);
	assert.deepEqual(b.bossFields[0].contacts.map(hit => hit.slice(1,3)), [[120,0],[190,0]]);
	for (const x of [120,190]) assert.ok(g.numbers.some(n => Math.abs(n.x-x) <= 5 && n.y === -10));
});

test('Долг разрешает повтор с достаточным здоровьем и сохраняет время начала платного рывка', () => {
	const sent = [];
	const g = new Game({ send:m => sent.push(m) }); g.me = 1;
	g.begin({ mobilityRun:'debt', players:[{pid:1,hero:'spearmaiden',x:0,y:0}] });
	const packet = (tm, hp) => ({ tm, p:[[1,0,0,hp,100,1,0,10,0,0,1,0]],
		bossItems:{1:{ids:['debt'], ready:{}}}, mob:[[1,1,15,0,7]] });
	g.onSnapshot(packet(10,9)); assert.equal(g.canBorrowDash(),false);
	g.onSnapshot(packet(10.1,50)); assert.equal(g.canBorrowDash(),true);
	assert.ok(g.requestDash({vector:()=>({x:1,y:0})}));
	g.acceptDash({...sent.at(-1), ok:true, epoch:2, x:0,y:0,dx:1,dy:0,readyAt:15,cooldown:7,technique:false,borrowedAt:10.1});
	assert.equal(g.spearRams.size,0);
	assert.ok(Math.abs(g.dashSyncAt-10.25)<1e-8);
	const arrival=packet(10.2,44); arrival.mob=[[1,2,15,.05,7,22,10.1]];
	g.onSnapshot(arrival); assert.ok(Math.abs(g.dashSyncAt-10.25)<1e-8);
	assert.equal(g.dashReadyAt,15);
});

test('Восемь действий имеют собственные листы и видимый резерв при отказе PNG', () => {
	const fallbacks = { ward:'bi_ward', aegis:'bi_aegis', sand:'bi_sand', salt:'salt_ring',
		anchor:'bi_anchor', smoke:'item_smoke', debt:'bi_blood_step', camp:'campfire' };
	for (const [id, fallback] of Object.entries(fallbacks)) for (const blocked of [false, true]) {
		const calls = [];
		const sprites = { get(key) {
			if (blocked && key.startsWith('bi_fx_')) return null;
			const { cell:[cw,ch], frames } = bossSheets[key] ?? {cell:[64,64],frames:6};
			return {img:key,cw,ch,frames,body:32};
		} };
		const field = {id,key:1,pid:1,x:20,y:30,start:2,end:3};
		drawBossFields({...soft,save(){},restore(){},globalAlpha:1,drawImage(...args){calls.push(args);}},
			{sprites}, {me:1, view:{tm:2,b:{bossFields:[field]}},hostile:new Map()});
		const call = calls.find(([img]) => img === (blocked ? fallback : 'bi_fx_'+id));
		assert.ok(call, id);
		if (!blocked) assert.deepEqual(call.slice(7),call.slice(3,5),id+' с первого кадра в родном размере');
	}
});

// Настоящие кодек, комната и клиент. Пакет с остановкой до игрока не дошёл.
test('Ключ останавливает знакомый выстрел, возвращает песчинку и ровно продолжает полёт', () => {
	const room = new Room('SAND', () => {}, { smithy: true, forgeItems: true, forgeLevels: true });
	room.addPlayer(1, '1', 'ranger'); room.addPlayer(2, '2', 'witch'); room.start();
	const [h, ally] = [...room.heroes.values()];
	h.bossItems.ids.push('sand');
	h.x = h.y = ally.x = 0; ally.y = 90;
	const shot = { id: 512, x: 0, y: 0, vx: 260, vy: 0, r: 3, life: 1, dmg: 0, bornAt: 10 };
	const enc = new SnapshotEncoder({ e:6, g:4, z:4, tr:6, it:4 });
	const open = () => { const g = new Game({}); g.me = 1; g.begin(room.startMsg()); return { g, dec: new SnapshotDecoder() }; };
	const steady = open(), gap = open();
	const feed = ({ g, dec }, packed, isKey) => {
		const sent = isKey ? { ...packed.key(), sandShots: sandRows(room) } : packed.delta;
		g.onSnapshot(dec.decode(JSON.parse(JSON.stringify(sent))));
	};
	const see = ({ g }, tm) => {
		const [a, b] = g.snaps.slice(-2);
		Object.assign(g.view, { tm, a, b: b ?? a, t: 1 });
		g.advanceHostile();
		const grains = [];
		const sprites = { get: id => ({ img: id, cw: 8, ch: 8, frames: 4, body: 8 }) };
		drawBossFields({ save() {}, restore() {}, globalAlpha: 1, drawImage: img => img === 'bi_sand_grain' && grains.push(img) },
			{ sprites, vx0: -900, vx1: 900, vy0: -900, vy1: 900 }, g);
		return [Math.round(g.hostile.get(512).x * 100) / 100, grains.length];
	};
	room.time = 10;
	room.hostile.push(shot);
	room.fx.push(['eshot', 512, 0, 0, 260, 0, 1, 10]);
	const first = enc.encode(room.snapshot()); room.fx.length = 0;
	for (const tab of [steady, gap]) { feed(tab, first, true); assert.ok(tab.g.hostile.has(512)); }
	room.time = 10.1; shot.x = 26; shot.life = .9;
	const before = h.maxHp; h.hp = h.maxHp * .2;
	assert.equal(stopTime(room, h, before), true);
	feed(steady, enc.encode(room.snapshot())); room.fx.length = 0;
	room.time = 10.5;
	const later = enc.encode(room.snapshot());
	feed(steady, later); feed(gap, later, true);
	const fresh = open(); feed(fresh, later, true);
	for (const tab of [steady, gap, fresh]) assert.deepEqual(see(tab, 10.5), [26, 1]);
	// Стоит до конца остановки, затем все три вкладки летят одинаково и без скачка.
	for (const tab of [steady, gap, fresh]) {
		assert.deepEqual(see(tab, 13.09), [26, 1]);
		assert.ok(Math.abs(see(tab, 13.2)[0] - 52) < .1);
	}
	// Остановка целиком прошла в разрыве: ключ ставит выстрел туда, где он летит.
	const late = open(); feed(late, first, true);
	room.time = 13.2; shot.x = 52; shot.life = .8;
	const end = enc.encode(room.snapshot()); feed(late, end, true);
	assert.ok(Math.abs(see(late, 13.2)[0] - 52) < .1);
	assert.ok(Math.abs(see(late, 13.3)[0] - 78) < .1);
});

test('Пока не приехал ни один рисунок, край действия виден с первого кадра', () => {
	const reach = { fall:400, ward:220, aegis:320, salt:130, smoke:110, camp:150 };
	for (const id of ['fall', 'ward', 'aegis', 'salt', 'smoke', 'camp', 'anchor', 'sand', 'debt']) {
		const warmed = [], spans = [];
		const manifest = { item_horn:{load:'horn'}, salt_ring:{load:'salt'}, item_smoke:{load:'smoke'} };
		const ctx = { save() {}, restore() {}, globalAlpha: 1, drawImage() { assert.fail('рисунков нет'); },
			createRadialGradient: () => ({ addColorStop(_, color) { assert.match(color, /^rgba\(\d+,\d+,\d+,/); } }),
			fillRect(x, y, w, h) { spans.push(Math.abs(x + w / 2 - 20) + w / 2, Math.abs(y + h / 2 - 30) + h / 2); } };
		const field = { id, key: 1, pid: 1, x: 20, y: 30, start: 2, end: 3 };
		drawBossFields(ctx, { sprites: { manifest, warm: g => warmed.push(g), get: () => null } },
			{ me: 1, view: { tm: 2, b: { bossFields: [field] } }, hostile: new Map() });
		assert.ok(spans.length, id);
		if (reach[id]) {
			assert.ok(warmed.length, id);
			assert.ok(Math.abs(Math.max(...spans) - reach[id]) < reach[id] * .05, id);
		}
	}
});

test('Запасной лист чужой вещи запрашивается только при отказе основного и затем рисуется', () => {
	const manifest = JSON.parse(readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));
	for (const [id, key] of [['salt', 'salt_ring'], ['smoke', 'item_smoke'], ['camp', 'item_horn'], ['fall', 'item_horn']]) {
		for (const blocked of [false, true]) {
			const calls = [], warmed = new Set();
			const loaded = new Set(['boss:fall']); // Группа уже запрошена после первого кадра.
			const sprites = { manifest, warm(group) { warmed.add(group); loaded.add(group); }, get(sheet) {
				if (blocked && sheet.startsWith('bi_')) return null;
				const { load, cell: [cw, ch], frames } = manifest[sheet] ?? bossSheets[sheet];
				return load && !loaded.has(load) ? null : { img: sheet, cw, ch, frames, body: 32 };
			} };
			const field = { id, key: 1, pid: 1, x: 20, y: 30, start: 2, end: 3 };
			const draw = () => drawBossFields({ ...soft, save() {}, restore() {}, globalAlpha: 1, drawImage: img => calls.push(img) },
				{ sprites }, { me: 1, view: { tm: 2, b: { bossFields: [field] } }, hostile: new Map() });
			draw();
			assert.deepEqual([...warmed], blocked ? [manifest[key].load] : [], id);
			draw();
			assert.equal(calls.includes(key), blocked, id);
		}
	}
});

test('Карточки, пояс и итоги обращаются к восьми занятым клеткам. Размеры лент совпадают с PNG', async () => {
	const { readFileSync } = await import('node:fs');
	const { BOSS_ITEMS, bossItemFrame } = await import('../public/shared/boss-items.js');
	const { decodePng } = await import('./test-png.js');
	assert.deepEqual([0, 1, 2, 5, 8, 9, 12, 16].map(cell => bossItemFrame[cell]), [0, 1, 2, 3, 4, 5, 6, 7]);
	const frames = Object.keys(BOSS_ITEMS).length;
	for (const sheet of [{ file:'bi_cards.png', cell:[64,64], frames }, ...Object.values(bossSheets)]) {
		const png = readFileSync(new URL('../public/sprites/' + sheet.file, import.meta.url));
		assert.equal(png[25], 3, sheet.file);
		const image = decodePng(png), [w,h] = sheet.cell;
		assert.deepEqual([image.width, image.height], [w * sheet.frames, h], sheet.file);
		if (sheet.file !== 'bi_cards.png' && sheet.file !== 'bi_icons.png') continue;
		assert.equal(sheet.frames, frames);
		for (let frame = 0; frame < frames; frame++) {
			const drawn = image.px.some((alpha, i) => i % 4 === 3 && alpha > 0 && Math.floor((Math.floor(i / 4) % image.width) / w) === frame);
			assert.ok(drawn, sheet.file + ' ' + frame);
		}
	}
});

for (const key of [false, true]) test('Два падения на камере напарника, повтор снимка, ключ ' + key, () => {
	const room = new Room('FALL', () => {}, { smithy:true, forgeItems:true, forgeLevels:true });
	room.addPlayer(1, '1', 'knight'); room.addPlayer(2, '2', 'witch'); room.start();
	const [viewer, ally] = [...room.heroes.values()];
	room.time = 10;
	room.downHero(viewer, 'offline');
	ally.x = 99990; ally.y = 0;
	const spawn = (type, x) => room.spawnEnemy(type, [ally], 1, [x, 0]);
	const edge = spawn('brute', 99800), outside = spawn('brute', 99801);
	const immune = spawn('ram', 99420);
	immune.immuneT = 99;
	const first = room.spawnBoss('brood', [ally]), second = room.spawnBoss('gunner', [ally]);
	Object.assign(first, {x:99400, y:0}); Object.assign(second, {x:99320, y:0});
	const enc = new SnapshotEncoder({e:6,g:4,z:4,tr:6,it:4}), dec = new SnapshotDecoder();
	function packet(isKey) {
		const s = enc.encode(room.snapshot());
		room.fx.length = 0;
		return dec.decode(JSON.parse(JSON.stringify(isKey ? s.key() : s.delta)));
	}
	const g = new Game({}); g.me = viewer.pid; g.begin(room.startMsg());
	g.onSnapshot(packet(true));
	assert.ok(g.spectateStep(1)); assert.equal(g.spectate, ally.pid);
	room.time = 10.02; room.killEnemy(first, ally);
	assert.ok(edge.stunT > room.time);
	assert.ok(!(outside.stunT > room.time) && !(immune.stunT > room.time));
	room.time = 10.07; room.killEnemy(second, ally);
	edge.x = 50000; ally.x = 100000;
	room.time = 10.1;
	const msg = packet(key);
	g.onSnapshot(msg);
	const [a,b] = g.snaps;
	assert.ok(a.eIdx.has(first.id) && a.eIdx.has(second.id) && !b.eIdx.has(first.id) && !b.eIdx.has(second.id));
	assert.ok(a.eIdx.has(edge.id) && !b.eIdx.has(edge.id) && b.eIdx.has(outside.id));
	const art = {img:'bi_fx_fall', cw:800, ch:800, frames:4};
	const bounds = { vx0:99690, vx1:100970, vy0:-360, vy1:360 };
	function paint(tm, blocked = false, vx0 = bounds.vx0) {
		Object.assign(g.view, {a,b,tm,t:(tm-a.tm)/(b.tm-a.tm)});
		g.applyEffects();
		const calls = [];
		const sprites = {get: id => id === 'bi_fx_fall' && !blocked ? art :
			id === 'item_horn' ? {img:id,cw:1364,ch:1364,frames:3} : null};
		drawBossFields({...soft, save(){}, restore(){}, globalAlpha:1, drawImage(img,sx,sy,sw,sh,x,y,w,h) {
			assert.ok(w <= sw && h <= sh, 'исходные пиксели не увеличены');
			calls.push({img,sx,sy,sw,x:Math.round(x+w/2),w});
		}}, {...bounds,vx0,sprites}, g);
		return calls;
	}
	assert.deepEqual(paint(10.019), []);
	assert.deepEqual(paint(10.02).map(c => [c.sx,c.x,c.w]), [[800,99400,800],[2112,99400,32]],
		'в первом кадре видны дальний край и вспышка у тела');
	const both = paint(10.1);
	assert.deepEqual(both.filter(c=>c.sw===512).map(c=>c.x), [99400,99320], 'средняя поза у обоих боссов');
	g.onSnapshot(msg);
	assert.deepEqual(paint(10.1), both);
	assert.equal(g.rings.filter(r=>r.r1===160).length, 0, 'сундук не добавляет вторую волну');
	assert.equal(paint(10.29)[0].w,800);
	assert.deepEqual(paint(10.3,true).map(c=>c.img), ['item_horn','item_horn','item_horn']);
	const visible = paint(10.29,false,99800);
	assert.deepEqual(visible.filter(c=>c.sw===800).map(c=>[c.sx,c.x,c.w]),
		[[2400,99400,800],[0,99400,800],[800,99400,800]], 'на краю только первый удар, с хвостом и бронзой');
	const flying = tm => paint(tm,false,99800).filter(c=>c.sw===24);
	assert.deepEqual(new Set(flying(10.29).map(c=>c.sx)),new Set([2112,2136,2160]), 'лист, монета и искра ещё летят');
	assert.ok(flying(10.46).length>0 && flying(10.46).length<flying(10.29).length, 'частицы гаснут порознь');
	assert.deepEqual(paint(10.29,false,99801), []);
	assert.deepEqual(paint(10.57), []);
});

test('Гребень занимает полосу у края 400, бронза сохраняет контур при угасании', async () => {
	const manifest = JSON.parse(readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));
	const sheet = manifest.bi_fx_fall;
	assert.equal(sheet.load, 'boss:fall');
	assert.ok(!bossSheets.bi_fx_fall, 'нет запроса при входе');
	const png = readFileSync(new URL('../public/sprites/' + sheet.file, import.meta.url));
	assert.ok(png.length <= 120000); assert.equal(png[25],3);
	const {decodePng} = await import('./test-png.js');
	const {width,height,px} = decodePng(png);
	assert.deepEqual([width,height], [3200,800]);
	const sectors = new Set();
	const profiles = Array.from({length:360}, () => []);
	let dirtyCentre = 0;
	let inside = 0, outside = 0, bronzeMismatch = 0, edge = 0;
	for (let y=0; y<800; y++) for (let x=0; x<800; x++) {
		const i = 4*(y*width+x), bronze = i+3200;
		const r = Math.hypot(x-399.5,y-399.5);
		const sector = Math.floor((Math.atan2(y-399.5,x-399.5)+Math.PI)*180/Math.PI);
		if (px[i+3] || px[i+3*800*4+3]) {
			profiles[sector].push(r);
			if (r*r < 400**2 * 2/3) dirtyCentre++;
		}
		if (px[i+3] !== px[bronze+3]) bronzeMismatch++;
		if (px[bronze+3] && px[bronze]>0 && px[bronze]<=px[bronze+2]) bronzeMismatch++;
		if (!px[i+3]) continue;
		if (r<367) inside++;
		if (r>400) outside++;
		if (r>=399) edge++;
		sectors.add(sector);
	}
	assert.equal(inside+outside,0); assert.ok(edge>0);
	assert.equal(sectors.size,360); assert.equal(bronzeMismatch,0);
	assert.equal(dirtyCentre,0, 'две трети площади круга прозрачны');
	// Берём тело без единичных отлетевших листьев по краям профиля.
	const widths = profiles.map(samples => {
		samples.sort((a,b)=>a-b);
		return samples[Math.floor(samples.length*.95)] - samples[Math.floor(samples.length*.05)];
	}).sort((a,b)=>a-b);
	assert.ok(widths[180]>=28 && widths[180]<=44, 'толщина тела гребня в единицах поля: '+widths[180]);
});
