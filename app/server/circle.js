// #432 «Круг у костра»: bundles laid by the room's members at the lobby fire are opened together, and every member who
// laid one picks one thing from ANY bundle of the circle. A pick never takes anything from the bundle's owner: each picker
// gets their own copy (the Warframe relic share of design #139 §4). Alone a bundle opens just the same — the shop's solo
// opening and a circle of one are equal (calm.md rule 10: an invitation, not a duty).
//
// The bank holds the bundles: for a portal user the server record (storage.js), for a guest what the browser sent with
// `put` (own, pity, cases — the same trust as the guest's hero list). Bundles leave the stack only when the circle opens:
// laying one and taking it back, or a start of the run, costs nothing.
import { rollBundle, RARITY } from '../public/shared/bundles.js';
import { shopItem, utcDay } from '../public/shared/shop.js';

export const CIRCLE = Object.freeze({
	pickSec: 15, // design §4.1: up to 15 s to choose, then the best new thing of one's own bundle
	revealSec: 2.2, // the opening plays on the clients; picks are accepted from the start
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
		this.open = null; // {bundles: [{pid, name, content, treat}], picks: Map pid -> index, endsAt, timer}
	}

	get phase() {
		return this.open ? 'pick' : 'idle';
	}

	msg() {
		const o = this.open;
		return {
			t: 'circle',
			laid: [...this.laid.values()].map(({ pid, name, treat }) => ({ pid, name, ...(treat ? { treat: true } : {}) })),
			...(o ? {
				phase: 'pick', id: o.id, left: Math.max(0, o.endsAt - this.now()),
				bundles: o.bundles.map(({ pid, name, content, treat }) => ({ pid, name, content, ...(treat ? { treat: true } : {}) })),
				picks: Object.fromEntries(o.picks), pickers: [...o.pickers],
			} : { phase: 'idle' }),
		};
	}

	send() {
		this.room.broadcast(this.msg());
	}

	// A message `circle` from a member in the lobby: op put | take | open | pick.
	handle(pid, msg, member) {
		if (!member) return null;
		switch (msg.op) {
			case 'put': return this.put(pid, member, msg);
			case 'take': return this.take(pid);
			case 'open': return this.openCircle(pid);
			case 'pick': return this.pick(pid, msg.i);
			default: return null;
		}
	}

	put(pid, member, msg) {
		if (this.open) return 'Круг уже вскрыт — дождитесь выбора';
		if (this.laid.has(pid)) return null;
		if (this.laid.size >= CIRCLE.max) return 'У костра нет места';
		const guest = member.uid ? null : guestState(msg);
		const have = this.bank?.cases(member, guest) ?? 0;
		if (!(have > 0)) return 'Свёртков нет — их дают будники';
		this.laid.set(pid, { pid, name: member.name, guest, treat: false });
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
		if (this.open || !this.laid.size) return null;
		const day = utcDay(this.now());
		const bundles = [];
		for (const l of this.laid.values()) {
			const m = this.room.members.get(l.pid);
			if (!m) continue;
			const w = this.bank?.state(m, l.guest);
			if (!w || !(w.cases > 0)) continue;
			const content = rollBundle(w);
			// The owner's stack and guarantees move now: a picker who leaves still keeps what is theirs.
			this.bank.opened(m, content, day);
			bundles.push({ pid: l.pid, name: l.name, content, treat: l.treat, own: new Set(w.own), who: { pid: m.pid ?? l.pid, uid: m.uid ?? null, name: m.name } });
		}
		this.laid.clear();
		if (!bundles.length) {
			this.send();
			return 'Свёртков нет — их дают будники';
		}
		const pickers = new Set(bundles.filter((b) => !b.treat).map((b) => b.pid));
		this.open = {
			id: `${day}:${this.now()}`, bundles, picks: new Map(), pickers, day, opener: pid,
			endsAt: this.now() + (CIRCLE.revealSec + CIRCLE.pickSec) * 1000,
		};
		this.open.timer = this.timers.set(() => this.finish(), (CIRCLE.revealSec + CIRCLE.pickSec) * 1000);
		this.send();
		return null;
	}

	// i — index of a bundle of the circle. Something the picker already has (or огарки of another's bundle) is refused.
	pick(pid, i) {
		const o = this.open;
		if (!o || !o.pickers.has(pid) || o.picks.has(pid)) return null;
		const b = o.bundles[i];
		const mine = o.bundles.find((x) => x.pid === pid);
		if (!b || !Number.isInteger(i)) return null;
		if (b.pid !== pid) {
			if (!b.content.id) return 'Огарки из чужого свёртка не берут — только вещь';
			if (mine?.own.has(b.content.id)) return 'Это у вас уже есть';
		}
		o.picks.set(pid, i);
		if ([...o.pickers].every((p) => o.picks.has(p))) this.finish();
		else this.send();
		return null;
	}

	// The choice is over (everyone picked or time ran out): each picker receives one thing — what they picked or the
	// content of their own bundle. One line in the room chat for a circle that brought Свеча or better.
	finish() {
		const o = this.open;
		if (!o) return;
		this.timers.clear(o.timer);
		this.open = null;
		const took = new Map(); // bundle index -> names
		for (const pid of o.pickers) {
			const own = o.bundles.findIndex((b) => b.pid === pid);
			const i = o.picks.has(pid) ? o.picks.get(pid) : own;
			const b = o.bundles[i] ?? o.bundles[own];
			const mine = o.bundles[own];
			if (!b || !mine) continue;
			const by = b.pid === pid ? null : b.name;
			this.bank?.receive(this.room.members.get(pid) ?? mine.who, b.content, o.day, by);
			took.set(i, [...(took.get(i) ?? []), mine.name]);
		}
		this.room.broadcast({ t: 'circle-done', id: o.id, got: [...o.pickers].map((pid) => {
			const own = o.bundles.findIndex((b) => b.pid === pid);
			return { pid, i: o.picks.has(pid) ? o.picks.get(pid) : own };
		}) });
		const line = circleChatLine(o.bundles, took);
		if (line) {
			const message = this.room.chat?.system?.(line);
			if (message) this.room.broadcast({ t: 'chat', code: this.room.code, m: message });
		}
		this.send();
	}

	// A member left the room: their laid bundle goes back; in the choice their own bundle's content stays theirs.
	leave(pid) {
		if (this.laid.delete(pid) && !this.open) this.send();
	}

	// The run starts: unopened bundles go back to their owners, an open choice ends with the defaults.
	reset() {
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
	return { own: Array.isArray(g.own) ? g.own.slice(0, 200) : [], pity: g.pity ?? null, cases: Math.max(0, Math.min(999, Math.floor(+g.cases || 0))) };
}

// «🕯 Круг у костра (3): Пламя «Сова» · свёрток: Вера · взяли: Вера, Алан» — only taken things of Свеча or better.
// Names stay in the nominative: a portal name cannot be declined.
export function circleChatLine(bundles, took) {
	const parts = [];
	bundles.forEach((b, i) => {
		const names = took.get(i) ?? [];
		// Only what someone actually took: a thing left in its bundle is nobody's news.
		if (!b.content.id || !ANNOUNCE.has(b.content.r) || !names.length) return;
		const it = shopItem(b.content.id);
		parts.push(`${RARITY[b.content.r].name} «${it.name}» · свёрток: ${b.name} · взяли: ${names.join(', ')}`);
	});
	return parts.length ? `🕯 Круг у костра (${bundles.length}): ${parts.join(' · ')}` : null;
}
