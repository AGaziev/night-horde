import { BREAK_TILE, breakableAt } from '../public/shared/content.js';
import { MAP_FINDS } from '../public/shared/map-finds.js';
import { segmentDistance2 } from '../public/shared/mobility.js';
import { fieldBarrier, circleContact, chalkContact } from './field-barrier.js';
import { isCompatible } from './snapshot-codec.js';
import { hasActualDash } from './mobility.js';

const CELL = 1600, SPAWN = 2400, MARGIN = 160;
const cell = x => Math.floor(x / CELL);
const key = (x, y) => x + ',' + y;
const ground = h => h.st === 0 && !h.offline && !(h.bossItems?.hand && h.iframes > 0);
const row = s => [s.id, s.x, s.y, s.kind, Number(s.taken)];
const near = (x, y, p, radius) => p && (x - p.x) ** 2 + (y - p.y) ** 2 < radius ** 2;
const round = v => Math.round(v * 1000) / 1000;

function random(seed) {
	let state = 2166136261;
	for (const ch of String(seed)) state = Math.imul(state ^ ch.charCodeAt(0), 16777619);
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

function shuffled(rng) {
	const bag = Object.keys(MAP_FINDS);
	for (let i = bag.length-1; i > 0; i--) {
		const j = Math.floor(rng()*(i+1));
		[bag[i],bag[j]] = [bag[j],bag[i]];
	}
	return bag;
}

// Клетку открывают в любую минуту, поэтому место зависит только от зерна и
// неподвижных предметов поля. События, караван и аванпосты сюда не входят.
function free(x, y) {
	if (Math.max(Math.abs(x), Math.abs(y)) > 99960) return false;
	for (let i = Math.floor((x - 60) / BREAK_TILE); i <= Math.floor((x + 60) / BREAK_TILE); i++)
		for (let j = Math.floor((y - 60) / BREAK_TILE); j <= Math.floor((y + 60) / BREAK_TILE); j++)
			if (near(x, y, breakableAt(i, j), 60)) return false;
	return true;
}

const box = items => ({ left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity, items });
function grow(a, b) {
	a.left = Math.min(a.left,b.left); a.right = Math.max(a.right,b.right);
	a.top = Math.min(a.top,b.top); a.bottom = Math.max(a.bottom,b.bottom);
}
const outside = (b, x0, y0, x1, y1, r) => x0+r < b.left && x1+r < b.left || x0-r > b.right && x1-r > b.right
	|| y0+r < b.top && y1+r < b.top || y0-r > b.bottom && y1-r > b.bottom;

export class MapFinds {
	constructor(room, seed) {
		this.seed = seed;
		this.random = random(seed);
		this.perCell = room.heroes.size >= 5 ? 2 : 1;
		this.cells = new Map();
		this.stakes = [];
		this.bag = [];
		this.lines = [];
		this.wheels = [];
		this.log = { seed, taken: [], visits: [], path: [] };
		this.nearby = new Map();
		this.nextPath = this.nextExplore = 0;
		// В первой клетке один из обычных колышков обязательно за пределами экрана.
		const direction = this.random() * Math.PI * 2;
		for (let i = 0; i < 128; i++) {
			const a = direction + i * 2.4, r = 765 + this.random() * 84;
			const x = Math.round(r * Math.cos(a)), y = Math.round(r * Math.sin(a));
			if (Math.abs(x) < MARGIN || Math.abs(y) < MARGIN || !free(x, y)) continue;
			if ([...room.heroes.values()].some(h => Math.abs(x-h.x) <= 660 && Math.abs(y-h.y) <= 400)) continue;
			this.first = this.add(x, y);
			break;
		}
		this.explore(room);
		this.started = true;
	}

	add(x, y) {
		const i = cell(x), j = cell(y), slot = this.cells.get(key(i,j))?.length ?? 0;
		const id = 1+2*((i+63)*126+j+63)+slot;
		let kind;
		if (this.started) {
			// Вдали герои могут открыть соседние клетки в любом порядке. Квартет
			// 2×2 заранее имеет свой мешок, а второй ряд циклически сдвинут.
			const bx = Math.floor(i/2), by = Math.floor(j/2);
			const bag = shuffled(random(this.seed+'/bag/'+key(bx,by)));
			kind = bag[((i-2*bx)*2+(j-2*by)+slot)%4];
		} else {
			if (!this.bag.length) this.bag = shuffled(this.random);
			if (!this.stakes.length && this.bag.at(-1) === 'pot') {
				[this.bag[0], this.bag[3]] = [this.bag[3], this.bag[0]];
			}
			kind = this.bag.pop();
		}
		const stake = { id, x, y, kind, taken: false };
		this.stakes.push(stake);
		return stake;
	}

	explore(room, publish = false) {
		for (const h of room.heroes.values()) {
			if (!ground(h)) continue;
			for (let i = cell(h.x - SPAWN); i <= cell(h.x + SPAWN); i++) {
				for (let j = cell(h.y - SPAWN); j <= cell(h.y + SPAWN); j++) {
					const id = key(i, j);
					if (this.cells.has(id)) continue;
					const ax = i * CELL, ay = j * CELL;
					const dx = Math.max(ax-h.x, h.x-ax-CELL, 0), dy = Math.max(ay-h.y, h.y-ay-CELL, 0);
					if (dx*dx + dy*dy > SPAWN*SPAWN) continue;
					const list = [], rng = random(this.seed + '/' + id);
					this.cells.set(id, list);
					if (this.first && cell(this.first.x) === i && cell(this.first.y) === j) list.push(this.first);
					for (let n = 0; n < 128 && list.length < this.perCell; n++) {
						const x = ax + MARGIN + Math.floor(rng() * (CELL - 2*MARGIN));
						const y = ay + MARGIN + Math.floor(rng() * (CELL - 2*MARGIN));
						if (x*x+y*y < (this.first ? Math.hypot(this.first.x,this.first.y) : 900)**2 || !free(x, y) || list.some(p => near(x,y,p,160))) continue;
						const s = this.add(x, y);
						list.push(s);
						if (publish) room.fx.push(['findStake', round(room.time), row(s)]);
					}
				}
			}
		}
	}

	journal() {
		const visits = [...this.log.visits];
		for (const [pid, list] of this.nearby) for (const [id, v] of list) visits.push([pid,id,round(v.time),v.reason]);
		return { ...this.log, visits };
	}

	field() { return this.stakes.filter(s => !this.closed || s.taken).map(row); }

	live(room, visible = () => true) {
		const hands = [];
		for (const h of room.heroes.values()) if (h.findHand) hands.push([h.pid,h.findHand.kind,round(h.findHand.until)]);
		const lines = this.lines.filter(l => visible(l.x,l.y)).map(l => [l.ax,l.ay,l.x,l.y,l.born,l.end,l.owner.pid]);
		const wheels = this.wheels.filter(w => visible(w.x,w.y)).map(w => [w.id,w.x,w.y,w.dx,w.dy,w.remaining,w.broken || 0,w.startX,w.startY,w.startAt]);
		const hungry = this.hungry(room);
		return hands.length || lines.length || wheels.length || hungry ? { hands, lines, wheels, hungry } : null;
	}

	tick(room, dt) {
		if (room.fin && !this.closed) {
			this.closed = true;
			room.fx.push(['findClose', round(room.time)]);
		}
		if (!this.closed && room.time >= this.nextExplore) {
			this.explore(room, true);
			this.nextExplore = room.time + .25;
		}
		if (room.time >= this.nextPath) {
			this.log.path.push([round(room.time), ...Array.from(room.heroes.values(), h => [h.pid, Math.round(h.x), Math.round(h.y)])]);
			this.nextPath += 5;
		}
		this.lines = this.lines.filter(l => l.end > room.time);
		for (const h of room.heroes.values()) {
			const hand = h.findHand;
			if (hand) {
				if (h.st === 1 || h.offline) h.findHand = null;
				else if (!ground(h)) {
					hand.until += dt;
					hand.x = h.x; hand.y = h.y; hand.segment = null;
				} else {
					if (hand.kind === 'chalk') this.trace(room, h, hand);
					if (hand.kind === 'boots' && hasActualDash(h)) {
						const path = h.dashPath;
						room.fx.push(['findDash', round(room.time-dt), h.pid, h.moveEpoch,
							round(path.x), round(path.y), round(path.x+path.moveX), round(path.y+path.moveY), round(path.duration)]);
					}
					if (room.time >= hand.until) h.findHand = null;
				}
			}
			if (!this.closed && ground(h) && isCompatible(h.pid)) this.contact(room, h, dt);
			else this.endVisits(h.pid);
		}
	}

	endVisits(pid, keep = new Set()) {
		const visits = this.nearby.get(pid);
		if (!visits) return;
		for (const [id, visit] of visits) if (!keep.has(id)) {
			this.log.visits.push([pid, id, round(visit.time), visit.reason]);
			visits.delete(id);
		}
	}

	contact(room, h, dt) {
		const dash = hasActualDash(h), ax = dash ? h.dashPath.x : h.x, ay = dash ? h.dashPath.y : h.y;
		const keep = new Set(), visits = this.nearby.get(h.pid) ?? new Map();
		this.nearby.set(h.pid, visits);
		for (let i = cell(Math.min(ax,h.x)-200); i <= cell(Math.max(ax,h.x)+200); i++)
			for (let j = cell(Math.min(ay,h.y)-200); j <= cell(Math.max(ay,h.y)+200); j++)
				for (const s of this.cells.get(key(i,j)) ?? []) {
					if (s.taken) continue;
					const distance = segmentDistance2(s.x,s.y,ax,ay,h.x,h.y);
					if (distance > 200**2) continue;
					keep.add(s.id);
					const visit = visits.get(s.id) ?? { time: 0 };
					visit.time += dt;
					visit.reason = h.findHand ? 'busy' : s.kind === 'pot' && !this.hungry(room) ? 'healthy' : 'near';
					const busyTouch = visit.reason === 'busy' && distance <= 30**2;
					if (busyTouch && !visit.touching) room.fx.push(['findBusy', round(room.time), h.pid, s.kind]);
					visit.touching = busyTouch;
					visits.set(s.id, visit);
					if (visit.reason !== 'near' || distance > 30**2) continue;
					this.take(room, h, s, dash);
					visit.reason = 'taken';
					keep.delete(s.id);
				}
		this.endVisits(h.pid, keep);
	}

	hungry(room) {
		for (const h of room.heroes.values()) if (!h.offline && (h.st === 1 || h.hp < h.maxHp * .95)) return true;
		return false;
	}

	take(room, h, s, dash) {
		s.taken = true;
		const log = { id: s.id, kind: s.kind, pid: h.pid, at: round(room.time), minute: 1+Math.floor(room.time/60), hits: 0 };
		this.log.taken.push(log);
		const aid = [];
		if (s.kind === 'pot') {
			for (const o of room.heroes.values()) {
				if (o.offline) continue;
				if (o.st === 1) {
					o.findReviveFloor = 50;
					o.rev = Math.max(50, o.rev);
					aid.push([o.pid,Math.round(o.rev),1]);
				}
				else {
					let gain;
					if (o.st === 2) {
						gain = Math.min(o.maxHp-o.hp, o.maxHp*.30);
						o.hp += gain;
						h.support.healing += gain;
					} else gain = room.healSupport(h, o, o.maxHp*.30);
					if (gain > 0) aid.push([o.pid, Math.ceil(gain), 0]);
				}
			}
		} else if (s.kind === 'wheel') {
			const w = { id: s.id, x: s.x, y: s.y, pushes: 0, log, struck: new Set(), touches: new Set([h.pid]) };
			this.push(room, w, h, dash);
			this.wheels.push(w);
		} else {
			h.findHand = { kind: s.kind, until: room.time + MAP_FINDS[s.kind].duration, x: h.x, y: h.y, log, hits: new Set() };
			if (s.kind === 'boots') {
				h.findProcAt = Math.max(h.findProcAt ?? 0, h.dashReadyAt ?? 0);
				if (h.dashReadyAt > room.time) {
					// Клиент восстанавливает начало уже идущего рывка из разницы этих двух полей.
					h.dashCooldown -= h.dashReadyAt-room.time;
					h.dashReadyAt = room.time;
				}
			}
		}
		room.fx.push(['findTake', round(room.time), row(s), h.pid, aid]);
	}

	trace(room, h, hand) {
		const x = Math.round(h.x), y = Math.round(h.y);
		if (x === hand.x && y === hand.y) return;
		// Вспышка замыкает только путь этой вещи. Площадь отсекает возврат по прямой.
		hand.originX ??= hand.x; hand.originY ??= hand.y;
		hand.area = (hand.area ?? 0) + (hand.x-hand.originX)*(y-hand.originY) - (hand.y-hand.originY)*(x-hand.originX);
		if (!hand.closed && Math.abs(hand.area) > 2400
			&& segmentDistance2(hand.originX,hand.originY,hand.x,hand.y,x,y) <= 12**2) {
			hand.closed = true;
			room.fx.push(['findLoop', round(room.time), h.pid, hand.log.at]);
		}
		let l = hand.segment;
		const dx = x-hand.x, dy = y-hand.y;
		if (!l || room.time-l.born >= .21 || dx*(l.x-l.ax)+dy*(l.y-l.ay) < 0) {
			const own = this.lines.filter(s => s.owner === h);
			if (own.length >= 40) this.lines.splice(this.lines.indexOf(own[0]), 1);
			l = hand.segment = { owner: h, ax: Math.round(hand.x), ay: Math.round(hand.y), born: round(room.time), log: hand.log, hits: hand.hits };
			this.lines.push(l);
		}
		Object.assign(l, { x, y, end: round(room.time+10),
			left: Math.min(l.ax,x), right: Math.max(l.ax,x), top: Math.min(l.ay,y), bottom: Math.max(l.ay,y) });
		hand.x = x; hand.y = y;
	}

	// Откуда каждый враг начал такт. Штрихи одного героя идут друг за другом:
	// сначала отсекаем весь рисунок, потом сразу восемь соседних штрихов.
	barrierCandidates(room) {
		const byOwner = new Map(), list = room.enemies.slice(), n = list.length;
		for (const line of this.lines) {
			let d = byOwner.get(line.owner);
			if (!d) byOwner.set(line.owner, d = box([]));
			let part = d.items.at(-1);
			if (!part || part.items.length === 8) d.items.push(part = box([]));
			part.items.push(line);
			grow(part, line);
			grow(d, line);
		}
		const x = new Float64Array(n), y = new Float64Array(n);
		for (let i = 0; i < n; i++) { x[i] = list[i].x; y[i] = list[i].y; }
		return { drawings: [...byOwner.values()], list, x, y, checked: new Uint8Array(n) };
	}

	barriers(room, { drawings, list, x, y, checked }) {
		for (let i = 0; i < list.length; i++) {
			const e = list[i], x0 = x[i], y0 = y[i];
			if (e.dead || checked[i] && e.x === x0 && e.y === y0) continue;
			const r = e.r+3;
			for (const d of drawings) {
				if (outside(d,x0,y0,e.x,e.y,r) || (e.x-x0)**2+(e.y-y0)**2 > 600**2) continue;
				for (const part of d.items) {
					if (outside(part,x0,y0,e.x,e.y,r)) continue;
					for (const line of part.items) {
						if (outside(line,x0,y0,e.x,e.y,r)) continue;
						const point = chalkContact(line,x0,y0,e.x,e.y,r);
						if (!point) continue;
						fieldBarrier(room,e,line.owner,point[0],point[1],.4,1);
						if (!line.hits.has(e.id)) { line.hits.add(e.id); line.log.hits++; }
					}
				}
			}
			x[i] = e.x; y[i] = e.y; checked[i] = 1;
		}
	}

	push(room, w, h, dash) {
		let dx = dash ? h.dashPath.moveX : h.mvx, dy = dash ? h.dashPath.moveY : h.mvy;
		if (!Math.hypot(dx,dy)) { dx = h.fx; dy = h.fy; }
		const len = Math.hypot(dx,dy) || 1;
		Object.assign(w, { dx: dx/len, dy: dy/len, remaining: dash ? 1100 : 700, owner: h, hits: new Set(), startX: w.x, startY: w.y, startAt: round(room.time) });
		w.pushes++;
	}

	roll(room, dt) {
		this.wheels = this.wheels.filter(w => !w.broken || w.broken > room.time);
		for (const w of this.wheels) {
			if (w.broken) continue;
			for (const h of room.heroes.values()) {
				const dash = hasActualDash(h);
				const touch = ground(h) && isCompatible(h.pid) && segmentDistance2(w.x,w.y,dash ? h.dashPath.x : h.x,dash ? h.dashPath.y : h.y,h.x,h.y) <= 30**2;
				if (!touch) w.touches.delete(h.pid);
				else if (!w.touches.has(h.pid)) {
					w.touches.add(h.pid);
					if (w.pushes < 3 && !h.findHand) this.push(room,w,h,dash);
				}
			}
			if (!w.remaining) continue;
			const step = Math.min(w.remaining, 600*dt);
			const x = w.x+w.dx*step, y = w.y+w.dy*step;
			const near = room.grid.query(w.x,w.y,step+room.maxEnemyR+14,room.q1);
			const hits = [];
			for (const e of near) {
				if (e.dead || w.hits.has(e.id)) continue;
				const contact = circleContact(e.x-w.x,e.y-w.y,w.dx,w.dy,step,14+e.r);
				if (Number.isFinite(contact)) hits.push([contact,e]);
			}
			hits.sort((a,b) => a[0]-b[0]);
			for (const [distance,e] of hits) {
				w.hits.add(e.id);
				if (!w.struck.has(e.id)) { w.struck.add(e.id); w.log.hits++; }
				if (e.boss) {
					w.x += w.dx*distance;
					w.y += w.dy*distance;
					w.broken = room.time + .8;
					break;
				}
				const beforeX = e.x, beforeY = e.y;
				room.knock(e,e.x-w.dx,e.y-w.dy,e.elite ? 22 : 46);
				const stunned = !e.elite && room.stun(e,.7);
				if (stunned || beforeX !== e.x || beforeY !== e.y) {
					room.fx.push(['findLift', round(Math.max(w.startAt,room.time-dt+distance/600)), e.id, e.type, w.id,
						Math.round(beforeX), Math.round(beforeY), Math.round(w.x+w.dx*distance), Math.round(w.y+w.dy*distance)]);
				}
			}
			if (!w.broken) {
				w.x = Math.max(-100000, Math.min(100000, Math.round(x*100)/100));
				w.y = Math.max(-100000, Math.min(100000, Math.round(y*100)/100));
				w.remaining = Math.abs(x)>100000 || Math.abs(y)>100000 ? 0 : w.remaining-step;
				if (!w.remaining && w.pushes === 3) w.broken = room.time + .8;
			}
		}
	}
}
