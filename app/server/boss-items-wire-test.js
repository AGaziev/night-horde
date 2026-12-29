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
const { drawBossFields, drawBossCompanions, drawBossSwarm, bossSheets } = await import('../public/js/boss-items.js');
const {harmless,hornStateAt,Squad} = await import('../public/js/squad-clarity.js');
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

test('Карточки, пояс и итоги обращаются ко всем двадцати двум занятым клеткам. Размеры лент совпадают с PNG', async () => {
	const { readFileSync } = await import('node:fs');
	const { BOSS_ITEMS, bossItemFrame } = await import('../public/shared/boss-items.js');
	const { decodePng } = await import('./test-png.js');
	assert.deepEqual([0, 1, 2, 5, 8, 9, 12, 16].map(cell => bossItemFrame[cell]), [0, 1, 2, 3, 4, 5, 6, 7]);
	const frames = Object.keys(BOSS_ITEMS).length;
	const manifest = JSON.parse(readFileSync(new URL('../public/sprites/manifest.json', import.meta.url)));
	const loaded = Object.values(manifest).filter(sheet=>sheet.load==='item:boss-loot' || sheet.load==='event:boss' && sheet.file.startsWith('bi_'));
	for (const sheet of [{ file:'bi_cards.png', cell:[64,64], frames }, ...Object.values(bossSheets), ...loaded]) {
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

for (const how of ['keyup','blur','hidden']) test('Отпускание рывка доходит от ввода до комнаты: '+how, async()=>{
	const {Input}=await import('../public/js/input.js');
	const events={}, doc=Object.getOwnPropertyDescriptor(globalThis,'document'), old=globalThis.addEventListener;
	const room=new Room('ROPE',()=>{},{smithy:true,forgeItems:true,forgeLevels:true});
	room.addPlayer(1,'1','witch');room.addPlayer(2,'2','smith');room.start();
	const [h,ally]=[...room.heroes.values()];
	h.x=h.y=ally.y=0; ally.x=390; h.bossItems.ids.push('rope');
	try {
		globalThis.addEventListener=(type,fn)=>events[type]=fn;
		Object.defineProperty(globalThis,'document',{configurable:true,value:{hidden:true,addEventListener:(type,fn)=>events[type]=fn}});
		const input=new Input(new EventTarget(),{});
		const sent=[];
		const g=new Game({send:m=>{sent.push(m);room.handle(1,m);}});g.me=1;g.begin(room.startMsg());
		g.onSnapshot(room.snapshot());input.setEnabled(true);
		input.onDash=()=>g.requestDash(input);input.onDashRelease=()=>g.releaseDash();
		for(const code of ['KeyD','Space']) events.keydown({code,preventDefault(){}});
		assert.equal(h.dash.held,true);
		room.step(1/30);events[how==='hidden'?'visibilitychange':how]({code:'Space'});
		assert.deepEqual(sent.at(-1),{t:'dash-release',run:room.runLog.id,request:h.dashAcceptedRequest});
		for(let i=0;i<10;i++) room.step(1/30);
		assert.equal(h.x,180);assert.equal(h.bossItems.ready.rope,undefined);
	} finally {
		if (doc) Object.defineProperty(globalThis,'document',doc);else delete globalThis.document;
		if (old) globalThis.addEventListener=old;else delete globalThis.addEventListener;
	}
});

for (const key of [false,true]) test('Волна душ между снимками и после F5, ключ '+key,async()=>{
	const {stepMobility}=await import('./mobility.js');
	const {tickBossFields}=await import('./boss-items.js');
	const r=new Room('SOUL',()=>{},{smithy:true,forgeItems:true,forgeLevels:true});
	r.addPlayer(1,'1','witch');r.addPlayer(2,'2','smith');r.start();r.time=10;
	const [h,ally]=[...r.heroes.values()];
	h.x=99550;h.y=ally.y=0;ally.x=99720;
	h.bossItems.ids.push('lantern');h.bossItems.souls=10;
	r.handle(1,{t:'dash',run:r.runLog.id,request:1,expiresAt:Date.now()+1000,x:1,y:0});
	stepMobility(r,.15);
	const spawn=(kind,x)=>r.spawnEnemy(kind,[h],1,[x,0]);
	const dead=spawn('ghoul',99765),edge=spawn('brute',99780),immune=spawn('ram',99765),other=spawn('bat',99680);
	const twin=r.spawnBoss('twin',[h],1);twin.x=99765;twin.y=20;
	dead.hp=1;edge.hp=edge.maxHp=1e5;immune.immuneT=99;
	const enc=new SnapshotEncoder({e:6,g:4,z:4,tr:6,it:4});
	const dec=new SnapshotDecoder(),g=new Game({});g.me=2;g.begin(r.startMsg());g.setVisual({numbers:'all'});
	const feed=(client,decoder,packet)=>{
		const snapshot=decoder.decode(JSON.parse(JSON.stringify(packet)));
		if (snapshot) client.onSnapshot(snapshot); // Net отбрасывает уже прочитанную дельту.
		return snapshot;
	};
	feed(g,dec,enc.encode(r.snapshot()).key());
	r.time=10.1;tickBossFields(r,.1);
	assert.ok(dead.dead && edge.hp<edge.maxHp && !edge.dead && twin.hp<twin.maxHp);
	assert.equal(immune.hp,immune.maxHp);
	r.splitTwin(twin);r.hurtEnemy(other,1e6,ally);edge.x=94000;
	h.x=100000;r.time=10.2;
	const encoded=enc.encode(r.snapshot()),packet=key?encoded.key():encoded.delta;
	feed(g,dec,packet);
	const [a,b]=g.snaps;
	assert.ok(!b.eIdx.has(twin.id) && !b.eIdx.has(edge.id));
	const draw=(tm,blocked)=>{
		Object.assign(g.view,{tm,a,b,t:(tm-a.tm)/(b.tm-a.tm),et:.5});
		g.applyEffects();
		const marks=[],fallback=[];
		const ctx={...soft,save(){},restore(){},translate(){},rotate(){},globalAlpha:1,
			fillRect(...args){fallback.push(args);},
			drawImage(img,sx,sy,sw,sh,x,y,w,ht){if(img==='bi_spirit_tail')marks.push([x+w/2,y+ht/2]);}};
		drawBossFields(ctx,{sprites:{get:id=>blocked?null:{img:id,cw:64,ch:48,frames:4}}},g);
		return {marks,fallback};
	};
	assert.deepEqual(draw(10.099,false).marks,[]);assert.equal(g.numbers.length,0);
	const contacts=draw(10.1,false).marks;
	// Округление до целых пикселей при размере блика 19×14.
	assert.deepEqual(contacts,[[99765.5,0],[99780.5,0],[99765.5,20]]);
	assert.equal(g.numbers.length,3);
	assert.ok(draw(10.1,true).fallback.length);
	const repeated=feed(g,dec,packet);if(!key) assert.equal(repeated,null);
	assert.deepEqual(draw(10.1,false).marks,contacts);assert.equal(g.numbers.length,3);
	const fresh=new Game({});fresh.me=2;fresh.begin(r.startMsg());
	feed(fresh,new SnapshotDecoder(),encoded.key());
	assert.deepEqual(fresh.latest().bossItems[1].ids,['lantern']);
	assert.equal(fresh.latest().bossFields.find(f=>f.id==='lantern').start,10);
});

test('Ключ восстанавливает горящую свечу, положение духа, мышей и счёт труб',()=>{
	const r=new Room('FRESH',()=>{},{smithy:true,forgeItems:true,forgeLevels:true});
	r.addPlayer(1,'1','witch');r.addPlayer(2,'2','smith');r.start();
	const [h,ally]=[...r.heroes.values()];
	h.bossItems.ids.push('swarm','candle','pipes'); h.bossItems.bats=2;h.bossItems.pipes=4;
	h.x=h.y=ally.y=0;ally.x=400;r.hurtPlayer(h,10000,'brute');
	const start=h.bossItems.spirit.start;
	r.handle(1,{t:'spirit',run:r.runLog.id,start,x:1,y:0});
	for(let i=0;i<6;i++)r.step(1/30);
	const g=new Game({});g.me=1;g.begin(r.startMsg());
	const enc=new SnapshotEncoder({e:6,g:4,z:4,tr:6,it:4}),dec=new SnapshotDecoder();
	g.onSnapshot(dec.decode(JSON.parse(JSON.stringify(enc.encode(r.snapshot()).key()))));
	const kit=g.latest().bossItems[1];
	assert.equal(kit.bats,2);assert.equal(kit.pipes,4);assert.equal(kit.spirit.start,start);
	assert.equal(kit.spirit.x,h.bossItems.spirit.x);assert.equal(g.cameraAnchor({}).x,kit.spirit.x);
	assert.ok(kit.ready.candle>g.latest().tm);
});

test('Семь новых действий читаются в первый активный кадр при отказе всех листов предметов', () => {
	for (const id of ['lantern','rope','horns','pipes','face','swarm','candle']) {
		const marks=[];
		const mark=()=>marks.push(id);
		const ctx={...soft,save(){},restore(){},translate(){},rotate(){},beginPath(){},moveTo(){},lineTo(){},stroke:mark,fillRect:mark,globalAlpha:1};
		const field={key:1,id,pid:1,x:0,y:0,toX:200,toY:0,dx:1,dy:0,start:2,end:3,weapon:'orbit',range:80};
		const kit={ids:[id],ready:{}};
		if (id==='swarm') kit.bats=5;
		if (id==='candle') kit.spirit={x:0,y:0,start:2};
		const snap={tm:2,bossItems:{1:kit},bossFields:['swarm','candle'].includes(id)?[]:[field]};
		const game={me:1,view:{tm:2,a:snap,b:snap,t:0},playerPos:(_,out)=>Object.assign(out,{x:0,y:0}),meta:()=>({hero:'smith'})};
		const renderer={sprites:{get:()=>null}};
		for (const draw of [drawBossFields,drawBossCompanions,drawBossSwarm]) draw(ctx,renderer,game);
		assert.ok(marks.length,id);
	}
});

for(const key of [false,true]) test('Кукла и Гвоздь в очереди снимков напарника: конец нити, край цели и повтор, ключ '+key,async()=>{
	const {tickBossFields}=await import('./boss-items.js');
	const packets=new Map();
	const room=new Room('ITEMS',(pid,msg,json)=>{if(msg.t==='s')packets.set(pid,JSON.parse(json));},{smithy:true,forgeItems:true,forgeLevels:true});
	room.addPlayer(1,'1','ranger');room.addPlayer(2,'2','smith');room.addPlayer(3,'3','witch');room.start();
	room.time=10;
	const [h,ally,viewer]=[...room.heroes.values()];
	room.downHero(viewer,'offline');
	Object.assign(h,{x:99950,y:0});Object.assign(ally,{x:99900,y:0});
	h.bossItems.ids.push('pin-doll','coffin-nail');
	const twin=room.spawnBoss('twin',[h],1);Object.assign(twin,{x:99800,y:0,hp:1e4,maxHp:1e4});
	const foe=(x)=>room.spawnEnemy('brute',[h],1,[x,0]);
	const dead=foe(99850), stays=foe(99890), escaped=foe(99930);
	tickBossFields(room,.03);
	const decoder=new SnapshotDecoder();
	const open=()=>{const g=new Game({});g.me=viewer.pid;g.begin(room.startMsg());g.setVisual({numbers:'all'});return g;};
	const client=open();
	function feed(g,dec,msg) {
		const value=dec.decode(JSON.parse(JSON.stringify(msg)));
		if(value)g.onSnapshot(value);
	}
	room.snapshot();
	feed(client,decoder,packets.get(viewer.pid));
	assert.ok(packets.get(h.pid).cords);
	assert.equal(packets.get(viewer.pid).cords,undefined);
	assert.ok(client.spectateStep(1));assert.equal(client.spectate,h.pid);
	room.time=10.01;twin.immuneT=11;
	room.hurtEnemy(twin,1,h,room.srcOf(h.startWeapon));
	assert.ok(!h.bossItems.ready['coffin-nail']);
	twin.immuneT=0;room.killEnemy(dead,ally);
	room.time=10.04;room.hurtEnemy(twin,2,h,room.srcOf(h.startWeapon));
	escaped.x=94000;h.x=100000;
	room.time=10.08;tickBossFields(room,.03);
	const flight=room.bossFields.find(f=>f.id==='pin-doll');
	assert.equal(flight.source,dead.id);
	assert.equal(flight.impact,10.08);
	assert.equal(flight.toX,twin.x+twin.r);
	room.time=10.09;room.splitTwin(twin);
	room.time=10.1;
	if(key) room.needKey.add(viewer.pid);
	room.snapshot();
	const next=packets.get(viewer.pid);
	assert.equal(next.pins,undefined);
	assert.equal(next.pinHits.length,1);
	feed(client,decoder,next);
	const [a,b]=client.snaps;
	assert.ok(!b.eIdx.has(twin.id) && !b.eIdx.has(dead.id) && !b.eIdx.has(escaped.id) && b.eIdx.has(stays.id));
	const paint=tm=>{
		Object.assign(client.view,{a,b,tm,t:(tm-a.tm)/(b.tm-a.tm),et:.5});client.applyEffects();
		const calls=[];
		const ctx={...soft,save(){},restore(){},rotate(){},translate(){},globalAlpha:1,drawImage(id,sx){
			calls.push(id==='bi_thread_knot' ? id+'-'+sx/384 : id);
		}};
		drawBossFields(ctx,{sprites:{get:id=>({img:id,cw:384,ch:32})}},client);
		return calls;
	};
	assert.ok(!paint(10.009).some(id=>id.startsWith('bi_thread_knot')));
	assert.ok(paint(10.04).includes('bi_nail'));const before=client.numbers.length;
	assert.ok(!paint(10.079).includes('bi_thread_knot-3'));
	assert.ok(paint(10.08).includes('bi_thread_knot-3'));assert.equal(client.numbers.length,before+1);
	assert.ok(!paint(10.091).includes('bi_nail'));
	const count=client.numbers.length;
	feed(client,decoder,next);paint(10.091);assert.equal(client.numbers.length,count);
	room.needKey.add(viewer.pid);room.snapshot();
	const fresh=open();feed(fresh,new SnapshotDecoder(),packets.get(viewer.pid));
	assert.equal(fresh.latest().bossFields.find(f=>f.id==='pin-doll').toX,flight.toX);
	assert.equal(fresh.latest().bossItems[1].ready['coffin-nail'],35.04);
});

test('Все семь новых предметов имеют рисунок в первом кадре без сетевых PNG',async()=>{
	const {drawBossGear}=await import('../public/js/boss-items.js');
	const {bossPreview}=await import('../public/js/boss-item-previews.js');
	const prev=Object.getOwnPropertyDescriptor(globalThis,'document');
	const drawn=[];
	Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({
		getContext:()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(im){assert.ok(im.data.some(v=>v));}}),
	})}});
	try {
		const ctx={save(){},restore(){},translate(){},rotate(){},strokeText(){},fillText(){},globalAlpha:1,drawImage(img){drawn.push(img);}};
		const sprites={get:()=>null};
		for(const id of ['lamp','strange-hide','coffin-nail','pin-doll','catcher-glove','duo-chain','cursed-crown']){
			drawn.length=0;
			drawBossGear(ctx,sprites,{ids:[id],ready:{},flames:4,hide:{kind:'leech',start:1,end:30},pack:25},0,0,20,-30,true,2);
			assert.ok(drawn.length,id);
			if (id==='strange-hide') assert.deepEqual(drawn,[bossPreview('bi_pelt_trail').img,bossPreview('bi_pelt').img]);
		}
		for(const id of ['lamp','strange-hide','coffin-nail','pin-doll','catcher-glove']) {
			drawn.length=0;
			const f={key:1,pid:1,id,x:0,y:0,toX:80,toY:30,r:20,kind:'leech',reach:90,angle:0,arrival:2.3,start:2,end:2.4};
			drawBossFields(ctx,{sprites},{me:2,view:{tm:2,b:{tm:2,bossFields:[f]}}});assert.ok(drawn.length,id);
		}
		drawn.length=0;
		const doll={threads:[[1,12,0,1,20,0,0,3]]};
		const scene={me:1,view:{tm:2,b:{tm:2,bossItems:{1:doll}}}};
		drawBossFields(ctx,{sprites},scene,false);
		assert.deepEqual(drawn,[bossPreview('bi_thread').img]);
		drawn.length=0;
		drawBossFields(ctx,{sprites},scene,true);
		assert.deepEqual(drawn,[bossPreview('bi_thread_knot').img]);
		drawn.length=0;
		const kit={ids:['duo-chain'],partner:2};
		drawBossFields(ctx,{sprites},{me:2,view:{tm:2,b:{tm:2,bossItems:{1:kit}}},playerPos:pid=>({x:100*pid,y:30})});
		assert.ok(drawn.length>=8);
	} finally {
		if(prev)Object.defineProperty(globalThis,'document',prev);else delete globalThis.document;
	}
});

test('Ключ после пропуска и новая вкладка видят те же семь предметов и текущую фазу рывка',async()=>{
	const {tickBossFields}=await import('./boss-items.js'),{stepMobility}=await import('./mobility.js');
	let wire;
	const r=new Room('KEY',(pid,msg,json)=>{if(pid===1&&msg.t==='s')wire=JSON.parse(json);},{smithy:true,forgeItems:true,forgeLevels:true});
	r.addPlayer(1,'1','ranger');r.addPlayer(2,'2','smith');r.start();
	const [h,ally]=[...r.heroes.values()];
	Object.assign(h,{x:0,y:0});Object.assign(ally,{x:280,y:0});
	const packet=()=>{r.snapshot();return wire;};
	function open(){
		const g=new Game({});g.me=1;g.begin(r.startMsg());return {g,d:new SnapshotDecoder()};
	}
	function feed({g,d},msg){g.onSnapshot(d.decode(JSON.parse(JSON.stringify(msg))));}
	const running=open();feed(running,packet());
	h.bossItems.ids.push('lamp','strange-hide','coffin-nail','pin-doll','catcher-glove','duo-chain');
	ally.bossItems.ids.push('cursed-crown');
	const elite=r.spawnEnemy('brute',[h],1,[50,60]);elite.elite='armored';r.killEnemy(elite,h);
	const boss=r.spawnBoss('gunner',[h],1);Object.assign(boss,{x:210,y:0});
	r.hurtEnemy(boss,2,h,r.srcOf(h.startWeapon));
	for(let i=0;i<25;i++)r.spawnEnemy('brute',[h],1,[270+i,12]);
	tickBossFields(r,.03);
	r.time=5;tickBossFields(r,.03);packet(); // Пакет пропал целиком.
	r.handle(1,{t:'dash',run:r.runLog.id,request:1,expiresAt:Date.now()+1000,x:1,y:0});
	r.hostile.push({id:r.nextId++,x:33,y:0,vx:0,vy:0,life:4,dmg:1,from:'spitter'});
	r.time+=1/30;stepMobility(r,1/30);r.updateHostile(1/30);
	r.needKey.add(h.pid);
	const key=packet(),fresh=open();
	feed(running,key);feed(fresh,key);
	const kits=fresh.g.latest().bossItems;
	assert.deepEqual(kits,running.g.latest().bossItems);
	assert.equal(kits[1].flames,1);assert.equal(kits[1].hide.kind,'armored');assert.equal(kits[1].ready['coffin-nail'],25);
	assert.equal(kits[1].threads.length,10);assert.equal(kits[1].glove.count,1);assert.equal(kits[1].partner,2);assert.ok(kits[2].pack>=25);
});

for (const key of [false, true]) test('Рой летит в точку перехвата из снимка и освобождает место, ключ ' + key, () => {
	const r = new Room('BATS', () => {}, {smithy:true,forgeItems:true,forgeLevels:true});
	r.addPlayer(1,'1','knight'); r.addPlayer(2,'2','witch'); r.start();
	const h = r.heroes.get(1);
	h.x=h.y=0; r.heroes.get(2).x=300;
	h.bossItems.ids.push('swarm'); h.bossItems.bats=5; r.time=10;
	const enc = new SnapshotEncoder({e:6,g:4,z:4,tr:6,it:4}), dec = new SnapshotDecoder();
	const g = new Game({}); g.me=2; g.begin(r.startMsg());
	const feed = packet => {
		const msg=dec.decode(JSON.parse(JSON.stringify(packet)));
		if (msg) g.onSnapshot(msg);
	};
	feed(enc.encode(r.snapshot()).key());
	r.hostile.push({id:r.nextId++,from:'spitter',x:60,y:0,vx:-300,vy:0,r:2,life:2,dmg:8});
	r.time=10.1; r.updateHostile(.1);
	const next=enc.encode(r.snapshot()), packet=key ? next.key() : next.delta;
	feed(packet);
	const [a,b]=g.snaps, [at,left,x,y]=b.bossItems[1].batChanges[0];
	assert.equal(left,4); assert.deepEqual([x,y],[40,0]);
	const draw = tm => {
		Object.assign(g.view,{a,b,tm,et:1}); g.applyEffects();
		const positions=[];
		drawBossSwarm({save(){},restore(){},globalAlpha:1,drawImage(img,sx,sy,sw,sh,x,y,w,h) {
			assert.equal(this.globalAlpha,.5); positions.push([x+w/2,y+h/2]);
		}}, {sprites:{get:()=>({img:'bat',cw:32,ch:32})}},g);
		return positions;
	};
	assert.equal(draw(at-.001).length,5);
	assert.equal(draw(at+.08).length,5);
	assert.notDeepEqual(draw(at+.08)[0],draw(at+.181)[0]);
	assert.ok(Math.hypot(draw(at+.181)[0][0]-x,draw(at+.181)[0][1]-y)<=1);
	assert.equal(draw(at+.23).length,4);
	feed(packet); assert.equal(draw(at+.24).length,4);
	// Старый сервер присылал лишь время и число мышей.
	b.bossItems[1].batChanges=[[at,left]];
	assert.equal(draw(at+.08).length,4);
});

test('В волне Фонаря пять–девять отдельных бегунов, передний доходит до края 420', () => {
	for (const [souls,count] of [[10,5],[20,7],[30,9]]) {
		for (const age of [0,.5,.999]) {
			const draws=[];
			const field={id:'lantern',key:1,pid:1,start:5,end:6,x:0,y:0,dx:1,dy:0,souls};
			const snap={bossFields:[field]};
			const ctx={save(){},restore(){},translate(){},rotate(){},globalAlpha:1,drawImage(img,sx,sy,sw,sh,x,y,w,h){
				assert.equal(img,'bi_souls'); draws.push([x+w/2,y+h/2]);
			}};
			drawBossFields(ctx,{sprites:{get:id=>({img:id,cw:64,ch:48})}},{me:1,view:{a:snap,b:snap,tm:5+age}});
			assert.equal(draws.length,count);
			assert.equal(new Set(draws.map(([x,y])=>x+','+y)).size,count);
			assert.ok(Math.abs(Math.max(...draws.map(([x])=>x))-age*420)<=1);
		}
	}
});

test('Второе лицо бежит по следу героя, замах рисуется от его прежней позиции', async () => {
	const {tickBossFields} = await import('./boss-items.js');
	const {castArsenal} = await import('./arsenal-combat.js');
	const r = new Room('FACE',()=>{},{smithy:true,forgeItems:true,forgeLevels:true});
	r.addPlayer(1,'1','knight'); r.addPlayer(2,'2','witch'); r.start();
	const h = r.heroes.get(1);
	h.x=h.y=0; h.bossItems.ids.push('face');
	const dummy=r.spawnEnemy('brute',[h],1,[60,0]); dummy.hp=dummy.maxHp=10000;
	r.rebuildGrid();
	const path=[];
	for (let tick=0; tick<=60; tick++) {
		r.time=tick/30;
		r.handle(1,{t:'pos',x:tick*4,y:0,fx:1,fy:0,epoch:h.moveEpoch});
		path.push(h.x);
		if (tick===15) castArsenal(r,h,h.startWeapon,{t:0},1/30,1,r.srcOf(h.startWeapon));
		tickBossFields(r,1/30);
		if (tick>=45) assert.equal(h.bossItems.shade.x,path[tick-45]);
	}
	const snap=r.snapshot(), shade=snap.bossItems[1].shade;
	const hit=snap.bossFields.find(f=>f.id==='face');
	assert.equal(hit.x,shade.x); assert.equal(h.x-hit.x,180);
	const sprites={get:id=>({img:id,cw:96,ch:96,ax:48,ay:90,walk:4})};
	const sheets=[],ctx={save(){},restore(){},rotate(){},translate(){},globalAlpha:1,drawImage:id=>sheets.push(id)};
	const game={view:{a:snap,b:snap,tm:snap.tm,t:0},me:1,playerPos:()=>h,meta:()=>({hero:h.hero})};
	drawBossCompanions(ctx,{sprites},game);
	drawBossFields(ctx,{sprites},game,true);
	assert.ok(sheets.includes('knight'));
	assert.ok(sheets.includes('bi_echoes'));
});

test('Кукла оставляет четыре разнесённых жгута под телами и узлы над связанными врагами', () => {
	const row = (id,x,y) => [id,x,y,1,20,0,0,3];
	const kit = {ids:['pin-doll'],threads:[row(1,12,0),row(2,12,1),row(3,12,-1),
		row(4,-12,0),row(5,0,12),row(6,0,-12),row(7,1,-12),row(8,-12,1),row(9,-12,-1),row(10,1,12)]};
	const snap = {tm:1,bossItems:{1:kit},bossFields:[]};
	const game = {me:1,view:{tm:1,a:snap,b:snap}};
	function paint(front) {
		const calls=[],stack=[];
		let pos;
		const ctx={globalAlpha:1, save(){stack.push([this.globalAlpha,pos]);},
			restore(){[this.globalAlpha,pos]=stack.pop();}, translate(x,y){pos=[x,y];}, rotate(){},
			drawImage(img,sx){calls.push({img,frame:sx/24,alpha:this.globalAlpha,pos});}};
		drawBossFields(ctx,{sprites:{get:id=>({img:id,cw:24,ch:24})}},game,front);
		return calls;
	}
	// Короткий жгут умещается в один срез листа, его начало видно в translate.
	function starts() {
		return paint(false).map(call=>{
			assert.equal(call.img,'bi_thread');
			return call.pos;
		});
	}
	const fixed=starts();
	assert.deepEqual(fixed,[[11,0],[-11,0],[0,11],[0,-11]]);
	assert.deepEqual(paint(true).map(c=>[c.img,c.frame]),kit.threads.map(()=>['bi_thread_knot',0]));
	kit.threads.reverse();
	kit.threads[0]=row(0,12,0);
	assert.deepEqual(starts(),fixed);

	// Одна из прежних связей переходит в полёт между снимками.
	game.view.b={...snap,tm:1.1,bossFields:[{key:1,id:'pin-doll',pid:1,source:1,target:20,
		x:11,y:0,toX:3,toY:0,start:1.02,arrival:1.08,end:1.22,impact:1.08}]};
	game.view.tm=1.04;
	assert.deepEqual(starts(),fixed);
	assert.deepEqual(paint(true).map(c=>[c.img,c.frame]),[
		...kit.threads.filter(r=>r[0]!==1).map(()=>['bi_thread_knot',0]),['bi_thread_knot',2]]);
	game.view.tm=1.08;
	assert.equal(paint(true).at(-1).frame,3);
	game.me=2;
	assert.deepEqual(starts(),[]);
	assert.deepEqual(paint(true).map(c=>[c.img,c.frame,c.alpha]),[['bi_thread_knot',3,.5]]);
	game.me=1;
	kit.threads=[row(2,12,0),row(3,12,1),row(4,12,-1)];
	assert.equal(starts().length,1);
	kit.threads=[row(2,0,0)];
	assert.deepEqual(starts(),[]);
	assert.ok(paint(true).some(c=>c.img==='bi_thread_knot' && c.frame===0));
});

test('Перчатка закрывается по первой пойманной пуле между снимками и раскрывается при броске',async()=>{
	const {kitAt,drawBossGear}=await import('../public/js/boss-items.js');
	const kit={ids:['catcher-glove'],ready:{},glove:{at:4,dx:1,dy:0,times:[]}};
	const a={tm:4.04,bossItems:{1:kit}}, b={tm:4.16,bossItems:{1:{...kit,
		glove:{...kit.glove,times:[4.06,4.08,4.11],caught:4.11},releaseAt:4.15}}};
	const frame=tm=>{
		const frames=[], ctx={save(){},restore(){},translate(){},rotate(){},drawImage:(img,sx)=>frames.push(sx/48)};
		drawBossGear(ctx,{get:()=>({img:{},cw:48,ch:48})},kitAt({a,b,tm},1),0,0,0,0,true,tm);
		return frames;
	};
	assert.deepEqual(frame(4.059),[0]);assert.deepEqual(frame(4.06),[1]);
	assert.deepEqual(frame(4.149),[1]);assert.deepEqual(frame(4.15),[3]);
});

for (const viewer of [1,2]) test('Кромка опасности до подхвата, в переносе, броске и после — камера '+viewer,async()=>{
	const room = new Room('RIM',()=>{},{smithy:true,forgeItems:true,forgeLevels:true});
	room.addPlayer(1,'1','knight'); room.addPlayer(2,'2','witch'); room.start();
	const [h,ally] = [...room.heroes.values()];
	h.x=h.y=ally.y=0; ally.x=40;
	h.bossItems.ids.push('horns');
	const foe=room.spawnEnemy('brute',[h],1,[48,0]);
	foe.hp=foe.maxHp=1e6;
	const enc=new SnapshotEncoder({e:6,g:4,z:4,tr:6,it:4}), dec=new SnapshotDecoder();
	const game=new Game({}); game.me=viewer; game.begin(room.startMsg());
	const squad=new Squad();
	const phases=new Set(), changes=[];
	for (let i=0;i<22;i++) {
		// Приближаем наблюдателя, чтобы кромка в конце не исчезла из-за расстояния.
		ally.x=foe.x; ally.y=foe.y;
		if (i===21) { h.x=foe.x; h.y=foe.y; }
		const packed=enc.encode(room.snapshot());
		const snap=dec.decode(JSON.parse(JSON.stringify(i===0 || i===9 ? packed.key() : packed.delta)));
		game.onSnapshot(snap);
		Object.assign(game.view,{a:game.latest(),b:game.latest(),t:1,tm:snap.tm});
		const camera=room.heroes.get(viewer);
		Object.assign(game.local,{x:camera.x,y:camera.y});
		game.applyEffects();
		squad.update(game);
		const j=snap.e.findIndex((id,i)=>i%6===0 && id===foe.id);
		assert.ok(j>=0);
		const st=snap.e[j+5], safe=harmless(hornStateAt(game.view,foe.id,st));
		for (const [at,carried] of game.latest().hornContacts?.get(foe.id) ?? []) {
			changes.push(carried);
			const view={...game.view,t:.5,tm:at-.001};
			assert.equal(harmless(hornStateAt(view,foe.id,st)),!carried);
			view.tm=at;
			assert.equal(harmless(hornStateAt(view,foe.id,st)),carried);
		}
		assert.equal(safe,!!foe.hornCarrier);
		if ([0,21].includes(i)) assert.ok(squad.rim(foe.x,foe.y) && !safe);
		phases.add(foe.hornCarrier ? h.dash ? 'перенос' : 'бросок' : 'свободен');
		if (!i) room.handle(h.pid,{t:'dash',run:room.runLog.id,request:1,expiresAt:Date.now()+1000,x:1,y:0});
		room.step(1/30);
	}
	assert.equal(phases.size,3);
	assert.deepEqual(changes,[true,false]);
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
	const file = new URL('../public/sprites/' + sheet.file, import.meta.url);
	assert.ok(readFileSync(file).length <= 120000);
	const { readSprite } = await import('./test-support/read-sprite.js');
	const {width,height,px} = readSprite(file);
	const colors = new Set(new Uint32Array(px.buffer, px.byteOffset, px.length / 4));
	assert.ok(colors.size <= 256, 'палитра гребня');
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

for (const ending of ['касание','превращение','гибель','иммунитет']) test('Личный полёт Куклы, ключ в пути и ' + ending, async () => {
	const {tickBossFields} = await import('./boss-items.js');
	const {plainItemClients} = await import('./boss-item-snapshot.js');
	const packets = new Map();
	const r = new Room('CORD',(pid,m,json) => {
		if (m.t === 's') packets.set(pid, JSON.parse(json));
	}, {smithy:true,forgeItems:true,forgeLevels:true});
	for (let i=1; i<=3; i++) r.addPlayer(i,String(i),'ranger');
	r.start();
	const [h,ally,classic] = [...r.heroes.values()];
	plainItemClients.add(classic.pid);
	try {
		h.x=h.y=ally.x=ally.y=0;
		h.bossItems.ids.push('pin-doll');
		const target=r.spawnBoss('twin',[h],1);
		Object.assign(target,{x:240,y:19,hp:1e5,maxHp:1e5});
		const mob=r.spawnEnemy('ghoul',[h],1,[0,0]);
		const owner = new SnapshotDecoder(), mate = new SnapshotDecoder();
		const packet = at => {
			r.time=at; tickBossFields(r,1/30); r.snapshot();
			return [owner.decode(packets.get(h.pid)), mate.decode(packets.get(ally.pid))];
		};
		const [bound,watched]=packet(10);
		assert.deepEqual(packets.get(h.pid).cords,[h.pid,target.id,mob.id]);
		assert.equal(bound.bossItems[h.pid].threads[0][0],mob.id);
		assert.equal(watched.bossItems[h.pid].threads,undefined);
		r.time=10.01; r.killEnemy(mob,ally);
		const [launch]=packet(10.1);
		const flight=launch.bossFields.find(f=>f.id==='pin-doll');
		assert.equal(flight.start,10.01);
		assert.equal(flight.source,mob.id);
		assert.equal(packets.get(h.pid).pins.length,1);
		assert.ok(!packets.get(ally.pid).pins && !packets.get(ally.pid).pinHits);
		const [moving]=packet(10.2);
		assert.equal(packets.get(h.pid).pins,undefined);
		assert.equal(moving.bossFields[0].key,flight.key);
		target.y+=16;
		r.needKey.add(h.pid);
		const [key]=packet(10.3), wire=packets.get(h.pid);
		assert.equal(wire.K,1);
		assert.deepEqual(new SnapshotDecoder().decode(wire).bossFields,key.bossFields);
		assert.notEqual(key.bossFields[0].toY,flight.toY);
		if (ending==='превращение') r.splitTwin(target);
		if (ending==='гибель') r.killEnemy(target,ally);
		if (ending==='иммунитет') target.immuneT=20;
		const [,partner]=packet(flight.arrival+.01);
		const impact=partner.bossFields.find(f=>f.id==='pin-doll');
		assert.equal(!!impact,ending==='касание');
		if (!impact) {
			assert.equal(packets.get(h.pid).pinStops.length,1);
			r.needKey.add(h.pid);
			const stoppedAt=r.time;
			const [rejoined]=packet(stoppedAt+.001);
			assert.equal(rejoined.bossFields.find(f=>f.key===flight.key).end,stoppedAt);
		}
		assert.equal(packets.get(classic.pid).bossFields.some(f=>f.id==='pin-doll'),!!impact);
		if (impact) {
			assert.equal(impact.start,impact.impact);
			assert.equal(impact.impact,r.time);
			assert.equal(impact.x,r.bossFields.find(f=>f.key===flight.key).toX);
		}
		assert.equal(mate.decode(packets.get(ally.pid)),null); // та же дельта
		const [expired]=packet(flight.arrival+.4);
		assert.ok(!expired.bossFields.some(f=>f.key===flight.key && f.end>expired.tm));
		assert.ok(!packets.get(ally.pid).pinHits && !packets.get(h.pid).pins);
	} finally { plainItemClients.delete(classic.pid); }
});
