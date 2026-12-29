// Воздушный герой жив для исхода забега. Наземные действия требуют st === 0.
import { randomUUID } from 'node:crypto';
import { HAMMER_REACH, gearOf, specs } from '../public/shared/arsenal.js';
import { evolutionCards, evolutionPairs } from '../public/shared/evolutions.js';
import { heavy } from './evo-common.js';
import { endDash } from './mobility.js';
import { releaseAll } from './evo-puppet.js';

export const AIRBORNE = 2;
export const LANDING_RADIUS = 1.5 * (specs('smith', {}).range + HAMMER_REACH);
const marks = [60, 180, 300, 420];

export function enableMoments(room, h) {
	if (h.momentIndex !== undefined) return;
	const i = marks.findIndex(mark => mark * room.smithyClock.scale >= h.momentEntry);
	const learned = h.smithy.picks.filter(id => evolutionCards[id]).length;
	h.momentIndex = Math.max(learned, i < 0 ? marks.length : i);
}

export function nextMoment(room, h) {
	return h.momentIndex < marks.length ? marks[h.momentIndex] * room.smithyClock.scale : null;
}

export function stepMoment(room, h) {
	if (h.momentIndex === undefined) return false;
	if (h.flight) {
		if (room.time + 1e-8 < h.flight.until) return false;
		land(room, h);
		return true;
	}
	const at = nextMoment(room, h);
	// Заканчиваем движение и выпускаем уже подхваченные рывком тела и выстрелы.
	if (h.dash && (h.dash.glove || h.dash.horns?.length || h.dash.ferry)) return false;
	if (at === null || room.time + 1e-8 < at || h.st !== 0 || h.offline || h.bossItems?.riseAt) return false;
	// После долгого падения выдаём один выбор, затем возвращаемся к ритму отряда.
	do { h.momentIndex++; } while (nextMoment(room, h) !== null && nextMoment(room, h) <= room.time);
	const options = evolutionPairs(h.hero).map(pair => pair.find(id => !h.arsenal[id])).filter(Boolean);
	if (!options.length) return false;
	if (h.trap) room.releaseTrap(h, 'evolution');
	h.st = AIRBORNE;
	endDash(room, h);
	h.mvx = h.mvy = 0;
	releaseAll(h, null, 'lost');
	h.arsenalState = null;
	const start = Math.round(room.time * 1000) / 1000;
	// Та же тройка вернётся с новым id: запоздалый клик до взлёта её не заберёт.
	if (h.smithyChoice) h.smithyChoice = { ...h.smithyChoice, id: randomUUID() };
	h.flight = { id: randomUUID(), options, index: 0, start, until: start + 10 };
	h.flightRevision = (h.flightRevision ?? 0) + 1;
	h.flightPose = [h.pid, start, null, h.x, h.y];
	return true;
}

export function land(room, h) {
	const flight = h.flight;
	if (!flight) return;
	const id = flight.options[flight.index];
	h.smithy.items.push(id);
	h.smithy.picks.push(id);
	h.arsenal = gearOf(h.smithy.items);
	h.st = 0;
	h.flight = null;
	h.flightRevision++;
	h.lastPosT = room.time;
	h.flightPose = [h.pid, flight.start, Math.round(room.time * 1000) / 1000, h.x, h.y, LANDING_RADIUS];
	for (const e of room.enemies) {
		if (e.dead || e.boss || e.bk || e.immuneT > room.time || e.goldUntil > room.time || e.glassUntil > room.time || e.hold) continue;
		const dx = e.x - h.x, dy = e.y - h.y, distance = Math.hypot(dx, dy);
		const rim = LANDING_RADIUS + e.r;
		if (distance >= rim) continue;
		const angle = distance ? Math.atan2(dy, dx) : e.id * 2.399963;
		const step = (rim - distance) * (heavy(e) ? .25 : 1);
		const x = Math.round(e.x), y = Math.round(e.y);
		e.x += Math.cos(angle) * step;
		e.y += Math.sin(angle) * step;
		(room.landingPushes ??= []).push([e.id, h.flightPose[2], x, y, Math.round(e.x), Math.round(e.y)]);
	}
	room.rebuildGrid();
	room.recalcMods(h);
}
