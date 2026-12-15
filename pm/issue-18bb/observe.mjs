import assert from 'node:assert/strict';
import { runStore } from '../../app/server/runlog.js';
import { TICK_HZ } from '../../app/public/shared/content.js';
import { history, seedHistory } from './policy.mjs';

export const trace = {
	offers: [], swaps: [], actions: [], inventory: [], ordinaryControlTicks: 0,
	midpoint: null, finish: null, ticks: 0, cpuUs: 0, lateTicks: 0, lateCpuUs: 0,
};

function inventory(h) {
	return {
		pid: h.pid, weapons: Object.fromEntries([...h.weapons].map(([id, w]) => [id, w.lvl])),
		relics: [...h.relics],
	};
}
const party = room => [...room.heroes.values()].map(inventory);

export function start(room) {
	assert.ok(['A', 'B'].includes(process.env.ARM));
	seedHistory(runStore);
	const rotate = room.preferNovelWeapons.bind(room);
	room.preferNovelWeapons = (h, out, ...args) => {
		if (process.env.ARM === 'A') return;
		const ids = out.map(c => c.id);
		rotate(h, out, ...args);
		for (const [i, card] of out.entries()) {
			if (ids[i] !== card.id) trace.swaps.push({ t: room.time, pid: h.pid, from: ids[i], to: card.id, i });
		}
	};

	room.start();
	assert.deepEqual([room.mode, room.runMap, room.runLength, TICK_HZ], ['lunch', 'field', 600, 30]);
	assert.deepEqual([...room.heroes.values()].map(h => h.hero), ['knight', 'ranger']);
	for (const h of room.heroes.values()) {
		const uid = 'sim' + h.pid;
		assert.equal(room.members.get(h.pid).uid, uid);
		assert.deepEqual(h.recent, new Set(history.flatMap(b => b[uid])));
		trace.inventory.push({ t: 0, source: 'start', ...inventory(h) });
	}

	// Only the server credits delivered control. Exclude bosses, elites and scripted guards/specials.
	const credited = room.controlCredited;
	const add = credited.add.bind(credited);
	credited.add = e => {
		if (!e.boss && !e.elite && !e.outpost && !e.caravan && !e.def.special && e.ai !== 'exploder') {
			trace.ordinaryControlTicks++;
		}
		return add(e);
	};

	// Keep every lvl message, including refreshes. Count impressions by (pid, epoch) in analysis.
	const send = room.send.bind(room);
	room.send = (pid, msg, ...rest) => {
		if (msg.t === 'lvl') trace.offers.push({ t: room.time, pid, ...structuredClone(msg) });
		return send(pid, msg, ...rest);
	};
	// A ban hides the spin animation, but the original chest items remain in the rerolled offer.
	const bossChest = new Set();
	const make = room.makeChoices.bind(room);
	room.makeChoices = (h, reroll = false) => {
		const cards = make(h, reroll);
		if (!reroll) {
			if (h.offerSpin && !cards.some(c => c.kind === 'swap')) bossChest.add(h.pid);
			else bossChest.delete(h.pid);
		}
		return cards;
	};
	const choice = room.runLog.choice.bind(room.runLog);
	room.runLog.choice = (r, h, act, card, offer) => {
		trace.actions.push({ t: r.time, pid: h.pid, act, epoch: h.offerEpoch, card: structuredClone(card),
			owned: h.weapons.has(card?.id), bossChest: bossChest.has(h.pid) });
		return choice(r, h, act, card, offer);
	};
	// On v63 all weapon changes go through pick or legendaryReforge (also outside picks).
	const pick = room.onPick.bind(room);
	room.onPick = (pid, msg) => {
		const result = pick(pid, msg);
		trace.inventory.push({ t: room.time, source: 'pick', epoch: msg.offerEpoch, ...inventory(room.heroes.get(pid)) });
		return result;
	};
	const reforge = room.legendaryReforge.bind(room);
	room.legendaryReforge = (h, source = 'forge') => {
		const result = reforge(h, source);
		trace.inventory.push({ t: room.time, source, result, ...inventory(h) });
		return result;
	};
}

export function tick(room, dt, timings) {
	const before = process.cpuUsage();
	const t0 = performance.now();
	room.tick(dt);
	const ms = performance.now() - t0;
	const { user, system } = process.cpuUsage(before);
	trace.ticks++;
	trace.cpuUs += user + system;
	if (room.time > 600 * 0.6) {
		timings.push(ms);
		trace.lateTicks++;
		trace.lateCpuUs += user + system;
	}
}

export function afterChoices(room) {
	// 30 Hz. Round accumulated dt to the nearest tick, including picks on tick 9000.
	if (!trace.midpoint && Math.round(room.time * TICK_HZ) === 300 * TICK_HZ) trace.midpoint = party(room);
	if (room.state === 'over') trace.finish = party(room);
}
