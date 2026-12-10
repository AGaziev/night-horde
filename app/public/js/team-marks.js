// #22 quick team commands: one button per MARKS entry (tap / click / Enter), keys Z / C / V via Input.onMark.
// Text goes in only through textContent; the server takes the position, the client sends just the kind.
import { MARKS, MARK_INDEX, MARK_STRIP_FILE } from '/shared/marks.js';

// #157: the buttons show the pixel icons of the marks once the strip loads (html.marks-ready); until then, or when it
// fails, the symbol stays visible.
if (typeof Image === 'function' && typeof document !== 'undefined' && document.documentElement) {
	const strip = new Image();
	strip.onload = () => document.documentElement.classList.add('marks-ready');
	strip.src = MARK_STRIP_FILE;
}

export class TeamMarks {
	constructor({ root, live, game, net, doc = document }) {
		this.root = root;
		this.live = live;
		this.game = game;
		this.net = net;
		this.buttons = MARKS.list.map((m) => {
			const b = doc.createElement('button');
			b.setAttribute('type', 'button');
			b.className = 'hud-mark';
			b.dataset.kind = m.id;
			b.setAttribute('aria-label', `${m.label} (${m.key})`);
			b.setAttribute('aria-keyshortcuts', m.key);
			b.setAttribute('title', `${m.label} — метка команде (${m.key})`);
			const icon = doc.createElement('span'), name = doc.createElement('span'), hint = doc.createElement('kbd');
			icon.className = 'hud-mark-icon';
			icon.setAttribute('aria-hidden', 'true');
			icon.textContent = m.icon;
			name.className = 'hud-mark-name';
			name.textContent = m.short;
			hint.className = 'hud-mark-key';
			hint.setAttribute('aria-hidden', 'true');
			hint.textContent = m.key;
			b.append(icon, name, hint);
			b.addEventListener('pointerdown', (e) => {
				if (e.pointerType === 'mouse' && e.button !== 0) return;
				// No joystick, no focus: Space stays with the dash.
				e.preventDefault();
				e.stopPropagation();
				this.send(m.id);
				b.blur();
			});
			// Keyboard activation of the focused button (Enter / Space); pointer clicks were handled on pointerdown.
			b.addEventListener('click', (e) => { if (e.detail === 0) this.send(m.id); });
			this.root.appendChild(b);
			return { b, hint, key: m.key, shown: m.key };
		});
		this.state = '';
	}

	send(kind) {
		const g = this.game;
		if (!g.canMark() || !MARK_INDEX.has(kind) || !this.net.connected || g.markCooldown() > 0) return false;
		this.net.send({ t: 'mark', kind });
		g.markSent();
		this.update();
		return true;
	}

	// Called every frame on the game screen: visibility, cooldown seconds and the disabled state.
	update() {
		const hidden = !this.game.canMark();
		if (this.root.hidden !== hidden) this.root.hidden = hidden;
		if (hidden) return;
		const cd = this.game.markCooldown();
		const disabled = !this.net.connected || cd > 0;
		const left = cd > 0 ? String(Math.ceil(cd)) : '';
		for (const x of this.buttons) {
			if (x.b.disabled !== disabled) x.b.disabled = disabled;
			const text = left || x.key;
			if (x.shown !== text) { x.hint.textContent = text; x.shown = text; }
		}
	}

	// Screen readers hear new teammate commands: «Имя: Нужна помощь».
	announce() {
		const news = this.game.takeMarkNews();
		if (!news.length) return;
		this.live.textContent = news.map((n) => `${this.game.meta(n.pid).name}: ${n.def.label}`).join('; ');
	}
}
