import { FACETS, facetName } from './ogranka.js';
// #453 «Ночной лагерь»: who sits where at the camp fire and what lies on a player's shelf. Pure, shared by the lobby
// (js/camp.js) and the tests. Things give only looks; the lobby is where the others see them (owner's decision).
import { MAX_PLAYERS, HEROES } from './content.js';
import { COSMETICS, sanitizeCosmetic } from './cosmetics.js';
import { shopItem } from './shop.js';

export const SEATS = MAX_PLAYERS;

// Hats are out of the lobby (owner, 2026-12-10: they are discussed apart, #468): the first socket is the hero's look.
// The shelf of the closeup, always in this order. Weapon looks (#426) and the party set (#427) have no data yet:
// their sockets stay empty (a hook) and fill without layout changes once `wear.weapon` / `wear.set` come.
export const SHELF = Object.freeze(['look', 'sign', 'weapon', 'plate', 'set']);
export const SHELF_NAMES = Object.freeze({ look: 'Облик', sign: 'Знак Лавки', weapon: 'Облик оружия', plate: 'Табличка', set: 'Набор' });

// The rule of a socket for its note (camp.js): where the thing comes from and what it changes. Shown on request only.
const SOCKET_RULES = Object.freeze({
	look: 'Облик открывается достижениями.',
	sign: 'Знак выпадает из свёртка Свечника.',
	weapon: 'Облик оружия выпадает из свёртка Свечника.',
	plate: 'Табличка выпадает из свёртка Свечника.',
	set: 'Набор — несколько вещей лавки одного стиля.',
});
export function socketRule(slot, item) {
	const out = [SOCKET_RULES[slot] ?? '', 'Только внешний вид: на силу героя не влияет.'];
	if (item?.facet) out.push(`Огранка: ${FACETS.includes(item.facet) ? facetName(item.facet) : item.facet}.`);
	if (slot === 'weapon' && shopItem(item?.id)) out.push(shopItem(item.id).text + '.');
	return out.filter(Boolean);
}

// The camp on a wide screen exactly as the frame A-Lobby of the design system (#449), in its CSS px of 1280×800: the
// point of each place is the middle of its block, 160 wide, the block starts 150 above it; the hero stands on the
// ground point 24 above (`GROUND`). Upper arc behind the fire, lower arc in front of it. The fire is a 96×96 box.
// Heroes right of the fire turn to it (`face` −1: the sheets look right).
export const CAMP_FRAME = Object.freeze({ w: 1280, h: 800 });
export const CAMP_FIRE = Object.freeze({ left: 362, top: 380, size: 96 });
export const GROUND = 24;
const POINTS = [[170, 350], [310, 262], [510, 262], [650, 350], [120, 548], [300, 596], [520, 596], [700, 548]];
const FIRE_X = CAMP_FIRE.left + CAMP_FIRE.size / 2;
export const SEAT_GEOMETRY = Object.freeze(POINTS.map(([x, y]) => Object.freeze({ x, y, face: x > FIRE_X ? -1 : 1 })));
export const SEAT_SPOTS = Object.freeze(SEAT_GEOMETRY.map((g) => Object.freeze([g.x, g.y])));
// Whole multiples only: heroes at the fire ×2 on a wide screen, ×1 on a phone; the closeup ×3 / ×2.
export const SEAT_K = Object.freeze({ wide: 2, phone: 1, closeup: 3, closeupPhone: 2 });
// On a phone the places stand on a 4×2 grid, the same order (A-PhoneLobby): [row, column] per place.
export const PHONE_CELLS = Object.freeze(Array.from({ length: SEATS }, (_, i) => Object.freeze([i < 4 ? 1 : 2, (i % 4) + 1])));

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
		if (slot === 'look') {
			id = sanitizeCosmetic(p?.cos);
			name = id ? COSMETICS[id].name : '';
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

