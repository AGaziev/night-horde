// #614. Only the live previews are bounded here. The room log, unread count and retries belong to chat.js.
const LIMIT = 3;
const MAX_WAIT = 10000;

export function campReplies(doc, win, seats) {
	const active = new Map(); // pid -> reserved from arrival, timed from the first paint
	let waiting = [], room = null, lastId = 0;
	const seatOf = pid => seats.find(n => n.dataset.pid === String(pid));

	function attach(pid, note) {
		const seat = seatOf(pid);
		note.dataset.seat = seat.dataset.campSeat;
		seat.append(note);
	}

	function remove(pid) {
		const { frame, timer, note } = active.get(pid);
		if (frame != null) win.cancelAnimationFrame(frame);
		if (timer != null) win.clearTimeout(timer);
		note?.remove();
		active.delete(pid);
	}

	function show({ pid, name, text }) {
		const entry = {};
		active.set(pid, entry);
		entry.frame = win.requestAnimationFrame(() => {
			entry.frame = null;
			const note = doc.createElement('span');
			note.className = 'camp-note';
			note.setAttribute('aria-hidden', 'true');
			const author = doc.createElement('b');
			author.className = 'camp-name';
			author.textContent = name;
			const line = doc.createElement('span');
			line.textContent = text;
			note.append(author, line);
			entry.note = note;
			attach(pid, note);
			entry.timer = win.setTimeout(() => {
				remove(pid);
				fill();
			}, [...text].length <= 60 ? 6000 : 10000);
		});
	}

	function fill() {
		const now = win.performance.now();
		waiting = waiting.filter(m => seatOf(m.pid) && now - m.since <= MAX_WAIT);
		while (active.size < LIMIT) {
			const i = waiting.findIndex(m => !active.has(m.pid));
			if (i < 0) break;
			show(waiting.splice(i, 1)[0]);
		}
	}

	function clear() {
		for (const pid of active.keys()) remove(pid);
		waiting = [];
	}

	return {
		clear,
		// drawSeat rebuilds its children, including after a seat change. Keep the original deadline.
		sync(code) {
			if (code !== room) {
				clear();
				room = code;
				lastId = 0;
			}
			for (const [pid, entry] of active) {
				if (!seatOf(pid)) remove(pid);
				else if (entry.note) attach(pid, entry.note);
			}
			fill();
		},
		receive(msg) {
			if (!room || msg?.code !== room) return;
			// The server increments ids per room. A retry or a history chunk must never replay old lines.
			if (Array.isArray(msg.log)) {
				for (const m of msg.log) if (m.id > lastId) lastId = m.id;
				return;
			}
			const m = msg.m;
			if (!m || !(m.id > lastId)) return;
			lastId = m.id;
			if (m.sys || !seatOf(m.pid) || typeof m.text !== 'string' || !m.text.trim()) return;
			fill();
			if (active.size < LIMIT && !active.has(m.pid)) show(m);
			else if (waiting.length < LIMIT && !waiting.some(w => w.pid === m.pid)) {
				waiting.push({ ...m, since: win.performance.now() });
			}
		},
	};
}
