// #263: one #banner carries every announcement, and in the finale several come within seconds (at lunch 9:40–9:45: the
// rage, «Полночь», «Предрассветный натиск через 4 с», «…натиск!»). Each banner is shown at least `hold` ms; one that
// comes meanwhile waits in a short queue (higher `prio` first) instead of wiping it, and is dropped if it is stale by
// then (`deadline`). A text may be a function, so a countdown says the time that is really left when it shows.
// A banner may carry a `key`; drop(key) takes it off at once — on the screen and in the queue (#293: «Капкан!» once the
// hero is free). The clock and the timers are injected: ui.js passes performance.now / setTimeout, the test a fake clock.

export const BANNER = {
	hold: 1000,                         // every banner stays at least this long
	maxWait: 3000,                      // a queued one older than this is stale
	stale: 300,                         // a warning with less than this left is not worth showing
	queue: 4,
	// The finale: Midnight is not replaced for its whole windup (2.4 s); the peak and its warning beat the rest.
	midnight: { hold: 2400, prio: 3 },
	peak: { prio: 2 },
};

// The banner of a peak's warning: «<имя> через N с», N counted when it really shows; gone once the peak is on.
export function peakWarnBanner(name, seconds, now) {
	return [(waited) => {
		const left = Math.ceil(seconds - waited / 1000 - 1e-6);
		return left >= 1 ? `${name} через ${left} с` : null;
	}, '', { ...BANNER.peak, deadline: now + seconds * 1000 }];
}

// Midnight's banner holds for its windup (warn s) from the moment the strike was warned.
export function midnightBanner(warn, now) {
	return ['Полночь! Бегите к свету', '', { ...BANNER.midnight, hold: warn * 1000, deadline: now + warn * 1000 }];
}

export class BannerQueue {
	// show(text, cls, hold) puts it on the screen; hide() takes it off; now() is ms; later(fn, ms) → id; cancel(id).
	constructor({ show, hide, now, later, cancel }) {
		Object.assign(this, { showFn: show, hideFn: hide, now, later, cancel });
		this.queue = [];
		this.holdUntil = 0;
		this.timer = null;
	}

	reset() {
		if (this.timer !== null) this.cancel(this.timer);
		this.timer = null;
		this.queue.length = 0;
		this.current = null;
		this.holdUntil = 0;
		this.hideFn?.();
	}

	push(text, cls = '', opts = {}) {
		const t = this.now(), hold = opts.hold ?? BANNER.hold;
		const item = { text, cls, hold, key: opts.key, prio: opts.prio ?? 0, at: t, deadline: opts.deadline ?? t + BANNER.maxWait + hold };
		if (t < this.holdUntil) {
			// A finale warning (prio > 0) does not wait behind an ordinary banner, nor behind a lesser warning when waiting
			// would outlive its windup (Midnight restored on a reconnect with 0.6 s left): it goes up at once, for no longer
			// than its windup. A warning pushed aside comes back after it if it is still fresh.
			const cur = this.current, outranks = item.prio > (cur?.prio ?? 0);
			if (outranks && (!cur?.prio || this.holdUntil > item.deadline - BANNER.stale)) {
				if (cur?.prio) this.enqueue(cur);
				return this.show(item);
			}
			this.enqueue(item);
			if (this.timer === null) this.timer = this.later(() => this.next(), this.holdUntil - t);
			return false;
		}
		return this.show(item);
	}

	enqueue(item) {
		let i = this.queue.findIndex((q) => q.prio < item.prio);
		if (i < 0) i = this.queue.length;
		this.queue.splice(i, 0, item);
		if (this.queue.length > BANNER.queue) this.queue.length = BANNER.queue;
	}

	show(item) {
		const t = this.now();
		const text = typeof item.text === 'function' ? item.text(t - item.at) : item.text;
		if (!text) return this.next();
		const hold = Math.max(0, Math.min(item.hold, item.deadline - t));
		this.current = item; // the item itself: pushed aside, a countdown recounts when it comes back
		this.holdUntil = t + hold;
		this.showFn(text, item.cls, hold);
		if (this.timer !== null) this.cancel(this.timer);
		this.timer = this.queue.length ? this.later(() => this.next(), hold) : null; // push() schedules it if one comes later
		return true;
	}

	// #293: the banner with this key is no longer true — off the screen now (the next queued one goes up) and out of the
	// queue. True if it was the one on the screen.
	drop(key) {
		this.queue = this.queue.filter((q) => q.key !== key);
		if (key === undefined || this.current?.key !== key) return false;
		this.current = null;
		this.holdUntil = 0;
		if (this.timer !== null) this.cancel(this.timer);
		if (!this.next()) this.hideFn?.();
		return true;
	}

	// The hold is over: the next queued banner that is still fresh.
	next() {
		this.timer = null;
		const t = this.now();
		while (this.queue.length) {
			const item = this.queue.shift();
			if (t > item.deadline - BANNER.stale) continue;
			return this.show(item);
		}
		return false;
	}
}
