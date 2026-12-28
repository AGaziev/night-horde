// Room text chat widget (#13): one panel for the lobby and the run. Text is rendered only via textContent.
import { CHAT, sanitizeChatText } from '/shared/chat.js';

const PENDING_MS = 8000; // no echo by then: show "not sent" and offer a retry with the same id
const INTERACTIVE = 'input,textarea,select,button,summary,a[href],[contenteditable="true"]';

function randomCid() {
	const bytes = new Uint8Array(12);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 20);
}

export function setupChat({ net, onLive = () => {}, onRoom = () => {}, decorate = null, onChange = () => {}, newCid = randomCid, win = window, doc = document, timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) } }) {
	const $ = (id) => doc.getElementById(id);
	const root = $('chat'), toggle = $('chat-toggle'), badge = $('chat-unread'), panel = $('chat-panel');
	const list = $('chat-log'), form = $('chat-form'), field = $('chat-input'), close = $('chat-close');
	let code = null, me = null, open = false, visible = false, unread = 0;
	let historyPart = null, latest = 0;
	let messages = []; // {id?, cid, pid, name, text, state: 'sent'|'pending'|'failed', error?}
	const waits = new Map(); // cid -> timer

	const el = (tag, cls, text) => {
		const n = doc.createElement(tag);
		if (cls) n.className = cls;
		if (text !== undefined) n.textContent = text;
		return n;
	};

	function row(m) {
		const li = el('li', `chat-msg${m.pid === me ? ' mine' : ''}${m.state === 'sent' ? '' : ' ' + m.state}`);
		const author = el('span', 'chat-author', m.name);
		// #139: the author's sign and title from «Лавка Свечника» (decorate is given by main.js).
		if (decorate && (m.sign || m.title)) {
			const name = el('span', '', m.name);
			author.textContent = '';
			author.append(name);
			decorate(name, { sign: m.sign, title: m.title, facets: m.facets });
		}
		li.append(author, el('span', 'chat-text', m.text));
		if (m.state === 'pending') li.append(el('span', 'chat-note', 'отправка…'));
		if (m.state === 'failed') {
			li.append(el('span', 'chat-note', `не отправлено: ${m.error}`));
			const retry = el('button', 'chat-retry', 'Повторить');
			retry.type = 'button';
			retry.addEventListener('click', () => resend(m.cid));
			li.append(retry);
		}
		return li;
	}

	function render() {
		const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 24;
		list.replaceChildren(...messages.map(row));
		if (atBottom) list.scrollTop = list.scrollHeight;
		const failed = messages.some((m) => m.state === 'failed');
		const count = unread > 9 ? '9+' : String(unread);
		badge.textContent = [failed && '!', unread && count].filter(Boolean).join(' ');
		badge.hidden = !unread && !failed;
		badge.setAttribute('data-failed', String(failed));
		toggle.title = `Чат команды${failed ? ', есть неотправленные сообщения' : ''}${unread ? `, новых сообщений: ${unread}` : ''} (Enter)`;
		toggle.setAttribute('aria-label', toggle.title);
	}

	function settle(cid) {
		timers.clear(waits.get(cid));
		waits.delete(cid);
	}

	function fail(cid, error) {
		const m = messages.find((x) => x.cid === cid && x.state === 'pending');
		if (!m) return;
		settle(cid);
		m.state = 'failed';
		m.error = error;
		render();
	}

	function transmit(m) {
		m.state = 'pending';
		settle(m.cid);
		if (!net.connected) { m.state = 'failed'; m.error = 'нет связи'; return; }
		waits.set(m.cid, timers.set(() => fail(m.cid, 'нет ответа'), PENDING_MS));
		net.send({ t: 'chat', text: m.text, cid: m.cid });
	}

	function resend(cid) {
		const m = messages.find((x) => x.cid === cid && x.state === 'failed');
		if (!m) return;
		transmit(m);
		render();
	}

	function setOpen(on, { focus = true } = {}) {
		on = !!on && visible;
		if (on === open) return;
		open = on;
		panel.hidden = !open;
		toggle.setAttribute('aria-expanded', String(open));
		if (open) {
			unread = 0;
			render();
			list.scrollTop = list.scrollHeight;
			if (focus) field.focus();
		} else if (root.contains(doc.activeElement)) {
			doc.activeElement.blur();
		}
		onChange(open);
	}

	toggle.addEventListener('click', () => setOpen(!open));
	close.addEventListener('click', () => setOpen(false));
	// A message from this player: the field or a quick answer to a mark (#144). False when there is nothing to send;
	// without connection it still lands in the log as «not sent» with a retry, like a typed one.
	function say(value) {
		const text = sanitizeChatText(value);
		if (!text || !code) return false;
		const m = { cid: newCid(), pid: me, name: 'Вы', text };
		messages.push(m);
		transmit(m);
		render();
		return true;
	}
	form.addEventListener('submit', (e) => {
		e.preventDefault();
		if (!say(field.value)) return;
		field.value = '';
		if (net.connected) setOpen(false);
	});
	// Enter opens the chat from the game or lobby when no control has focus; typing then belongs to the field.
	win.addEventListener('keydown', (e) => {
		if (e.code !== 'Enter' || e.repeat || open || !visible || e.ctrlKey || e.metaKey || e.altKey) return;
		if (e.target?.closest?.(INTERACTIVE)) return;
		e.preventDefault();
		setOpen(true);
	});
	// Phones: keep the panel above the on-screen keyboard.
	const vv = win.visualViewport;
	if (vv) {
		const lift = () => root.style.setProperty('--chat-kb', `${Math.max(0, Math.round(win.innerHeight - vv.height - vv.offsetTop))}px`);
		vv.addEventListener('resize', lift);
		vv.addEventListener('scroll', lift);
	}
	field.maxLength = CHAT.textMax;
	root.hidden = true;
	panel.hidden = true;

	return {
		setMe(pid) { me = pid; },
		join(next) {
			if (next === code) return;
			code = next ?? null;
			latest = 0;
			onRoom(code);
			historyPart = null;
			for (const cid of waits.keys()) settle(cid);
			messages = [];
			unread = 0;
			render();
		},
		receive(msg) {
			if (!msg?.code) return;
			if (msg.code !== code && msg.m) return;
			if (msg.code !== code) this.join(msg.code); // the server only sends the own room's chat
			if (Array.isArray(msg.log)) {
				for (const m of msg.log) latest = Math.max(latest, m.id);
				if (msg.part === 1) { historyPart = msg; return; }
				if (msg.part === 2) {
					if (!historyPart || historyPart.series !== msg.series) return;
					msg = { ...msg, log: historyPart.log.concat(msg.log) };
				}
				historyPart = null;
				const ids = new Set(msg.log.map((m) => m.cid + '|' + m.pid));
				const local = messages.filter((m) => m.state !== 'sent' && !ids.has(m.cid + '|' + m.pid));
				for (const m of messages) if (m.state !== 'sent' && ids.has(m.cid + '|' + m.pid)) settle(m.cid);
				messages = msg.log.map((m) => ({ ...m, state: 'sent' })).concat(local);
			} else if (msg.m) {
				const m = msg.m;
				if (messages.some((x) => x.id === m.id)) return;
				const mine = m.pid === me ? messages.findIndex((x) => x.cid === m.cid && x.state !== 'sent') : -1;
				if (mine >= 0) { settle(m.cid); messages.splice(mine, 1); }
				messages.push({ ...m, state: 'sent' });
				if (messages.length > CHAT.history * 2) messages.splice(0, messages.length - CHAT.history * 2);
				if (!open && m.pid !== me) unread++;
				// IDs increase throughout the room, including history already evicted from the widget.
				if (m.id > latest) {
					latest = m.id;
					if (m.pid && !m.sys) onLive(m);
				}
			}
			render();
		},
		error(msg) {
			if (msg?.cid) fail(msg.cid, msg.msg || 'ошибка');
		},
		connection(connected) {
			if (connected) return;
			historyPart = null;
			for (const m of messages) if (m.state === 'pending') { settle(m.cid); m.state = 'failed'; m.error = 'нет связи'; }
			render();
		},
		// Shown on the lobby and run screens; hidden while an upgrade offer covers the screen.
		setScreen(screen, { offer = false } = {}) {
			const show = (screen === 'lobby' || screen === 'game') && !offer;
			if (show === visible) return;
			visible = show;
			root.hidden = !visible;
			if (!visible) setOpen(false);
		},
		say,
		open: () => setOpen(true),
		close: () => setOpen(false),
		toggle: () => setOpen(!open),
		isOpen: () => open,
	};
}
