// #432 «Круг у костра» in the lobby: the weekday board as tablets, the fire with the bundles laid around it, and the
// shared opening where everyone who laid a bundle picks one thing from ANY bundle of the circle (server/circle.js).
// Nothing calls the player back: no notifications, no waiting for anyone (calm.md rules 9–10) — a circle of one is
// just as good as the shop's solo opening.
import { renderBoard, renderScene, closeScene, bundleIcon } from './shop.js';
import { CAMPFIRE_FILE } from '/shared/bundles-atlas.js';
import { caseWord } from '/shared/bundles.js';
import { shopItem } from '/shared/shop.js';

function mk(doc, tag, cls, text) {
	const n = doc.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}

export function setupCircle({ net, shop, sound = null, toast = () => {}, me = () => null, getName = () => '', doc = document, win = window, now = () => Date.now() }) {
	const $ = (id) => doc.getElementById(id);
	const root = $('lobby-circle');
	const scene = $('bundle-scene');
	const st = { c: { laid: [], phase: 'idle' }, lobby: null, sceneId: null, done: null };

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
		put.textContent = mine ? 'Забрать свёрток' : bag.cases > 0 ? `Положить свёрток (${bag.cases})` : 'Свёртков нет';
		put.disabled = !mine && !(bag.cases > 0);
		const open = $('circle-open');
		open.hidden = !st.c.laid.length;
		open.textContent = st.c.laid.length > 1 ? `Вскрыть кругом (${st.c.laid.length})` : 'Вскрыть';
		const hint = $('circle-hint');
		hint.textContent = st.c.laid.length
			? 'Каждый, кто положил свёрток, выберет одну вещь из любого свёртка круга. У хозяина ничего не пропадает.'
			: bag.cases > 0 ? `У вас ${bag.cases} ${caseWord(bag.cases)}. Положите к костру — вскроем вместе, или вскройте в лавке.` : 'Свёртки дают будники: три печати — свёрток.';
	}

	function showPick() {
		const c = st.c;
		if (!scene || c.phase !== 'pick') return;
		const pid = me();
		const myBundle = c.bundles.findIndex((b) => b.pid === pid);
		const picker = c.pickers.includes(pid);
		const own = new Set(shop.bag().own);
		const chosen = c.picks?.[pid] ?? null;
		const can = (i) => {
			const b = c.bundles[i];
			if (!picker) return 'Только для тех, кто положил свёрток';
			if (b.pid === pid) return true;
			if (!b.content.id) return 'Огарки — только хозяину';
			if (own.has(b.content.id)) return 'Уже есть';
			return true;
		};
		const fresh = st.sceneId !== c.id;
		st.sceneId = c.id;
		renderScene(scene, {
			title: `Круг у костра (${c.bundles.length})`,
			bundles: c.bundles.map((b) => ({ name: b.name, content: b.content, mine: b.pid === pid })),
			pick: picker ? { can, chosen, endsAt: c.endsAt, onPick: (i) => net.send({ t: 'circle', op: 'pick', i }) } : null,
			getName, sound: fresh ? sound : null, win, doc, now,
			timers: fresh ? undefined : { set: (fn) => fn() },
			onClose: picker ? null : () => closeScene(scene),
		});
		if (myBundle < 0 && !picker) scene.querySelector('.bscene-close')?.focus();
	}

	function showDone(msg) {
		const c = st.last;
		if (!scene || !c || c.id !== msg.id) return;
		const pid = me();
		const taken = c.bundles.map(() => []);
		for (const g of msg.got ?? []) {
			const who = c.bundles.find((b) => b.pid === g.pid)?.name ?? '';
			taken[g.i]?.push(g.pid === pid ? 'вы' : who);
		}
		renderScene(scene, {
			title: 'Круг у костра: выбор сделан',
			bundles: c.bundles.map((b, i) => ({ name: b.name, content: b.content, mine: b.pid === pid, taken: taken[i] })),
			getName, win, doc, now, timers: { set: (fn) => fn() },
			onClose: () => closeScene(scene),
		});
		const g = (msg.got ?? []).find((x) => x.pid === pid);
		const it = g && shopItem(c.bundles[g.i]?.content.id);
		if (it) toast(`Из круга у вас: «${it.name}» — наденьте на полке лавки`, 'info');
		scene.querySelector('.bscene-close')?.focus();
	}

	$('circle-put')?.addEventListener('click', () => {
		if (laidMine()) {
			net.send({ t: 'circle', op: 'take' });
			return;
		}
		const b = shop.bag();
		sound?.bundlePut?.();
		net.send({ t: 'circle', op: 'put', ...(shop.srv ? {} : { w: { own: b.own, pity: b.pity, cases: b.cases } }) });
	});
	$('circle-open')?.addEventListener('click', () => net.send({ t: 'circle', op: 'open' }));

	net.on('circle', (msg) => {
		st.c = { laid: Array.isArray(msg.laid) ? msg.laid : [], phase: msg.phase, id: msg.id, bundles: msg.bundles ?? [], picks: msg.picks ?? {}, pickers: msg.pickers ?? [], endsAt: now() + (Number(msg.left) || 0) };
		if (msg.phase === 'pick') {
			st.last = st.c;
			showPick();
		}
		render();
	});
	net.on('circle-done', (msg) => showDone(msg));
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
			st.lobby = null;
			st.c = { laid: [], phase: 'idle' };
			closeScene(scene);
			render();
		},
		inCircle: () => laidMine(),
		render,
	};
}
