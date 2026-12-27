// #687: borrowed looks live for one frame, whatever mode comes next.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

registerHooks({
	resolve: (name, context, next) => next(name.startsWith('/shared/')
		? pathToFileURL(path.join(import.meta.dirname, '../public', name)).href : name, context),
});
const { collectSkins } = await import('../public/js/evo-weapons.js');

test('#687 The looks of the last run do not survive into a mode without the forge', () => {
	const renderer = { skins: new Map([[7, { hide: true }]]), heroSkins: new Map([[1, { hide: true }]]), sprites: { ready: true } };
	collectSkins(renderer, { forgeLevels: false, view: {} });
	assert.equal(renderer.skins.size + renderer.heroSkins.size, 0);
});

test('#687 A picture waits for its own moment, not for the snapshot that brings it', async () => {
	const [ranger, witch, herald] = await Promise.all(['evo-ranger', 'evo-witch-pranks', 'evo-herald'].map(n => import(`../public/js/${n}.js`)));
	const seen = (module, extra, prevExtra, tm, due = Infinity) => {
		const ids = new Map(), game = { me: 1, meta: () => ({}), enemyPos: () => null, view: { b: { tm: due, eIdx: new Map(), e: [] } } };
		module.skins({ game, renderer: { sprites: { get: () => null, tinted: () => null } }, row: [1], state: [], extra, prevExtra, tm, t: .5, events: [], own: true, x: 0, y: 0 }, (id, skin) => ids.set(id, skin), () => {});
		return ids;
	};
	const ids = (...a) => [...seen(...a).keys()];
	// Nobody is tied before the rope is pulled tight, and those lying there do not jump up.
	const sheaf = [[2, 1000, 1300, 7, 0, 0, 600, -1, 1000, 8, 9]], line = [[1, 900, 1450, 7, 0, 0, 300, -1, 900, 8]];
	assert.deepEqual(ids(ranger, [[0, 1000, 1010, 7, 0, 0, 0, -1, 0]], [], 10.05), [], 'the knife still flies');
	assert.deepEqual(ids(ranger, sheaf, line, 9.95), [7, 8]);
	assert.deepEqual(ids(ranger, sheaf, sheaf, 10.05), [7, 8, 9]);
	// Harmless, but in their own colours: grey bodies melted into one spot.
	for (const skin of seen(ranger, sheaf, sheaf, 10.05).values()) assert(skin.calm && skin.vivid);
	// The hat stays on its victim until the pack leaps, the heap stays hidden until it bursts.
	const worn = [0, [2, 7, 0, 0, 900, 8]], brawl = [0, [3, 0, 0, 1080], 0, [7, 900, 910, 1]], home = [0, [4, 0, 0, 1130]];
	assert.deepEqual(ids(witch, brawl, worn, 9.95), [7, 8]);
	assert.equal(seen(witch, brawl, brawl, 10.05).get(7).hide, true);
	assert.equal(seen(witch, home, brawl, 10.75).get(7).hide, true);
	assert.deepEqual(ids(witch, home, worn, 10.75), [7, 8], 'the hat alone leaves in time too');
	assert.deepEqual(ids(witch, home, home, 10.85), []);
	// The swallowed ones appear together with the burp.
	const full = [0, 0, [0, 0, 400, 5, 900, 7, 1000], [7, 900, 910, 2]];
	assert.equal(seen(witch, [0, 0, 0, 0], full, 9.95).get(7).hide, true);
	// When the next packet is late the clock runs on, and the new picture does not wait for it.
	assert.deepEqual(ids(ranger, sheaf, [], 10.12, 10.1), [7, 8, 9]);
	assert.deepEqual(ids(witch, home, brawl, 10.92, 10.9), []);
	// The bell falls on a head that is still in sight.
	const bell = [[2, 0, 0, 1000, 7, 0, 0]];
	assert.equal(seen(herald, bell, [], 10.05).has(7), false);
	assert.equal(seen(herald, bell, [], 10.2).get(7).hide, true);
});

test('#687 A new little bell is in sight as soon as it can be butted, however late the next packet is', async () => {
	const { draw } = await import('../public/js/evo-herald.js');
	const chick = { img: {}, cw: 56, ch: 56 }, spots = [];
	const drawn = (extra, prevExtra, tm, t) => {
		let at = 0;
		const stack = [], ctx = { save: () => stack.push(at), restore: () => at = stack.pop(), translate: x => at += x, rotate() {}, scale() {},
			drawImage: img => img === chick.img && spots.push(at) };
		spots.length = 0;
		draw({ ctx, renderer: { sprites: { get: name => name === 'evo_herald_chick' ? chick : null } }, layer: 'front', events: [], own: true,
			game: { view: { b: { tm: 10.1 } } }, extra, prevExtra, tm, t, now: tm, x: 0, y: 0 });
		return [...spots];
	};
	const next = [0, [1, 100, 0, 0, 0, 2, 300, 0, 0, 0]], was = [0, [1, 80, 0, 0, 0]];
	for (const [tm, t, x] of [[10.05, .5, [90]], [10.099, .99, [99.8]], [10.1, 1, [100, 300]], [10.25, 1, [100, 300]]]) {
		const got = drawn(next, was, tm, t);
		assert.equal(got.length, x.length, `${tm}: ${got}`);
		got.forEach((v, i) => assert(Math.abs(v - x[i]) < .01, `${tm}: ${got}`));
	}
	// The very first brood has nothing before it at all.
	assert.deepEqual(drawn(next, null, 10.05, .5), []);
	assert.deepEqual(drawn(next, null, 10.1, 1), [100, 300]);
	assert.deepEqual(drawn(next, next, 10.15, .5), [100, 300], 'and the next packet does not hide it again');
});

test('#762 Верёвка от руки проходит поверх элиты, а витки снимаются с её силуэта', async () => {
	const { drawRope } = await import('../public/js/evo-ranger-rope.js');
	const { ENEMY_TYPES, ST } = await import('../public/shared/content.js');
	const { E_STRIDE } = await import('../public/js/game.js');
	const body = Array(E_STRIDE).fill(0);
	body[0] = 9;
	body[1] = ENEMY_TYPES.indexOf('ghoul');
	body[5] = ST.elite;
	const game = { view: { b: { e: body } }, enemyPos: id => id === 9 ? { x: 65, y: 0 } : { x: 100, y: 0 } };
	const rope = { img: {}, cw: 32, ch: 8 };
	for (const phase of [1, 2]) {
		let state = { clip: false, x: 0 };
		const stack = [], segments = [];
		const ctx = {
			globalAlpha: 1, save() { stack.push({ ...state }); }, restore() { state = stack.pop(); },
			beginPath() {}, rect() {}, moveTo() {}, arc() {}, rotate() {},
			clip() { state.clip = true; }, translate(x) { state.x += x; },
			drawImage() { segments.push({ ...state }); },
		};
		const renderer = { sprites: { get: key => key === 'evo_ranger_rope' ? rope : null } };
		drawRope({ game, ctx, renderer, layer: 'front', events: [], own: true, x: 0, y: 0, tm: 1, t: 1,
			extra: [[phase, 0, 300, 1, 100, 0, 350, 1, 0, 2, 3, 4, 5, 6, 7]] });
		assert(segments.some(s => s.clip), 'витки обходят элиту');
		const hand = segments.filter(s => s.x === 10);
		assert(hand.length && hand.every(s => !s.clip), 'верёвка от руки рисуется без выреза');
		assert.equal(stack.length, 0);
	}
});

test('#762 Веер у хозяина и напарника после переподключения раскрывается за 0,1 с, до девяти ножей на Следопыта', async () => {
	const { Room } = await import('./game.js');
	const { tickArsenal } = await import('./arsenal-combat.js');
	const { gearOf } = await import('../public/shared/arsenal.js');
	const { SnapshotDecoder } = await import('../public/js/snapshot-codec.js');
	const { Game } = await import('../public/js/game.js');
	const { Renderer } = await import('../public/js/render.js');
	const { drawKnives } = await import('../public/js/evo-ranger-recall.js');
	const clients = new Map();
	function connect(pid) {
		const game = new Game({});
		game.me = pid;
		clients.set(pid, { game, decoder: new SnapshotDecoder() });
	}
	connect(1);
	connect(2);
	const room = new Room('VOLLEY', (pid, msg, wire) => {
		const client = clients.get(pid);
		if (!client) return;
		if (msg.t === 'start') client.game.begin(msg);
		if (msg.t === 's') client.game.onSnapshot(client.decoder.decode(JSON.parse(wire)));
	}, { smithy: true, forgeItems: true, forgeLevels: true });
	// A normal lobby has unique heroes. Force eight overlapping throws for the renderer budget.
	for (let pid = 1; pid <= 8; pid++) {
		assert.equal(room.addPlayer(pid, 'Игрок ' + pid, 'ranger'), null);
		room.members.get(pid).hero = 'ranger';
	}
	assert(room.start());
	for (const h of room.heroes.values()) {
		h.x = h.pid * 32;
		h.y = 0;
		h.arsenal = gearOf(['rangerRecall', 'rangerVolley']);
	}
	room.time = 10;
	tickArsenal(room, 1 / 30);
	room.snapshot();

	function throwAndDraw(count) {
		room.time += 12;
		for (const h of room.heroes.values()) {
			const knives = Array.from({ length: count }, (_, id) => ({ id, x: h.x, y: h.y, hit: new Set() }));
			h.arsenalState.rangerKnives = { id: count, ground: [], casts: [{ dir: { x: 1, y: 0 }, at: room.time - .2, hits: new Map(), total: count, knives }] };
		}
		const h = room.heroes.get(1);
		room.addProjectile(h, 'knife', 0, 600, 1, 1, .667, null);
		tickArsenal(room, 1 / 30);
		room.addProjectile(h, 'bolt', 0, 600, 1, 1, .667, null);
		room.snapshot();
		for (const [me, { game }] of clients) {
			game.view.tm = room.time;
			game.advanceShots();
			assert.equal(game.shots.size, count * 8 + 2);
			const images = [], stack = [];
			const ctx = {
				globalAlpha: 1,
				save() { stack.push(this.globalAlpha); }, restore() { this.globalAlpha = stack.pop(); },
				translate(x, y) { this.pos = [x, y]; }, rotate() {}, setTransform() {},
				drawImage(sheet, ...args) { images.push({ sheet, size: args.slice(-2), pos: this.pos, alpha: this.globalAlpha }); },
			};
			const renderer = Object.assign(Object.create(Renderer.prototype), { visible: () => true, lite: true,
				sprites: { ready: true, get: img => ({ img, cw: 96, ch: 32, ax: 48, ay: 16 }) } });
			const ordinary = renderer.drawRangerVolleys(ctx, game);
			const perHero = Math.min(9, count);
			assert.equal(images.length, 8 * perHero);
			assert(images.every(i => i.sheet === 'evo_ranger_recall' && i.size.join(',') === '60,20'));
			assert.equal(images.filter(i => i.alpha === 1).length, perHero);
			assert.equal(images.filter(i => i.alpha === .7).length, 7 * perHero);
			const fan = [...game.shots.values()].filter(s => s.volleyPid === me);
			const selected = fan.filter(s => s.volleyLane !== null);
			assert.equal(selected.length, perHero);
			assert.equal(selected[0], fan[0]);
			assert.equal(selected.at(-1), fan.at(-1));
			for (let lane = 1; lane < perHero; lane++) {
				const gap = fan.indexOf(selected[lane]) - fan.indexOf(selected[lane - 1]);
				const step = (count - 1) / (perHero - 1);
				assert(gap === Math.floor(step) || gap === Math.ceil(step), 'равномерный выбор траекторий');
			}
			images.length = 0;
			assert.equal(ordinary.length, 2);
			renderer.drawProjectiles(ctx, ordinary, room.time);
			assert.deepEqual(images.map(i => i.sheet), ['knife', 'bolt']);
			images.length = 0;
			game.applyEffects();
			game.updateEffects(0);
			for (const [pid, events] of game.forgeFx) {
				drawKnives({ ctx, renderer, layer: 'front', events, own: pid === me, tm: room.time, x: 0, y: 0 });
			}
			const swings = images.filter(i => i.sheet === 'evo_ranger_bite');
			assert.equal(swings.length, 8);
			assert(swings.every(i => i.size.join(',') === '64,40'));
			function drawOwnAt(age) {
				game.view.tm = room.time + age;
				game.advanceShots();
				images.length = 0;
				renderer.drawRangerVolleys(ctx, game);
				const own = images.filter(i => i.alpha === 1);
				assert.equal(own.length, perHero);
				return own;
			}
			const open = drawOwnAt(.1);
			for (let i = 1; i < perHero; i++) {
				// Project the two 60×20 sprite rectangles onto the first knife's transverse axis.
				const a = Math.atan2(selected[i - 1].vy, selected[i - 1].vx);
				const delta = Math.atan2(selected[i].vy, selected[i].vx) - a;
				const [x, y] = open[i].pos, [px, py] = open[i - 1].pos;
				const spacing = (y - py) * Math.cos(a) - (x - px) * Math.sin(a);
				assert(spacing > 10 + 10 * Math.abs(Math.cos(delta)) + 30 * Math.abs(Math.sin(delta)), 'между силуэтами есть зазор через 0,1 с');
			}
			const settled = drawOwnAt(.35);
			assert.deepEqual(settled.map(i => i.pos), selected.map(s => [s.x, s.y - 8]), 'ножи идут по настоящим траекториям');
			renderer.sprites.get = () => null;
			assert.equal(renderer.drawRangerVolleys(ctx, game).length, 8 * perHero + 2, 'пока грузится графика, остаются обычные силуэты');
		}
	}

	throwAndDraw(24);
	connect(2);
	room.resync(2);
	assert.equal(clients.get(2).game.shots.size, 0, 'после F5 старый веер не повторяется');
	for (let count = 1; count <= 24; count++) throwAndDraw(count);
});
