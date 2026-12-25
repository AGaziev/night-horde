// Призраки приёмов #751: те же стрелы, запас тучи и стойка по тем же правилам, но ни урона, ни замедления, ни картинки.
// Бот видит их как настоящие. В ghostM карты прежние (main), в ghostG новые, а выстрел обычный.
import * as cloud from './pilot/app/server/evo-stormcaller-cloud.js';
import * as hold from './pilot/app/server/evo-stormcaller-hold.js';
import * as arrow from './pilot/app/server/evo-stormcaller-arrow.js';
const OLD = { stormcallerPet: 'stormcallerCloud', stormcallerFarewell: 'stormcallerRain', stormcallerHold: 'stormcallerLeap', stormcallerSnap: 'stormcallerRelay', stormcallerArrow: 'stormcallerTroika', stormcallerThird: 'stormcallerQueue' };
const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), none = () => {}, rooms = new WeakMap();
const quiet = room => {
	if (!rooms.has(room)) rooms.set(room, new Proxy(room, {
		get: (t, k) => k === 'hurtEnemy' || k === 'slowEnemy' ? none : k === 'fx' ? [] : typeof t[k] === 'function' ? t[k].bind(t) : t[k],
		set() { throw Error('призрак пишет в комнату'); },
	}));
	return rooms.get(room);
};
const ctx = c => {
	const g = c.s.ghost ??= {};
	g.still = c.s.still;
	return { ...c, s: g, room: quiet(c.room), b: Object.fromEntries(Object.entries(OLD).map(([n, o]) => [n, c.b[n] || c.b[o]])) };
};
export function fire(real) {
	const c = ctx(real), q = c.s.stormcallerHold, k = c.s.stormcallerPet;
	if (hold.stands(c.s)) {
		const n = Math.min(hold.HOLD.main, q.chain.filter(e => !e.dead).length);
		if (n) return cloud.feed(c, cloud.FEED.hit * n);
	}
	if (cloud.home(k)) cloud.feed(c, cloud.FEED.hit * cloud.treads(c, k).flat().length);
}
export function dash(h) { if (h.arsenalState) (h.arsenalState.ghost ??= {}).stormDashed = true; }
export function step(real, dt, old, api) {
	const c = ctx(real), { h, s, room } = c, fin = !!room.fin;
	if (far(h, old) > 120 || (s.stormFin ?? fin) !== fin) s.stormcallerPet = s.stormcallerHold = s.stormcallerArrow = null;
	s.stormFin = fin;
	const run = s.stormRun ??= { x: 0, y: 0 }, u = Math.min(1, dt / .16), speed = h.speed ?? 160;
	run.x += (Math.max(-1, Math.min(1, (h.x - old.x) / dt / speed)) - run.x) * u;
	run.y += (Math.max(-1, Math.min(1, (h.y - old.y) / dt / speed)) - run.y) * u;
	cloud.hang(c);
	hold.step(c, { ...api, targetFor: (_, p, r) => api.targetFor(real, p, r) });
	if (s.stormDashed) cloud.launch(c);
	s.stormDashed = false;
	cloud.step(c, dt);
	arrow.step(c, old, run);
	Object.assign(real.s, { stormcallerPet: s.stormcallerPet, stormcallerHold: s.stormcallerHold, stormcallerArrow: s.stormcallerArrow, ghostHold: !!c.b.stormcallerHold });
}
