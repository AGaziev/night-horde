// #687 «Жаба». She sits where the hat has flown off and picks the pursuit one by one with her
// tongue. The eaten wait inside: the burp throws all their crystals out at once.
import { distance, point, round } from './smithy-native.js';
import { castLamp, count, effectSource } from './arsenal-effects.js';
import { clearOfHeroes, heldBy, release } from './evo-puppet.js';
import { gather, light } from './evo-witch-tumble.js';

export const TOAD = { life: 6, out: .35, reach: 140, every: .62, pull: .22, full: 5, burp: .4 };
const cs = t => round(100 * t);

export function hatch(c, at) {
	const { room, s, h } = c, now = room.time;
	if (s.witchToad) burp(c, s.witchToad);
	const p = clearOfHeroes(room, at, 44);
	s.witchToad = { lamp:c.lamp, x: p.x, y: p.y, from: now, until: now + TOAD.life, next: now + TOAD.out, belly: [], ate: 0, lick: 0, at: 0, foe: 0, end: 0 };
	count(h, 'witchToad');
}

export function toad(c, dt) {
	c = castLamp(c, c.s.witchToad.lamp);
	const { room, h, s, power, src } = c, q = s.witchToad, now = room.time;
	if (q.end) {
		if (now >= q.end) { burp(c, q); s.witchToad = null; }
		return;
	}
	if ((now >= q.until || q.belly.length >= TOAD.full) && now >= q.at + TOAD.pull + .12) {
		q.end = now + TOAD.burp;
		return;
	}
	if (now < q.next) return;
	let prey = null, big = null, near = TOAD.reach, wide = TOAD.reach;
	for (const e of room.grid.query(q.x, q.y, TOAD.reach + room.maxEnemyR, [])) {
		if (e.dead || e.hold || e.outpost || e.caravan) continue;
		const d = distance(e, q);
		if (light(e, now)) { if (d < near) { near = d; prey = e; } }
		else if (d - e.r < wide) { wide = d - e.r; big = e; }
	}
	const target = prey ?? big;
	if (!target) return;
	q.next = now + TOAD.every;
	q.at = now;
	q.foe = target.id;
	if (prey) {
		if (!gather(c, prey, { x: q.x + Math.sign(prey.x - q.x || 1) * 16, y: q.y - 4 }, TOAD.pull, 12, 2, 'belly')) return;
		// Keeps her own crystals even if the hero's sparks have already doomed the body.
		q.belly.push(prey);
		q.ate++;
		prey.hold.until = q.until + 3;
		count(h, 'toadEat');
	} else room.hurtEnemy(big, power * .8, h, effectSource(src, 'witchToad'));
}

function burp(c, q) {
	const { room, h } = c, src = { ...effectSource(castLamp(c,q.lamp).src, 'witchToad'), raw: true };
	q.belly.forEach((e, i) => {
		if (e.dead || !heldBy(e, h, 'belly')) return;
		const p = clearOfHeroes(room, point(q, i / q.belly.length * Math.PI * 2 + .5, 44 + i % 2 * 26), 30);
		e.x = p.x;
		e.y = p.y;
		release(e);
		if (!e.dead) room.hurtEnemy(e, e.hp * 1.01, h, src);
	});
	room.fx.push(['forgefx', h.pid, 22, round(q.x), round(q.y), q.ate]);
}

// [x, y, came out, eaten, last tongue, its prey, burp or 0]
export function toadRow(s) {
	const q = s.witchToad;
	return q ? [round(q.x), round(q.y), cs(q.from), q.ate, cs(q.at), q.foe, cs(q.end)] : 0;
}
