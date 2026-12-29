import { breakHeroChains, hideKind, carryHorns, finishItemDash, bossDash, canBorrow, payDash, releaseHornBodies } from './boss-items.js';
import { DASH, DASH_MOVES, clipDash, dashBounds, freeRingDashTime, hasDashMovement, segmentDistance2 } from '../public/shared/mobility.js';
import { PLAYER_RADIUS } from '../public/shared/content.js';
import { HORDE_ARENA } from '../public/shared/horde-content.js';
import { contactInterval } from '../public/shared/contact-time.js';

// The ring/world may reject the whole ray. Its later ordinary projection is not dash travel.
export const hasActualDash = h => !!h.dashPath && hasDashMovement(
 h.dashPath.moveX ?? 0, h.dashPath.moveY ?? 0,
 Math.max(Math.abs(h.dashPath.x ?? 0), Math.abs(h.dashPath.y ?? 0)),
);

// An extra dash (the Boots, «Кровавый долг») only moves the hero. A technique that is stronger in a dash asks here.
export const inTechniqueDash = h => !!(h.dash && !h.dash.plain || h.dashPath && !h.dashPath.plain);

// #398: why the server turns a fresh dash request down, or null when it may go.
export function dashRefusal(room, h, freeTime = null) {
	if (room.state !== 'play') return 'state';
	if (room.frozen || room.paused) return h.offer ? 'offer' : 'pause';
	if (h.offline) return 'offline';
	if (h.st !== 0) return 'down';
	if (h.stunT > room.time) return 'stun';
	if (h.trap) return 'trap'; // #208: no dash out of «Капкан»
	if (h.dash) return 'dashing';
	if (room.time < (h.dashReadyAt ?? 0) && (freeTime !== null || !canBorrow(room, h))) return 'cooldown';
	return null;
}

export function requestDash(room, pid, msg) {
	const h = room.heroes.get(pid);
	if (!h) return;
	const identity = { run: msg.run, request: msg.request };
	// #411: startMsg resumes after the highest request seen, including refusals. Only accepted
	// requests gate movement: a valid retry after a refusal can still dash.
	const newId = msg.run === room.runLog?.id && Number.isSafeInteger(msg.request) && msg.request > (h.dashAcceptedRequest ?? 0);
	const unseen = newId && msg.request > (h.dashRequest ?? 0);
	if (unseen) h.dashRequest = msg.request;
	const fresh = newId && Number.isFinite(msg.expiresAt) && msg.expiresAt >= Date.now() && msg.expiresAt <= Date.now() + 2000;
	// #398: an open offer no longer blocks the dash. In solo it pauses the run (room.frozen); in a group the run goes
	// on and the dash is the hero's way out while choosing.
	const valid = Number.isFinite(msg.x) && Number.isFinite(msg.y) && Math.hypot(msg.x, msg.y) > 0.01;
	const x = valid ? msg.x : h.mvx ?? h.fx, y = valid ? msg.y : h.mvy ?? h.fy;
	const len = Math.hypot(x, y) || 1;
	const dx = x / len, dy = y / len;
	const freeTime = freeRingDashTime(h.x, h.y, dx, dy, finaleRing(room), PLAYER_RADIUS);
	const reason = !newId ? null : !fresh ? 'late' : dashRefusal(room, h, freeTime);
	if (!fresh || reason) {
		// #398: every refused new request is logged once, with its reason; a replay of the same request is not.
		if (reason && unseen) room.runLog?.dashRefused?.(h, reason);
		room.send(pid, { t: 'dash', ...identity, ok: false, epoch: h.moveEpoch ?? 0 });
		return;
	}
	delete h.ropeOffer;
	h.dashAcceptedRequest = msg.request;
	h.moveEpoch = (h.moveEpoch ?? 0) + 1;
	const left = freeTime ?? DASH.duration;
	const borrowed = room.time < (h.dashReadyAt ?? 0);
	// Boots and a borrowed dash repeat the movement only: the dash technique keeps its ordinary pace.
	const technique = freeTime === null && !borrowed && (!h.findProcAt || room.time + 1e-8 >= h.findProcAt);
	h.dash = left > 0 ? { x: dx, y: dy, left } : null;
	if (h.dash && freeTime === null && !technique) h.dash.plain = true;
	const ordinary = room.dashCooldown?.(h) ?? DASH.cooldown;
	const boots = h.findHand?.kind === 'boots' && h.findHand.until > room.time;
	h.dashCooldown = freeTime !== null ? 0 : boots ? .35 : ordinary;
	h.borrowedDashAt = borrowed ? room.time : null;
	if (borrowed) payDash(room, h);
	else h.dashReadyAt = room.time + h.dashCooldown;
	// Items run on their own clocks and see every dash.
	if (freeTime === null && h.bossItems) {
		Object.assign(h.dash, { startX: h.x, startY: h.y, at:room.time, held: msg.checkHold === true || msg.held === true });
		bossDash(room, h);
	}
	if (technique) {
		room.onDashStart?.(h);
		h.findProcAt = boots ? room.time + ordinary : 0;
	}
	h.fx = h.mvx = dx;
	h.fy = h.mvy = dy;
	if (h.dash) h.movedT = room.time;
	room.send(pid, { t: 'dash', ...identity, ok: true, ...(freeTime === null && !technique ? { technique: false } : {}), serverNow: Date.now(), epoch: h.moveEpoch, x: h.x, y: h.y, dx, dy, readyAt: h.dashReadyAt, cooldown: h.dashCooldown, ...(borrowed ? { borrowedAt: room.time } : {}) });
}

export function takeDashMove(room, h) {
	if (room.time < (h.dashMoveReadyAt ?? 0)) return false;
	h.dashMoveReadyAt = room.time + DASH_MOVES[h.hero].cooldown;
	return true;
}

function finaleRing(room) {
	return room.fin ? { cx: room.fin.cx, cy: room.fin.cy, r: Math.max(0, room.fin.r - PLAYER_RADIUS) } : null;
}

// При обычном окончании тела переходят в бросок. При прерывании отпускаем их здесь.
export function endDash(room, h, completed = false) {
	const dash = h.dash;
	h.dash = null;
	delete h.ropeOffer;
	if (completed) {
		if (h.bossItems) finishItemDash(room, h, dash);
	} else {
		h.dashPath = null;
		releaseHornBodies(room, dash?.horns);
	}
}

// Падение или обрыв снимают удержание немедленно. Обычный шаг движения
// проверит состояние в такте: союзник может успеть поднять героя до него.
export function loseDashControl(room, h) {
	breakHeroChains(room,h);
	if (h.dash && (h.dash.horns?.length || h.dash.ferry || h.dash.glove ||
		h.bossItems?.ids.includes('duo-chain') || hideKind(room,h)==='blink')) return endDash(room, h);
	if (h.dash) h.dash.held = false;
	delete h.ropeOffer;
}

export function stepMobility(room, dt) {
	for (const h of room.heroes.values()) {
		h.dashPath = null;
		if (!h.dash) continue;
		if (h.st !== 0 || h.offline || h.stunT > room.time) {
			endDash(room, h);
			continue;
		}
		const d = h.dash, time = Math.min(dt, d.left);
		const ring = finaleRing(room);
		const travel = clipDash(h.x, h.y, d.x, d.y, time, ring, dashBounds(room.isHorde ? HORDE_ARENA : null, PLAYER_RADIUS));
		const moveX = travel.x-travel.startX, moveY = travel.y-travel.startY, stationary = moveX===0 && moveY===0;
		h.dashPath = { x: travel.startX, y: travel.startY, duration: travel.duration, moveX, moveY,
			fromX: stationary ? h.hostilePos?.x ?? travel.startX : travel.startX,
			fromY: stationary ? h.hostilePos?.y ?? travel.startY : travel.startY };
		if (d.glove) h.dashPath.glove = d.glove;
		if (d.plain) h.dashPath.plain = true;
		h.x = travel.x; h.y = travel.y;
		h.movedT = h.lastPosT = room.time;
		if (room.isHorde) { h.hordeMoveAt = room.time; h.hordeMoveCredit = 0; }
		carryHorns(room,h,d,h.dashPath);
		if (hideKind(room,h) === 'blink') h.bossItems.ghostUntil = room.time - dt + h.dashPath.duration + .4;
		d.left -= time;
		if (d.horns?.length && travel.duration < time-1e-9) d.left = 0;
		if (d.ferry) h.dashPath.ferry = true;
		if (d.left < 1e-8) {
			if (d.ferry && travel.duration === time && Math.hypot(h.x-d.endX,h.y-d.endY) < 1e-8) {
				h.x = d.endX; h.y = d.endY;
				h.dashPath.moveX = h.x-travel.startX;
				h.dashPath.moveY = h.y-travel.startY;
			}
			endDash(room, h, true);
		}
	}
}

// Follow a moving enemy body or shot against the hero. In the last dash tick the hero can arrive early,
// so split travel and the stationary remainder rather than stretching travel.
export function dashShotDistance2(h, sx, sy, ex, ey, dt) {
	const from = h.dashPath;
	const fraction = Math.min(1, from.duration / dt);
	const mx = sx + (ex - sx) * fraction, my = sy + (ey - sy) * fraction;
	return Math.min(
		segmentDistance2(0, 0, sx - from.x, sy - from.y, mx - h.x, my - h.y),
		segmentDistance2(h.x, h.y, mx, my, ex, ey),
	);
}

// The same piecewise path is used by projectiles and the Lord's moving wave.
export function dashTrajectory(h, dt) {
	const path = h.dashPath;
	const stop = path ? Math.min(dt, path.duration) : 0;
	const heroAt = t => {
		if (!path) return [h.x,h.y];
		const x = path.fromX ?? path.x, y = path.fromY ?? path.y;
		const dx = path.moveX ?? (stop>0 ? h.x-path.x : 0), dy = path.moveY ?? (stop>0 ? h.y-path.y : 0);
		const ordinary = dt>0 ? t/dt : 1, dash = stop>0 ? Math.min(1,t/stop) : 0;
		// Keep the actual dash ray; a later wall projection is its own ordinary movement component.
		return [x+(h.x-x-dx)*ordinary+dx*dash,y+(h.y-y-dy)*ordinary+dy*dash];
	};
	return { stop, heroAt };
}

// Contact time in seconds from this tick's start. The object exists only in [from,to].
// Split at the actual dash stop. A later wall projection retains its ordinary full-tick motion.
export function dashContactTime(h, sx, sy, ex, ey, dt, radius, from = 0, to = dt) {
	const { stop, heroAt } = dashTrajectory(h, dt);
	if (to === from) {
		const [hx, hy] = heroAt(from);
		return (sx - hx) ** 2 + (sy - hy) ** 2 < radius ** 2 ? from : null;
	}
	const cuts = stop > from && stop < to ? [from, stop, to] : [from, to];
	for (let i = 0; i < cuts.length - 1; i++) {
		const a = cuts[i], b = cuts[i + 1], u = (a - from) / (to - from), v = (b - from) / (to - from);
		const [hx, hy] = heroAt(a), [kx, ky] = heroAt(b);
		const hit = contactInterval(sx + (ex - sx) * u - hx, sy + (ey - sy) * u - hy,
			sx + (ex - sx) * v - kx, sy + (ey - sy) * v - ky, radius);
		if (hit) return a + (b - a) * hit[0];
	}
	return null;
}

export const mobilitySnapshot = room => [...room.heroes.values()].map(h => {
	const row = [h.pid, h.moveEpoch ?? 0, h.dashReadyAt ?? 0, h.dash?.left ?? 0, h.dashCooldown ?? room.dashCooldown?.(h) ?? DASH.cooldown];
	const move = DASH_MOVES[h.hero];
	if (move && h.arsenal?.[move.card]) row.push(h.dashMoveReadyAt ?? 0);
	if (h.borrowedDashAt != null) {
		if (row.length === 5) row.push(null);
		row.push(h.borrowedDashAt);
	}
	return row;
});
