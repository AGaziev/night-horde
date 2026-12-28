// #432/#484 «Круг у костра» in the lobby: the weekday board as tablets, the fire with the bundles laid around it, and the
// shared opening: the bundles flare up together and everyone gets what their own bundle held (server/circle.js).
// Nothing calls the player back: no notifications, no waiting for anyone (calm.md rules 9–10) — a circle of one is
// just as good as the shop's solo opening.
import { renderBoard, renderScene, closeScene, bundleIcon } from './shop.js';
import { CAMP_FIRE } from '/shared/camp.js';
import { caseWord } from '/shared/bundles.js';
import { CAMPFIRE_FILE } from '/shared/bundles-atlas.js';

function mk(doc, tag, cls, text) {
	const n = doc.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}

function bindAction(button, action) {
	button?.addEventListener('keydown', e => {
		if (e.key === 'Enter' && e.repeat) e.preventDefault();
	});
	button?.addEventListener('click', action);
}

function mountFire(doc, toggle, open) {
	const stage = doc.querySelector('.camp-stage');
	if (!stage) return;
	const box = mk(doc, 'section', 'camp-circle');
	box.setAttribute('aria-label', 'Круг у костра');
	box.style.left = `${CAMP_FIRE.left + CAMP_FIRE.size / 2}px`;
	box.style.top = `${CAMP_FIRE.top}px`;
	const label = mk(doc, 'span', 'camp-circle-label');
	label.setAttribute('role', 'status');
	const put = mk(doc, 'button', 'camp-circle-put');
	const reveal = mk(doc, 'button', 'camp-circle-open');
	put.type = reveal.type = 'button';
	bindAction(put, toggle);
	bindAction(reveal, open);
	box.append(bundleIcon('bundle:0', 64, doc), label, put, reveal);
	box.hidden = true;
	stage.append(box);
	return { box, label, put, reveal };
}

export function setupCircle({ net, shop, sound = null, me = () => null, getName = () => '', doc = document, win = window, now = () => Date.now() }) {
	const $ = (id) => doc.getElementById(id);
	const root = $('lobby-circle');
	const scene = $('bundle-scene');
	const st = { c: { laid: [], phase: 'idle' }, lobby: null, onMeadow: false, sceneId: null };

	const laidMine = () => st.c.laid.some((l) => l.pid === me());

	const widget = mountFire(doc, toggle, openCircle);
	const header = doc.querySelector('#camp-menu');
	const put = $('circle-put');
	const open = $('circle-open');
	let pending = null;

	function cancelPending() {
		if (pending) net.cancelQueued?.(pending.message);
		pending = null;
	}

	// После F5 у новой страницы нет ожидающих команд. Общий кошелёк нужен также
	// другим вкладкам: сверяем только запись этого игрока и сохраняем квитанции.
	function reconcile(forget = false) {
		const pid = me();
		if (pending || pid == null) return;
		if (laidMine()) {
			shop.confirmReserve(pid, st.lobby?.code, () => me() === pid && laidMine());
		} else {
			shop.release(pid, forget, st.putKey);
		}
	}

	function renderFire(mine, count, canPut) {
		if (!widget) return;
		const { box, label, put, reveal } = widget;
		const focus = doc.activeElement;
		box.hidden = root.hidden || st.c.phase !== 'idle' || scene?.open || (!count && !canPut);
		put.hidden = !mine && !canPut;
		put.textContent = mine ? 'Забрать' : count ? 'Добавить свой' : 'Положить к огню';
		put.setAttribute('aria-disabled', String(!!pending));
		reveal.hidden = !count;
		reveal.textContent = count > 1 ? 'Вскрыть вместе' : 'Вскрыть';
		const owner = count === 1 ? st.c.laid[0].name : '';
		const total = count ? `${count} ${caseWord(count)}` : '';
		const title = owner ? `${owner} · ${total}` : total;
		if (label.title !== title) {
			label.title = title;
			label.replaceChildren(mk(doc, 'span', 'camp-circle-owner', owner), mk(doc, 'span', '', owner ? ' · ' + total : total));
		}
		// Never move focus to opening when a contribution changes under Enter.
		const lostFocus = (focus === put && (box.hidden || put.hidden)) || (focus === reveal && (box.hidden || reveal.hidden));
		if (lostFocus && !root.hidden) {
			header?.focus({ preventScroll: true });
		}
	}

	function render() {
		if (!root) return;
		const lobby = st.lobby;
		root.hidden = !lobby || st.onMeadow || lobby.ruleset === 'horde';
		const mine = laidMine();
		const count = st.c.laid.length;
		const canPut = st.c.phase === 'idle' && (!!pending || shop.canReserve());
		renderFire(mine, count, canPut);
		if (root.hidden) return;
		const bag = shop.bag();
		const board = $('circle-board');
		if (board) renderBoard(board, bag, { day: shop.day(), compact: true, smithy: !!lobby.smithy, forgeItems: !!lobby.forgeItems, doc });
		const fire = $('circle-fire');
		if (fire) fire.style.backgroundImage = `url(${CAMPFIRE_FILE})`;
		const laid = $('circle-laid');
		laid.replaceChildren(...st.c.laid.map((l) => {
			const b = mk(doc, 'div', 'circle-bundle' + (l.pid === me() ? ' mine' : ''));
			b.append(bundleIcon('bundle:0', 32, doc), mk(doc, 'span', 'small', l.pid === me() ? 'ваш' : l.name));
			return b;
		}));
		const focused = doc.activeElement;
		put.textContent = mine ? 'Забрать' : bag.cases > 0 ? `Положить (${bag.cases})` : 'Свёртков нет';
		put.disabled = !mine && !canPut;
		put.setAttribute('aria-disabled', String(!!pending || put.disabled));
		open.hidden = !count;
		open.textContent = count > 1 ? 'Вскрыть вместе' : 'Вскрыть (1)';
		if ((focused === open && open.hidden) || (focused === put && put.disabled)) {
			(put.disabled ? $('camp-circle-dialog')?.querySelector('button') : put)?.focus();
		}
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
		// #689: out of the lobby the player still reads the results; the scene waits for circle.lobby().
		if (!scene || !st.lobby || st.onMeadow || c.phase !== 'open' || st.sceneId === c.id) return;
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

	function toggle(event) {
		if (root.hidden || st.c.phase !== 'idle' || pending || event.detail > 1) return;
		if (laidMine()) {
			net.send({ t: 'circle', op: 'take' });
			return;
		}
		if (net.connected === false || !shop.canReserve()) return;
		// The guest wallet lock can outlive this room. Keep both controls inert until
		// the server confirms the put, without inventing a local contribution.
		const request = {};
		pending = request;
		render();
		sound?.bundlePut?.();
		shop.reserve(me(), {
			room: st.lobby?.code, putKey: st.putKey,
			current: () => pending === request && net.connected !== false,
			send(message) {
				request.message = message;
				net.send(message);
			},
			failed() {
				if (pending !== request) return;
				pending = null;
				render();
			},
		});
	}

	function openCircle() {
		if (!root.hidden && st.c.phase === 'idle' && st.c.laid.length) net.send({ t: 'circle', op: 'open' });
	}

	bindAction(put, toggle);
	bindAction(open, openCircle);
	scene?.addEventListener('close', render);

	function leave() {
		cancelPending();
		st.lobby = null;
		st.onMeadow = false;
		st.c = { laid: [], phase: 'idle' };
		closeScene(scene);
		reconcile(true);
		render();
	}

	net.on('start', msg => {
		if (msg.sandbox) {
			// Поляна остаётся частью лобби. Кошелёк участвует во вскрытии, окно остаётся у костра.
			st.onMeadow = true;
			if (scene?.open) closeScene(scene);
			render();
		} else if (st.lobby) leave();
	});
	// При возврате ждём снимок Круга, в том числе пустого.
	net.on('welcome', () => {
		cancelPending();
		st.c = { laid: [], phase: 'idle' };
		render();
	});
	function refused(forget = true) {
		if (!pending) return;
		cancelPending();
		reconcile(forget);
		render();
	}
	net.on('status', ({ connected }) => { if (!connected) refused(false); });
	// К концу восстановления известны и состояние комнаты, и тип кошелька.
	net.on('prog', () => queueMicrotask(() => reconcile()));
	// Circle.put refusals have no op or code. Other room errors must never
	// cancel the guest's reservation while its acknowledgement is in flight.
	net.on('err', ({ msg, shop }) => {
		if (shop === 'version' || [
			'Круг уже вскрыт', 'У костра нет места', 'Свёрток уже у костра', 'Свёртков нет — их дают будники',
		].includes(msg)) refused();
	});
	net.on('send-error', ({ messages, unsent }) => {
		if (pending && messages.includes(pending.message)) refused(!!unsent);
	});
	net.on('lobby', msg => { st.putKey = msg.players?.find(p => p.pid === me())?.putKey; });
	net.on('circleVow', msg => { st.fulfilled = msg.id; });
	net.on('circle', (msg) => {
		const wasMine = laidMine();
		st.c = { laid: Array.isArray(msg.laid) ? msg.laid : [], phase: msg.phase, id: msg.id, left: msg.left, bundles: msg.bundles ?? [] };
		const mine = st.c.laid.find(l => l.pid === me());
		if (mine) {
			if (mine.putKey) st.putKey = mine.putKey;
			cancelPending();
		}
		reconcile(wasMine && !mine);
		render();
		showOpen();
	});
	net.on('circleCheck', msg => shop.checkReserve(me(), msg.id));
	net.on('bundle', (msg) => shop.guestBundle(msg));
	shop.onWear(() => render());

	return {
		// The lobby message: the circle shows in a lobby of a hero room; a new lobby starts with an empty circle.
		lobby(msg) {
			if (st.lobby && st.lobby.code !== msg?.code) leave();
			if (msg?.ruleset === 'horde') refused();
			st.lobby = msg;
			// При F5 снимок лобби приходит до состояния Круга и старта поляны.
			st.onMeadow = !!msg?.players?.find(p => p.pid === me())?.sandbox;
			render();
			showOpen();
		},
		leave,
		inCircle: () => laidMine() || st.c.phase === 'open' && st.c.bundles.some(b => b.pid === me()),
		render,
	};
}
