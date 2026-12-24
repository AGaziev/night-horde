// #486: one caption for every icon of the lobby, on hover and on keyboard focus (components.md «Пояснения по запросу»).
// The words are the element's own `title`: while the player points at it the title is borrowed, so the browser never
// shows a second caption, and then it is given back. Anything new in the lobby gets the caption by having a title.
const DELAY = 400; // hover; the next icon answers at once while the player is reading captions
const WARM = 300;
const GAP = 8, EDGE = 8;
const WIDTHS = [480, 300, 200, 640]; // tried in turn until the caption stands next to its element
const SCOPE = '#screen-lobby, #snd, #chat';

// The places at the fire overlap as blocks and are mostly empty: what the player sees and presses is these parts.
const SEAT_PARTS = '.camp-seat:not(.camp-seat-empty) :is(.camp-body > *, .camp-ring, .camp-plate, .camp-note)';

// Where the caption stands: above, below, right or left of the element, else along its edge, else the nearest free
// ground — inside the window and off the other buttons and the players at the fire.
// Pure: rectangles are { left, top, right, bottom }; `host` — the button the icon belongs to, not covered either.
// `far` — how much farther than usual it stands, Infinity when something is covered.
export function placeTip(o, w, h, vw, vh, blocks = [], host = o) {
	const inside = left => Math.max(EDGE, Math.min(vw - w - EDGE, left));
	const x = inside((o.left + o.right - w) / 2), above = host.top - GAP - h, below = host.bottom + GAP;
	const y = Math.max(EDGE, Math.min(vh - h - EDGE, (host.top + host.bottom - h) / 2));
	const right = host.right + GAP, left = host.left - GAP - w;
	const covered = ([l, t]) => [host, ...blocks].some(b => b.left < l + w && b.right > l && b.top < t + h && b.bottom > t);
	const fits = ([l, t]) => l >= EDGE && t >= EDGE && l + w <= vw - EDGE && t + h <= vh - EDGE;
	const spots = [[x, above], [x, below], [right, y], [left, y],
		...[o.right - w, o.left].flatMap(l => [[inside(l), above], [inside(l), below]])].filter(fits);
	let best = spots.find(s => !covered(s)), least = best ? 0 : Infinity;
	if (!best) {
		const xs = [x, right, left, ...blocks.flatMap(b => [Math.ceil(b.right), Math.floor(b.left - w)])];
		const ys = [y, above, below, ...blocks.flatMap(b => [Math.ceil(b.bottom), Math.floor(b.top - h)])];
		for (const l of new Set(xs)) for (const t of new Set(ys)) {
			const away = Math.hypot(Math.max(host.left - l - w, l - host.right, 0), Math.max(host.top - t - h, t - host.bottom, 0));
			const cost = Math.abs(away - GAP) + 0.05 * Math.hypot(l - x, t - y);
			if (cost < least && fits([l, t]) && !covered([l, t])) { best = [l, t]; least = cost; }
		}
	}
	const [l, t] = best ?? spots[0] ?? [x, y];
	return { left: l, top: t, far: least };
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

	let owner = null, byFocus = false, timer = 0, watch = 0, shownAt = -Infinity, placed = '';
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
		if (tip.textContent !== borrowed.get(owner)) tip.textContent = borrowed.get(owner);
		const seen = b => !b.contains(owner) && !owner.contains(b) && b.checkVisibility({ visibilityProperty: true });
		const others = [...doc.querySelectorAll('button:not(.camp-seat), input, a[href], ' + SEAT_PARTS)].filter(seen);
		const rect = n => n.getBoundingClientRect();
		const blocks = others.map(rect), icon = rect(owner), host = rect(owner.closest('button') ?? owner);
		const now = [tip.textContent, win.innerWidth, win.innerHeight, ...[icon, host, ...blocks].map(b => [b.left, b.top, b.right, b.bottom])].join();
		if (now === placed) return;
		placed = now;
		let best = null;
		for (const max of WIDTHS) {
			tip.style.maxWidth = max + 'px';
			const { width, height } = rect(tip);
			const at = placeTip(icon, Math.ceil(width), Math.ceil(height), win.innerWidth, win.innerHeight, blocks, host);
			if (!best || at.far < best.at.far - 24) best = { max, at }; // another width only for a place clearly nearer
			if (at.far <= GAP) break;
		}
		tip.style.maxWidth = best.max + 'px';
		tip.style.left = Math.round(best.at.left) + 'px';
		tip.style.top = Math.round(best.at.top) + 'px';
	}
	function show() {
		tip.showPopover();
		placed = '';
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
		// The lobby is redrawn by the server under a still pointer: follow the new words, make way for a player who came,
		// let go of a gone element.
		watch = win.setInterval(() => {
			if (!owner.isConnected || !owner.checkVisibility()) return leave();
			borrow();
			if (isOpen()) write();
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
