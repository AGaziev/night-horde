import { stamp } from './evo-sprites.js';
import { drawKnives } from './evo-ranger-recall.js';
import { drawRope, ropeSkins } from './evo-ranger-rope.js';

// «Прицел» and «Навылет» look exactly as they did in v97.
function focus({ ctx, renderer, game, state, events, own }) {
	const art = renderer.sprites.get('evo_focus');
	if (!art) return;
	if (state && own) {
		const enemy = game.enemyPos(state[0], {});
		if (enemy) {
			const side = Math.min(136, Math.max(52, 2.8 * state[1] + 22));
			stamp(ctx, art, state[2] ? 2 : 1, enemy.x, enemy.y, side, side, .86);
		}
	}
	for (const { data, age } of events) {
		if (data[0] === 80) {
			const shot = game.shots.get(data[1]);
			if (shot?.show) stamp(ctx, art, data[2] ? 4 : 3, shot.x, shot.y, 48, 48,
				own ? 1 : .6, Math.atan2(shot.vy, shot.vx));
		} else if (data[0] === 81 && age < .18) {
			const side = (data[3] === 2 ? 52 : 36) * (1 - 2 * age);
			stamp(ctx, art, 5, data[1], data[2], side, side, (own ? 1 : .5) * (1 - age / .18));
		}
	}
}

// Rows of evo-ranger.js on the server: sheaf, knives in the ground, knives on their way home.
export const skins = ropeSkins;

function hear({ game }, fx, ...events) {
	if (fx.heard) return;
	fx.heard = true;
	for (const e of events) game.sound?.fx(e, game);
}

export function status(id, { extra }) {
	if (id === 'rangerSheaf' && extra?.[0]) return extra[0][0] === 2 ? 'связаны' : 'на верёвке';
	if (id === 'rangerRecall' && extra?.[2]) return 'летят';
	if (id === 'rangerRecall' && extra?.[1]) return 'в земле ' + extra[1].length / 4;
	return '';
}

export function draw(view) {
	drawKnives(view, hear);
	drawRope(view, hear);
	if (view.layer === 'front') focus(view);
}
