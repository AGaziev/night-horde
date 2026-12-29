// Знаки у своего героя. Готовность движения и приёма берём из последнего состояния сервера.
import { HERO_VERBS } from '/shared/content.js';
import { P } from './game.js';

// Bits of p[16][6], see arsenalRow() on the server.
const CAN_FIRE = 1, FULL_CHASE = 2;
const PLANT_WARN = 0.4; // the arcs run from 0.2 s of standing to the planting at 0.6 s
const STALE = 0.35; // without news the client must not keep promising a move of the flag
const INK = '#0b0d0c';

// What a ready dash adds, and when. The gauge sent for the ranger is rounded, so its exact limit is a server bit.
const DASHES = {
	stormcaller: verb => verb[0] >= 2,
	herald: verb => verb[0] >= HERO_VERBS.herald.max,
	ranger: (verb, bits) => !!(bits & FULL_CHASE),
	spearmaiden: () => true,
	witch: () => true,
	alchemist: () => true,
};

export const dashHint = (hero, ranks) => hero === 'spearmaiden' && ranks?.spearmaidenFence
	? ' Светлые стрелки — Таранный рывок готов, Частокол заряжается. Золотые — готов Частокол или предмет рывка. Новый ряд можно поставить через 4,5 с.'
	: ' Стрелки под героем означают, что рывок готов. Золотые — готов приём или предмет рывка.';

export const canFire = state => state[0] > 0 && !!(state[6] & CAN_FIRE);

// Same conditions as Game.requestDash, except a pause: signs stay in place while the fight stands still.
const dashReady = game => game.dashRemaining() <= 0 && !game.dashWaiting && !game.dashTravel && !game.myTrap();

// now — время performance.now() в секундах. Для павшего героя и до первого снимка знаки скрыты.
export function signals(game, now) {
	if (!game.running || (!game.forgeLevels && !game.mobilityRun)) return null;
	const snap = game.latest(), row = game.myRow(), state = row?.[P.arsenal];
	if (!row || row[P.st]) return null;
	if (!game.forgeLevels) {
		return { dash: dashReady(game), plant: null };
	}
	if (!state) return null;
	const [stored, , active, x, y, , bits = 0, plantAt = 0] = state;
	const { ranks, stats } = game.arsenalBuild();
	const verb = row[P.verb], rule = DASHES[game.meta(game.me).hero];
	const reserve = snap.mob?.find(m => m[0] === game.me)?.[5];
	const dash = dashReady(game);
	const nativeReady = rule && Array.isArray(verb) && rule(verb, bits);
	const charged = reserve != null ? snap.tm >= reserve : !!(ranks.smithAnvil || ranks.spur || ranks.buckle || nativeReady);
	const kit = snap.bossItems?.[game.me];
	const itemReady = kit?.ids.some(id => (id === 'horns' || id === 'catcher-glove' || id === 'anchor' || id === 'smoke' ||
		id === 'lantern' && kit.souls >= 10 || id === 'rope' && kit.aim) && !(kit.ready[id] > snap.tm));
	const age = game.frozen || game.hold > 0 || game.awaitingSnapshot ? 0 : Math.max(0, now - snap.at);
	const left = plantAt ? plantAt - snap.tm - age : Infinity;
	return {
		cap: ranks.spring ? stats.cap : 0,
		stored: Math.min(stored, stats.cap),
		fire: canFire(state),
		dash,
		charged: dash && (charged || !!itemReady),
		plant: left <= PLANT_WARN + 1e-6 && age <= STALE ? Math.min(1, Math.max(0, 1 - left / PLANT_WARN)) : null,
		flag: active ? { active, x, y, link: stats.link } : null,
	};
}

function pixels(ctx, color, rects, grow = 0) {
	ctx.fillStyle = color;
	for (const [x, y, w, h] of rects) ctx.fillRect(x - grow, y - grow, w + 2 * grow, h + 2 * grow);
}

function outlined(ctx, color, rects) {
	pixels(ctx, INK, rects, 1);
	pixels(ctx, color, rects);
}

// Whole world pixels and dark outlines, as the verb gauge (Renderer.drawVerbBar) these signs belong to.
export function drawHeroSigns(ctx, s, x, y, calm = false) {
	if (s.plant !== null) {
		const from = Math.PI / 6, span = Math.PI / 2;
		const arcs = (color, width, k) => {
			ctx.strokeStyle = color;
			ctx.lineWidth = width;
			ctx.beginPath();
			ctx.arc(x, y, 36, from - span * k, from);
			ctx.moveTo(x + 36 * Math.cos(Math.PI - from), y + 36 * Math.sin(Math.PI - from));
			ctx.arc(x, y, 36, Math.PI - from, Math.PI - from + span * k);
			ctx.stroke();
		};
		arcs(INK, 7, 1);
		arcs('#6b5a35', 4, 1);
		arcs('#ffda8b', 4, calm ? 1 : s.plant);
	}
	if (s.dash) {
		// ‹ › beside the 32×3 verb gauge at y + 29.
		const left = Math.round(x - 16), middle = Math.round(y + 29) + 1, tips = [];
		for (let i = 0; i < 5; i++) for (const px of [left - 4 - i, left + 35 + i]) tips.push([px, middle - 4 + i, 1, 9 - 2 * i]);
		outlined(ctx, s.charged ? '#ffda8b' : '#d6ffff', tips);
	}
	if (!s.cap) return;
	const w = Math.floor((34 - 2 * (s.cap - 1)) / s.cap), total = s.cap * (w + 2) - 2;
	const left = Math.round(x - total / 2), top = Math.round(y + 39);
	for (let i = 0; i < s.cap; i++) {
		const cell = [left + i * (w + 2), top, w, 5], full = i < s.stored;
		outlined(ctx, full ? '#ffe9b8' : '#b59a66', [cell]);
		pixels(ctx, full ? '#ffd47e' : INK, [cell], -1);
	}
	if (!s.fire) return;
	const right = left + total;
	outlined(ctx, '#fff0c0', [
		[left - 7, top - 3, 2, 11], [left - 7, top - 3, 5, 2], [left - 7, top + 6, 5, 2],
		[right + 5, top - 3, 2, 11], [right + 2, top - 3, 5, 2], [right + 2, top + 6, 5, 2],
	]);
}

// The flag can repeat attacks once its owner is past this line. Dimmed when already outside.
export function drawFlagLink(ctx, flag) {
	ctx.save();
	ctx.globalAlpha = flag.active === 2 ? 0.4 : 0.9;
	ctx.setLineDash([9, 7]);
	ctx.beginPath();
	ctx.arc(flag.x, flag.y, flag.link, 0, Math.PI * 2);
	ctx.strokeStyle = INK;
	ctx.lineWidth = 4;
	ctx.stroke();
	ctx.strokeStyle = '#a5f0c6';
	ctx.lineWidth = 2;
	ctx.stroke();
	ctx.restore();
}
