import { stamp } from './evo-sprites.js';

export function draw({ ctx, renderer, game, layer, state, events, own }) {
	if (layer !== 'front') return;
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
		if (data[0] === 1) {
			const shot = game.shots.get(data[1]);
			if (shot?.show) stamp(ctx, art, data[2] ? 4 : 3, shot.x, shot.y, 48, 48,
				own ? 1 : .6, Math.atan2(shot.vy, shot.vx));
		} else if (age < .18) {
			const side = (data[3] === 2 ? 52 : 36) * (1 - 2 * age);
			stamp(ctx, art, 5, data[1], data[2], side, side, (own ? 1 : .5) * (1 - age / .18));
		}
	}
}
