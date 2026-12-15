// One run per process. Load with node --import ./pm/issue-15/route.mjs ... pm/run-sim.mjs N 1 human.
// Only the bot's steering changes. The server still handles movement, damage, loot and the clock.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Room } from '../../app/server/game.js';

const route = { contact: null, clears: [], open: [], won: null };
const sim = new URL('../run-sim.mjs', import.meta.url).href;
if (!import.meta.url.endsWith('?control')) registerHooks({
	load(url, context, next) {
		const loaded = next(url, context);
		if (url !== sim) return loaded;
		const marker = 'if (human && i % REACT';
		const source = String(loaded.source);
		assert.equal(source.split(marker).length, 2);
		return { ...loaded, source: source.replace(marker, 'if (r.walkToPost(h, dt)) continue;\n\t\t\t' + marker) };
	},
});

let goal;
Room.prototype.walkToPost = function (h, dt) {
	const net = this.outposts;
	if (!net || this.fin || net.status === 'closed') return false;
	const distance = p => Math.hypot(p.x - h.x, p.y - h.y);
	if (!goal || goal.chest >= 2) {
		goal = net.posts.filter(p => p.chest < 2).sort((a, b) => distance(a) - distance(b))[0];
	}
	if (!goal) return false;
	const d = distance(goal);
	// Circle inside the camp until it is clear, then collect the chest at its centre.
	const angle = this.time * 1.6 + h.pid;
	const radius = goal.chest || d > 200 ? 0 : 90;
	const dx = goal.x + Math.cos(angle) * radius - h.x, dy = goal.y + Math.sin(angle) * radius - h.y;
	const scale = Math.min(1, h.speed * h.mods.speedMul * dt / (Math.hypot(dx, dy) || 1));
	this.handle(h.pid, { t: 'pos', epoch: h.moveEpoch, x: h.x + dx * scale, y: h.y + dy * scale, fx: dx, fy: dy });
	return true;
};

const tick = Room.prototype.tick;
const clock = r => +r.time.toFixed(1);
Room.prototype.tick = function (dt) {
	const result = tick.call(this, dt);
	const net = this.outposts;
	if (net && !this.fin) {
		if (net.posts.some(p => p.activated)) route.contact ??= clock(this);
		for (const p of net.posts) {
			if (p.killed === p.total) route.clears[p.id - 1] ??= clock(this);
			if (p.chest === 2) route.open[p.id - 1] ??= clock(this);
		}
		if (net.status === 'won') route.won ??= clock(this);
	}
	if (this.state === 'over') {
		route.target = net?.target ?? 0;
		route.guards = net?.posts.reduce((s, p) => s + p.killed, 0) ?? 0;
		route.banner = [...this.heroes.values()].filter(h => h.victoryBanner).length;
		route.pre = this.finPlan.pre;
		console.error(JSON.stringify(route));
	}
	return result;
};

// Observe only HP actually restored by these three paths on the unmodified route.
// Do not fold increases in maximum HP, revivals or regeneration into these totals.
if (import.meta.url.endsWith('?control')) {
	const { ITEM_TYPES } = await import('../../app/public/shared/content.js');
	const { onPick, useItem, healSupport } = Room.prototype;
	Object.assign(route, { offers: 0, selected: 0, cards: 0, dew: 0, self: 0, others: 0 });
	Room.prototype.onPick = function (pid, msg) {
		const h = this.heroes.get(pid), before = h.hp;
		const selected = h.offer?.[msg.i]?.kind === 'heal';
		if (h.offer?.some(c => c.kind === 'heal')) route.offers++;
		const value = onPick.call(this, pid, msg);
		if (selected) {
			route.selected++;
			route.cards += h.hp - before;
		}
		return value;
	};
	Room.prototype.useItem = function (h, it, alive) {
		const before = h.hp;
		const value = useItem.call(this, h, it, alive);
		if (ITEM_TYPES[it.type] === 'dew') route.dew += h.hp - before;
		return value;
	};
	Room.prototype.healSupport = function (owner, target, amount, field) {
		const value = healSupport.call(this, owner, target, amount, field);
		route[owner === target ? 'self' : 'others'] += value;
		return value;
	};
}
