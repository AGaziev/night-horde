// v65 UI.showOffer. Redraw identity and reveal deadlines are separate from card provenance.
export class OfferWindow {
	show(msg, k) {
		if (this.forge) { this.queued = msg; return; }
		if (!msg?.choices?.length) { this.packet = null; return; }
		const key = msg.choices.map(c => [
			c.kind, c.id, String(c.level), c.rar ?? '', c.donor ?? '', c.draft ?? '', c.native ?? '',
			c.replace?.map(x => [x.id, x.level]), c.swap?.map(x => x.id),
		]);
		const signature = JSON.stringify([key, msg.slots, msg.relicSlots]);
		const visible = !!this.packet && !msg.rerolled;
		this.packet = msg;
		if (visible && this.signature === signature) return;
		const ids = JSON.stringify(msg.choices.map(c => [c.kind, c.id, c.donor ?? '', c.v ?? '', c.rar ?? '']));
		const refresh = visible && this.ids === ids;
		this.ready = msg.choices.map((_, i) => !msg.spin ? 0 : refresh ? this.ready[i] : k + 18 * (i + 1));
		this.ids = ids;
		this.signature = signature;
	}
	hold() {
		this.packet = null;
		this.forge = true;
		this.queued = null;
	}
	advance(k, down, reveal) {
		if (down) return false;
		if (this.forge) {
			this.forge = false;
			this.show(this.queued, k);
		}
		if (!this.packet) return false;
		this.ready.forEach((at, i) => { if (at <= k) reveal(this.packet, i); });
		return this.ready.every(at => at <= k);
	}
}
