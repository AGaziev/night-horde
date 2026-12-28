// #432/#484 «Круг у костра»: bundles laid by the room's members at the lobby fire are opened together — a shared sight.
// Everyone who laid a bundle gets the content of their own bundle, exactly as if they had opened it alone in the shop:
// no choice and no copies of another's thing (the owner's decision in #479, variant В). Alone a bundle opens just the
// same (calm.md rule 10: an invitation, not a duty).
//
// The bank holds the bundles: for a portal user the server record (storage.js), for a guest what the browser sent with
// `put` (own, pity, cases — the same trust as the guest's hero list). Bundles leave the stack only when the circle opens:
// laying one and taking it back, or a start of the run, costs nothing.
import { randomUUID } from 'node:crypto';
import { facetName } from '../public/shared/ogranka.js';
import { validVow, rollBundle, RARITY, sanitizePity } from '../public/shared/bundles.js';
import { shopItem, utcDay, collection } from '../public/shared/shop.js';

export const CIRCLE = Object.freeze({
	revealSec: 2.2, // the opening plays on the clients; then everyone gets their own and the chat line goes out
	max: 8,
});

// Seals in the room chat: Копоть is not announced (design §4.3).
const ANNOUNCE = new Set(['candle', 'flame', 'star']);

export class Circle {
	// room: {members, send(pid, msg), broadcast(msg), chat}, bank: see server.js `bundleBank`, now: () => ms.
	constructor(room, bank = null, { now = () => Date.now(), timers = { set: setTimeout, clear: clearTimeout } } = {}) {
		this.room = room;
		this.bank = bank;
		this.now = now;
		this.timers = timers;
		this.laid = new Map(); // pid -> {pid, name, guest: {own, pity, cases} | null, treat: false}
		this.open = null; // {id, bundles: [{pid, name, content, treat, who}], day, endsAt, timer}
	}

	get phase() {
		return this.open ? 'open' : 'idle';
	}

	msg() {
		const o = this.open;
		return {
			t: 'circle',
			laid: [...this.laid.values()].map(({ pid, name, putKey, treat }) => ({ pid, name, ...(putKey && { putKey }), ...(treat ? { treat: true } : {}) })),
			...(o ? {
				phase: 'open', id: o.id, left: Math.max(0, o.endsAt - this.now()),
				bundles: o.bundles.map(({ pid, name, content: { fulfilled, ...content }, treat }) => ({ pid, name, content, ...(treat ? { treat: true } : {}) })),
			} : { phase: 'idle' }),
		};
	}

	send() {
		this.room.broadcast(this.msg());
	}

	// A message `circle` from a member in the lobby: op put | take | open. A `pick` of a tab opened before #484 is ignored.
	handle(pid, msg, member) {
		if (!member) return null;
		switch (msg.op) {
			case 'put': return this.put(pid, member, msg);
			case 'take': return this.take(pid);
			case 'open': return this.openCircle(pid);
			case 'checked': return this.checked(pid, msg);
			default: return null;
		}
	}

	put(pid, member, msg) {
		// Старый POST может прийти после «Забрать», даже если его HTTP-запрос отменён.
		if (msg.putKey !== undefined && msg.putKey !== member.putKey) return null;
		if (this.open || this.check) return 'Круг уже вскрыт';
		if (this.laid.has(pid)) return null;
		if (this.laid.size >= CIRCLE.max) return 'У костра нет места';
		const guest = member.uid && this.bank?.portal?.(member) !== false ? null : guestState(msg);
		if (this.bank?.busy?.(member)) return 'Свёрток уже у костра';
		const have = this.bank?.cases(member, guest) ?? 0;
		if (!(have > 0)) return 'Свёртков нет — их дают будники';
		if (member.putKey) member.putKey = randomUUID();
		this.laid.set(pid, { pid, name: member.name, guest, putKey: member.putKey, treat: false });
		this.send();
		return null;
	}

	take(pid) {
		if (this.open || !this.laid.delete(pid)) return null;
		this.send();
		return null;
	}

	// Anyone in the lobby may open the circle once a bundle lies there; every laid bundle is rolled for its owner.
	openCircle(pid) {
		if (this.open || this.check || !this.laid.size) return null;
		// A browser may have released its lease or opened in another tab since put. Ask each
		// guest to renew under the wallet lock and supply a fresh snapshot before any roll.
		const waiting = new Set([...this.laid.values()].filter(l => l.guest).map(l => l.pid));
		if (!this.bank?.verifyGuest || !waiting.size) return this.roll(pid);
		const id = randomUUID();
		this.check = { id, pid, waiting, until: this.now() + 5000 };
		this.check.timer = this.timers.set(() => this.completeCheck(id), 5000);
		for (const guest of waiting) this.room.send(guest, { t: 'circleCheck', id });
		return null;
	}

	checked(pid, msg) {
		const c = this.check;
		if (!c || c.id !== msg.id || !c.waiting.has(pid)) return null;
		if (this.now() >= c.until) return this.completeCheck(c.id);
		c.waiting.delete(pid);
		const l = this.laid.get(pid);
		if (l) {
			l.guest = guestState(msg);
			if (!l.guest.cases) this.laid.delete(pid);
		}
		if (!c.waiting.size) this.completeCheck(c.id);
		return null;
	}

	completeCheck(id) {
		const c = this.check;
		if (c?.id !== id) return null;
		this.cancelCheck();
		for (const pid of c.waiting) this.laid.delete(pid);
		if (this.laid.size) this.roll(c.pid, c.id);
		else this.send();
		return null;
	}

	cancelCheck() {
		if (this.check) this.timers.clear(this.check.timer);
		this.check = null;
	}

	roll(pid, id = randomUUID()) {
		const day = utcDay(this.now());
		const bundles = [];
		for (const l of this.laid.values()) {
			const m = this.room.members.get(l.pid);
			if (!m) continue;
			const w = this.bank?.state(m, l.guest);
			if (!w || !(w.cases > 0)) continue;
			const content = rollBundle(w);
			if (this.bank.opened(m, content, day, id) === false) continue;
			if (content.fulfilled) this.room.send(l.pid, { t: 'circleVow', id });
			bundles.push({ pid: l.pid, name: l.name, content, treat: l.treat, who: { pid: m.pid ?? l.pid, uid: m.uid ?? null, name: m.name } });
		}
		this.laid.clear();
		if (!bundles.length) {
			this.send();
			return 'Свёртков нет — их дают будники';
		}
		this.open = { id, bundles, day, opener: pid, endsAt: this.now() + CIRCLE.revealSec * 1000 };
		this.open.timer = this.timers.set(() => this.finish(), CIRCLE.revealSec * 1000);
		this.send();
		return null;
	}

	// The opening has played (or the circle must close now: the run starts, the room is gone, the server stops): each
	// owner receives the content of their own bundle. One line in the room chat for a circle that brought Свеча or better.
	finish() {
		const o = this.open;
		if (!o) return;
		this.timers.clear(o.timer);
		this.open = null;
		for (const b of o.bundles) this.bank?.receive(this.room.members.get(b.pid) ?? b.who, b.content, o.day, null, o.id);
		const line = circleChatLine(o.bundles);
		if (line) {
			const message = this.room.chat?.system?.(line, true);
			if (message) this.room.broadcast({ t: 'chat', code: this.room.code, m: message });
		}
		this.send();
	}

	// A member left the room: their laid bundle goes back; an opened bundle is still theirs.
	leave(pid) {
		if (this.laid.delete(pid) && !this.open) this.send();
	}

	// The run starts: unopened bundles go back to their owners, an opened circle hands out what it has.
	reset() {
		this.cancelCheck();
		if (this.open) this.finish();
		if (this.laid.size) {
			this.laid.clear();
			this.send();
		}
	}
}

function guestState(msg) {
	const g = msg?.w;
	if (!g || typeof g !== 'object') return { own: [], pity: null, cases: 0 };
	const { own, fac } = collection(g);
	return { own, fac, vow: validVow({ own, fac }, g.vow), pity: sanitizePity(g.pity), cases: Math.max(0, Math.min(999, Math.floor(+g.cases || 0))) };
}

// «🕯 Круг у костра (3): Пламя «Сова» — Вера · Звезда «Ворон» — Алан» — who got what, things of Свеча or better.
// Names stay in the nominative: a portal name cannot be declined.
export function circleChatLine(bundles) {
	const parts = [];
	for (const b of bundles) {
		if (!b.content.id || !ANNOUNCE.has(b.content.r)) continue;
		const it = shopItem(b.content.id);
		parts.push(`${RARITY[b.content.r].name} «${it.name}${b.content.facet ? ' · ' + facetName(b.content.facet) : ''}» — ${b.name}`);
	}
	return parts.length ? `🕯 Круг у костра (${bundles.length}): ${parts.join(' · ')}` : null;
}
