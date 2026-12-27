// Chat bubbles over heroes (#144, «Голос отряда»): a run message from the room chat (#13) shows for a few seconds above
// the author's hero. Interface layer in screen pixels, so the text keeps its size on a phone. Text is drawn only with
// fillText — no markup anywhere; the server already applied the #99 length and rate limits and normalised the text.
// A short shout («Держитесь!», «РАССВЕТ») gets a torn frame; the same short phrase from two or more players within
// 3 s is a chorus: gold frames and a chord, a pure ritual with no game effect.

export const BUBBLE = Object.freeze({
	lifeBase: 2.5, // seconds + lifePerChar per code point, clamped to [lifeMin, lifeMax]
	lifePerChar: 0.05,
	lifeMin: 3,
	lifeMax: 6,
	shoutLife: 2.5,
	fade: 0.4, // last seconds fade out
	pop: 0.16, // seconds of the pop-in
	shake: 0.2, // seconds of the shout shake
	maxChars: 90, // bubble text before wrapping; the panel keeps the whole message
	font: 13,
	shoutFont: 16,
	lineH: 16,
	shoutLineH: 19,
	padX: 7,
	padY: 5,
	tail: 6, // gap between the bubble and the author's head point
	head: 46, // world units from the hero's position to just above the name label
	gap: 3, // between stacked bubbles
	lifts: 2, // a bubble moves up over at most this many others, then shrinks to a speech dot
	margin: 8, // from the screen edges
	ghost: 0.4, // alpha over an attack warning (the telegraph stays visible, the words stay legible)
	downed: 0.7, // alpha of a downed author's bubble
	farFade: 0.35, // wave 2b: alpha lost by a bubble at the screen corner, so the near voices read first
	farFrom: 0.3, // fading starts at this share of the screen's short side from the centre (the own hero)
	shoutMax: 14, // code points
	chorusMax: 20,
	chorusWindow: 3, // seconds
	chorusCooldown: 10,
	teaser: 24, // code points of «Имя: фраза» on an edge arrow
	seen: 64, // remembered message ids
	cap: 8, // one bubble per player
});

// Width, lines and how many full bubbles fit, by viewport (css px).
export function bubbleLayout(w, h) {
	const phone = w < 520 || h < 500;
	if (h < 500) return { maxW: 180, lines: 1, visible: 3, phone };
	if (w < 520) return { maxW: 150, lines: 2, visible: 3, phone };
	return { maxW: 220, lines: 2, visible: 5, phone };
}

const points = (s) => [...String(s ?? '')];

// At most `max` code points; a cut text ends with an ellipsis and never splits a surrogate pair.
export function bubbleText(text, max = BUBBLE.maxChars) {
	const p = points(text);
	if (p.length <= max) return p.join('');
	return p.slice(0, max - 1).join('').trimEnd() + '…';
}

export function bubbleLife(text, shout) {
	if (shout) return BUBBLE.shoutLife;
	return Math.min(BUBBLE.lifeMax, Math.max(BUBBLE.lifeMin, BUBBLE.lifeBase + BUBBLE.lifePerChar * points(text).length));
}

const LETTER = /[\p{L}\p{N}]/u;

// «Держитесь!», «РАССВЕТ»: short, with letters, ending with «!» or written in capitals.
export function isShout(text) {
	const t = String(text ?? '').trim();
	if (!t || points(t).length > BUBBLE.shoutMax || !/\p{L}/u.test(t)) return false;
	return t.endsWith('!') || (t === t.toUpperCase() && t !== t.toLowerCase());
}

// Chorus key: case and «!» do not matter; null for long or letterless text.
export function chorusKey(text) {
	const t = String(text ?? '').toLocaleLowerCase('ru').replace(/[!¡.…]+/g, '').replace(/\s+/g, ' ').trim();
	if (!t || points(t).length > BUBBLE.chorusMax || !LETTER.test(t)) return null;
	return t;
}

// Word wrap into at most `maxLines` lines no wider than `maxW` (measure(text) -> px). A word wider than a line is cut
// by code points; text that does not fit ends the last line with an ellipsis.
export function wrapLines(measure, text, maxW, maxLines = 2) {
	const words = String(text).split(' ').filter(Boolean);
	const lines = [];
	let line = '';
	let cut = false;
	const push = (s) => {
		if (lines.length >= maxLines) { cut = true; return false; }
		lines.push(s);
		return true;
	};
	for (const w of words) {
		let word = w;
		const next = line ? line + ' ' + word : word;
		if (measure(next) <= maxW) { line = next; continue; }
		if (line && !push(line)) break;
		line = '';
		// A word longer than a whole line: hard break by code points.
		while (measure(word) > maxW) {
			const pts = points(word);
			let n = pts.length - 1;
			while (n > 1 && measure(pts.slice(0, n).join('')) > maxW) n--;
			if (!push(pts.slice(0, n).join(''))) break;
			word = pts.slice(n).join('');
		}
		if (cut) break;
		line = word;
	}
	if (!cut && line) push(line);
	if (cut && lines.length) {
		let last = lines[lines.length - 1];
		while (last && measure(last + '…') > maxW) last = points(last).slice(0, -1).join('');
		lines[lines.length - 1] = last.trimEnd() + '…';
	}
	return lines;
}

// A warning is {x0, y0, x1, y1} (lane bounds) or a circle {cx, cy, r} with its bounds.
function overlaps(box, r) {
	if (!(box.left < r.x1 && box.left + box.w > r.x0 && box.top < r.y1 && box.top + box.h > r.y0)) return false;
	if (r.r === undefined) return true;
	const dx = r.cx - Math.max(box.left, Math.min(r.cx, box.left + box.w)), dy = r.cy - Math.max(box.top, Math.min(r.cy, box.top + box.h));
	return dx * dx + dy * dy < r.r * r.r;
}

// Ищем ближайший свободный промежуток на текущей высоте. Если ряд занят целиком,
// новый промежуток может открыться только над верхней границей одного из препятствий.
function freeSpot(left, top, w, h, view, occupied, warnings) {
	const min = BUBBLE.margin, max = view.w - min - w;
	const gap = BUBBLE.gap, spans = [];
	while (top >= (view.top ?? min)) {
		let nextTop = -Infinity;
		spans.length = 0;
		const block = (l, t, r, b) => {
			const above = t - h - gap;
			if (top < b + gap && top > above) {
				spans.push([l - gap - w, r + gap]);
				nextTop = Math.max(nextTop, above);
			}
		};
		for (const p of occupied) block(p.left, p.top, p.left + p.w, p.top + p.h);
		for (const p of view.panels ?? []) block(p.l, p.t, p.r, p.b);
		for (const r of warnings) block(r.x0, r.y0, r.x1, r.y1);
		if (spans.every(([l, r]) => left <= l || left >= r)) return { left, top };
		spans.sort((a, b) => a[0] - b[0]);

		let start = min, best = null;
		const considerGap = (end) => {
			if (start > end) return;
			const x = Math.max(start, Math.min(left, end));
			if (best === null || Math.abs(x - left) < Math.abs(best - left)) best = x;
		};
		for (const [l, r] of spans) {
			considerGap(Math.min(l, max));
			start = Math.max(start, r);
		}
		considerGap(max);
		if (best !== null) return { left: best, top };
		top = nextTop;
	}
	return null;
}

// Screen layout. items: {pid, x, y (head point, screen px), w, h, born, dotW, dotH}. Newest first get the spot right
// above their head; a bubble that overlaps placed ones moves up over at most BUBBLE.lifts of them. Beyond the visible
// limit, over the lift limit or above the top safe line a bubble becomes a speech dot. A bubble never goes below its
// head. Returns placed items with left/top, the tail x, `dot` and `ghost` (over an attack warning).
export function placeBubbles(items, view, warnRects = [], visible = 5) {
	const m = BUBBLE.margin;
	const placed = [], occupied = [];
	const order = items.slice().sort((a, b) => b.born - a.born || a.pid - b.pid);
	const topLine = view.top ?? m;
	const hits = (l, t, w, h) => occupied.find((p) => l < p.left + p.w && l + w > p.left && t < p.top + p.h + BUBBLE.gap && t + h + BUBBLE.gap > p.top);
	for (const it of order) {
		if (it.x < -it.w / 2 || it.x > view.w + it.w / 2 || it.y < topLine - it.h || it.y > view.h + BUBBLE.tail) continue;
		const anchorLeft = Math.max(m, Math.min(view.w - m - it.w, it.x - it.w / 2));
		let left = anchorLeft;
		let top = it.y - BUBBLE.tail - it.h;
		let dot = occupied.length >= visible;
		for (let lift = 0; !dot; lift++) {
			if (view.panels?.length) {
				let spot = freeSpot(anchorLeft, top, it.w, it.h, view, [], []);
				if (!spot) { dot = true; break; }
				if (warnRects.length && (spot.left !== anchorLeft || spot.top !== top)) {
					const box = { ...spot, w: it.w, h: it.h };
					if (warnRects.some(r => overlaps(box, r))) {
						spot = freeSpot(anchorLeft, top, it.w, it.h, view, [], warnRects) ?? spot;
					}
				}
				({ left, top } = spot);
			}
			const hit = hits(left, top, it.w, it.h);
			if (!hit) break;
			if (lift >= BUBBLE.lifts) dot = true;
			else top = hit.top - BUBBLE.gap - it.h;
		}
		if (!dot && top < topLine) dot = true;
		let box;
		if (dot) {
			const w = it.dotW ?? 22, h = it.dotH ?? 14;
			const dl = Math.max(m, Math.min(view.w - m - w, it.x - w / 2)), dt = it.y - BUBBLE.tail - h;
			if (dt < topLine) continue;
			box = { left: dl, top: dt, w, h };
		} else {
			box = { left, top, w: it.w, h: it.h };
		}
		const p = { ...it, ...box, dot };
		placed.push(p);
		if (!dot) occupied.push(p);
	}
	// Сначала резервируем все полные реплики, в том числе более старые, чем точка.
	return placed.filter(p => {
		if (p.dot) {
			let spot = freeSpot(p.left, p.top, p.w, p.h, view, occupied, warnRects);
			if (!spot && warnRects.length) spot = freeSpot(p.left, p.top, p.w, p.h, view, occupied, []);
			if (!spot) return false;
			Object.assign(p, spot);
			occupied.push(p);
		}
		p.ghost = warnRects.some(r => overlaps(p, r));
		p.tailX = Math.max(p.left + 7, Math.min(p.left + p.w - 7, p.x));
		return true;
	});
}

// #144 wave 2b: how far a head point (x, y) is from the screen centre, where the own hero is: 0 near, 1 at a corner.
export function farness(x, y, w, h) {
	const d = Math.hypot(x - w / 2, y - h / 2), from = BUBBLE.farFrom * Math.min(w, h), to = Math.hypot(w, h) / 2;
	return to > from ? Math.max(0, Math.min(1, (d - from) / (to - from))) : 0;
}

// Messages received during a run: one per player, a new one replaces the previous; the panel keeps the history.
// onEvent(kind, pid): 'say' (a teammate's bubble), 'shout', 'chorus' — for sound; never for the own message.
export class ChatBubbles {
	constructor({ game, clock = () => performance.now() / 1000, onEvent = () => {} } = {}) {
		this.game = game;
		this.clock = clock;
		this.onEvent = onEvent;
		this.items = new Map(); // pid -> bubble
		this.seen = new Set();
		this.recent = []; // [{key, pid, t}] for the chorus
		this.chorus = { key: null, at: -Infinity };
		this.code = null;
	}

	setRoom(code) {
		if (code === this.code) return;
		this.code = code ?? null;
		this.reset();
	}

	reset() {
		this.items.clear();
		this.seen.clear();
		this.recent.length = 0;
		this.chorus = { key: null, at: -Infinity };
	}

	// Only live `m` messages of the own room while a run is on; the join/reconnect `log` never pops bubbles.
	receive(msg) {
		const m = msg?.m;
		if (!m || Array.isArray(msg.log) || typeof m.text !== 'string' || !m.text.trim()) return false;
		if (msg.code && this.code && msg.code !== this.code) return false;
		const game = this.game;
		if (!game?.running) return false;
		if (m.id !== undefined) {
			if (this.seen.has(m.id)) return false;
			this.seen.add(m.id);
			if (this.seen.size > BUBBLE.seen) this.seen.delete(this.seen.values().next().value);
		}
		const pid = m.pid;
		if (pid === undefined || pid === null) return false;
		const now = this.clock();
		const text = bubbleText(m.text.trim());
		const shout = isShout(text);
		const b = { id: m.id, pid, name: String(m.name ?? ''), text, shout, chorus: false, born: now, life: bubbleLife(text, shout), art: null, alpha: 1, scale: 1, age: 0 };
		this.items.delete(pid); // re-insert: Map order is the arrival order
		this.items.set(pid, b);
		if (this.items.size > BUBBLE.cap) this.items.delete(this.items.keys().next().value);
		const chorus = this.joinChorus(b, now);
		const mine = pid === game.me;
		if (chorus) { if (this.shows(b)) this.onEvent('chorus', pid); }
		else if (!mine && this.shows(b)) this.onEvent(shout ? 'shout' : 'say', pid);
		return true;
	}

	// The player's «Пузыри чата» setting (#144 wave 2): all, only shouts and choruses, or none. A hidden bubble keeps
	// living, so switching back shows what is still being said; the chat panel always has every message.
	shows(b) {
		const mode = this.game?.visual?.bubbles ?? 'all';
		return mode === 'all' || (mode === 'shouts' && (b.shout || b.chorus));
	}

	// Two or more different players with the same short phrase within the window: every one of them sings in gold.
	joinChorus(b, now) {
		const key = chorusKey(b.text);
		this.recent = this.recent.filter((r) => now - r.t <= BUBBLE.chorusWindow && r.pid !== b.pid);
		if (!key) return false;
		this.recent.push({ key, pid: b.pid, t: now });
		const c = this.chorus;
		const ongoing = c.key === key && now - c.at <= BUBBLE.chorusWindow;
		const voices = this.recent.filter((r) => r.key === key);
		if (!ongoing && (voices.length < 2 || now - c.at < BUBBLE.chorusCooldown)) return false;
		const started = !ongoing;
		if (started) { c.key = key; c.at = now; }
		for (const r of voices) {
			const v = this.items.get(r.pid);
			if (v && chorusKey(v.text) === key && !v.chorus) { v.chorus = true; v.art = null; v.born = Math.max(v.born, now - BUBBLE.pop); v.life = Math.max(v.life, BUBBLE.lifeMin); }
		}
		return started;
	}

	// Live bubbles at `now`; expired ones are dropped. alpha: fade-out, scale: pop-in, age: seconds since shown.
	live(now = this.clock()) {
		const out = [];
		for (const [pid, b] of this.items) {
			const age = now - b.born;
			if (age >= b.life || age < -1) { this.items.delete(pid); continue; }
			b.age = Math.max(0, age);
			b.alpha = Math.min(1, (b.life - age) / BUBBLE.fade);
			b.scale = b.age < BUBBLE.pop ? 0.82 + 0.18 * (b.age / BUBBLE.pop) : 1;
			if (this.shows(b)) out.push(b);
		}
		return out;
	}

	// Edge-arrow label for an off-screen author: «Имя: начало фразы…», at most BUBBLE.teaser code points.
	teaser(pid, name, now = this.clock()) {
		const b = this.items.get(pid);
		if (!b || now - b.born >= b.life || !this.shows(b)) return null;
		const head = bubbleText(name, 9) + ': ';
		return head + bubbleText(b.text, Math.max(6, BUBBLE.teaser - points(head).length));
	}
}
