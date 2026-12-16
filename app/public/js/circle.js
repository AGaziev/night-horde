// #432/#484 «Круг у костра» in the lobby: the weekday board as tablets, the fire with the bundles laid around it, and the
// shared opening: the bundles flare up together and everyone gets what their own bundle held (server/circle.js).
// Nothing calls the player back: no notifications, no waiting for anyone (calm.md rules 9–10) — a circle of one is
// just as good as the shop's solo opening.
import { renderBoard, renderScene, closeScene, bundleIcon } from './shop.js';
import { CAMPFIRE_FILE } from '/shared/bundles-atlas.js';

function mk(doc, tag, cls, text) {
	const n = doc.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}

export function setupCircle({ net, shop, sound = null, me = () => null, getName = () => '', doc = document, win = window, now = () => Date.now() }) {
	const $ = (id) => doc.getElementById(id);
	const root = $('lobby-circle');
	const scene = $('bundle-scene');
	const st = { c: { laid: [], phase: 'idle' }, lobby: null, sceneId: null };

	const laidMine = () => st.c.laid.some((l) => l.pid === me());

	function render() {
		if (!root) return;
		const lobby = st.lobby;
		root.hidden = !lobby || lobby.ruleset === 'horde';
		if (root.hidden) return;
		const bag = shop.bag();
		const board = $('circle-board');
		if (board) renderBoard(board, bag, { day: shop.day(), compact: true, doc });
		const fire = $('circle-fire');
		if (fire) fire.style.backgroundImage = `url(${CAMPFIRE_FILE})`;
		const laid = $('circle-laid');
		laid.replaceChildren(...st.c.laid.map((l) => {
			const b = mk(doc, 'div', 'circle-bundle' + (l.pid === me() ? ' mine' : ''));
			b.append(bundleIcon('bundle:0', 32, doc), mk(doc, 'span', 'small', l.pid === me() ? 'ваш' : l.name));
			return b;
		}));
		const put = $('circle-put');
		const mine = laidMine();
		put.textContent = mine ? 'Забрать' : bag.cases > 0 ? `Положить (${bag.cases})` : 'Свёртков нет';
		put.disabled = !mine && !(bag.cases > 0);
		const open = $('circle-open');
		open.hidden = !st.c.laid.length;
		open.textContent = `Вскрыть (${st.c.laid.length})`;
		// The rules are behind «?» next to the title (index.html #circle-rules): the fire, the bundles and the buttons say
		// the rest (DESIGN.md «Интерфейс без пояснений»).
		const hint = $('circle-hint');
		const vow = shop.vowInfo?.();
		hint.textContent = vow ? 'Зарок · ' + vow.name + ' · ' + vow.condition : '';
		hint.hidden = !vow;
	}

	// The opening: every bundle of the circle with its owner's name. The scene plays once per circle; the server hands
	// out the things when the opening is over and the scene stays until «Готово».
	function showOpen() {
		const c = st.c;
		if (!scene || c.phase !== 'open' || st.sceneId === c.id) return;
		st.sceneId = c.id;
		const pid = me();
		renderScene(scene, {
			title: `Круг у костра (${c.bundles.length})`,
			bundles: c.bundles.map((b) => ({ name: b.name, content: b.pid === pid && st.fulfilled === c.id ? { ...b.content, fulfilled: true } : b.content, mine: b.pid === pid })),
			getName, sound, win, doc, now, elapsed: Math.max(0, 2200 - (c.left ?? 2200)),
			onClose: () => closeScene(scene),
		});
		scene.querySelector('.bscene-close')?.focus();
	}

	$('circle-put')?.addEventListener('click', () => {
		if (laidMine()) {
			net.send({ t: 'circle', op: 'take' });
			return;
		}
		sound?.bundlePut?.();
		shop.reserve(me());
	});
	$('circle-open')?.addEventListener('click', () => net.send({ t: 'circle', op: 'open' }));

	net.on('circleVow', msg => { st.fulfilled = msg.id; });
	net.on('circle', (msg) => {
		if (msg.phase === 'idle' && !msg.laid?.some(l => l.pid === me())) shop.release(me());
		st.c = { laid: Array.isArray(msg.laid) ? msg.laid : [], phase: msg.phase, id: msg.id, left: msg.left, bundles: msg.bundles ?? [] };
		showOpen();
		render();
	});
	net.on('circleCheck', msg => shop.checkReserve(me(), msg.id));
	net.on('bundle', (msg) => shop.guestBundle(msg));
	shop.onWear(() => render());

	return {
		// The lobby message: the circle shows in a lobby of a hero room; a new lobby starts with an empty circle.
		lobby(msg) {
			if (st.lobby?.code !== msg?.code) st.c = { laid: [], phase: 'idle' };
			st.lobby = msg;
			render();
		},
		leave() {
			shop.release(me());
			st.lobby = null;
			st.c = { laid: [], phase: 'idle' };
			closeScene(scene);
			render();
		},
		inCircle: () => laidMine() || st.c.phase === 'open' && st.c.bundles.some(b => b.pid === me()),
		render,
	};
}
