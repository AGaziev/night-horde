// #138: hat picker in the lobby, the hat badge in the player list and the hat card on the results.
// The hat itself is Codex's sprite strip (/sprites/hat_<id>.png, 4 frames of 64²); CSS shows its first frame.
import { HATS, HAT_IDS, HATS_SINCE, hatOwned, hatProgress, sanitizeHat } from '/shared/hats.js';

const IDS = [null, ...HAT_IDS];

function el(tag, cls, text) {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}

// Pixel picture of a hat: the first frame of its strip, scaled by a whole number in CSS (hats.css).
export function hatPic(id, size = 'm') {
	const pic = el('span', `hat-pic hat-pic-${size}`);
	pic.style.backgroundImage = `url(/sprites/hat_${id}.png)`;
	pic.setAttribute('aria-hidden', 'true');
	return pic;
}

// Badge next to a player's name; null without a hat.
export function hatTag(id) {
	const h = HATS[sanitizeHat(id)];
	if (!h) return null;
	const tag = el('span', 'tag tag-hat');
	tag.append(hatPic(id, 's'), el('span', '', h.name));
	tag.title = `Шапка: ${h.name} — ${h.text}`;
	return tag;
}

// Radio buttons «без шапки» + every hat; a closed one shows its condition and progress and does not change the choice.
// Built once and updated in place (lobby updates keep keyboard focus), like the look picker.
export function renderHats(root, { stats, current, onPick, onLocked }) {
	root.handlers = { onPick, onLocked };
	if (root.children.length !== IDS.length) {
		root.textContent = '';
		for (const id of IDS) {
			const b = el('button', 'btn mode-btn hat-btn');
			b.type = 'button';
			b.dataset.hat = id ?? '';
			b.setAttribute('role', 'radio');
			const head = el('b', 'hat-name');
			if (id) head.append(hatPic(id), el('span', '', HATS[id].name));
			else head.textContent = 'Без шапки';
			b.append(head, el('span', 'hat-hint'), el('span', 'hat-since'));
			b.addEventListener('click', () => (b.open ? root.handlers.onPick?.(id) : root.handlers.onLocked?.(b.lockedText, b)));
			b.dataset.ruleKey = 'hat-' + id; // #453: the note with its rule comes back to this button
			root.appendChild(b);
		}
	}
	const chosen = sanitizeHat(current);
	IDS.forEach((id, i) => {
		const b = root.children[i], h = id ? HATS[id] : null;
		const open = !id || hatOwned(stats, id);
		const hint = !h ? 'Обычный вид' : open ? `Открыта · ${h.text}` : h.line(stats);
		const since = h && !open && h.since ? `считается с выпуска ${HATS_SINCE}` : '';
		b.open = open;
		b.lockedText = h ? `${h.name} — ${open ? hint : hatProgress(id, stats)}` : '';
		b.className = 'btn mode-btn hat-btn' + (open ? '' : ' hat-locked') + (id === chosen ? ' selected' : '');
		b.setAttribute('aria-checked', String(id === chosen));
		b.setAttribute('aria-disabled', String(!open));
		if (h) b.setAttribute('aria-label', open ? `${h.name}: открыта` : `${h.name}: закрыта. ${hatProgress(id, stats)}`);
		b.children[1].textContent = hint;
		b.children[2].textContent = since;
	});
}

// Results: «Открыта шапка …» for the own new hats, each with «Надеть»; other players' new hats in one line.
export function renderHatCard(box, { mine = [], others = [], current, onWear }) {
	box.textContent = '';
	box.hidden = !mine.length && !others.length;
	if (box.hidden) return;
	for (const id of mine) {
		const h = HATS[id];
		const card = el('div', 'hat-card');
		card.append(hatPic(id, 'l'));
		const text = el('div', 'hat-card-text');
		text.append(el('b', '', `Открыта шапка: ${h.name}`), el('div', 'muted small', h.text));
		const wear = el('button', 'btn small hat-wear', current === id ? 'Надета' : 'Надеть');
		wear.type = 'button';
		wear.disabled = current === id;
		wear.addEventListener('click', () => {
			onWear?.(id);
			wear.textContent = 'Надета';
			wear.disabled = true;
		});
		text.appendChild(wear);
		card.appendChild(text);
		box.appendChild(card);
	}
	if (others.length) box.appendChild(el('div', 'muted small hat-others', others.map((o) => `${o.name} открывает шапку «${HATS[o.hat].name}»`).join(' · ')));
}
