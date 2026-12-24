// #486: one caption for every icon of the lobby, on hover and on keyboard focus (components.md «Пояснения по запросу»).
// The words are the element's own `title`: while the player points at it the title is borrowed, so the browser never
// shows a second caption, and then it is given back. Anything new in the lobby gets the caption by having a title.
const DELAY = 400; // hover; the next icon answers at once while the player is reading captions
const WARM = 300;
const GAP = 8, EDGE = 8;
const SCOPE = '#screen-lobby, #snd, #chat';

// Where the caption stands: above, below, right or left of the element, else along its edge — inside the window and off
// the other buttons.
// Pure: rectangles are { left, top, right, bottom }.
export function placeTip(o, w, h, vw, vh, blocks = []) {
	const inside = left => Math.max(EDGE, Math.min(vw - w - EDGE, left));
	const x = inside((o.left + o.right - w) / 2), above = o.top - GAP - h, below = o.bottom + GAP;
	const y = Math.max(EDGE, Math.min(vh - h - EDGE, (o.top + o.bottom - h) / 2));
	const covered = (left, top) => blocks.some(b => b.left < left + w && b.right > left && b.top < top + h && b.bottom > top);
	const fits = (left, top) => left >= EDGE && top >= EDGE && left + w <= vw - EDGE && top + h <= vh - EDGE;
	const spots = [[x, above], [x, below], [o.right + GAP, y], [o.left - GAP - w, y],
		...[o.right - w, o.left].flatMap(left => [[inside(left), above], [inside(left), below]])].filter(s => fits(...s));
	const [left, top] = spots.find(s => !covered(...s)) ?? spots[0] ?? [x, y];
	return { left, top };
}

export function setupTips({ doc = document, win = window } = {}) {
	const root = doc.getElementById('screen-lobby');
	if (!root) return;
	const tip = doc.createElement('div');
	tip.id = 'camp-tip';
	tip.className = 'camp-tip';
	tip.setAttribute('aria-hidden', 'true'); // the same words are the accessible name of the element
	tip.setAttribute('popover', 'manual'); // above the open dialogs, never cut by a scrolled box
	root.append(tip);

	let owner = null, byFocus = false, timer = 0, watch = 0, shownAt = -Infinity;
	const borrowed = new Map();
	const isOpen = () => tip.matches(':popover-open');

	// The browser falls back to the title of any ancestor, so all of them are borrowed.
	function borrow() {
		for (let n = owner; n; n = n.parentElement) {
			const text = n.getAttribute('title');
			if (!text) continue;
			borrowed.set(n, text);
			n.removeAttribute('title');
		}
	}
	function captioned(n) {
		if (root.hidden || !n.closest?.(SCOPE)) return null;
		while (n && !n.getAttribute('title') && !borrowed.has(n)) n = n.parentElement;
		return n;
	}
	function hide() {
		win.clearTimeout(timer);
		if (!isOpen()) return;
		shownAt = win.performance.now();
		tip.hidePopover();
	}
	function leave() {
		hide();
		win.clearInterval(watch);
		for (const [n, text] of borrowed) if (!n.hasAttribute('title')) n.setAttribute('title', text);
		borrowed.clear();
		owner = null;
	}
	function write() {
		tip.textContent = borrowed.get(owner);
		const others = [...doc.querySelectorAll('button, input, a[href]')].filter(b => !b.contains(owner) && !owner.contains(b)
			&& !b.classList.contains('camp-seat') && b.checkVisibility({ visibilityProperty: true }));
		const { left, top } = placeTip(owner.getBoundingClientRect(), tip.offsetWidth, tip.offsetHeight, win.innerWidth, win.innerHeight,
			others.map(b => b.getBoundingClientRect()));
		tip.style.left = Math.round(left) + 'px';
		tip.style.top = Math.round(top) + 'px';
	}
	function show() {
		tip.showPopover();
		write();
	}
	function point(target, focus) {
		let found = captioned(target);
		if (focus && found !== target) found = null;
		if (found === owner) return;
		if (!found && byFocus && !focus) return; // the pointer crosses empty ground, the focus stays
		const warm = isOpen() || win.performance.now() - shownAt < WARM;
		leave();
		if (!found) return;
		owner = found;
		byFocus = focus;
		borrow();
		if (focus || warm) show();
		else timer = win.setTimeout(show, DELAY);
		// The lobby is redrawn by the server under a still pointer: follow the new words, let go of a gone element.
		watch = win.setInterval(() => {
			if (!owner.isConnected || !owner.checkVisibility()) return leave();
			borrow();
			if (isOpen() && tip.textContent !== borrowed.get(owner)) write();
		}, 200);
	}

	doc.addEventListener('pointerover', e => { if (e.pointerType !== 'touch') point(e.target, false); });
	doc.documentElement.addEventListener('pointerleave', () => { if (!byFocus) leave(); });
	doc.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) point(e.target, true); });
	doc.addEventListener('focusout', () => { if (byFocus) leave(); });
	// A press or Esc puts the caption away; the element answers again when the player comes back to it.
	doc.addEventListener('pointerdown', hide, true);
	doc.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); }, true);
}
