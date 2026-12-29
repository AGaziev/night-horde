// Весь путь принадлежит одному ножу, включая источник и отдельный проход назад.
import { contactInterval } from '../public/shared/contact-time.js';
import { effectSource, usable } from './arsenal-effects.js';
import { canShoveOrdinary } from './evo-common.js';

const MAX_KNIVES = 15, REACH = 96;
// После ступеней 1–3 идут короткий вылет за цель и проход к руке.
const RUNOUT = 4, RETURN = 5;
const ms = (t) => Math.round(t * 1000);
const coord = (n) => Math.round(n * 10) / 10;

// Старый клиент видит обычный снаряд на каждом участке. Новый читает точки
// того же ножа на серверных тактах, даже если поворот уже внутри пакета.
export function knifeSlot(room, h) {
	return room.projectiles.filter((p) => p.owner === h && p.ricochet).length < MAX_KNIVES;
}

export function armRicochet(room, p, rank, area) {
	p.ricochet = {
		rank,
		area,
		original: p.id,
		wireStart: ms(room.time),
		stage: 0,
		born: room.time,
		src: effectSource(p.src, 'ricochet'),
	};
	room.fx.push(['knifeSkin', p.id, p.id]);
}

function leg(room, p, stage, target, speed) {
	const q = p.ricochet;
	room.endProjectile(p);
	q.stage = stage;
	q.target = target;
	q.born = room.time;
	p.speed = speed;
	const a = Math.atan2(target.y - p.y, target.x - p.x);
	p.vx = speed * Math.cos(a);
	p.vy = speed * Math.sin(a);
	p.id = room.nextId++;
	// В PROTO 74 старый клиент показывает каждый shot минимум 80 мс.
	// Следующий участок начинается после предыдущего даже в тесной стопке тел.
	q.wireStart = Math.max(ms(room.time), q.wireStart + 81);
	room.fx.push([
		'shot',
		p.id,
		p.kind,
		Math.round(p.x),
		Math.round(p.y),
		Math.round(p.vx),
		Math.round(p.vy),
		2,
		-1,
		q.wireStart / 1000,
		'ricochet',
	]);
	room.fx.push(['knifeSkin', p.id, q.original]);
}

function hand(p) {
	const h = p.owner;
	return { x: h.x + 13 * (h.fx || 0), y: h.y - 10 + 5 * (h.fy || 0) };
}

function returnLeg(room, p) {
	p.hit = [];
	leg(room, p, RETURN, hand(p), 660);
}

function finishOut(room, p) {
	const q = p.ricochet;
	if (q.rank === 3) {
		// Выйти за точку удара прежде чем разворачиваться, в том числе у одиночной цели.
		const v = Math.hypot(p.vx, p.vy) || 1;
		leg(room, p, RUNOUT, { x: p.x + (38 * p.vx) / v, y: p.y + (38 * p.vy) / v }, 380);
		return true;
	}
	room.fx.push(['knifeRest', p.owner.pid, ms(room.time), coord(p.x), coord(p.y), 0, q.original]);
	return false;
}

function nextLeg(room, p) {
	const q = p.ricochet;
	if (q.stage < (q.rank === 1 ? 1 : 3)) {
		const reach = REACH * q.area;
		let next,
			near,
			best = Infinity;
		for (const e of room.grid.query(p.x, p.y, reach + room.maxEnemyR, [])) {
			if (e.dead || p.hit.includes(e.id)) continue;
			const d = Math.hypot(e.x - p.x, e.y - p.y);
			// Через край стаи: различимый перелёт предпочтительнее
			// двух перекрывающихся тел в одной точке.
			const score = Math.abs(d - 0.65 * reach);
			if (d <= reach && score < best) {
				next = e;
				near = d;
				best = score;
			}
		}
		if (next) {
			leg(room, p, q.stage + 1, next, Math.max(120, near / 0.12));
			return true;
		}
	}
	return finishOut(room, p);
}

function travel(room, p, x, y, start) {
	const q = p.ricochet;
	const from = ms(start),
		to = ms(room.time);
	let batch = room.knifeTravel;
	if (!batch || batch[1] !== from || batch[2] !== to || room.fx[room.knifeTravelIndex] !== batch) {
		room.knifeTravelIndex = room.fx.length;
		batch = room.knifeTravel = ['knifeTravel', from, to];
		room.fx.push(batch);
	}
	batch.push(q.original, q.stage, Math.round(x), Math.round(y), Math.round(p.x), Math.round(p.y));
}

function contacts(room, p, x, y, dx, dy, dt) {
	const q = p.ricochet,
		result = [];
	const reach = Math.hypot(dx, dy) / 2 + p.r + room.maxEnemyR;
	for (const e of room.grid.query(x + dx / 2, y + dy / 2, reach, [])) {
		if (e.dead || p.hit.includes(e.id) || (q.stage > 0 && q.stage < RUNOUT && e !== q.target)) continue;
		const ox = x - e.x, oy = y - e.y;
		const overlap = contactInterval(ox, oy, ox + dx, oy + dy, e.r + p.r);
		if (!overlap) continue;
		// Щит мог спасть внутри такта, пока нож ещё касается тела.
		const protectedUntil = ((e.immuneT ?? 0) - (room.time - dt)) / dt;
		const u = Math.max(overlap[0], protectedUntil);
		if (u < overlap[1]) result.push({ e, u });
	}
	return result.sort((a, b) => a.u - b.u || a.e.id - b.e.id);
}

function strike(room, p, e, x, y, time) {
	const q = p.ricochet,
		main = q.stage === 0;
	const k = main ? 1 : q.stage === RETURN ? 0.6 : 0.7 * 0.85 ** (q.stage - 1);
	const cx = e.x,
		cy = e.y;
	const hp = e.hp,
		owed = e.glass?.owed.length ?? 0,
		free = canShoveOrdinary(e, room.time);
	const at = ms(time) / 1000;
	const dealt = room.hurtEnemy(e, p.dmg * k, p.owner, main ? p.src : q.src, p.vx, p.vy, at, true);
	if (!(dealt > 0 || e.glass?.owed.length > owed)) return false;
	p.hit.push(e.id);
	p.anyHit = true;
	if (main) p.onHit?.(p, e);
	if (dealt > 0 && (e.dead || e.hp < hp)) {
		const dist = Math.hypot(x - cx, y - cy),
			edge = Math.min(1, e.r / (dist || 1));
		const contact = [
			'pathContact',
			p.owner.pid,
			'ricochet',
			ms(time),
			[e.id],
			[coord(cx + (x - cx) * edge), coord(cy + (y - cy) * edge)],
			q.stage,
			q.original,
		];
		if (e.knifeFall) contact.push(null, e.knifeFall);
		room.fx.push(contact);
		if (free && canShoveOrdinary(e, room.time)) {
			const x0 = Math.round(e.x), y0 = Math.round(e.y);
			room.knock(e, e.x - p.vx, e.y - p.vy, 12);
			contact.push([x0, y0, Math.round(e.x), Math.round(e.y)]);
		}
	}
	return true;
}

export function stepRicochet(room, p, dt) {
	const q = p.ricochet;
	if (!usable(room, p.owner)) return false;
	if (room.time <= q.born) return true;
	const x = p.x,
		y = p.y,
		stage = q.stage;
	let dx = p.vx * dt,
		dy = p.vy * dt,
		arrived = false;
	if (stage) {
		const target = stage === RETURN ? hand(p) : q.target;
		const tx = target.x - x,
			ty = target.y - y,
			d = Math.hypot(tx, ty);
		const k = Math.min(1, (p.speed * dt) / (d || 1));
		dx = tx * k;
		dy = ty * k;
		arrived = k === 1;
		if (d) {
			p.vx = (tx / d) * p.speed;
			p.vy = (ty / d) * p.speed;
		}
	}
	p.life -= dt;
	if (stage !== RUNOUT)
		for (const { e, u } of contacts(room, p, x, y, dx, dy, dt)) {
			if (e.dead) continue;
			p.x = x + u * dx;
			p.y = y + u * dy;
			const time = stage === RETURN || (!stage && p.pierce > 1) ? room.time - (1 - u) * dt : room.time;
			if (!strike(room, p, e, p.x, p.y, time)) continue;
			if (stage !== RETURN && (stage || --p.pierce <= 0)) {
				travel(room, p, x, y, room.time - dt);
				room.breakAround(p.x, p.y, p.r, p.owner);
				return nextLeg(room, p);
			}
		}
	p.x = x + dx;
	p.y = y + dy;
	travel(room, p, x, y, room.time - dt);
	room.breakAround(p.x, p.y, p.r, p.owner);
	if (!stage && p.life <= 0) {
		p.onEnd?.(p);
		return finishOut(room, p);
	}
	if (stage === RETURN && arrived) {
		room.fx.push([
			'knifeRest',
			p.owner.pid,
			ms(room.time),
			coord(p.x),
			coord(p.y),
			1,
			q.original,
			coord(p.x - p.owner.x),
			coord(p.y - p.owner.y),
		]);
		return false;
	}
	if (stage === RUNOUT && arrived) returnLeg(room, p);
	if (stage > 0 && stage < RUNOUT && (arrived || q.target.dead || room.time - q.born > 0.45)) return finishOut(room, p);
	return stage !== RETURN || room.time - q.born < 2;
}
