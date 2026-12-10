// #22 quick team commands: one button per MARKS entry (tap / click / Enter), keys Z / C / V via Input.onMark.
// Text goes in only through textContent; the server takes the position, the client sends just the kind.
import { MARKS, MARK_INDEX, MARK_REPLY, MARK_STRIP_FILE } from '/shared/marks.js';

// #157: the buttons show the pixel icons of the marks once the strip loads (html.marks-ready); until then, or when it
// fails, the symbol stays visible.
if (typeof Image === 'function' && typeof document !== 'undefined' && document.documentElement) {
	const strip = new Image();
	strip.onload = () => document.documentElement.classList.add('marks-ready');
	strip.src = MARK_STRIP_FILE;
}

export class TeamMarks {
	// onReply(text): sends the answer as a chat message, true when it went out (#144 wave 2b).
	constructor({ root, live, game, net, doc = document, onReply = () => false }) {
		this.doc = doc;
		this.root = root;
		this.live = live;
		this.game = game;
		this.net = net;
		this.onReply = onReply;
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
		this.reply = this.replyButton(doc); // over the row (CSS), last in the DOM
		this.state = '';
	}

	// #144 wave 2b: «Иду!» / «Держись!» to the latest teammate mark, framed in the author's colour.
	replyButton(doc) {
		const b = doc.createElement('button');
		b.setAttribute('type', 'button');
		b.className = 'hud-mark hud-mark-reply';
		b.setAttribute('aria-keyshortcuts', MARK_REPLY.key);
		b.hidden = true;
		const text = doc.createElement('span'), who = doc.createElement('span'), hint = doc.createElement('kbd');
		text.className = 'hud-mark-reply-text';
		who.className = 'hud-mark-name';
		hint.className = 'hud-mark-key';
		hint.setAttribute('aria-hidden', 'true');
		hint.textContent = MARK_REPLY.key;
		b.append(text, who, hint);
		b.addEventListener('pointerdown', (e) => {
			if (e.pointerType === 'mouse' && e.button !== 0) return;
			e.preventDefault();
			e.stopPropagation();
			this.answer();
			b.blur();
		});
		b.addEventListener('click', (e) => { if (e.detail === 0) this.answer(); });
		this.root.appendChild(b);
		return { b, text, who, id: null };
	}

	// Answers the current teammate mark once; false when there is nothing to answer or the chat could not send.
	answer() {
		const t = this.game.replyTarget();
		if (!t || !this.net.connected || !this.onReply(t.def.reply)) return false;
		this.game.markReplied(t.id);
		this.update();
		return true;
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
		if (hidden) { if (this.reply.id) { this.reply.id = null; this.reply.b.hidden = true; this.doc.documentElement?.classList?.toggle('mark-reply', false); } return; }
		this.updateReply();
		const cd = this.game.markCooldown();
		const disabled = !this.net.connected || cd > 0;
		const left = cd > 0 ? String(Math.ceil(cd)) : '';
		for (const x of this.buttons) {
			if (x.b.disabled !== disabled) x.b.disabled = disabled;
			const text = left || x.key;
			if (x.shown !== text) { x.hint.textContent = text; x.shown = text; }
		}
	}

	updateReply() {
		const r = this.reply, t = this.game.replyTarget();
		const id = t && this.net.connected ? t.id : null;
		if (r.id === id) return;
		r.id = id;
		r.b.hidden = !id;
		// While X answers, the «Отказаться (X)» of the cards drops its X hint (CSS).
		this.doc.documentElement?.classList?.toggle('mark-reply', !!id);
		if (!id) return;
		const meta = this.game.meta(t.pid), name = String(meta.name ?? '');
		r.text.textContent = t.def.reply;
		r.who.textContent = '→ ' + (Array.from(name).length > 6 ? Array.from(name).slice(0, 5).join('') + '…' : name);
		r.b.style.borderColor = meta.color;
		r.b.setAttribute('aria-label', `Ответить ${name}: ${t.def.reply} (${MARK_REPLY.key})`);
		r.b.setAttribute('title', `Ответ на «${t.def.label}» — сообщение в чат (${MARK_REPLY.key})`);
	}

	// Screen readers hear new teammate commands: «Имя: Нужна помощь».
	announce() {
		const news = this.game.takeMarkNews();
		if (!news.length) return;
		this.live.textContent = news.map((n) => `${this.game.meta(n.pid).name}: ${n.def.label}`).join('; ');
	}
}
