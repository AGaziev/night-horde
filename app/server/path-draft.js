// Личная очередь. Карты для следующих уровней рисуем только после ответа на предыдущую.
import { randomUUID } from 'node:crypto';
import { PATH_LEVELS, openSteps, pathHand, takeStep } from '../public/shared/weapon-paths.js';
import { evolutionPairs } from '../public/shared/evolutions.js';

const evolutionTimes = [60, 180, 300, 420];

function choice(options, kind, level) {
	return { id: randomUUID(), options, kind, level };
}

function draw(h, level, automatic = false) {
	const d = h.pathDraft;
	const options = pathHand(h.hero, h.smithy.paths, h.smithy.stage ? h.arsenal : {}, d.shown);
	if (options.length < (automatic ? 1 : 2)) return null;
	d.draw++;
	for (const key of options) d.shown[key] = d.draw;
	return choice(options, 'path', level);
}

function heal(h) {
	if (h.st !== 0 || h.hp <= 0) return 0;
	const before = h.hp;
	h.hp = Math.min(h.maxHp, before + .1 * h.maxHp);
	const restored = h.hp - before;
	h.pathDraft.healed += restored;
	return restored;
}

function pick(h, key) {
	if (!takeStep(h.hero, h.smithy.paths, h.arsenal, key)) return false;
	h.smithy.picks.push(key);
	h.smithy.stage++;
	if (['stormcaller', 'smith', 'herald'].includes(h.hero)) h.pathFlash = true;
	return true;
}

function learn(h, key) {
	h.smithy.items.push(key);
	h.smithy.picks.push(key);
	h.arsenal = { ...h.arsenal, [key]: 1 };
}

function moves(h) {
	return evolutionPairs(h.hero).map(pair => pair.find(id => !h.arsenal[id])).filter(Boolean);
}

function auto(room, h) {
	const d = h.pathDraft;
	if (d.queue[0] === 0 && openSteps(h.hero, h.smithy.paths, h.arsenal).length < 2) {
		d.queue.shift();
		d.hand = null;
		growthFlash(room, h);
		return true;
	}
	const hand = d.hand ?? draw(h, d.queue[0], true);
	if (!hand || !pick(h, hand.options[0])) return false;
	d.hand = null;
	d.queue.shift();
	heal(h);
	h.smithyRewards.push([Math.round(room.time * 10) / 10, 'auto', hand.options[0]]);
	return true;
}

function settleOverflow(room, h, limit) {
	const d = h.pathDraft;
	while (d.queue.length > limit) {
		// Весь опыт может прийти до первой эволюции. Отложен только автовыбор,
		// игрок всё равно увидит не больше двух окон (трёх при входе).
		if (!auto(room, h)) d.owed.push(d.queue.shift());
	}
}

function restoreCredits(room, h) {
	const d = h.pathDraft;
	if (!d.away.length) return;
	d.queue.push(...d.away);
	d.away.length = 0;
	settleOverflow(room, h, 2);
}

export function initPaths(room, h) {
	h.smithy.paths = {};
	h.rerolls = 0;
	const d = h.pathDraft = { queue: PATH_LEVELS.filter(n => n <= h.level), shown: {}, draw: 0,
		hand: null, evolution: null, turn: 0, events: 0, bonusGrowth: 0, after: 0, blocked: false, revision: 0,
		healed: 0, away: [], owed: [], learned: h.arsenal };
	if (h.lateJoin) {
		// Догоняем пропущенные эволюции до первого сообщения готовности к полёту.
		while (evolutionTimes[d.turn] * room.smithyClock.scale < room.time) {
			const key = moves(h)[0];
			if (key) learn(h, key);
			d.turn++;
		}
		settleOverflow(room, h, 3);
	}
	syncPaths(room, h);
}

export function syncPaths(room, h) {
	const d = h.pathDraft;
	if (h.offline) return false;
	// Старая кузня ждала по одному выбору за каждый догоняющий уровень.
	// У путей приоритет предмета тот же, что у остальных игроков.
	if (h.lateJoin && h.bossItems) h.bossItems.catchupStage = 0;
	const stage = h.smithy.stage;
	if (d.learned !== h.arsenal) {
		d.learned = h.arsenal;
		d.hand = null;
		d.queue.unshift(...d.owed);
		d.owed.length = 0;
		settleOverflow(room, h, h.lateJoin && !h.smithyChoice ? 3 : 2);
	}
	if (!h.smithyChoice) restoreCredits(room, h);
	// После подключения #864 временем и выдачей эволюции владеет полёт.
	if (!d.resume && h.momentIndex === undefined && !d.evolution && !h.bossItems?.hand
		&& evolutionTimes[d.turn] * room.smithyClock.scale <= room.time) {
		d.turn++;
		const options = moves(h);
		if (options.length) d.evolution = choice(options, 'evolution');
	}
	const blocked = !!(h.flight || h.bossItems?.hand || h.bossItems?.queue?.length);
	if (d.blocked && !blocked) d.after = room.time + 1;
	d.blocked = blocked;
	let next = h.flight || h.bossItems?.hand ? null : d.evolution;
	if (!next && !blocked && !d.evolution && room.time + 1e-8 >= d.after && d.queue.length) {
		while (!d.hand && d.queue.length) {
			d.hand = draw(h, d.queue[0]);
			if (d.hand) break;
			// Между наградой и открытием выбор мог сузиться до одной ветви.
			if (d.queue[0] === 0) {
				d.queue.shift();
				growthFlash(room, h);
			} else if ((h.momentIndex ?? d.turn) < evolutionTimes.length || !auto(room, h)) break;
		}
		next = d.hand;
	}
	if (next === h.smithyChoice && stage === h.smithy.stage) return false;
	// Соседняя выдача предмета тоже проверяет, открыт ли выбор эволюции.
	h.evoTurn = next?.kind === 'evolution' ? d.turn - 1 : -1;
	h.smithyChoice = next;
	d.revision++;
	return true;
}

export function queuePath(room, h, level) {
	const d = h.pathDraft;
	// Заработанное без связи разбираем после ответа на прежнюю тройку.
	if (h.offline || d.resume || d.away.length && h.smithyChoice) {
		d.away.push(level);
		return;
	}
	d.queue.push(level);
	settleOverflow(room, h, 2);
	syncPaths(room, h);
}

export function answerPath(room, h, i) {
	const d = h.pathDraft, hand = h.smithyChoice, key = hand.options[i];
	d.resume = null;
	if (hand === d.evolution) {
		learn(h, key);
		d.evolution = null;
		// Средняя карта должна учитывать только что взятый приём.
		d.hand = null;
		if (h.bossItems) h.bossItems.afterEvo = room.time + 1;
	} else {
		if (!pick(h, key)) return null;
		d.hand = null;
		d.queue.shift();
	}
	h.smithyRewards.push([Math.round(room.time * 10) / 10, 'pick', key]);
	d.after = room.time + 1;
	const restored = hand.kind === 'path' ? heal(h) : 0;
	restoreCredits(room, h);
	settleOverflow(room, h, 2);
	syncPaths(room, h);
	return restored;
}

function growthFlash(room, h) {
	h.pathDraft.bonusGrowth++;
	room.recalcMods(h);
	room.fx.push(['lvl', h.pid]);
	return heal(h);
}

export function eventPath(room, h) {
	const d = h.pathDraft;
	if (d.events >= 2) return null;
	d.events++;
	if (openSteps(h.hero, h.smithy.paths, h.arsenal).length >= 2) {
		queuePath(room, h, 0);
		return 0;
	}
	return growthFlash(room, h);
}
