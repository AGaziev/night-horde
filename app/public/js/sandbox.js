// #708. The sandbox of the lobby: the hero on a meadow of his own, the move to repeat and the evolutions to switch.
// The fight itself is an ordinary run for the rest of the client. The server says what is on and what has worked.
import { evolutionCards, evolutionPairs } from '/shared/evolutions.js';
import { MOVES } from '/shared/card-brief.js';
import { sandboxHint } from '/shared/sandbox.js';
import { readyCount } from '/shared/camp.js';
import { moveIcon, weaponIcon } from './smithy.js';

const KEYS = { run: 'WASD', turn: 'WASD', stop: 'отпусти WASD', dash: 'Пробел' };
const PRAISE = 'Получилось!';

export function setupSandbox({ net, sound, me, hud, notify, doc = document, win = window }) {
	const $ = id => doc.getElementById(id);
	const el = (tag, cls, ...parts) => {
		const n = doc.createElement(tag);
		n.className = cls;
		n.append(...parts);
		return n;
	};
	const root = $('sandbox'), moves = $('sandbox-moves'), live = $('sandbox-live'), squad = $('sandbox-squad');
	const tabs = $('sandbox-tabs'), grower = $('sandbox-grow'), exit = $('sandbox-leave');
	const told = new Set(); // moves already said aloud since the panel was drawn
	let on = null, pairs = [], asked = false, last = null, startAt = 0, timer = 0;

	const ask = (evo, grow, op = 'set') => net.send({ t: 'sandbox', op, evo, grow });
	const pair = () => pairs.find(([first]) => first === on.evo);
	// A click must not keep the focus: the next Space is the dash. The keyboard stays where it was.
	const press = act => e => { act(); if (e.detail) e.currentTarget.blur(); };

	function choose(evo) {
		if (on && evo && evo !== on.evo) ask(evo, on.grow);
	}
	const grow = () => { if (on) ask(on.evo, !on.grow); };
	function leave() {
		if (!on) return;
		asked = true;
		net.send({ t: 'sandbox', op: 'leave' });
	}

	function row(id) {
		const { move, line } = sandboxHint(id), badge = el('span', 'sandbox-praise', PRAISE);
		// Always in the page, seen only after a success. A screen reader hears of it from the live status.
		badge.setAttribute('aria-hidden', 'true');
		const n = el('li', 'sandbox-move', ...(move ? [moveIcon(move, 32), el('b', '', MOVES[move]), el('kbd', '', KEYS[move])] : []),
			el('span', 'sandbox-text', el('em', '', evolutionCards[id][2]), line), badge);
		n.dataset.card = id;
		return n;
	}
	function draw() {
		const [first, then] = pair();
		moves.replaceChildren(...(on.grow ? [first, then] : [first]).map(row));
		live.textContent = '';
		told.clear();
		const focused = tabs.contains(doc.activeElement) ? doc.activeElement.dataset.evo : null;
		tabs.replaceChildren(...pairs.map(([id], i) => {
			const tab = el('button', 'sandbox-tab', el('kbd', '', String(i + 1)), weaponIcon(id), el('b', '', evolutionCards[id][2]));
			tab.type = 'button';
			tab.dataset.evo = id;
			tab.setAttribute('aria-pressed', String(id === on.evo));
			tab.setAttribute('aria-keyshortcuts', String(i + 1));
			tab.addEventListener('click', press(() => choose(id)));
			return tab;
		}));
		if (focused) [...tabs.children].find(tab => tab.dataset.evo === focused)?.focus({ preventScroll: true });
		grower.replaceChildren(el('kbd', '', '4'), weaponIcon(then), el('b', '', evolutionCards[then][2]),
			el('span', '', on.grow ? 'развитие включено' : 'добавить развитие'));
		grower.setAttribute('aria-pressed', String(on.grow));
	}

	function drawSquad() {
		const others = (last?.players?.length ?? 0) > 1, left = startAt ? Math.max(0, Math.ceil((startAt - win.performance.now()) / 1000)) : 0;
		const { ready, total } = readyCount(last?.players);
		const text = startAt ? `Забег начнётся через ${left} с` : !others ? ''
			: last.host === me() ? `Отряд ждёт старта в лобби · готовы ${ready} из ${total}` : `Старт сразу перенесёт в забег · готовы ${ready} из ${total}`;
		squad.hidden = !text;
		if (squad.textContent !== text) squad.textContent = text;
	}

	function end() {
		on = null;
		asked = false;
		win.clearInterval(timer);
		timer = 0;
		root.hidden = true;
		hud.classList.remove('in-sandbox');
	}

	// Every `start`: the meadow opens or changes, a real run takes the panel away.
	function begin(msg) {
		const { sandbox } = msg;
		if (!sandbox || !evolutionCards[sandbox.evo]) return end();
		pairs = evolutionPairs(evolutionCards[sandbox.evo][7]);
		on = { evo: sandbox.evo, grow: !!sandbox.grow };
		asked = false;
		root.hidden = false;
		hud.classList.add('in-sandbox');
		draw();
		drawSquad();
		timer ||= win.setInterval(drawSquad, 250);
	}

	// True while the player stays on the meadow: the lobby is told apart, the screen is not.
	function lobby(msg) {
		last = msg;
		startAt = msg.startsAt == null ? 0 : win.performance.now() + msg.startsAt - msg.serverNow;
		if (!on) return false;
		if (msg.players?.find(p => p.pid === me())?.sandbox) {
			drawSquad();
			return true;
		}
		if (!asked) notify('Песочница закрыта: в лобби сменились условия');
		end();
		return false;
	}

	net.on('sandbox', ({ done }) => {
		const n = on && [...moves.children].find(li => li.dataset.card === done);
		if (!n) return;
		// Start the flash again even when the last one is still on.
		n.classList.remove('worked');
		void n.offsetWidth;
		n.classList.add('worked');
		if (!told.has(done)) live.textContent = evolutionCards[done][2] + '. ' + PRAISE;
		told.add(done);
		sound.card('pick');
	});
	grower.addEventListener('click', press(grow));
	exit.addEventListener('click', press(leave));

	return {
		get active() { return !!on; },
		// For the voices of the chat the meadow is a part of the lobby: the squad is there.
		speechScreen: screen => (on ? 'lobby' : screen),
		open: evo => ask(evo, false, 'open'),
		// 0–2 choose an evolution, 3 is the development.
		key(i) {
			if (i === 3) grow();
			else if (pairs[i]) choose(pairs[i][0]);
			else return false;
			return true;
		},
		begin, lobby, leave, end,
	};
}
