import assert from 'node:assert/strict';
import { history, seedHistory, target } from '../issue-18b/policy.mjs';
import { OfferWindow } from './window.mjs';

const inventory = h => ({
	pid: h.pid, st: h.st, weapons: Object.fromEntries([...h.weapons].map(([id, w]) => [id, w.lvl])),
	relics: [...h.relics],
});
const party = r => [...r.heroes.values()].map(inventory);
const ids = cards => cards.map(c => c.id);
const stats = values => {
	if (!values.length) return null;
	const sorted = values.slice().sort((a,b) => a-b);
	return { avg: sorted.reduce((a,b) => a+b, 0) / sorted.length, p99: sorted[Math.floor(.99 * sorted.length)], max: sorted.at(-1) };
};

export class Probe {
	constructor(store, weapons, arm, set) {
		assert.ok(['A','B','C'].includes(arm) && ['T','H'].includes(set));
		Object.assign(this, {store, weapons, arm, set});
		this.tags = new WeakMap();
		this.wall = [];
		this.draws = 0;
		this.trace = { events: [], inventory: [], ordinaryControlTicks: 0, midpoint: null,
			ticks: 0, cpuUs: 0, lateTicks: 0, lateCpuUs: 0 };
	}
	get k() { return Math.round(this.room.time * 30); }
	uid(h) { return this.room.members.get(h.pid)?.uid ?? null; }
	event(h, type, data = {}) {
		this.trace.events.push({ n: this.trace.events.length, k: this.k, uid: this.uid(h), pid: h.pid,
			rng: this.draws, epoch: h.offerEpoch ?? null, type, ...structuredClone(data) });
	}
	tag(c) {
		if (!this.tags.has(c)) this.tags.set(c, { id: ++this.serial });
		return this.tags.get(c);
	}
	copy(c, result) {
		if (this.tags.has(c)) this.tags.set(result, this.tags.get(c));
		return result;
	}
	eligible(h) {
		const r = this.room;
		return this.k < 9000 && r.mode === 'lunch' && !r.daily && !r.isHorde && !h.lateJoin
			&& !!this.uid(h) && !!h.recent?.size;
	}
	stop(r, h, c, slot, draw, pool, used) {
		if (r !== this.room) return false; // unbound legacy controls
		if (this.spentRun !== r.runLog) {
			this.spent.clear();
			this.spentRun = r.runLog;
		}
		const exhausted = this.eligible(h) && this.spent.get(this.uid(h))?.has(c.id) === true;
		const prevent = this.arm === 'C' && exhausted && draw < .5;
		this.event(h, 'draw', { instance: this.tag(c).id, original: c.id, slot, draw,
			pool: ids(pool), used: [...used], exhausted, prevent });
		return prevent;
	}
	swap(r, h, c, alt, slot) {
		if (r !== this.room) return;
		const tag = this.tag(alt);
		tag.original = c.id;
		tag.pid = h.pid;
		tag.limited = this.eligible(h);
		this.pending.add(tag);
		this.event(h, 'swap', { instance: tag.id, parent: this.tag(c).id, original: c.id, to: alt.id, slot });
	}
	loss(h, card, reason) {
		const tag = this.tags.get(card);
		if (tag && this.pending.delete(tag)) this.event(h, 'lost', { instance: tag.id, reason });
	}
	publish(h, msg) {
		const cards = msg.choices ?? [];
		const instances = cards.map(c => this.tag(c).id);
		this.event(h, 'lvl', { packet: msg, instances });
		for (const [slot,c] of cards.entries()) {
			const tag = this.tag(c);
			if (!this.pending.delete(tag)) continue;
			const uid = this.uid(h);
			if (!this.spent.has(uid)) this.spent.set(uid, new Set());
			const used = this.spent.get(uid);
			const repeated = used.has(tag.original);
			if (tag.limited) used.add(tag.original);
			const debit = tag.limited && this.arm === 'C';
			assert.ok(!debit || !repeated);
			this.event(h, 'published', { instance: tag.id, slot, original: tag.original, repeated, debit });
		}
		// In #464 fresh.shift() only fills holes. Identity, never an id lookup, decides survival.
		for (const tag of this.pending) {
			if (tag.pid !== h.pid) continue;
			this.event(h, 'lost', { instance: tag.id, reason: 'partial' });
			this.pending.delete(tag);
		}
		this.windows.get(h.pid)?.show(structuredClone({ ...msg, instances }), this.k);
	}
	start(r) {
		const random = Math.random;
		Math.random = () => { this.draws++; return random(); };
		const flag = process.execArgv.find(arg => arg.startsWith('--random-seed='));
		this.trace.input = [Number(flag.split('=')[1]), this.arm, this.set];
		seedHistory(this.store);
		r.start();
		assert.deepEqual([r.mode, r.runMap, r.runLength], ['lunch','field',600]);
		assert.deepEqual([...r.heroes.values()].map(h => h.hero), ['knight','ranger']);
		for (const h of r.heroes.values()) {
			const uid = 'sim' + h.pid;
			assert.equal(r.members.get(h.pid).uid, uid);
			assert.deepEqual(h.recent, new Set(history.flatMap(b => b[uid])));
		}
		this.bind(r);
	}
	bind(r) {
		this.room = r;
		this.serial = 0;
		this.spent = new Map();
		this.pending = new Set();
		this.seen = new Set();
		this.windows = new Map([...r.heroes.keys()].map(pid => [pid, new OfferWindow()]));
		this.queue = [];
		this.spentRun = r.runLog;
		this.trace.inventory.push(...party(r).map(x => ({ ...x, k: this.k, source: 'start' })));
		const add = r.controlCredited.add.bind(r.controlCredited);
		r.controlCredited.add = e => {
			if (!e.boss && !e.elite && !e.outpost && !e.caravan && !e.def.special && e.ai !== 'exploder')
				this.trace.ordinaryControlTicks++;
			return add(e);
		};
		const rotate = r.preferNovelWeapons.bind(r);
		r.preferNovelWeapons = (h, out, ...args) => {
			this.event(h, 'generated', { cards: out, instances: out.map(c => this.tag(c).id) });
			if (this.arm !== 'A') rotate(h, out, ...args);
		};
		const make = r.makeChoices.bind(r);
		r.makeChoices = (h, reroll = false) => {
			const cards = make(h, reroll);
			this.event(h, 'deal', { reroll, instances: cards.map(c => this.tag(c).id), spin: !!h.offerSpin });
			for (const tag of this.pending) {
				if (tag.pid === h.pid && !cards.some(c => this.tags.get(c) === tag)) {
					this.event(h, 'lost', { instance: tag.id, reason: 'trim' });
					this.pending.delete(tag);
				}
			}
			return cards;
		};
		const send = r.send.bind(r);
		r.send = (pid, msg, ...args) => {
			if (msg.t === 'lvl') this.publish(r.heroFor(pid), msg);
			return send(pid, msg, ...args);
		};
		const next = r.nextOffer.bind(r);
		r.nextOffer = h => {
			this.windows.get(h.pid)?.show(null, this.k);
			this.event(h, 'close');
			return next(h);
		};
		const choice = r.runLog.choice.bind(r.runLog);
		r.runLog.choice = (room, h, act, card, offer) => {
			this.event(h, 'action', { act, card, instance: card ? this.tag(card).id : null,
				slot: offer.indexOf(card), before: inventory(h) });
			if (act === 'pick' && card?.kind === 'rare' && card.id === 'forge') this.windows.get(h.pid)?.hold();
			return choice(room, h, act, card, offer);
		};
		const pick = r.onPick.bind(r);
		r.onPick = (pid, msg) => {
			const hero = r.heroFor(pid);
			const result = pick(pid, msg);
			this.trace.inventory.push({ k: this.k, source: 'pick', epoch: msg.offerEpoch, ...inventory(hero) });
			return result;
		};
		const reforge = r.legendaryReforge.bind(r);
		r.legendaryReforge = (h, source = 'forge') => {
			const result = reforge(h, source);
			this.trace.inventory.push({ k: this.k, source, result, ...inventory(h) });
			return result;
		};
	}
	open(h) {
		const ui = this.windows.get(h.pid);
		if (ui.forge && !h.st) this.event(h, 'continue');
		return ui.advance(this.k, h.st !== 0, (msg, slot) => {
			const instance = msg.instances[slot];
			if (this.seen.has(instance)) return;
			const card = msg.choices[slot];
			this.seen.add(instance);
			this.event(h, 'reveal', { instance, slot, card, base: card.kind === 'weapon'
				&& Object.hasOwn(this.weapons, card.id) && card.from === 0 });
		});
	}
	drain(r, pending, choose, chooseBan) {
		let actions = 0;
		while (true) {
			for (const pid of pending) if (!this.queue.includes(pid)) this.queue.push(pid);
			pending.length = 0;
			const ready = [];
			for (const h of r.heroes.values()) {
				if (this.open(h) && h.offer?.length) ready.push(h.pid);
				if (h.offer?.length && !this.queue.includes(h.pid)) throw Error('SIMULATION_OFFER_PENDING');
			}
			this.queue = this.queue.filter(pid => r.heroes.get(pid)?.offer?.length);
			const pid = this.queue.find(id => ready.includes(id));
			if (!pid) return;
			if (++actions > 1000) throw Error('SIMULATION_OFFER_LIMIT');
			const h = r.heroes.get(pid), ui = this.windows.get(pid);
			assert.equal(h.offerEpoch, ui.packet.offerEpoch);
			assert.deepEqual(h.offer.map(c => this.tag(c).id), ui.packet.instances);
			const ban = chooseBan(h, h.offer);
			const i = ban >= 0 ? ban : this.set === 'T' ? target(h, h.offer, choose) : choose(h, h.offer);
			const card = h.offer[i];
			assert.ok(card && this.seen.has(this.tag(card).id));
			const action = { t: ban >= 0 ? 'ban' : 'pick', i, offerEpoch: h.offerEpoch };
			if (card.kind === 'swap') action.drop = card.replace[0].id;
			if (card.kind === 'relic' && card.swap?.length) action.drop = card.swap[0].id;
			this.queue.splice(this.queue.indexOf(pid), 1);
			r.handle(pid, action);
			if (h.offer && h.offerEpoch === action.offerEpoch) throw Error('SIMULATION_OFFER_REJECTED');
		}
	}
	step(r, dt, timings, pending, choose, chooseBan) {
		const before = process.cpuUsage(), start = performance.now();
		r.tick(dt);
		const ms = performance.now() - start;
		const { user, system } = process.cpuUsage(before);
		const t = this.trace;
		this.wall.push(ms);
		t.ticks++;
		t.cpuUs += user + system;
		assert.equal(r.tickNo, this.k);
		if (this.k > 10800) {
			timings.push(ms);
			t.lateTicks++;
			t.lateCpuUs += user + system;
		}
		if (r.state === 'play') this.drain(r, pending, choose, chooseBan);
		if (this.k === 9000) t.midpoint = party(r);
	}
	finish() {
		assert.equal(this.pending.size, 0);
		const t = this.trace;
		return { ...t, finish: party(this.room), wallMs: stats(this.wall),
			cpuPerTickUs: t.cpuUs/t.ticks, lateCpuPerTickUs: t.lateTicks ? t.lateCpuUs/t.lateTicks : null };
	}
}
