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
	const st = { c: { laid: [], phase: 'idle' }, lobby: null, sceneId: null };

	const laidMine = () => st.c.laid.some((l) => l.pid === me());

	const widget = mountFire(doc, toggle, openCircle);
	const header = doc.querySelector('#camp-menu');
	const put = $('circle-put');
	const open = $('circle-open');
	let pending = null;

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
		root.hidden = !lobby || lobby.ruleset === 'horde';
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
		if (!scene || !st.lobby || c.phase !== 'open' || st.sceneId === c.id) return;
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
		if (!shop.canReserve()) return;
		// The guest wallet lock can outlive this room. Keep both controls inert until
		// the server confirms the put, without inventing a local contribution.
		const request = {};
		pending = request;
		render();
		sound?.bundlePut?.();
		shop.reserve(me(), {
			current: () => pending === request,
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
		pending = null;
		shop.release(me());
		st.lobby = null;
		st.c = { laid: [], phase: 'idle' };
		closeScene(scene);
		render();
	}

	net.on('start', () => { if (st.lobby) leave(); });
	// A reconnect only replays a nonempty circle, after the lobby packet.
	net.on('welcome', () => {
		pending = null;
		st.c = { laid: [], phase: 'idle' };
		render();
	});
	function refused() {
		if (!pending) return;
		pending = null;
		shop.release(me());
		render();
	}
	// Circle.put refusals have no op or code. Other room errors must never
	// cancel the guest's reservation while its acknowledgement is in flight.
	net.on('err', ({ msg, shop }) => {
		if (shop === 'version' || [
			'Круг уже вскрыт', 'У костра нет места', 'Свёрток уже у костра', 'Свёртков нет — их дают будники',
		].includes(msg)) refused();
	});
	net.on('send-error', ({ messages }) => {
		if (messages.some(m => m.t === 'circle' && m.op === 'put')) refused();
	});
	net.on('circleVow', msg => { st.fulfilled = msg.id; });
	net.on('circle', (msg) => {
		if (msg.phase === 'open' || msg.laid?.some(l => l.pid === me())) pending = null;
		else if (!pending) shop.release(me());
		st.c = { laid: Array.isArray(msg.laid) ? msg.laid : [], phase: msg.phase, id: msg.id, left: msg.left, bundles: msg.bundles ?? [] };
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
			render();
			showOpen();
		},
		leave,
		inCircle: () => laidMine() || st.c.phase === 'open' && st.c.bundles.some(b => b.pid === me()),
		render,
	};
}
