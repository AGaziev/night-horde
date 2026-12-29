// Keyboard (layout-independent via e.code) and a floating touch joystick.

const KEYS = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const JOY_RADIUS = 50;

export class Input {
	constructor(surface, joyEl) {
		this.held = {};
		this.pressOrder = 0;
		this.joy = { active: false, id: -1, ox: 0, oy: 0, dx: 0, dy: 0 };
		this.joyEl = joyEl;
		this.knob = joyEl.firstElementChild;
		this.enabled = false;
		this.onDigit = null;
		this.onSmithy = null; // Only while playing with one weapon. R reads the choice in solo.
		this.onReroll = null;
		this.onSkip = null;
		this.onBan = null;
		this.onDash = null;
		this.spaceOnCards = null; // #398: true while Space on a level-up card means the dash
		this.onUse = null; // #151: the active item (F)
		this.onSpectate = null;
		this.onReturnCamera = null; // #129: F brings the camera back to the own downed hero
		this.onMark = null;
		this.onSurfaceDown = null; // a touch on the field that returns true is consumed (#16: it closes the chat)
		this.markKeys = null; // #22 team marks: Map e.code -> kind, set by main.js
		this.out = { x: 0, y: 0 };

		addEventListener('keydown', (e) => {
			if (isTyping(e)) {
				if (e.target.tagName === 'SELECT') stepAltarList(e);
				return;
			}
			if (this.enabled && this.onEvolution?.(e)) {
				e.preventDefault();
				return;
			}
			const onCard = e.target?.tagName === 'BUTTON' && e.target.classList.contains('card')
				&& !!e.target.closest?.('#levelup') && !!this.spaceOnCards?.();
			const onSmithy = this.onSmithy && e.target?.classList?.contains('smithy-action');
			if (e.code === 'Space' && this.enabled && (e.target?.tagName !== 'BUTTON' || onCard || onSmithy || e.target?.matches?.('#live-build, .live-trophy'))) {
				e.preventDefault();
				if (!e.repeat) this.pressDash('key');
				return;
			}
			// #151 / #176: F applies the active item of a living hero; otherwise (downed, nothing to use) it falls through to
			// «К себе» below.
			if (e.code === 'KeyF' && this.enabled && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && this.onUse?.()) {
				e.preventDefault();
				return;
			}
			if (KEYS.has(e.code)) {
				if (!e.repeat) this.held[e.code] = ++this.pressOrder; // don't resurrect a key cleared by blur
				if (this.enabled) e.preventDefault();
				return;
			}
			const mark = this.markKeys?.get(e.code);
			if (mark && this.enabled && this.onMark) {
				if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) this.onMark(mark);
				return;
			}
			// #144: X answers a teammate's mark during the run; with nothing to answer it stays «skip» of an offer.
			if (e.code === 'KeyX' && this.enabled && this.onReply && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && this.onReply()) return;
			const m = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
			if (this.onSmithy && (m || e.code === 'KeyR' || e.code === 'KeyT')) {
				// Manual pause stops movement, but keeps this single choice available.
				if (e.defaultPrevented || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey
					|| e.target?.tagName === 'SELECT' || e.target?.tagName === 'INPUT') return;
				if (this.onSmithy(m ? Number(m[1]) - 1 : e.code === 'KeyT' ? -1 : 'read')) e.preventDefault();
				return;
			}
			if (m && Number(m[1]) <= 3 && this.onDigit) this.onDigit(Number(m[1]) - 1);
			else if (e.code === 'KeyR' && this.onReroll) this.onReroll();
			else if (e.code === 'KeyX' && this.onSkip) this.onSkip();
			else if (e.code === 'KeyB' && this.onBan) this.onBan();
			else if ((e.code === 'KeyQ' || e.code === 'KeyE') && this.enabled && this.onSpectate) this.onSpectate(e.code === 'KeyQ' ? -1 : 1);
			else if (e.code === 'KeyF' && this.enabled && this.onReturnCamera && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
				this.onReturnCamera();
			}
		});
		addEventListener('keyup', (e) => {
			if (e.code === 'Space') this.releaseDash('key');
			if (KEYS.has(e.code)) this.held[e.code] = 0;
		});
		addEventListener('blur', () => this.reset());
		// #16: an app switch or a locked phone can drop the finger without a pointerup; never come back holding a direction.
		globalThis.document?.addEventListener?.('visibilitychange', () => { if (document.hidden) this.reset(); });

		surface.addEventListener('pointerdown', (e) => {
			if (!this.enabled || e.pointerType === 'mouse' || this.joy.active) return;
			e.preventDefault();
			if (this.onSurfaceDown?.(e)) return;
			Object.assign(this.joy, { active: true, id: e.pointerId, ox: e.clientX, oy: e.clientY, dx: 0, dy: 0 });
			try { surface.setPointerCapture(e.pointerId); } catch { /* ignore */ }
			this.joyEl.style.left = e.clientX + 'px';
			this.joyEl.style.top = e.clientY + 'px';
			this.knob.style.transform = '';
			this.joyEl.hidden = false;
		});
		surface.addEventListener('pointermove', (e) => {
			if (!this.joy.active || e.pointerId !== this.joy.id) return;
			let dx = e.clientX - this.joy.ox;
			let dy = e.clientY - this.joy.oy;
			const len = Math.hypot(dx, dy);
			if (len > JOY_RADIUS) {
				dx *= JOY_RADIUS / len;
				dy *= JOY_RADIUS / len;
			}
			this.joy.dx = dx / JOY_RADIUS;
			this.joy.dy = dy / JOY_RADIUS;
			this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
		});
		const end = (e) => {
			if (e.pointerId !== this.joy.id) return;
			this.joy.active = false;
			this.joy.dx = this.joy.dy = 0;
			this.joyEl.hidden = true;
		};
		surface.addEventListener('pointerup', end);
		surface.addEventListener('pointercancel', end);
		surface.addEventListener('lostpointercapture', end);
	}

	setEnabled(on) {
		this.enabled = on;
		if (!on) this.reset();
	}

	pressDash(source) {
		if (this.dashSource != null) return;
		this.dashSource = source;
		this.onDash?.();
	}

	releaseDash(source) {
		if (this.dashSource == null || this.dashSource !== source) return;
		this.dashSource = null;
		this.onDashRelease?.();
	}

	reset() {
		this.releaseDash(this.dashSource);
		for (const k in this.held) this.held[k] = 0;
		this.pressOrder = 0;
		this.joy.active = false;
		this.joy.dx = this.joy.dy = 0;
		this.joyEl.hidden = true;
	}

	aim() {
		if (!this.enabled) return null;
		const k = this.held;
		// During a reversal the new key wins, even before the old one is released.
		const x = Math.sign((k.ArrowRight || 0) - (k.ArrowLeft || 0));
		const y = Math.sign((k.ArrowDown || 0) - (k.ArrowUp || 0));
		const len = Math.hypot(x, y);
		return len ? { x: x / len, y: y / len } : null;
	}

	// Movement (also used by dash and trap escape). Only living reserves arrows for aiming.
	vector(aimWithArrows = false) {
		const k = this.held;
		const arrows = aimWithArrows ? null : k;
		let x = (k.KeyD || arrows?.ArrowRight ? 1 : 0) - (k.KeyA || arrows?.ArrowLeft ? 1 : 0);
		let y = (k.KeyS || arrows?.ArrowDown ? 1 : 0) - (k.KeyW || arrows?.ArrowUp ? 1 : 0);
		if (this.joy.active) {
			x += this.joy.dx;
			y += this.joy.dy;
		}
		const len = Math.hypot(x, y);
		if (len > 1) {
			x /= len;
			y /= len;
		} else if (len < 0.15) {
			x = y = 0;
		}
		this.out.x = x;
		this.out.y = y;
		return this.out;
	}
}

// #16: a phone browser fires no click for a second finger, so a card could not be picked while the first finger
// holds the joystick. A short second-finger tap on a button inside root clicks it; a native click that may follow
// on the same button is swallowed so it never counts twice.
export function secondFingerTaps(root) {
	const downs = new Map();
	let last = null, lastAt = 0;
	root.addEventListener('pointerdown', (e) => {
		if (e.pointerType !== 'touch' || e.isPrimary) return;
		downs.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.target.closest?.('button') });
	});
	root.addEventListener('pointerup', (e) => {
		const d = downs.get(e.pointerId);
		downs.delete(e.pointerId);
		if (!d?.button || d.button.disabled || !root.contains(d.button)) return;
		if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return; // a drag scrolls the panel
		last = d.button; lastAt = performance.now();
		d.button.click();
	});
	root.addEventListener('pointercancel', (e) => downs.delete(e.pointerId));
	root.addEventListener('click', (e) => {
		if (e.isTrusted && last && e.target.closest?.('button') === last && performance.now() - lastAt < 500) {
			e.preventDefault();
			e.stopImmediatePropagation();
		}
	}, true);
}

// #109: on macOS a closed select can open its picker instead of stepping to the next item.
// Keep ↑/↓ then Tab → Enter available on the Altar, including on a list rebuilt by a reforge.
function stepAltarList(e) {
	const list = e.target;
	if (!list.classList?.contains('card-swap-select') || (e.code !== 'ArrowUp' && e.code !== 'ArrowDown')) return;
	if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
	if (globalThis.CSS?.supports('selector(:open)') && list.matches(':open')) return;

	e.preventDefault();
	const next = list.selectedIndex + (e.code === 'ArrowDown' ? 1 : -1);
	if (next < 0 || next >= list.options.length) return;
	list.selectedIndex = next;
	list.dispatchEvent(new Event('input', { bubbles: true }));
	list.dispatchEvent(new Event('change', { bubbles: true }));
}

// Keys that belong to the focused field, not to the game. A focused select or visual-settings radio group keeps the arrows
// to switch its option; WASD and the other game keys still reach the hero.
export function isTyping(e) {
	const t = e.target;
	if (!t) return false;
	if (t.tagName === 'SELECT' || isVisualRadio(t)) return e.code.startsWith('Arrow');
	return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || !!t.isContentEditable;
}

// Radios of the in-game sound and visuals panel; other radio groups (feedback rating) keep every key.
export function isVisualRadio(t) {
	return t.tagName === 'INPUT' && t.type === 'radio' && !!t.closest?.('.vfx-group');
}
