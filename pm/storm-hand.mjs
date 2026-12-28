// Осмысленный контроль #751. Собственная карта предлагает действие. Бюджет внимания,
// допустимый крюк и проверка опасностей общие для обеих сборок.
const radians = Math.PI / 180;
const offset = (h, p) => [p.x - h.x, p.y - h.y];
const dist = (h, p) => Math.hypot(...offset(h, p));
const rotate = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const unit = ([x, y]) => { const d = Math.hypot(x, y) || 1; return [x / d, y / d]; };
const count = (o, k) => { o[k] = (o[k] ?? 0) + 1; };

export function stormHand() {
	return { next: 0, cursor: 0, action: null, dash: null, tries: {}, refused: {}, usedDash: 0 };
}

function wishes(room, h) {
	const s = h.arsenalState ?? {}, b = h.arsenal ?? {};
	const gate = s.stormcallerTroika?.gate, stone = s.stormcallerArrow?.list.find(g => !g.lit);
	const cloud = s.stormcallerCloud, pet = s.stormcallerPet;
	const group = room.enemies.filter(e => !e.dead && dist(h, e) < 300).length >= 3;
	const ready = room.time >= (h.dashReadyAt ?? 0);
	return [
		gate && !gate.open && dist(h, gate) < 300 && { name: 'ворота', goal: gate },
		stone && dist(h, stone) < 300 && { name: 'стрела', goal: stone },
		group && b.stormcallerLeap && { name: 'поворот' },
		group && b.stormcallerHold && { name: 'стойка' },
		group && cloud && (cloud.n >= 4 || cloud.load) && { name: 'из тени', goal: cloud, away: true, dash: ready },
		group && pet && !pet.mode && pet.n >= 9 && ready && { name: 'выпуск тучи', dash: true },
	].filter(Boolean);
}

function safe(room, h, dir, length) {
	const [x, y] = dir;
	const gap = p => {
		const [dx, dy] = offset(h, p), along = Math.max(0, Math.min(length, dx * x + dy * y));
		return Math.hypot(dx - along * x, dy - along * y);
	};
	if (room.fin && Math.hypot(h.x + length*x - room.fin.cx, h.y + length*y - room.fin.cy) > room.fin.r - 22) return false;
	return !room.enemies.some(e => !e.dead && !e.hold?.calm && gap(e) < (length ? 20 : 80) + e.r)
		&& !room.hostile.some(p => gap(p) < 95)
		&& !room.blasts.some(p => p.pdmg > 0 && gap(p) < p.r + 14);
}

export function steerStorm(room, h, base, hand, dashDistance) {
	hand.dash = null;
	if (room.time >= hand.next) {
		hand.next = room.time + 4;
		const options = wishes(room, h);
		if (options.length) {
			const action = options[hand.cursor++ % options.length];
			hand.action = { ...action, since: room.time };
			count(hand.tries, action.name);
		}
	}
	const a = hand.action;
	if (!a) return base;
	if (room.time - a.since >= 1.4 || h.dash || (a.goal && !a.away && (a.goal.open || a.goal.lit || dist(h,a.goal) < 18))) {
		hand.action = null;
		return base;
	}
	const stand = a.name === 'стойка';
	let turn = 0;
	if (a.goal) {
		const [x,y] = unit(a.away ? offset(a.goal,h) : offset(h,a.goal));
		turn = Math.atan2(base[0]*y - base[1]*x, base[0]*x + base[1]*y);
	} else if (a.name === 'поворот') {
		const age = room.time - a.since;
		turn = (age < .4 ? -60 : age < .9 ? 60 : 0) * radians;
	}
	const limit = 60 * radians, angle = Math.max(-limit, Math.min(limit, turn));
	if (h.hp >= h.maxHp * .4 && Math.hypot(...base) > .9) {
		for (const delta of [0, -20, 20, -40, 40, -60, 60]) {
			const candidate = angle + delta*radians;
			if (Math.abs(candidate) > limit + 1e-8) continue;
			const dir = stand ? [0, 0] : rotate(base, candidate);
			if (!safe(room, h, dir, stand ? 0 : a.dash ? dashDistance : 95)) continue;
			if (a.dash) { hand.dash = dir; hand.action = null; }
			return dir;
		}
	}
	count(hand.refused, a.name);
	hand.action = null;
	return base;
}

export function stormDash(room, h, hand, ordinary, distance) {
	if (hand.dash) { hand.usedDash++; return hand.dash; }
	return ordinary && safe(room, h, ordinary, distance) ? ordinary : null;
}
