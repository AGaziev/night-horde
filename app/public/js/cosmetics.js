// #19: look picker in the lobby and the look badge in the player list.
import { COSMETICS, cosmeticOwned, cosmeticProgress, sanitizeCosmetic } from '/shared/cosmetics.js';

export function lookIcon(doc, id) {
	const icon = doc.createElement('i');
	icon.className = 'cos-icon cos-' + id;
	icon.setAttribute('aria-hidden', 'true');
	return icon;
}

const IDS = [null, ...Object.keys(COSMETICS)];

function el(tag, cls, text) {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined) n.textContent = text;
	return n;
}

// Badge next to a player's name; null when the player has no look.
export function cosmeticTag(id) {
	const c = COSMETICS[sanitizeCosmetic(id)];
	if (!c) return null;
	const tag = el('span', 'tag tag-cos');
	tag.append(lookIcon(document, id), el('span', '', c.name));
	tag.style.color = c.color;
	tag.title = 'Облик: ' + c.name;
	return tag;
}

// Radio buttons «без облика» + every look; a closed look shows its condition and does not change the choice.
// Buttons are built once and updated in place, so lobby updates keep keyboard focus on the picker.
export function renderCosmetics(root, { stats, current, busy = false, onPick, onLocked }) {
	root.handlers = { onPick, onLocked };
	if (root.children.length !== IDS.length) {
		root.textContent = '';
		for (const id of IDS) {
			const b = el('button', 'btn mode-btn cos-btn');
			b.type = 'button';
			b.dataset.cos = id ?? '';
			b.setAttribute('role', 'radio');
			if (id) b.appendChild(lookIcon(document, id));
			b.appendChild(el('b', '', id ? COSMETICS[id].name : 'Без облика'));
			b.appendChild(el('span', ''));
			b.addEventListener('click', () => (b.open ? root.handlers.onPick?.(id) : root.handlers.onLocked?.(b.lockedText, b)));
			b.dataset.ruleKey = 'cos-' + id; // #453: the note with its rule comes back to this button
			root.appendChild(b);
		}
	}
	const chosen = sanitizeCosmetic(current);
	IDS.forEach((id, i) => {
		const b = root.children[i], c = id ? COSMETICS[id] : null;
		const open = !id || id === chosen || cosmeticOwned(stats, id);
		const hint = !c ? 'Обычный вид' : open ? 'Открыт' : cosmeticProgress(id, stats);
		b.open = open && !busy;
		b.lockedText = busy ? 'Дождитесь ответа об облике' : c ? `${c.name} — ${hint}` : '';
		b.className = 'btn mode-btn cos-btn' + (open ? '' : ' cos-locked') + (id === chosen ? ' selected' : '');
		b.setAttribute('aria-checked', String(id === chosen));
		b.setAttribute('aria-disabled', String(!open || busy));
		if (c) b.setAttribute('aria-label', open ? c.name : `${c.name}: закрыт. ${hint}`);
		b.children[c ? 2 : 1].textContent = hint;
	});
}
