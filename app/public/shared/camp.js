// #453 «Ночной лагерь»: who sits where at the camp fire and what lies on a player's shelf. Pure, shared by the lobby
// (js/camp.js) and the tests. Things give only looks; the lobby is where the others see them (owner's decision).
import { MAX_PLAYERS, HEROES } from './content.js';
import { HATS, sanitizeHat } from './hats.js';
import { shopItem } from './shop.js';

export const SEATS = MAX_PLAYERS;

// The shelf of the closeup, always in this order. Weapon looks (#426) and the party set (#427) have no data yet:
// their sockets stay empty (a hook) and fill without layout changes once `wear.weapon` / `wear.set` come.
export const SHELF = Object.freeze(['hat', 'sign', 'weapon', 'plate', 'set']);
export const SHELF_NAMES = Object.freeze({ hat: 'Шапка', sign: 'Знак', weapon: 'Облик оружия', plate: 'Табличка', set: 'Набор' });

// The fire and the places around it on a wide screen, in per cent of the scene: eight places on an ellipse round the
// fire, two behind it, two in front and two on each side (angles from straight behind, clockwise), so no place hides
// the fire and the neighbours on a side keep a hero's height between them. `depth` 0 — the far side (smaller and darker),
// 1 — the near side; `face` −1 — the place is right of the fire and the hero turns to it (sheets look right).
export const FIRE_SPOT = Object.freeze([50, 55]);
export const SEAT_ELLIPSE = Object.freeze([40, 35]);
const SEAT_ANGLES = [20, 55, 125, 160, 200, 235, 305, 340];
const [RX, RY] = SEAT_ELLIPSE;
export const SEAT_GEOMETRY = Object.freeze(Array.from({ length: SEATS }, (_, i) => {
	const a = (SEAT_ANGLES[i] * Math.PI) / 180;
	const x = FIRE_SPOT[0] + RX * Math.sin(a), y = FIRE_SPOT[1] - RY * Math.cos(a);
	return Object.freeze({
		x: Math.round(x * 10) / 10,
		y: Math.round(y * 10) / 10,
		depth: Math.round(((1 - Math.cos(a)) / 2) * 100) / 100,
		face: x > FIRE_SPOT[0] ? -1 : 1,
	});
}));
export const SEAT_SPOTS = Object.freeze(SEAT_GEOMETRY.map((g) => Object.freeze([g.x, g.y])));
// Perspective of a place: the size of the hero (far 0.88 … near 1.12 of the common multiple) and its light
// (far 0.72 … near 1.08: the near ones catch the fire).
export const seatPerspective = (depth) => ({
	scale: Math.round((0.88 + 0.24 * depth) * 100) / 100,
	light: Math.round((0.72 + 0.36 * depth) * 100) / 100,
});
// On a phone the places stand on a 3×3 grid round the fire in the middle cell: [row, column] per place, the same order
// round the fire as on the wide screen.
export const PHONE_CELLS = Object.freeze([[1, 2], [1, 3], [2, 3], [3, 3], [3, 2], [3, 1], [2, 1], [1, 1]].map(Object.freeze));

const validSeat = (s) => Number.isInteger(s) && s >= 0 && s < SEATS;

// Array of SEATS: the player sitting at each place or null. The server's `seat` wins; a player without one (an old
// server) or with a place already taken goes to the first free place, so nobody is lost and nobody overlaps.
export function seatTable(players) {
	const table = Array(SEATS).fill(null);
	const rest = [];
	for (const p of Array.isArray(players) ? players : []) {
		if (validSeat(p?.seat) && !table[p.seat]) table[p.seat] = p;
		else if (p) rest.push(p);
	}
	for (const p of rest) {
		const i = table.indexOf(null);
		if (i < 0) break;
		table[i] = p;
	}
	return table;
}

// What a player wears, socket by socket: { slot, id, name, facet }. id null — the socket is empty.
// `facet` — the огранка of the thing (#427, `wear.facets[slot]`), null until it exists.
export function shelfOf(p) {
	const w = p?.wear && typeof p.wear === 'object' ? p.wear : {};
	const facets = w.facets && typeof w.facets === 'object' ? w.facets : {};
	return SHELF.map((slot) => {
		let id = null, name = '';
		if (slot === 'hat') {
			id = sanitizeHat(p?.hat);
			name = id ? HATS[id].name : '';
		} else {
			const it = shopItem(w[slot]);
			if (it && it.slot === slot) {
				id = it.id;
				name = it.name;
			} else if (typeof w[slot] === 'string' && w[slot] && slot !== 'sign' && slot !== 'plate') {
				id = w[slot]; // a thing of a later wave this client does not know yet: shown as taken, named in the title
			}
		}
		const facet = id && typeof facets[slot] === 'string' ? facets[slot] : null;
		return { slot, id, name, facet };
	});
}

// The name plate: the name and the nickname («прозвище»), the plate item when there is one.
export function plateOf(p) {
	const w = p?.wear && typeof p.wear === 'object' ? p.wear : {};
	const title = shopItem(w.title);
	const plate = shopItem(w.plate);
	return {
		name: String(p?.name ?? ''),
		title: title?.slot === 'title' ? title.name : '',
		legend: !!(title?.slot === 'title' && title.legend),
		plate: plate?.slot === 'plate' ? plate.id : null,
		set: !!w.set,
	};
}

// «4/8» on «В ночь»: ready players of the room against the places taken.
export function readyCount(players) {
	const list = Array.isArray(players) ? players : [];
	return { ready: list.filter((p) => p?.ready).length, total: list.length };
}

// Words for the title and the screen reader of a place: «Боб · Ведьма · Сонный, но живой · готов».
export function seatLabel(p) {
	if (!p) return 'Свободное место';
	const parts = [p.name];
	if (p.role === 'director') parts.push('За орду');
	else if (HEROES[p.hero]) parts.push(p.loan ? `${HEROES[p.hero].name} на одну ночь` : HEROES[p.hero].name);
	const t = plateOf(p).title;
	if (t) parts.push(t);
	parts.push(p.ready ? 'готов' : 'не готов');
	return parts.join(' · ');
}

// The next taken place after `pid` going `dir` (+1/−1) around the fire, for the swipe of the phone closeup.
export function nextSeated(table, pid, dir) {
	const at = table.findIndex((p) => p?.pid === pid);
	if (at < 0) return table.find(Boolean)?.pid ?? null;
	for (let k = 1; k <= SEATS; k++) {
		const p = table[(at + dir * k + SEATS * 2) % SEATS];
		if (p) return p.pid;
	}
	return pid;
}

// A finger gesture: 'left' / 'right' (browse), 'down' (close) or null for a tap or an unclear move.
export function swipeDir(dx, dy, min = 40) {
	const ax = Math.abs(dx), ay = Math.abs(dy);
	if (ax < min && ay < min) return null;
	if (ax > ay * 1.4) return dx < 0 ? 'left' : 'right';
	if (ay > ax * 1.4 && dy > 0) return 'down';
	return null;
}

// Players who were not at the fire in the previous lobby: they come out of the dark. The first lobby has nobody new.
export function arrivals(known, players) {
	const out = new Set();
	if (!known) return out;
	for (const p of Array.isArray(players) ? players : []) if (p && !known.has(p.pid)) out.add(p.pid);
	return out;
}

// Whole multiples of the art for a figure `h` art pixels tall to reach about `target` CSS pixels.
export const scaleFor = (h, target) => Math.max(1, Math.floor(target / Math.max(1, h)));
// Height of a figure at a place at the fire: wide screen and phone.
export const SEAT_PX = 112, SEAT_PHONE_PX = 76;

// One multiple for every place at the fire: the smallest of the bodies present (feet to crown, art px), so a hero with a
// tall hat or a sitting one never looks larger or smaller than the others. null — nobody to measure.
export function seatScales(bodies) {
	const list = (Array.isArray(bodies) ? bodies : []).filter((b) => b > 0);
	const at = (px) => (list.length ? Math.min(...list.map((b) => scaleFor(b, px))) : null);
	return { seat: at(SEAT_PX), phone: at(SEAT_PHONE_PX) };
}
