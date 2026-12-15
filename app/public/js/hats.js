import { HATS, HAT_IDS, HATS_SINCE, hatOwned, hatProgress, sanitizeHat } from '/shared/hats.js';

const IDS = [null, ...HAT_IDS];

function el(tag, cls, text) {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}

// One strip for the picker, camp and results. The atlas publishes its URL after a successful load.
export function hatPic(id, size = 'm') {
	const pic = el('span', `hat-pic hat-pic-${size}`);
	pic.style.backgroundImage = `var(--hat_${id})`;
	pic.style.setProperty('--frames', id === 'halo' ? 4 : 8);
	pic.dataset.sign = id;
	pic.setAttribute('aria-hidden', 'true');
	return pic;
}

// Badge next to a player's name; null without a hat.
export function hatTag(id) {
	const h = HATS[sanitizeHat(id)];
	if (!h) return null;
	const tag = el('span', 'tag tag-hat');
	tag.append(hatPic(id, 's'), el('span', '', h.name));
	tag.title = `Знак: ${h.name} — ${h.text}`;
	return tag;
}

// Radio buttons «без знака» + every hat; a closed one shows its condition and progress and does not change the choice.
// Built once and updated in place (lobby updates keep keyboard focus), like the look picker.
export function renderHats(root, { stats, current, onPick, onLocked }) {
	if (!root.children.length) root.parentElement.open = HAT_IDS.some((id) => hatOwned(stats, id));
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
			else head.textContent = 'Без знака';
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
		const hint = !h ? 'Обычный вид' : open ? `Открыт · ${h.text}` : h.line(stats);
		const since = h && !open && h.since ? `считается с выпуска ${HATS_SINCE}` : '';
		b.open = open;
		b.lockedText = h ? `${h.name} — ${open ? hint : hatProgress(id, stats)}` : '';
		b.className = 'btn mode-btn hat-btn' + (open ? '' : ' hat-locked') + (id === chosen ? ' selected' : '');
		b.setAttribute('aria-checked', String(id === chosen));
		b.setAttribute('aria-disabled', String(!open));
		if (h) b.setAttribute('aria-label', open ? `${h.name}: открыт` : `${h.name}: закрыт. ${hatProgress(id, stats)}`);
		b.children[1].textContent = hint;
		b.children[2].textContent = since;
	});
}

// Results: «Открыт знак …» for the own new hats, each with «Надеть»; other players' new hats in one line.
export function renderHatCard(box, { mine = [], others = [], current, onWear }) {
	box.textContent = '';
	box.hidden = !mine.length && !others.length;
	if (box.hidden) return;
	const buttons = [];
	function markWorn(selected) {
		for (const { id, wear } of buttons) {
			wear.disabled = id === selected;
			wear.textContent = wear.disabled ? 'Надет' : 'Надеть';
		}
	}
	for (const id of mine) {
		const h = HATS[id];
		const card = el('div', 'hat-card');
		card.append(hatPic(id, 'l'));
		const text = el('div', 'hat-card-text');
		text.append(el('b', '', `Открыт знак: ${h.name}`), el('div', 'muted small', h.text));
		const wear = el('button', 'btn small hat-wear');
		wear.type = 'button';
		buttons.push({ id, wear });
		wear.addEventListener('click', () => {
			onWear?.(id);
			markWorn(id);
		});
		text.appendChild(wear);
		card.appendChild(text);
		box.appendChild(card);
	}
	markWorn(current);
	if (others.length) box.appendChild(el('div', 'muted small hat-others', others.map((o) => `${o.name} открывает знак «${HATS[o.hat].name}»`).join(' · ')));
}

// Keep the portrait's crop intact. The float sits above it, including in the fallback table.
export function signMark(mark, id) {
	if (!sanitizeHat(id)) return mark;
	const box = el('span', 'sign-mark');
	box.title = HATS[id].name;
	box.setAttribute('role', 'img');
	box.setAttribute('aria-label', 'Знак: ' + box.title);
	box.append(hatPic(id, 'float'), mark);
	return box;
}
